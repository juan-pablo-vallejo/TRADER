// Two-sided transition validation: an incoming event is legal
// only if the whole timeline, with it inserted at its own position, stays legal: what came
// before and what comes after. Pure; the caller supplies the worker's locked timeline and
// stamps from loadWorkerTimeline (timeline.ts); a correction's set of candidates is judged as
// one timeline. Only a `rejected` verdict is permanent; anything thrown here is an internal
// error the device retries, never a rejection.
import {
  replay,
  LedgerInconsistentError,
  type LaborEvent,
  type Replay,
  type ViolationCode,
} from "./fold";

export type RejectionCode =
  | ViolationCode
  // The candidate is legal where it lands, but an event already accepted no longer is.
  | "breaks_following_event"
  // A correction that would not be the effective one: accepting it would change nothing.
  | "correction_superseded"
  // A correction that would carry its event into another session.
  | "correction_moves_session"
  // A pause, resume or end naming a job other than its session's.
  | "job_id_mismatch";

export type Verdict =
  | { verdict: "accepted" }
  | {
      verdict: "rejected";
      code: RejectionCode;
      conflictingEventId?: string;
      // The candidate the rejection is about: the one the timeline breaks at, or the first of
      // the set when an accepted event breaks instead.
      eventId: string;
    };

export type ValidationContext = {
  workerId: string;
  // The newest receipt stamp committed for the worker when its lock was taken, or null.
  baselineStamp: Date | null;
  // The stamp this transaction writes on every event it accepts for the worker.
  receivedAt: Date;
};

const rejected = (
  code: RejectionCode,
  conflictingEventId: string | undefined,
  eventId: string,
): Verdict => ({
  verdict: "rejected",
  code,
  ...(conflictingEventId === undefined ? {} : { conflictingEventId }),
  eventId,
});

// `existing` is the locked timeline plus anything this transaction already accepted for the
// worker. Duplicates are the caller's: an id already present is a programmer error here.
export function validateEvent(
  ctx: ValidationContext,
  existing: readonly LaborEvent[],
  candidate: LaborEvent,
): Verdict {
  return validateEvents(ctx, existing, [candidate]);
}

// A set of candidates validated as one timeline (an office correction that
// needs two events at once): legal only if the whole timeline with every candidate in place is
// legal, whatever an intermediate state would be. The single-event check above is its
// one-element case, so push and the office correction run one algorithm. A rejection names the
// candidate it is about in `eventId`; a set is accepted or rejected whole.
export function validateEvents(
  ctx: ValidationContext,
  existing: readonly LaborEvent[],
  candidates: readonly LaborEvent[],
): Verdict {
  if (candidates.length === 0) throw new Error("validateEvents needs a candidate");
  const ids = new Set(candidates.map((c) => c.id));
  if (ids.size !== candidates.length)
    throw new Error("candidate ids repeat within a set");
  for (const candidate of candidates) assertPreconditions(ctx, existing, candidate);

  const before = replay(existing);
  if (before.violation !== null) throw new LedgerInconsistentError(before.violation);

  const all = [...existing, ...candidates];
  const after = replay(all);
  const v = after.violation;
  if (v !== null) {
    return ids.has(v.sourceEventId)
      ? rejected(v.code, v.priorSourceEventId, v.sourceEventId)
      : rejected("breaks_following_event", v.sourceEventId, candidates[0]!.id);
  }

  // Hours of no length keep their end. An earlier start added later would find it at the
  // instant of the next start, and read it as its own (fold.ts, endFirst).
  for (const s of before.sessions) {
    if (s.endedAt?.getTime() !== s.startedAt.getTime()) continue;
    const end = s.eventSourceIds.at(-1)!;
    const now = after.sessionOf.get(end);
    if (now !== undefined && now !== s.rootEventId) {
      return rejected("breaks_following_event", end, candidates[0]!.id);
    }
  }

  for (const candidate of candidates) {
    const verdict = judgeCandidate(before, after, all, candidate);
    if (verdict !== null) return verdict;
  }
  return { verdict: "accepted" };
}

// The checks a legal replay does not make, for one candidate of a legal set.
function judgeCandidate(
  before: Replay,
  after: Replay,
  all: readonly LaborEvent[],
  candidate: LaborEvent,
): Verdict | null {
  const at = (code: RejectionCode, conflictingEventId?: string) =>
    rejected(code, conflictingEventId, candidate.id);
  const root = candidate.correctsEventId;
  if (root !== null) {
    // A legal replay does not mean the candidate is in effect: a batch-mate with the same
    // stamp and a higher id beats it.
    const winner = after.winners.get(root);
    if (winner !== candidate.id) return at("correction_superseded", winner);
    if (candidate.type !== "started") {
      // Judged against the version in effect before this correction, so it is decidable
      // without the root's original position (which later events may have made illegal).
      const was = before.sessionOf.get(before.winners.get(root) ?? root);
      const now = after.sessionOf.get(candidate.id);
      if (was !== now) return at("correction_moves_session", was);
    }
  } else if (candidate.type !== "started" && candidate.type !== "voided") {
    // Only an ordinary event is held to its session's job, and only now: a later start
    // correction re-attributes the session and never re-judges it. Any job the start has
    // carried will do: a phone that captured a pause or an end before it learned the
    // office moved the session sends the job it knew, and refused it would be refused for good.
    const opened = after.sessionOf.get(candidate.id);
    const session = after.sessions.find((s) => s.rootEventId === opened);
    if (session !== undefined && session.jobId !== candidate.jobId) {
      const carried = all.some(
        (e) =>
          e.type === "started" &&
          (e.id === opened || e.correctsEventId === opened) &&
          e.jobId === candidate.jobId,
      );
      if (!carried) return at("job_id_mismatch", session.startedSourceEventId);
    }
  }
  return null;
}

// Violations of these are bugs in the caller, not illegal events: they throw.
function assertPreconditions(
  ctx: ValidationContext,
  existing: readonly LaborEvent[],
  candidate: LaborEvent,
) {
  const received = ctx.receivedAt.getTime();
  const baseline = ctx.baselineStamp?.getTime() ?? null;
  if (baseline !== null && received <= baseline) {
    throw new Error("receivedAt must be later than the worker's baseline stamp");
  }
  if (candidate.workerId !== ctx.workerId)
    throw new Error("candidate is another worker's");
  if (candidate.serverTimestamp.getTime() !== received) {
    throw new Error("candidate must carry this transaction's receivedAt");
  }
  for (const e of existing) {
    if (e.workerId !== ctx.workerId)
      throw new Error("timeline holds another worker's event");
    if (e.id === candidate.id)
      throw new Error("candidate id already recorded: a duplicate");
    // Freshness against the locked baseline, not the growing batch: batch-mates accepted in
    // this transaction share receivedAt and are allowed.
    const stamp = e.serverTimestamp.getTime();
    if (stamp !== received && (baseline === null || stamp > baseline)) {
      throw new Error("timeline event stamped after the locked baseline");
    }
  }
}

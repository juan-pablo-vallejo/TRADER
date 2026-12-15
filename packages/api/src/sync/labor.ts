// One labor event from a push, in the record's own transaction: the caller's own id first;
// the scope under row locks; the worker's timeline under its lock; the id again; the time it
// claims against its receipt; two-sided validation; its flags; the insert, flags with it.
// An accepted event counts toward hours at once. Answers `accepted` or `duplicate` with an
// acknowledgement of fixed facts only, or `rejected` with a code, writing nothing. Anything
// thrown is the loop's: the record is omitted and retried.
import { entries } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { type z } from "zod";

import type { Tx } from "../core/context";
import type { LaborEvent } from "../labor/fold";
import { assertReadCommitted, loadWorkerTimeline } from "../labor/timeline";
import { validateEvent, type RejectionCode } from "../labor/validate";
import type { AppUser } from "../core/resolve-user";
import type { LaborPayload, laborAck } from "../contract/labor";
import { servedPlace } from "../contract/places";
import {
  capturedOfflineIn,
  judgeEventTime,
  laborReasons,
  type EntryFlag,
  type Skew,
} from "./flags";
import { judgeStart, lockShift, scheduleEnforced } from "./schedule";
import { lockPushScope, mayRecordLabor } from "./scope";

export { laborAck, laborPayloadV1, type LaborPayload } from "../contract/labor";

export type LaborRecord = { id: string; schemaVersion: number; payload: LaborPayload };

export type LaborRejection =
  | RejectionCode
  | "id_conflict"
  | "not_permitted"
  // Timed later than its receipt by more than the tolerance. Nothing is written; the record
  // stays on the device under its id and the office recovers the hours (labor.correct).
  | "time_in_future"
  // Under schedule enforcement: a start, captured with a connection, that no shift of the
  // worker's admits on that job at that minute. Nothing is written; they ask the office.
  | "not_scheduled";

type LaborResult =
  | { result: "accepted" | "duplicate"; ack: z.infer<typeof laborAck> }
  | { result: "rejected"; code: LaborRejection; conflictingId?: string };

type Prior = typeof entries.$inferSelect;

const rejected = (code: LaborRejection, conflictingId?: string): LaborResult => ({
  result: "rejected",
  code,
  ...(conflictingId === undefined ? {} : { conflictingId }),
});

// The same event: the caller as initiator and every column the device fixed, the schema
// version it was written in included. Not the receipt stamp or the skew, which are the
// server's. A row stored with no location matches whatever location is sent: where the
// stamps were off the server dropped it (step 7), and the switch may have moved since, so
// the resend cannot be re-judged; a row stored with one must be sent the same one.
const same = (row: Prior, user: AppUser, r: LaborRecord) => {
  const p = r.payload;
  const unstamped =
    row.locationLat === null &&
    row.locationLng === null &&
    row.locationAccuracyM === null;
  return (
    row.initiatorUserId === user.id &&
    row.workerId === p.workerId &&
    row.jobId === p.jobId &&
    row.type === p.type &&
    row.clientTimestamp.getTime() === p.clientTimestamp.getTime() &&
    (unstamped ||
      (row.locationLat === (p.location?.lat ?? null) &&
        row.locationLng === (p.location?.lng ?? null) &&
        row.locationAccuracyM === (p.location?.accuracyM ?? null))) &&
    row.timeSetByUser === p.timeSetByUser &&
    row.capturedOffline === p.capturedOffline &&
    row.schemaVersion === r.schemaVersion
  );
};

async function byId(tx: Tx, id: string): Promise<Prior | undefined> {
  const [row] = await tx.select().from(entries).where(eq(entries.id, id));
  return row;
}

// The acknowledgement, as stored: the flags are the row's own, fixed at write.
function ack(result: "accepted" | "duplicate", row: Prior): LaborResult {
  return {
    result,
    ack: {
      id: row.id,
      serverTimestamp: row.serverTimestamp,
      clockSkewed: row.clockSkewed,
      flags: row.flags,
    },
  };
}

const answerFor = (row: Prior, user: AppUser, r: LaborRecord): LaborResult =>
  same(row, user, r) ? ack("duplicate", row) : rejected("id_conflict");

export async function pushLaborEvent(
  tx: Tx,
  user: AppUser,
  r: LaborRecord,
  skew: Skew,
): Promise<LaborResult> {
  await assertReadCommitted(tx, "sync.push");
  const p = r.payload;

  // 1. The caller's own record first: a retry after a demotion or a move to another job answers as
  // the first push did. Another initiator's row is not revealed before the scope passes.
  const prior = await byId(tx, r.id);
  if (prior !== undefined && prior.initiatorUserId === user.id) {
    return answerFor(prior, user, r);
  }

  // 2. Authority, from rows locked now (sync/scope.ts). Whether the schedule decides a start
  // is the company's setting, read here; with it off nothing reads a shift.
  const enforced = p.type === "started" && (await scheduleEnforced(tx));
  const scope = await lockPushScope(tx, user, p.jobId);
  if (!mayRecordLabor(scope, user, p.workerId, p.type)) return rejected("not_permitted");

  // 3. The worker's ledger, with no other labor writer for them.
  const timeline = await loadWorkerTimeline(tx, p.workerId);

  // 4. Again, under the lock: a concurrent push of this id may have committed meanwhile.
  const again = await byId(tx, r.id);
  if (again !== undefined) {
    return again.initiatorUserId === user.id
      ? answerFor(again, user, r)
      : rejected("id_conflict");
  }

  // 5. The time the event claims, against the receipt it will be stored with. After the
  // caller's own id and the scope, so a retry never re-judges and a caller out of scope learns
  // nothing; before validation, so a future time is named as that. A flagged event goes on at
  // its captured time: the flag is the per-push reading or this one (reasons.ts).
  const offline = capturedOfflineIn(p, skew.deviceNow);
  const time = judgeEventTime({
    clientTimestamp: p.clientTimestamp,
    receivedAt: timeline.receivedAt,
    capturedOffline: offline,
    timeSetByUser: p.timeSetByUser,
  });
  if (time === "future") return rejected("time_in_future");
  const clockSkewed = skew.clockSkewed || time === "skewed";

  // 6. Two-sided validation with the event at its effective instant.
  const candidate: LaborEvent = {
    id: r.id,
    workerId: p.workerId,
    jobId: p.jobId,
    type: p.type,
    clientTimestamp: p.clientTimestamp,
    serverTimestamp: timeline.receivedAt,
    clockSkewed,
    voidsEventId: null,
    correctsEventId: null,
  };
  const verdict = validateEvent(
    {
      workerId: p.workerId,
      baselineStamp: timeline.baselineStamp,
      receivedAt: timeline.receivedAt,
    },
    timeline.events,
    candidate,
  );
  if (verdict.verdict === "rejected")
    return rejected(verdict.code, verdict.conflictingEventId);

  // 6. The schedule, where the company enforces it. Admitted, the start will lock its shift.
  // Not admitted and captured offline, it is stored under its own id at its recorded time,
  // flagged `unscheduled`, and counts unless the office corrects it: the pause, resume and
  // end behind it are judged against it and not refused in a chain. Any other start the
  // schedule does not admit is refused: the worker calls the office.
  let admittedOn: string | null = null;
  let unscheduled = false;
  if (enforced) {
    const start = await judgeStart(tx, p.workerId, p.jobId, p.clientTimestamp);
    if (start.admitted) admittedOn = start.shiftId;
    else if (offline) unscheduled = true;
    else return rejected("not_scheduled");
  }

  // 7. The entry's flags, written with it. Where this person's stamps are off, a location
  // the phone sent all the same is not kept, and its absence is no flag. The job's place is
  // the one it may be used at receipt: a `google` one read more than 30 days before is
  // none, so only a missing stamp is flagged.
  const stamp = scope!.stamps ? p.location : null;
  const flags: EntryFlag[] = laborReasons({
    type: p.type,
    corrected: false,
    capturedOffline: offline,
    timeSetByUser: p.timeSetByUser,
    stamped: scope!.stamps,
    stamp,
    job: servedPlace(scope!.place, timeline.receivedAt),
    clockSkewed,
    unscheduled,
  });

  // 8. No conflict target: the primary key ends here. Nothing comes back when a concurrent
  // push committed this id (seen above, then) or another tenant holds it (invisible): that is
  // `id_conflict`, and says nothing more.
  const [inserted] = await tx
    .insert(entries)
    .values({
      id: r.id,
      companyId: user.companyId,
      workerId: p.workerId,
      jobId: p.jobId,
      type: p.type,
      clientTimestamp: p.clientTimestamp,
      serverTimestamp: timeline.receivedAt,
      clockSkewed,
      // The per-push reading alone, signed; the receipt comparison's evidence is the row's
      // own two timestamps.
      clockSkewMs: skew.clockSkewMs,
      locationLat: stamp?.lat ?? null,
      locationLng: stamp?.lng ?? null,
      locationAccuracyM: stamp?.accuracyM ?? null,
      schemaVersion: r.schemaVersion,
      timeSetByUser: p.timeSetByUser,
      capturedOffline: p.capturedOffline,
      initiatorUserId: user.id,
      flags,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted === undefined) {
    const raced = await byId(tx, r.id);
    return raced !== undefined && raced.initiatorUserId === user.id
      ? answerFor(raced, user, r)
      : rejected("id_conflict");
  }

  // 9. The punch lock: the shift this start was admitted on keeps its job, day and times
  // from here, in the same transaction as the event that locked it.
  if (admittedOn !== null) await lockShift(tx, admittedOn, r.id);
  return ack("accepted", inserted);
}

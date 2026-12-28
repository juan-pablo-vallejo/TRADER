// What the office's correction editors send to `labor.correct`,
// built from what `labor.ledger` showed and nothing else. Pure: no React, no
// request. A correction names its root — the entry with no `correctsEventId`, or the one a
// correction names — and the entry the office saw in effect for it, which the server holds
// it to (`correction_stale`); it keeps its entry's type, and only a start may move to another
// job. An added entry goes on the session's job as the set leaves it. Times are entered as
// the company's clock read them (the contract's calendar.ts); an entry whose time was not touched keeps its
// instant to the millisecond.
import { dayIn, instantToWall, isWorkDay, wallToInstant } from "@trader/api/contract";
import type { AppRouter } from "@trader/api";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { uuidv7 } from "../../uuidv7";

type CorrectionInput = inferRouterInputs<AppRouter>["labor"]["correct"];
type Operation = CorrectionInput["operations"][number];
export type LedgerSession =
  inferRouterOutputs<AppRouter>["labor"]["ledger"]["sessions"][number];
export type LedgerEvent = LedgerSession["events"][number];

// An operation before it has an id.
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type Unminted = WithoutId<Operation>;

// The most one call takes (labor/correct.ts).
const MAX_OPERATIONS = 20;

type Positional = "started" | "paused" | "resumed" | "ended";
export type AddedType = Exclude<Positional, "started">;

// A session's editor: the wall time of each entry in effect by its id, the start's job, and
// the entries being added.
export type SessionDraft = {
  jobId: string;
  times: Record<string, string>;
  added: { type: AddedType; at: string }[];
};

type Built =
  | { ok: true; operations: Unminted[] }
  // `field` is the entry's id, or `added-N`, `start`, `end`: the control the time is in.
  | { ok: false; problem: "bad_time"; field: string }
  | { ok: false; problem: "too_many" };

type InEffect = LedgerEvent & { type: Positional };

// The entries a session is read from now, in the ledger's order: what a correction replaces.
export const inEffect = (session: LedgerSession): InEffect[] =>
  session.events.filter(
    (e): e is InEffect => e.effect === "in_effect" && e.type !== "voided",
  );

// A time as it was typed, or null: one the zone's clock never read, or on a day work cannot
// be on (the server refuses both).
const typedAt = (wall: string, timeZone: string): Date | null =>
  isWorkDay(wall.slice(0, 10)) ? wallToInstant(wall, timeZone) : null;

export const draftOf = (session: LedgerSession, timeZone: string): SessionDraft => ({
  jobId: session.job.id,
  times: Object.fromEntries(
    inEffect(session).map((e) => [e.id, instantToWall(e.clientTimestamp, timeZone)]),
  ),
  added: [],
});

// One set for everything the editor changed: a correction per entry whose time, or whose
// job on a start, differs from what was shown, then the added entries. Nothing changed is
// an empty set, which the screen answers itself.
export function sessionOperations(
  session: LedgerSession,
  draft: SessionDraft,
  timeZone: string,
): Built {
  const operations: Unminted[] = [];
  for (const e of inEffect(session)) {
    const wall = draft.times[e.id] ?? "";
    const timeChanged = wall !== instantToWall(e.clientTimestamp, timeZone);
    const jobChanged = e.type === "started" && draft.jobId !== e.job.id;
    if (!timeChanged && !jobChanged) continue;
    const at = timeChanged ? typedAt(wall, timeZone) : e.clientTimestamp;
    if (at === null) return { ok: false, problem: "bad_time", field: e.id };
    operations.push({
      kind: "correct",
      correctsEventId: e.correctsEventId ?? e.id,
      replacesEventId: e.id,
      type: e.type,
      jobId: e.type === "started" ? draft.jobId : e.job.id,
      clientTimestamp: at,
    });
  }
  for (const [i, added] of draft.added.entries()) {
    const at = typedAt(added.at, timeZone);
    if (at === null) return { ok: false, problem: "bad_time", field: `added-${i}` };
    operations.push({
      kind: "append",
      type: added.type,
      jobId: draft.jobId,
      clientTimestamp: at,
    });
  }
  if (operations.length > MAX_OPERATIONS) return { ok: false, problem: "too_many" };
  return { ok: true, operations };
}

// Hours nobody recorded: a clock in and, when the office knows it, the clock out, as one set.
export function missingHours(
  draft: { jobId: string; start: string; end: string },
  timeZone: string,
): Built {
  const start = typedAt(draft.start, timeZone);
  if (start === null) return { ok: false, problem: "bad_time", field: "start" };
  const operations: Unminted[] = [
    { kind: "append", type: "started", jobId: draft.jobId, clientTimestamp: start },
  ];
  if (draft.end !== "") {
    const end = typedAt(draft.end, timeZone);
    if (end === null) return { ok: false, problem: "bad_time", field: "end" };
    operations.push({
      kind: "append",
      type: "ended",
      jobId: draft.jobId,
      clientTimestamp: end,
    });
  }
  return { ok: true, operations };
}

// The work date a set puts its hours on: the company's day of the clock-in it writes, since
// hours stand on the day they start (labor/work-date.ts). Null when it writes none: they
// stay on the day they were on.
export function savedDay(
  operations: readonly Unminted[],
  timeZone: string,
): string | null {
  for (const op of operations)
    if (op.kind !== "void" && op.type === "started")
      return dayIn(op.clientTimestamp, timeZone);
  return null;
}

// The time worked a draft would give, breaks left out, as the times are typed: a preview
// beside the editor and never a figure of record (the server folds the ledger and rounds;
// labor/fold.ts, labor/hours.ts). The entries in effect at their typed times and the added
// ones, in time order, walked as the fold walks them: working from a clock in or a break
// end, stopped by a break start or the clock out. Null while a time is missing or
// impossible, or the order is not one a session can have: nothing is guessed. `open` says
// the last entry leaves the session on the clock: what is still being worked counts up to now,
// and a break still on does not.
export type Preview = { workedMs: number; open: boolean } | null;

type Mark = { type: Positional; at: Date | null };

export function previewOf(marks: readonly Mark[], now: number): Preview {
  if (marks.length === 0 || marks.some((m) => m.at === null)) return null;
  // Stable by time: two entries at one minute keep the order they were listed in.
  const ordered = marks
    .map((m, index) => ({ type: m.type, at: (m.at as Date).getTime(), index }))
    .sort((a, b) => a.at - b.at || a.index - b.index);
  let state: "idle" | "working" | "paused" | "ended" = "idle";
  let since = 0;
  let workedMs = 0;
  for (const m of ordered) {
    if (m.type === "started" && state === "idle") state = "working";
    else if (m.type === "paused" && state === "working") {
      workedMs += m.at - since;
      state = "paused";
    } else if (m.type === "resumed" && state === "paused") state = "working";
    else if (m.type === "ended" && (state === "working" || state === "paused")) {
      if (state === "working") workedMs += m.at - since;
      state = "ended";
    } else return null;
    since = m.at;
  }
  if (state === "working") workedMs += Math.max(0, now - since);
  return { workedMs, open: state !== "ended" };
}

// What was worked of a visit: the server's figure, and of one still going on, whose figure is of
// closed time alone, up to now.
export const workedOf = (session: LedgerSession, now: number): number =>
  (session.endedAt === null
    ? previewOf(
        inEffect(session).map((e) => ({ type: e.type, at: e.clientTimestamp })),
        now,
      )
    : null
  )?.workedMs ?? session.structuralWorkedMs;

export const sessionPreview = (
  session: LedgerSession,
  draft: SessionDraft,
  timeZone: string,
  now: number,
): Preview =>
  previewOf(
    [
      ...inEffect(session).map((e) => ({
        type: e.type,
        at: typedAt(draft.times[e.id] ?? "", timeZone),
      })),
      ...draft.added.map((a) => ({ type: a.type, at: typedAt(a.at, timeZone) })),
    ],
    now,
  );

export const missingPreview = (
  draft: { start: string; end: string },
  timeZone: string,
  now: number,
): Preview =>
  previewOf(
    [
      { type: "started", at: typedAt(draft.start, timeZone) },
      ...(draft.end === ""
        ? []
        : [{ type: "ended" as const, at: typedAt(draft.end, timeZone) }]),
    ],
    now,
  );

// The control a refusal is about, by the operation the server names (its `eventId`), so
// the sentence stands under that control: an entry's time by the entry's id, `job` for a
// start whose job alone moved, `added-N` for the Nth added entry, and `start` or `end` in
// the missing hours' form (`session` null). A void's set, an operation the set does not
// hold, or a refusal about none is about no one control: null.
export function refusedField(
  input: CorrectionInput,
  eventId: string | undefined,
  session: LedgerSession | null,
): string | null {
  const at = input.operations.findIndex((op) => op.id === eventId);
  const op = input.operations[at];
  if (op === undefined || input.operations.some((o) => o.kind === "void")) return null;
  if (op.kind === "void") return null;
  if (session === null) return op.type === "started" ? "start" : "end";
  if (op.kind === "correct") {
    const shown = inEffect(session).find((e) => e.id === op.replacesEventId);
    return shown !== undefined &&
      shown.clientTimestamp.getTime() === op.clientTimestamp.getTime()
      ? "job"
      : op.replacesEventId;
  }
  const appended = input.operations.slice(0, at).filter((o) => o.kind === "append");
  return `added-${appended.length}`;
}

// A void names the session's root. An open session is ended first, in the same set: the
// server refuses a void that leaves its session open (labor/correct.ts), since its
// worker would stay clocked in. The end is a minute before this browser's now, so a clock up
// to a minute ahead of the server's is no future time (more is refused time_in_future), and
// never before the session's last entry.
export function voidOperation(
  session: LedgerSession,
  now: number = Date.now(),
): Unminted[] {
  const theVoid: Unminted = { kind: "void", voidsEventId: session.rootEventId };
  if (session.complete) return [theVoid];
  const last = Math.max(...inEffect(session).map((e) => e.clientTimestamp.getTime()));
  return [
    {
      kind: "append",
      type: "ended",
      jobId: session.job.id,
      clientTimestamp: new Date(Math.max(last, now - 60_000)),
    },
    theVoid,
  ];
}

// Gives a set its ids (UUIDv7, from the client that originates the
// record), one millisecond apart in the set's order: two entries at the same time are placed
// by id, so the ids must sort as the office listed them. The same set for the same person
// gets the same ids again, so a send that was never answered is sent again as itself and
// the server answers `duplicate`; anything changed is a new set under new ids.
export function createMinter(
  mint: (ms: number) => string = uuidv7,
  now: () => number = Date.now,
) {
  let last: { key: string; input: CorrectionInput } | null = null;
  return (workerId: string, operations: Unminted[]): CorrectionInput => {
    const key = JSON.stringify([workerId, operations]);
    if (last?.key === key) return last.input;
    const at = now();
    const input: CorrectionInput = {
      workerId,
      operations: operations.map((op, i) => ({ ...op, id: mint(at + i) }) as Operation),
    };
    last = { key, input };
    return input;
  };
}

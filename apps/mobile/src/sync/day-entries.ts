// The day's entries as Today lists them: the person's own, from the last pull and from this
// phone's records, one row an entry, each with where it stands. Pure, and it only reads: what
// a tap writes, and when it is sent, is capture's and the sync cycle's.
import { type LaborPayload, type PullOutput, wallClock } from "@trader/api/contract";

import type { ClockState } from "./clock";
import { answered, inEffect } from "./today";
import type { OutboxRecord } from "./types";

// Where an entry stands, in the chip's words.
export type EntryState = "sent" | "saved" | "sending" | "refused";

// One the server accepted is sent, whether or not a pull has brought it yet. One not answered
// is on its way only while a cycle sends (today.ts, sendingNow): what an app closed in the
// middle of a push left behind is saved here.
export const entryState = (record: OutboxRecord, sending: boolean): EntryState =>
  record.standing === "rejected"
    ? "refused"
    : record.standing === "settled"
      ? "sent"
      : sending
        ? "sending"
        : "saved";

export type DayEntry = {
  // The entry's own, which it keeps when the office gives it another time.
  id: string;
  type: LaborPayload["type"];
  jobId: string;
  at: Date;
  // The day it is of, on the company's calendar.
  day: string;
  state: EntryState;
};

type Session = PullOutput["sessions"][number];

// Whether an entry of the pull is of this session, by the entry's own id and its time. Two
// sessions may touch: a clock-out at the instant the next one starts is the first's.
function isOf(
  session: Session,
  entry: { id: string; type: LaborPayload["type"]; at: number },
): boolean {
  if (entry.type === "started") return entry.id === session.rootEventId;
  const from = session.startedAt.getTime();
  const to = session.endedAt?.getTime() ?? Number.POSITIVE_INFINITY;
  if (entry.at < from || entry.at > to) return false;
  return entry.type !== "ended" || entry.at > from || to === from;
}

// The entries of the company's present day, and those of the session open now where it began
// on an earlier one; what the server refused first, then the newest. An entry the pull shows
// is read there, with the time and the job the office last gave it; one it does not show yet,
// from this phone's record. A session the office voided is left out, and so is a refused entry
// once the office has dealt with it. An entry stamped past today is of today: nothing is made
// later than now, and the phone's clock ran ahead.
export function dayEntries(input: {
  data: PullOutput;
  records: readonly OutboxRecord[];
  clock: ClockState;
  now: number;
  // What waits here is on its way (today.ts, sendingNow).
  sending: boolean;
}): DayEntry[] {
  const { data, records, clock, sending } = input;
  const dayOf = (at: Date) => wallClock(at, data.company.timezone).day;
  const today = dayOf(new Date(input.now));
  const open = clock.status === "off" ? null : clock.since.getTime();

  const shown = new Set(data.events.map((e) => e.id));
  const pulled = [...inEffect(data.events)].flatMap(([id, e]) => {
    const type = e.type as LaborPayload["type"];
    const at = e.clientTimestamp;
    const session = data.sessions.find((s) => isOf(s, { id, type, at: at.getTime() }));
    if (session?.voided === true) return [];
    const jobId = session?.jobId ?? e.jobId;
    return [{ id, type, jobId, at, day: dayOf(at), state: "sent" as const }];
  });
  const kept = records
    .filter(
      (r) =>
        !shown.has(r.id) && !(r.standing === "rejected" && answered(r, data, records)),
    )
    .map((r) => ({
      id: r.id,
      type: r.payload.type,
      jobId: r.payload.jobId,
      at: r.payload.clientTimestamp,
      day: dayOf(r.payload.clientTimestamp),
      state: entryState(r, sending),
    }));

  return [...pulled, ...kept]
    .filter((e) => e.day >= today || (open !== null && e.at.getTime() >= open))
    .sort(
      (a, b) =>
        Number(b.state === "refused") - Number(a.state === "refused") ||
        b.at.getTime() - a.at.getTime() ||
        (a.id < b.id ? 1 : -1),
    );
}

// The entry the clock's own line is about: the running break's start, else the clock-in.
export const clockEntry = (
  entries: readonly DayEntry[],
  clock: ClockState,
): DayEntry | null =>
  clock.status === "off"
    ? null
    : (entries.find(
        (e) =>
          e.state !== "refused" &&
          (clock.status === "paused"
            ? e.type === "paused"
            : e.type === "started" && e.at.getTime() === clock.since.getTime()),
      ) ?? null);

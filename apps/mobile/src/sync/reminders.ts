// Shift reminders: the notifications the phone schedules for itself, decided whole from the
// shifts in the last pull, the clock's state, the entries still on the phone and the time.
// Pure: no notification is touched here (reminders.tsx does that with what this answers). No
// server, no push token, no location in the background: the phone's own alarm, set from what
// it already holds.
//
// Three kinds. Fifteen minutes before a shift's start, when nobody has clocked in on it. At a
// shift's end, while the clock is still running on its job. And once an entry has waited on
// the phone for 30 minutes: the app sends only while it is open (engine.ts, askedInFront), so
// the office is without a clock-out saved with no signal until the person opens it again. The
// set is decided again after every pull and every tap, so a clock-in takes the start reminder
// away and puts the end one in its place, and a clock-out takes that away too.
import { instantNear, wallClock } from "@trader/api/contract";
import type { PullOutput, Role } from "@trader/api/contract";

import { wallTime } from "../format";
import type { Catalog, Language } from "../i18n/catalog";
import { type ClockState, isSwitch } from "./clock";
import { waits } from "./today";
import type { OutboxRecord } from "./types";

type Shift = PullOutput["shifts"][number];

type Reminder = {
  // Stable for one shift and one kind at one time, in one language: scheduling the same set
  // twice changes nothing, and a shift whose time the office moved is a different reminder, as
  // is each once the app's language changes. An unsent entry's says which words it has, and
  // its time, which is read back from it (unsentAt).
  id: string;
  at: Date;
  // Its time has come, within the last few minutes. No exact-alarm permission is asked
  // for, so the phone may deliver a reminder a little late: one that is due is left
  // pending and never set again (reconcile below). Without this the next pull would cancel
  // a reminder the phone was about to show.
  due: boolean;
} & (
  | {
      kind: "start" | "end";
      shiftId: string;
      jobName: string;
      // The shift's own wall-clock time, `HH:MM`, for the sentence.
      wall: string;
    }
  // `clockOut`: a clock-out is among the entries that wait.
  | { kind: "unsent"; clockOut: boolean }
);

// How long after its time a reminder is still left for the phone to deliver.
const LATE_MS = 15 * 60_000;

// How long before a shift's start its reminder comes: time to get there and clock in.
export const LEAD_MS = 15 * 60_000;

// How long an entry waits on the phone before its reminder comes, and comes again.
const UNSENT_MS = 30 * 60_000;
const UNSENT = "shift-unsent:";

// iOS keeps 64 pending notifications for an app and silently drops the rest. Two weeks of
// shifts is far under it; the cap is here so a strange schedule cannot starve the nearest.
export const MAX_REMINDERS = 40;

const idOf = (kind: "start" | "end", language: Language, shift: Shift, at: Date) =>
  `shift-${kind}:${language}:${shift.id}:${String(at.getTime())}`;

// An id less its language: the same reminder, whichever language it was set in.
const anyLanguage = (id: string) => id.replace(/:(?:en|es):/, ":");

// The times of the unsent entry's reminders among these ids, with these words or with any.
const unsentTimes = (ids: readonly string[], words = UNSENT): number[] =>
  ids
    .filter((id) => id.startsWith(words))
    .map((id) => Number(id.slice(id.lastIndexOf(":") + 1)));

// When the one reminder of the entries that wait comes: 30 minutes after the oldest was made.
//
// That moment past, the app has been open since and the entry still waits: 30 minutes from
// now, and the one so set stands until it has come, or each minute's decision would put it
// off. The same where that moment is more than 30 minutes ahead, which only a phone's clock
// set back since the tap makes it.
//
// With nobody looking at the app (a phone wakes it as it reaches a jobsite: arrival-task.ts)
// nothing changes: the one set, or shown and not yet answered by opening the app, stands.
function unsentAt(
  waiting: readonly OutboxRecord[],
  words: string,
  held: { pending: readonly string[]; shown: readonly string[]; inFront: boolean },
  now: number,
): number | null {
  const oldest = Math.min(...waiting.map((r) => r.payload.clientTimestamp.getTime()));
  const first = oldest + UNSENT_MS;
  if (first > now && first <= now + UNSENT_MS) return first;
  const set = unsentTimes(held.pending);
  if (!held.inFront) return set[0] ?? unsentTimes(held.shown)[0] ?? null;
  return (
    set.find((t) => t > now && t <= now + UNSENT_MS) ??
    // One whose time has come is the phone's to deliver while its words are still right. With
    // other words it would be taken back and, its time past, never set again (reconcile).
    unsentTimes(held.pending, words).find((t) => t > now - LATE_MS && t <= now) ??
    now + UNSENT_MS
  );
}

export function reminders(input: {
  // The phone's permission never given: nothing is scheduled at all.
  enabled: boolean;
  // An admin never clocks and is never scheduled: nothing is scheduled for one, whatever a
  // pull still holds from before they were made an admin.
  role: Role;
  shifts: readonly Shift[];
  clock: ClockState;
  // The clock by notification is on: while working, it says every end of the shifts on the
  // clock's job itself, as the one offer to clock out or as a plain reminder beside
  // another offer (sync/arrival.ts), and no reminder of an end is set here beside it. On a
  // break it says nothing, and the plain reminder here stands.
  offersOut: boolean;
  // Every entry of the person's still on the phone, oldest first, as its store has them.
  records: readonly OutboxRecord[];
  // The ids of the notifications the phone holds: set for later, and shown and still listed.
  pending: readonly string[];
  shown: readonly string[];
  // The app is in front: somebody has it open.
  inFront: boolean;
  // The app's own, which the words are set in (reminderWords).
  language: Language;
  timeZone: string;
  now: number;
}): Reminder[] {
  if (!input.enabled || input.role === "admin") return [];
  const { clock, language, timeZone, now } = input;
  const today = wallClock(new Date(now), timeZone).day;
  const out: Reminder[] = [];
  const waiting = input.records.filter(waits);
  // A job switch is written with an end too, and leaves the person on the clock.
  const clockOut = waiting.some(
    (r, i) => r.payload.type === "ended" && !isSwitch(r, waiting[i + 1]),
  );
  const words = `${UNSENT}${clockOut ? "clock-out" : "hours"}:`;
  const unsent = waiting.length === 0 ? null : unsentAt(waiting, words, input, now);
  if (unsent !== null) {
    out.push({
      id: `${words}${language}:${String(unsent)}`,
      kind: "unsent",
      at: new Date(unsent),
      clockOut,
      due: unsent <= now,
    });
  }
  for (const shift of input.shifts) {
    const start = instantNear(shift.workDate, shift.start, timeZone);
    const end = instantNear(shift.workDate, shift.end, timeZone);
    // On the clock on this shift's job, today, before it ends: this is the shift being
    // worked, whether the clock-in came early, on time or late.
    const working =
      clock.status !== "off" &&
      clock.jobId === shift.job.id &&
      shift.workDate === today &&
      end.getTime() > now - LATE_MS;
    if (working) {
      if (input.offersOut && clock.status === "working") continue;
      out.push({
        id: idOf("end", language, shift, end),
        kind: "end",
        at: end,
        shiftId: shift.id,
        jobName: shift.job.name,
        wall: shift.end,
        due: end.getTime() <= now,
      });
      continue;
    }
    // Somebody clocked in on it already (the server locked it), or its start is well
    // past: there is nothing left to remind of.
    if (shift.locked || start.getTime() <= now - LATE_MS) continue;
    const ahead = new Date(start.getTime() - LEAD_MS);
    out.push({
      id: idOf("start", language, shift, ahead),
      kind: "start",
      at: ahead,
      shiftId: shift.id,
      jobName: shift.job.name,
      wall: shift.start,
      due: ahead.getTime() <= now,
    });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}

// What to change so the phone's pending reminders are exactly `wanted`: ours that are no
// longer wanted go, wanted ones not yet pending are added, and the rest are left alone.
// `pending` is every identifier the phone holds; only those that are ours are judged. A
// due reminder is kept while it is pending, whichever language it was set in, and never set
// anew: once the phone has shown it, it is no longer pending, and setting it again would show
// it again.
export function reconcile(
  pending: readonly string[],
  wanted: readonly Reminder[],
): { cancel: string[]; schedule: Reminder[] } {
  const ours = pending.filter((id) => id.startsWith("shift-"));
  const want = new Set(wanted.map((r) => r.id));
  const due = new Set(wanted.filter((r) => r.due).map((r) => anyLanguage(r.id)));
  const have = new Set(ours);
  return {
    cancel: ours.filter((id) => !want.has(id) && !due.has(anyLanguage(id))),
    schedule: wanted.filter((r) => !r.due && !have.has(r.id)),
  };
}

// The shown reminders of an unsent entry to take off the phone's list: nothing waits any more,
// or the next one is set. A shift's stays until the person takes it off.
export const takenBack = (
  shown: readonly string[],
  wanted: readonly Reminder[],
): string[] => {
  const stands = new Set(wanted.map((r) => anyLanguage(r.id)));
  return shown.filter((id) => id.startsWith(UNSENT) && !stands.has(anyLanguage(id)));
};

// What a reminder says, in the language chosen in the app.
export function reminderWords(
  r: Reminder,
  t: Catalog["reminders"],
  language: string,
): { title: string; body: string } {
  if (r.kind === "unsent") {
    return { title: r.clockOut ? t.unsentClockOut : t.unsentHours, body: t.unsentBody };
  }
  const time = wallTime(r.wall, language);
  return r.kind === "start"
    ? { title: t.startTitle(r.jobName), body: t.startBody(time) }
    : { title: t.endTitle(r.jobName), body: t.endBody(time) };
}

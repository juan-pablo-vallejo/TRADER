// What the Schedule tab works out from `shift.week`'s answers and the minute, on the
// company's clock. Pure: the screen draws what these answer, and the server judges every
// write (the office's own procedures, as apps/web's schedule-view.ts reads them).
import {
  addDays,
  compareNames,
  editedShift,
  lastShift,
  planOf,
  samePlan,
  type ShiftPlan,
} from "@trader/api/contract";

import type { Api } from "../api";
import { textClass } from "../layout";
import {
  minutes,
  offeredEnd,
  QUARTER,
  quarterAfter,
  refusalOf,
  type Refusal,
  wall,
} from "../sync/crew";
import { size, space } from "../theme";
import type { Kept } from "./kept";

export type Week = Awaited<ReturnType<Api["shift"]["week"]["query"]>>;
export type WeekShift = Week["shifts"][number];
// A shift as a `stale` answer says it is stored now.
export type Stored = Omit<WeekShift, "locked" | "copyId">;
type CreateInput = Parameters<Api["shift"]["create"]["mutate"]>[0];
type UpdateInput = Parameters<Api["shift"]["update"]["mutate"]>[0];
export type RemoveInput = Parameters<Api["shift"]["remove"]["mutate"]>[0];
type Now = { day: string; minute: string };

const USUAL = { start: "07:00", end: "15:30" };

// The seven days of the week that starts on a Monday.
export const weekDays = (weekStart: string): string[] =>
  Array.from({ length: 7 }, (_, n) => addDays(weekStart, n));

// How many of the week's days stand in a row of its strip: all seven where each is a whole
// 48 pt target between the page's edges, else four (Monday to Thursday over Friday to
// Sunday), as at any larger text (layout.ts), whose words need the room.
export function stripColumns(windowWidth: number, fontScale: number): 7 | 4 {
  const seven = windowWidth - 2 * space[4] >= 7 * size.target;
  return seven && textClass(fontScale) === "default" ? 7 : 4;
}

// The space between the days: the page's own, or the less that is left beside seven whole
// targets, so Sunday is never past the page's edge; half the page's at the largest text, where
// "Wed" fills its day.
export function stripGap(windowWidth: number, fontScale: number): number {
  if (textClass(fontScale) === "huge") return space[1];
  const columns = stripColumns(windowWidth, fontScale);
  const left = windowWidth - 2 * space[4] - columns * size.target;
  return Math.min(space[2], left / (columns - 1));
}

// A day's shifts, as the office lists them: by start, then end, then the person's name.
export function shiftsOn(week: Week, day: string): WeekShift[] {
  return week.shifts
    .filter((s) => s.workDate === day)
    .sort(
      (a, b) =>
        a.expectedStart.localeCompare(b.expectedStart) ||
        a.expectedEnd.localeCompare(b.expectedEnd) ||
        compareNames(a.worker.name, b.worker.name) ||
        a.id.localeCompare(b.id),
    );
}

// Offered only while it is a job a shift may still name.
export const offeredJob = (
  last: string | null,
  openJobIds: readonly string[],
): string | null => (last !== null && openJobIds.includes(last) ? last : null);

// The hours a new shift opens with: the usual day on any other day; today, Crew's, from
// the quarter hour at or after now once the usual start has passed.
export function offeredTimes(
  day: string,
  now: Now,
  usual = USUAL,
): { start: string; end: string } {
  if (day !== now.day || now.minute <= usual.start) return usual;
  const start = quarterAfter(now.minute);
  return { start, end: offeredEnd(start, usual.end) };
}

// What a new shift for a person opens with, as the office's form has it (apps/web's
// schedule-view.ts, offeredShift): the job and the hours of their latest shift in the weeks
// this phone has kept (the contract's lastShift), the job only while it is one a shift may
// still name. Today the hours still start from now once that start has passed. With no
// shift of theirs kept, or nobody chosen yet: no job, and the usual day. `filled`: there is
// such a shift, and the form says what it filled in (filledIn).
export function offeredShift(
  weeks: readonly (Week | null | undefined)[],
  personId: string | null,
  openJobIds: readonly string[],
  day: string,
  now: Now,
): { jobId: string | null; start: string; end: string; filled: boolean } {
  const last = personId === null ? null : lastShift(weeks, personId);
  if (last === null) return { jobId: null, ...offeredTimes(day, now), filled: false };
  return {
    jobId: offeredJob(last.job.id, openJobIds),
    ...offeredTimes(day, now, { start: last.expectedStart, end: last.expectedEnd }),
    filled: true,
  };
}

// What of the form that shift filled in, by its sentence (i18n, crew.form): not a job that no
// shift may name any more, and nothing the admin had set by hand before.
export const filledIn = (
  given: { jobId: string | null },
  byHand: { job: boolean; hours: boolean },
): "lastFilled" | "lastJob" | "lastHours" | null =>
  given.jobId !== null && !byHand.job
    ? byHand.hours
      ? "lastJob"
      : "lastFilled"
    : byHand.hours
      ? null
      : "lastHours";

// What a new shift still lacks, by its sentence (i18n, crew.form); null once it has both.
export const lacking = (
  personId: string | null,
  jobId: string | null,
): "pickBoth" | "pickPerson" | "pickJob" | null =>
  personId !== null
    ? jobId === null
      ? "pickJob"
      : null
    : jobId === null
      ? "pickBoth"
      : "pickPerson";

// Where "End early at" starts: the time now while the shift is under way, as the office
// offers it, else the quarter hour before its end, the nearest end the server takes.
export function endEarlyOffered(shift: WeekShift, now: Now): string {
  const underWay =
    shift.workDate === now.day &&
    shift.expectedStart <= now.minute &&
    now.minute < shift.expectedEnd;
  if (underWay) return now.minute;
  return wall(
    Math.max(minutes(shift.expectedStart) + 1, minutes(shift.expectedEnd) - QUARTER),
  );
}

// An end the server would refuse, said before it is sent.
export function endEarlyProblem(
  shift: WeekShift,
  at: string,
): "not_earlier" | "not_after_start" | null {
  if (at >= shift.expectedEnd) return "not_earlier";
  if (at <= shift.expectedStart) return "not_after_start";
  return null;
}

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// A removed shift planned again, as the office's Undo does: the same person, job, day and
// hours under its own id, so a second send is the same shift. A shift made with an id the
// server does not plan under (not a UUIDv7) takes a new one.
export function restoreOf(shift: WeekShift, mint: () => string): CreateInput {
  return {
    userId: shift.worker.id,
    jobId: shift.job.id,
    expectedStart: shift.expectedStart,
    expectedEnd: shift.expectedEnd,
    days: [{ id: V7.test(shift.id) ? shift.id : mint(), workDate: shift.workDate }],
  };
}

// The shift a sheet works from: as it was when the sheet opened, whatever the week has read
// since, but for one someone has clocked in on meanwhile, shown as it is now.
export const sheetShift = (held: WeekShift, week: Week | null): WeekShift =>
  week?.shifts.find((s) => s.id === held.id && s.locked) ?? held;

// A shift as the office holds it after a save here, from the week read again since: null while
// that read has not come, and once the shift is in this week no more.
export const storedNow = (
  week: Pick<Kept<Week>, "value" | "stale">,
  id: string,
): WeekShift | null =>
  week.stale ? null : (week.value?.shifts.find((s) => s.id === id) ?? null);

// A shift's sheet, saved: what is sent, and what Undo sends to put it back. Each says what
// it saw, so neither writes over what somebody else changed meanwhile. The person and the
// job are named only when they change, there and back: named, the server holds them to a new
// shift's rules, and keeping them is always allowed.
export function editOf(
  shift: WeekShift,
  form: ShiftPlan,
): { same: boolean; to: UpdateInput; back: UpdateInput } {
  const was = planOf(shift);
  const write = (
    seen: ShiftPlan,
    { userId, jobId, ...when }: ShiftPlan,
  ): UpdateInput => ({
    shiftId: shift.id,
    ...when,
    ...(userId === seen.userId ? {} : { userId }),
    ...(jobId === seen.jobId ? {} : { jobId }),
    seen,
  });
  return { same: samePlan(form, was), to: write(was, form), back: write(form, was) };
}

// Hours the server would refuse, said before they are sent. Only a sheet that went on over
// what somebody else stored (carriedOn) holds such: a start chosen here, and their end.
export const editProblem = (form: ShiftPlan): "not_after_start" | null =>
  form.expectedEnd <= form.expectedStart ? "not_after_start" : null;

// A shift's end as its arrows move it: never back to its start, and always later, which is
// the way out of such hours.
export const steppedEnd = (start: string, end: string, next: string): string =>
  next > start || next > end ? next : end;

// A shift taken away, only as the sheet showed it.
export const removalOf = (shift: WeekShift): RemoveInput => ({
  shiftId: shift.id,
  seen: planOf(shift),
});

// A save or a removal stopped because somebody else changed the shift: the sheet goes on
// over the shift as it is stored now, with what was chosen in it, and a second press goes
// through. `conflicts` are the fields both changed.
export function carriedOn(
  shift: WeekShift,
  form: ShiftPlan,
  stored: Stored,
): { shift: WeekShift; form: ShiftPlan; conflicts: (keyof ShiftPlan)[] } {
  const now = { ...shift, ...stored };
  const { plan, conflicts } = editedShift(planOf(shift), form, planOf(now));
  return { shift: now, form: plan, conflicts };
}

type Answer = {
  result: string;
  code?: string;
  days?: readonly { id?: string; workDate?: string; result: string; code?: string }[];
  stored?: unknown;
};

// Why a write of the week was not made, or null when it was. A `create`'s answer is its one
// day's. `started` here is a clock-in that day this would change (`clocked`); an id taken
// meanwhile is the week having changed (`stale`), as the office says it.
export function writeRefusal(answer: Answer): Refusal | null {
  const one = answer.result === "planned" ? answer.days?.[0] : answer;
  if (one?.result === "rejected" && one.code === "started") return "clocked";
  if (one?.result === "rejected" && one.code === "id_conflict") return "stale";
  return refusalOf(one);
}

// The same of a write that says what it saw: its `stale` is somebody else's change, or their
// removal of the shift when nothing is stored any more.
export type SeenRefusal = Refusal | "changed" | "gone";
export function seenRefusal(answer: Answer): SeenRefusal | null {
  if (answer.result === "rejected" && answer.code === "stale") {
    return answer.stored === undefined ? "gone" : "changed";
  }
  return writeRefusal(answer);
}

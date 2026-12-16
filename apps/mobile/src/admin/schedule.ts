// What the Schedule tab works out from `shift.week`'s answers and the minute, on the
// company's clock. Pure: the screen draws what these answer, and the server judges every
// write (the office's own procedures, as apps/web's schedule-view.ts reads them).
import { addDays, compareNames, lastShift } from "@trader/api/contract";

import type { Api } from "../api";
import { textClass } from "../layout";
import { offeredEnd, quarterAfter, refusalOf, type Refusal } from "../sync/crew";
import { size, space } from "../theme";

export type Week = Awaited<ReturnType<Api["shift"]["week"]["query"]>>;
export type WeekShift = Week["shifts"][number];
type CreateInput = Parameters<Api["shift"]["create"]["mutate"]>[0];
type UpdateInput = Parameters<Api["shift"]["update"]["mutate"]>[0];
type Now = { day: string; minute: string };

const USUAL = { start: "07:00", end: "15:30" };

// The seven days of the week that starts on a Monday.
export const weekDays = (weekStart: string): string[] =>
  Array.from({ length: 7 }, (_, n) => addDays(weekStart, n));

// How many of the week's days stand in a row of its strip: all seven where each is a whole
// 48 pt target between the page's edges, else four (Monday to Thursday over Friday to
// Sunday). The text classes are layout.ts's: from `large` a day's words need four a row,
// and at `huge` two.
export function stripColumns(windowWidth: number, fontScale: number): 7 | 4 | 2 {
  const text = textClass(fontScale);
  if (text === "huge") return 2;
  if (text === "large") return 4;
  return windowWidth - 2 * space[4] >= 7 * size.target ? 7 : 4;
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
// shift of theirs kept, or nobody chosen yet: no job, and the usual day. `filled` is what
// the form then says.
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

const QUARTER = 15;
const minutes = (wall: string) =>
  Number(wall.slice(0, 2)) * 60 + Number(wall.slice(3, 5));
const wall = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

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

// A shift's sheet, saved: what is sent, and what Undo sends to put it back. The person
// and the job are named only when they change, there and back: named, the server holds
// them to a new shift's rules, and keeping them is always allowed.
export function editOf(
  shift: WeekShift,
  form: {
    workDate: string;
    expectedStart: string;
    expectedEnd: string;
    userId: string;
    jobId: string;
  },
): { same: boolean; to: UpdateInput; back: UpdateInput } {
  const person = form.userId !== shift.worker.id;
  const job = form.jobId !== shift.job.id;
  return {
    same:
      !person &&
      !job &&
      form.workDate === shift.workDate &&
      form.expectedStart === shift.expectedStart &&
      form.expectedEnd === shift.expectedEnd,
    to: {
      shiftId: shift.id,
      workDate: form.workDate,
      expectedStart: form.expectedStart,
      expectedEnd: form.expectedEnd,
      ...(person ? { userId: form.userId } : {}),
      ...(job ? { jobId: form.jobId } : {}),
    },
    back: {
      shiftId: shift.id,
      workDate: shift.workDate,
      expectedStart: shift.expectedStart,
      expectedEnd: shift.expectedEnd,
      ...(person ? { userId: shift.worker.id } : {}),
      ...(job ? { jobId: shift.job.id } : {}),
    },
  };
}

type Answer = {
  result: string;
  code?: string;
  days?: readonly { id?: string; workDate?: string; result: string; code?: string }[];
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

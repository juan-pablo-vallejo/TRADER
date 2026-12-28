// What the Weekly Schedule screen works out from `shift.week` before it draws anything.
// Pure: no React, no request. This module only groups what the server answered and puts a
// refusal into words. The server judges every save.
import type { AppRouter } from "@trader/api";
import type { Issue } from "@trader/api/eligibility";
import type { inferRouterOutputs } from "@trpc/server";

import type { Catalog } from "../../i18n/en";
import { heldHours, type Formatters } from "../../format";
import { writeFailed } from "../../refusal";
import { dayInHours } from "../today/today-view";
import {
  addDays,
  compareNames,
  instantToWall,
  isDay,
  lastShift,
  mondayOf,
  type Role,
} from "@trader/api/contract";

type Outputs = inferRouterOutputs<AppRouter>["shift"];
export type Week = Outputs["week"];
export type WeekShift = Week["shifts"][number];
// A shift as a `stale` answer says it is stored now.
export type Stored = Omit<WeekShift, "locked" | "copyId">;
export type CopyPreview = Outputs["copyPreview"];
export type { Issue };

// The schedule's place, kept in the address (use-url-filters.ts) as Hours keeps its own: a
// reload, Back or a pasted link shows the same week, day, view and person. This week, by
// employee and everyone are the defaults, so the plain address is the plain screen.
export type View = "employee" | "jobsite";
export const SCHEDULE_FILTERS = { week: "", day: "", view: "employee", who: "" };
type ScheduleFilters = typeof SCHEDULE_FILTERS;
// The shift whose panel is open, by its id.
export const SHIFT_PANEL = { shift: "" };

export function scheduleOf(
  filters: ScheduleFilters,
  today: string,
): { weekStart: string; selected: string; view: View; only: string } {
  const thisWeek = mondayOf(today);
  const weekStart =
    isDay(filters.week) && mondayOf(filters.week) === filters.week
      ? filters.week
      : thisWeek;
  // Narrow shows one day: the one named, else today in this week, else the week's Monday.
  const inWeek = isDay(filters.day) && mondayOf(filters.day) === weekStart;
  const selected = inWeek ? filters.day : weekStart === thisWeek ? today : weekStart;
  return {
    weekStart,
    selected,
    view: filters.view === "jobsite" ? "jobsite" : "employee",
    only: filters.who,
  };
}

// A week as the address writes it: this week is no week at all.
export function weekFilter(weekStart: string, today: string): string {
  return weekStart === mondayOf(today) ? "" : weekStart;
}

// The day and the minute it is now on a zone's wall clock: what "today's column" and "the
// time now" mean on a schedule written on the company's clock, wherever the browser is.
export function nowIn(
  timeZone: string,
  at: Date = new Date(),
): { day: string; minute: string } {
  const wall = instantToWall(at, timeZone);
  return { day: wall.slice(0, 10), minute: wall.slice(11, 16) };
}

const minutesOf = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// The hours a new shift opens with. Any other day, the usual day. Today, once the usual
// start has passed: from the next quarter hour to the usual end, or two hours on when that
// has passed too, and never past the day's last minute.
export function offeredTimes(
  day: string,
  now: { day: string; minute: string },
  usual = { start: "07:00", end: "15:30" },
): { start: string; end: string } {
  if (day !== now.day || now.minute <= usual.start) return usual;
  const start = Math.min(23 * 60 + 45, Math.ceil(minutesOf(now.minute) / 15) * 15);
  const end =
    timeOf(start) < usual.end ? usual.end : timeOf(Math.min(23 * 60 + 59, start + 120));
  return { start: timeOf(start), end };
}

// What a new shift for a person opens with: the job and the hours of their latest shift in
// the weeks the screen has loaded (contract, lastShift), the job only while it can still
// be chosen. Today the hours still start from now once that start has passed
// (offeredTimes). With no shift of theirs loaded: no job, and the usual day.
export function offeredShift(
  weeks: readonly ({ shifts: readonly WeekShift[] } | null | undefined)[],
  userId: string,
  jobs: readonly { id: string }[],
  day: string,
  now: { day: string; minute: string },
): { jobId: string | null; start: string; end: string; filled: boolean } {
  const last = userId === "" ? null : lastShift(weeks, userId);
  if (last === null) return { jobId: null, ...offeredTimes(day, now), filled: false };
  return {
    jobId: jobs.some((job) => job.id === last.job.id) ? last.job.id : null,
    ...offeredTimes(day, now, { start: last.expectedStart, end: last.expectedEnd }),
    filled: true,
  };
}

// One person's shifts of the week, day by day, each day's in time order: what stands
// beside the shift form, so an overlap is seen before it is saved.
export function personWeek(
  week: Week,
  userId: string,
): { day: string; shifts: WeekShift[] }[] {
  return week.days.map((day) => ({
    day,
    shifts: week.shifts
      .filter((shift) => shift.worker.id === userId && shift.workDate === day)
      .sort(
        (a, b) =>
          (a.expectedStart < b.expectedStart
            ? -1
            : a.expectedStart > b.expectedStart
              ? 1
              : 0) || (a.id < b.id ? -1 : 1),
      ),
  }));
}

export const hoursOf = (
  shift: { expectedStart: string; expectedEnd: string },
  f: Pick<Formatters, "span">,
) => f.span(shift.expectedStart, shift.expectedEnd);

// A shift's day as a note says it: its weekday, and its year instead where no day on screen
// is of that year.
export const dayText = (
  day: string,
  shown: Pick<Week, "days">,
  f: Pick<Formatters, "day" | "weekDay">,
): string =>
  shown.days.some((d) => d.slice(0, 4) === day.slice(0, 4)) ? f.weekDay(day) : f.day(day);

// Where Correct in Hours goes from a started shift: its own week, on that person's day.
export function correctHref(shift: WeekShift): string {
  const monday = mondayOf(shift.workDate);
  return dayInHours(shift.worker.id, shift.workDate, monday, addDays(monday, 6));
}

export type Row = {
  id: string;
  name: string;
  // By employee: whether the person is an active worker. A deactivated one, or an admin,
  // keeps the week's shifts on their row and is offered no new one, which the server
  // would refuse.
  active?: boolean;
  // By employee: an admin, whose row holds shifts left from before and takes no new one.
  admin?: boolean;
  // By job: whether it has a location.
  located?: boolean;
  // Each day's shifts, by start, end and id.
  days: Map<string, WeekShift[]>;
};

function rows(
  shifts: WeekShift[],
  key: (shift: WeekShift) => { id: string; name: string },
): Row[] {
  const byId = new Map<string, Row>();
  const ordered = [...shifts].sort(
    (a, b) =>
      a.expectedStart.localeCompare(b.expectedStart) ||
      a.expectedEnd.localeCompare(b.expectedEnd) ||
      a.id.localeCompare(b.id),
  );
  for (const shift of ordered) {
    const { id, name } = key(shift);
    let row = byId.get(id);
    if (row === undefined) {
      row = { id, name, days: new Map() };
      byId.set(id, row);
    }
    row.days.set(shift.workDate, [...(row.days.get(shift.workDate) ?? []), shift]);
  }
  return [...byId.values()].sort(
    (a, b) => compareNames(a.name, b.name) || a.id.localeCompare(b.id),
  );
}

// One row per employee with a shift in the week, and every other active worker beneath
// them in name order, so a week can be started from an empty row. An admin is never
// scheduled: none is offered a row, and one with a shift left from before they were made an
// admin has a row that takes no new shift, as a deactivated person's.
export function byEmployee(
  shifts: WeekShift[],
  people: { id: string; name: string; active: boolean; role: Role }[],
): Row[] {
  const active = new Set(
    people.filter((p) => p.active && p.role === "worker").map((p) => p.id),
  );
  const admins = new Set(people.filter((p) => p.role === "admin").map((p) => p.id));
  const scheduled = rows(shifts, (shift) => shift.worker).map((r) => ({
    ...r,
    active: active.has(r.id),
    admin: admins.has(r.id),
  }));
  const seen = new Set(scheduled.map((r) => r.id));
  const idle = people
    .filter((p) => active.has(p.id) && !seen.has(p.id))
    .map((p) => ({
      id: p.id,
      name: p.name,
      active: true,
      admin: false,
      days: new Map<string, WeekShift[]>(),
    }));
  return [...scheduled, ...idle].sort(
    (a, b) => compareNames(a.name, b.name) || a.id.localeCompare(b.id),
  );
}

export function byJobsite(shifts: WeekShift[]): Row[] {
  const nowhere = new Set(unlocatedIn(shifts).map((job) => job.id));
  return rows(shifts, (shift) => shift.job).map((row) => ({
    ...row,
    located: !nowhere.has(row.id),
  }));
}

// The jobs with a shift among these and no location, which the clock cannot find: each once,
// by name.
export function unlocatedIn(
  shifts: readonly Pick<WeekShift, "job">[],
): { id: string; name: string }[] {
  const jobs = new Map(
    shifts.filter((x) => !x.job.located).map((x) => [x.job.id, x.job] as const),
  );
  return [...jobs.values()].sort(
    (a, b) => compareNames(a.name, b.name) || a.id.localeCompare(b.id),
  );
}

// The rows as a phone reads one day: those with a shift on it, then the others, each in the
// order they came in.
export function inDay(rows: readonly Row[], day: string): { on: Row[]; off: Row[] } {
  const has = (row: Row) => (row.days.get(day)?.length ?? 0) > 0;
  return { on: rows.filter(has), off: rows.filter((row) => !has(row)) };
}

// How many different people a jobsite has on a day.
export const peopleOn = (row: Row, day: string) =>
  new Set((row.days.get(day) ?? []).map((shift) => shift.worker.id)).size;

// The other shifts of that person and day a shift at these hours would overlap, with the
// time each shares with it. Both are HH:MM, so text order is time order; ends are excluded.
export function overlapsWith(
  shift: { id: string; start: string; end: string },
  others: WeekShift[],
): { other: WeekShift; start: string; end: string }[] {
  return others
    .filter(
      (o) =>
        o.id !== shift.id && shift.start < o.expectedEnd && o.expectedStart < shift.end,
    )
    .map((other) => ({
      other,
      start: shift.start > other.expectedStart ? shift.start : other.expectedStart,
      end: shift.end < other.expectedEnd ? shift.end : other.expectedEnd,
    }));
}

// The schedule's words, in the language of whoever is reading: handed in, since nothing
// here is a component.
type Words = Catalog["schedule"];

// A refusal in words. `label` names a shift by what the office sees: its jobsite and hours.
export function issueText(
  s: Words,
  issue: Issue,
  label: (shiftId: string) => string,
  f: Pick<Formatters, "span">,
): string {
  switch (issue.code) {
    case "duplicate_shift":
      return s.issue.duplicate;
    case "overlap": {
      // The shift being saved first, whichever the server names first.
      const [a, b] = issue.shiftIds.map(label) as [string, string];
      const [one, other] = b === s.thisShift ? [b, a] : [a, b];
      return heldHours(s.issue.overlap(one, other, f.span(issue.start, issue.end)));
    }
    case "duplicate_shift_id":
    case "invalid_interval":
      return s.issue.changed;
  }
}

export type Refusal =
  | { code: "schedule"; issues: Issue[] }
  | { code: "started"; shiftId: string }
  // Changed since it was seen, or no longer there when nothing is stored.
  | { code: "stale"; stored?: Stored }
  | {
      code: "locked" | "id_conflict" | "user_inactive" | "user_admin" | "job_archived";
    };

export function refusalText(
  s: Words,
  refusal: Refusal,
  label: (shiftId: string) => string,
  f: Pick<Formatters, "span">,
): string {
  switch (refusal.code) {
    case "schedule":
      return refusal.issues.map((issue) => issueText(s, issue, label, f)).join(" ");
    case "started":
      return heldHours(s.refused.started(label(refusal.shiftId)));
    case "locked":
      return s.refused.locked;
    case "stale":
      return refusal.stored === undefined ? s.refused.gone : s.refused.changed;
    case "id_conflict":
      return s.refused.stale;
    case "user_inactive":
      return s.refused.userInactive;
    case "user_admin":
      return s.refused.userAdmin;
    case "job_archived":
      return s.refused.jobArchived;
  }
}

// What came of taking back the shifts an add made: done when every one is gone, else why the
// first that is not could not be, the server's own reason before an answer lost.
export function undoOfAdd(
  answers: readonly PromiseSettledResult<{ result: string } & Partial<Refusal>>[],
  t: Catalog,
  label: (shiftId: string) => string,
  f: Pick<Formatters, "span">,
): { outcome: "done" | "refused" | "failed"; text: string } {
  const s = t.schedule;
  for (const answer of answers) {
    if (answer.status === "fulfilled" && answer.value.result === "rejected") {
      const why = refusalText(s, answer.value as Refusal, label, f);
      return { outcome: "refused", text: s.notUndone(why) };
    }
  }
  const lost = answers.find((answer) => answer.status === "rejected");
  return lost !== undefined
    ? { outcome: "failed", text: writeFailed(t, lost.reason, s.unknownOutcome) }
    : { outcome: "done", text: s.undoneAdd };
}

// The shifts of a copy as its panel lists them: each person once, by name, and under them
// each job with its days, together only where the job, the hours and what leaves them out are
// the same; two hours of one person on one job are two lines.
type Offered = CopyPreview["create"][number];
type LeftOut = CopyPreview["leftOut"][number]["reason"];
type Copied = {
  person: { id: string; name: string };
  jobs: {
    key: string;
    name: string;
    expectedStart: string;
    expectedEnd: string;
    reason?: LeftOut;
    days: string[];
  }[];
};
export function copyGroups(
  offers: readonly (Offered & { reason?: LeftOut })[],
): Copied[] {
  const people = new Map<string, Copied>();
  const ordered = [...offers].sort(
    (a, b) =>
      a.workDate.localeCompare(b.workDate) ||
      a.expectedStart.localeCompare(b.expectedStart) ||
      a.sourceId.localeCompare(b.sourceId),
  );
  for (const { worker, job, workDate, expectedStart, expectedEnd, reason } of ordered) {
    const held = people.get(worker.id) ?? { person: worker, jobs: [] };
    people.set(worker.id, held);
    const key = [job.id, expectedStart, expectedEnd, reason ?? ""].join(" ");
    const same = held.jobs.find((line) => line.key === key);
    if (same === undefined)
      held.jobs.push({
        key,
        name: job.name,
        expectedStart,
        expectedEnd,
        reason,
        days: [workDate],
      });
    else same.days.push(workDate);
  }
  return [...people.values()].sort(
    (a, b) =>
      compareNames(a.person.name, b.person.name) ||
      a.person.id.localeCompare(b.person.id),
  );
}

// Days of one week in words, every one of them named or between two that are: up to three one
// by one, "Mon, Tue, Wed"; of more, three or more in a row by their ends, "Mon – Wed, Fri".
export function daysText(
  days: readonly string[],
  f: Pick<Formatters, "weekColumn">,
): string {
  const name = (day: string) => f.weekColumn(day).split(/\s/)[0] ?? day;
  const runs: string[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run !== undefined && addDays(run.at(-1)!, 1) === day) run.push(day);
    else runs.push([day]);
  }
  return runs
    .flatMap((run) =>
      days.length > 3 && run.length > 2
        ? [`${name(run[0]!)}\u00a0– ${name(run.at(-1)!)}`]
        : run.map(name),
    )
    .join(", ");
}

export const leftOutText = (
  s: Words,
  reason: CopyPreview["leftOut"][number]["reason"],
): string => s.leftOut[reason];

// The copies that still have shifts in the week on screen: how many, and whether a clock-in
// has locked any of them — which is what decides whether the copy can be undone.
export function copiesIn(shifts: WeekShift[]): {
  copyId: string;
  count: number;
  locked: boolean;
}[] {
  const copies = new Map<string, { copyId: string; count: number; locked: boolean }>();
  for (const shift of shifts) {
    if (shift.copyId === null) continue;
    const copy = copies.get(shift.copyId) ?? {
      copyId: shift.copyId,
      count: 0,
      locked: false,
    };
    copy.count += 1;
    copy.locked ||= shift.locked;
    copies.set(shift.copyId, copy);
  }
  return [...copies.values()].sort((a, b) => a.copyId.localeCompare(b.copyId));
}

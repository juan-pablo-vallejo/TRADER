// How the Hours screen lays out `labor.hours`' answer, and which dates it asks for. Pure,
// and no arithmetic on hours: every figure shown is a field of the server's answer
// (labor/day-hours.ts: a cell, a person's day, a person's sum, a day's sum, the total).
// This module only places them: a person's days into the columns of a week, a cell with
// hours under its person in a list, a cell with a session still open over the table or in the
// line under it.
import type { AppRouter } from "@trader/api";
import type { inferRouterOutputs } from "@trpc/server";

import {
  addDays,
  asksForLook,
  hasLine,
  isDay,
  MAX_RANGE_DAYS,
  mondayOf,
} from "@trader/api/contract";

import { writeFilters } from "../../url-filters";
import { SCHEDULE_FILTERS, weekFilter } from "../schedule/schedule-view";

type Outputs = inferRouterOutputs<AppRouter>;
export type Hours = Outputs["labor"]["hours"];
export type Cell = Hours["cells"][number];
export type Day = Hours["workers"][number]["days"][number];

// The longest range the server reads at once.
export { MAX_RANGE_DAYS };

// What the address holds (use-url-filters.ts). `range` is a preset or `dates`, and then
// `from` and `to` are the dates; `flagged` is "1" for flagged only. The plain address is
// this week, everything. `person` narrows the screen to one person's hours (their id), as
// the link in their panel on People does.
export const HOURS_FILTERS = { range: "this", from: "", to: "", flagged: "", person: "" };
type HoursFilters = typeof HOURS_FILTERS;

// A person and a day in the address: the day panel a cell opens. Both or neither.
export const DAY_FILTERS = { who: "", day: "" };

// The panel the address asks for, or null: a person's id and a date, both well formed.
export function panelOf(
  filters: typeof DAY_FILTERS,
): { workerId: string; day: string } | null {
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(filters.who) &&
    isDay(filters.day)
    ? { workerId: filters.who, day: filters.day }
    : null;
}

// What Today's Correct adds to it: the open visit's form opens with the day. Read once, and
// taken from the address (hours-screen.tsx), so that no reload and no Back opens it again.
export const FORM_FILTER = { open: "" };

// A person's day by one name: its cell, its panel, and what the page still has to say of it.
export const dayKey = (workerId: string, day: string): string => `${workerId}-${day}`;

// The schedule of a person's day: its week, that day and that person alone.
export const dayInSchedule = (who: string, day: string, today: string): string => {
  const week = weekFilter(mondayOf(day), today);
  return `/schedule${writeFilters(SCHEDULE_FILTERS, { week, day, who })}`;
};

// What was planned for a visit: the person's shifts of that day on its job; with none
// there, their others that day; for a day with no visit (`jobId` null), all of them. Null
// while the week is not read.
export function plannedFor(
  week: Outputs["shift"]["week"] | undefined,
  workerId: string,
  day: string,
  jobId: string | null,
): Outputs["shift"]["week"]["shifts"] | null {
  if (week === undefined) return null;
  const theirs = week.shifts
    .filter((s) => s.worker.id === workerId && s.workDate === day)
    .sort((a, b) => a.expectedStart.localeCompare(b.expectedStart));
  const there = theirs.filter((s) => s.job.id === jobId);
  return there.length > 0 ? there : theirs;
}

// What the missing hours' form opens with: the person's shift that day, from the week's
// schedule, the earliest when the day holds several: its job, and its hours as the form's
// own fields write a time (a wall-clock `YYYY-MM-DDTHH:MM`). Null with no shift of theirs
// that day, or the week not read: the form then opens empty, as it did. The job is offered
// only where the form can still name it.
export function missingDraft(
  week: Outputs["shift"]["week"] | undefined,
  workerId: string,
  day: string,
  jobs: readonly { id: string }[],
): { jobId: string; start: string; end: string } | null {
  const shift = plannedFor(week, workerId, day, null)?.[0];
  if (shift === undefined) return null;
  return {
    jobId: jobs.some((job) => job.id === shift.job.id) ? shift.job.id : "",
    start: `${day}T${shift.expectedStart}`,
    end: `${day}T${shift.expectedEnd}`,
  };
}

// The missing hours' form: what stands in it, whether that came from the shift, and
// whether the admin has changed it since.
type MissingForm = {
  draft: { jobId: string; start: string; end: string };
  filled: boolean;
  touched: boolean;
};

// The form as it opens (`held` null), and as it stands once the shift is known: a shift
// read after the form opened fills it in, unless the admin has typed.
export function missingForm(
  held: MissingForm | null,
  shift: MissingForm["draft"] | null,
): MissingForm {
  if (held !== null) {
    const same =
      shift === null ||
      (shift.jobId === held.draft.jobId &&
        shift.start === held.draft.start &&
        shift.end === held.draft.end);
    if (held.touched || same) return held;
  }
  return {
    draft: shift ?? { jobId: "", start: "", end: "" },
    filled: shift !== null,
    touched: false,
  };
}

export type Range = { from: string; to: string };

// Monday to Sunday around a day.
export function weekOf(day: string): Range {
  const from = mondayOf(day);
  return { from, to: addDays(from, 6) };
}

// The dates the address asks for, or null when it asks for none the server would read:
// dates that are not dates, a range that runs backward, or one past the bound. An unknown
// preset is this week, as the plain address is.
export function rangeOf(filters: HoursFilters, today: string): Range | null {
  if (filters.range === "last") return weekOf(addDays(today, -7));
  if (filters.range !== "dates") return weekOf(today);
  const { from, to } = filters;
  if (!isDay(from) || !isDay(to)) return null;
  if (from > to || to > addDays(from, MAX_RANGE_DAYS - 1)) return null;
  return { from, to };
}

// The address of the week before a week on screen, or of the one after it. Null for dates
// that are no week, and for one after the week with today, where nothing is recorded yet.
// This week and the last have names of their own (`range`).
export function stepWeek(
  shown: Range,
  by: "before" | "after",
  today: string,
): Pick<HoursFilters, "range" | "from" | "to"> | null {
  if (!isWeek(shown)) return null;
  const days = by === "before" ? -7 : 7;
  const next = { from: addDays(shown.from, days), to: addDays(shown.to, days) };
  const [current, last] = [weekOf(today).from, weekOf(addDays(today, -7)).from];
  if (by === "after" && next.from > today) return null;
  if (next.from === current) return { range: "this", from: "", to: "" };
  if (next.from === last) return { range: "last", from: "", to: "" };
  return { range: "dates", ...next };
}

// Every day of a range, in order.
export function daysIn(range: Range): string[] {
  const days: string[] = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.push(day);
  return days;
}

// A week is drawn as a table of people by days: any seven days in a row.
export const isWeek = (range: Range) => addDays(range.from, 6) === range.to;

export type WeekRow = {
  worker: Cell["worker"];
  // The person's sum for the range, as the server answered it.
  hundredths: number;
  // One per day of the range, in order: the server's figure for that day, or null for a
  // day with nothing of theirs.
  days: (Day | null)[];
};

// Everyone the answer is about as a row of the week, in the server's order (by name), with
// or without hours; with the flagged alone, only who has something flagged.
export function weekRows(
  answer: Hours,
  days: readonly string[],
  flagged: boolean,
): WeekRow[] {
  const sums = new Map(answer.workers.map((w) => [w.worker.id, w]));
  return answer.people
    .filter((worker) => !flagged || sums.has(worker.id))
    .map((worker) => {
      const theirs = sums.get(worker.id);
      return {
        worker,
        hundredths: theirs?.hundredths ?? 0,
        days: days.map((day) => theirs?.days.find((d) => d.workDate === day) ?? null),
      };
    });
}

// Whether a day of the week opens the person's day: one with something recorded, and a
// blank one up to the company's `today`, where hours nobody recorded are added. A coming day
// has none to add yet. With the flagged alone a blank day may hold hours with nothing
// flagged, so it stays closed.
export const opensDay = (on: {
  recorded: boolean;
  day: string;
  today: string;
  flagged: boolean;
}): boolean => on.recorded || (!on.flagged && on.day <= on.today);

// The closing row: the server's sum for each day of the range, or null for a day with
// nothing.
export function weekTotals(
  answer: Hours,
  days: readonly string[],
): (Hours["days"][number] | null)[] {
  return days.map((day) => answer.days.find((d) => d.workDate === day) ?? null);
}

// Whether a person's day carries a flag and none that asks for a look (contract/clock.ts,
// asksForLook): its entries were only sent later, and its cell in the week has no flag.
export const onlySentLater = (day: Pick<Day, "flags">): boolean =>
  day.flags.length > 0 && !day.flags.some(asksForLook);

// The days that ask for a look, each one person's: by date, and on one date in the table's
// order of names. The same answer as the table, so a filter narrows both.
export type AskingDay = { worker: Cell["worker"]; day: Day };
export function askingDays(answer: Hours): AskingDay[] {
  const order = inOrder(answer);
  return answer.workers
    .flatMap(({ worker, days }) => days.map((day) => ({ worker, day })))
    .filter(({ day }) => day.flags.some(asksForLook))
    .sort((a, b) => order([a.worker.id, a.day.workDate], [b.worker.id, b.day.workDate]));
}
type At = [workerId: string, day: string];
const inOrder = (answer: Hours) => {
  const place = new Map(answer.people.map((p, index) => [p.id, index]));
  const of = (id: string) => place.get(id) ?? place.size;
  return (a: At, b: At): number => a[1].localeCompare(b[1]) || of(a[0]) - of(b[0]);
};

// Where a person's day stands among them: its place, from 0, or null for a day that does not
// ask, or no longer does; and the ones right before and after it.
export function aroundDay(
  answer: Hours,
  asking: readonly AskingDay[],
  workerId: string,
  day: string,
): { at: number | null; before: AskingDay | null; after: AskingDay | null } {
  const order = inOrder(answer);
  const from = asking.map((d) => order([d.worker.id, d.day.workDate], [workerId, day]));
  const at = from.indexOf(0);
  return {
    at: at === -1 ? null : at,
    before: asking[from.filter((o) => o < 0).length - 1] ?? null,
    after: asking[from.findIndex((o) => o > 0)] ?? null,
  };
}

// The server's hours for one visit: its job's cell that day, where the job has no other
// visit there that counts. Null where the figure would be of more than this one, or of none.
export function visitHundredths(
  answer: Hours,
  workerId: string,
  day: string,
  visit: Visit,
  visits: readonly Visit[],
): number | null {
  const counts = (v: Visit) =>
    v.job.id === visit.job.id && v.complete && v.accounting === "eligible";
  if (!counts(visit) || visits.filter(counts).length > 1) return null;
  const cell = answer.cells.find(
    (c) => c.worker.id === workerId && c.workDate === day && c.job.id === visit.job.id,
  );
  return cell?.hundredths ?? null;
}
type Visit = Pick<
  Outputs["labor"]["ledger"]["sessions"][number],
  "job" | "complete" | "accounting"
>;

// How many of the answer's days, each one person's, were only sent later: said under the
// week. Not one whose clock is still running, which its cell says.
export const daysSentLater = (answer: Hours): number =>
  answer.workers
    .flatMap((w) => w.days)
    .filter((day) => day.openSessions === 0 && onlySentLater(day)).length;

// The cells with a line of their own (contract/clock.ts, hasLine: the payroll file's rule),
// for a range that is not a week: by person (the server's order, by name), then by work date
// and job.
export function listRows(answer: Hours): Cell[] {
  const order = new Map(answer.workers.map((w, index) => [w.worker.id, index]));
  return answer.cells
    .filter(hasLine)
    .map((cell, index) => ({ cell, index }))
    .sort(
      (a, b) =>
        (order.get(a.cell.worker.id) ?? 0) - (order.get(b.cell.worker.id) ?? 0) ||
        a.index - b.index,
    )
    .map(({ cell }) => cell);
}

// A clock begun before the company's `today` was left open, which asks for a correction, as
// Today says; one begun today is somebody at work.
export const wasLeft = (clock: { workDate: string }, today: string): boolean =>
  clock.workDate < today;

// The cells with a session still on the clock, in the server's order: none of an open
// session's time is in any figure yet.
export function stillOpen(answer: Hours, today: string): { left: Cell[]; now: Cell[] } {
  const open = answer.cells.filter((c) => c.openSessions > 0);
  return {
    left: open.filter((c) => wasLeft(c, today)),
    now: open.filter((c) => !wasLeft(c, today)),
  };
}

// The hours as a file. The mark at its start says UTF-8: without it Excel reads an accented
// name in the machine's own old encoding.
export const csvFile = (csv: string): Blob =>
  new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });

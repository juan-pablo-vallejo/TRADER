// What Week works out from the last pull and the entries still on this phone: the shifts
// ahead, and the person's hours by week and by day, each day with the flags the office may
// look at. Pure. A
// closed session's hours are the server's own fold (`sessions`); the open one, and any
// begun on this phone since the pull, count the running clock from the marks the timer
// reads (today.ts, liveSessions).
import {
  addDays,
  mondayOf,
  PULL_WINDOW_DAYS,
  type PullOutput,
  wallClock,
} from "@trader/api/contract";

import { offerAt } from "./clock";
import { liveSessions } from "./today";
import type { OutboxRecord } from "./types";

type Session = PullOutput["sessions"][number];
export type Flag = PullOutput["events"][number]["flags"][number];

// The enum's order, so the same facts read the same way every time.
const ORDER: readonly Flag[] = [
  "offline",
  "corrected",
  "user_timed",
  "location",
  "clock_skewed",
  "unscheduled",
];

type HoursSession = { session: Session; flags: Flag[] };
type HoursDay = { day: string; workedMs: number; sessions: HoursSession[] };

// A session's flags: those of the person's own entries on that job from its clock-in to
// its clock-out (to the end of time while it is open). Each flag once.
function flagsOf(session: Session, events: PullOutput["events"]): Flag[] {
  const from = session.startedAt.getTime();
  const to = session.endedAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const seen = new Set<Flag>();
  for (const e of events) {
    const at = e.clientTimestamp.getTime();
    if (e.jobId !== session.jobId || at < from || at > to) continue;
    for (const flag of e.flags) seen.add(flag);
  }
  return ORDER.filter((flag) => seen.has(flag));
}

// Days newest first, a day's sessions in the order they began. A voided session is left
// out: the office took it off the record.
export function hoursByDay(
  data: PullOutput,
  records: readonly OutboxRecord[],
  now: number,
): HoursDay[] {
  const days = new Map<string, HoursDay>();
  const kept = liveSessions(data, records, now)
    .filter((s) => !s.voided)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const session of kept) {
    let day = days.get(session.workDate);
    if (day === undefined) {
      day = { day: session.workDate, workedMs: 0, sessions: [] };
      days.set(session.workDate, day);
    }
    day.workedMs += session.workedMs;
    day.sessions.push({ session, flags: flagsOf(session, data.events) });
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

// One job of a day, however many sessions it had; `open`: the clock is still on it.
type DayJob = { jobId: string; workedMs: number; open: boolean };
type WeekDay = { day: string; workedMs: number; jobs: DayJob[]; flags: Flag[] };

// The same days by week, Monday to Sunday, both newest first. A day has its jobs in the order
// they began and each flag once. The pull goes back a fixed count of days, which can begin in
// the middle of a week: of that week the days before it are not known here, so it has no
// total and its span begins where the pull does. A total adds up the minutes the days show,
// each rounded down, so a person who adds them finds it.
export function hoursByWeek(
  data: PullOutput,
  records: readonly OutboxRecord[],
  now: number,
): { from: string; to: string; totalMs: number | null; days: WeekDay[] }[] {
  const { day: pulledOn } = wallClock(data.serverNow, data.company.timezone);
  const first = addDays(pulledOn, 1 - PULL_WINDOW_DAYS);
  const weeks = new Map<string, WeekDay[]>();
  for (const { day, workedMs, sessions } of hoursByDay(data, records, now)) {
    const jobs = new Map<string, DayJob>();
    for (const { session } of sessions) {
      const { jobId } = session;
      const job = jobs.get(jobId) ?? { jobId, workedMs: 0, open: false };
      job.workedMs += session.workedMs;
      job.open ||= session.endedAt === null;
      jobs.set(jobId, job);
    }
    const flags = ORDER.filter((flag) => sessions.some((s) => s.flags.includes(flag)));
    const monday = mondayOf(day);
    const days = weeks.get(monday) ?? [];
    days.push({ day, workedMs, jobs: [...jobs.values()], flags });
    weeks.set(monday, days);
  }
  return [...weeks].map(([monday, days]) => {
    const whole = monday >= first;
    // A session left open keeps its day in the pull, however old: the span then begins there.
    const oldest = days.at(-1)!.day;
    return {
      from: whole ? monday : oldest < first ? oldest : first,
      to: addDays(monday, 6),
      totalMs: whole ? days.reduce((sum, d) => sum + shownMs(d.workedMs), 0) : null,
      days,
    };
  });
}

// What a length of time counts as where it is shown: whole minutes (format.ts, duration).
const shownMs = (ms: number): number => Math.floor(ms / 60_000) * 60_000;

// The scheduled days from today on, today first, each with its shifts in time order.
export function shiftDays(
  data: PullOutput,
  today: string,
): { day: string; shifts: PullOutput["shifts"] }[] {
  const days = new Map<string, PullOutput["shifts"]>();
  for (const shift of data.shifts) {
    if (shift.workDate < today) continue;
    days.set(shift.workDate, [...(days.get(shift.workDate) ?? []), shift]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, shifts]) => ({
      day,
      shifts: [...shifts].sort((a, b) => (a.start < b.start ? -1 : 1)),
    }));
}

// The shifts not over yet, in the order they come: the first is today's while it is ahead or
// under way, and Week's band and card name it.
export const shiftsAhead = (
  data: PullOutput,
  now: { day: string; minute: string },
): PullOutput["shifts"] =>
  shiftDays(data, now.day).flatMap(({ day, shifts }) =>
    shifts.filter((shift) => day > now.day || shift.end > now.minute),
  );

// The next shift: the first, from today on, that has not started; one under way is not next.
// Days and times are `YYYY-MM-DD` and `HH:MM` on the company's clock, so text
// order is time order. Null when nothing is ahead in what the pull carries.
export function nextShift(
  data: PullOutput,
  now: { day: string; minute: string },
): PullOutput["shifts"][number] | null {
  for (const { day, shifts } of shiftDays(data, now.day)) {
    const ahead = day > now.day ? shifts[0] : shifts.find((s) => s.start > now.minute);
    if (ahead !== undefined) return ahead;
  }
  return null;
}

// The shift Today shows as tomorrow's: the first of tomorrow, off the clock and with nothing
// left of today's, under way or ahead. Null too when the next one is later than tomorrow.
export function tomorrowShift(
  data: PullOutput,
  now: { day: string; minute: string },
  clockOff: boolean,
): PullOutput["shifts"][number] | null {
  const left = offerAt(data.shifts, now.day, now.minute);
  const over = left.kind === "none" || (left.kind === "later" && left.next === null);
  if (!clockOff || !over) return null;
  const next = nextShift(data, now);
  return next?.workDate === addDays(now.day, 1) ? next : null;
}

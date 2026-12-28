// A worker's office, worked out from their pull (`sync.pull`) as their phone works it out:
// the clock as it stands, the job and shift Today shows, the hours with the running clock
// counted, and Week's lists. The phone's own rules are the model (apps/mobile src/sync
// today.ts, week.ts, clock.ts), so the two say the same; the office has no entries waiting
// on a phone, so it reads the pull alone. Pure. Read only: nothing here writes, and the
// server alone decides what counts.
import {
  addDays,
  asksForLook,
  dayIn,
  EARLY_MINUTES,
  mondayOf,
  PULL_WINDOW_DAYS,
  type PullOutput,
  wallClock,
} from "@trader/api/contract";

type Session = PullOutput["sessions"][number];
type Shift = PullOutput["shifts"][number];
export type Flag = PullOutput["events"][number]["flags"][number];
export type JobFacts = Shift["job"];

export type Clock =
  { status: "off" } | { status: "working" | "paused"; jobId: string; since: Date };

// The open session the server knows of. A voided session still open is open: the server's
// fold reads it so (packages/api labor/fold.ts).
export function clockOf(data: PullOutput): Clock {
  const open = data.sessions.find((s) => s.endedAt === null);
  if (open === undefined || open.state === "ended") return { status: "off" };
  return { status: open.state, jobId: open.jobId, since: open.startedAt };
}

// The sessions as of `now`: those the pull shows closed, as the server folded them; then
// the open one, counted from its clock-in through every break the pull shows to `now`.
// The server's fold holds an open session's closed intervals only, so its hours alone read
// about nothing beside a running clock. A break the office replaced is left out; a voided
// session counts nothing.
export function liveSessions(data: PullOutput, now: number): Session[] {
  const out = data.sessions.filter((s) => s.endedAt !== null);
  const open = data.sessions.find((s) => s.endedAt === null);
  if (open === undefined) return out;
  const from = open.startedAt.getTime();
  const replaced = new Set(
    data.events.flatMap((e) => (e.correctsEventId === null ? [] : [e.correctsEventId])),
  );
  const marks = data.events
    .filter((e) => !replaced.has(e.id) && (e.type === "paused" || e.type === "resumed"))
    .map((e) => ({ type: e.type, at: e.clientTimestamp.getTime() }))
    .filter((m) => m.at > from)
    .sort((a, b) => a.at - b.at);
  let state: "working" | "paused" = "working";
  let mark = from;
  let workedMs = 0;
  let breakMs = 0;
  const settle = (at: number) => {
    const span = Math.max(0, at - mark);
    if (state === "working") workedMs += span;
    else breakMs += span;
    mark = at;
  };
  for (const m of marks) {
    settle(m.at);
    state = m.type === "paused" ? "paused" : "working";
  }
  settle(Math.max(now, mark));
  out.push({
    ...open,
    state,
    workedMs: open.voided ? 0 : workedMs,
    breakMs: open.voided ? 0 : breakMs,
  });
  return out;
}

// The hours worked on one day of the company's calendar, the running clock counted.
export const workedOn = (data: PullOutput, day: string, now: number): number =>
  liveSessions(data, now)
    .filter((s) => s.workDate === day && !s.voided)
    .reduce((sum, s) => sum + s.workedMs, 0);

const minutes = (wall: string) =>
  Number(wall.slice(0, 2)) * 60 + Number(wall.slice(3, 5));

type Offer =
  | { kind: "now"; shift: Shift }
  | { kind: "later"; next: Shift | null }
  | { kind: "none" };

// Today's shifts at this minute, as the phone's clock offers them (clock.ts, offerAt): the
// one on now, or starting within the minutes a clock-in is admitted early; else the next
// one today; else that none is left, or that there was none.
function offerAt(shifts: readonly Shift[], day: string, minute: string): Offer {
  const today = shifts
    .filter((s) => s.workDate === day)
    .sort((a, b) => minutes(a.start) - minutes(b.start));
  if (today.length === 0) return { kind: "none" };
  const at = minutes(minute);
  const inside = today.find((s) => minutes(s.start) <= at && at < minutes(s.end));
  if (inside !== undefined) return { kind: "now", shift: inside };
  const next = today.find((s) => minutes(s.start) > at);
  if (next === undefined) return { kind: "later", next: null };
  return minutes(next.start) - at <= EARLY_MINUTES
    ? { kind: "now", shift: next }
    : { kind: "later", next };
}

export type TodayLine =
  { kind: "none" } | { kind: "over" } | { kind: "later"; start: string };

export type WorkerToday = {
  // The company's calendar day and minute.
  day: string;
  clock: Clock;
  // The job on Today's card: the one the clock is on; else the shift on now, or the next
  // one today. Its shift's hours where the card is a shift's.
  card: { job: JobFacts; shift: Shift | null } | null;
  // Off the clock with no shift on now: what is said instead.
  line: TodayLine | null;
  workedMs: number;
  // The clock has been on since an earlier day: somebody forgot to clock out.
  earlier: boolean;
};

export function todayOf(data: PullOutput, now: number): WorkerToday {
  const zone = data.company.timezone;
  const { day, minute } = wallClock(new Date(now), zone);
  const clock = clockOf(data);
  const offer = offerAt(data.shifts, day, minute);
  const workedMs = workedOn(data, day, now);
  if (clock.status !== "off") {
    // Every job the pull names, a shift's own first, as the phone's card reads it.
    const facts = new Map<string, JobFacts>();
    for (const s of data.shifts) facts.set(s.job.id, s.job);
    for (const { status: _status, ...j } of data.jobs) {
      if (!facts.has(j.id)) facts.set(j.id, j);
    }
    const job = facts.get(clock.jobId);
    return {
      day,
      clock,
      card:
        job === undefined
          ? null
          : {
              job,
              shift:
                offer.kind === "now" && offer.shift.job.id === job.id
                  ? offer.shift
                  : null,
            },
      line: null,
      workedMs,
      earlier: wallClock(clock.since, zone).day < day,
    };
  }
  const shown =
    offer.kind === "now" ? offer.shift : offer.kind === "later" ? offer.next : null;
  return {
    day,
    clock,
    card: shown === null ? null : { job: shown.job, shift: shown },
    line:
      offer.kind === "now"
        ? null
        : offer.kind === "none"
          ? { kind: "none" }
          : offer.next === null
            ? { kind: "over" }
            : { kind: "later", start: offer.next.start },
    workedMs,
    earlier: false,
  };
}

// The enum's order, so the same facts read the same way every time.
const ORDER: readonly Flag[] = [
  "offline",
  "corrected",
  "user_timed",
  "location",
  "clock_skewed",
  "unscheduled",
];

// A session's flags: those of the person's own entries on that job from its clock-in to its
// clock-out (to the end of time while it is open). Each flag once.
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

// The tone a flag is said in: attention's where it asks the office for a look, and the quiet
// one for an entry that was only sent later (contract/clock.ts, asksForLook).
export const flagTone = (flag: Flag): "attention" | "neutral" =>
  asksForLook(flag) ? "attention" : "neutral";

export type HoursDay = {
  day: string;
  workedMs: number;
  sessions: { session: Session; flags: Flag[] }[];
};

// Days newest first, a day's sessions in the order they began. A voided session is left
// out: the office took it off the record.
export function hoursByDay(data: PullOutput, now: number): HoursDay[] {
  const days = new Map<string, HoursDay>();
  const kept = liveSessions(data, now)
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

type HoursWeek = { from: string; to: string; workedMs: number | null; days: HoursDay[] };

// The same days by calendar week, Monday to Sunday, the newest first. The pull goes back a
// fixed count of days, which can begin in the middle of a week: the days of that week before
// it are not known here, so it has no sum, and its span begins where the pull does. A sum
// adds up the minutes the days show, each rounded down, so a person who adds them finds it.
export function hoursByWeek(data: PullOutput, now: number): HoursWeek[] {
  const pulledOn = dayIn(data.serverNow, data.company.timezone);
  const first = addDays(pulledOn, 1 - PULL_WINDOW_DAYS);
  const weeks = new Map<string, HoursDay[]>();
  for (const day of hoursByDay(data, now)) {
    const monday = mondayOf(day.day);
    weeks.set(monday, [...(weeks.get(monday) ?? []), day]);
  }
  return [...weeks].map(([monday, days]) => {
    const whole = monday >= first;
    // A clock left on keeps its day in the pull, however old: the span then begins there.
    const oldest = days.at(-1)!.day;
    return {
      from: whole ? monday : oldest < first ? oldest : first,
      to: addDays(monday, 6),
      workedMs: whole ? days.reduce((sum, d) => sum + shownMs(d.workedMs), 0) : null,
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
): { day: string; shifts: Shift[] }[] {
  const days = new Map<string, Shift[]>();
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

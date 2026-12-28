// What Today works out from the last pull, the entries still on this phone and the time.
// Pure, like clock.ts beside it: the screen draws what these answer and decides nothing.
// The server alone decides what counts; these say what to expect and what is waiting.
import {
  addDays,
  CALL_DEADLINE_MS,
  CLOCK_SKEW_TOLERANCE_MS,
  clockAfter,
  compareNames,
  PULL_WINDOW_DAYS,
  type LaborPayload,
  type PullOutput,
  wallClock,
} from "@trader/api/contract";

import { asItStood, dayName, duration, timeOfDay, wallTime } from "../format";
import type { Catalog, Language } from "../i18n/catalog";
import { metresBetween } from "./place";
import { clockState, offerAt, type ClockState } from "./clock";
import type { CycleResult } from "./engine";
import type { OutboxRecord } from "./types";

// The skew the server tolerates before it flags an entry.
const SKEW_MS = CLOCK_SKEW_TOLERANCE_MS;

type Mark = { id: string; at: number; type: LaborPayload["type"]; jobId: string };

type Pulled = PullOutput["events"][number];

// Which of an entry and the times the office gave it is the one that counts: the last one the
// server received, those of one save told apart by their ids (packages/api, labor/fold.ts,
// compareAcceptance).
const lastGiven = (a: Pulled, b: Pulled): Pulled => {
  if (a.correctsEventId === null) return b;
  if (b.correctsEventId === null) return a;
  const later = a.serverTimestamp.getTime() - b.serverTimestamp.getTime();
  return later > 0 || (later === 0 && a.id > b.id) ? a : b;
};

// The pull's entries as they count, each under the id it was made with, which the times the
// office gives it keep: one the office replaced is left out, the time it gave before the last
// included, and a void is no entry.
export function inEffect(events: PullOutput["events"]): Map<string, Pulled> {
  const entries = new Map<string, Pulled>();
  for (const e of events) {
    if (e.type === "voided") continue;
    const entry = e.correctsEventId ?? e.id;
    const held = entries.get(entry);
    entries.set(entry, held === undefined ? e : lastGiven(held, e));
  }
  return entries;
}

// The marks the timer and the hours read: the pull's entries in effect, then this phone's
// records the pull does not show yet, a refused one left out. `trusted` is false for a record not
// answered yet: it moves the clock only as the server's rule would (clock.ts).
function marksOf(
  data: PullOutput,
  records: readonly OutboxRecord[],
): { pulled: Mark[]; local: (Mark & { trusted: boolean })[] } {
  const known = new Set(data.events.map((e) => e.id));
  return {
    pulled: [...inEffect(data.events).values()].map((e) => ({
      id: e.id,
      at: e.clientTimestamp.getTime(),
      type: e.type as LaborPayload["type"],
      jobId: e.jobId,
    })),
    local: records
      .filter((r) => r.standing !== "rejected" && !known.has(r.id))
      .map((r) => ({
        id: r.id,
        at: r.payload.clientTimestamp.getTime(),
        type: r.payload.type,
        jobId: r.payload.jobId,
        trusted: r.standing === "settled",
      })),
  };
}

// Time worked in the session the clock is in, breaks left out: from its clock-in, through
// every break start and end the phone knows of, to `now`. The pull's events first, then
// the records it does not show yet, in the order they happened. An entry the office
// replaced is read in its corrected form only on the next pull's own hours (Week): this is
// a running timer, and it never claims to be payroll. A `now` read before the last of them
// takes nothing back from what is already worked, as in the hours below.
export function sessionWorkedMs(
  data: PullOutput,
  records: readonly OutboxRecord[],
  clock: ClockState,
  now: number,
): number {
  if (clock.status === "off") return 0;
  const from = clock.since.getTime();
  const { pulled, local } = marksOf(data, records);
  const marks = [...pulled, ...local]
    .filter((m) => m.at > from && (m.type === "paused" || m.type === "resumed"))
    .sort((a, b) => a.at - b.at);

  let worked = 0;
  let workingSince: number | null = from;
  for (const mark of marks) {
    if (mark.type === "paused" && workingSince !== null) {
      worked += mark.at - workingSince;
      workingSince = null;
    } else if (mark.type === "resumed" && workingSince === null) {
      workingSince = mark.at;
    }
  }
  if (workingSince !== null) worked += Math.max(0, now - workingSince);
  return worked;
}

type Session = PullOutput["sessions"][number];

// The person's sessions as of `now`: those the pull shows closed, as the server folded them;
// then the one it shows open and any begun on this phone since, each worked out from the
// same marks as the timer and counted up to `now` while it runs. The server's fold holds
// an open session's closed intervals only, so its hours alone read about nothing beside a
// running timer. What is worked out here is what the phone expects; the next pull's hours
// are the server's word.
export function liveSessions(
  data: PullOutput,
  records: readonly OutboxRecord[],
  now: number,
): Session[] {
  const closed = data.sessions.filter((s) => s.endedAt !== null);
  const open = data.sessions.find((s) => s.endedAt === null);
  const zone = data.company.timezone;
  const { pulled, local } = marksOf(data, records);
  const from = open?.startedAt.getTime() ?? Number.POSITIVE_INFINITY;
  const marks = [
    // The open session's breaks: on the server's timeline nothing else follows its clock-in.
    ...pulled
      .filter((m) => m.at > from && (m.type === "paused" || m.type === "resumed"))
      .map((m) => ({ ...m, trusted: true })),
    ...local,
  ].sort((a, b) => a.at - b.at);

  type Running = Session & { mark: number };
  const out: Session[] = [...closed];
  let current: Running | null =
    open === undefined
      ? null
      : {
          ...open,
          state: "working",
          workedMs: 0,
          breakMs: 0,
          mark: open.startedAt.getTime(),
        };
  const settle = (s: Running, at: number) => {
    const span = Math.max(0, at - s.mark);
    if (s.state === "working") s.workedMs += span;
    else s.breakMs += span;
    s.mark = at;
  };
  const finish = (s: Running, endedAt: Date | null) => {
    const { mark: _mark, ...session } = s;
    out.push({
      ...session,
      endedAt,
      state: endedAt === null ? s.state : "ended",
      // The office took a voided session off the record: it counts nothing.
      workedMs: s.voided ? 0 : s.workedMs,
      breakMs: s.voided ? 0 : s.breakMs,
    });
  };

  for (const m of marks) {
    const step =
      current === null ? "idle" : current.state === "paused" ? "paused" : "working";
    if (!m.trusted && clockAfter(step, m.type) === undefined) continue;
    if (m.type === "started") {
      if (current !== null) {
        settle(current, m.at);
        finish(current, new Date(m.at));
      }
      current = {
        rootEventId: m.id,
        jobId: m.jobId,
        workDate: wallClock(new Date(m.at), zone).day,
        startedAt: new Date(m.at),
        endedAt: null,
        state: "working",
        workedMs: 0,
        breakMs: 0,
        voided: false,
        mark: m.at,
      };
    } else if (current !== null) {
      // A break stamped before its session began comes from a clock set back: the timer
      // leaves it out (sessionWorkedMs), and so do the hours.
      if (m.type !== "ended" && m.at <= current.startedAt.getTime()) continue;
      settle(current, m.at);
      if (m.type === "ended") {
        finish(current, new Date(m.at));
        current = null;
      } else if (m.type === "paused") current.state = "paused";
      else if (m.type === "resumed") current.state = "working";
    }
  }
  if (current !== null) {
    settle(current, Math.max(now, current.mark));
    finish(current, null);
  }
  return out;
}

// The hours worked on one day of the company's calendar, the running clock counted.
export function workedOn(
  data: PullOutput,
  records: readonly OutboxRecord[],
  day: string,
  now: number,
): number {
  return liveSessions(data, records, now)
    .filter((s) => s.workDate === day && !s.voided)
    .reduce((sum, s) => sum + s.workedMs, 0);
}

// The same hours where they say more than the timer does: once a session of that day has
// ended. Null before, with the running session alone or nothing worked yet.
export function dayHours(
  data: PullOutput,
  records: readonly OutboxRecord[],
  day: string,
  now: number,
): number | null {
  const ended = liveSessions(data, records, now).some(
    (s) => s.workDate === day && !s.voided && s.endedAt !== null,
  );
  return ended ? workedOn(data, records, day, now) : null;
}

// A length of time as a timer shows it, to the second: `0:07:05`, `12:30:00`.
export function timer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

// The timer as a screen reader says it: whole hours and minutes, the seconds left out.
export function spokenTimer(ms: number): { hours: number; minutes: number } {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

// Whether the session the clock is in began on an earlier day of the company's calendar:
// somebody forgot to clock out. `sinceDay` and `today` are `YYYY-MM-DD`, so text order is
// date order.
export const fromEarlierDay = (sinceDay: string, today: string): boolean =>
  sinceDay < today;

// When the break the clock is on began: the time held by the entry that put the clock on it.
// The record of this phone without which the clock would not be on a break; else the pull's
// last break start, the office's where it moved it. Null off a break.
function breakStart(
  data: PullOutput,
  records: readonly OutboxRecord[],
  clock: ClockState,
): Date | null {
  if (clock.status !== "paused") return null;
  for (let n = records.length - 1; n >= 0; n -= 1) {
    if (clockState(data, records.slice(0, n)).status !== "paused") {
      return records[n]!.payload.clientTimestamp;
    }
  }
  const starts = marksOf(data, [])
    .pulled.filter((m) => m.type === "paused")
    .map((m) => m.at);
  return starts.length === 0 ? null : new Date(Math.max(...starts));
}

// What Today says of a clock that is on: the time beside its state; over a session left open
// from an earlier day, what to do; and what the clock-out question says. On a break the time
// is the break's own start, never the clock-in's, and the question names the break, whose time
// the clock-out does not count. A time of an earlier day is given with its day, or not at all.
export function clockWords(
  on: {
    data: PullOutput;
    records: readonly OutboxRecord[];
    clock: Exclude<ClockState, { status: "off" }>;
    // The name of the job the clock is on.
    job: string;
    now: number;
  },
  language: Language,
  t: Catalog["today"],
): { since: string | null; earlier: string | null; clockOut: string } {
  const { data, records, clock, job, now } = on;
  const zone = data.company.timezone;
  const time = (at: Date) => timeOfDay(at, zone, language);
  // The day of an instant before today, as it is written; null for one of today's.
  const earlierDay = (at: Date) => {
    const { day } = wallClock(at, zone);
    return fromEarlierDay(day, wallClock(new Date(now), zone).day)
      ? dayName(day, language)
      : null;
  };
  const pause = breakStart(data, records, clock);
  const since = clock.status === "paused" ? pause : clock.since;
  const left = earlierDay(clock.since);
  const correct = left === null ? [] : [t.askToCorrect];
  return {
    since: since === null || earlierDay(since) !== null ? null : t.since(time(since)),
    earlier: left === null ? null : [t.earlier(job, left), ...correct].join(" "),
    clockOut: [
      t.clockOutBody(duration(sessionWorkedMs(data, records, clock, now)), job),
      ...(pause === null ? [] : [t.clockOutBreak(time(pause), earlierDay(pause))]),
      ...correct,
    ].join(" "),
  };
}

// An entry the server has not answered for: not sent yet, or in the air.
export const waits = (r: OutboxRecord): boolean =>
  r.standing === "pending" || r.standing === "syncing";

// Where this phone's entries stand, in the chip's words. `checking` is no entry's state: the
// app has just opened, nothing waits, and no check has ended yet.
export type ChipState = "checking" | "sent" | "saved" | "sending" | "attention";

// Why sending is held, when it is.
type Held = "sign_in" | "paused" | "update" | "read_only" | "offline";

export type Waiting = {
  state: ChipState;
  // Entries not sent yet, and entries the server refused (listed in the sheet, answered or
  // not).
  unsent: number;
  refused: number;
  // The newest of the refused that is not answered yet (unanswered, below), or null.
  unanswered: OutboxRecord | null;
  // Said in the sheet the chip opens (heldWords).
  held: Held | null;
  wrongClock: boolean;
};

// Whether a refused entry has been answered: the office wrote an entry for its day (hours it
// added, a new time, a void: the ones the server marks `corrected`) that the server received
// after it refused this one. Both times are the server's, so no phone's or browser's clock
// enters it. What the office wrote before is no answer: it is often why the entry was
// refused. Nor is a later entry of the person's own, which leaves the refused one's time
// uncounted all the same.
//
// The push reads its time before it judges a record, so an office entry that made the server
// refuse this one can be received a moment after that time. The phone takes no answer later
// than a call's deadline, and the office hears of a refusal from the person alone: what the
// server received before that deadline had passed is no answer either.
//
// Nothing is made after it was refused, so an entry stamped later, by a phone's clock that ran
// ahead, is of the day it was refused.
//
// A refusal stands for the days of the pull's window, counted from the day it was refused:
// past them it is beyond what the phone can see or do, and is taken as answered. Answered, it
// leaves the day's list (day-entries.ts), and is still listed in the sheet.
//
// One refused by a build that kept no time is read by the ids, which are time-ordered by
// their making: a later entry for its day that was accepted answers it, the person's own or
// the office's, and its days are counted from its own. The ids come from two clocks: a phone
// running ahead can leave it standing after the office corrected it, until its day leaves the
// window.
export function answered(
  refusal: OutboxRecord,
  data: PullOutput | null,
  records: readonly OutboxRecord[],
): boolean {
  const zone = data?.company.timezone ?? "UTC";
  const events = data?.events ?? [];
  const dayOf = (at: Date) => wallClock(at, zone).day;
  const { refusedAt } = refusal;
  const stamped = dayOf(refusal.payload.clientTimestamp);
  const refusedOn = refusedAt === null ? stamped : dayOf(new Date(refusedAt));
  if (data !== null && refusedOn < addDays(dayOf(data.serverNow), 1 - PULL_WINDOW_DAYS)) {
    return true;
  }
  if (refusedAt === null) {
    return (
      records.some(
        (r) =>
          r.standing === "settled" &&
          r.id > refusal.id &&
          dayOf(r.payload.clientTimestamp) === stamped,
      ) || events.some((e) => e.id > refusal.id && dayOf(e.clientTimestamp) === stamped)
    );
  }
  const day = stamped < refusedOn ? stamped : refusedOn;
  return events.some((e) => {
    if (!e.flags.includes("corrected")) return false;
    if (e.serverTimestamp.getTime() <= refusedAt + CALL_DEADLINE_MS) return false;
    // A void's own time is its receipt: its day is the one of the clock-in it takes off. A
    // new time for an entry is of that entry's day too.
    const named = events.find((x) => x.id === (e.voidsEventId ?? e.correctsEventId));
    return (
      (e.type !== "voided" && dayOf(e.clientTimestamp) === day) ||
      (named !== undefined && dayOf(named.clientTimestamp) === day)
    );
  });
}

// The newest refused entry that nobody has answered: the chip is Not accepted while there is
// one, and Today says why.
export const unanswered = (
  data: PullOutput | null,
  records: readonly OutboxRecord[],
): OutboxRecord | null =>
  records
    .filter((r) => r.standing === "rejected" && !answered(r, data, records))
    .at(-1) ?? null;

// Whether what waits here is on its way: a cycle runs, and nothing holds the sending.
export const sendingNow = (syncing: boolean, held: Waiting["held"]): boolean =>
  syncing && held === null;

// How far this phone's clock is off, carried from cycle to cycle. Only a push's answer says
// it: a cycle that sent nothing, or reached no server, leaves the last one standing.
export const skewStands = (before: number | null, last: CycleResult): number | null =>
  last.outcome === "synced" && last.clockSkewMs !== null ? last.clockSkewMs : before;

export function waiting(input: {
  // The last pull's, or null before the first.
  data: PullOutput | null;
  records: readonly OutboxRecord[];
  last: CycleResult | null;
  // How far this phone's clock is off, as a push last said (skewStands).
  skewMs: number | null;
  syncing: boolean;
  // The server would not take this session.
  refused: boolean;
  // Whether there is a system to ask: a build with no address for the office's makes no
  // check, and waits for none.
  asks: boolean;
  // The first check since the app opened, or since this person signed in, is over
  // (checkedStands).
  checked: boolean;
}): Waiting {
  const { records, last } = input;
  const unsent = records.filter(waits).length;
  const refusal = unanswered(input.data, records);
  const held: Waiting["held"] = input.refused
    ? "sign_in"
    : last?.outcome === "held"
      ? last.state === "paused"
        ? "paused"
        : "update"
      : last?.outcome === "unreachable"
        ? "offline"
        : last?.outcome === "synced" && last.state === "read_only" && unsent > 0
          ? "read_only"
          : null;
  const wrongClock = input.skewMs !== null && Math.abs(input.skewMs) > SKEW_MS;
  // Something a person must do, or must know went wrong: attention. No connection is not
  // that: the entries are safe on the phone, which is what "Saved on phone" says.
  const attention =
    refusal !== null ||
    wrongClock ||
    held === "sign_in" ||
    held === "paused" ||
    held === "update";
  const state: ChipState = attention
    ? "attention"
    : unsent > 0
      ? sendingNow(input.syncing, held)
        ? "sending"
        : "saved"
      : input.asks && !input.checked
        ? "checking"
        : "sent";
  return {
    state,
    unsent,
    refused: records.filter((r) => r.standing === "rejected").length,
    unanswered: refusal,
    held,
    wrongClock,
  };
}

// Whether the first check is over, carried on from there: a cycle has ended, however it went
// (engine.ts, createSyncer), or the chip has said anything else than Checking…. An entry
// tapped in, sent and accepted while that first cycle still pulls goes from Sending to Sent,
// never back to Checking….
export const checkedStands = (before: boolean, where: Waiting): boolean =>
  before || where.state !== "checking";

// The chip's word. Attention is "Not accepted" only where the server refused an entry:
// with sending held or a wrong clock, nothing was refused and what waits is safe here.
export const chipWord = (where: Waiting): ChipState | "refused" =>
  where.state === "attention" && where.unanswered !== null ? "refused" : where.state;

// The number behind that word, of what the word names: how many were refused, where more
// than one was; else how many are not sent yet. Null where it needs none.
export const chipCount = (where: Waiting): number | null => {
  if (chipWord(where) === "refused") return where.refused > 1 ? where.refused : null;
  return where.unsent > 0 ? where.unsent : null;
};

// Why sending is held, in words: that the phone has no connection, only where the phone itself
// says so. That entries are saved on this phone is said only while one waits here: with nothing
// unsent the words claim none.
export function heldWords(
  held: Held,
  unsent: number,
  online: boolean | null,
  {
    kept: page,
    sync,
    today,
    update,
  }: Pick<Catalog, "kept" | "sync" | "today" | "update">,
): string {
  const kept = unsent > 0;
  switch (held) {
    case "sign_in":
      return kept ? sync.signInAgain : today.nothingLoaded.signIn;
    case "paused":
      return kept ? sync.paused : today.nothingLoaded.paused;
    case "update":
      return kept ? sync.updateRequired : update.admin;
    // Only with an entry waiting (waiting, above).
    case "read_only":
      return sync.readOnly;
    case "offline": {
      const why = online === false ? sync.offline : page.noAnswer;
      return kept ? `${why} ${sync.keptHere}` : why;
    }
  }
}

// Whether a tap is stamped with a location at all: the pull's own word for this person
// (their setting, else the company's). Off, the app neither asks for a location nor sends
// one. Before the first pull nothing is known, and nothing is asked.
export const stampsOn = (data: PullOutput | null): boolean =>
  data !== null && data.locationStamps;

// Whether the office's system gave a phone with a connection no answer: the last cycle
// reached nobody, or its pull did not come back. Not while the phone says it has no
// connection, nor before a first cycle has ended, nor of a system that answered that it is
// held.
export const noAnswerCame = (last: CycleResult | null, online: boolean | null): boolean =>
  online !== false &&
  (last?.outcome === "unreachable" || (last?.outcome === "synced" && !last.pulled));

// Older than this, the schedule on the phone is said to be possibly out of date, on Week and
// where Today gives no clock-in because of it, with what checks it: a connection or, while
// the server refuses the sign-in, a new one. Where the office's system did not answer, that
// and when the schedule is from, in the words of an admin's card (admin/kept.ts).
const STALE_MS = 60 * 60_000;
type ScheduleAge = {
  pulledAt: number;
  now: number;
  timeZone: string;
  refused: boolean;
  // noAnswerCame, above.
  unanswered: boolean;
};
export function staleWords(
  { pulledAt, now, timeZone, refused, unanswered }: ScheduleAge,
  language: Language,
  t: Pick<Catalog, "kept" | "week">,
): string | null {
  if (now - pulledAt <= STALE_MS) return null;
  if (refused) return t.week.staleSignIn;
  return unanswered
    ? `${t.kept.noAnswer} ${asItStood(pulledAt, now, timeZone, language, t.kept)}`
    : t.week.stale;
}

// What Today says where the schedule gives no clock-in now: no shift today, none left, or
// when the next one is. The office may have added or moved one since this phone last heard:
// of an old schedule, Week's own words say so beside it.
export function noShiftWords(
  offer: Exclude<ReturnType<typeof offerAt>, { kind: "eligible" }>,
  schedule: ScheduleAge,
  language: Language,
  t: Pick<Catalog, "kept" | "today" | "week">,
): { kind: "none" | "over" | "later"; said: string; old: string | null } {
  const old = staleWords(schedule, language, t);
  if (offer.kind === "none") return { kind: "none", said: t.today.noShift, old };
  if (offer.next === null) return { kind: "over", said: t.today.noMoreShifts, old };
  const { shift, start } = offer.next;
  const said = t.today.shiftLater(shift.job.name, wallTime(start, language));
  return { kind: "later", said, old };
}

// What stands in front of a person: Today, another tab, or a page a press takes away: sign-in,
// an offer, the page about the location, a link to no screen. The app's index and the address
// Google's sheet comes back to draw nothing and lead on, so they are passed over.
export type Front = "today" | "tab" | "page";
export function frontOf([first, second]: readonly string[]): Front | null {
  if (first === undefined || first === "sso-callback") return null;
  if (first !== "(tabs)") return "page";
  return second === "today" ? "today" : "tab";
}

// Today's clock buttons: a press does nothing for a second after a tap was saved, and for a
// second after a page gave way to Today. The button under the finger has just become another
// one (Start break is End break, Clock out is Clock in, a page's Not now is Clock in), and the
// second of two quick taps would undo the first, or clock in a person who said no more than
// Not now. Neither the app's own opening nor a tab's press holds anything. The times are the
// phone's clock: one set back since holds nothing, so the buttons never stay dead.
const HOLD_MS = 1000;
export function tapHold(now: () => number): {
  // A tap was written.
  saved: () => void;
  // What stands in front, told each time it changes.
  front: (what: Front | null) => void;
  press: (act: () => void) => void;
} {
  let since: number | null = null;
  let before: Front | null = null;
  const begin = () => {
    since = now();
  };
  return {
    saved: begin,
    front: (what) => {
      if (what === null) return;
      if (before === "page" && what === "today") begin();
      before = what;
    },
    press: (act) => {
      const at = now();
      if (since === null || at < since || at - since >= HOLD_MS) act();
    },
  };
}
// The app's own: Today presses through it, and the layouts and what stands in for a screen
// (app/_layout, app/(tabs)/_layout, ui/fallback) tell it what is in front.
export const clockHold = tapHold(() => Date.now());

// The jobs a start or a switch may name, in name order, as Crew and the office list them. The
// pull carries the archived jobs of the person's own hours as well, for their names alone.
export const jobsToStart = (data: PullOutput): PullOutput["jobs"] =>
  data.jobs
    .filter((job) => job.status !== "archived")
    .sort((a, b) => compareNames(a.name, b.name));

// The job a clock-in names when no schedule chooses it: the person's own pick; else the
// shift open now (offerAt, clock.ts), the job the schedule would name; else the jobsite whose
// place the phone's last reading stands inside, the nearest of several; else the only one
// there is. The person can still pick another.
type JobChoice = {
  choices: readonly PullOutput["jobs"][number][];
  shifts: PullOutput["shifts"];
  day: string;
  minute: string;
  picked: string | null;
  // The phone's last reading, while fresh (location.ts), or null.
  reading: { lat: number; lng: number } | null;
  clockOff: boolean;
};

// With what made the choice, so Today can say why a jobsite is chosen: `place` is the one
// the phone stands in, which the person did not pick and no shift named.
export function jobOffered(
  input: JobChoice,
): { jobId: string; by: "picked" | "shift" | "place" | "only" } | null {
  const { choices, reading } = input;
  const offered = (jobId: string | undefined) =>
    choices.find((job) => job.id === jobId)?.id ?? null;
  const picked = offered(input.picked ?? undefined);
  if (picked !== null) return { jobId: picked, by: "picked" };
  const open = offerAt(input.shifts, input.day, input.minute);
  const shiftJob = open.kind === "eligible" ? offered(open.shift.job.id) : null;
  if (shiftJob !== null) return { jobId: shiftJob, by: "shift" };
  if (reading !== null) {
    const standing = choices
      .flatMap((job) =>
        job.place === null ? [] : [{ job, metres: metresBetween(reading, job.place) }],
      )
      .filter(({ job, metres }) => metres <= job.place!.radiusM)
      .sort((a, b) => a.metres - b.metres)[0];
    if (standing !== undefined) return { jobId: standing.job.id, by: "place" };
  }
  return choices.length === 1 && input.clockOff
    ? { jobId: choices[0]!.id, by: "only" }
    : null;
}

// Under the schedule, a switch with one place to go is one tap that names it; otherwise
// Switch job asks which.
export const oneTapSwitch = (
  switchTo: readonly string[],
  enforced: boolean,
): string | null => (enforced && switchTo.length === 1 ? switchTo[0]! : null);

// A link that opens the phone's own maps on an address: Apple Maps on an iPhone, the
// `geo:` handler (Google Maps, usually) on Android. The address is the query, as typed by
// the office, and no coordinates are sent.
export function mapsLink(address: string, platform: "ios" | "android" | string): string {
  const q = encodeURIComponent(address);
  return platform === "ios" ? `maps:0,0?q=${q}` : `geo:0,0?q=${q}`;
}

// Why Today has nothing to show: no pull has ever reached this phone. The session refused
// first, since signing in again is then the only way; then what the last cycle met. A
// connection is asked for only where the phone itself says it has none. Null before the first
// cycle ends: still loading.
export type NothingLoaded = "sign_in" | "update" | "paused" | "offline" | "failed";
export function nothingLoaded(
  last: CycleResult | null,
  refused: boolean,
  online: boolean | null,
): NothingLoaded | null {
  if (refused) return "sign_in";
  if (last === null) return null;
  if (last.outcome === "unreachable") return online === false ? "offline" : "failed";
  if (last.outcome === "held") return last.state === "paused" ? "paused" : "update";
  return "failed";
}

// Whether the server is asking for a newer build, carried from cycle to cycle. Only a cycle
// that reached the server changes it: one that heard `update_required` sets it, one that
// synced or heard the service paused clears it. A dropped response or no connection says
// nothing about the build, so the screen neither comes nor goes with one.
export function updateStands(before: boolean, last: CycleResult | null): boolean {
  if (last === null) return before;
  if (last.outcome === "held") return last.state === "update_required";
  return last.outcome === "synced" ? false : before;
}

// The screen that stands over the tabs while the server asks for a newer build
// (updateStands): for whom, how many of this phone's entries wait on it, and whether it
// can be put away. A worker's clock still works on the old build (entries are saved here
// and go out once it is updated), so a worker may put the screen away: `kept`, which lasts
// until the app next opens. That is offered only once a pull has reached this phone:
// before it there are no jobs to clock on. An admin never clocks and has nothing to carry
// on with, so theirs stays.
export function updateScreen(input: {
  stands: boolean;
  role: "worker" | "admin";
  kept: boolean;
  unsent: number;
  // A pull has reached this phone.
  loaded: boolean;
}): { for: "worker" | "admin"; waiting: number; keep: boolean } | null {
  if (!input.stands) return null;
  if (input.role === "worker" && input.kept) return null;
  return {
    for: input.role,
    waiting: input.unsent,
    keep: input.role === "worker" && input.loaded,
  };
}

// The question Today has open about its clock: whether to clock out, or which job to switch
// to. It goes when the clock no longer stands where it was asked, as after a clock-out from
// the notification, and is not asked again until a button asks it.
export type Asking = "clock-out" | "switch" | null;
export const askStands = (asking: Asking, status: ClockState["status"]): Asking =>
  (asking === "clock-out" && status !== "off") ||
  (asking === "switch" && status === "working")
    ? asking
    : null;

// Whether the sheet's button is greyed: while a cycle runs; and, as Send now, with entries
// waiting on a phone that has no connection by its own reading (provider.tsx, `online`),
// since there is nothing to send to. Not after a dropped response, which the last cycle
// also calls unreachable: the phone has a connection then, and the button is how a person
// asks again. With nothing waiting it is Check now, which always stays.
export const sendNowHeld = (input: {
  syncing: boolean;
  unsent: number;
  online: boolean | null;
}): boolean => input.syncing || (input.unsent > 0 && input.online === false);

// The main button of the sheet the chip opens. Sign in again while the server refuses the
// sign-in: until then a send and a check are refused alike. None while it asks for a newer
// build: this one gets the same answer however often it asks. Else Send now with an entry
// waiting, and Check now with none.
export type SheetButton = "sign_in" | "send" | "check";
export const sheetButton = (where: Waiting): SheetButton | null =>
  where.held === "sign_in"
    ? "sign_in"
    : where.held === "update"
      ? null
      : where.unsent > 0
        ? "send"
        : "check";

// Whether Sign in again is greyed: on a phone with no connection by its own reading, as Send
// now is. The sign-in screen could not let the person in, and behind it there is no clock.
export const signInHeld = (online: boolean | null): boolean => online === false;

// What is said as the chip turns to Needs attention: what the person must do. A refusal is
// said as its answer is heard (provider.tsx, replied), so it is not said twice here.
export type AttentionNews = "sign_in" | "paused" | "update" | "wrong_clock";
export function attentionNews(where: Waiting): AttentionNews | null {
  if (where.state !== "attention") return null;
  if (where.held === "sign_in" || where.held === "paused" || where.held === "update") {
    return where.held;
  }
  return where.wrongClock ? "wrong_clock" : null;
}

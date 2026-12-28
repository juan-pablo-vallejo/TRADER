// What Today works out (src/sync/today.ts): the running timer, an open session from an
// earlier day, what is said of a clock that is on and where there is no clock-in, the chip's
// five states and what it says as it turns, why sending is held in words, when a refused
// entry is answered, why nothing is loaded, whether a tap is stamped, and the two links.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CALL_DEADLINE_MS,
  PULL_WINDOW_DAYS,
  type PullOutput,
  whatsAppLink,
} from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import { clockState, offerAt, type ClockState } from "../../src/sync/clock";
import type { CycleResult } from "../../src/sync/engine";
import {
  type Asking,
  askStands,
  attentionNews,
  checkedStands,
  chipCount,
  chipWord,
  clockWords,
  dayHours,
  fromEarlierDay,
  heldWords,
  mapsLink,
  noAnswerCame,
  noShiftWords,
  nothingLoaded,
  sendNowHeld,
  sheetButton,
  signInHeld,
  updateScreen,
  skewStands,
  updateStands,
  sessionWorkedMs,
  spokenTimer,
  staleWords,
  stampsOn,
  timer,
  waiting,
  workedOn,
} from "../../src/sync/today";
import type { OutboxRecord, Standing } from "../../src/sync/types";

const ME = "01900000-0000-7000-8000-000000000001";
const J = "01900000-0000-7000-8000-00000000000a";
const T0 = Date.UTC(2026, 10, 16, 12, 0, 0);
const MIN = 60_000;
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const snapshot = (over: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: new Date(T0),
  me: { id: ME, role: "worker", name: "Luis" },
  company: { name: "Co", timezone: "America/New_York", phone: null },
  scheduleEnforced: false,
  locationStamps: true,
  arrivalOffer: false,
  shifts: [],
  jobs: [],
  sessions: [],
  events: [],
  ...over,
});
const pulled = (
  n: number,
  type: PullOutput["events"][number]["type"],
  at: number,
  corrects: string | null = null,
): PullOutput["events"][number] => ({
  id: id(n),
  type,
  jobId: J,
  clientTimestamp: new Date(at),
  serverTimestamp: new Date(at),
  clockSkewed: false,
  correctsEventId: corrects,
  voidsEventId: null,
  flags: [],
});
// A break's start as the office moved it twice, to each of two times: the server received the
// second later, or with the first in one save, where the id says which is the last.
const movedTwice = (
  of: number,
  first: number,
  second: number,
): PullOutput["events"][] => {
  const move = (n: number, at: number, received: number) => ({
    ...pulled(n, "paused", at, id(of)),
    serverTimestamp: new Date(received),
  });
  const LATER = T0 + 600 * MIN;
  return [LATER, LATER + MIN].flatMap((received) => {
    const both = [move(91, first, LATER), move(92, second, received)];
    return [both, [...both].reverse()];
  });
};
const record = (
  n: number,
  type: OutboxRecord["payload"]["type"],
  at: number,
  standing: Standing = "pending",
): OutboxRecord => ({
  id: id(n),
  ownerId: ME,
  kind: "labor_event",
  schemaVersion: 1,
  payload: {
    workerId: ME,
    jobId: J,
    type,
    clientTimestamp: new Date(at),
    location: null,
    timeSetByUser: false,
    capturedOffline: true,
  },
  standing,
  syncingSince: null,
  code: standing === "rejected" ? "not_scheduled" : null,
  refusedAt: null,
  flags: [],
});
const working: ClockState = { status: "working", jobId: J, since: new Date(T0) };

describe("the running timer", () => {
  it("counts from the clock-in to now, and nothing off the clock", () => {
    expect(sessionWorkedMs(snapshot(), [], { status: "off" }, T0 + 5 * MIN)).toBe(0);
    expect(sessionWorkedMs(snapshot(), [], working, T0 + 90 * MIN)).toBe(90 * MIN);
  });

  it("leaves out a break the pull shows and one still on this phone", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", T0),
        pulled(2, "paused", T0 + 60 * MIN),
        pulled(3, "resumed", T0 + 90 * MIN),
      ],
    });
    // 60 worked, 30 on a break, 30 worked: 90 at the two-hour mark.
    expect(sessionWorkedMs(data, [], working, T0 + 120 * MIN)).toBe(90 * MIN);
    // A second break, captured here and not sent yet: the timer stands still in it.
    const onBreak = [record(4, "paused", T0 + 120 * MIN)];
    const paused: ClockState = { ...working, status: "paused" };
    expect(sessionWorkedMs(data, onBreak, paused, T0 + 150 * MIN)).toBe(90 * MIN);
    const back = [...onBreak, record(5, "resumed", T0 + 150 * MIN)];
    expect(sessionWorkedMs(data, back, working, T0 + 160 * MIN)).toBe(100 * MIN);
  });

  it("counts a sent record once, skips a refused one and an entry the office replaced", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", T0),
        pulled(2, "paused", T0 + 10 * MIN),
        // The office moved that break's start to the 20-minute mark.
        pulled(3, "paused", T0 + 20 * MIN, id(2)),
      ],
    });
    const records = [
      // The same event the pull already shows: not a second break.
      record(2, "paused", T0 + 10 * MIN, "settled"),
      // The server refused it: it changes nothing.
      record(6, "resumed", T0 + 25 * MIN, "rejected"),
    ];
    const paused: ClockState = { ...working, status: "paused" };
    expect(sessionWorkedMs(data, records, paused, T0 + 60 * MIN)).toBe(20 * MIN);
  });

  // The failure: every time the office had given stood, so the hours stopped at the earliest.
  it("reads an entry the office moved twice at the last time it gave", () => {
    const paused: ClockState = { ...working, status: "paused" };
    for (const [first, second] of [
      [20, 40],
      [40, 20],
    ] as const)
      for (const moves of movedTwice(2, T0 + first * MIN, T0 + second * MIN)) {
        const data = snapshot({
          events: [
            pulled(1, "started", T0),
            pulled(2, "paused", T0 + 10 * MIN),
            ...moves,
          ],
        });
        expect(sessionWorkedMs(data, [], paused, T0 + 60 * MIN)).toBe(second * MIN);
      }
  });

  // The failure: End break pressed 16 seconds after the page had last read the clock. The time
  // fell 16 seconds under what was worked before the break, and jumped back a second later.
  it("never goes back, whatever moment it is read with", () => {
    const data = snapshot({
      events: [pulled(1, "started", T0), pulled(2, "paused", T0 + 68_000)],
    });
    const back = [record(3, "resumed", T0 + 98_000)];
    for (const now of [T0 + 70_000, T0 + 82_000, T0 + 97_999, T0 + 98_000])
      expect(sessionWorkedMs(data, back, working, now)).toBe(68_000);
    expect(sessionWorkedMs(data, back, working, T0 + 99_000)).toBe(69_000);
    // So a clock-in, from its first moment.
    expect(sessionWorkedMs(snapshot(), [], working, T0 - 16_000)).toBe(0);
  });

  it("ignores what happened before this session began", () => {
    const data = snapshot({
      events: [pulled(1, "paused", T0 - 60 * MIN), pulled(2, "resumed", T0 - 30 * MIN)],
    });
    expect(sessionWorkedMs(data, [], working, T0 + 10 * MIN)).toBe(10 * MIN);
  });

  it("writes hours, minutes and seconds in figures of one width", () => {
    expect(timer(0)).toBe("0:00:00");
    expect(timer(7 * MIN + 5_000)).toBe("0:07:05");
    expect(timer(12 * 60 * MIN + 30 * MIN + 999)).toBe("12:30:00");
    expect(timer(-5)).toBe("0:00:00");
  });
});

describe("worked today", () => {
  const DAY = "2026-11-16";
  const open = (over: Partial<PullOutput["sessions"][number]> = {}) => ({
    rootEventId: id(1),
    jobId: J,
    workDate: DAY,
    startedAt: new Date(T0),
    endedAt: null,
    state: "working" as const,
    // The server's fold counts closed intervals only: an open session's running part is
    // the phone's to add.
    workedMs: 0,
    breakMs: 0,
    voided: false,
    ...over,
  });

  it("agrees with the timer when the phone's clock was set back before a break", () => {
    // A wrong clock: a break stamped ten minutes before the clock-in the pull shows. The
    // timer leaves it out, and so do the day's hours.
    const data = snapshot({ sessions: [open()], events: [pulled(1, "started", T0)] });
    const early = [record(2, "paused", T0 - 10 * MIN)];
    const now = T0 + 60 * MIN;
    expect(workedOn(data, early, DAY, now)).toBe(
      sessionWorkedMs(data, early, working, now),
    );
    expect(workedOn(data, early, DAY, now)).toBe(60 * MIN);
  });

  it("counts an open session after a pull from its clock-in, as the timer does", () => {
    const data = snapshot({ sessions: [open()], events: [pulled(1, "started", T0)] });
    expect(workedOn(data, [], DAY, T0 + 90 * MIN)).toBe(90 * MIN);
    // A break the pull shows, then back at work: the break is left out.
    const back = snapshot({
      sessions: [open({ workedMs: 60 * MIN, breakMs: 30 * MIN })],
      events: [
        pulled(1, "started", T0),
        pulled(2, "paused", T0 + 60 * MIN),
        pulled(3, "resumed", T0 + 90 * MIN),
      ],
    });
    expect(workedOn(back, [], DAY, T0 + 120 * MIN)).toBe(90 * MIN);
    // A closed session earlier the same day adds the server's own hours.
    const two = snapshot({
      sessions: [
        open({
          rootEventId: id(7),
          startedAt: new Date(T0 - 300 * MIN),
          endedAt: new Date(T0 - 240 * MIN),
          state: "ended",
          workedMs: 60 * MIN,
        }),
        open(),
      ],
      events: [pulled(1, "started", T0)],
    });
    expect(workedOn(two, [], DAY, T0 + 30 * MIN)).toBe(90 * MIN);
  });

  it("counts an offline start, break and end that the pull does not show yet", () => {
    const data = snapshot();
    const started = [record(1, "started", T0)];
    expect(workedOn(data, started, DAY, T0 + 45 * MIN)).toBe(45 * MIN);
    const onBreak = [...started, record(2, "paused", T0 + 60 * MIN)];
    expect(workedOn(data, onBreak, DAY, T0 + 80 * MIN)).toBe(60 * MIN);
    const ended = [
      ...onBreak,
      record(3, "resumed", T0 + 90 * MIN),
      record(4, "ended", T0 + 120 * MIN),
    ];
    // 60 worked, 30 on a break, 30 worked, then off the clock: 90, however late it is.
    expect(workedOn(data, ended, DAY, T0 + 300 * MIN)).toBe(90 * MIN);
    // A refused clock-in counts nothing; another day's hours are not today's.
    expect(workedOn(data, [record(1, "started", T0, "rejected")], DAY, T0 + MIN)).toBe(0);
    expect(workedOn(data, ended, "2026-11-17", T0 + 300 * MIN)).toBe(0);
  });

  it("ends the open session the pull shows with a clock-out still on this phone", () => {
    const data = snapshot({ sessions: [open()], events: [pulled(1, "started", T0)] });
    const out = [record(5, "ended", T0 + 50 * MIN, "syncing")];
    expect(workedOn(data, out, DAY, T0 + 200 * MIN)).toBe(50 * MIN);
  });
});

describe("a question about the clock, left open", () => {
  // Today keeps what it asks, and lets it go by this as the clock changes under it.
  const after = (asked: Asking, ...clock: ClockState["status"][]) =>
    clock.reduce(askStands, asked);

  it("stands while the clock is where it was asked", () => {
    expect(after("clock-out", "working")).toBe("clock-out");
    expect(after("clock-out", "working", "paused")).toBe("clock-out");
    expect(after("switch", "working")).toBe("switch");
    expect(after(null, "working")).toBeNull();
  });

  // The failure: clocked out from the notification under the open sheet, the person was asked
  // to clock out again at the next clock-in.
  it("goes with a clock-out from the notification, and does not come back by itself", () => {
    for (const asked of ["clock-out", "switch"] as const) {
      expect(after(asked, "working", "off")).toBeNull();
      expect(after(asked, "working", "off", "working")).toBeNull();
    }
    // No job is switched to on a break.
    expect(after("switch", "working", "paused", "working")).toBeNull();
  });
});

describe("the day's hours beside its entries", () => {
  const DAY = "2026-11-16";
  const started = record(1, "started", T0);
  const ended = record(2, "ended", T0 + 60 * MIN);

  it("are left out while the timer says the same, and before anything was worked", () => {
    expect(dayHours(snapshot(), [], DAY, T0)).toBeNull();
    expect(dayHours(snapshot(), [started], DAY, T0 + 30 * MIN)).toBeNull();
    const refused = [record(1, "started", T0, "rejected")];
    expect(dayHours(snapshot(), refused, DAY, T0 + 30 * MIN)).toBeNull();
  });

  it("count every session of the day once one has ended", () => {
    expect(dayHours(snapshot(), [started, ended], DAY, T0 + 300 * MIN)).toBe(60 * MIN);
    const again = [started, ended, record(3, "started", T0 + 90 * MIN)];
    expect(dayHours(snapshot(), again, DAY, T0 + 100 * MIN)).toBe(70 * MIN);
    expect(dayHours(snapshot(), again, "2026-11-17", T0 + 100 * MIN)).toBeNull();
  });
});

describe("a session left open", () => {
  it("is from an earlier day when its clock-in's day is before the company's today", () => {
    expect(fromEarlierDay("2026-11-15", "2026-11-16")).toBe(true);
    expect(fromEarlierDay("2026-10-31", "2026-11-01")).toBe(true);
    expect(fromEarlierDay("2026-11-16", "2026-11-16")).toBe(false);
    expect(fromEarlierDay("2026-11-17", "2026-11-16")).toBe(false);
  });
});

describe("what Today says of a clock that is on", () => {
  // In New York: 8:00 AM and noon of Monday, November 16.
  const EIGHT = T0 + 60 * MIN;
  const NOON = T0 + 300 * MIN;
  const DAY = 24 * 60 * MIN;
  const LANGUAGES = [
    ["en", en.today],
    ["es", es.today],
  ] as const;
  // Intl writes a no-break space before "PM", and the catalogs hold a time to one line.
  const plain = (said: string | null) => said?.replace(/[\u00a0\u202f]/g, " ") ?? null;
  // What is said at `now` with these entries pulled and these still on this phone.
  const words = (
    [language, t]: (typeof LANGUAGES)[number],
    events: PullOutput["events"],
    records: readonly OutboxRecord[],
    now: number,
  ) => {
    const start = events.find((e) => e.type === "started")!;
    const data = snapshot({
      events,
      sessions: [
        {
          rootEventId: start.id,
          jobId: J,
          workDate: "2026-11-16",
          startedAt: start.clientTimestamp,
          endedAt: null,
          state: events.at(-1)!.type === "paused" ? "paused" : "working",
          workedMs: 0,
          breakMs: 0,
          voided: false,
        },
      ],
    });
    const clock = clockState(data, records);
    if (clock.status === "off") throw new Error("the clock is off");
    const said = clockWords({ data, records, clock, job: "Elm St", now }, language, t);
    return {
      since: plain(said.since),
      earlier: plain(said.earlier),
      clockOut: plain(said.clockOut),
    };
  };
  const [EN, ES] = LANGUAGES;

  // The failure: at 12:05 the phone read "On a break, Since 8:00 AM", the clock-in's time,
  // and the question gave the hours with no word of the break.
  it("on a break gives the break's own start, and the clock-out question names the break", () => {
    const clockIn = pulled(1, "started", EIGHT);
    const now = NOON + 5 * MIN;
    for (const [events, records] of [
      [[clockIn, pulled(2, "paused", NOON)], []],
      // Tapped with no signal: still on this phone.
      [[clockIn], [record(2, "paused", NOON)]],
    ] as const) {
      expect(words(EN, [...events], records, now)).toEqual({
        since: "Since 12:00 PM",
        earlier: null,
        clockOut:
          "4 h 00 min worked at Elm St. You have been on a break since 12:00 PM. That time is not counted.",
      });
      expect(words(ES, [...events], records, now)).toEqual({
        since: "Desde las 12:00 p. m.",
        earlier: null,
        clockOut:
          "4 h 00 min trabajadas en Elm St. Estás en descanso desde las 12:00 p. m. Ese tiempo no se cuenta.",
      });
    }
  });

  it("while working gives the clock-in's time, and names no break that has ended", () => {
    const events = [
      pulled(1, "started", EIGHT),
      pulled(2, "paused", NOON),
      pulled(3, "resumed", NOON + 30 * MIN),
    ];
    expect(words(EN, events, [], NOON + 60 * MIN)).toEqual({
      since: "Since 8:00 AM",
      earlier: null,
      clockOut: "4 h 30 min worked at Elm St.",
    });
  });

  // The failure: the next morning's clock-out put the whole night on the first day, and
  // nobody was told to have it corrected.
  it("left on from an earlier day, says to clock out now and ask the office to correct the time", () => {
    const events = [pulled(1, "started", EIGHT)];
    const now = EIGHT + DAY - 65 * MIN;
    expect(words(EN, events, [], now)).toEqual({
      since: null,
      earlier:
        "You are still on the clock at Elm St from Mon, Nov 16. Clock out now, then ask the office to correct the time.",
      clockOut:
        "22 h 55 min worked at Elm St. Clock out now, then ask the office to correct the time.",
    });
    expect(words(ES, events, [], now)).toEqual({
      since: null,
      earlier:
        "Sigues trabajando en Elm St desde el lun, 16 nov. Marca salida ahora y luego pide a la oficina que corrija la hora.",
      clockOut:
        "22 h 55 min trabajadas en Elm St. Marca salida ahora y luego pide a la oficina que corrija la hora.",
    });
  });

  it("gives a break left running from an earlier day with its day, and one begun today by its time", () => {
    const clockIn = pulled(1, "started", EIGHT);
    const left = [clockIn, pulled(2, "paused", NOON)];
    const now = EIGHT + DAY;
    expect(words(EN, left, [], now)).toMatchObject({
      // A bare "Since 12:00 PM" would read as today's.
      since: null,
      clockOut:
        "4 h 00 min worked at Elm St. You have been on a break since Mon, Nov 16 at 12:00 PM. That time is not counted. Clock out now, then ask the office to correct the time.",
    });
    expect(words(ES, left, [], now)).toMatchObject({
      since: null,
      clockOut:
        "4 h 00 min trabajadas en Elm St. Estás en descanso desde el lun, 16 nov a las 12:00 p. m. Ese tiempo no se cuenta. Marca salida ahora y luego pide a la oficina que corrija la hora.",
    });
    const today = [record(2, "paused", EIGHT + DAY - 10 * MIN)];
    expect(words(EN, [clockIn], today, now)).toMatchObject({ since: "Since 7:50 AM" });
  });

  it("takes the running break's start from the entry that began it, the office's where it moved it", () => {
    const clockIn = pulled(1, "started", EIGHT);
    const paused = pulled(2, "paused", NOON);
    const at = (events: PullOutput["events"], records: readonly OutboxRecord[]) =>
      words(EN, events, records, NOON + 60 * MIN).since;
    expect(at([clockIn, paused, pulled(3, "paused", NOON + 20 * MIN, id(2))], [])).toBe(
      "Since 12:20 PM",
    );
    // Moved twice: the last time it gave, the later one of the day or not.
    for (const [first, second, said] of [
      [20, 40, "Since 12:40 PM"],
      [40, 20, "Since 12:20 PM"],
    ] as const)
      for (const moves of movedTwice(2, NOON + first * MIN, NOON + second * MIN))
        expect(at([clockIn, paused, ...moves], [])).toBe(said);
    // A second break, after one that ended.
    expect(
      at(
        [clockIn, paused],
        [record(3, "resumed", NOON + 10 * MIN), record(4, "paused", NOON + 40 * MIN)],
      ),
    ).toBe("Since 12:40 PM");
    // An End break the server refused ends nothing, and a clock-in it would not take on top
    // of an open session starts nothing.
    expect(
      at([clockIn, paused], [record(3, "resumed", NOON + 10 * MIN, "rejected")]),
    ).toBe("Since 12:00 PM");
    expect(at([clockIn, paused], [record(3, "started", NOON + 10 * MIN)])).toBe(
      "Since 12:00 PM",
    );
    // The phone's clock set back past the clock-in: the time its own entry holds.
    expect(at([clockIn], [record(2, "paused", EIGHT - 10 * MIN)])).toBe("Since 7:50 AM");
  });
});

describe("what Today says where the schedule gives no clock-in", () => {
  // 7:00 AM in New York.
  const NOW = T0;
  const HOUR = 60 * MIN;
  const ZONE = "America/New_York";
  const shift = (start: string, end: string): PullOutput["shifts"][number] => ({
    id: id(1),
    workDate: "2026-11-16",
    start,
    end,
    job: { id: J, name: "Elm St", address: null, notes: null, place: null },
    locked: false,
  });
  // What is said then, with these shifts, of a schedule the phone last heard at `pulledAt`.
  const said = (
    [language, t]: readonly ["en" | "es", typeof en | typeof es],
    shifts: PullOutput["shifts"],
    pulledAt: number,
    { refused = false, unanswered = false } = {},
  ) => {
    const offer = offerAt(shifts, "2026-11-16", "07:00");
    if (offer.kind === "eligible") throw new Error("there is a clock-in");
    const schedule = { pulledAt, now: NOW, timeZone: ZONE, refused, unanswered };
    const words = noShiftWords(offer, schedule, language, t);
    const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
    return [words.kind, plain(words.said), words.old && plain(words.old)];
  };
  const EN = ["en", en] as const;
  const ES = ["es", es] as const;

  // The failure: a shift added overnight, a phone with no signal at the jobsite, and Today
  // saying "You have no shift today" as a fact, from yesterday's schedule.
  it("says of a schedule past Week's limit, in Week's own words, that it may be out of date", () => {
    // Last heard at 5 PM the day before.
    const yesterday = NOW - 14 * HOUR;
    expect(said(EN, [], yesterday)).toEqual([
      "none",
      "You have no shift today.",
      "This may be out of date. Connect to check it.",
    ]);
    expect(said(ES, [], yesterday)).toEqual([
      "none",
      "No tienes turno hoy.",
      "Puede estar desactualizado. Conéctate para revisarlo.",
    ]);
    // As much where the day's shifts are over, or the next is hours away.
    expect(said(EN, [shift("04:00", "06:00")], yesterday)).toEqual([
      "over",
      "You have no more shifts today.",
      en.week.stale,
    ]);
    expect(said(ES, [shift("13:00", "17:00")], yesterday)).toEqual([
      "later",
      "Tu próximo turno es en Elm St a la 1:00 p. m. Puedes marcar entrada 15 minutos antes.",
      es.week.stale,
    ]);
  });

  // The failure: signed out from the office on a phone with a good signal, a worker was told
  // to connect.
  it("says to sign in again while the server refuses the sign-in, as Week does", () => {
    const pulledAt = NOW - 14 * HOUR;
    for (const unanswered of [false, true]) {
      const how = { refused: true, unanswered };
      const old = { pulledAt, now: NOW, timeZone: ZONE, ...how };
      expect(said(EN, [], pulledAt, how)[2]).toBe(
        "This may be out of date. Sign in again to check it.",
      );
      expect(staleWords(old, ...EN)).toBe(en.week.staleSignIn);
      expect(said(ES, [], pulledAt, how)[2]).toBe(
        "Puede estar desactualizado. Inicia sesión de nuevo para revisarlo.",
      );
      expect(staleWords(old, ...ES)).toBe(es.week.staleSignIn);
    }
  });

  // The failure: with a good signal and the office's system down, a worker was told to
  // connect.
  it("says the office's system did not answer a phone that has a connection", () => {
    const how = { unanswered: true };
    expect(said(EN, [], NOW - 14 * HOUR, how)[2]).toBe(
      "The office's system did not answer. This is how it stood on Sun, Nov 15 at 5:00 PM.",
    );
    expect(said(ES, [], NOW - 2 * HOUR, how)[2]).toBe(
      "El sistema de la oficina no respondió. Así estaba a las 5:00 a. m.",
    );
    expect(said(EN, [], NOW - HOUR, how)[2]).toBeNull();
  });

  it("tells a system that did not answer from no connection, and from one that did", () => {
    const pulled = (ok: boolean): CycleResult => ({
      outcome: "synced",
      state: "normal",
      settled: 0,
      rejected: 0,
      drained: true,
      pulled: ok,
      clockSkewMs: null,
    });
    const unreachable: CycleResult = { outcome: "unreachable" };
    for (const online of [true, null]) {
      expect(noAnswerCame(unreachable, online)).toBe(true);
      expect(noAnswerCame(pulled(false), online)).toBe(true);
      expect(noAnswerCame(pulled(true), online)).toBe(false);
      expect(noAnswerCame({ outcome: "held", state: "paused" }, online)).toBe(false);
      // No cycle has ended: nothing has been asked yet.
      expect(noAnswerCame(null, online)).toBe(false);
    }
    expect(noAnswerCame(unreachable, false)).toBe(false);
    expect(noAnswerCame(pulled(false), false)).toBe(false);
  });

  it("says nothing of its age within the hour, nor on a clock set back since the pull", () => {
    // As Week says it.
    const week = (pulledAt: number, refused = false) =>
      staleWords(
        { pulledAt, now: NOW, timeZone: ZONE, refused, unanswered: false },
        ...EN,
      );
    for (const pulledAt of [NOW, NOW - HOUR, NOW + 3 * HOUR]) {
      expect(said(EN, [], pulledAt)[2]).toBeNull();
      expect(week(pulledAt)).toBeNull();
      expect(week(pulledAt, true)).toBeNull();
    }
    expect(said(EN, [], NOW - HOUR - 1)[2]).toBe(en.week.stale);
    expect(week(NOW - HOUR - 1)).toBe(en.week.stale);
  });
});

describe("the chip", () => {
  const synced: CycleResult = {
    outcome: "synced",
    state: "normal",
    settled: 0,
    rejected: 0,
    drained: true,
    pulled: true,
    clockSkewMs: 0,
  };
  const base = {
    data: snapshot(),
    records: [],
    last: synced,
    skewMs: null,
    syncing: false,
    refused: false,
    asks: true,
    checked: true,
  };

  it("says Sent with nothing waiting, Saved on phone with an entry, Sending while it goes", () => {
    expect(waiting(base)).toMatchObject({ state: "sent", unsent: 0, held: null });
    const one = [record(1, "started", T0)];
    expect(waiting({ ...base, records: one })).toMatchObject({
      state: "saved",
      unsent: 1,
    });
    expect(waiting({ ...base, records: one, syncing: true }).state).toBe("sending");
    // A record the pull has not pruned yet is sent: it waits for nothing.
    expect(
      waiting({ ...base, records: [record(1, "started", T0, "settled")] }).state,
    ).toBe("sent");
  });

  // The failure: the warning lasted the one cycle that pushed, and the next, with nothing to
  // send, took it away with the clock still wrong.
  it("keeps the wrong clock's warning until a push answers otherwise", () => {
    const quiet: CycleResult = { ...synced, clockSkewMs: null };
    const told = skewStands(null, { ...synced, clockSkewMs: 6 * MIN });
    expect(told).toBe(6 * MIN);
    expect(skewStands(told, quiet)).toBe(6 * MIN);
    expect(skewStands(told, { outcome: "unreachable" })).toBe(6 * MIN);
    expect(skewStands(told, synced)).toBe(0);
    expect(skewStands(null, quiet)).toBeNull();
    expect(waiting({ ...base, last: quiet, skewMs: told }).wrongClock).toBe(true);
  });

  it("stays Saved on phone with no connection, never Sending and never an alarm", () => {
    const offline = { ...base, last: { outcome: "unreachable" } as CycleResult };
    const one = [record(1, "started", T0)];
    expect(waiting({ ...offline, records: one, syncing: true })).toMatchObject({
      state: "saved",
      held: "offline",
    });
    expect(waiting(offline)).toMatchObject({ state: "sent", held: "offline" });
    expect(waiting({ ...base, last: null, records: one }).state).toBe("saved");
  });

  it("needs attention for a refused entry, a wrong clock, or sending held for the person to act", () => {
    expect(
      waiting({ ...base, records: [record(1, "started", T0, "rejected")] }),
    ).toMatchObject({ state: "attention", refused: 1, unsent: 0 });
    expect(waiting({ ...base, skewMs: 6 * MIN })).toMatchObject({
      state: "attention",
      wrongClock: true,
    });
    expect(waiting({ ...base, skewMs: -5 * MIN }).state).toBe("sent");
    expect(waiting({ ...base, refused: true })).toMatchObject({
      state: "attention",
      held: "sign_in",
    });
    for (const [state, held] of [
      ["paused", "paused"],
      ["update_required", "update"],
    ] as const) {
      expect(
        waiting({ ...base, last: { outcome: "held", state } as CycleResult }),
      ).toMatchObject({ state: "attention", held });
    }
    // The word says refused only of a refusal: held, or on a wrong clock, nothing was.
    const said = (over: Partial<Parameters<typeof waiting>[0]>) =>
      chipWord(waiting({ ...base, ...over }));
    const kept = [record(1, "started", T0)];
    const update = { outcome: "held", state: "update_required" } as CycleResult;
    expect(said({ records: [record(1, "started", T0, "rejected")] })).toBe("refused");
    expect(said({ records: kept, last: update })).toBe("attention");
    expect(said({ skewMs: 6 * MIN })).toBe("attention");
    expect(said({ refused: true })).toBe("attention");
    expect(said({ records: kept })).toBe("saved");
    // Read-only holds a push and asks nothing of the person: saved, with the reason.
    expect(
      waiting({
        ...base,
        records: [record(1, "started", T0)],
        last: { ...synced, state: "read_only" },
      }),
    ).toMatchObject({ state: "saved", held: "read_only" });
  });
});

// The failure: the app opened, and the chip said Sent before anything had been asked. The
// other one would be Checking… left standing on a phone that gets no answer. How a cycle's
// end is told, however it went, is engine.test.ts.
describe("the chip before its first check is over", () => {
  const opened = {
    data: snapshot(),
    records: [],
    last: null,
    skewMs: null,
    syncing: true,
    refused: false,
    asks: true,
    checked: false,
  };
  const said = (over: Partial<Parameters<typeof waiting>[0]>) =>
    chipWord(waiting({ ...opened, ...over }));
  const tapped = [record(1, "started", T0)];

  it("says Checking… with nothing waiting, on a phone that has loaded nothing yet too", () => {
    expect(said({})).toBe("checking");
    expect(said({ data: null })).toBe("checking");
    // Before the cycle has begun: the app opened in the background, and nothing was asked.
    expect(said({ syncing: false })).toBe("checking");
  });

  it("says Sent once it is over, whatever it came to: every entry here was accepted", () => {
    const nothingAsked = {
      settled: 0,
      rejected: 0,
      drained: true,
      pulled: false,
      clockSkewMs: null,
    };
    for (const last of [
      // It threw: there is no outcome.
      null,
      { outcome: "unreachable" },
      { outcome: "synced", state: "normal", ...nothingAsked },
      { outcome: "synced", state: "read_only", ...nothingAsked },
    ] satisfies (CycleResult | null)[]) {
      expect(said({ last, checked: true, syncing: false })).toBe("sent");
      // The next check, a minute later, is no news either.
      expect(said({ last, checked: true })).toBe("sent");
    }
  });

  it("waits for no check where there is no system to ask", () => {
    expect(said({ asks: false, syncing: false })).toBe("sent");
  });

  it("says at once what waits here, and what asks for attention", () => {
    expect(said({ records: tapped, syncing: false })).toBe("saved");
    expect(said({ records: tapped })).toBe("sending");
    expect(said({ records: [record(1, "started", T0, "rejected")] })).toBe("refused");
    expect(said({ refused: true })).toBe("attention");
    expect(said({ skewMs: 6 * MIN })).toBe("attention");
  });

  // Each step as the provider carries it: the first cycle still pulls while the tap's entry
  // is sent, answered and pruned.
  it("never goes back to Checking… from a tap", () => {
    let checked = false;
    const step = (over: Partial<Parameters<typeof waiting>[0]>) => {
      const where = waiting({ ...opened, ...over, checked });
      checked = checkedStands(checked, where);
      return chipWord(where);
    };
    expect(step({})).toBe("checking");
    expect(checked).toBe(false);
    expect(step({ records: tapped })).toBe("sending");
    expect(step({ records: [record(1, "started", T0, "settled")] })).toBe("sent");
    expect(step({})).toBe("sent");
  });

  it("is no news to say aloud", () => {
    expect(attentionNews(waiting(opened))).toBeNull();
  });
});

describe("the number behind the chip's word", () => {
  const count = (over: Partial<Parameters<typeof waiting>[0]>) =>
    chipCount(
      waiting({
        data: snapshot(),
        records: [],
        last: null,
        skewMs: null,
        syncing: false,
        refused: false,
        asks: true,
        checked: true,
        ...over,
      }),
    );

  // The failure: one entry refused and two waiting behind it read "Not accepted · 2".
  it("counts what the word names: the refused, or what is not sent yet", () => {
    const waitingHere = record(1, "started", T0);
    const no = (n: number) => record(n, "started", T0, "rejected");
    expect(
      count({ records: [no(1), record(2, "paused", T0), record(3, "resumed", T0)] }),
    ).toBe(null);
    expect(count({ records: [no(1), no(2), record(3, "paused", T0)] })).toBe(2);
    expect(count({ records: [waitingHere] })).toBe(1);
    expect(count({ records: [waitingHere, record(2, "paused", T0)] })).toBe(2);
    expect(count({})).toBe(null);
  });
});

describe("why sending is held", () => {
  const all = ["sign_in", "paused", "update", "offline"] as const;

  // The failure: with no connection the sheet said entries were saved on the phone where
  // none waited.
  it("claims no entry kept on this phone where none waits", () => {
    for (const held of all) {
      expect(heldWords(held, 0, false, en)).not.toMatch(/saved|entr/i);
      expect(heldWords(held, 0, false, es)).not.toMatch(/guardad|registro/i);
    }
    expect(heldWords("offline", 0, false, en)).toBe("No connection.");
    expect(heldWords("offline", 0, false, es)).toBe("Sin conexión.");
  });

  // The failure: with the office's system down the page said it did not answer, and the
  // chip's sheet over it said "No connection.".
  it("blames the connection only where the phone itself says it has none", () => {
    for (const online of [true, null]) {
      expect(heldWords("offline", 0, online, en)).toBe(
        "The office's system did not answer.",
      );
      expect(heldWords("offline", 2, online, es)).toBe(
        "El sistema de la oficina no respondió. Tus registros están guardados en este teléfono.",
      );
    }
  });

  it("says that what waits is saved on this phone", () => {
    for (const held of [...all, "read_only"] as const) {
      expect(heldWords(held, 1, false, en)).toMatch(/saved on this phone/);
      expect(heldWords(held, 1, false, es)).toMatch(/guardad.* en este teléfono/);
    }
    expect(heldWords("offline", 2, false, en)).toBe(
      "No connection. Your entries are saved on this phone.",
    );
    expect(heldWords("offline", 2, false, es)).toBe(
      "Sin conexión. Tus registros están guardados en este teléfono.",
    );
  });
});

describe("a refused entry", () => {
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  // Monday in New York: 7:00 AM is T0 and 4:00 PM a clock-out made with no signal. The phone
  // sends it at 7:00 the next morning, and the server refuses it then.
  const FOUR = T0 + 9 * HOUR;
  const REFUSED = T0 + DAY;
  const refused = (
    n: number,
    type: OutboxRecord["payload"]["type"],
    at: number,
    refusedAt: number | null,
  ): OutboxRecord => ({ ...record(n, type, at, "rejected"), refusedAt });
  // An entry the office wrote: the server marks each one `corrected` (sync/flags.ts).
  const office = (
    n: number,
    type: PullOutput["events"][number]["type"],
    at: number,
    receivedAt: number,
    over: Partial<PullOutput["events"][number]> = {},
  ): PullOutput["events"][number] => ({
    ...pulled(n, type, at),
    serverTimestamp: new Date(receivedAt),
    flags: ["corrected"],
    ...over,
  });
  const where = (
    records: readonly OutboxRecord[],
    events: PullOutput["events"],
    now = REFUSED + 2 * HOUR,
  ) =>
    waiting({
      data: snapshot({ serverNow: new Date(now), events }),
      records,
      last: {
        outcome: "synced",
        state: "normal",
        settled: 0,
        rejected: 0,
        drained: true,
        pulled: true,
        clockSkewMs: 0,
      },
      skewMs: null,
      syncing: false,
      refused: false,
      asks: true,
      checked: true,
    });
  const word = (...args: Parameters<typeof where>) => chipWord(where(...args));
  const clockIn = pulled(1, "started", T0);
  const clockOut = refused(5, "ended", FOUR, REFUSED);

  // The failure: the office ended the day at 6:30 PM with a time it guessed, so the person's
  // own clock-out was refused the next morning, and the chip read Sent over it.
  it("is Not accepted when the office had already ended that day, whatever time it gave", () => {
    for (const guess of [FOUR - 30 * MIN, FOUR, FOUR + HOUR]) {
      const evening = office(7, "ended", guess, T0 + 11.5 * HOUR);
      expect(word([clockOut], [clockIn, evening])).toBe("refused");
    }
  });

  it("is answered by what the office writes for that day after it: hours, a new time or a void", () => {
    const later = REFUSED + HOUR;
    const evening = office(7, "ended", FOUR + HOUR, T0 + 11.5 * HOUR);
    const answers: PullOutput["events"][number][] = [
      office(8, "ended", FOUR, later),
      office(8, "ended", FOUR, later, { correctsEventId: id(7) }),
      // A void sits at its own receipt, a day later: the day is the one of what it takes off.
      office(8, "voided", later, later, { voidsEventId: id(1) }),
    ];
    for (const answer of answers) {
      expect(word([clockOut], [clockIn, evening, answer])).toBe("sent");
    }
    // Answered, it is still listed in the sheet.
    expect(where([clockOut], [clockIn, answers[0]!])).toMatchObject({
      state: "sent",
      refused: 1,
      unanswered: null,
    });
  });

  it("is not answered by another day's entry, nor by one of the person's own", () => {
    const later = REFUSED + HOUR;
    // Tuesday's hours, added by the office.
    expect(word([clockOut], [clockIn, office(8, "started", REFUSED, later)])).toBe(
      "refused",
    );
    // Monday's clock-in, taken off by the office on Tuesday, answers nothing of Tuesday's.
    const tuesday = refused(5, "started", REFUSED, REFUSED);
    const taken = office(8, "voided", later, later, { voidsEventId: id(1) });
    expect(word([tuesday], [clockIn, taken])).toBe("refused");
    // A clock-in the server refused at 7:10, and the one it took at 7:20: the ten minutes
    // between are the office's to add.
    const first = refused(5, "started", T0 + 10 * MIN, T0 + 10 * MIN);
    const second = { ...pulled(6, "started", T0 + 20 * MIN) };
    expect(word([first], [second], T0 + HOUR)).toBe("refused");
    expect(
      word([first, record(6, "started", T0 + 20 * MIN, "settled")], [], T0 + HOUR),
    ).toBe("refused");
  });

  // Two people at once: the push's time is read before its records are judged, so an office
  // entry that made the server refuse one can be received a moment after that time.
  it("is not answered by what the office wrote while the server was judging it", () => {
    const during = (ms: number) => [clockIn, office(7, "ended", FOUR, REFUSED + ms)];
    expect(word([clockOut], during(1))).toBe("refused");
    expect(word([clockOut], during(CALL_DEADLINE_MS))).toBe("refused");
    expect(word([clockOut], during(CALL_DEADLINE_MS + 1))).toBe("sent");
  });

  // The ids are made by two clocks, the phone's and the office's browser's.
  it("is answered on a phone whose clock runs ahead, though the office's id reads as older", () => {
    const answer = office(3, "ended", FOUR, REFUSED + HOUR);
    expect(word([clockOut], [clockIn, answer])).toBe("sent");
  });

  it("stays for the days of the pull's window, counted from the day it was refused", () => {
    // Made three weeks before the phone had signal again: said all the same.
    const old = refused(5, "ended", REFUSED - 21 * DAY, REFUSED);
    for (const kept of [clockOut, old]) {
      expect(word([kept], [], REFUSED + MIN)).toBe("refused");
      expect(word([kept], [], REFUSED + (PULL_WINDOW_DAYS - 1) * DAY)).toBe("refused");
      expect(word([kept], [], REFUSED + PULL_WINDOW_DAYS * DAY)).toBe("sent");
    }
  });

  // A phone's clock three days ahead: nothing was made after the server refused it.
  it("stamped ahead of its refusal, belongs to the day it was refused", () => {
    const ahead = refused(5, "started", T0 + 3 * DAY, T0);
    expect(word([ahead], [], T0 + HOUR)).toBe("refused");
    expect(word([ahead], [office(8, "started", T0, T0 + HOUR)], T0 + 2 * HOUR)).toBe(
      "sent",
    );
    expect(word([ahead], [], T0 + PULL_WINDOW_DAYS * DAY)).toBe("sent");
  });

  it("gives the newest one not answered, and none once each is", () => {
    const monday = refused(3, "ended", FOUR, REFUSED);
    const tuesday = refused(6, "started", REFUSED, REFUSED);
    expect(where([monday, tuesday], []).unanswered).toMatchObject({ id: id(6) });
    // The office corrected Tuesday: Monday's is the newest left.
    const answer = office(8, "started", REFUSED, REFUSED + HOUR);
    expect(where([monday, tuesday], [answer])).toMatchObject({
      state: "attention",
      refused: 2,
      unanswered: { id: id(3) },
    });
    expect(where([], []).unanswered).toBeNull();
  });

  // A row a build without the server's time left on the phone.
  describe("with no time of refusal", () => {
    it("is answered by a later entry for its day that was accepted, the person's own or the office's", () => {
      const start = refused(5, "started", T0, null);
      const now = T0 + HOUR;
      expect(word([start], [], now)).toBe("refused");
      // An entry of another day, accepted: not a correction of this one.
      const tomorrow = record(2, "started", T0 + DAY, "settled");
      expect(word([start, tomorrow], [], now)).toBe("refused");
      // A clock-in later the same day, accepted: the chip clears, and the refusal is still
      // listed in the sheet.
      const again = record(7, "started", T0 + 20 * MIN, "settled");
      expect(where([start, again], [], now)).toMatchObject({ state: "sent", refused: 1 });
      // Once the pull shows it and the settled copy is pruned, it still clears.
      expect(word([start], [pulled(7, "started", T0 + 20 * MIN)], now)).toBe("sent");
      // An entry made before the refused one corrects nothing, even when the server took it
      // after: a day captured offline arrives at once.
      const earlier = {
        ...pulled(4, "started", T0 - 60 * MIN),
        serverTimestamp: new Date(T0 + 600 * MIN),
      };
      expect(word([start], [earlier], now)).toBe("refused");
    });

    it("is answered once its day has left the pull's window", () => {
      // A refusal the office corrected long ago: neither record is on the phone now. Two
      // weeks on, the chip is not back on Needs attention with nothing left to do.
      const old = refused(5, "started", T0 - PULL_WINDOW_DAYS * DAY, null);
      expect(where([old], [], T0)).toMatchObject({ state: "sent", refused: 1 });
    });
  });
});

describe("the location stamp's switch", () => {
  it("is on only when the last pull says so", () => {
    expect(stampsOn(snapshot())).toBe(true);
    expect(stampsOn(snapshot({ locationStamps: false }))).toBe(false);
    // Before the first pull nothing is known, and nothing is asked of the person.
    expect(stampsOn(null)).toBe(false);
  });
});

describe("the two links", () => {
  it("opens the phone's own maps on the address as the office typed it", () => {
    expect(mapsLink("14 Elmgrove Ave, Providence, RI", "ios")).toBe(
      "maps:0,0?q=14%20Elmgrove%20Ave%2C%20Providence%2C%20RI",
    );
    expect(mapsLink("Calle 8 #12 & Main", "android")).toBe(
      "geo:0,0?q=Calle%208%20%2312%20%26%20Main",
    );
  });

  it("opens a chat on WhatsApp, and nothing on the phone dials or texts", () => {
    // The office's number as the office types it, read as a United States number.
    expect(whatsAppLink("(401) 555-0142")).toBe("https://wa.me/14015550142");
    const src = fileURLToPath(new URL("../../src", import.meta.url).href);
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path) : [path];
      });
    const dialing = files(src).filter((path) =>
      /\b(?:tel|sms):|telLink/.test(readFileSync(path, "utf8")),
    );
    expect(dialing).toEqual([]);
  });
});

describe("Today with nothing loaded", () => {
  const synced = (pulled: boolean): CycleResult => ({
    outcome: "synced",
    state: "normal",
    settled: 0,
    rejected: 0,
    drained: true,
    pulled,
    clockSkewMs: null,
  });

  it("says the real reason, and asks for a connection only of a phone that has none", () => {
    expect(nothingLoaded({ outcome: "unreachable" }, false, false)).toBe("offline");
    expect(
      nothingLoaded({ outcome: "held", state: "update_required" }, false, true),
    ).toBe("update");
    expect(nothingLoaded({ outcome: "held", state: "paused" }, false, true)).toBe(
      "paused",
    );
    // The session refused wins over whatever the cycle said: signing in again is the way.
    expect(nothingLoaded(synced(false), true, true)).toBe("sign_in");
    expect(nothingLoaded({ outcome: "unreachable" }, true, false)).toBe("sign_in");
    // Reached, and the pull still failed; or not reached by a phone that has a connection, or
    // has not said: not a connection to look for.
    expect(nothingLoaded(synced(false), false, true)).toBe("failed");
    expect(nothingLoaded({ outcome: "unreachable" }, false, true)).toBe("failed");
    expect(nothingLoaded({ outcome: "unreachable" }, false, null)).toBe("failed");
  });

  it("waits for the first cycle before it says anything", () => {
    expect(nothingLoaded(null, false, null)).toBeNull();
  });
});

describe("the chip turning to Needs attention", () => {
  const where = (over: Partial<ReturnType<typeof waiting>>) => ({
    state: "attention" as const,
    unsent: 0,
    refused: 0,
    unanswered: null,
    held: null,
    wrongClock: false,
    ...over,
  });

  it("is said with what the person must do", () => {
    expect(attentionNews(where({ held: "sign_in" }))).toBe("sign_in");
    expect(attentionNews(where({ held: "paused" }))).toBe("paused");
    expect(attentionNews(where({ held: "update" }))).toBe("update");
    expect(attentionNews(where({ wrongClock: true }))).toBe("wrong_clock");
  });

  it("leaves a refusal to the news the cycle gives, and says nothing off attention", () => {
    expect(attentionNews(where({ refused: 1 }))).toBeNull();
    expect(attentionNews(where({ state: "saved", held: "offline" }))).toBeNull();
  });
});

describe("the timer, spoken", () => {
  it("is hours and minutes, the seconds left out", () => {
    expect(spokenTimer(0)).toEqual({ hours: 0, minutes: 0 });
    expect(spokenTimer((2 * 3600 + 5 * 60 + 59) * 1000)).toEqual({
      hours: 2,
      minutes: 5,
    });
    expect(spokenTimer(-1000)).toEqual({ hours: 0, minutes: 0 });
  });
});

describe("the update-required screen", () => {
  const HELD = { outcome: "held", state: "update_required" } as const;
  const base = {
    stands: true,
    role: "worker",
    kept: false,
    unsent: 0,
    loaded: true,
  } as const;

  it("shows while the server asks for a newer build, to a worker and an admin alike", () => {
    expect(updateScreen({ ...base, unsent: 2 })).toEqual({
      for: "worker",
      waiting: 2,
      keep: true,
    });
    expect(updateScreen({ ...base, role: "admin" })).toEqual({
      for: "admin",
      waiting: 0,
      keep: false,
    });
  });

  it("is put away by a worker's Keep clocking, never by an admin, and not shown otherwise", () => {
    expect(updateScreen({ ...base, kept: true })).toBeNull();
    // An admin never clocks: there is nothing to keep doing on this build.
    expect(updateScreen({ ...base, role: "admin", kept: true })).not.toBeNull();
    expect(updateScreen({ ...base, stands: false })).toBeNull();
  });

  it("offers no Keep clocking to a worker whose jobs never reached this phone", () => {
    expect(updateScreen({ ...base, loaded: false })).toMatchObject({ keep: false });
  });

  it("stands from the cycle that heard it until one that reached the server says otherwise", () => {
    expect(updateStands(false, HELD)).toBe(true);
    // A dropped response, or no connection, says nothing about the build: it stays.
    expect(updateStands(true, { outcome: "unreachable" } as CycleResult)).toBe(true);
    expect(updateStands(true, null)).toBe(true);
    // And it does not come from one either.
    expect(updateStands(false, { outcome: "unreachable" } as CycleResult)).toBe(false);
    // The server reached, and asking for something else: it goes.
    expect(updateStands(true, { outcome: "held", state: "paused" })).toBe(false);
    expect(updateStands(true, { outcome: "synced" } as CycleResult)).toBe(false);
  });
});

describe("Send now, greyed", () => {
  it("is greyed while a cycle runs, and with entries waiting on a phone with no connection", () => {
    expect(sendNowHeld({ syncing: true, unsent: 0, online: true })).toBe(true);
    expect(sendNowHeld({ syncing: false, unsent: 2, online: false })).toBe(true);
  });

  it("stays after a dropped response: the phone has a connection, or has not said", () => {
    expect(sendNowHeld({ syncing: false, unsent: 2, online: true })).toBe(false);
    expect(sendNowHeld({ syncing: false, unsent: 2, online: null })).toBe(false);
  });

  it("stays as Check now with nothing waiting, connection or none", () => {
    expect(sendNowHeld({ syncing: false, unsent: 0, online: false })).toBe(false);
  });
});

describe("the main button of the chip's sheet", () => {
  const last: CycleResult = {
    outcome: "synced",
    state: "normal",
    settled: 0,
    rejected: 0,
    drained: true,
    pulled: true,
    clockSkewMs: null,
  };
  const button = (over: Partial<Parameters<typeof waiting>[0]>) =>
    sheetButton(
      waiting({
        data: snapshot(),
        records: [],
        last,
        skewMs: null,
        syncing: false,
        refused: false,
        asks: true,
        checked: true,
        ...over,
      }),
    );
  const kept = [record(1, "started", T0)];

  it("is Send now with an entry waiting, and Check now with none", () => {
    expect(button({ records: kept })).toBe("send");
    expect(button({})).toBe("check");
    expect(button({ records: [record(1, "started", T0, "rejected")] })).toBe("check");
  });

  // Send now and Check now get the same refusal again: neither is the way on.
  it("is Sign in again while the server refuses the sign-in, with an entry waiting or none", () => {
    expect(button({ refused: true, records: kept })).toBe("sign_in");
    expect(button({ refused: true })).toBe("sign_in");
    expect(button({ refused: true, last: { outcome: "unreachable" } })).toBe("sign_in");
  });

  it("is never Sign in again for no answer or a pause", () => {
    const paused: CycleResult = { outcome: "held", state: "paused" };
    for (const held of [{ outcome: "unreachable" } as CycleResult, paused]) {
      expect(button({ last: held, records: kept })).toBe("send");
    }
  });

  // Nothing here sends until the app is a newer one, and the sheet's words say so.
  it("is no button while only an update of the app helps", () => {
    const update: CycleResult = { outcome: "held", state: "update_required" };
    expect(button({ last: update, records: kept })).toBeNull();
    expect(button({ last: update })).toBeNull();
  });

  // Signed out with no signal there is no way in, and no clock behind the sign-in screen.
  it("greys Sign in again with no connection by the phone's own reading, and only then", () => {
    expect(signInHeld(false)).toBe(true);
    expect(signInHeld(true)).toBe(false);
    expect(signInHeld(null)).toBe(false);
  });
});

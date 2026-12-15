// The clock by notification (src/sync/arrival.ts): the one decision of which jobsites the
// phone watches, which offer it shows or takes away, and what a tap on one records; then the
// tap carried out against the phone's own store, through the same capture() as Today's
// button. One test a row of the failure table, and the rules around them.
import type { PullOutput } from "@trader/api/contract";
import superjson from "superjson";
import { describe, expect, it } from "vitest";

import { createMinter } from "../../src/ids";
import {
  actOnTap,
  allowsGeofence,
  arrivalSwitch,
  atSignOut,
  confirmWith,
  decide,
  decideTap,
  EMPTY_KEPT,
  enabledFrom,
  heldSession,
  keptKey,
  markUsed,
  MAX_REGIONS,
  noteAfter,
  onceEach,
  readKept,
  regionsFor,
  settingsStep,
  signOutWith,
  strongEnough,
  updateKept,
  type ArrivalKept,
  type Enabled,
  type OfferRef,
} from "../../src/sync/arrival";
import { capture } from "../../src/sync/capture";
import { clockState, READING_FRESH_MS, type ClockState } from "../../src/sync/clock";
import { READING_KEY, SNAPSHOT_KEY, SNAPSHOT_SHAPE } from "../../src/sync/engine";
import type { OutboxRecord } from "../../src/sync/types";
import { memoryStore } from "../memory-store";

const NY = "America/New_York";
const ME = "01900000-0000-7000-8000-000000000001";
const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";
const L = "01900000-0000-7000-8000-00000000000c";
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const TODAY = "2026-12-14";
const TOMORROW = "2026-12-15";
// New York's winter is UTC-5.
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`).getTime();

const PLACE = { lat: 40.7, lng: -74.0, radiusM: 250 };
// About 100 m east of PLACE: inside its radius, as a second jobsite can be.
const NEAR = { lat: 40.7, lng: -73.9988, radiusM: 250 };

type Shift = PullOutput["shifts"][number];
const shift = (
  n: number,
  day: string,
  start: string,
  end: string,
  o: { jobId?: string; place?: Shift["job"]["place"]; locked?: boolean } = {},
): Shift => ({
  id: id(n),
  workDate: day,
  start,
  end,
  job: {
    id: o.jobId ?? J,
    name: o.jobId === K ? "Harbor" : o.jobId === L ? "Mill" : "Elm St",
    address: null,
    notes: null,
    place: o.place === undefined ? PLACE : o.place,
  },
  locked: o.locked ?? false,
});

const pull = (shifts: Shift[], o: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: new Date(at(TODAY, "06:00")),
  me: { id: ME, role: "worker", name: "Luis" },
  company: { name: "Co", timezone: NY, phone: null },
  scheduleEnforced: true,
  locationStamps: true,
  shifts,
  jobs: [],
  sessions: [],
  events: [],
  ...o,
});

const ON: Enabled = {
  switchOn: true,
  keyOn: true,
  accepted: true,
  background: true,
  build: true,
};
const off: ClockState = { status: "off" };
const working = (jobId: string): ClockState => ({
  status: "working",
  jobId,
  since: new Date(at(TODAY, "07:00")),
});
const paused = (jobId: string): ClockState => ({
  status: "paused",
  jobId,
  since: new Date(at(TODAY, "07:00")),
});

const S1 = shift(1, TODAY, "07:00", "15:00");
const entered = (s: Shift) => ({ kind: "entered" as const, regionId: s.id });
const left = (s: Shift) => ({ kind: "left" as const, regionId: s.id });
const reconcile = { kind: "reconcile" as const };
const ref = (act: "in" | "out", s: Shift, personId = ME): OfferRef => ({
  act,
  shiftId: s.id,
  jobId: s.job.id,
  personId,
});
// A record of this phone's, as the store holds one.
const record = (type: "started" | "ended", jobId: string, time: number): OutboxRecord =>
  ({
    id: id(500 + (time % 1000)),
    ownerId: ME,
    kind: "labor_event",
    schemaVersion: 1,
    payload: { type, jobId, clientTimestamp: new Date(time) },
    standing: "pending",
    syncingSince: null,
    code: null,
    flags: [],
  }) as unknown as OutboxRecord;
const did = (notices: ReturnType<typeof decide>["notices"]) =>
  notices.map((n) =>
    n.do === "remove" ? `remove ${n.id}` : `${n.do} ${n.offer.id} ${n.offer.at}`,
  );

// One decision after another, each from the kept state the one before left.
function run(
  data: PullOutput,
  steps: {
    event: Parameters<typeof decide>[0]["event"];
    now: number;
    clock?: ClockState;
    records?: OutboxRecord[];
  }[],
  kept: ArrivalKept = EMPTY_KEPT,
  enabled: Enabled = ON,
) {
  const out: string[][] = [];
  for (const s of steps) {
    const d = decide({
      event: s.event,
      data,
      clock: s.clock ?? off,
      records: s.records ?? [],
      kept,
      enabled,
      now: s.now,
    });
    kept = d.kept;
    out.push(did(d.notices));
  }
  return { out, kept };
}

describe("the jobsites the phone watches", () => {
  it("are today's and tomorrow's shifts whose job has a place, nearest in time first, by the shift's id", () => {
    const data = pull([
      shift(3, TOMORROW, "07:00", "15:00", { jobId: K }),
      S1,
      shift(2, TODAY, "16:00", "18:00", { jobId: K }),
      shift(4, "2026-12-16", "07:00", "15:00"),
      shift(5, "2026-12-13", "07:00", "15:00"),
    ]);
    const regions = regionsFor(data, off, at(TODAY, "06:00"));
    expect(regions.map((r) => r.identifier)).toEqual([id(1), id(2), id(3)]);
    expect(regions[0]).toEqual({
      identifier: id(1),
      latitude: PLACE.lat,
      longitude: PLACE.lng,
      radius: PLACE.radiusM,
    });
  });

  it("leave out a shift already over, unless the clock is still on at its job", () => {
    const data = pull([S1, shift(2, TODAY, "16:00", "18:00", { jobId: K })]);
    const now = at(TODAY, "15:30");
    expect(regionsFor(data, off, now).map((r) => r.identifier)).toEqual([id(2)]);
    expect(regionsFor(data, working(J), now).map((r) => r.identifier)).toEqual([
      id(1),
      id(2),
    ]);
  });

  it("are twenty at most, the nearest kept", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      shift(
        i + 1,
        i < 15 ? TODAY : TOMORROW,
        `${String(6 + (i % 15)).padStart(2, "0")}:00`,
        `${String(7 + (i % 15)).padStart(2, "0")}:00`,
      ),
    );
    const regions = regionsFor(pull(many), off, at(TODAY, "05:00"));
    expect(regions).toHaveLength(MAX_REGIONS);
    expect(regions[0]!.identifier).toBe(id(1));
  });

  it("a jobsite with no location: no region and no offer", () => {
    const data = pull([shift(1, TODAY, "07:00", "15:00", { place: null })]);
    const d = decide({
      event: entered(S1),
      data,
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect(d.regions).toEqual([]);
    expect(d.notices).toEqual([]);
  });

  it("a restart: from nothing kept, every region comes back and the phone's own report of being inside brings the offer", () => {
    const data = pull([S1]);
    const first = decide({
      event: reconcile,
      data,
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect(first.regions.map((r) => r.identifier)).toEqual([id(1)]);
    expect(first.notices).toEqual([]);
    const again = decide({
      event: entered(S1),
      data,
      clock: off,
      records: [],
      kept: first.kept,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect(did(again.notices)).toEqual([
      `show arrival-in:${id(1)} ${at(TODAY, "07:05")}`,
    ]);
  });
});

describe("the arrival offer", () => {
  it("is shown on entering in the shift's hours, once", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: reconcile, now: at(TODAY, "07:06") },
      { event: entered(S1), now: at(TODAY, "07:07") },
    ]);
    expect(out).toEqual([[`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`], [], []]);
  });

  it("is set for the window's start when the person arrives early, and taken away on leaving before it", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "06:00") },
      { event: left(S1), now: at(TODAY, "06:20") },
    ]);
    expect(out).toEqual([
      [`schedule arrival-in:${id(1)} ${at(TODAY, "06:45")}`],
      [`remove arrival-in:${id(1)}`],
    ]);
  });

  it("is not made while on the clock", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05"), clock: working(J) },
    ]);
    expect(out).toEqual([[]]);
  });

  it("a position that jumps in and out: leaving takes it away, coming back sets it again, never twice inside ten minutes", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: left(S1), now: at(TODAY, "07:06") },
      { event: entered(S1), now: at(TODAY, "07:07") },
      { event: left(S1), now: at(TODAY, "07:08") },
      { event: entered(S1), now: at(TODAY, "07:20") },
    ]);
    expect(out).toEqual([
      [`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`],
      [`remove arrival-in:${id(1)}`],
      [`schedule arrival-in:${id(1)} ${at(TODAY, "07:15")}`],
      [`remove arrival-in:${id(1)}`],
      [`show arrival-in:${id(1)} ${at(TODAY, "07:20")}`],
    ]);
  });

  it("two jobsites inside one radius: one offer, for the shift the Today button would offer", () => {
    const S2 = shift(2, TODAY, "12:00", "16:00", { jobId: K, place: NEAR });
    const { out } = run(pull([S1, S2]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: entered(S2), now: at(TODAY, "07:05") },
    ]);
    expect(out).toEqual([[`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`], []]);
  });

  it("two jobsites inside one radius, both windows open: one offer, for the shift the Today button would offer", () => {
    const S2 = shift(2, TODAY, "07:00", "15:00", { jobId: K, place: NEAR });
    const { out, kept } = run(pull([S1, S2]), [
      { event: entered(S2), now: at(TODAY, "07:05") },
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: reconcile, now: at(TODAY, "07:06") },
    ]);
    expect(out).toEqual([[], [`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`], []]);
    expect(kept.offers.map((o) => o.id)).toEqual([`arrival-in:${id(1)}`]);
  });

  it("one a shift: after a clock-in on it by the button, clocking out while still inside offers nothing", () => {
    const by = record("started", J, at(TODAY, "07:10"));
    const out13 = record("ended", J, at(TODAY, "13:00"));
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: reconcile, now: at(TODAY, "07:10"), clock: working(J), records: [by] },
      { event: reconcile, now: at(TODAY, "13:00"), records: [by, out13] },
      { event: reconcile, now: at(TODAY, "13:30"), records: [by, out13] },
    ]);
    expect(out).toEqual([
      [`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`],
      [`remove arrival-in:${id(1)}`],
      [],
      [],
    ]);
  });

  it("one a shift: the server's lock says someone clocked in on it, once its records are gone from the phone", () => {
    const { out } = run(pull([shift(1, TODAY, "07:00", "15:00", { locked: true })]), [
      { event: entered(S1), now: at(TODAY, "13:00") },
    ]);
    expect(out).toEqual([[]]);
  });

  it("one a shift: a clock-in on the same job for an earlier shift that day does not count against this one", () => {
    const S2 = shift(2, TODAY, "16:00", "18:00");
    const morning = [
      record("started", J, at(TODAY, "07:10")),
      record("ended", J, at(TODAY, "15:00")),
    ];
    const { out } = run(pull([S1, S2]), [
      { event: entered(S2), now: at(TODAY, "16:05"), records: morning },
    ]);
    expect(out).toEqual([[`show arrival-in:${id(2)} ${at(TODAY, "16:05")}`]]);
  });

  it("one a shift: a clock-in the server refused does not count, and the offer still comes", () => {
    const refused = {
      ...record("started", J, at(TODAY, "07:02")),
      standing: "rejected",
    } as OutboxRecord;
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05"), records: [refused] },
    ]);
    expect(out).toEqual([[`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`]]);
  });

  it("one a shift: once its offer was used, none comes again, even with no record of it on the phone", () => {
    const { out } = run(pull([S1]), [{ event: entered(S1), now: at(TODAY, "07:05") }], {
      ...EMPTY_KEPT,
      used: [`in:${id(1)}`],
    });
    expect(out).toEqual([[]]);
  });

  it("keeps when it showed for no longer than the ten minutes the rule needs, nor past the window's close", () => {
    const { kept } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: left(S1), now: at(TODAY, "07:06") },
    ]);
    expect(kept.shown).toEqual({ [`in:${id(1)}`]: at(TODAY, "07:05") });
    const later = decide({
      event: reconcile,
      data: pull([S1]),
      clock: off,
      records: [],
      kept,
      enabled: ON,
      now: at(TODAY, "07:15"),
    });
    expect(later.kept.shown).toEqual({});
    const closing = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "14:58") },
      { event: reconcile, now: at(TODAY, "15:00") },
    ]);
    expect(closing.kept.shown).toEqual({});
    expect(closing.kept.offers).toEqual([]);
  });

  it("an unanswered offer goes when the shift's window closes", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      { event: reconcile, now: at(TODAY, "15:01") },
    ]);
    expect(out).toEqual([
      [`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`],
      [`remove arrival-in:${id(1)}`],
    ]);
  });

  it("with enforcement off still needs a scheduled shift", () => {
    const data = pull([], {
      scheduleEnforced: false,
      jobs: [
        {
          id: J,
          name: "Elm St",
          address: null,
          notes: null,
          place: PLACE,
          status: "open",
        },
      ],
    });
    const d = decide({
      event: reconcile,
      data,
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect(d.regions).toEqual([]);
    expect(d.notices).toEqual([]);
  });
});

describe("the leaving offer", () => {
  it("is shown on leaving the jobsite while working there, and taken away on coming back in", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: working(J) },
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
      { event: entered(S1), now: at(TODAY, "12:05"), clock: working(J) },
    ]);
    expect(out).toEqual([
      [],
      [`show arrival-out:${id(1)} ${at(TODAY, "12:00")}`],
      [`remove arrival-out:${id(1)}`],
    ]);
  });

  it("is never made on a break, and one standing goes when a break starts", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: paused(J) },
      { event: left(S1), now: at(TODAY, "12:00"), clock: paused(J) },
    ]);
    expect(out).toEqual([[], []]);
    const { out: then } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: working(J) },
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
      { event: reconcile, now: at(TODAY, "12:01"), clock: paused(J) },
    ]);
    expect(then).toEqual([
      [],
      [`show arrival-out:${id(1)} ${at(TODAY, "12:00")}`],
      [`remove arrival-out:${id(1)}`],
    ]);
  });

  it("needs the phone to have been inside: registering a region the phone is outside reports leaving it, and that shows nothing", () => {
    const { out, kept } = run(pull([S1]), [
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(out).toEqual([[]]);
    expect(kept.inside).toEqual([]);
  });

  it("a clock-out by it at lunch does not stop the next one: back in after lunch, leaving again offers it again", () => {
    const first = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: working(J) },
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(first.out[1]).toEqual([`show arrival-out:${id(1)} ${at(TODAY, "12:00")}`]);
    // Clocked out by the offer, then in again by the button after lunch.
    const after = markUsed(first.kept, ref("out", S1));
    const back = { ...working(J), since: new Date(at(TODAY, "12:30")) };
    const { out } = run(
      pull([S1]),
      [
        { event: entered(S1), now: at(TODAY, "12:30"), clock: back },
        { event: left(S1), now: at(TODAY, "14:30"), clock: back },
      ],
      after,
    );
    expect(out).toEqual([[], [`show arrival-out:${id(1)} ${at(TODAY, "14:30")}`]]);
  });

  it("is not made on leaving a jobsite the clock is not on", () => {
    const S2 = shift(2, TODAY, "07:00", "15:00", { jobId: K });
    const { out } = run(pull([S1, S2]), [
      { event: left(S2), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(out).toEqual([[]]);
  });
});

describe("what turns it all off", () => {
  const standing = () =>
    run(pull([S1]), [{ event: entered(S1), now: at(TODAY, "07:05") }]).kept;
  const cases: [string, PullOutput, Enabled][] = [
    ["the switch", pull([S1]), { ...ON, switchOn: false }],
    ["the key", pull([S1]), { ...ON, keyOn: false }],
    ["the session the server refused", pull([S1]), { ...ON, accepted: false }],
    [
      "the permission cut to while-in-use or approximate",
      pull([S1]),
      { ...ON, background: false },
    ],
    ["a build without it", pull([S1]), { ...ON, build: false }],
    ["location switched off by the office", pull([S1], { locationStamps: false }), ON],
    ["the role", pull([S1], { me: { id: ME, role: "admin", name: "Luis" } }), ON],
  ];
  for (const [what, data, enabled] of cases) {
    it(`${what}: no region, every offer taken away`, () => {
      const d = decide({
        event: reconcile,
        data,
        clock: off,
        records: [],
        kept: standing(),
        enabled,
        now: at(TODAY, "07:06"),
      });
      expect(d.regions).toEqual([]);
      expect(did(d.notices)).toEqual([`remove arrival-in:${id(1)}`]);
      expect(d.kept.offers).toEqual([]);
    });
  }
});

describe("a tap on an offer", () => {
  const base = {
    data: pull([S1]),
    clock: off,
    records: [] as OutboxRecord[],
    kept: EMPTY_KEPT,
    enabled: ON,
  };

  it("in the shift's hours clocks in on its job", () => {
    expect(decideTap({ ...base, offer: ref("in", S1), now: at(TODAY, "07:05") })).toEqual(
      {
        do: "start",
        jobId: J,
        shiftId: id(1),
      },
    );
  });

  it("tapped hours late, the window still open: clocks in", () => {
    expect(decideTap({ ...base, offer: ref("in", S1), now: at(TODAY, "13:00") }).do).toBe(
      "start",
    );
  });

  it("tapped hours late, the window closed: nothing, and why", () => {
    expect(decideTap({ ...base, offer: ref("in", S1), now: at(TODAY, "16:00") })).toEqual(
      { do: "nothing", reason: "closed" },
    );
  });

  it("after the shift moved, pulled since: nothing, and why", () => {
    const moved = pull([shift(1, TODAY, "13:00", "17:00")]);
    expect(
      decideTap({ ...base, data: moved, offer: ref("in", S1), now: at(TODAY, "07:05") }),
    ).toEqual({ do: "nothing", reason: "closed" });
  });

  it("after the shift was removed, pulled since: nothing, and why", () => {
    expect(
      decideTap({
        ...base,
        data: pull([]),
        offer: ref("in", S1),
        now: at(TODAY, "07:05"),
      }),
    ).toEqual({ do: "nothing", reason: "gone" });
  });

  it("after the shift moved, not pulled yet: judged on the schedule the phone holds, as the button is, and the server judges the entry", () => {
    // The same tap at 07:05: the phone that has pulled the move records nothing; the one still
    // holding the old schedule records the tap as Today's button would, and the server answers
    // not_scheduled, shown as Not accepted, or flags it unscheduled.
    const moved = pull([shift(1, TODAY, "13:00", "17:00")]);
    const tap = (data: PullOutput) =>
      decideTap({ ...base, data, offer: ref("in", S1), now: at(TODAY, "07:05") });
    expect(tap(moved)).toEqual({ do: "nothing", reason: "closed" });
    expect(tap(pull([S1]))).toEqual({ do: "start", jobId: J, shiftId: id(1) });
  });

  it("after a clock-in on that shift by the button, and a clock-out: nothing, and why", () => {
    expect(
      decideTap({
        ...base,
        records: [
          record("started", J, at(TODAY, "07:10")),
          record("ended", J, at(TODAY, "13:00")),
        ],
        offer: ref("in", S1),
        now: at(TODAY, "13:05"),
      }),
    ).toEqual({ do: "nothing", reason: "started" });
  });

  it("an offer made for another person than the one signed in does nothing, and says nothing", async () => {
    expect(
      decideTap({ ...base, offer: ref("in", S1, id(99)), now: at(TODAY, "07:05") }),
    ).toEqual({ do: "nothing", reason: "other" });
    expect(
      decideTap({
        ...base,
        clock: working(J),
        offer: ref("out", S1, id(99)),
        now: at(TODAY, "12:00"),
      }),
    ).toEqual({ do: "nothing", reason: "other" });
    expect(await noteAfter(Promise.resolve({ done: "nothing", reason: "other" }))).toBe(
      null,
    );
  });

  it("while on the clock: nothing, and why", () => {
    expect(
      decideTap({
        ...base,
        clock: working(J),
        offer: ref("in", S1),
        now: at(TODAY, "07:05"),
      }),
    ).toEqual({ do: "nothing", reason: "onClock" });
  });

  it("a wrong clock on the phone: the window is judged on the phone's clock, as the button's is, never the server's time the pull carried", () => {
    // The last pull said the server's time was 16:30; the phone reads 07:05. The button would
    // offer the shift, and so does a tap; the server flags the time or refuses the entry, as
    // it does for the button.
    const pulledLate = pull([S1], { serverNow: new Date(at(TODAY, "16:30")) });
    expect(
      decideTap({
        ...base,
        data: pulledLate,
        offer: ref("in", S1),
        now: at(TODAY, "07:05"),
      }).do,
    ).toBe("start");
    // The other way round: the server said 07:05, the phone reads 16:30, and nothing is open.
    const pulledEarly = pull([S1], { serverNow: new Date(at(TODAY, "07:05")) });
    expect(
      decideTap({
        ...base,
        data: pulledEarly,
        offer: ref("in", S1),
        now: at(TODAY, "16:30"),
      }),
    ).toEqual({ do: "nothing", reason: "closed" });
  });

  it("two jobsites inside one radius: a tap on the other shift's offer records nothing", () => {
    const S2 = shift(2, TODAY, "12:00", "16:00", { jobId: K, place: NEAR });
    expect(
      decideTap({
        ...base,
        data: pull([S1, S2]),
        offer: ref("in", S2),
        now: at(TODAY, "07:05"),
      }),
    ).toEqual({ do: "nothing", reason: "closed" });
  });

  it("on a leaving or end offer clocks out while working at its job; on a break it records nothing and opens Today as a reminder does", async () => {
    expect(
      decideTap({
        ...base,
        clock: working(J),
        offer: ref("out", S1),
        now: at(TODAY, "12:00"),
      }),
    ).toEqual({ do: "end" });
    expect(
      decideTap({
        ...base,
        clock: paused(J),
        offer: ref("out", S1),
        now: at(TODAY, "15:00"),
      }),
    ).toEqual({ do: "nothing", reason: "paused" });
    expect(await noteAfter(Promise.resolve({ done: "nothing", reason: "paused" }))).toBe(
      null,
    );
    expect(
      decideTap({ ...base, offer: ref("out", S1), now: at(TODAY, "12:00") }),
    ).toEqual({ do: "nothing", reason: "offClock" });
    expect(
      decideTap({
        ...base,
        clock: working(K),
        offer: ref("out", S1),
        now: at(TODAY, "12:00"),
      }),
    ).toEqual({ do: "nothing", reason: "offClock" });
  });

  it("with it turned off records nothing", () => {
    expect(
      decideTap({
        ...base,
        enabled: { ...ON, keyOn: false },
        offer: ref("in", S1),
        now: at(TODAY, "07:05"),
      }),
    ).toEqual({ do: "nothing", reason: "off" });
  });
});

describe("a tap carried out on the phone", () => {
  const T = at(TODAY, "07:05");
  async function setUp(data: PullOutput = pull([S1])) {
    const store = memoryStore();
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({ shape: SNAPSHOT_SHAPE, pulledAt: T, data }),
    );
    const mint = createMinter((n) => new Uint8Array(n).fill(7));
    const asked: string[] = [];
    let answer: { success: true } | { success: false; error: string } = {
      success: true,
    };
    let now = T;
    const deps = {
      now: () => now,
      enabled: ON,
      confirm: (act: "in" | "out", job: string) => {
        asked.push(`${act} ${job}`);
        return Promise.resolve(answer);
      },
      capture: (tap: Parameters<typeof capture>[1]) =>
        capture(store, tap, {
          now: () => now,
          mint,
          location: () => null,
          report: () => undefined,
        }),
    };
    return {
      store,
      deps,
      asked,
      answer: (a: typeof answer) => (answer = a),
      at: (t: number) => (now = t),
    };
  }

  it("asks for Face ID or fingerprint naming the act and the job, then records one entry at the moment it is confirmed", async () => {
    const s = await setUp();
    const done = await actOnTap(s.store, ref("in", S1), s.deps);
    expect(done).toEqual({ done: "saved", act: "start" });
    expect(s.asked).toEqual(["in Elm St"]);
    expect(s.store.rows).toHaveLength(1);
    const p = s.store.rows[0]!.payload;
    expect([p.type, p.jobId, p.clientTimestamp.getTime(), p.timeSetByUser]).toEqual([
      "started",
      J,
      T,
      false,
    ]);
  });

  it("tapped twice: one entry; the second finds the offer used", async () => {
    const s = await setUp();
    await actOnTap(s.store, ref("in", S1), s.deps);
    const again = await actOnTap(s.store, ref("in", S1), s.deps);
    expect(again).toEqual({ done: "nothing", reason: "used" });
    expect(s.store.rows).toHaveLength(1);
    expect((await readKept(s.store, ME)).used).toEqual([`in:${id(1)}`]);
  });

  it("tapped offline: saved on the phone and marked offline, as the button's tap is; with the API reached a moment ago, not", async () => {
    // No reading of the API kept: the phone has not reached it.
    const away = await setUp();
    await actOnTap(away.store, ref("in", S1), away.deps);
    expect(away.store.rows[0]!.payload.capturedOffline).toBe(true);
    expect(away.store.rows[0]!.standing).toBe("pending");
    // The API answered a minute ago: the same tap is an online one.
    const near = await setUp();
    await near.store.write(
      READING_KEY,
      String(T - Math.min(60_000, READING_FRESH_MS / 2)),
    );
    await actOnTap(near.store, ref("in", S1), near.deps);
    expect(near.store.rows[0]!.payload.capturedOffline).toBe(false);
  });

  for (const error of ["user_cancel", "authentication_failed", "lockout"]) {
    it(`confirmation ${error}: no entry, the offer not used, and Today's one line unless it was cancelled`, async () => {
      const s = await setUp();
      const options: unknown[] = [];
      const confirm = confirmWith(
        (o) => {
          options.push(o);
          return Promise.resolve({ success: false, error });
        },
        (act, job) => `${act} ${job}`,
        "Cancelar",
      );
      const note = await noteAfter(
        actOnTap(s.store, ref("in", S1), { ...s.deps, confirm }),
      );
      expect(note).toEqual(
        error === "user_cancel" ? null : { kind: "nothing", reason: "unconfirmed" },
      );
      expect(s.store.rows).toEqual([]);
      expect((await readKept(s.store, ME)).used).toEqual([]);
      // Face ID or fingerprint alone: never the phone's passcode, and on Android a strong
      // biometric only. Its Cancel is in the app's language.
      expect(options).toEqual([
        {
          promptMessage: "in Elm St",
          cancelLabel: "Cancelar",
          disableDeviceFallback: true,
          fallbackLabel: "",
          biometricsSecurityLevel: "strong",
        },
      ]);
    });
  }

  it("a failure of the phone's own during a tap: nothing written, and Today says nothing was recorded", async () => {
    const s = await setUp();
    const broken = { ...s.store, records: () => Promise.reject(new Error("disk")) };
    expect(await noteAfter(actOnTap(broken, ref("in", S1), s.deps))).toEqual({
      kind: "nothing",
      reason: "error",
    });
    expect(s.store.rows).toEqual([]);
  });

  it("the kept state is changed one change at a time: a decision and a tap's mark never overwrite each other", async () => {
    const s = await setUp();
    // A store that reads at once and answers late, so two changes started together would both
    // read the state as it was before either wrote.
    const slow = {
      ...s.store,
      read: async (key: string) => {
        const value = await s.store.read(key);
        await new Promise((r) => setTimeout(r, 5));
        return value;
      },
    };
    await Promise.all([
      updateKept(slow, ME, (k) => ({ ...k, inside: [id(1)] })),
      updateKept(slow, ME, (k) => ({ ...k, used: [`in:${id(1)}`] })),
    ]);
    const kept = await readKept(s.store, ME);
    expect([kept.inside, kept.used]).toEqual([[id(1)], [`in:${id(1)}`]]);
  });

  it("tapped after the window closed: nothing is asked and nothing recorded", async () => {
    const s = await setUp();
    s.at(at(TODAY, "16:00"));
    expect(await actOnTap(s.store, ref("in", S1), s.deps)).toEqual({
      done: "nothing",
      reason: "closed",
    });
    expect(s.asked).toEqual([]);
    expect(s.store.rows).toEqual([]);
  });

  it("confirmed after the window closed: decided again at that moment, nothing recorded", async () => {
    const s = await setUp();
    const confirm = () => {
      s.at(at(TODAY, "16:00"));
      return Promise.resolve({ success: true as const });
    };
    expect(await actOnTap(s.store, ref("in", S1), { ...s.deps, confirm })).toEqual({
      done: "nothing",
      reason: "closed",
    });
    expect(s.store.rows).toEqual([]);
  });

  it("confirmed after Today's button clocked in on the shift meanwhile: decided again at that moment, nothing more recorded", async () => {
    const s = await setUp();
    const confirm = async () => {
      // The button, while the prompt was up: in on the shift, and out again.
      await s.deps.capture({ action: "start", jobId: J });
      await s.deps.capture({ action: "end" });
      return { success: true as const };
    };
    expect(await actOnTap(s.store, ref("in", S1), { ...s.deps, confirm })).toEqual({
      done: "nothing",
      reason: "started",
    });
    expect(s.store.rows.map((r) => r.payload.type)).toEqual(["started", "ended"]);
  });

  it("the shift's end after a clock-out by an offer at lunch and a clock-in after it: clocks out", async () => {
    const s = await setUp();
    await actOnTap(s.store, ref("in", S1), s.deps);
    s.at(at(TODAY, "12:00"));
    expect(await actOnTap(s.store, ref("out", S1), s.deps)).toEqual({
      done: "saved",
      act: "end",
    });
    s.at(at(TODAY, "12:30"));
    expect(await s.deps.capture({ action: "start", jobId: J })).toBe("saved");
    s.at(at(TODAY, "15:00"));
    expect(await actOnTap(s.store, ref("out", S1), s.deps)).toEqual({
      done: "saved",
      act: "end",
    });
    // Tapped again: the clock is already off.
    expect(await actOnTap(s.store, ref("out", S1), s.deps)).toEqual({
      done: "nothing",
      reason: "offClock",
    });
    expect(s.store.rows.map((r) => r.payload.type)).toEqual([
      "started",
      "ended",
      "started",
      "ended",
    ]);
  });

  it("clock out by an offer asks no second question", async () => {
    const s = await setUp();
    await actOnTap(s.store, ref("in", S1), s.deps);
    s.at(at(TODAY, "12:00"));
    const records = await s.store.records(ME);
    expect(clockState(pull([S1]), records).status).toBe("working");
    expect(await actOnTap(s.store, ref("out", S1), s.deps)).toEqual({
      done: "saved",
      act: "end",
    });
    expect(s.store.rows.map((r) => r.payload.type)).toEqual(["started", "ended"]);
    expect(s.asked).toEqual(["in Elm St", "out Elm St"]);
  });

  it("keeps its state under the signed-in person: another person on the phone starts with nothing", async () => {
    const s = await setUp();
    await actOnTap(s.store, ref("in", S1), s.deps);
    expect(keptKey(ME)).not.toBe(keptKey(id(99)));
    expect(await readKept(s.store, id(99))).toEqual(EMPTY_KEPT);
  });
});

describe("Me's switch", () => {
  const input = {
    role: "worker" as const,
    locationStamps: true,
    keyOn: true,
    build: true,
    strong: true,
    switchOn: false,
    background: true,
    notifications: true,
  };
  it("is shown to a worker only", () => {
    expect(arrivalSwitch({ ...input, role: "admin" }).shown).toBe(false);
    expect(arrivalSwitch(input)).toEqual({
      shown: true,
      disabled: null,
      state: "off",
      warning: null,
    });
  });

  it("is greyed with its reason: the key, then the office's location, then the build", () => {
    expect(
      arrivalSwitch({ ...input, keyOn: false, locationStamps: false }).disabled,
    ).toBe("key");
    expect(arrivalSwitch({ ...input, locationStamps: false }).disabled).toBe("location");
    expect(arrivalSwitch({ ...input, build: false }).disabled).toBe("build");
    // Greyed reads off whatever was kept.
    expect(arrivalSwitch({ ...input, keyOn: false, switchOn: true }).state).toBe("off");
  });

  it("is greyed on an Android phone whose only face or finger is too weak to confirm", () => {
    expect(arrivalSwitch({ ...input, strong: false })).toEqual({
      shown: true,
      disabled: "weak",
      state: "off",
      warning: null,
    });
    expect(arrivalSwitch({ ...input, strong: false, switchOn: true }).state).toBe("off");
    // expo-local-authentication's SecurityLevel: 2 a weak biometric at best, 3 a strong one;
    // an iPhone has no weak one.
    expect(strongEnough("android", 2)).toBe(false);
    expect(strongEnough("android", 3)).toBe(true);
    expect(strongEnough("ios", 2)).toBe(true);
  });

  it("on, says why nothing comes when the permission was cut back or notifications are off", () => {
    expect(arrivalSwitch({ ...input, switchOn: true, background: false }).warning).toBe(
      "permission",
    );
    expect(
      arrivalSwitch({ ...input, switchOn: true, notifications: false }).warning,
    ).toBe("notifications");
    expect(arrivalSwitch({ ...input, switchOn: true }).warning).toBe(null);
  });
});

describe("what is on, read where no screen is", () => {
  const reads = {
    me: ME,
    switchValue: "on",
    keyFor: ME,
    held: null,
    background: true,
    build: true,
  };
  it("is on with the switch, this person's key, and nothing the app last heard against it", () => {
    expect(enabledFrom(reads)).toEqual(ON);
    expect(enabledFrom({ ...reads, switchValue: null }).switchOn).toBe(false);
    expect(enabledFrom({ ...reads, keyFor: id(99) }).keyOn).toBe(false);
  });

  it("a key the provider says was revoked, or a session the server refused, turns it off before the app comes forward", () => {
    expect(enabledFrom({ ...reads, held: "key" }).keyOn).toBe(false);
    expect(enabledFrom({ ...reads, held: "session" }).accepted).toBe(false);
  });

  it("needs location all the time and precise: approximate on either phone turns it off", () => {
    const always = { granted: true };
    expect(allowsGeofence(always, {})).toBe(true);
    expect(allowsGeofence({ granted: false }, {})).toBe(false);
    expect(allowsGeofence(always, { ios: { accuracy: "reduced" } })).toBe(false);
    expect(allowsGeofence(always, { android: { accuracy: "coarse" } })).toBe(false);
    expect(allowsGeofence(always, { ios: { accuracy: "full" } })).toBe(true);
    expect(allowsGeofence(always, { android: { accuracy: "fine" } })).toBe(true);
  });
});

describe("the session held refused from the last start", () => {
  it("stays held until a call is taken: a cycle that never reached the server does not let it go", () => {
    expect(heldSession({ refused: false, taken: false, kept: "session" })).toBe(true);
    expect(heldSession({ refused: false, taken: true, kept: "session" })).toBe(false);
    expect(heldSession({ refused: true, taken: true, kept: null })).toBe(true);
    expect(heldSession({ refused: false, taken: false, kept: null })).toBe(false);
    expect(heldSession({ refused: false, taken: false, kept: "key" })).toBe(false);
  });
});

describe("a tap delivered twice", () => {
  it("by the listener and by the last response at a cold start: handled once", () => {
    const first = onceEach();
    expect(first("arrival-in:a@1")).toBe(true);
    expect(first("arrival-in:a@1")).toBe(false);
    expect(first("arrival-in:a@2")).toBe(true);
  });
});

describe("signing out", () => {
  it("finishes even when taking the clock by notification off the phone fails, and reports it", async () => {
    const done: string[] = [];
    const reported: unknown[] = [];
    await signOutWith({
      stop: () => Promise.reject(new Error("geofence")),
      clear: () => {
        done.push("cleared");
        return Promise.resolve();
      },
      report: (e) => reported.push(e),
    });
    expect(done).toEqual(["cleared"]);
    expect(reported).toHaveLength(1);
  });

  it("takes every arrival offer and every shift reminder off the phone, and nothing else", () => {
    expect(
      atSignOut([
        `arrival-in:${id(1)}`,
        `shift-end:${id(1)}:1765000000000:offer`,
        `shift-start:${id(2)}:1765000000000`,
        "something-else",
      ]),
    ).toEqual([
      `arrival-in:${id(1)}`,
      `shift-end:${id(1)}:1765000000000:offer`,
      `shift-start:${id(2)}:1765000000000`,
    ]);
  });
});

describe("Android's settings page for all the time", () => {
  it("is read again when the app comes back from it, never taken from the answer that came before", () => {
    const step = (allowed: boolean, opensSettings: boolean, back: boolean) =>
      settingsStep({ allowed, opensSettings, left: true, back });
    expect(step(true, true, false)).toBe("on");
    expect(step(false, true, false)).toBe("wait");
    expect(step(false, true, true)).toBe("off");
    expect(step(false, false, false)).toBe("off");
  });

  it("answered without the app ever leaving (the phone ignored a repeated request): settled at once", () => {
    expect(
      settingsStep({ allowed: false, opensSettings: true, left: false, back: false }),
    ).toBe("off");
    expect(
      settingsStep({ allowed: false, opensSettings: true, left: true, back: false }),
    ).toBe("wait");
  });
});

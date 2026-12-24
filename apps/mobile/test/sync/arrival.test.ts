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
  arrivalStatus,
  atSignOut,
  carryOut,
  confirmWith,
  decide,
  decideTap,
  EMPTY_KEPT,
  enabledFrom,
  heldSession,
  inTurn,
  keptKey,
  keyRead,
  markUsed,
  MAX_REGIONS,
  noteAfter,
  onceEach,
  opensPage,
  pageAsks,
  readKept,
  regionEvent,
  regionsFor,
  settingsStep,
  OWED_KEY,
  signOutWith,
  strongEnough,
  sweepAtSignOut,
  sweepOwed,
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
  arrivalOffer: true,
  shifts,
  jobs: [],
  sessions: [],
  events: [],
  ...o,
});

const ON: Enabled = {
  keyOn: true,
  accepted: true,
  background: true,
  build: true,
  strong: true,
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
// S1's end while the clock runs on its job: set for later as the offer to clock out, or as
// a plain reminder while another offer to clock out stands; and its removal.
const END = `schedule arrival-end:${id(1)} ${at(TODAY, "15:00")}`;
const END_PLAIN = `${END} plain`;
const RM_END = `remove arrival-end:${id(1)}`;
const LEFT = (time: string) => `show arrival-out:${J} ${at(TODAY, time)}`;
const RM_LEFT = `remove arrival-out:${J}`;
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
    refusedAt: null,
    flags: [],
  }) as unknown as OutboxRecord;
const did = (notices: ReturnType<typeof decide>["notices"]) =>
  notices.map((n) =>
    n.do === "remove"
      ? `remove ${n.id}`
      : `${n.do} ${n.offer.id} ${n.offer.at}${n.offer.plain ? " plain" : ""}`,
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

  it("an archived job the pull names for the person's own hours: no region and no offer, standing in it or leaving it", () => {
    const archived = {
      id: K,
      name: "Harbor",
      address: null,
      notes: null,
      place: PLACE,
      status: "archived" as const,
    };
    for (const scheduleEnforced of [true, false]) {
      const data = pull([], { jobs: [archived], scheduleEnforced });
      expect(regionsFor(data, off, at(TODAY, "07:00"))).toEqual([]);
      for (const clock of [off, working(K)]) {
        const said = run(data, [
          { event: { kind: "entered", regionId: K }, now: at(TODAY, "07:05"), clock },
          { event: { kind: "left", regionId: K }, now: at(TODAY, "07:30"), clock },
          { event: reconcile, now: at(TODAY, "08:00"), clock },
        ]);
        expect(said.out).toEqual([[], [], []]);
      }
    }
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

  it("is not made while on the clock: only the shift's end is set, to offer clock out", () => {
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05"), clock: working(J) },
    ]);
    expect(out).toEqual([[END]]);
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
      [`remove arrival-in:${id(1)}`, END],
      [RM_END],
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
    // The shift's end is set as the offer from the clock-in. Leaving is then the offer, and
    // the end stays as a plain reminder; coming back makes the end the offer again.
    expect(out).toEqual([
      [END],
      [RM_END, LEFT("12:00"), END_PLAIN],
      [RM_LEFT, RM_END, END],
    ]);
  });

  it("is never made on a break, and everything standing goes when a break starts", () => {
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
    // On a break the shift's end is the plain reminder's (reminders.ts).
    expect(then).toEqual([[END], [RM_END, LEFT("12:00"), END_PLAIN], [RM_LEFT, RM_END]]);
  });

  it("needs the phone to have been inside: registering a region the phone is outside reports leaving it, and that shows nothing", () => {
    const { out, kept } = run(pull([S1]), [
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(out).toEqual([[END]]);
    expect(kept.inside).toEqual([]);
  });

  it("is not made by an iPhone that cannot tell: the regions handed over again report inside, then unknown", () => {
    const said = (entered: boolean, known: boolean) =>
      regionEvent({ regionId: S1.id, entered, known });
    expect(said(true, true)).toEqual(entered(S1));
    expect(said(false, true)).toEqual(left(S1));
    expect(said(false, false)).toBeNull();
  });

  it("a clock-out by it at lunch does not stop the next one: back in after lunch, leaving again offers it again", () => {
    const first = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: working(J) },
      { event: left(S1), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(first.out[1]).toEqual([RM_END, LEFT("12:00"), END_PLAIN]);
    // Clocked out by the offer: the next decision, off the clock, takes all of it off the
    // phone, the reminder of the end with it.
    const records = [
      record("started", J, at(TODAY, "08:00")),
      record("ended", J, at(TODAY, "12:00")),
    ];
    const lunch = run(
      pull([S1]),
      [{ event: reconcile, now: at(TODAY, "12:01"), records }],
      markUsed(first.kept, ref("out", S1)),
    );
    expect(lunch.out).toEqual([[RM_LEFT, RM_END]]);
    // Then in again by the button after lunch.
    const back = { ...working(J), since: new Date(at(TODAY, "12:30")) };
    const { out } = run(
      pull([S1]),
      [
        { event: entered(S1), now: at(TODAY, "12:30"), clock: back },
        { event: left(S1), now: at(TODAY, "14:30"), clock: back },
      ],
      lunch.kept,
    );
    expect(out).toEqual([[END], [RM_END, LEFT("14:30"), END_PLAIN]]);
  });

  it("is not made on leaving a jobsite the clock is not on", () => {
    const S2 = shift(2, TODAY, "07:00", "15:00", { jobId: K });
    const { out } = run(pull([S1, S2]), [
      { event: left(S2), now: at(TODAY, "12:00"), clock: working(J) },
    ]);
    expect(out).toEqual([[END]]);
  });
});

describe("what turns it all off", () => {
  const standing = () =>
    run(pull([S1]), [{ event: entered(S1), now: at(TODAY, "07:05") }]).kept;
  const cases: [string, PullOutput, Enabled][] = [
    ["the office, by the next pull", pull([S1], { arrivalOffer: false }), ON],
    ["a phone that cannot confirm", pull([S1]), { ...ON, strong: false }],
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

// The office turns it on and off, a worker at a time, and the phone learns of it by a pull.
describe("turned on and off by the office", () => {
  const OFF = pull([S1], { arrivalOffer: false });

  it("off until an admin turns it on: nothing watched and nothing offered, whatever the phone allows", () => {
    const d = decide({
      event: entered(S1),
      data: OFF,
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect([d.regions, d.notices]).toEqual([[], []]);
  });

  it("turned off while a notification shows: the tap records nothing, and says it is off", async () => {
    // The offer was made while it was on; the pull since says off.
    expect(
      decideTap({
        offer: ref("in", S1),
        data: OFF,
        clock: off,
        records: [],
        kept: EMPTY_KEPT,
        enabled: ON,
        now: at(TODAY, "07:06"),
      }),
    ).toEqual({ do: "nothing", reason: "off" });
    const store = memoryStore();
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({ shape: SNAPSHOT_SHAPE, pulledAt: 0, data: OFF }),
    );
    const asked: string[] = [];
    const done = await actOnTap(store, ref("in", S1), {
      now: () => at(TODAY, "07:06"),
      enabled: ON,
      confirm: (act) => {
        asked.push(act);
        return Promise.resolve({ success: true });
      },
      capture: () => Promise.reject(new Error("nothing is written")),
    });
    expect(done).toEqual({ done: "nothing", reason: "off" });
    // Face ID is not even asked for.
    expect(asked).toEqual([]);
    expect(await store.records(ME)).toEqual([]);
  });

  it("turned off with no signal: the phone keeps offering on the setting it last heard, and the regions and offers go at the next pull", () => {
    const before = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "07:05") },
      // No pull since: decided again from the same snapshot, nothing changes.
      { event: reconcile, now: at(TODAY, "07:06") },
    ]);
    expect(before.out).toEqual([[`show arrival-in:${id(1)} ${at(TODAY, "07:05")}`], []]);
    expect(regionsFor(pull([S1]), off, at(TODAY, "07:06"))).toHaveLength(1);
    // The pull lands and says off.
    const d = decide({
      event: reconcile,
      data: OFF,
      clock: off,
      records: [],
      kept: before.kept,
      enabled: ON,
      now: at(TODAY, "07:07"),
    });
    expect(d.regions).toEqual([]);
    expect(did(d.notices)).toEqual([`remove arrival-in:${id(1)}`]);
    expect(d.kept.offers).toEqual([]);
  });

  it("on for a person whose stamps are off stays off, should a pull ever say both", () => {
    const d = decide({
      event: entered(S1),
      data: pull([S1], { locationStamps: false }),
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect([d.regions, d.notices]).toEqual([[], []]);
  });

  it("a restart with it off: nothing comes back", () => {
    const d = decide({
      event: reconcile,
      data: OFF,
      clock: off,
      records: [],
      kept: EMPTY_KEPT,
      enabled: ON,
      now: at(TODAY, "07:05"),
    });
    expect([d.regions, d.notices, d.kept]).toEqual([[], [], EMPTY_KEPT]);
  });

  it("turned on again: the regions come back with that pull, and an offer used before stays used", () => {
    const used = markUsed(EMPTY_KEPT, ref("in", S1));
    const gone = decide({
      event: reconcile,
      data: OFF,
      clock: off,
      records: [],
      kept: used,
      enabled: ON,
      now: at(TODAY, "07:10"),
    });
    const { out } = run(
      pull([S1]),
      [{ event: entered(S1), now: at(TODAY, "07:20") }],
      gone.kept,
    );
    expect(out).toEqual([[]]);
    expect(regionsFor(pull([S1]), off, at(TODAY, "07:20"))).toHaveLength(1);
  });
});

// Leaving the jobsite and the shift's end both offer clock out. Every shift's end has its
// notification, as the reminder of it always did; one notification at most is an offer.
describe("one offer to clock out at a time", () => {
  const on = working(J);
  const offers = (kept: ArrivalKept) =>
    kept.offers.map((o) => [o.id, o.at, o.plain ? "plain" : "offer"]);
  const END_ID = `arrival-end:${id(1)}`;
  const OUT_ID = `arrival-out:${J}`;

  it("an unanswered leaving offer stays the one offer, and the shift's end still comes, as a plain reminder", () => {
    const { out, kept } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
      { event: left(S1), now: at(TODAY, "09:00"), clock: on },
      { event: reconcile, now: at(TODAY, "12:00"), clock: on },
      { event: reconcile, now: at(TODAY, "15:01"), clock: on },
    ]);
    expect(out).toEqual([[END], [RM_END, LEFT("09:00"), END_PLAIN], [], []]);
    expect(offers(kept)).toEqual([
      [OUT_ID, at(TODAY, "09:00"), "offer"],
      [END_ID, at(TODAY, "15:00"), "plain"],
    ]);
  });

  it("two shifts on one job, the clock running across the first end: each end has its notification, the first as the offer", () => {
    const S2 = shift(2, TODAY, "15:00", "18:00");
    const LATER = `schedule arrival-end:${id(2)} ${at(TODAY, "18:00")} plain`;
    const { out, kept } = run(pull([S1, S2]), [
      { event: reconcile, now: at(TODAY, "08:00"), clock: on },
      { event: reconcile, now: at(TODAY, "15:01"), clock: on },
      { event: reconcile, now: at(TODAY, "18:01"), clock: on },
    ]);
    expect(out).toEqual([[END, LATER], [], []]);
    expect(offers(kept)).toEqual([
      [END_ID, at(TODAY, "15:00"), "offer"],
      [`arrival-end:${id(2)}`, at(TODAY, "18:00"), "plain"],
    ]);
  });

  it("the second clock-out offer replaces the first: leaving after the shift's end takes the end's offer away and shows its own", () => {
    const { out, kept } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
      { event: reconcile, now: at(TODAY, "15:05"), clock: on },
      { event: left(S1), now: at(TODAY, "15:20"), clock: on },
    ]);
    expect(out).toEqual([[END], [], [RM_END, LEFT("15:20")]]);
    expect(offers(kept)).toEqual([[OUT_ID, at(TODAY, "15:20"), "offer"]]);
  });

  it("never twice inside ten minutes, a job: leaving right after the end's offer showed changes nothing", () => {
    const { out, kept } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
      { event: reconcile, now: at(TODAY, "15:01"), clock: on },
      { event: left(S1), now: at(TODAY, "15:02"), clock: on },
    ]);
    expect(out).toEqual([[END], [], []]);
    expect(offers(kept)).toEqual([[END_ID, at(TODAY, "15:00"), "offer"]]);
  });

  it("never twice inside ten minutes, a job: two shifts on one job, left one after the other: the second leaving offer is held back ten minutes", () => {
    const morning = shift(1, TODAY, "07:00", "11:00");
    const afternoon = shift(2, TODAY, "12:00", "16:00", { place: NEAR });
    const end1 = `schedule arrival-end:${id(1)} ${at(TODAY, "11:00")}`;
    const end2 = `schedule arrival-end:${id(2)} ${at(TODAY, "16:00")} plain`;
    const { out } = run(pull([morning, afternoon]), [
      { event: entered(morning), now: at(TODAY, "08:00"), clock: on },
      { event: entered(afternoon), now: at(TODAY, "08:00"), clock: on },
      { event: left(afternoon), now: at(TODAY, "09:00"), clock: on },
      { event: left(morning), now: at(TODAY, "09:00"), clock: on },
      { event: entered(morning), now: at(TODAY, "09:02"), clock: on },
      { event: left(morning), now: at(TODAY, "09:04"), clock: on },
    ]);
    expect(out).toEqual([
      [end1, end2],
      [],
      // Still inside the other's radius, at the same job: nothing yet.
      [],
      [RM_END, LEFT("09:00"), `${end1} plain`],
      [RM_LEFT, RM_END, end1],
      // Four minutes after the last one showed, for the same job: set for ten after it.
      [RM_END, `schedule arrival-out:${J} ${at(TODAY, "09:10")}`, `${end1} plain`],
    ]);
  });

  it("a shift's end the office moved later: the offer set for it moves", () => {
    const first = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
    ]);
    const { out } = run(
      pull([shift(1, TODAY, "07:00", "16:00")]),
      [{ event: reconcile, now: at(TODAY, "12:01"), clock: on }],
      first.kept,
    );
    expect(out).toEqual([[RM_END, `schedule ${END_ID} ${at(TODAY, "16:00")}`]]);
  });

  it("a shift the office ended early: the offer set for the old end goes, and the new end is offered now", () => {
    const first = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
    ]);
    const { out, kept } = run(
      pull([shift(1, TODAY, "07:00", "12:00")]),
      [{ event: reconcile, now: at(TODAY, "12:01"), clock: on }],
      first.kept,
    );
    expect(out).toEqual([[RM_END, `show ${END_ID} ${at(TODAY, "12:00")}`]]);
    expect(kept.offers.map((o) => o.wall)).toEqual(["12:00"]);
  });

  it("a restart while on the clock: the end's offer is set again from nothing kept, once", () => {
    const { out } = run(pull([S1]), [
      { event: reconcile, now: at(TODAY, "09:00"), clock: on },
      { event: reconcile, now: at(TODAY, "09:01"), clock: on },
    ]);
    expect(out).toEqual([[END], []]);
  });

  it("a wrong clock on the phone: an end already past by the phone's clock is not offered late, and leaving still is", () => {
    // The phone's clock runs fast: by it the shift ended at 15:00, before the clock-in.
    const { out } = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "15:30"), clock: on },
      { event: left(S1), now: at(TODAY, "15:40"), clock: on },
    ]);
    expect(out).toEqual([[], [LEFT("15:40")]]);
  });

  it("tapped: the clock-out leaves what is kept for the next decision, which takes every notification of it off the phone", () => {
    const first = run(pull([S1]), [
      { event: entered(S1), now: at(TODAY, "08:00"), clock: on },
      { event: left(S1), now: at(TODAY, "12:00"), clock: on },
    ]);
    const records = [
      record("started", J, at(TODAY, "08:00")),
      record("ended", J, at(TODAY, "12:00")),
    ];
    // Clocked out at 12:00 by the leaving offer: the reminder set for 15:00 goes too.
    const tapped = markUsed(first.kept, ref("out", S1));
    expect(tapped).toEqual(first.kept);
    const { out, kept: after } = run(
      pull([S1]),
      [
        { event: reconcile, now: at(TODAY, "12:01"), records },
        { event: reconcile, now: at(TODAY, "15:01"), records },
      ],
      tapped,
    );
    expect(out).toEqual([[RM_LEFT, RM_END], []]);
    expect(after.offers).toEqual([]);
  });

  it("tapped twice: the second finds the clock off", () => {
    expect(
      decideTap({
        offer: ref("out", S1),
        data: pull([S1]),
        clock: off,
        records: [],
        kept: EMPTY_KEPT,
        enabled: ON,
        now: at(TODAY, "14:51"),
      }),
    ).toEqual({ do: "nothing", reason: "offClock" });
  });
});

// The failure: a pull sets the snapshot and then the records, so the app decides twice in a
// row; and the background task decides beside it. A decision is kept only once the phone
// has been handed it, and the next is not made until then.
describe("a decision carried out", () => {
  const stored = async () => {
    const store = memoryStore();
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({ shape: SNAPSHOT_SHAPE, pulledAt: 0, data: pull([S1]) }),
    );
    return store;
  };
  const deps = { now: at(TODAY, "07:05"), enabled: ON };
  const SHOWN = `show arrival-in:${id(1)} ${at(TODAY, "07:05")}`;

  it("reaches the phone whole and in turn: the second is not decided until the first has been handed over", async () => {
    const store = await stored();
    const log: string[] = [];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const phone = (name: string, wait: Promise<void>) => ({
      notices: async (notices: Parameters<typeof did>[0]) => {
        log.push(`${name} notices ${did(notices).join(", ")}`);
        await wait;
      },
      regions: (regions: unknown[]) => {
        log.push(`${name} regions ${String(regions.length)}`);
        return Promise.resolve();
      },
    });
    const first = carryOut(store, entered(S1), deps, phone("first", held));
    const second = carryOut(store, entered(S1), deps, phone("second", Promise.resolve()));
    // The first is held at the phone: the second has decided nothing yet.
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(log).toEqual([`first notices ${SHOWN}`]);
    release();
    await Promise.all([first, second]);
    // The second finds what the first kept, and has nothing to change.
    expect(log).toEqual([
      `first notices ${SHOWN}`,
      "first regions 1",
      "second notices ",
      "second regions 1",
    ]);
  });

  it("a phone that would not take it: nothing is kept of the decision, and the next makes it again", async () => {
    const store = await stored();
    const told: string[][] = [];
    await expect(
      carryOut(store, entered(S1), deps, {
        notices: () => Promise.reject(new Error("no notifications")),
        regions: () => Promise.resolve(),
      }),
    ).resolves.toBeUndefined();
    expect(await readKept(store, ME)).toEqual(EMPTY_KEPT);
    await carryOut(store, entered(S1), deps, {
      notices: (notices) => {
        told.push(did(notices));
        return Promise.resolve();
      },
      regions: () => Promise.resolve(),
    });
    expect(told).toEqual([[SHOWN]]);
    expect((await readKept(store, ME)).offers).toHaveLength(1);
  });

  it("with nobody signed in, watches nothing", async () => {
    const watched: number[] = [];
    await carryOut(memoryStore(), reconcile, deps, {
      notices: () => Promise.reject(new Error("nothing to say")),
      regions: (regions) => {
        watched.push(regions.length);
        return Promise.resolve();
      },
    });
    expect(watched).toEqual([0]);
  });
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

describe("Me's line", () => {
  const input = {
    role: "worker" as const,
    offered: true,
    keyOn: true,
    build: true,
    strong: true,
    background: true,
    notifications: true,
  };
  it("is shown to a worker only", () => {
    expect(arrivalStatus({ ...input, role: "admin" }).shown).toBe(false);
    expect(arrivalStatus(input)).toEqual({ shown: true, state: "on", why: null });
  });

  it("is off until the office turns it on, whatever the phone allows", () => {
    expect(arrivalStatus({ ...input, offered: false })).toEqual({
      shown: true,
      state: "off",
      why: null,
    });
  });

  it("turned on by the office, waits to be set up until the phone allows location all the time and notifications", () => {
    expect(arrivalStatus({ ...input, background: false }).state).toBe("setUp");
    expect(arrivalStatus({ ...input, notifications: false }).state).toBe("setUp");
    expect(arrivalStatus({ ...input, background: false }).why).toBe(null);
  });

  it("says why it cannot be set up yet: the key, then the build, then a face unlock too weak to confirm", () => {
    expect(arrivalStatus({ ...input, keyOn: false, build: false })).toEqual({
      shown: true,
      state: "setUp",
      why: "key",
    });
    expect(arrivalStatus({ ...input, build: false }).why).toBe("build");
    expect(arrivalStatus({ ...input, strong: false })).toEqual({
      shown: true,
      state: "setUp",
      why: "weak",
    });
    // expo-local-authentication's SecurityLevel: 2 a weak biometric at best, 3 a strong one;
    // an iPhone has no weak one.
    expect(strongEnough("android", 2)).toBe(false);
    expect(strongEnough("android", 3)).toBe(true);
    expect(strongEnough("ios", 2)).toBe(true);
  });
});

describe("the page before the phone's prompts", () => {
  const waiting = arrivalStatus({
    role: "worker",
    offered: true,
    keyOn: true,
    build: true,
    strong: true,
    background: false,
    notifications: true,
  });
  it("opens by itself once the office turns it on, and never again on that phone", () => {
    expect(opensPage(waiting, false)).toBe(true);
    expect(opensPage(waiting, true)).toBe(false);
  });

  it("does not open while it is off, already on, an admin's, or held back by a reason the page cannot help", () => {
    expect(opensPage({ shown: true, state: "off", why: null }, false)).toBe(false);
    expect(opensPage({ shown: true, state: "on", why: null }, false)).toBe(false);
    expect(opensPage({ ...waiting, shown: false }, false)).toBe(false);
    expect(opensPage({ ...waiting, why: "key" }, false)).toBe(false);
  });

  it("lists only what this phone will ask for, the next one marked, each allowed as it is", () => {
    const none = { notifications: false, whileUsing: false, always: false };
    expect(pageAsks(none, none)).toEqual([
      { ask: "notifications", state: "next" },
      { ask: "whileUsing", state: "later" },
      { ask: "always", state: "later" },
    ]);
    // Notifications were allowed as the page opened (the reminders ask at the first
    // sign-in): not listed. Location while in use is then allowed on the way.
    const told = { ...none, notifications: true };
    expect(pageAsks(told, { ...told, whileUsing: true })).toEqual([
      { ask: "whileUsing", state: "allowed" },
      { ask: "always", state: "next" },
    ]);
    const all = { notifications: true, whileUsing: true, always: true };
    expect(pageAsks(all, all)).toEqual([]);
  });
});

describe("what is on, read where no screen is", () => {
  const reads = {
    me: ME,
    keyFor: ME,
    held: null,
    background: true,
    build: true,
  };
  it("is on with this person's key and nothing the app last heard against it; the office's setting is the snapshot's", () => {
    expect(enabledFrom(reads)).toEqual(ON);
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

// The failure: at every cold start the provider has not loaded, "cannot tell" was read as
// "no key", and the clock by notification switched itself off.
describe("the key, as the provider answers for it", () => {
  const mine = { reason: null, keyFor: ME, me: ME, gone: false };

  it("cannot tell yet, or with no signal: on where the key is this person's, and nothing held against it", () => {
    expect(keyRead({ ...mine, reason: "environment_unavailable" })).toEqual({
      on: true,
      gone: false,
    });
  });

  it("cannot tell, with the key already known gone: still off, still held", () => {
    expect(keyRead({ ...mine, reason: "environment_unavailable", gone: true })).toEqual({
      on: false,
      gone: true,
    });
  });

  it("cannot tell, with another person's key or none: off, and nothing new held", () => {
    for (const keyFor of [id(99), null])
      expect(keyRead({ ...mine, reason: "environment_unavailable", keyFor })).toEqual({
        on: false,
        gone: false,
      });
  });

  it("known: on for a key that works, off and held for one gone, revoked, or another's", () => {
    expect(keyRead(mine)).toEqual({ on: true, gone: false });
    // Made again since it was last known gone.
    expect(keyRead({ ...mine, gone: true })).toEqual({ on: true, gone: false });
    expect(keyRead({ ...mine, keyFor: id(99) })).toEqual({ on: false, gone: true });
    for (const reason of [
      "no_local_credential",
      "local_key_missing",
      "server_credential_revoked",
      "biometric_authentication_unavailable",
      "feature_disabled",
    ] as const)
      expect([reason, keyRead({ ...mine, reason })]).toEqual([
        reason,
        { on: false, gone: true },
      ]);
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
  it("ends the session in the app before anything is swept or cleared", async () => {
    const done: string[] = [];
    const step = (name: string) => () => {
      done.push(name);
      return Promise.resolve();
    };
    const all = signOutWith({
      end: () => done.push("ended"),
      forget: step("forgotten"),
      stop: step("stopped"),
      clear: step("cleared"),
      report: () => undefined,
    });
    // At once, with nothing waited for.
    expect(done[0]).toBe("ended");
    await all;
    // The kept session goes before the sweep, which may be slow or never end: an app closed
    // meanwhile opens signed out, as its screen already said.
    expect(done).toEqual(["ended", "forgotten", "stopped", "cleared"]);
  });

  it("a decision begun before it and still waiting its turn watches and shows nothing after the sweep", async () => {
    const store = memoryStore();
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({
        shape: SNAPSHOT_SHAPE,
        pulledAt: at(TODAY, "06:00"),
        data: pull([S1]),
      }),
    );
    const did: string[] = [];
    let go: () => void = () => undefined;
    void inTurn(store, () => new Promise<void>((done) => (go = done)));
    const decision = carryOut(
      store,
      entered(S1),
      { now: at(TODAY, "06:50"), enabled: ON },
      {
        notices: async (n) => void did.push(`notices ${n.length}`),
        regions: async (r) => void did.push(`regions ${r.length}`),
      },
    );
    await new Promise((r) => setTimeout(r, 5));
    // Signed out: the snapshot goes, then the sweep takes its turn.
    const sweep = sweepAtSignOut(store, async () => void did.push("sweep"));
    go();
    await Promise.all([decision, sweep]);
    expect(did).toEqual(["sweep"]);
  });

  it("is finished by the next start when the app closed in the middle of the sweep", async () => {
    const store = memoryStore();
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({
        shape: SNAPSHOT_SHAPE,
        pulledAt: at(TODAY, "06:00"),
        data: pull([S1]),
      }),
    );
    const offered = { ...EMPTY_KEPT, inside: [J] };
    await updateKept(store, ME, () => offered);
    expect(await sweepOwed(store)).toBe(true);
    // The phone's calls never answer: the app is closed here.
    void sweepAtSignOut(store, () => new Promise<void>(() => undefined));
    await new Promise((r) => setTimeout(r, 5));
    expect(await store.read(SNAPSHOT_KEY)).toBeNull();
    // The next start: the same table, and nothing of the last run's memory.
    const next = memoryStore();
    for (const key of [SNAPSHOT_KEY, OWED_KEY, keptKey(ME)]) {
      await next.write(key, await store.read(key));
    }
    expect(await sweepOwed(next)).toBe(true);
    let swept = 0;
    await sweepAtSignOut(next, async () => void (swept += 1));
    expect(swept).toBe(1);
    expect(await readKept(next, ME)).toEqual(EMPTY_KEPT);
    expect(await sweepOwed(next)).toBe(false);
    // One the phone would not do is still owed.
    await expect(
      sweepAtSignOut(next, () => Promise.reject(new Error("geofence"))),
    ).rejects.toThrow("geofence");
    expect(await sweepOwed(next)).toBe(true);
  });

  it("finishes even when taking the clock by notification off the phone fails, and reports it", async () => {
    const done: string[] = [];
    const reported: unknown[] = [];
    await signOutWith({
      end: () => undefined,
      forget: () => Promise.reject(new Error("store")),
      stop: () => Promise.reject(new Error("geofence")),
      clear: () => {
        done.push("cleared");
        return Promise.resolve();
      },
      report: (e) => reported.push(e),
    });
    expect(done).toEqual(["cleared"]);
    expect(reported).toHaveLength(2);
  });

  it("takes every arrival offer and every shift reminder off the phone, and nothing else", () => {
    expect(
      atSignOut([
        `arrival-in:${id(1)}`,
        `arrival-out:${J}`,
        `arrival-end:${id(1)}`,
        `shift-end:${id(1)}:1765000000000`,
        `shift-start:${id(2)}:1765000000000`,
        "something-else",
      ]),
    ).toEqual([
      `arrival-in:${id(1)}`,
      `arrival-out:${J}`,
      `arrival-end:${id(1)}`,
      `shift-end:${id(1)}:1765000000000`,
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

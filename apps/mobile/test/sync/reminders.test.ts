// The phone's own reminders (src/sync/reminders.ts): the one function that decides the whole
// set from the shifts, the clock, the entries that wait and the time; the wall-clock-to-instant
// step it rests on; and the difference against what the phone already holds.
import { instantNear } from "@trader/api/contract";
import type { LaborPayload, PullOutput } from "@trader/api/contract";
import superjson from "superjson";
import { describe, expect, it } from "vitest";

import type { Language } from "../../src/i18n/catalog";
import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import { createMinter } from "../../src/ids";
import { atSignOut } from "../../src/sync/arrival";
import { type ClockState, recordsFor } from "../../src/sync/clock";
import { runCycle, SNAPSHOT_KEY, SNAPSHOT_SHAPE } from "../../src/sync/engine";
import {
  MAX_REMINDERS,
  reconcile,
  reminders,
  reminderWords,
  takenBack,
} from "../../src/sync/reminders";
import type { OutboxRecord, PushAnswer, Transport } from "../../src/sync/types";
import { memoryStore } from "../memory-store";

const NY = "America/New_York";
const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, "0")}`;
// New York's winter is UTC-5.
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`).getTime();

const shift = (
  n: number,
  day: string,
  start: string,
  end: string,
  o: Partial<PullOutput["shifts"][number]> & { jobId?: string } = {},
): PullOutput["shifts"][number] => ({
  id: id(n),
  workDate: day,
  start,
  end,
  job: {
    id: o.jobId ?? J,
    name: o.jobId === K ? "Harbor" : "Elm St",
    address: null,
    notes: null,
    place: null,
  },
  locked: o.locked ?? false,
});
const off: ClockState = { status: "off" };
const on = (jobId: string, since: number): ClockState => ({
  status: "working",
  jobId,
  since: new Date(since),
});
const base = {
  enabled: true,
  role: "worker" as const,
  timeZone: NY,
  clock: off,
  offersOut: false,
  records: [],
  pending: [],
  shown: [],
  inFront: true,
  language: "en" as Language,
};
const said = (r: ReturnType<typeof reminders>) =>
  r.map((x) =>
    x.kind === "unsent"
      ? `unsent ${x.clockOut ? "clock-out" : "hours"} ${x.at.toISOString()}`
      : `${x.kind} ${x.shiftId.slice(-2)} ${x.at.toISOString()}`,
  );

describe("a wall-clock time as an instant", () => {
  it("reads a day and a time in the company's zone, winter and summer", () => {
    expect(instantNear("2026-11-16", "07:00", NY).toISOString()).toBe(
      "2026-11-16T12:00:00.000Z",
    );
    expect(instantNear("2026-07-06", "07:00", NY).toISOString()).toBe(
      "2026-07-06T11:00:00.000Z",
    );
    expect(instantNear("2026-11-16", "23:59", "UTC").toISOString()).toBe(
      "2026-11-16T23:59:00.000Z",
    );
  });

  it("is right on the days the clocks change", () => {
    // 2026-11-01: back an hour at 02:00. 07:00 is already winter time.
    expect(instantNear("2026-11-01", "07:00", NY).toISOString()).toBe(
      "2026-11-01T12:00:00.000Z",
    );
    // 2026-03-08: forward an hour at 02:00. 07:00 is already summer time.
    expect(instantNear("2026-03-08", "07:00", NY).toISOString()).toBe(
      "2026-03-08T11:00:00.000Z",
    );
    // The hour that is skipped lands on a real instant, not a crash.
    expect(Number.isNaN(instantNear("2026-03-08", "02:30", NY).getTime())).toBe(false);
  });
});

describe("the reminders", () => {
  it("are one at each coming shift's start while off the clock, soonest first", () => {
    const got = reminders({
      ...base,
      now: at("2026-11-16", "06:00"),
      shifts: [
        shift(2, "2026-11-17", "07:00", "15:30"),
        shift(1, "2026-11-16", "07:00", "15:30"),
      ],
    });
    expect(said(got)).toEqual([
      "start 01 2026-11-16T11:45:00.000Z",
      "start 02 2026-11-17T11:45:00.000Z",
    ]);
    expect(got[0]).toMatchObject({ jobName: "Elm St", wall: "07:00" });
  });

  it("drop a start that has passed, and one somebody already clocked in on", () => {
    const shifts = [
      shift(1, "2026-11-16", "07:00", "11:00"),
      shift(2, "2026-11-16", "12:00", "15:30", { locked: true }),
      shift(3, "2026-11-17", "07:00", "15:30"),
    ];
    // Well past 07:00, the first one is over and done with.
    expect(said(reminders({ ...base, now: at("2026-11-16", "07:20"), shifts }))).toEqual([
      "start 03 2026-11-17T11:45:00.000Z",
    ]);
  });

  it("swap the start for the end once the person clocks in, early or late", () => {
    const shifts = [shift(1, "2026-11-16", "07:00", "15:30")];
    // Clocked in ten minutes early: the start reminder would be noise.
    const early = reminders({
      ...base,
      shifts,
      now: at("2026-11-16", "06:50"),
      clock: on(J, at("2026-11-16", "06:50")),
    });
    expect(said(early)).toEqual(["end 01 2026-11-16T20:30:00.000Z"]);
    expect(early[0]).toMatchObject({ wall: "15:30" });
    // Late, mid-shift: the same.
    expect(
      said(
        reminders({
          ...base,
          shifts,
          now: at("2026-11-16", "09:00"),
          clock: on(J, at("2026-11-16", "08:40")),
        }),
      ),
    ).toEqual(["end 01 2026-11-16T20:30:00.000Z"]);
  });

  it("remind of an end only for the job the clock is on, and of nothing once it has passed", () => {
    const shifts = [
      shift(1, "2026-11-16", "07:00", "11:00"),
      shift(2, "2026-11-16", "12:00", "15:30", { jobId: K }),
    ];
    // On J in the morning: J's end, and K's start is still coming.
    expect(
      said(
        reminders({
          ...base,
          shifts,
          now: at("2026-11-16", "08:00"),
          clock: on(J, at("2026-11-16", "07:00")),
        }),
      ),
    ).toEqual(["end 01 2026-11-16T16:00:00.000Z", "start 02 2026-11-16T16:45:00.000Z"]);
    // Still on J at 11:30, well past its end: that reminder is over; K's remains.
    expect(
      said(
        reminders({
          ...base,
          shifts,
          now: at("2026-11-16", "11:30"),
          clock: on(J, at("2026-11-16", "07:00")),
        }),
      ),
    ).toEqual(["start 02 2026-11-16T16:45:00.000Z"]);
    // Clocked out: no end reminder at all.
    expect(said(reminders({ ...base, shifts, now: at("2026-11-16", "09:00") }))).toEqual([
      "start 02 2026-11-16T16:45:00.000Z",
    ]);
  });

  it("do not take tomorrow's shift on the same job for the one being worked", () => {
    const shifts = [shift(1, "2026-11-17", "07:00", "15:30")];
    expect(
      said(
        reminders({
          ...base,
          shifts,
          now: at("2026-11-16", "20:00"),
          clock: on(J, at("2026-11-16", "19:00")),
        }),
      ),
    ).toEqual(["start 01 2026-11-17T11:45:00.000Z"]);
  });

  it("are none when turned off, and never more than the phone will keep", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      shift(i + 1, `2026-12-${String((i % 28) + 1).padStart(2, "0")}`, "07:00", "08:00", {
        jobId: i < 28 ? J : K,
      }),
    );
    const now = at("2026-11-16", "06:00");
    expect(reminders({ ...base, enabled: false, now, shifts: many })).toEqual([]);
    const kept = reminders({ ...base, now, shifts: many });
    expect(kept).toHaveLength(MAX_REMINDERS);
    // The nearest are the ones kept.
    expect(kept[0]!.at.getTime()).toBeLessThanOrEqual(kept.at(-1)!.at.getTime());
  });

  it("are none for an admin, who never clocks, whatever the pull still holds", () => {
    const now = at("2026-11-16", "06:00");
    const shifts = [shift(1, "2026-11-16", "07:00", "15:30")];
    expect(reminders({ ...base, now, shifts })).toHaveLength(1);
    expect(reminders({ ...base, role: "admin", now, shifts })).toEqual([]);
    expect(reminders({ ...base, role: "admin", now, shifts, clock: on(J, now) })).toEqual(
      [],
    );
  });

  it("name a reminder by its shift, kind and time, so a moved shift is a new one", () => {
    const now = at("2026-11-16", "06:00");
    const [a] = reminders({
      ...base,
      now,
      shifts: [shift(1, "2026-11-16", "07:00", "15:30")],
    });
    const [again] = reminders({
      ...base,
      now: now + 60_000,
      shifts: [shift(1, "2026-11-16", "07:00", "15:30")],
    });
    const [moved] = reminders({
      ...base,
      now,
      shifts: [shift(1, "2026-11-16", "08:00", "15:30")],
    });
    expect(again!.id).toBe(a!.id);
    expect(moved!.id).not.toBe(a!.id);
  });
});

describe("the shift's end with the clock by notification on", () => {
  const shifts = [shift(1, "2026-11-16", "07:00", "15:30")];
  const now = at("2026-11-16", "12:00");
  const since = at("2026-11-16", "07:00");
  const end = (r: ReturnType<typeof reminders>) => r.find((x) => x.kind === "end");

  it("is that feature's own offer while working: no reminder of the end is set beside it", () => {
    expect(
      end(reminders({ ...base, shifts, now, clock: on(J, since), offersOut: true })),
    ).toBeUndefined();
  });

  it("is a plain reminder on a break, and with it off", () => {
    const paused: ClockState = { status: "paused", jobId: J, since: new Date(since) };
    for (const r of [
      end(reminders({ ...base, shifts, now, clock: paused, offersOut: true })),
      end(reminders({ ...base, shifts, now, clock: on(J, since), offersOut: false })),
    ]) {
      expect(r?.id.startsWith("shift-end:")).toBe(true);
    }
  });

  it("a pending reminder goes when the offer takes its place, and comes back when a break starts", () => {
    const plain = reminders({ ...base, shifts, now, clock: on(J, since) });
    const offered = reminders({
      ...base,
      shifts,
      now,
      clock: on(J, since),
      offersOut: true,
    });
    expect(
      reconcile(
        plain.map((r) => r.id),
        offered,
      ),
    ).toEqual({ cancel: [end(plain)!.id], schedule: [] });
    expect(reconcile([], plain).schedule.map((r) => r.id)).toEqual([end(plain)!.id]);
  });
});

describe("a reminder whose time has just come", () => {
  const shifts = [shift(1, "2026-11-16", "07:00", "15:30")];

  it("comes 15 minutes before the start, and is wanted until a quarter past it", () => {
    const before = reminders({ ...base, shifts, now: at("2026-11-16", "06:44") });
    const just = reminders({ ...base, shifts, now: at("2026-11-16", "06:45") });
    const late = reminders({ ...base, shifts, now: at("2026-11-16", "07:14") });
    const over = reminders({ ...base, shifts, now: at("2026-11-16", "07:15") });
    expect(before.map((r) => r.due)).toEqual([false]);
    expect(just.map((r) => r.due)).toEqual([true]);
    expect(late.map((r) => r.due)).toEqual([true]);
    expect(over).toEqual([]);
    // The same reminder throughout: nothing about it is set again.
    expect(new Set([...before, ...just, ...late].map((r) => r.id)).size).toBe(1);
  });

  it("is left pending for the phone to deliver, late as it may be", () => {
    // The phone has not shown it yet, and a pull comes a minute after its time.
    const [due] = reminders({ ...base, shifts, now: at("2026-11-16", "07:01") });
    expect(reconcile([due!.id], [due!])).toEqual({ cancel: [], schedule: [] });
  });

  it("is never set again once the phone has shown it", () => {
    const [due] = reminders({ ...base, shifts, now: at("2026-11-16", "07:01") });
    // Shown, so no longer pending: setting it now would show it a second time.
    expect(reconcile([], [due!])).toEqual({ cancel: [], schedule: [] });
  });

  it("goes at once when its reason does: a clock-in takes a due start reminder away", () => {
    const [due] = reminders({ ...base, shifts, now: at("2026-11-16", "07:01") });
    const after = reminders({
      ...base,
      shifts,
      now: at("2026-11-16", "07:02"),
      clock: on(J, at("2026-11-16", "07:02")),
    });
    expect(after.map((r) => r.kind)).toEqual(["end"]);
    expect(reconcile([due!.id], after)).toEqual({ cancel: [due!.id], schedule: after });
  });

  it("holds for the end too: still on the clock a few minutes after the shift", () => {
    const got = reminders({
      ...base,
      shifts,
      now: at("2026-11-16", "15:35"),
      clock: on(J, at("2026-11-16", "07:00")),
    });
    expect(got.map((r) => [r.kind, r.due])).toEqual([["end", true]]);
  });
});

describe("what to change on the phone", () => {
  const now = at("2026-11-16", "06:00");
  const wanted = reminders({
    ...base,
    now,
    shifts: [
      shift(1, "2026-11-16", "07:00", "15:30"),
      shift(2, "2026-11-17", "07:00", "15:30"),
    ],
  });

  it("schedules what is missing, cancels what is no longer wanted, leaves the rest", () => {
    const [first, second] = wanted;
    expect(reconcile([], wanted)).toEqual({ cancel: [], schedule: wanted });
    expect(reconcile([first!.id, second!.id], wanted)).toEqual({
      cancel: [],
      schedule: [],
    });
    expect(reconcile([first!.id, "shift-start:gone:1"], wanted)).toEqual({
      cancel: ["shift-start:gone:1"],
      schedule: [second],
    });
    expect(reconcile([first!.id, second!.id], [])).toEqual({
      cancel: [first!.id, second!.id],
      schedule: [],
    });
  });

  it("never touches a notification that is not a shift reminder", () => {
    expect(reconcile(["something-else", "another"], [])).toEqual({
      cancel: [],
      schedule: [],
    });
  });
});

const ME = "01900000-0000-7000-8000-000000000001";
const DAY = "2026-11-16";
// One of the person's own entries, still on the phone unless said otherwise.
const entry = (
  n: number,
  type: LaborPayload["type"],
  time: string,
  o: Partial<OutboxRecord> = {},
): OutboxRecord => ({
  id: id(n),
  ownerId: ME,
  kind: "labor_event",
  schemaVersion: 1,
  payload: {
    workerId: ME,
    jobId: J,
    type,
    clientTimestamp: new Date(at(DAY, time)),
    location: null,
    timeSetByUser: false,
    capturedOffline: true,
  },
  standing: "pending",
  syncingSince: null,
  code: null,
  refusedAt: null,
  flags: [],
  ...o,
});

// A phone kept equal to the answer as reminders.tsx keeps it: what it has set, what it has
// shown and still lists, and every reminder it was ever told to set.
function handset() {
  const pending = new Map<string, number>();
  const list = new Set<string>();
  const set: string[] = [];
  // Its own alarm: what has come by now is shown, whether the app is open or not.
  const pass = (now: number) => {
    for (const [key, time] of [...pending]) {
      if (time > now) continue;
      pending.delete(key);
      list.add(key);
    }
  };
  return {
    pending,
    list,
    set,
    pass,
    decide(
      now: number,
      records: readonly OutboxRecord[],
      o: Partial<Parameters<typeof reminders>[0]> = {},
    ) {
      pass(now);
      const held = { pending: [...pending.keys()], shown: [...list] };
      const wanted = reminders({ ...base, shifts: [], ...held, ...o, now, records });
      const change = reconcile(held.pending, wanted);
      for (const key of change.cancel) pending.delete(key);
      for (const key of takenBack(held.shown, wanted)) list.delete(key);
      for (const r of change.schedule) pending.set(r.id, r.at.getTime());
      set.push(...said(change.schedule));
    },
  };
}

describe("an entry that waits on the phone", () => {
  const out = entry(1, "ended", "15:30");

  it("is said once, 30 minutes after it was made, however often that is decided", () => {
    const phone = handset();
    // Clock out with no signal, a look at the chip, and the phone goes in a pocket.
    for (const time of ["15:30", "15:31", "15:32"]) phone.decide(at(DAY, time), [out]);
    expect(phone.set).toEqual(["unsent clock-out 2026-11-16T21:00:00.000Z"]);
    phone.pass(at(DAY, "15:59"));
    expect(phone.list.size).toBe(0);
    phone.pass(at(DAY, "16:00"));
    expect(phone.list.size).toBe(1);
    // The app stays closed: nothing more comes.
    phone.pass(at(DAY, "23:00"));
    expect(phone.list.size).toBe(1);
    expect(phone.pending.size).toBe(0);
  });

  it("counts from the oldest that waits, and from the next once that one is sent", () => {
    const phone = handset();
    const start = entry(1, "started", "07:00");
    const rest = entry(2, "paused", "07:10");
    phone.decide(at(DAY, "07:10"), [start, rest]);
    // One in the air is not sent yet; one the server has, kept until the next pull, is.
    phone.decide(at(DAY, "07:12"), [{ ...start, standing: "syncing" }, rest]);
    expect(phone.set).toHaveLength(1);
    phone.decide(at(DAY, "07:13"), [{ ...start, standing: "settled" }, rest]);
    expect(phone.set).toEqual([
      "unsent hours 2026-11-16T12:30:00.000Z",
      "unsent hours 2026-11-16T12:40:00.000Z",
    ]);
    expect(phone.pending.size).toBe(1);
  });

  it("is taken back when the signal comes in time, and off the phone's list when it comes late", () => {
    const early = handset();
    early.decide(at(DAY, "15:30"), [out]);
    early.decide(at(DAY, "15:45"), []);
    expect(early.set).toHaveLength(1);
    expect([...early.pending, ...early.list]).toEqual([]);

    const late = handset();
    late.decide(at(DAY, "15:30"), [out]);
    late.pass(at(DAY, "16:00"));
    // Opened where there is signal: seen waiting as it opens, sent a second later.
    late.decide(at(DAY, "17:00"), [out]);
    late.decide(at(DAY, "17:00") + 1000, []);
    expect(late.set).toHaveLength(2);
    expect([...late.pending, ...late.list]).toEqual([]);
  });

  it("comes again 30 minutes after the app was open and it still waited, one at a time", () => {
    const phone = handset();
    phone.decide(at(DAY, "15:30"), [out]);
    phone.pass(at(DAY, "16:00"));
    // Opened at 16:10, with no signal, for a quarter of an hour: each minute decides again,
    // and none puts it off.
    for (let minute = 10; minute < 25; minute += 1) {
      phone.decide(at(DAY, `16:${String(minute)}`), [out]);
    }
    expect(phone.set).toEqual([
      "unsent clock-out 2026-11-16T21:00:00.000Z",
      "unsent clock-out 2026-11-16T21:40:00.000Z",
    ]);
    // The one before it is off the phone's list: two never stand there.
    expect(phone.list.size).toBe(0);
    phone.pass(at(DAY, "20:00"));
    expect(phone.list.size).toBe(1);
    expect(phone.pending.size).toBe(0);
  });

  it("comes every 30 minutes while the app stays open with no signal", () => {
    const phone = handset();
    for (let now = at(DAY, "15:30"); now <= at(DAY, "17:05"); now += 60_000) {
      phone.decide(now, [out]);
    }
    expect(phone.set).toEqual([
      "unsent clock-out 2026-11-16T21:00:00.000Z",
      "unsent clock-out 2026-11-16T21:30:00.000Z",
      "unsent clock-out 2026-11-16T22:00:00.000Z",
      "unsent clock-out 2026-11-16T22:30:00.000Z",
    ]);
    expect(phone.pending.size).toBe(1);
  });

  it("is left as it is when the phone wakes the app with nobody looking at it", () => {
    const phone = handset();
    const woken = { inFront: false };
    phone.decide(at(DAY, "15:30"), [out]);
    const [first] = [...phone.pending.keys()];
    expect(first).toBeDefined();
    phone.decide(at(DAY, "15:50"), [out], woken);
    expect([...phone.pending.keys()]).toEqual([first]);
    // Shown, and the app not opened since: it stays on the phone's list, and none is added.
    phone.decide(at(DAY, "16:20"), [out], woken);
    expect([...phone.list]).toEqual([first]);
    expect(phone.pending.size).toBe(0);
    // One set while the app was open is not put off either.
    phone.decide(at(DAY, "16:30"), [out]);
    phone.decide(at(DAY, "16:50"), [out], woken);
    expect([...phone.pending.values()]).toEqual([at(DAY, "17:00")]);
  });

  it("names the clock-out whenever one waits, else the person's hours, and takes no change of job for one", () => {
    const now = at(DAY, "15:40");
    const kind = (records: OutboxRecord[]) =>
      said(reminders({ ...base, shifts: [], now, records })).map((r) =>
        r.split(" ").slice(0, 2).join(" "),
      );
    expect(kind([entry(1, "started", "15:20")])).toEqual(["unsent hours"]);
    expect(kind([entry(1, "resumed", "15:20"), entry(2, "ended", "15:30")])).toEqual([
      "unsent clock-out",
    ]);
    // Clocked in again since: the clock-out is what the office is still without.
    expect(kind([entry(1, "ended", "15:20"), entry(2, "started", "15:30")])).toEqual([
      "unsent clock-out",
    ]);
    // A change of job, as the phone writes it, is an end and a start.
    const change = recordsFor({ action: "switch", jobId: K }, on(J, at(DAY, "07:00")), {
      me: ME,
      now: at(DAY, "15:20"),
      reading: null,
      location: null,
      mint: createMinter((n) => new Uint8Array(n).fill(7)),
    }).map((r) => ({ ...entry(1, "ended", "15:20"), ...r }));
    expect(change.map((r) => r.payload.type)).toEqual(["ended", "started"]);
    expect(kind(change)).toEqual(["unsent hours"]);
    expect(kind(change.slice(1))).toEqual(["unsent hours"]);
    const later = { ...entry(1, "ended", "15:30"), id: `${change[1]!.id}z` };
    expect(kind([...change, later])).toEqual(["unsent clock-out"]);
    // Set for the hours, and then the person clocks out: its words change, not its time.
    const phone = handset();
    phone.decide(at(DAY, "15:20"), [entry(1, "resumed", "15:20")]);
    phone.decide(at(DAY, "15:30"), [
      entry(1, "resumed", "15:20"),
      entry(2, "ended", "15:30"),
    ]);
    expect(phone.set).toEqual([
      "unsent hours 2026-11-16T20:50:00.000Z",
      "unsent clock-out 2026-11-16T20:50:00.000Z",
    ]);
    expect(phone.pending.size).toBe(1);
  });

  it("counts 30 minutes on a phone whose clock is wrong, and from now once it is set right", () => {
    // Three hours ahead, and left so: the tap and the alarm go by the same clock.
    const ahead = entry(1, "ended", "18:30");
    const wrong = handset();
    wrong.decide(at(DAY, "18:30"), [ahead]);
    expect([...wrong.pending.values()]).toEqual([at(DAY, "19:00")]);
    // Set right five minutes later: 19:00 is hours away now, and is not waited for.
    for (const time of ["15:35", "15:36", "15:37"]) wrong.decide(at(DAY, time), [ahead]);
    expect([...wrong.pending.values()]).toEqual([at(DAY, "16:05")]);
    expect(wrong.set).toHaveLength(2);

    // Three hours behind, and set right: its half hour seems long past.
    const behind = entry(1, "ended", "12:30");
    const late = handset();
    late.decide(at(DAY, "12:30"), [behind]);
    for (const time of ["15:35", "15:36", "15:37"]) late.decide(at(DAY, time), [behind]);
    expect([...late.pending.values()]).toEqual([at(DAY, "16:05")]);
  });

  it("stands while a send's answer is lost, and is taken back when the resend is a duplicate", async () => {
    const store = memoryStore();
    const now = at(DAY, "15:31");
    const data: PullOutput = {
      serverNow: new Date(now),
      me: { id: ME, role: "worker", name: "Luis" },
      company: { name: "Co", timezone: NY, phone: null },
      scheduleEnforced: false,
      locationStamps: true,
      arrivalOffer: false,
      shifts: [],
      jobs: [],
      sessions: [],
      events: [],
    };
    await store.write(
      SNAPSHOT_KEY,
      superjson.stringify({ shape: SNAPSHOT_SHAPE, pulledAt: now, data }),
    );
    const { id: key, ownerId, payload } = out;
    await store.append([{ id: key, ownerId, payload }]);
    // The server writes it the first time, and its answer never comes.
    const written = new Set<string>();
    const transport: Transport = {
      status: () => Promise.resolve("normal"),
      push: ({ records }) => {
        const results = records.map((r): PushAnswer => {
          const had = written.has(r.id);
          written.add(r.id);
          return { id: r.id, result: had ? "duplicate" : "accepted", flags: [] };
        });
        return results.every((r) => r.result === "accepted")
          ? Promise.reject(new Error("response lost"))
          : Promise.resolve({ serverNow: new Date(now), clockSkewMs: 0, results });
      },
      pull: () => Promise.resolve(data),
    };
    const cycle = () =>
      runCycle(store, transport, () => now, new AbortController().signal);
    const phone = handset();
    phone.decide(at(DAY, "15:30"), await store.records(ME));
    await cycle();
    phone.decide(now, await store.records(ME));
    expect([...phone.pending.values()]).toEqual([at(DAY, "16:00")]);
    await cycle();
    phone.decide(now, await store.records(ME));
    expect(phone.pending.size).toBe(0);
    // Set once in all of that.
    expect(phone.set).toHaveLength(1);
  });

  it("is not said of an entry the server refused, which Today says", () => {
    const refused = entry(1, "ended", "15:30", {
      standing: "rejected",
      code: "not_scheduled",
      refusedAt: at(DAY, "15:31"),
    });
    const phone = handset();
    phone.decide(at(DAY, "15:30"), [out]);
    expect(phone.pending.size).toBe(1);
    phone.decide(at(DAY, "15:31"), [refused]);
    expect(phone.pending.size).toBe(0);
  });

  it("is none for an admin, nor where the phone allows no notification", () => {
    for (const o of [{ role: "admin" as const }, { enabled: false }]) {
      const phone = handset();
      phone.decide(at(DAY, "15:30"), [out], o);
      expect(phone.set).toEqual([]);
      // One set, or shown, before that goes.
      phone.decide(at(DAY, "15:31"), [out]);
      expect(phone.pending.size).toBe(1);
      phone.decide(at(DAY, "15:32"), [out], o);
      expect(phone.pending.size).toBe(0);
      phone.decide(at(DAY, "15:33"), [out]);
      phone.pass(at(DAY, "16:00"));
      expect(phone.list.size).toBe(1);
      phone.decide(at(DAY, "16:01"), [out], o);
      expect([...phone.pending, ...phone.list]).toEqual([]);
    }
  });

  it("goes with the sign-out's sweep, and is set again when its person is back", () => {
    const phone = handset();
    phone.decide(at(DAY, "15:30"), [out]);
    const ids = [...phone.pending.keys()];
    expect(ids).toHaveLength(1);
    expect(atSignOut(ids)).toEqual(ids);
    const back = handset();
    back.decide(at(DAY, "18:00"), [out]);
    expect([...back.pending.values()]).toEqual([at(DAY, "18:30")]);
  });

  it("is left for a phone that delivers late, a quarter of an hour, and never set twice for it", () => {
    const [set] = reminders({
      ...base,
      shifts: [],
      now: at(DAY, "15:30"),
      records: [out],
    });
    const held = { pending: [set!.id], shown: [] };
    const late = (time: string, o = {}) =>
      reconcile(
        held.pending,
        reminders({
          ...base,
          shifts: [],
          ...held,
          ...o,
          now: at(DAY, time),
          records: [out],
        }),
      );
    expect(late("16:14")).toEqual({ cancel: [], schedule: [] });
    // Nobody looking: it is the phone's to deliver however late.
    expect(late("16:40", { inFront: false })).toEqual({ cancel: [], schedule: [] });
    // Lost by the phone: another takes its place.
    const lost = late("16:15");
    expect(lost.cancel).toEqual(held.pending);
    expect(said(lost.schedule)).toEqual(["unsent clock-out 2026-11-16T21:45:00.000Z"]);
  });

  // The failure: one a few minutes late was cancelled for its words, and the one that named
  // the clock-out was never set, because its time had passed.
  it("gives way to one that names the clock-out, made before the phone delivered it", () => {
    const resumed = entry(1, "resumed", "15:00");
    const [hours] = reminders({
      ...base,
      shifts: [],
      now: at(DAY, "15:00"),
      records: [resumed],
    });
    const { cancel, schedule } = reconcile(
      [hours!.id],
      reminders({
        ...base,
        shifts: [],
        pending: [hours!.id],
        now: at(DAY, "15:33"),
        records: [resumed, entry(2, "ended", "15:33")],
      }),
    );
    expect(cancel).toEqual([hours!.id]);
    expect(said(schedule)).toEqual(["unsent clock-out 2026-11-16T21:03:00.000Z"]);
  });

  // The failure: the app put into Spanish, and the reminders already set came in English.
  it("is set again when the app's language changes, at its own time, as a shift's is", () => {
    const phone = handset();
    const shifts = [shift(1, "2026-11-17", "07:00", "15:30")];
    const inWords = (language: Language) => ({ shifts, language });
    phone.decide(at(DAY, "15:30"), [out], inWords("en"));
    const english = [...phone.pending];
    phone.decide(at(DAY, "15:40"), [out], inWords("es"));
    const spanish = [...phone.pending];
    expect(spanish.map(([, time]) => time)).toEqual(english.map(([, time]) => time));
    expect(spanish).toHaveLength(2);
    for (const [key] of spanish) expect(english.map(([k]) => k)).not.toContain(key);
    // Nothing more to change after that.
    const set = phone.set.length;
    phone.decide(at(DAY, "15:41"), [out], inWords("es"));
    expect(phone.set).toHaveLength(set);
    // The one that repeats while the app stays open keeps its half hour too.
    phone.decide(at(DAY, "16:10"), [out], inWords("es"));
    phone.decide(at(DAY, "16:20"), [out], inWords("en"));
    expect(phone.set.filter((r) => r.startsWith("unsent")).slice(-2)).toEqual([
      "unsent clock-out 2026-11-16T21:40:00.000Z",
      "unsent clock-out 2026-11-16T21:40:00.000Z",
    ]);
  });

  it("is left to the phone in the language it was set in, once its time has come", () => {
    const shifts = [shift(1, DAY, "16:15", "20:00")];
    const input = { ...base, shifts, records: [out] };
    const set = reminders({ ...input, now: at(DAY, "15:30") });
    expect(said(set)).toHaveLength(2);
    // Taken back a few minutes late, neither would ever come. Set by a build whose ids name
    // no language, the same.
    for (const pending of [
      set.map((r) => r.id),
      set.map((r) => r.id.replace(":en:", ":")),
    ]) {
      const wanted = reminders({
        ...input,
        pending,
        language: "es",
        now: at(DAY, "16:03"),
      });
      expect(reconcile(pending, wanted)).toEqual({ cancel: [], schedule: [] });
      // Shown, it stays on the phone's list while nobody has opened the app.
      const looked = {
        ...input,
        shown: pending,
        inFront: false,
        language: "es" as const,
      };
      expect(takenBack(pending, reminders({ ...looked, now: at(DAY, "16:04") }))).toEqual(
        [],
      );
    }
  });

  it("stands beside the shifts' own, and leaves them as they are", () => {
    const got = reminders({
      ...base,
      now: at(DAY, "15:30"),
      records: [out],
      shifts: [shift(1, "2026-11-17", "07:00", "15:30")],
    });
    expect(said(got)).toEqual([
      "unsent clock-out 2026-11-16T21:00:00.000Z",
      "start 01 2026-11-17T11:45:00.000Z",
    ]);
    // A shown reminder of a shift is not this one's to take off the phone's list.
    const starts = got.filter((r) => r.kind === "start").map((r) => r.id);
    expect(takenBack(starts, [])).toEqual([]);
  });
});

describe("a reminder's words", () => {
  const of = (records: OutboxRecord[], shifts: PullOutput["shifts"] = []) =>
    reminders({ ...base, now: at(DAY, "15:30"), records, shifts })[0]!;

  it("say what has not been sent, and that the app has to be opened, in both languages", () => {
    const clockOut = of([entry(1, "ended", "15:30")]);
    const hours = of([entry(1, "started", "15:30")]);
    expect(reminderWords(clockOut, en.reminders, "en")).toEqual({
      title: "Your clock-out has not been sent",
      body: "Open TRADER where there is signal.",
    });
    expect(reminderWords(hours, en.reminders, "en")).toEqual({
      title: "Your hours have not been sent",
      body: "Open TRADER where there is signal.",
    });
    expect(reminderWords(clockOut, es.reminders, "es")).toEqual({
      title: "Tu salida no se ha enviado",
      body: "Abre TRADER donde haya señal.",
    });
    expect(reminderWords(hours, es.reminders, "es")).toEqual({
      title: "Tus horas no se han enviado",
      body: "Abre TRADER donde haya señal.",
    });
  });

  it("are a shift's as they were: its job and its time", () => {
    const start = of([], [shift(1, "2026-11-17", "07:00", "15:30")]);
    expect(reminderWords(start, en.reminders, "en")).toEqual({
      title: "Your shift at Elm St starts soon",
      body: "It starts at 7:00 AM. Clock in when you are there.",
    });
    const [end] = reminders({
      ...base,
      now: at(DAY, "09:00"),
      clock: on(J, at(DAY, "07:00")),
      shifts: [shift(1, DAY, "07:00", "15:30")],
    });
    expect(reminderWords(end!, en.reminders, "en")).toEqual({
      title: "Your shift at Elm St has ended",
      body: "It ended at 3:30 PM and you are still on the clock.",
    });
  });
});

describe("the sheet's words on an entry that waits", () => {
  // The app sends only while it is open (src/sync/engine.ts, askedInFront).
  it("say that TRADER has to be open, and never that it goes by itself", () => {
    for (const [words, alone] of [
      [en.entry.unsent, /by themselves|nothing to do/],
      [en.sync.paused, /by themselves|nothing to do/],
      [es.entry.unsent, /solos|No tienes que hacer nada/],
      [es.sync.paused, /solos|No tienes que hacer nada/],
    ] as const) {
      expect(words).toMatch(/TRADER/);
      expect(words).not.toMatch(alone);
    }
  });
});

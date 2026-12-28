// The day's entries as Today lists them (src/sync/day-entries.ts): one row an entry whatever
// became of its sending, at the time the office last gave it, and none of a voided session.
import type { PullOutput } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { timeOfDay } from "../../src/format";
import { en } from "../../src/i18n/en";
import { clockState, type ClockState, recordsFor } from "../../src/sync/clock";
import {
  clockEntry,
  type DayEntry,
  dayEntries,
  entryState,
} from "../../src/sync/day-entries";
import { entryWhen } from "../../src/sync/entry";
import { sendingNow } from "../../src/sync/today";
import type { NewRecord, OutboxRecord, Standing } from "../../src/sync/types";
import { memoryStore } from "../memory-store";

const ME = "01900000-0000-7000-8000-000000000001";
const OTHER = "01900000-0000-7000-8000-000000000002";
const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";
const ZONE = "America/New_York";
// 7:00 AM of Monday, November 16 in New York.
const T0 = Date.UTC(2026, 10, 16, 12, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const id = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, "0")}`;

type Event = PullOutput["events"][number];
type Session = PullOutput["sessions"][number];

const snapshot = (over: Partial<PullOutput> = {}): PullOutput => ({
  serverNow: new Date(T0),
  me: { id: ME, role: "worker", name: "Luis" },
  company: { name: "Co", timezone: ZONE, phone: null },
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
  type: Event["type"],
  at: number,
  over: Partial<Event> = {},
): Event => ({
  id: id(n),
  type,
  jobId: J,
  clientTimestamp: new Date(at),
  serverTimestamp: new Date(at),
  clockSkewed: false,
  correctsEventId: null,
  voidsEventId: null,
  flags: [],
  ...over,
});
const session = (
  root: number,
  from: number,
  to: number | null,
  over: Partial<Session> = {},
): Session => ({
  rootEventId: id(root),
  jobId: J,
  workDate: "2026-11-16",
  startedAt: new Date(from),
  endedAt: to === null ? null : new Date(to),
  state: to === null ? "working" : "ended",
  workedMs: to === null ? 0 : to - from,
  breakMs: 0,
  voided: false,
  ...over,
});
const written = (
  n: number,
  type: NewRecord["payload"]["type"],
  at: number,
  jobId = J,
): NewRecord => ({
  id: id(n),
  ownerId: ME,
  payload: {
    workerId: ME,
    jobId,
    type,
    clientTimestamp: new Date(at),
    location: null,
    timeSetByUser: false,
    capturedOffline: true,
  },
});
const record = (
  n: number,
  type: NewRecord["payload"]["type"],
  at: number,
  standing: Standing = "pending",
  jobId = J,
): OutboxRecord => ({
  ...written(n, type, at, jobId),
  kind: "labor_event",
  schemaVersion: 1,
  standing,
  syncingSince: null,
  code: standing === "rejected" ? "not_scheduled" : null,
  refusedAt: null,
  flags: [],
});

const listed = (
  data: PullOutput,
  records: readonly OutboxRecord[],
  now = T0 + 8 * HOUR,
  over: { clock?: ClockState; sending?: boolean } = {},
): DayEntry[] =>
  dayEntries({
    data,
    records,
    clock: over.clock ?? clockState(data, records),
    now,
    sending: over.sending ?? false,
  });
// "started 7:00 AM sent"
const rows = (entries: readonly DayEntry[]) =>
  entries.map((e) => `${e.type} ${timeOfDay(e.at, ZONE, "en")} ${e.state}`);
const plain = (said: string[]) => said.map((s) => s.replace(/\s/g, " "));

describe("where an entry stands", () => {
  it("is saved here until a cycle sends it, and never held as on its way", () => {
    expect(entryState(record(1, "started", T0), false)).toBe("saved");
    expect(entryState(record(1, "started", T0), true)).toBe("sending");
    // Left in the middle of a push by an app that was closed: no cycle runs.
    expect(entryState(record(1, "started", T0, "syncing"), false)).toBe("saved");
    expect(entryState(record(1, "started", T0, "syncing"), true)).toBe("sending");
    expect(entryState(record(1, "started", T0, "settled"), true)).toBe("sent");
    expect(entryState(record(1, "started", T0, "rejected"), true)).toBe("refused");
    expect(sendingNow(true, null)).toBe(true);
    expect(sendingNow(true, "offline")).toBe(false);
    expect(sendingNow(false, null)).toBe(false);
  });
});

describe("an entry on its way to the server", () => {
  const before = snapshot();
  const after = snapshot({
    events: [pulled(1, "started", T0)],
    sessions: [session(1, T0, null)],
  });

  it("is one row from the tap to the pull that brings it back, and never none", () => {
    const stages: [PullOutput, OutboxRecord[], boolean, string][] = [
      [before, [record(1, "started", T0)], false, "saved"],
      [before, [record(1, "started", T0)], true, "sending"],
      [before, [record(1, "started", T0, "syncing")], true, "sending"],
      // Accepted, and the pull that shows it still to come.
      [before, [record(1, "started", T0, "settled")], false, "sent"],
      // Pulled, its record not cleared away yet.
      [after, [record(1, "started", T0, "settled")], false, "sent"],
      [after, [], false, "sent"],
    ];
    for (const [data, records, sending, state] of stages) {
      const list = listed(data, records, T0 + MIN, { sending });
      expect(list.map((e) => [e.id, e.state])).toEqual([[id(1), state]]);
    }
  });

  it("is one row after a dropped answer and a second sending", async () => {
    const store = memoryStore();
    await store.append([written(1, "started", T0)]);
    await store.claim([id(1)], T0 + MIN);
    // The server wrote it and the answer was lost: the record waits again, under its own id,
    // while a pull may bring the entry already.
    await store.release([id(1)]);
    const waiting = await store.records(ME);
    expect(rows(listed(before, waiting, T0 + MIN))).toHaveLength(1);
    expect(listed(after, waiting, T0 + MIN).map((e) => e.state)).toEqual(["sent"]);
    await store.claim([id(1)], T0 + 2 * MIN);
    await store.settle(id(1), []);
    const settled = await store.records(ME);
    expect(listed(before, settled, T0 + 2 * MIN).map((e) => e.state)).toEqual(["sent"]);
    expect(listed(after, settled, T0 + 2 * MIN)).toHaveLength(1);
  });

  it("is only ever the signed-in person's own", async () => {
    // The same phone, a person of each of two companies: the store keeps both outboxes.
    const store = memoryStore();
    await store.append([written(1, "started", T0)]);
    await store.append([{ ...written(2, "started", T0 + MIN), ownerId: OTHER }]);
    const mine = listed(before, await store.records(ME), T0 + HOUR);
    const theirs = listed(before, await store.records(OTHER), T0 + HOUR);
    expect(mine.map((e) => e.id)).toEqual([id(1)]);
    expect(theirs.map((e) => e.id)).toEqual([id(2)]);
  });
});

describe("the order of the day", () => {
  it("is the newest first, and what was refused before all others", () => {
    const data = snapshot({
      events: [pulled(1, "started", T0), pulled(2, "paused", T0 + HOUR)],
      sessions: [session(1, T0, null, { state: "paused" })],
    });
    const records = [
      record(3, "resumed", T0 + 2 * HOUR, "rejected"),
      record(4, "ended", T0 + 3 * HOUR),
    ];
    expect(plain(rows(listed(data, records)))).toEqual([
      "resumed 9:00 AM refused",
      "ended 10:00 AM saved",
      "paused 8:00 AM sent",
      "started 7:00 AM sent",
    ]);
  });

  it("gives a switch its two rows, each with its own job", () => {
    const data = snapshot();
    const on = record(1, "started", T0);
    let next = 2;
    const switched = recordsFor({ action: "switch", jobId: K }, clockState(data, [on]), {
      me: ME,
      now: T0 + HOUR,
      mint: () => id(next++),
      reading: null,
      location: null,
    });
    const list = listed(
      data,
      [
        on,
        ...switched.map((r) =>
          record(
            Number(r.id.slice(-12)),
            r.payload.type,
            r.payload.clientTimestamp.getTime(),
            "pending",
            r.payload.jobId,
          ),
        ),
      ],
      T0 + 2 * HOUR,
    );
    expect(list.map((e) => [e.type, e.jobId])).toEqual([
      ["started", K],
      ["ended", J],
      ["started", J],
    ]);
  });
});

describe("what the office changed", () => {
  it("shows an entry at the last time the office gave it, under its own id", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", T0),
        pulled(5, "started", T0 + 30 * MIN, {
          correctsEventId: id(1),
          serverTimestamp: new Date(T0 + 4 * HOUR),
        }),
        pulled(6, "started", T0 + 15 * MIN, {
          correctsEventId: id(1),
          serverTimestamp: new Date(T0 + 5 * HOUR),
        }),
      ],
      sessions: [session(1, T0 + 15 * MIN, null)],
    });
    // The phone still holds the entry as it was sent.
    const list = listed(data, [record(1, "started", T0, "settled")]);
    expect(plain(rows(list))).toEqual(["started 7:15 AM sent"]);
    expect(list[0]!.id).toBe(id(1));
  });

  it("gives an entry the job its session has", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", T0),
        pulled(5, "started", T0, {
          jobId: K,
          correctsEventId: id(1),
          serverTimestamp: new Date(T0 + 4 * HOUR),
        }),
        pulled(2, "ended", T0 + HOUR),
      ],
      sessions: [session(1, T0, T0 + HOUR, { jobId: K })],
    });
    expect(listed(data, []).map((e) => e.jobId)).toEqual([K, K]);
  });

  it("lets a refused entry go once the office has dealt with it", () => {
    const refused = { ...record(1, "started", T0, "rejected"), refusedAt: T0 + MIN };
    expect(rows(listed(snapshot(), [refused]))).toHaveLength(1);
    // The hours it added for that day, received an hour later.
    const added = { flags: ["corrected" as const], serverTimestamp: new Date(T0 + HOUR) };
    const data = snapshot({
      events: [pulled(7, "started", T0, added), pulled(8, "ended", T0 + HOUR, added)],
      sessions: [session(7, T0, T0 + HOUR)],
    });
    expect(listed(data, [refused]).map((e) => e.id)).toEqual([id(8), id(7)]);
  });

  it("leaves out every entry of a voided session, and none of the next", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", T0),
        pulled(2, "paused", T0 + 10 * MIN),
        pulled(3, "resumed", T0 + 20 * MIN),
        // The next one began at the instant this one ended.
        pulled(4, "ended", T0 + HOUR),
        pulled(7, "started", T0 + HOUR),
        pulled(9, "voided", T0, { voidsEventId: id(1) }),
      ],
      sessions: [
        session(1, T0, T0 + HOUR, { voided: true }),
        session(7, T0 + HOUR, null),
      ],
    });
    expect(plain(rows(listed(data, [])))).toEqual(["started 8:00 AM sent"]);
  });
});

describe("which day an entry is of", () => {
  const yesterday = T0 - 24 * HOUR;

  it("leaves out an earlier day's, but for those of the session still open", () => {
    const data = snapshot({
      events: [
        pulled(1, "started", yesterday - 5 * HOUR),
        pulled(2, "ended", yesterday - HOUR),
        pulled(3, "started", yesterday),
        pulled(4, "paused", yesterday + HOUR),
        pulled(5, "resumed", T0 + HOUR),
      ],
      sessions: [
        session(1, yesterday - 5 * HOUR, yesterday - HOUR, { workDate: "2026-11-15" }),
        session(3, yesterday, null, { workDate: "2026-11-15" }),
      ],
    });
    const list = listed(data, []);
    expect(list.map((e) => [e.id, e.day])).toEqual([
      [id(5), "2026-11-16"],
      [id(4), "2026-11-15"],
      [id(3), "2026-11-15"],
    ]);
    // Clocked out now, today's alone are left.
    const out = listed(data, [record(6, "ended", T0 + 2 * HOUR)]);
    expect(out.map((e) => e.id)).toEqual([id(6), id(5)]);
  });

  it("turns with the company's midnight, not the phone's", () => {
    // 11:30 PM of the 16th in New York is the 17th in UTC.
    const late = Date.UTC(2026, 10, 17, 4, 30, 0);
    const records = [
      record(1, "started", late - HOUR, "settled"),
      record(2, "ended", late, "settled"),
    ];
    expect(listed(snapshot(), records, late + MIN)).toHaveLength(2);
    expect(listed(snapshot(), records, late + HOUR)).toHaveLength(0);
  });

  it("agrees with the entries sheet on a phone whose clock is wrong", () => {
    // The clock was a day ahead at the tap and has been set right since: the entry is not
    // lost from the list, and its time and day are the ones the sheet gives.
    const ahead = record(1, "started", T0 + 26 * HOUR, "rejected");
    const [row] = listed(snapshot(), [ahead], T0 + 2 * HOUR);
    expect(row).toMatchObject({ state: "refused", day: "2026-11-17" });
    const [, , time] = entryWhen(ahead, ZONE, "en", en.entry);
    expect(timeOfDay(row!.at, ZONE, "en")).toBe(time);
  });
});

describe("the entry the clock's line is about", () => {
  const data = snapshot({
    events: [pulled(1, "started", T0)],
    sessions: [session(1, T0, null)],
  });

  it("is the clock-in, or the running break's start", () => {
    const at = (records: OutboxRecord[]) => {
      const clock = clockState(data, records);
      return clockEntry(listed(data, records), clock)?.id ?? null;
    };
    expect(at([])).toBe(id(1));
    const first = [record(2, "paused", T0 + HOUR), record(3, "resumed", T0 + 2 * HOUR)];
    expect(at(first)).toBe(id(1));
    expect(at([...first, record(4, "paused", T0 + 3 * HOUR)])).toBe(id(4));
    expect(at([record(2, "ended", T0 + HOUR)])).toBeNull();
  });
});

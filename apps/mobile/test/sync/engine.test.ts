// The sync cycle under failure (dropped responses, duplicate pushes, a backlog).
// The server here is a stand-in that keeps what it accepted by
// id, as the real one does, and can be told to lose a response, stop part-way, refuse a
// record or change the service's state.
import {
  MAX_PUSH_RECORDS,
  type PullOutput,
  type ServiceState,
} from "@trader/api/contract";
import superjson from "superjson";
import { describe, expect, it } from "vitest";

import { createMinter } from "../../src/ids";
import { recordsFor } from "../../src/sync/clock";
import {
  answersOf,
  askedInFront,
  createSyncer,
  endedWell,
  READING_KEY,
  readSnapshot,
  RECENT_MS,
  runCycle,
  SNAPSHOT_KEY,
  SNAPSHOT_SHAPE,
} from "../../src/sync/engine";
import { checkedStands, chipWord, waiting } from "../../src/sync/today";
import type { PushAnswer, Transport } from "../../src/sync/types";
import { memoryStore } from "../memory-store";

const ME = "01900000-0000-7000-8000-000000000001";
const JOB = "01900000-0000-7000-8000-00000000000a";
const T0 = Date.UTC(2026, 10, 16, 12, 0, 0);

function server() {
  const accepted = new Map<string, number>();
  const s = {
    accepted,
    pushes: [] as string[][],
    state: "normal" as ServiceState,
    statusDown: false,
    pullDown: false,
    // The flags the server judged for an id, written with the entry.
    flagged: new Map<string, PullOutput["events"][number]["flags"]>(),
    // What the office has set for the clock by notification, as the next pull answers it.
    offered: false,
    // Applied to the next push only.
    dropResponse: false,
    failBefore: false,
    answerOnly: null as number | null,
    refuse: new Map<string, string>(),
    // The server's own clock, as a push's answer gives it.
    now: T0,
    // Ids the pull no longer shows: older than its window.
    beyondWindow: new Set<string>(),
    // An answer this build does not know, for these ids.
    unknownResult: new Set<string>(),
    // Whom the pull answers for: whoever the token names.
    me: ME,
    // A call that never answers.
    hang: null as "status" | "push" | "pull" | null,
    transport: null as unknown as Transport,
  };
  const snapshot = (): PullOutput => ({
    serverNow: new Date(T0),
    me: { id: s.me, role: "worker", name: "Luis" },
    company: { name: "Co", timezone: "America/New_York", phone: null },
    scheduleEnforced: false,
    locationStamps: true,
    arrivalOffer: s.offered,
    shifts: [],
    jobs: [],
    sessions: [],
    events: [...accepted.keys()]
      .filter((id) => !s.beyondWindow.has(id))
      .map((id) => ({
        id,
        type: "started",
        jobId: JOB,
        clientTimestamp: new Date(T0),
        serverTimestamp: new Date(T0),
        clockSkewed: false,
        correctsEventId: null,
        voidsEventId: null,
        flags: s.flagged.get(id) ?? [],
      })),
  });
  const never = <T>() => new Promise<T>(() => undefined);
  s.transport = {
    status: () =>
      s.hang === "status"
        ? never()
        : s.statusDown
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(s.state),
    push: ({ records }) => {
      s.pushes.push(records.map((r) => r.id));
      if (s.hang === "push") return never();
      if (s.failBefore) {
        s.failBefore = false;
        return Promise.reject(new Error("no route"));
      }
      const taken = s.answerOnly === null ? records : records.slice(0, s.answerOnly);
      s.answerOnly = null;
      const results: PushAnswer[] = taken.map((r) => {
        const code = s.refuse.get(r.id);
        if (code !== undefined) return { id: r.id, result: "rejected", code };
        if (s.unknownResult.has(r.id)) {
          return { id: r.id, result: "parked", flags: [] } as unknown as PushAnswer;
        }
        const seen = accepted.has(r.id);
        accepted.set(r.id, (accepted.get(r.id) ?? 0) + 1);
        return {
          id: r.id,
          result: seen ? "duplicate" : "accepted",
          flags: s.flagged.get(r.id) ?? [],
        };
      });
      if (s.dropResponse) {
        s.dropResponse = false;
        return Promise.reject(new Error("response lost"));
      }
      return Promise.resolve({ serverNow: new Date(s.now), clockSkewMs: 0, results });
    },
    pull: () =>
      s.hang === "pull"
        ? never()
        : s.pullDown
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(snapshot()),
  };
  return s;
}

async function phone() {
  const store = memoryStore();
  const srv = server();
  let clock = T0;
  const now = () => clock;
  const mint = createMinter((n) => new Uint8Array(n).fill(7));
  // The first cycle of a sign-in: nothing to push, the pull says who this is.
  let session = new AbortController();
  await runCycle(store, srv.transport, now, session.signal);
  // What the phone is told as the server answers for what a cycle sent: how many it refused.
  const told: number[] = [];
  const capture = async (count: number) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i += 1) {
      clock += 1000;
      const records = recordsFor(
        { action: "start", jobId: JOB },
        { status: "off" },
        { me: ME, now: clock, reading: null, location: null, mint },
      );
      await store.append(records);
      ids.push(...records.map((r) => r.id));
    }
    return ids;
  };
  return {
    store,
    srv,
    now,
    capture,
    advance: (ms: number) => (clock += ms),
    told,
    cycle: (deadlineMs = 50) =>
      runCycle(
        store,
        srv.transport,
        now,
        session.signal,
        undefined,
        deadlineMs,
        (refused) => told.push(refused),
      ),
    // As session.tsx does: the session ends first, then the snapshot goes.
    signOut: () => {
      session.abort();
      return store.write(SNAPSHOT_KEY, null);
    },
    signIn: (who: string) => {
      session = new AbortController();
      srv.me = who;
    },
    standing: (id: string) => store.rows.find((r) => r.id === id)?.standing,
  };
}

describe("a cycle", () => {
  it("pushes oldest first, settles what the server took, then pulls", async () => {
    const p = await phone();
    const ids = await p.capture(3);
    const result = await p.cycle();
    expect(result).toMatchObject({
      outcome: "synced",
      settled: 3,
      drained: true,
      pulled: true,
    });
    expect(p.srv.pushes).toEqual([ids]);
    // The pull showed them, so the phone's copies are gone.
    expect(p.store.rows).toEqual([]);
    expect((await readSnapshot(p.store))?.data.events.map((e) => e.id)).toEqual(ids);
  });

  it("leaves one row on the server and one settled record when a response is lost", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.dropResponse = true;
    p.srv.pullDown = true;
    expect(await p.cycle()).toMatchObject({
      outcome: "synced",
      settled: 0,
      drained: false,
    });
    expect(p.standing(id!)).toBe("pending");
    expect(p.srv.accepted.get(id!)).toBe(1);

    const again = await p.cycle();
    expect(again).toMatchObject({ settled: 1, rejected: 0, drained: true });
    // Sent twice under one id; the second answer was `duplicate`, which settles.
    expect(p.srv.pushes).toEqual([[id], [id]]);
    expect(p.srv.accepted.size).toBe(1);
    expect(p.standing(id!)).toBe("settled");
  });

  it("retries a record the answer left out, under the same id", async () => {
    const p = await phone();
    const ids = await p.capture(3);
    p.srv.answerOnly = 1;
    p.srv.pullDown = true;
    expect(await p.cycle()).toMatchObject({ settled: 1, drained: false });
    expect(ids.map(p.standing)).toEqual(["settled", "pending", "pending"]);
    await p.cycle();
    expect(p.srv.pushes).toEqual([ids, ids.slice(1)]);
    expect(ids.map(p.standing)).toEqual(["settled", "settled", "settled"]);
  });

  it("keeps a rejected record, says why, and never sends it again", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    p.srv.refuse.set(ids[0]!, "time_in_future");
    expect(await p.cycle()).toMatchObject({ settled: 1, rejected: 1, drained: true });
    const kept = p.store.rows.find((r) => r.id === ids[0]);
    expect(kept).toMatchObject({ standing: "rejected", code: "time_in_future" });
    await p.cycle();
    await p.cycle();
    expect(p.srv.pushes).toEqual([ids]);
    expect(p.store.rows.map((r) => r.id)).toEqual([ids[0]]);
  });

  // An office entry answers a refusal only when the server received it after: the two times
  // are compared, so both are the server's (today.ts).
  it("keeps the server's own time with a refusal, whatever the phone's clock says", async () => {
    const p = await phone();
    const [refused, taken] = await p.capture(2);
    p.srv.refuse.set(refused!, "no_open_session");
    p.srv.pullDown = true;
    p.srv.now = T0 + 90_000;
    // The phone's clock runs an hour ahead.
    p.advance(60 * 60_000);
    await p.cycle();
    const kept = (id: string) => p.store.rows.find((r) => r.id === id)?.refusedAt;
    expect(kept(refused!)).toBe(T0 + 90_000);
    expect(kept(taken!)).toBeNull();
    // Never sent again, so never moved by a later push.
    await p.capture(1);
    p.srv.now = T0 + 600_000;
    await p.cycle();
    expect(kept(refused!)).toBe(T0 + 90_000);
  });

  it("keeps the later time when the first refusal's answer was lost", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.refuse.set(id!, "no_open_session");
    p.srv.now = T0 + 90_000;
    p.srv.dropResponse = true;
    await p.cycle();
    expect(p.standing(id!)).toBe("pending");
    // Judged again when it is sent again: what the office wrote in between came before.
    p.srv.now = T0 + 600_000;
    await p.cycle();
    expect(p.store.rows).toMatchObject([
      { id, standing: "rejected", refusedAt: T0 + 600_000 },
    ]);
  });

  it("tells of a refusal once, as its answer is heard, through a lost answer and a resend", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.refuse.set(id!, "not_scheduled");
    // The answer is lost: nothing is known yet, so nothing is felt or said.
    p.srv.dropResponse = true;
    await p.cycle();
    expect(p.told).toEqual([]);
    expect(p.standing(id!)).toBe("pending");
    // Sent again under the same id, refused: said now, once.
    await p.cycle();
    expect(p.told).toEqual([1]);
    // The cycles after it send nothing and say nothing.
    await p.cycle();
    p.srv.statusDown = true;
    await p.cycle();
    p.srv.statusDown = false;
    expect(p.told).toEqual([1]);
    const [second] = await p.capture(1);
    p.srv.refuse.set(second!, "not_scheduled");
    await p.cycle();
    expect(p.told).toEqual([1, 1]);
  });

  // The failure: the admin turns the clock by notification off, and the pull that would say
  // so never answers. The phone keeps the last setting it was told, in either direction,
  // and takes the new one with the next pull that does answer.
  it("a pull whose answer is dropped keeps the last known setting of the clock by notification", async () => {
    const p = await phone();
    p.srv.offered = true;
    await p.cycle();
    expect((await readSnapshot(p.store))?.data.arrivalOffer).toBe(true);
    p.srv.offered = false;
    p.srv.pullDown = true;
    expect(await p.cycle()).toMatchObject({ pulled: false });
    expect((await readSnapshot(p.store))?.data.arrivalOffer).toBe(true);
    p.srv.pullDown = false;
    p.srv.hang = "pull";
    await p.cycle();
    expect((await readSnapshot(p.store))?.data.arrivalOffer).toBe(true);
    p.srv.hang = null;
    await p.cycle();
    expect((await readSnapshot(p.store))?.data.arrivalOffer).toBe(false);
  });

  it("throws a snapshot with no shape away and pulls again, and reads the shape before with the clock by notification off", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    await p.cycle();
    const fresh = await readSnapshot(p.store);
    expect(fresh).toMatchObject({ shape: SNAPSHOT_SHAPE });
    expect(fresh?.data.events.map((e) => e.id)).toEqual([id]);
    // Stored with no shape: thrown away, gone from the store, and the next cycle pulls
    // before it pushes, to learn whose records to send.
    const { shape: _shape, ...shapeless } = fresh!;
    await p.store.write(SNAPSHOT_KEY, superjson.stringify(shapeless));
    expect(await readSnapshot(p.store)).toBeNull();
    expect(await p.store.read(SNAPSHOT_KEY)).toBeNull();
    await p.store.write(SNAPSHOT_KEY, superjson.stringify(shapeless));
    const [next] = await p.capture(1);
    let order: string[] = [];
    const { push, pull } = p.srv.transport;
    p.srv.transport.pull = () => ((order = [...order, "pull"]), pull());
    p.srv.transport.push = (input) => ((order = [...order, "push"]), push(input));
    expect(await p.cycle()).toMatchObject({
      outcome: "synced",
      settled: 1,
      pulled: true,
    });
    expect(order).toEqual(["pull", "push", "pull"]);
    expect(p.srv.accepted.has(next!)).toBe(true);
    expect(await readSnapshot(p.store)).toMatchObject({
      shape: SNAPSHOT_SHAPE,
      pulledAt: p.now(),
    });
    for (const stored of [
      superjson.stringify({ ...fresh, shape: SNAPSHOT_SHAPE + 1 }),
      superjson.stringify({ ...fresh, shape: 0 }),
      superjson.stringify(null),
      "not json at all",
    ]) {
      await p.store.write(SNAPSHOT_KEY, stored);
      expect(await readSnapshot(p.store)).toBeNull();
      // Gone from the store too, so every later read agrees.
      expect(await p.store.read(SNAPSHOT_KEY)).toBeNull();
      await p.cycle();
      expect(await readSnapshot(p.store)).toMatchObject({ shape: SNAPSHOT_SHAPE });
    }
    // The shape before this one answered nothing of the clock by notification: it is read
    // with it off, so a phone that updates keeps its jobs to clock in to until its first pull.
    expect(SNAPSHOT_SHAPE).toBe(2);
    const { arrivalOffer: _none, ...before } = fresh!.data;
    await p.store.write(
      SNAPSHOT_KEY,
      superjson.stringify({ shape: 1, pulledAt: fresh!.pulledAt, data: before }),
    );
    expect(await readSnapshot(p.store)).toMatchObject({
      shape: SNAPSHOT_SHAPE,
      pulledAt: fresh!.pulledAt,
      data: { arrivalOffer: false, me: { id: ME } },
    });
  });

  // The failure: a settled record the pull no longer shows (older than its window) is never
  // pruned, and is replayed into the clock.
  it("prunes every settled record once a pull has succeeded, shown or not", async () => {
    const p = await phone();
    const [old, recent] = await p.capture(2);
    p.srv.pullDown = true;
    await p.cycle();
    expect([old, recent].map((id) => p.standing(id!))).toEqual(["settled", "settled"]);
    p.srv.pullDown = false;
    p.srv.beyondWindow.add(old!);
    await p.cycle();
    expect(p.store.rows).toEqual([]);
  });

  it("keeps a record whose answer this build does not know pending, under the same id", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.unknownResult.add(id!);
    expect(await p.cycle()).toMatchObject({ settled: 0, rejected: 0, drained: false });
    expect(p.standing(id!)).toBe("pending");
    p.srv.unknownResult.clear();
    expect(await p.cycle()).toMatchObject({ settled: 1, drained: true });
  });

  it("drops a flagged record like any other once the snapshot shows it, flags and all", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.flagged.set(id!, ["offline", "unscheduled"]);
    // Acknowledged but not yet pulled: the phone's copy holds why it was flagged.
    p.srv.pullDown = true;
    await p.cycle();
    expect(p.store.rows).toMatchObject([
      { id, standing: "settled", flags: ["offline", "unscheduled"] },
    ]);
    // Pulled: the copy goes and the snapshot says the flags.
    p.srv.pullDown = false;
    await p.cycle();
    expect(p.srv.pushes).toEqual([[id]]);
    expect(p.store.rows).toEqual([]);
    expect((await readSnapshot(p.store))?.data.events).toMatchObject([
      { id, flags: ["offline", "unscheduled"] },
    ]);
  });

  it("marks nothing rejected or lost when the network fails", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    p.srv.statusDown = true;
    expect(await p.cycle()).toEqual({ outcome: "unreachable" });
    expect(p.srv.pushes).toEqual([]);
    p.srv.statusDown = false;
    p.srv.failBefore = true;
    expect(await p.cycle()).toMatchObject({
      outcome: "synced",
      settled: 0,
      drained: false,
    });
    expect(ids.map(p.standing)).toEqual(["pending", "pending"]);
    expect(await p.cycle()).toMatchObject({ settled: 2, drained: true });
  });

  it("sends a backlog larger than one batch in order, once each", async () => {
    const p = await phone();
    const ids = await p.capture(2 * MAX_PUSH_RECORDS + 30);
    expect(await p.cycle()).toMatchObject({ settled: ids.length, drained: true });
    expect(p.srv.pushes.map((b) => b.length)).toEqual([
      MAX_PUSH_RECORDS,
      MAX_PUSH_RECORDS,
      30,
    ]);
    expect(p.srv.pushes.flat()).toEqual(ids);
    expect([...p.srv.accepted.values()].every((n) => n === 1)).toBe(true);
  });

  // The failure: the app is killed while a clock-in is in the air, and the next cycle sends
  // the clock-out alone, which the server refuses for good.
  it("sends a record left syncing by an earlier process first, before any made after it", async () => {
    const p = await phone();
    const [first] = await p.capture(1);
    await p.store.claim([first!], p.now());
    const [second] = await p.capture(1);
    expect(await p.cycle()).toMatchObject({ settled: 2, drained: true });
    expect(p.srv.pushes).toEqual([[first, second]]);
  });

  // The failure: a record another cycle is sending now is taken for one left behind, and is
  // sent twice at once.
  it("never overlaps another on the same store: what one is sending the other does not send", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    const [one, two] = await Promise.all([p.cycle(), p.cycle()]);
    expect(one).toMatchObject({ settled: 2 });
    expect(two).toMatchObject({ settled: 0, drained: true });
    expect(p.srv.pushes).toEqual([ids]);
  });

  it("sends only the signed-in person's records", async () => {
    const p = await phone();
    const [mine] = await p.capture(1);
    await p.store.append([
      {
        id: "01900000-0000-7000-8000-0000000000ff",
        ownerId: "01900000-0000-7000-8000-000000000002",
        payload: p.store.rows[0]!.payload,
      },
    ]);
    await p.cycle();
    expect(p.srv.pushes).toEqual([[mine]]);
    expect(p.standing("01900000-0000-7000-8000-0000000000ff")).toBe("pending");
  });
});

describe("the first cycle after a sign-in", () => {
  it("pulls to learn who this is, then sends what that person left on the phone", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    // Signed out and in again: the snapshot is gone, the outbox is not.
    await p.store.write("snapshot", null);
    expect(await p.cycle()).toMatchObject({ settled: 2, drained: true, pulled: true });
    expect(p.srv.pushes).toEqual([ids]);
  });

  it("sends nothing while it cannot learn who this is", async () => {
    const p = await phone();
    await p.capture(1);
    await p.store.write("snapshot", null);
    p.srv.pullDown = true;
    expect(await p.cycle()).toMatchObject({ settled: 0, pulled: false });
    expect(p.srv.pushes).toEqual([]);
  });
});

// The failure: a cycle of the person who signed out lands late, puts their snapshot back,
// and the next person's cycle sends their records with its own token, refused for good.
describe("a session that ends while a call is in the air", () => {
  const OTHER = "01900000-0000-7000-8000-000000000002";
  // Holds the next call of one kind until it is let go, answered as it would have been.
  function hold(p: Awaited<ReturnType<typeof phone>>, stage: "status" | "push" | "pull") {
    const transport = p.srv.transport as unknown as Record<
      string,
      (input: unknown) => Promise<unknown>
    >;
    const real = transport[stage]!;
    let go: () => void = () => undefined;
    const gate = new Promise<void>((done) => (go = done));
    const reached = new Promise<void>((there) => {
      transport[stage] = async (input) => {
        transport[stage] = real;
        there();
        const answer = await real(input);
        await gate;
        return answer;
      };
    });
    return { reached, go: () => go() };
  }

  it("a pull: the old snapshot never comes back, and the next person sends nothing of theirs", async () => {
    const p = await phone();
    p.srv.statusDown = true;
    const ids = await p.capture(2);
    await p.cycle();
    p.srv.statusDown = false;
    p.srv.state = "read_only";
    const pull = hold(p, "pull");
    const late = p.cycle(60_000);
    await pull.reached;
    await p.signOut();
    pull.go();
    expect(await late).toEqual({ outcome: "ended" });
    expect(await readSnapshot(p.store)).toBeNull();

    p.srv.state = "normal";
    p.signIn(OTHER);
    expect(await p.cycle()).toMatchObject({ outcome: "synced", settled: 0 });
    expect((await readSnapshot(p.store))?.data.me.id).toBe(OTHER);
    expect(p.srv.pushes).toEqual([]);
    expect(ids.map(p.standing)).toEqual(["pending", "pending"]);

    // They sign in again, and what they left goes.
    await p.signOut();
    p.signIn(ME);
    expect(await p.cycle()).toMatchObject({ settled: 2, drained: true });
    expect(p.srv.pushes).toEqual([ids]);
  });

  it("a push: its answer marks nothing, and the records go again when their person returns", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    p.srv.refuse.set(ids[1]!, "not_scheduled");
    const push = hold(p, "push");
    const late = p.cycle(60_000);
    await push.reached;
    await p.signOut();
    push.go();
    expect(await late).toEqual({ outcome: "ended" });
    expect(ids.map(p.standing)).toEqual(["syncing", "syncing"]);
    expect(await readSnapshot(p.store)).toBeNull();

    p.signIn(OTHER);
    await p.cycle();
    expect(p.srv.pushes).toEqual([ids]);
    expect(ids.map(p.standing)).toEqual(["pending", "pending"]);

    await p.signOut();
    p.signIn(ME);
    // The first was written before the session ended: its resend answers `duplicate`.
    expect(await p.cycle()).toMatchObject({ settled: 1, rejected: 1, drained: true });
    expect(p.srv.pushes).toEqual([ids, ids]);
    expect(p.srv.accepted.size).toBe(1);
  });

  it("before a push: nothing is sent", async () => {
    const p = await phone();
    const ids = await p.capture(1);
    const status = hold(p, "status");
    const late = p.cycle(60_000);
    await status.reached;
    await p.signOut();
    status.go();
    expect(await late).toEqual({ outcome: "ended" });
    expect(p.srv.pushes).toEqual([]);
    expect(ids.map(p.standing)).toEqual(["pending"]);
  });

  it("a call that never answers: the next person's cycle does not wait for its deadline", async () => {
    const p = await phone();
    await p.capture(1);
    const push = hold(p, "push");
    const late = p.cycle(60_000);
    await push.reached;
    await p.signOut();
    p.signIn(OTHER);
    expect(await p.cycle()).toMatchObject({ outcome: "synced", pulled: true });
    expect(await late).toEqual({ outcome: "ended" });
  });
});

describe("the service's state", () => {
  it.each(["paused", "update_required"] as const)(
    "holds everything under %s and delivers every record once after it",
    async (state) => {
      const p = await phone();
      const ids = await p.capture(3);
      p.srv.answerOnly = 1;
      p.srv.pullDown = true;
      await p.cycle();
      p.srv.pullDown = false;
      const before = (await readSnapshot(p.store))?.pulledAt;

      p.srv.state = state;
      expect(await p.cycle()).toEqual({ outcome: "held", state });
      expect(await p.cycle()).toEqual({ outcome: "held", state });
      expect(p.srv.pushes).toHaveLength(1);
      expect(ids.map(p.standing)).toEqual(["settled", "pending", "pending"]);
      expect((await readSnapshot(p.store))?.pulledAt).toBe(before);

      p.srv.state = "normal";
      expect(await p.cycle()).toMatchObject({ settled: 2, rejected: 0, drained: true });
      expect([...p.srv.accepted.values()]).toEqual([1, 1, 1]);
    },
  );

  // The failure: under a hold, a phone with no snapshot has nothing to clock in to.
  it.each(["paused", "update_required"] as const)(
    "pulls once under %s when it has no snapshot, and sends nothing",
    async (state) => {
      const p = await phone();
      const ids = await p.capture(1);
      await p.store.write(SNAPSHOT_KEY, null);
      p.srv.state = state;
      expect(await p.cycle()).toEqual({ outcome: "held", state });
      expect(await readSnapshot(p.store)).not.toBeNull();
      expect(p.srv.pushes).toEqual([]);
      expect(ids.map(p.standing)).toEqual(["pending"]);
    },
  );

  it("pulls and keeps the outbox under read_only", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    p.srv.state = "read_only";
    expect(await p.cycle()).toMatchObject({
      outcome: "synced",
      state: "read_only",
      settled: 0,
      drained: false,
      pulled: true,
    });
    expect(p.srv.pushes).toEqual([]);
    expect(ids.map(p.standing)).toEqual(["pending", "pending"]);
    p.srv.state = "normal";
    expect(await p.cycle()).toMatchObject({ settled: 2, drained: true });
  });
});

describe("the reachability reading", () => {
  it("is the last time the API answered, and is not moved by a failure", async () => {
    const p = await phone();
    expect(p.store.kv.get(READING_KEY)).toBe(String(T0));
    p.advance(5000);
    p.srv.statusDown = true;
    await p.cycle();
    expect(p.store.kv.get(READING_KEY)).toBe(String(T0));
    p.srv.statusDown = false;
    await p.cycle();
    expect(p.store.kv.get(READING_KEY)).toBe(String(T0 + 5000));
  });
});

describe("coalesced triggers", () => {
  it("never runs two cycles at once, and one more after any number of requests", async () => {
    let active = 0;
    let most = 0;
    let runs = 0;
    const gates: (() => void)[] = [];
    const request = createSyncer(async () => {
      active += 1;
      most = Math.max(most, active);
      runs += 1;
      const mine = runs;
      await new Promise<void>((done) => gates.push(done));
      active -= 1;
      return mine;
    });
    const first = request();
    const second = request();
    const third = request();
    const fourth = request();
    expect(second).toBe(third);
    expect(third).toBe(fourth);
    gates.shift()!();
    expect(await first).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    gates.shift()!();
    // A caller that asked mid-cycle is answered by the cycle that began after it asked.
    expect(await fourth).toBe(2);
    expect({ runs, most }).toEqual({ runs: 2, most: 1 });
    const later = request();
    gates.shift()!();
    expect(await later).toBe(3);
  });

  it("runs again after a cycle that threw", async () => {
    let n = 0;
    const request = createSyncer(() => {
      n += 1;
      return n === 1 ? Promise.reject(new Error("boom")) : Promise.resolve(n);
    });
    await expect(request()).rejects.toThrow("boom");
    expect(await request()).toBe(2);
  });
});

// An iPhone relaunches the whole app in the background for a region event: the screens mount
// and ask for a cycle, which would call the server at the moment of arrival. The asks that
// only mean "it may be time" run only while the app is in front.
describe("asks while the app is not in front", () => {
  function counted(state: { front: boolean }) {
    let runs = 0;
    const request = askedInFront(
      createSyncer(() => {
        runs += 1;
        return Promise.resolve(runs);
      }),
      () => state.front,
    );
    return { request, runs: () => runs };
  }

  it("mounted in the background: no cycle for the open, the timer or the network's return", async () => {
    const state = { front: false };
    const { request, runs } = counted(state);
    await request("open");
    await request("timer");
    await request("reconnect");
    await request("forward");
    expect(runs()).toBe(0);
  });

  it("coming forward: one cycle", async () => {
    const state = { front: false };
    const { request, runs } = counted(state);
    await request("open");
    state.front = true;
    await request("forward");
    expect(runs()).toBe(1);
  });

  it("a saved tap or a person's own ask: a cycle wherever the app is", async () => {
    const state = { front: false };
    const { request, runs } = counted(state);
    await request("tap");
    await request("asked");
    expect(runs()).toBe(2);
  });
});

// Opening the app asked twice (its mount and its coming forward), so status and pull ran
// twice back to back. A cycle that ended well under RECENT_MS ago answers the asks that
// only mean "it may be time"; a tap, a person's own ask and an unfinished cycle never wait.
describe("a cycle that just ended", () => {
  async function synced() {
    const p = await phone();
    let runs = 0;
    const request = createSyncer(
      () => {
        runs += 1;
        return p.cycle();
      },
      { now: p.now, endedWell },
    );
    return { p, request, runs: () => runs };
  }

  it("answers the open and the forward that follow it within 5 s with one cycle", async () => {
    const { p, request, runs } = await synced();
    const open = request("open");
    const forward = request("forward");
    await open;
    await forward;
    expect(runs()).toBe(1);
    p.advance(RECENT_MS - 1);
    await request("timer");
    await request("forward");
    expect(runs()).toBe(1);
    p.advance(1);
    await request("forward");
    expect(runs()).toBe(2);
  });

  it("runs a new cycle for an open when the phone's clock has gone back since the last one", async () => {
    const { p, request, runs } = await synced();
    await request("open");
    expect(runs()).toBe(1);
    // A wrong clock set right: an hour back, before the cycle that ended well.
    p.advance(-3_600_000);
    await request("open");
    expect(runs()).toBe(2);
  });

  it("never holds back a tap or a person's own ask", async () => {
    const { p, request, runs } = await synced();
    await request("open");
    const ids = await p.capture(1);
    expect(p.now() - T0).toBeLessThan(RECENT_MS);
    await request("tap");
    expect(runs()).toBe(2);
    expect(p.srv.pushes.flat()).toEqual(ids);
    expect(ids.map(p.standing)).toEqual([undefined]);
    await request("asked");
    expect(runs()).toBe(3);
  });

  it("does not hold back a forward queued behind a cycle a tap asked for", async () => {
    const { p, request, runs } = await synced();
    const first = request("open");
    const ids = await p.capture(1);
    const tapped = request("tap");
    const forward = request("forward");
    expect(forward).toBe(tapped);
    await first;
    await tapped;
    expect(runs()).toBe(2);
    expect(ids.map(p.standing)).toEqual([undefined]);
  });

  it("does not hold back the retry after a dropped response; the resend settles as duplicate", async () => {
    const { p, request, runs } = await synced();
    const ids = await p.capture(1);
    p.srv.dropResponse = true;
    expect(await request("tap")).toMatchObject({ drained: false });
    expect(ids.map(p.standing)).toEqual(["pending"]);
    // Within 5 s of that cycle, the app coming forward still sends.
    p.advance(1000);
    expect(await request("forward")).toMatchObject({ settled: 1, drained: true });
    expect(runs()).toBe(2);
    // Sent twice, written once: the second answer was `duplicate`.
    expect(p.srv.pushes).toEqual([ids, ids]);
    expect(p.srv.accepted.get(ids[0]!)).toBe(2);
    expect(ids.map(p.standing)).toEqual([undefined]);
    // Settled, the next ask within 5 s sends nothing again.
    await request("forward");
    expect(runs()).toBe(2);
    expect(p.srv.pushes).toHaveLength(2);
  });

  it("does not hold back the next ask after a cycle that could not reach the server", async () => {
    const { p, request, runs } = await synced();
    p.srv.statusDown = true;
    expect(await request("open")).toEqual({ outcome: "unreachable" });
    p.srv.statusDown = false;
    await request("reconnect");
    expect(runs()).toBe(2);
  });

  it("queues at most one cycle for reconnects that come while one runs", async () => {
    let runs = 0;
    const gates: (() => void)[] = [];
    const request = createSyncer(
      async () => {
        runs += 1;
        await new Promise<void>((done) => gates.push(done));
        return { outcome: "unreachable" } as const;
      },
      { now: () => T0, endedWell },
    );
    const first = request("open");
    const a = request("reconnect");
    const b = request("reconnect");
    expect(a).toBe(b);
    gates.shift()!();
    await first;
    await Promise.resolve();
    await Promise.resolve();
    gates.shift()!();
    await a;
    expect(runs).toBe(2);
  });
});

// The failure: a call that never answers holds the cycle, and every later one behind it,
// for good.
describe("a call that never answers", () => {
  it("is given up at the deadline, as the network failing is, at every stage", async () => {
    const p = await phone();
    const ids = await p.capture(1);
    p.srv.hang = "status";
    expect(await p.cycle()).toEqual({ outcome: "unreachable" });
    p.srv.hang = "push";
    expect(await p.cycle()).toMatchObject({
      outcome: "synced",
      settled: 0,
      drained: false,
    });
    expect(ids.map(p.standing)).toEqual(["pending"]);
    p.srv.hang = "pull";
    expect(await p.cycle()).toMatchObject({ settled: 1, pulled: false });
    p.srv.hang = null;
    expect(await p.cycle()).toMatchObject({ pulled: true, drained: true });
  });

  // The app may be closed long before the pull is given up, and what the phone says of an
  // entry the server has by then (its reminder that it was not sent) must be gone.
  it("does not hold back what the server answered: told, with every entry marked, before the pull is waited for", async () => {
    const p = await phone();
    const ids = await p.capture(2);
    p.srv.refuse.set(ids[0]!, "not_scheduled");
    p.srv.hang = "pull";
    let order: unknown[] = [];
    const { pull } = p.srv.transport;
    p.srv.transport.pull = () => {
      order = [...order, { told: [...p.told], entries: ids.map(p.standing) }];
      return pull();
    };
    // An answer that is lost answers for nothing.
    p.srv.dropResponse = true;
    await p.cycle();
    expect(await p.cycle()).toMatchObject({ settled: 1, rejected: 1, pulled: false });
    // Nothing sent, nothing answered.
    await p.cycle();
    expect(order).toEqual([
      { told: [], entries: ["pending", "pending"] },
      { told: [1], entries: ["rejected", "settled"] },
      { told: [1], entries: ["rejected", "settled"] },
    ]);
  });

  // Told then, a refusal of the person who left would be felt and said on the sign-in screen.
  it("is not told of when its session ends just after the answer, though the entry is marked", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    p.srv.refuse.set(id!, "not_scheduled");
    const { due } = p.store;
    p.store.due = async (...ask) => {
      const next = await due(...ask);
      // Nothing more to send: the answer is in, and the pull has not begun.
      if (next.length === 0) await p.signOut();
      return next;
    };
    expect(await p.cycle()).toEqual({ outcome: "ended" });
    expect(p.standing(id!)).toBe("rejected");
    expect(p.told).toEqual([]);
  });
});

// The chip says Checking… until the first cycle since the app opened, or since this person
// signed in, is over (today.ts, waiting): an end that is not told would leave it there.
describe("the first cycle's end, told however it went", () => {
  // One sign-in's cycles as the provider runs them (provider.tsx), the store and the server
  // as they were before it.
  function signIn(store = memoryStore(), srv = server()) {
    const session = new AbortController();
    let checked = false;
    let syncing = false;
    const words: string[] = [];
    // The word after each turn, as the chip shows it.
    const draw = async () => {
      const data = (await readSnapshot(store))?.data ?? null;
      const where = waiting({
        data,
        records: await store.records(ME),
        last: null,
        skewMs: null,
        syncing,
        refused: false,
        asks: true,
        checked,
      });
      checked = checkedStands(checked, where);
      const word = chipWord(where);
      if (words.at(-1) !== word) words.push(word);
    };
    const request = createSyncer(
      async () => {
        syncing = true;
        await draw();
        try {
          return await runCycle(
            store,
            srv.transport,
            () => T0,
            session.signal,
            undefined,
            50,
            () => void draw(),
          );
        } finally {
          syncing = false;
        }
      },
      { now: () => T0, endedWell },
      () => {
        if (!session.signal.aborted) checked = true;
      },
    );
    return { store, srv, session, request, words, draw, checked: () => checked };
  }
  const tap = async (store: ReturnType<typeof memoryStore>) => {
    const mint = createMinter((n) => new Uint8Array(n).fill(7));
    await store.append(
      recordsFor(
        { action: "start", jobId: JOB },
        { status: "off" },
        { me: ME, now: T0 + 1000, reading: null, location: null, mint },
      ),
    );
  };

  it("by an answer, and not before it", async () => {
    const p = signIn();
    const first = p.request("open");
    await p.draw();
    expect(p.checked()).toBe(false);
    expect(await first).toMatchObject({ outcome: "synced", pulled: true });
    expect(p.checked()).toBe(true);
    await p.draw();
    expect(p.words).toEqual(["checking", "sent"]);
  });

  it("with no connection, a call that never answers, a dropped pull, or sending held", async () => {
    for (const fails of [
      { statusDown: true },
      { hang: "status" },
      { hang: "pull" },
      { pullDown: true },
      { state: "paused" },
      { state: "update_required" },
    ] satisfies Partial<ReturnType<typeof server>>[]) {
      const p = signIn();
      Object.assign(p.srv, fails);
      await p.request("open");
      expect([fails, p.checked()]).toEqual([fails, true]);
    }
  });

  it("by a cycle that throws", async () => {
    const p = signIn();
    p.store.due = () => Promise.reject(new Error("the disk"));
    await expect(p.request("open")).rejects.toThrow("the disk");
    expect(p.checked()).toBe(true);
  });

  it("but not by one whose session ended meanwhile: the next person's word waits for their own", async () => {
    const p = signIn();
    p.srv.hang = "pull";
    const late = p.request("open");
    p.session.abort();
    expect(await late).toEqual({ outcome: "ended" });
    expect(p.checked()).toBe(false);
    p.srv.hang = null;
    const next = signIn(p.store, p.srv);
    await next.draw();
    expect(next.words).toEqual(["checking"]);
    await next.request("open");
    expect(next.checked()).toBe(true);
    expect(p.checked()).toBe(false);
  });

  // The server took the entry, its answer was lost, and the resend is a duplicate: each of it
  // while the app has only just opened.
  it("never comes back once a tap was made, through a lost answer and a duplicate", async () => {
    const p = signIn();
    await p.request("open");
    // Opened again on what the last pull left.
    const again = signIn(p.store, p.srv);
    await again.draw();
    await tap(again.store);
    await again.draw();
    p.srv.dropResponse = true;
    await again.request("tap");
    await again.draw();
    expect(again.words).toEqual(["checking", "saved", "sending", "saved"]);
    await again.request("timer");
    await again.draw();
    expect(again.words).toEqual([
      "checking",
      "saved",
      "sending",
      "saved",
      "sending",
      "sent",
    ]);
    expect([...p.srv.accepted.values()]).toEqual([2]);
  });
});

// The live transport's reading of the server's answer (sync/provider.tsx).
describe("the push's answer as the phone reads it", () => {
  it("reads an acknowledgement only from accepted and duplicate, and passes anything else through", () => {
    expect(
      answersOf([
        { id: "a", kind: "labor_event", result: "accepted", ack: { flags: ["offline"] } },
        { id: "b", kind: "labor_event", result: "duplicate", ack: { flags: [] } },
        { id: "c", kind: "labor_event", result: "rejected", code: "no_open_session" },
        // A newer server's result, with no acknowledgement this build can read.
        { id: "d", kind: "labor_event", result: "parked" },
      ]),
    ).toEqual([
      { id: "a", result: "accepted", flags: ["offline"] },
      { id: "b", result: "duplicate", flags: [] },
      { id: "c", result: "rejected", code: "no_open_session" },
      { id: "d", result: "parked" },
    ]);
  });

  it("acts on one answer per record, an unknown one included", async () => {
    const p = await phone();
    const [id] = await p.capture(1);
    const push = p.srv.transport.push;
    p.srv.transport.push = async (input) => {
      const answer = await push(input);
      // The same id answered twice: unknown first, then accepted.
      return {
        ...answer,
        results: [
          { id: id!, result: "parked" } as unknown as PushAnswer,
          ...answer.results,
        ],
      };
    };
    expect(await p.cycle()).toMatchObject({ settled: 0, drained: false });
    expect(p.standing(id!)).toBe("pending");
  });

  it("drops a stored snapshot no upcast step can read, and pulls again", async () => {
    const p = await phone();
    await p.cycle();
    const fresh = (await readSnapshot(p.store))!;
    await p.store.write(
      SNAPSHOT_KEY,
      superjson.stringify({
        pulledAt: fresh.pulledAt,
        data: { ...fresh.data, shifts: [null] },
      }),
    );
    expect(await readSnapshot(p.store)).toBeNull();
    expect(await p.store.read(SNAPSHOT_KEY)).toBeNull();
  });
});

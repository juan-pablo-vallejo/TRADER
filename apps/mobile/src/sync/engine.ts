// One sync cycle, and the rule that two never run at once.
// A cycle asks the service's state first; then, oldest first, it
// pushes this person's pending records and reads each answer — `accepted` and `duplicate`
// settle a record, `rejected` condemns it for good, and a record the answer leaves out goes
// back to pending under the same id; then it pulls. A call that throws is the network, never
// a verdict: nothing is marked rejected or lost, and the next cycle tries again. Under
// `paused` or `update_required` the outbox is not touched at all; under `read_only` it is
// kept and only the pull runs. A cycle belongs to the session it began under: once that has
// ended it sends nothing, writes no snapshot and marks no record.
import {
  CALL_DEADLINE_MS,
  MAX_PUSH_RECORDS,
  type ServiceState,
} from "@trader/api/contract";
import superjson from "superjson";

import type { PushAnswer, Snapshot, Store, Transport } from "./types";

// A call that has not answered by the contract's deadline is given up, as one the network
// failed is: one that never answered held this cycle, and every cycle queued behind it.
export { CALL_DEADLINE_MS };

// The deadline's own error has a name of its own, NoAnswer, which the error report reads
// as no connection (sync/failures.ts): the timer also fires as a suspended app wakes,
// whatever the server did. A session that ends gives the call up at once, and one that has
// ended makes none.
const within = <T>(call: () => Promise<T>, ms: number, ended: AbortSignal): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const over = () => {
      done();
      reject(new Error("the session has ended"));
    };
    if (ended.aborted) {
      reject(new Error("the session has ended"));
      return;
    }
    const timer = setTimeout(() => {
      done();
      reject(Object.assign(new Error(`no answer in ${ms} ms`), { name: "NoAnswer" }));
    }, ms);
    const done = () => {
      clearTimeout(timer);
      ended.removeEventListener("abort", over);
    };
    ended.addEventListener("abort", over);
    call().then(
      (value) => {
        done();
        resolve(value);
      },
      (error: unknown) => {
        done();
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

// The server takes at most this many records in a push (its MAX_RECORDS).
const BATCH = MAX_PUSH_RECORDS;

export const SNAPSHOT_KEY = "snapshot";
// The pull's shape as this build reads it. A snapshot of any other shape, one stored with
// none and one that is not a snapshot at all, is thrown away and pulled again; the outbox
// is another table and is not touched, so nothing captured is lost. A change to what a pull
// answers (packages/api, contract/pull.ts) raises it, with a step that reads the shape
// before as this one, so a phone that updates overnight keeps its jobs to clock in to until
// its first pull.
//
// 2: `arrivalOffer`, whether the office has the clock by notification on for the person. A
// shape 1 snapshot is read with it off, which is what every pull answered before an admin
// could turn it on.
export const SNAPSHOT_SHAPE = 2;

export const READING_KEY = "reachability";

export type CycleResult =
  | { outcome: "unreachable" }
  // The session it began under ended first: it says nothing of the one after.
  | { outcome: "ended" }
  | { outcome: "held"; state: Extract<ServiceState, "paused" | "update_required"> }
  | {
      outcome: "synced";
      state: Extract<ServiceState, "normal" | "read_only">;
      settled: number;
      rejected: number;
      // Whether every pending record was answered; false when a push failed part-way.
      drained: boolean;
      pulled: boolean;
      // The server's reading of this phone's clock, when a push returned one.
      clockSkewMs: number | null;
    };

// The server's push results as the cycle reads them. A result this build does not know
// (a newer server's) carries no acknowledgement this build can read: passed through as it
// is, so the cycle leaves its record pending, and never read as one that was accepted.
type ServerResult = {
  id: string;
  kind: string | null;
  result: string;
  code?: string;
  ack?: { flags?: string[] };
};
export const answersOf = (results: readonly ServerResult[]): PushAnswer[] =>
  results.map((r) =>
    r.result === "rejected"
      ? { id: r.id, result: "rejected", code: r.code ?? "" }
      : r.result === "accepted" || r.result === "duplicate"
        ? { id: r.id, result: r.result, flags: r.ack?.flags ?? [] }
        : ({ id: r.id, result: r.result } as unknown as PushAnswer),
  );

export async function readSnapshot(store: Store): Promise<Snapshot | null> {
  const raw = await store.read(SNAPSHOT_KEY);
  if (raw === null) return null;
  let kept: Partial<Snapshot> | null = null;
  try {
    kept = superjson.parse<Partial<Snapshot> | null>(raw);
  } catch {
    // Not a snapshot at all: gone, like one of a shape this build does not read.
  }
  const shape: unknown = kept?.shape;
  if (
    kept === null ||
    typeof kept !== "object" ||
    (shape !== SNAPSHOT_SHAPE && shape !== 1) ||
    typeof kept.pulledAt !== "number" ||
    typeof kept.data !== "object" ||
    kept.data === null
  ) {
    await store.write(SNAPSHOT_KEY, null);
    return null;
  }
  const data = shape === 1 ? { ...kept.data, arrivalOffer: false } : kept.data;
  return { shape: SNAPSHOT_SHAPE, pulledAt: kept.pulledAt, data };
}

type Failed = (stage: "status" | "push" | "pull", error: unknown) => void;

// Cycles on one store run one after another, whoever asks for them: a cycle takes every
// `syncing` record for one left behind, so none may begin while another is sending.
const turns = new WeakMap<Store, Promise<unknown>>();
export function runCycle(
  store: Store,
  transport: Transport,
  now: () => number,
  ended: AbortSignal,
  failed?: Failed,
  deadlineMs?: number,
  replied?: (refused: number) => void,
): Promise<CycleResult> {
  const next = (turns.get(store) ?? Promise.resolve()).then(() =>
    cycle(store, transport, now, ended, failed, deadlineMs, replied),
  );
  turns.set(
    store,
    next.catch(() => undefined),
  );
  return next;
}

async function cycle(
  store: Store,
  transport: Transport,
  now: () => number,
  // Aborted as the session this cycle runs under ends (session.tsx). Read again after every
  // wait, right before what it guards.
  ended: AbortSignal,
  // Told of every call that threw, for the error report (sync/failures.ts). What a cycle
  // does about a thrown call does not depend on it.
  failed: Failed = () => undefined,
  deadlineMs: number = CALL_DEADLINE_MS,
  // Told once the server has answered for what this cycle sent, with how many entries it
  // refused. It does not wait for the pull that follows, which over a weak signal may take
  // long, or not end before the app is closed.
  replied: (refused: number) => void = () => undefined,
): Promise<CycleResult> {
  const over = () => ended.aborted;
  const gone: CycleResult = { outcome: "ended" };
  if (over()) return gone;
  // Left in the air by a cycle that never finished, its app killed or its session ended:
  // sent again under the same id, in its place before what was captured after it.
  await store.reclaim();
  // The last time the API answered at all: what a capture reads to say it was online.
  const reached = () => store.write(READING_KEY, String(now()));

  const pull = async (): Promise<string | null> => {
    try {
      const data = await within(() => transport.pull(), deadlineMs, ended);
      if (over()) return null;
      const snapshot: Snapshot = { shape: SNAPSHOT_SHAPE, pulledAt: now(), data };
      await store.write(SNAPSHOT_KEY, superjson.stringify(snapshot));
      await reached();
      // Every settled record goes once a pull has succeeded: the server has it, and the
      // pull read what was committed after it settled, so the snapshot shows it with its
      // flags, or it is older than the pull's window and no longer the clock's business.
      // Kept, one beyond the window was replayed into the clock for good. Cycles never
      // overlap (runCycle), so no push is settling one while this runs.
      if (over()) return null;
      await store.prune(data.me.id);
      return data.me.id;
    } catch (error) {
      if (!over()) failed("pull", error);
      return null;
    }
  };
  let state: ServiceState;
  try {
    state = await within(() => transport.status(), deadlineMs, ended);
  } catch (error) {
    if (over()) return gone;
    failed("status", error);
    return { outcome: "unreachable" };
  }
  await reached();
  if (state === "paused" || state === "update_required") {
    // Held, the outbox is not touched. A phone with no snapshot still pulls once, so it has
    // its jobs to clock in to: no state stops a capture (packages/api core/status.ts).
    if ((await readSnapshot(store)) === null) await pull();
    return over() ? gone : { outcome: "held", state };
  }

  let settled = 0;
  let rejected = 0;
  let drained = true;
  let clockSkewMs: number | null = null;
  // Whose records to send is what the last pull said, never what a record claims. With no
  // snapshot — the first cycle after a sign-in — a pull comes first to learn it.
  const owner = (await readSnapshot(store))?.data.me.id ?? (await pull());
  while (state === "normal" && owner !== null) {
    const batch = await store.due(owner, BATCH);
    if (batch.length === 0) break;
    const ids = batch.map((r) => r.id);
    if (over()) return gone;
    await store.claim(ids, now());
    let answer: Awaited<ReturnType<Transport["push"]>>;
    try {
      answer = await within(
        () =>
          transport.push({
            deviceNow: new Date(now()),
            records: batch.map((r) => ({
              id: r.id,
              kind: r.kind,
              schemaVersion: r.schemaVersion,
              payload: r.payload,
            })),
          }),
        deadlineMs,
        ended,
      );
    } catch (error) {
      // Left `syncing`: the next cycle reclaims them, and they go when their owner is back.
      if (over()) return gone;
      failed("push", error);
      // The server may have written them; the resend answers `duplicate`.
      await store.release(ids);
      drained = false;
      break;
    }
    await reached();
    clockSkewMs = answer.clockSkewMs;
    const answered = new Set<string>();
    const unknown = new Set<string>();
    for (const result of answer.results) {
      // An answer for a record this push did not send is not ours to act on.
      if (!ids.includes(result.id) || answered.has(result.id)) continue;
      answered.add(result.id);
      if (over()) return gone;
      if (result.result === "rejected") {
        await store.reject(result.id, result.code, answer.serverNow.getTime());
        rejected += 1;
      } else if (result.result === "accepted" || result.result === "duplicate") {
        await store.settle(result.id, result.flags);
        settled += 1;
      } else {
        // An answer a newer server gives that this build does not know: left pending, as
        // if unanswered, and sent again under the same id.
        unknown.add(result.id);
      }
    }
    const omitted = ids.filter((id) => !answered.has(id) || unknown.has(id));
    if (over()) return gone;
    if (omitted.length > 0) await store.release(omitted);
    // The server stopped before the end of the batch: the rest waits for the next cycle,
    // so one that never answers cannot spin this one.
    if (omitted.length > 0) {
      drained = false;
      break;
    }
  }
  if (state !== "normal" && owner !== null) {
    drained = (await store.due(owner, 1)).length === 0;
  }

  if (over()) return gone;
  if (settled + rejected > 0) replied(rejected);
  const pulled = (await pull()) !== null;
  if (over()) return gone;
  return { outcome: "synced", state, settled, rejected, drained, pulled, clockSkewMs };
}

// Why a cycle is asked for. The first four only mean "it may be time": the app opened,
// came forward, the minute passed, the network came back. A saved tap and a person's own
// ask (Refresh, Send now, Check now, Retry) always run a cycle.
export type Reason = "open" | "forward" | "timer" | "reconnect" | "tap" | "asked";
const MAY_WAIT: ReadonlySet<Reason> = new Set(["open", "forward", "timer", "reconnect"]);

// The asks that only mean "it may be time" run only while the app is in front. An iPhone
// relaunches the whole app in the background for a region event (arrival-task.ts): its
// screens mount and ask, and that cycle would call the server at the moment of arrival,
// which the clock by notification promises never leaves the phone. Coming forward asks
// again, so opening the app by hand still syncs at once; a saved tap and a person's own ask
// happen only in front and always run.
export function askedInFront<T>(
  request: (why: Reason) => Promise<T>,
  inFront: () => boolean,
): (why: Reason) => Promise<T | undefined> {
  return (why) =>
    MAY_WAIT.has(why) && !inFront() ? Promise.resolve(undefined) : request(why);
}

// Opening the app is a mount and a coming forward within the same second; 5 s covers both
// and is far under the minute's timer, so nothing waits longer than it would have.
export const RECENT_MS = 5_000;

// A cycle that reached the server, sent everything due and pulled: nothing it left behind
// needs another cycle soon. One that failed anywhere never holds back the next ask.
export const endedWell = (result: CycleResult): boolean =>
  result.outcome === "synced" && result.drained && result.pulled;

// Triggers coalesce: while a cycle runs, any number of requests add up to one more cycle
// after it, and every caller is answered by a cycle that began after it asked — except an
// ask that may wait (MAY_WAIT), which a cycle that ended well under RECENT_MS ago answers
// instead. A tap saved since that cycle began asks as "tap", so it is never left unsent.
export function createSyncer<T>(
  run: () => Promise<T>,
  recent?: { now: () => number; endedWell: (result: T) => boolean },
  // Told as each cycle is over, however it went: answered, no connection, or thrown.
  over: () => void = () => undefined,
) {
  let running: Promise<T> | null = null;
  let queued: Promise<T> | null = null;
  // Whether an ask that never waits is among those the queued cycle answers.
  let queuedMust = false;
  let last: { at: number; result: T } | null = null;
  // A clock gone back since the last cycle (a wrong time set right) makes the difference
  // negative: that is not fresh, or every ask would get the old answer until it caught up.
  const fresh = (): { result: T } | null => {
    if (recent === undefined || last === null) return null;
    const since = recent.now() - last.at;
    return since >= 0 && since < RECENT_MS ? last : null;
  };
  const start = (): Promise<T> => {
    const p: Promise<T> = run()
      .then(
        (result) => {
          last =
            recent !== undefined && recent.endedWell(result)
              ? { at: recent.now(), result }
              : null;
          return result;
        },
        (error: unknown) => {
          last = null;
          throw error;
        },
      )
      .finally(() => {
        if (running === p) running = null;
        over();
      });
    running = p;
    return p;
  };
  return function request(why: Reason = "asked"): Promise<T> {
    const mayWait = MAY_WAIT.has(why);
    if (running === null) {
      const kept = mayWait ? fresh() : null;
      return kept === null ? start() : Promise.resolve(kept.result);
    }
    if (!mayWait) queuedMust = true;
    if (queued === null) {
      const after = running.then(
        () => undefined,
        () => undefined,
      );
      const next: Promise<T> = after.then(() => {
        queued = null;
        const must = queuedMust;
        queuedMust = false;
        const kept = must ? null : fresh();
        return kept === null ? start() : kept.result;
      });
      queued = next;
    }
    return queued;
  };
}

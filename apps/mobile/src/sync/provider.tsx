// The sync layer as the screens see it: the last pull's snapshot, this person's records
// still on the phone, the clock's state, and `tap`, which writes to the store and returns.
// Cycles run when someone signs in, when the app comes forward, every minute, when the
// network comes back (each of these only while the app is in front), after each capture
// and when a person asks; they coalesce, and one that ended well seconds ago answers the
// asks that may wait (engine.ts, createSyncer). Nothing here is on the capture path but the
// store. The chip turning to Needs attention is felt and said here, once for the whole app:
// a refusal by the cycle that heard it, anything else by what the person must do (today.ts,
// attentionNews).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as Network from "expo-network";

import { createApi } from "../api";
import { apiUrl, BUILD } from "../config";
import { announce, felt } from "../feedback";
import { useStrings } from "../i18n";
import { createMinter } from "../ids";
import { locationStamp, refreshLocation } from "../location";
import { reportCaptureFailure, reportSyncFailure } from "../report";
import { headersFor, useSession } from "../session";
import { deviceStore } from "../store/device";
import { whileSignedIn } from "../token";
import { capture, type Captured } from "./capture";
import { clockState, CYCLE_MS, type ClockState, type Tap } from "./clock";
import {
  askedInFront,
  createSyncer,
  endedWell,
  readSnapshot,
  runCycle,
  type CycleResult,
  answersOf,
} from "./engine";
import { createFailureLog, hearing } from "./failures";
import { createReconnect, reachable } from "./network";
import {
  attentionNews,
  checkedStands,
  heldWords,
  skewStands,
  stampsOn,
  waiting,
  type Waiting,
} from "./today";
import type { OutboxRecord, Snapshot, Transport } from "./types";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Value = {
  snapshot: Snapshot | null;
  records: OutboxRecord[];
  clock: ClockState;
  // The last cycle's outcome; null before the first one ends.
  last: CycleResult | null;
  // Where this phone's entries stand (today.ts, waiting): one answer for the chip of every
  // tab and for the update screen's count.
  where: Waiting;
  syncing: boolean;
  // The server would not take this session: sign in again; the records are kept.
  refused: boolean;
  // Whether the phone has a connection, as the phone itself reads it (network.ts,
  // reachable); null while it has not said. A dropped response is not this.
  online: boolean | null;
  // The server has taken a call of this session since it started here.
  taken: boolean;
  // What another call made with this sign-in says of it (failures.ts, hearing): an admin's
  // reads and Me's go through this, so `refused` is one answer for every screen.
  heard: <T>(call: Promise<T>) => Promise<T>;
  // What became of the tap (capture.ts): saved, nothing to write, or not saved.
  tap: (tap: Tap) => Promise<Captured>;
  sync: () => Promise<void>;
};
const SyncContext = createContext<Value | null>(null);

const inFront = () => AppState.currentState === "active";

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session, ended } = useSession();
  // Read when a cycle ends, so a change of language never restarts the cycles.
  const { t } = useStrings();
  const strings = useRef(t);
  strings.current = t;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [records, setRecords] = useState<OutboxRecord[]>([]);
  const [last, setLast] = useState<CycleResult | null>(null);
  const [skewMs, setSkewMs] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [refused, setRefused] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const [taken, setTaken] = useState(false);
  const [checked, setChecked] = useState(false);
  const signedIn = session !== null && session !== undefined;

  const refresh = useCallback(async () => {
    const kept = await readSnapshot(deviceStore);
    setSnapshot(kept);
    setRecords(kept === null ? [] : await deviceStore.records(kept.data.me.id));
    return kept;
  }, []);

  // The entries alone, as the store has them now.
  const redraw = useCallback(async () => {
    const me = (await readSnapshot(deviceStore))?.data.me.id;
    if (me !== undefined) setRecords(await deviceStore.records(me));
  }, []);

  // The server has answered for what was sent. The entries are drawn as its answer leaves
  // them, and a refusal is felt and said as the chip turns: once, since a refused entry is
  // never sent again.
  const replied = useCallback(
    async (refusedNow: number) => {
      await redraw();
      if (refusedNow === 0) return;
      felt("error");
      announce(strings.current.sync.refusedNews(refusedNow));
    },
    [redraw],
  );

  // The answer to a call of a session that has ended says nothing of the next one.
  const heard = useMemo(
    () =>
      hearing((word) => {
        if (ended.aborted) return;
        setRefused(word === "refused");
        if (word === "taken") setTaken(true);
      }),
    [ended],
  );

  const request = useMemo(() => {
    if (!signedIn || apiUrl === null) return null;
    const api = createApi(apiUrl, () => whileSignedIn(ended, () => headersFor(session)));
    const transport: Transport = {
      status: async () =>
        (
          await api.status.get.query({
            protocolVersion: 1,
            platform: Platform.OS === "ios" ? "ios" : "android",
            build: BUILD,
          })
        ).state,
      push: async ({ deviceNow, records: sent }) => {
        const answer = await heard(
          api.sync.push.mutate({ protocolVersion: 1, deviceNow, records: sent }),
        );
        return {
          serverNow: answer.serverNow,
          clockSkewMs: answer.clockSkewMs,
          // A result this build does not know is passed through, never read as accepted.
          results: answersOf(answer.results),
        };
      },
      pull: () => heard(api.sync.pull.query({ protocolVersion: 1 })),
    };
    const failures = createFailureLog(reportSyncFailure);
    const syncer = createSyncer<CycleResult>(
      async () => {
        setSyncing(true);
        try {
          // A location is asked for only where the last pull says this person's taps are
          // stamped (today.ts, stampsOn): off, or before the first pull, the app does not
          // ask the phone, or the person, for one. Nor while the app is not in front.
          if (inFront() && stampsOn((await readSnapshot(deviceStore))?.data ?? null)) {
            void refreshLocation();
          }
          const result = await runCycle(
            deviceStore,
            transport,
            Date.now,
            ended,
            failures.note,
            undefined,
            (refusedNow) => void replied(refusedNow),
          );
          // Signed out meanwhile: nothing here is drawn, felt or said of it.
          if (result.outcome === "ended") return result;
          // A whole cycle went through: a failure that comes back after this is news again.
          if (endedWell(result)) failures.cleared();
          const kept = await refresh();
          // The first pull is where the phone learns it: ask then, not a cycle later.
          if (inFront() && stampsOn(kept?.data ?? null)) void refreshLocation();
          setLast(result);
          setSkewMs((before) => skewStands(before, result));
          return result;
        } finally {
          setSyncing(false);
        }
      },
      { now: Date.now, endedWell },
      () => {
        // The end of a session's last cycle is no check of the next one's.
        if (!ended.aborted) setChecked(true);
      },
    );
    return askedInFront(syncer, inFront);
  }, [signedIn, session, ended, heard, refresh, replied]);

  // What is on the phone is shown before any network answer.
  useEffect(() => {
    if (!signedIn) {
      setSnapshot(null);
      setRecords([]);
      setLast(null);
      setSkewMs(null);
      setRefused(false);
      setTaken(false);
      setChecked(false);
      return;
    }
    void refresh();
  }, [signedIn, refresh]);

  // Each automatic ask runs only while the app is in front (engine.ts, askedInFront).
  useEffect(() => {
    if (request === null) return;
    void request("open");
    const timer = setInterval(() => void request("timer"), CYCLE_MS);
    const forward = AppState.addEventListener("change", (state) => {
      if (state === "active") void request("forward");
    });
    // The network's return sends what waited for it (network.ts). The first reading only
    // sets where it starts; one the listener heard first is newer than it.
    const heard = createReconnect(() => void request("reconnect"));
    let listened = false;
    // A reading that knows nothing keeps the last one that did, as the reconnect does.
    const read = (reading: Network.NetworkState) => {
      heard(reading);
      const now = reachable(reading);
      if (now !== null) setOnline(now);
    };
    const network = Network.addNetworkStateListener((reading) => {
      listened = true;
      read(reading);
    });
    void Network.getNetworkStateAsync().then(
      (reading) => {
        if (!listened) read(reading);
      },
      () => undefined,
    );
    return () => {
      clearInterval(timer);
      forward.remove();
      network.remove();
    };
  }, [request]);

  const state = useMemo(
    () => clockState(snapshot?.data ?? null, records),
    [snapshot, records],
  );

  const where = useMemo(
    () =>
      waiting({
        data: snapshot?.data ?? null,
        records,
        last,
        skewMs,
        syncing,
        refused,
        asks: request !== null,
        checked,
      }),
    [snapshot, records, last, skewMs, syncing, refused, request, checked],
  );
  // Carried from what the chip says now to what it says next (today.ts, checkedStands).
  if (request !== null && checkedStands(checked, where) !== checked) setChecked(true);

  // The chip's turn to Needs attention, said once as it turns.
  const news = attentionNews(where);
  const told = useRef(news);
  useEffect(() => {
    if (news !== null && news !== told.current) {
      const s = strings.current;
      felt("error");
      announce(
        news === "wrong_clock"
          ? s.sync.wrongClock
          : heldWords(news, where.unsent, online, s),
      );
    }
    told.current = news;
  }, [news]);
  const tap = useCallback(
    async (what: Tap) => {
      const done = await capture(deviceStore, what, {
        now: Date.now,
        mint,
        location: locationStamp,
        report: reportCaptureFailure,
      });
      if (done !== "saved") return done;
      await redraw();
      if (request !== null) void request("tap");
      return done;
    },
    [request, redraw],
  );

  const sync = useCallback(async () => {
    // A person's own ask (Refresh, Send now, Check now, Retry): never answered by an older cycle.
    if (request !== null) await request("asked");
  }, [request]);

  const value = useMemo(
    () => ({
      snapshot,
      records,
      clock: state,
      last,
      where,
      syncing,
      refused,
      online,
      taken,
      heard,
      tap,
      sync,
    }),
    [
      snapshot,
      records,
      state,
      last,
      where,
      syncing,
      refused,
      online,
      taken,
      heard,
      tap,
      sync,
    ],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): Value {
  const value = useContext(SyncContext);
  if (value === null) throw new Error("useSync needs SyncProvider above it");
  return value;
}

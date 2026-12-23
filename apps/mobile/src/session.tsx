// Who is signed in on this phone, and how a call says so. Screens ask `useSession()` and do
// not know which identity it is. The provider's is a session it keeps in the
// secure store, sent as its short-lived token on every call; the development one
// (config.ts) is an email sent as the development headers, which the server honours only
// where it is enabled and never in production. That somebody is signed in is kept in the
// device's store, apart from the provider: the app opens on the clock with no network, and
// a capture never waits on a session. A token the provider
// cannot give is a call with no identity, which the server answers 401; the sync layer
// then says to sign in again and keeps every record.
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

import { getClerkInstance } from "@clerk/expo";

import { devHeaders, type DevWho } from "./api";
import { stopArrival } from "./arrival-task";
import { clerkKey, devIdentity } from "./config";
import { reportSignOutFailure } from "./report";
import { deviceStore } from "./store/device";
import { signOutWith, sweepOwed } from "./sync/arrival";
import { CALL_DEADLINE_MS, SNAPSHOT_KEY } from "./sync/engine";
import { bearerFrom, settledWithin } from "./token";

export type Session = ({ kind: "dev" } & DevWho) | { kind: "clerk" };

const KEY = "session";

type Value = {
  // `undefined` while the store is being read at start.
  session: Session | null | undefined;
  // Aborted as this session ends, before anything of it is cleared: what still runs for it
  // reads this before it calls or writes (sync/engine.ts, runCycle).
  ended: AbortSignal;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  // Settled once the last sign-out is over, the provider's included. A way in waits for it,
  // or the end of the old session there would take the new one with it; one that is not over
  // by a call's deadline throws, so the screen says the sign-in failed and it can be tried
  // again.
  left: () => Promise<void>;
};
const SessionContext = createContext<Value | null>(null);

// The headers a call carries for a session; none when nobody is signed in.
export async function headersFor(
  session: Session | null | undefined,
): Promise<Record<string, string>> {
  if (session === null || session === undefined) return {};
  if (session.kind === "dev") return devIdentity ? devHeaders(session) : {};
  return clerkKey === null ? {} : bearer();
}

// The provider's token for this moment, as the header the server's adapter reads; a call
// is not made at all while the provider is still loading or cannot mint one (token.ts).
export function bearer(): Promise<Record<string, string>> {
  return bearerFrom(() => {
    const clerk = getClerkInstance();
    return { loaded: clerk.loaded, session: clerk.session };
  });
}

// A kept session means something only to a build that has its kind of identity.
const usable = (kept: Session | null): Session | null =>
  kept === null
    ? null
    : kept.kind === "dev"
      ? devIdentity
        ? kept
        : null
      : clerkKey !== null
        ? kept
        : null;

export function SessionProvider({ children }: { children: ReactNode }) {
  const ends = useRef(new AbortController());
  // The sign-out under way, or the last one.
  const leaving = useRef<Promise<void>>(Promise.resolve());
  const [{ session, ended }, setHeld] = useState<Pick<Value, "session" | "ended">>(
    () => ({ session: undefined, ended: ends.current.signal }),
  );
  // One session after another: the one before has ended by the time the next is seen.
  const begin = useCallback((next: Session | null) => {
    ends.current.abort();
    ends.current = new AbortController();
    setHeld({ session: next, ended: ends.current.signal });
  }, []);
  useEffect(() => {
    void deviceStore.read(KEY).then(async (raw) => {
      const kept = usable(raw === null ? null : (JSON.parse(raw) as Session));
      begin(kept);
      // Signed out, and the app closed before the sweep was over: the notifications set for
      // that person would still come.
      if (kept !== null || !(await sweepOwed(deviceStore))) return;
      leaving.current = stopArrival().catch(reportSignOutFailure);
    });
  }, [begin]);
  const left = useCallback(() => settledWithin(leaving.current, CALL_DEADLINE_MS), []);
  // The snapshot says whose records a push sends (engine.ts): it never outlives the
  // session it was pulled under, in either direction.
  const signIn = useCallback(
    async (next: Session) => {
      await left();
      await deviceStore.write(SNAPSHOT_KEY, null);
      await deviceStore.write(KEY, JSON.stringify(next));
      begin(next);
    },
    [begin, left],
  );
  const leave = useCallback(async () => {
    // Nothing of the clock by notification outlives the session: no region watched, no
    // offer standing, and no shift reminder (arrival-task.ts). A failure there is reported,
    // and the sign-out goes on (sync/arrival.ts, signOutWith).
    await signOutWith({
      end: () => begin(null),
      forget: () => deviceStore.write(KEY, null),
      stop: () => stopArrival(),
      report: reportSignOutFailure,
      clear: async () => {
        // The outbox stays: its records are their owner's and go when they sign in again.
        await deviceStore.write(SNAPSHOT_KEY, null);
      },
    });
    if (clerkKey === null) return;
    // The provider's own session goes too. One it could not end now (no connection) stays
    // there, and a sign-in that finds it ends it first (sign-in-provider.ts, forgetStale).
    // Given up at a deadline, which the phone's network layer does not set itself: a call
    // on a dead connection would close every way in until the app was started again. Should
    // it land after all, the worst is a second sign-in; nothing unsent is lost by one.
    try {
      await settledWithin(getClerkInstance().signOut(), CALL_DEADLINE_MS);
    } catch {
      // Nothing to undo: this phone no longer sends anything as that person.
    }
  }, [begin]);
  const signOut = useCallback(() => {
    const leaves = leave();
    leaving.current = leaves.catch(() => undefined);
    return leaves;
  }, [leave]);
  const value = useMemo(
    () => ({ session, ended, signIn, signOut, left }),
    [session, ended, signIn, signOut, left],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Value {
  const value = useContext(SessionContext);
  if (value === null) throw new Error("useSession needs SessionProvider above it");
  return value;
}

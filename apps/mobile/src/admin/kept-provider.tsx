// The admin's kept reads as the screens see them (admin/kept.ts): one store for the signed-
// in app, emptied when the person signed in changes and gone at sign-out, with the one API
// client its reads and the admin's writes go through.
//
// `useKept` reads a kept answer while its screen is in front: at once on focus, which is
// nothing inside the 30 fresh seconds, and again every `every` ms while it stays there. A
// read the server refuses for its sign-in says so to the whole app (sync/provider.tsx,
// `heard`), and the card over the screen offers the way back in (ui/kept-offline.tsx).
// `useWrote` marks what a write changed and reads it again.
import { useFocusEffect } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { type Api, createApi } from "../api";
import { apiUrl } from "../config";
import { headersFor, useSession } from "../session";
import { useSync } from "../sync/provider";
import {
  changedBy,
  createKept,
  type Kept,
  type KeptStore,
  type Signed,
  signedAs,
  underSignIn,
  type Write,
} from "./kept";

type Value = { store: KeptStore; api: Api | null };
const KeptContext = createContext<Value | null>(null);

// No read is named: what a hook with nothing to read shows.
const NOTHING = "";

export function KeptProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { snapshot } = useSync();
  const [store] = useState(() => createKept(Date.now));
  const api = useMemo(
    () => (apiUrl === null ? null : createApi(apiUrl, () => headersFor(session))),
    [session],
  );
  // Whoever is signed in (kept.ts, signedAs): another person's answers are never shown,
  // nor one of theirs still in the air.
  const signedIn = JSON.stringify(session ?? null);
  const me = snapshot?.data.me.id ?? null;
  const was = useRef<Signed>({ signedIn, person: me });
  useEffect(() => {
    const { other, now } = signedAs(was.current, signedIn, me);
    was.current = now;
    if (other) store.clear();
  }, [signedIn, me, store]);
  // Signed out: the provider goes, and with it everything it kept.
  useEffect(() => () => store.clear(), [store]);
  const value = useMemo(() => ({ store, api }), [store, api]);
  return <KeptContext.Provider value={value}>{children}</KeptContext.Provider>;
}

function useKeptContext(): Value {
  const value = useContext(KeptContext);
  if (value === null) throw new Error("useKept needs KeptProvider above it");
  return value;
}

export const useAdminApi = (): Api | null => useKeptContext().api;

export function useKept<T>(
  key: string | null,
  fetch: (api: Api) => Promise<T>,
  { every }: { every?: number } = {},
): Kept<T> & {
  refresh: () => Promise<void>;
  // The answer kept now, for a caller that has waited for a read past the screen's drawing.
  latest: () => T | null;
} {
  const { store, api } = useKeptContext();
  const { refused, online, heard } = useSync();
  const view = useSyncExternalStore(store.subscribe, () => store.get<T>(key ?? NOTHING));
  // This key's own query: a write reads the key again when the screen may have moved on to
  // another (kept.ts, invalidate).
  const asked = useMemo(() => ({ current: fetch }), [key]);
  asked.current = fetch;
  const read = useCallback(
    (force = false) => {
      if (key === null) return Promise.resolve();
      return store.read(
        key,
        () =>
          api === null
            ? Promise.reject(new Error("no server for this build"))
            : heard(asked.current(api)),
        { force },
      );
    },
    [key, store, api, heard],
  );
  useFocusEffect(
    useCallback(() => {
      if (key === null) return undefined;
      void read();
      if (every === undefined) return undefined;
      const timer = setInterval(() => void read(), every);
      return () => clearInterval(timer);
      // Read again as a refused sign-in is taken again, and as the phone's connection comes
      // or goes: the card then does not go on to blame the office's system.
    }, [key, read, every, refused, online === false]),
  );
  const refresh = useCallback(() => read(true), [read]);
  const latest = useCallback(() => store.get<T>(key ?? NOTHING).value, [key, store]);
  return { ...underSignIn(view, refused), refresh, latest };
}

// Every answer kept for the reads a match names, as they change.
export function useKeptAll<T>(match: (key: string) => boolean): T[] {
  const { store } = useKeptContext();
  const [all, setAll] = useState<T[]>(() => store.all<T>(match));
  const matching = useRef(match);
  matching.current = match;
  useEffect(() => store.subscribe(() => setAll(store.all<T>(matching.current))), [store]);
  return all;
}

// What a write changed, marked stale and read again; answered once those reads are back.
export function useWrote(): (write: Write) => Promise<void> {
  const { store } = useKeptContext();
  return useCallback((write: Write) => store.invalidate(changedBy(write)), [store]);
}

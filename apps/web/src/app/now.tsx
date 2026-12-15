"use client";

// The instant an office screen reads the time by (now-view.ts). The server's page passes
// the instant its request was answered at (server/first-read.tsx); the server's render
// and the browser's first render both read it, and the browser's own clock follows once
// the page is the browser's. A screen drawn in the browser alone reads the browser's clock
// from the start.
import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";

import { clockStore, type Instant } from "./now-view";
import { localDay } from "./url-filters";

const store = clockStore({
  read: () => Date.now(),
  dayOf: (at) => localDay(new Date(at)),
  every: (fn, ms) => window.setInterval(fn, ms),
  stop: (id) => window.clearInterval(id),
});

const Served = createContext<Instant | null>(null);

export function NowProvider({ at, day, children }: Instant & { children: ReactNode }) {
  return <Served.Provider value={{ at, day }}>{children}</Served.Provider>;
}

export function useInstant(): Instant {
  const served = useContext(Served);
  return useSyncExternalStore(store.subscribe, store.snapshot, () =>
    store.server(served),
  );
}

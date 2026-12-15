"use client";

// The instant an office screen reads the time by (now-view.ts). The server's page passes
// the instant its request was answered at and the company's day then (server/first-read.tsx);
// the server's render and the browser's first render both read it, and the browser's own
// clock and day follow once the page is the browser's. A screen drawn in the browser alone
// reads the browser's clock from the start.
//
// The day the office shows is the browser's own. The served day is the company's, which is
// the browser's wherever the office sits at the company, so the week a page was read for is
// the week the browser draws, with nothing read again. A browser in another zone moves to
// its own day as it takes the page over. A page served with no day (the company's zone was
// not read) draws nothing that reads the time until the browser has its own.
import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";

import { clockStore, type Instant } from "./now-view";
import { localDay } from "./url-filters";

const store = clockStore({
  read: () => Date.now(),
  dayOf: (at) => localDay(new Date(at)),
  every: (fn, ms) => window.setInterval(fn, ms),
  stop: (id) => window.clearInterval(id),
  onServer: typeof window === "undefined",
});

const Served = createContext<Instant | null>(null);

const never = () => () => {};

export function NowProvider({
  at,
  day,
  children,
}: {
  at: number;
  day: string | null;
  children: ReactNode;
}) {
  // False on the server and while the browser hydrates, true after and on every render the
  // browser makes alone (a move within it), so a screen is never held back there.
  const browsers = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <Served.Provider value={day === null ? null : { at, day }}>
      {day !== null || browsers ? children : null}
    </Served.Provider>
  );
}

export function useInstant(): Instant {
  const served = useContext(Served);
  return useSyncExternalStore(store.subscribe, store.snapshot, () =>
    store.server(served),
  );
}

// The office's clock, as a store React reads with `useSyncExternalStore` (now.tsx). The
// server draws a page at the instant its request was answered and sends that instant with
// the page; the browser's first render reads the same one, so a minute or a calendar day
// that turns between the two draws nothing different and React finds nothing to mend.
// Once the page is the browser's, its own clock takes over and moves every half minute.
// No React here.

// An instant and the calendar day it falls on: the company's while the page is the
// server's (url-filters.ts, `servedDay`), the browser's after (`localDay`).
export type Instant = { at: number; day: string };

// How often a subscribed screen is moved on: a person turns late on the minute.
export const TICK_MS = 30_000;

export function clockStore({
  read,
  dayOf,
  every,
  stop,
  onServer = false,
}: {
  read: () => number;
  dayOf: (at: number) => string;
  every: (fn: () => void, ms: number) => number;
  stop: (id: number) => void;
  // The server's copy of the store is one for every request it answers: it keeps nothing.
  onServer?: boolean;
}) {
  const make = (): Instant => {
    const at = read();
    return { at, day: dayOf(at) };
  };
  // One snapshot between ticks: React compares them by identity. Only while a screen
  // listens: the clock is not moved on with none, so the next screen reads it afresh.
  let current: Instant | null = null;
  const listeners = new Set<() => void>();
  let timer: number | null = null;
  const tick = () => {
    current = make();
    listeners.forEach((fn) => fn());
  };
  const snapshot = (): Instant => (onServer ? make() : (current ??= make()));
  return {
    snapshot,
    // What the server drew with, and what hydration must draw with: the served instant.
    server: (served: Instant | null): Instant => served ?? snapshot(),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Subscribed means the page is the browser's: its clock now, not a stale tick's.
      current = make();
      timer ??= every(tick, TICK_MS);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          if (timer !== null) stop(timer);
          timer = null;
          current = null;
        }
      };
    },
  };
}

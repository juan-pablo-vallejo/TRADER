// The office's clock, as a store React reads with `useSyncExternalStore` (now.tsx). The
// server draws a page at the instant its request was answered and sends that instant with
// the page; the browser's first render reads the same one, so a minute or a calendar day
// that turns between the two draws nothing different and React finds nothing to mend.
// Once the page is the browser's, its own clock takes over and moves every half minute.
// No React here.

// An instant and the calendar day it falls on where the office counts days (url-filters.ts,
// `localDay`).
export type Instant = { at: number; day: string };

// How often a subscribed screen is moved on: a person turns late on the minute.
export const TICK_MS = 30_000;

export function clockStore({
  read,
  dayOf,
  every,
  stop,
}: {
  read: () => number;
  dayOf: (at: number) => string;
  every: (fn: () => void, ms: number) => number;
  stop: (id: number) => void;
}) {
  const make = (): Instant => {
    const at = read();
    return { at, day: dayOf(at) };
  };
  // One snapshot between ticks: React compares them by identity.
  let current: Instant | null = null;
  const listeners = new Set<() => void>();
  let timer: number | null = null;
  const tick = () => {
    current = make();
    listeners.forEach((fn) => fn());
  };
  return {
    snapshot: (): Instant => (current ??= make()),
    // What the server drew with, and what hydration must draw with: the served instant.
    server: (served: Instant | null): Instant => served ?? (current ??= make()),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Subscribed means the page is the browser's: its clock now, not a stale tick's.
      current = make();
      timer ??= every(tick, TICK_MS);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer !== null) {
          stop(timer);
          timer = null;
        }
      };
    },
  };
}

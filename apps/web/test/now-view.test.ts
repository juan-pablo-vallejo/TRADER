// The office's clock: what a screen counts minutes and finds today by. The server's render
// and the browser's first render read the instant the request was answered at; the
// browser's own clock takes over after, and moves on.
import { describe, expect, it } from "vitest";

import { clockStore, type Instant } from "../src/app/now-view";

function fakeTimers() {
  let next = 1;
  const timers = new Map<number, () => void>();
  return {
    timers,
    every: (fn: () => void) => {
      const id = next++;
      timers.set(id, fn);
      return id;
    },
    stop: (id: number) => void timers.delete(id),
    tick: () => [...timers.values()].forEach((fn) => fn()),
  };
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

describe("clockStore", () => {
  it("serves the request's instant until the browser's clock is subscribed to", () => {
    let wall = Date.UTC(2026, 11, 14, 23, 59, 30);
    const t = fakeTimers();
    const store = clockStore({ read: () => wall, dayOf, ...t });
    const served: Instant = { at: Date.UTC(2026, 11, 14, 23, 59), day: "2026-12-14" };
    // What the server drew is what the browser's first render draws.
    expect(store.server(served)).toBe(served);
    // A minute and a day later in the browser: its own clock, once subscribed.
    wall = Date.UTC(2026, 11, 15, 0, 0, 30);
    const seen: Instant[] = [];
    const stop = store.subscribe(() => seen.push(store.snapshot()));
    expect(store.snapshot()).toEqual({ at: wall, day: "2026-12-15" });
    stop();
  });

  it("keeps one snapshot between ticks, and moves on each tick", () => {
    let wall = 1_000_000;
    const t = fakeTimers();
    const store = clockStore({ read: () => wall, dayOf, ...t });
    const stop = store.subscribe(() => {});
    const a = store.snapshot();
    expect(store.snapshot()).toBe(a);
    wall += 30_000;
    t.tick();
    expect(store.snapshot()).not.toBe(a);
    expect(store.snapshot().at).toBe(wall);
    stop();
  });

  it("runs one timer for every subscriber, and none once the last has gone", () => {
    const t = fakeTimers();
    const store = clockStore({ read: () => 0, dayOf, ...t });
    const one = store.subscribe(() => {});
    const two = store.subscribe(() => {});
    expect(t.timers.size).toBe(1);
    one();
    expect(t.timers.size).toBe(1);
    two();
    expect(t.timers.size).toBe(0);
  });

  it("with no instant served (a page drawn in the browser alone), reads its own clock", () => {
    const t = fakeTimers();
    const store = clockStore({ read: () => 86_400_000, dayOf, ...t });
    expect(store.server(null)).toEqual({ at: 86_400_000, day: "1970-01-02" });
  });

  it("forgets its instant once the last screen has gone, so the next reads the clock now", () => {
    let wall = Date.UTC(2026, 11, 14, 17, 0);
    const t = fakeTimers();
    const store = clockStore({ read: () => wall, dayOf, ...t });
    const stop = store.subscribe(() => {});
    expect(store.snapshot().day).toBe("2026-12-14");
    stop();
    // Left overnight with no screen reading the clock: no tick has moved it on.
    wall = Date.UTC(2026, 11, 15, 9, 0);
    expect(store.snapshot()).toEqual({ at: wall, day: "2026-12-15" });
    expect(store.server(null)).toEqual({ at: wall, day: "2026-12-15" });
  });

  it("on the server, reads the clock for every render and keeps nothing between them", () => {
    let wall = 1_000;
    const t = fakeTimers();
    const store = clockStore({ read: () => wall, dayOf, ...t, onServer: true });
    const first = store.server(null);
    expect(first.at).toBe(1_000);
    // Another request, later: its own instant, not the first one's.
    wall = 86_400_000;
    expect(store.server(null)).toEqual({ at: 86_400_000, day: "1970-01-02" });
    expect(store.snapshot().at).toBe(86_400_000);
    wall = 2 * 86_400_000;
    expect(store.snapshot().at).toBe(2 * 86_400_000);
  });
});

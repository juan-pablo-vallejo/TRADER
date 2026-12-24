// The sign-in form's wait (src/app/(auth)/sign-in/until.ts): it ends when what it waits for
// is there, and it ends by the clock when that never comes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { until } from "../src/app/(auth)/sign-in/until";

describe("until", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("takes no time when what it waits for is already there", async () => {
    expect(await until(() => true, 5_000)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends within a tenth of a second of its coming, not at the end of the time given", async () => {
    let there = false;
    setTimeout(() => (there = true), 320);
    const ended = vi.fn();
    void until(() => there, 5_000).then(ended);
    await vi.advanceTimersByTimeAsync(300);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(ended).toHaveBeenCalledWith(true);
  });

  it("gives up by the clock, however seldom a hidden tab lets it look", async () => {
    const timer = globalThis.setTimeout;
    vi.stubGlobal("setTimeout", (go: () => void, ms: number) =>
      timer(go, Math.max(ms, 1_000)),
    );
    const ended = vi.fn();
    void until(() => false, 5_000).then(ended);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(ended).toHaveBeenCalledWith(false);
  });
});

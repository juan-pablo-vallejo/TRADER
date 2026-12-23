// The reading a tap is stamped with (src/location.ts), against a phone that answers late or
// never.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({
  asked: 0,
  known: () => Promise.resolve(null) as Promise<null>,
  answers: [] as ((lat: number, at: number) => void)[],
}));
vi.mock("expo-location", () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: () => Promise.resolve({ granted: true }),
  getLastKnownPositionAsync: () => phone.known(),
  getCurrentPositionAsync: () => {
    phone.asked += 1;
    return new Promise((done) => {
      phone.answers.push((lat, at) =>
        done({ timestamp: at, coords: { latitude: lat, longitude: -74, accuracy: 5 } }),
      );
    });
  },
}));
vi.mock("../src/store/device", () => ({ deviceStore: {} }));

import {
  currentFix,
  FIX_DEADLINE_MS,
  lastReading,
  refreshLocation,
} from "../src/location";

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe("a fix that never comes", () => {
  it("is given up at the deadline, the next refresh asks again, and its late answer changes nothing", async () => {
    const first = refreshLocation();
    await vi.advanceTimersByTimeAsync(FIX_DEADLINE_MS - 1);
    // Slow is waited for, not asked for again.
    await refreshLocation();
    expect(phone.asked).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await first;

    const second = refreshLocation();
    await vi.advanceTimersByTimeAsync(0);
    expect(phone.asked).toBe(2);
    phone.answers[1]!(41, Date.now());
    await second;
    expect(lastReading(Date.now())).toMatchObject({ lat: 41 });

    phone.answers[0]!(39, Date.now() - 1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(lastReading(Date.now())).toMatchObject({ lat: 41 });
  });

  it("is given up whichever question the phone left unanswered", async () => {
    phone.known = () => new Promise(() => undefined);
    const asked = phone.asked;
    const stuck = refreshLocation();
    await vi.advanceTimersByTimeAsync(FIX_DEADLINE_MS);
    await stuck;
    phone.known = () => Promise.resolve(null);
    void refreshLocation();
    await vi.advanceTimersByTimeAsync(0);
    expect(phone.asked).toBe(asked + 1);
    await vi.advanceTimersByTimeAsync(FIX_DEADLINE_MS);
  });

  it("is no location for a jobsite, rather than a button busy for good", async () => {
    const fix = currentFix();
    await vi.advanceTimersByTimeAsync(FIX_DEADLINE_MS);
    expect(await fix).toBeNull();
  });
});

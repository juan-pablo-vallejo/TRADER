// The network's return asks for a cycle: once as it comes back, never while it stays.
import { describe, expect, it } from "vitest";

import { createReconnect, reachable } from "../../src/sync/network";

const online = { isConnected: true, isInternetReachable: true };
const offline = { isConnected: false, isInternetReachable: false };

describe("the network coming back", () => {
  it("asks once going from offline to online, and not while it stays online", () => {
    let asks = 0;
    const heard = createReconnect(() => (asks += 1));
    heard(offline);
    expect(asks).toBe(0);
    heard(online);
    expect(asks).toBe(1);
    heard(online);
    heard({ ...online });
    expect(asks).toBe(1);
    heard(offline);
    heard(offline);
    heard(online);
    expect(asks).toBe(2);
  });

  it("does not ask on the first reading: opening the app already asks", () => {
    let asks = 0;
    const heard = createReconnect(() => (asks += 1));
    heard(online);
    expect(asks).toBe(0);
  });

  it("keeps the last known reading through one it cannot read", () => {
    let asks = 0;
    const heard = createReconnect(() => (asks += 1));
    heard(offline);
    heard({});
    heard(online);
    expect(asks).toBe(1);
  });

  it("reads the internet's reach where it is given, the link's where it is not", () => {
    expect(reachable({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(reachable({ isConnected: true })).toBe(true);
    expect(reachable({ isConnected: false })).toBe(false);
    expect(reachable({})).toBeNull();
  });
});

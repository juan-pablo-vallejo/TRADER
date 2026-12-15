// The network's return, as the cycles hear it: a reading that goes from offline to online
// asks for one cycle, so an entry saved without signal is sent as the signal comes back
// rather than at the next minute's timer. Pure; fed by expo-network's listener in
// sync/provider.tsx.

// The fields of expo-network's NetworkState this reads.
export type NetworkReading = { isConnected?: boolean; isInternetReachable?: boolean };

// Whether the internet can be reached: its own reading where the phone gives one (on iOS it
// is the link's), the link's where it does not, null where neither is known
// (expo-network's NetworkState, docs.expo.dev/versions/latest/sdk/network, read 2026-12-14).
export const reachable = (reading: NetworkReading): boolean | null =>
  reading.isInternetReachable ?? reading.isConnected ?? null;

// The first reading only sets what came before: opening the app already asks for a cycle.
// A reading that knows nothing keeps the last one that did.
export function createReconnect(ask: () => void) {
  let before: boolean | null = null;
  return function heard(reading: NetworkReading): void {
    const now = reachable(reading);
    if (now === null) return;
    if (before === false && now) ask();
    before = now;
  };
}

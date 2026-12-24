// The phone's token on every call. The provider is a stand-in: what is tested is
// which of its states becomes a header, which a call never made, and which a call with no
// header, whose 401 is then the server's true answer.
import { CALL_DEADLINE_MS } from "@trader/api/contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BEARER_LIMIT_MS,
  bearerFrom,
  oneStart,
  settledWithin,
  START_LIMIT_MS,
  startedFrom,
  TokenUnavailable,
  type TokenSource,
  whileSignedIn,
} from "../src/token";

const noPause = () => Promise.resolve();
const session = (token: string | null) => ({ getToken: () => Promise.resolve(token) });
const never = <T>() => new Promise<T>(() => undefined);
// A provider that has loaded is not started again.
const noStart = () => Promise.reject(new Error("nothing was to be started"));

const LOADING: TokenSource = { loaded: false, failed: false, session: undefined };
const FAILED: TokenSource = { loaded: false, failed: true, session: undefined };
const holding = (kept: TokenSource["session"]): TokenSource => ({
  loaded: true,
  failed: false,
  session: kept,
});

describe("bearerFrom", () => {
  it("carries the session's token as a bearer header", async () => {
    const source = holding(session("abc"));
    expect(await bearerFrom(() => source, noStart, noPause)).toEqual({
      Authorization: "Bearer abc",
    });
  });

  it("waits for a provider still loading, then carries its token", async () => {
    let reads = 0;
    let pauses = 0;
    const headers = await bearerFrom(
      () => (++reads < 4 ? LOADING : holding(session("abc"))),
      noStart,
      () => {
        pauses++;
        return Promise.resolve();
      },
    );
    expect(headers).toEqual({ Authorization: "Bearer abc" });
    expect(pauses).toBe(3);
  });

  it("makes no call when a session cannot mint a token", async () => {
    for (const getToken of [
      () => Promise.resolve(null),
      () => Promise.resolve(""),
      () => Promise.reject(new Error("offline")),
    ]) {
      await expect(
        bearerFrom(() => holding({ getToken }), noStart, noPause),
      ).rejects.toBeInstanceOf(TokenUnavailable);
    }
  });

  it("sends no header when the provider has loaded with nobody signed in", async () => {
    for (const none of [null, undefined]) {
      expect(await bearerFrom(() => holding(none), noStart, noPause)).toEqual({});
    }
  });

  // The failure: signed out from the office, the phone said there was no connection until
  // its next call, up to a minute later.
  it("sends no header for a session the provider lets go of as its token is asked for", async () => {
    for (const told of [
      () => Promise.reject(Object.assign(new Error("signed out"), { status: 401 })),
      () => Promise.resolve(null),
    ]) {
      let now = holding({
        getToken: () => {
          now = holding(null);
          return told();
        },
      });
      expect(await bearerFrom(() => now, noStart, noPause)).toEqual({});
    }
  });

  it("sends no header for a session the provider answers is not there, though it keeps it", async () => {
    const answered = (status: number) =>
      bearerFrom(
        () =>
          holding({
            getToken: () => Promise.reject(Object.assign(new Error("no"), { status })),
          }),
        noStart,
        noPause,
      );
    expect(await answered(404)).toEqual({});
    // Any other answer says nothing of the session.
    for (const status of [401, 429, 500])
      await expect(answered(status)).rejects.toBeInstanceOf(TokenUnavailable);
  });
});

// The failure: the app opened with no signal, the provider gave up its one start, and
// nothing was sent again until the app was closed, however good the signal.
describe("a provider whose start failed", () => {
  it("is started again by the next call, and gives its token", async () => {
    let now = FAILED;
    const start = vi.fn(() => {
      now = holding(session("abc"));
      return Promise.resolve();
    });
    const pause = vi.fn(noPause);
    expect(await bearerFrom(() => now, start, pause)).toEqual({
      Authorization: "Bearer abc",
    });
    expect(start).toHaveBeenCalledTimes(1);
    // It is known to have failed: nothing is waited for first.
    expect(pause).not.toHaveBeenCalled();
  });

  it("is started again when its first start never ends", async () => {
    let now = LOADING;
    const start = vi.fn(() => {
      now = holding(session("abc"));
      return Promise.resolve();
    });
    expect(await bearerFrom(() => now, start, noPause)).toEqual({
      Authorization: "Bearer abc",
    });
    expect(start).toHaveBeenCalledTimes(1);
  });

  // "Cannot tell" is never "signed out": no header would be a 401, and the app would ask a
  // signed-in person to sign in again for having no signal.
  it("makes no call while it cannot be started, and says nothing of the session", async () => {
    for (const state of [FAILED, LOADING]) {
      await expect(
        bearerFrom(
          () => state,
          () => Promise.reject(new Error("offline")),
          noPause,
        ),
      ).rejects.toBeInstanceOf(TokenUnavailable);
    }
  });

  it("has nobody signed in when the start that went through says so", async () => {
    let now = FAILED;
    const start = () => {
      now = holding(null);
      return Promise.resolve();
    };
    expect(await bearerFrom(() => now, start, noPause)).toEqual({});
  });

  it("is started for a way in as it is for a call", async () => {
    let now = FAILED;
    await expect(
      startedFrom(
        () => now,
        () => Promise.reject(new Error("offline")),
        noPause,
      ),
    ).rejects.toBeInstanceOf(TokenUnavailable);
    await startedFrom(
      () => now,
      () => {
        now = holding(null);
        return Promise.resolve();
      },
      noPause,
    );
    expect(now.loaded).toBe(true);
  });
});

describe("the limits", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // The failure: with no signal the provider's own tries go on for close to three minutes,
  // and the admin's screens said nothing of it until they were over.
  it("gives up a token that never comes, before a call's own deadline", async () => {
    const asked = expect(
      bearerFrom(() => holding({ getToken: () => never<string>() }), noStart),
    ).rejects.toBeInstanceOf(TokenUnavailable);
    await vi.advanceTimersByTimeAsync(BEARER_LIMIT_MS);
    await asked;
    expect(BEARER_LIMIT_MS).toBeLessThan(CALL_DEADLINE_MS);
  });

  it("gives up a provider that never starts, before a call's own deadline", async () => {
    const asked = expect(
      bearerFrom(
        () => LOADING,
        () => never<void>(),
      ),
    ).rejects.toBeInstanceOf(TokenUnavailable);
    await vi.advanceTimersByTimeAsync(BEARER_LIMIT_MS);
    await asked;
  });

  it("runs one start at a time, and gives up one that never ends", async () => {
    const begun: { over: () => void }[] = [];
    const start = vi.fn(
      () => new Promise<void>((resolve) => begun.push({ over: resolve })),
    );
    const again = oneStart(start);
    const first = expect(again()).rejects.toThrow();
    const second = again();
    await vi.advanceTimersByTimeAsync(START_LIMIT_MS - 1);
    expect(start).toHaveBeenCalledTimes(1);
    // The one that never ends is given up: whoever asked while it ran gets a new one, which
    // may have the signal the first did not.
    await vi.advanceTimersByTimeAsync(1);
    await first;
    expect(start).toHaveBeenCalledTimes(2);
    begun[1]!.over();
    await expect(second).resolves.toBeUndefined();
    // Over, so the next ask is a start of its own.
    void again();
    await vi.advanceTimersByTimeAsync(0);
    expect(start).toHaveBeenCalledTimes(3);
  });

  it("answers every ask with the one start that went through", async () => {
    let over = () => undefined as void;
    const start = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          over = resolve;
        }),
    );
    const again = oneStart(start);
    const asked = Promise.all([again(), again(), again()]);
    await vi.advanceTimersByTimeAsync(0);
    over();
    await asked;
    expect(start).toHaveBeenCalledTimes(1);
  });
});

// The failure: a call made as one person signs out carries the token of the next.
describe("whileSignedIn", () => {
  it("carries the header while the session stands", async () => {
    const { signal } = new AbortController();
    expect(await whileSignedIn(signal, () => Promise.resolve({ a: "b" }))).toEqual({
      a: "b",
    });
  });

  it("makes no call once the session has ended, even as its header was being made", async () => {
    const session = new AbortController();
    await expect(
      whileSignedIn(session.signal, () => {
        session.abort();
        return Promise.resolve({ Authorization: "Bearer next" });
      }),
    ).rejects.toThrow(TokenUnavailable);
  });
});

// The failure: a sign-out whose own call never answers held every way in, saying nothing.
describe("settledWithin", () => {
  it("is over with what it waited for, and throws at the deadline when that never ends", async () => {
    vi.useFakeTimers();
    try {
      await expect(settledWithin(Promise.resolve("done"), 100)).resolves.toBe("done");
      const late = expect(settledWithin(never(), 100)).rejects;
      const thrown = late.toThrow("100 ms");
      await vi.advanceTimersByTimeAsync(100);
      await thrown;
    } finally {
      vi.useRealTimers();
    }
  });
});

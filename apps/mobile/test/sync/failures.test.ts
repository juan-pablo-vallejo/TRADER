// Which failed sync calls are reported, and that one is reported once, not every minute;
// and what a call says of the sign-in it was made with.
import { describe, expect, it, vi } from "vitest";

import {
  createFailureLog,
  failureKind,
  hearing,
  signInRefused,
  type Stage,
} from "../../src/sync/failures";
import { runCycle } from "../../src/sync/engine";
import { memoryStore } from "../memory-store";

const trpc = (extra: object) =>
  Object.assign(new Error("x"), { name: "TRPCClientError" }, extra);

describe("how a call failed", () => {
  it("is nothing to report when there was no connection", () => {
    expect(failureKind(new TypeError("Network request failed"))).toBeNull();
    expect(
      failureKind(trpc({ cause: new TypeError("Network request failed") })),
    ).toBeNull();
    expect(failureKind(Object.assign(new Error("x"), { name: "AbortError" }))).toBeNull();
  });

  it("is nothing to report when the session was refused", () => {
    expect(
      failureKind(trpc({ data: { code: "UNAUTHORIZED", httpStatus: 401 } })),
    ).toBeNull();
    expect(failureKind(trpc({ meta: { response: { status: 401 } } }))).toBeNull();
  });

  it("names the API's own error, or the status of whatever answered instead", () => {
    expect(failureKind(trpc({ data: { code: "INTERNAL_SERVER_ERROR" } }))).toBe(
      "trpc_INTERNAL_SERVER_ERROR",
    );
    expect(failureKind(trpc({ meta: { response: { status: 502 } } }))).toBe("http_502");
    expect(failureKind(new RangeError("x"))).toBe("thrown_RangeError");
    expect(failureKind("a string")).toBe("thrown");
  });
});

describe("a failure that repeats", () => {
  it("is reported once per stage and kind, and again only after a clean cycle", () => {
    const said: string[] = [];
    const log = createFailureLog((stage, kind) => said.push(`${stage} ${kind}`));
    const broken = trpc({ data: { code: "INTERNAL_SERVER_ERROR" } });
    for (let minute = 0; minute < 60; minute += 1) log.note("pull", broken);
    log.note("push", broken);
    log.note("pull", new TypeError("Network request failed"));
    expect(said).toEqual([
      "pull trpc_INTERNAL_SERVER_ERROR",
      "push trpc_INTERNAL_SERVER_ERROR",
    ]);
    log.cleared();
    log.note("pull", broken);
    expect(said).toHaveLength(3);
  });

  it("is what a cycle tells of each call that threw", async () => {
    const told: [Stage, unknown][] = [];
    const down = trpc({ meta: { response: { status: 503 } } });
    const result = await runCycle(
      memoryStore(),
      {
        status: () => Promise.reject(down),
        push: () => Promise.reject(down),
        pull: () => Promise.reject(down),
      },
      () => 0,
      new AbortController().signal,
      (stage, error) => told.push([stage, error]),
    );
    expect(result).toEqual({ outcome: "unreachable" });
    expect(told).toEqual([["status", down]]);
  });

  // The failure: the phone suspends the app during a call, the deadline's timer fires as
  // the app wakes, and "no answer" went to the error report though the server answers the
  // next call at once. A phone cannot tell a call it slept through, or one lost to a weak
  // signal, from a server that hung: no answer is no connection, at any stage.
  it("is nothing to report when the call was given up at the deadline", async () => {
    const told: [Stage, unknown][] = [];
    const said: string[] = [];
    const log = createFailureLog((stage, kind) => said.push(`${stage} ${kind}`));
    vi.useFakeTimers();
    try {
      const cycle = runCycle(
        memoryStore(),
        {
          status: () => new Promise<never>(() => undefined),
          push: () => new Promise<never>(() => undefined),
          pull: () => new Promise<never>(() => undefined),
        },
        () => 0,
        new AbortController().signal,
        (stage, error) => {
          told.push([stage, error]);
          log.note(stage, error);
        },
        25_000,
      );
      // No call answers and the deadline passes. The rule reads the error's name and no
      // clock, so on time or as a slept phone wakes it is the same error.
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(await cycle).toEqual({ outcome: "unreachable" });
    } finally {
      vi.useRealTimers();
    }
    expect(told.map(([stage]) => stage)).toEqual(["status"]);
    expect(failureKind(told[0]![1])).toBeNull();
    expect(said).toEqual([]);
  });
});

describe("what a call says of the sign-in it was made with", () => {
  const listen = () => {
    const said: ("taken" | "refused")[] = [];
    return { said, heard: hearing((word) => said.push(word)) };
  };
  const unauthorized = trpc({ data: { code: "UNAUTHORIZED", httpStatus: 401 } });

  it("is that the server refused it, or that it was taken", async () => {
    const { said, heard } = listen();
    await expect(heard(Promise.reject(unauthorized))).rejects.toBe(unauthorized);
    expect(said).toEqual(["refused"]);
    // Taken again, a minute later: the office brought the person back.
    await expect(heard(Promise.resolve("an answer"))).resolves.toBe("an answer");
    expect(said).toEqual(["refused", "taken"]);
  });

  // "Cannot tell" is never "sign in again": no signal, a token that never came, a server
  // that failed and an admin's page closed to a worker say nothing of the sign-in.
  it("is nothing when no answer came, or the answer was another failure", async () => {
    const { said, heard } = listen();
    for (const error of [
      new TypeError("Network request failed"),
      trpc({ cause: new TypeError("Network request failed") }),
      trpc({ cause: Object.assign(new Error("x"), { name: "TokenUnavailable" }) }),
      trpc({ data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 } }),
      trpc({ data: { code: "FORBIDDEN", httpStatus: 403 } }),
      trpc({ meta: { response: { status: 502 } } }),
    ]) {
      await expect(heard(Promise.reject(error))).rejects.toBe(error);
      expect(signInRefused(error)).toBe(false);
    }
    expect(said).toEqual([]);
  });
});

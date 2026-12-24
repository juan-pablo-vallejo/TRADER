// The office's calls on the wire (wire.ts): each is given up at the contract's deadline,
// whether nothing came back or an answer stopped half way, and a file never is.
import { CALL_DEADLINE_MS } from "@trader/api/contract";
import type { AppRouter } from "@trader/api";
import { createTRPCClient } from "@trpc/client";
import superjson from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { wireLink } from "../src/app/wire";

const WEEK = { weekStart: "2026-11-16" };
const RANGE = { from: "2026-11-16", to: "2026-11-22" };
const INVOICE = { invoiceId: "0199aaaa-0000-7000-8000-000000000001" };

// A connection that carries nothing by itself: what was asked is kept, and answered, or
// left half answered, by hand. As a browser's, it ends when the request is given up.
type Asked = {
  path: string;
  signal: AbortSignal;
  answer: (data: unknown) => void;
  stall: () => void;
};
let asked: Asked[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  vi.stubGlobal(
    "fetch",
    (url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason as Error));
        asked.push({
          path: new URL(url, "https://office.invalid").pathname.replace("/api/trpc/", ""),
          signal,
          answer: (data) =>
            resolve(Response.json([{ result: { data: superjson.serialize(data) } }])),
          stall: () =>
            resolve(
              new Response(
                new ReadableStream({
                  start(body) {
                    body.enqueue(new TextEncoder().encode("[{"));
                    signal.addEventListener("abort", () => body.error(signal.reason));
                  },
                }),
              ),
            ),
        });
      }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const office = () => createTRPCClient<AppRouter>({ links: [wireLink()] });
// What became of a call so far.
function watched(call: Promise<unknown>): { now: () => string } {
  let state = "waiting";
  call.then(
    () => (state = "answered"),
    () => (state = "ended"),
  );
  return { now: () => state };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("a call the office makes", () => {
  it("ends at the deadline when nothing came back, and not before", async () => {
    const read = watched(office().shift.week.query(WEEK));
    const write = watched(office().company.update.mutate({ name: "Demo Painting Co." }));
    await pass(0);
    expect(asked).toHaveLength(2);
    await pass(CALL_DEADLINE_MS - 1);
    expect([read.now(), write.now()]).toEqual(["waiting", "waiting"]);
    await pass(1);
    expect([read.now(), write.now()]).toEqual(["ended", "ended"]);
  });

  it("ends at the deadline when its answer stopped half way", async () => {
    const call = watched(office().shift.week.query(WEEK));
    await pass(0);
    asked[0]!.stall();
    await pass(CALL_DEADLINE_MS - 1);
    expect(call.now()).toBe("waiting");
    await pass(1);
    expect(call.now()).toBe("ended");
  });

  it("keeps an answer that came in time", async () => {
    const call = watched(office().shift.week.query(WEEK));
    await pass(CALL_DEADLINE_MS - 1);
    asked[0]!.answer("the week");
    await pass(CALL_DEADLINE_MS);
    expect(call.now()).toBe("answered");
  });

  it("ends as soon as the screen that asked no longer wants it", async () => {
    const left = new AbortController();
    const call = watched(office().shift.week.query(WEEK, { signal: left.signal }));
    await pass(0);
    left.abort();
    await pass(0);
    expect(asked[0]!.signal.aborted).toBe(true);
    expect(call.now()).toBe("ended");
  });
});

describe("a file the office asks for", () => {
  it.each([
    ["invoice.pdf", () => office().invoice.pdf.query(INVOICE)],
    ["labor.export", () => office().labor.export.query(RANGE)],
  ])("is waited for as long as it takes: %s", async (path, ask) => {
    const file = watched(ask());
    await pass(10 * CALL_DEADLINE_MS);
    expect(file.now()).toBe("waiting");
    expect(asked.map((x) => x.path)).toEqual([path]);
    asked[0]!.answer("the file");
    await pass(0);
    expect(file.now()).toBe("answered");
  });

  it("goes in a request of its own, so the calls beside it still end", async () => {
    const client = office();
    const file = watched(client.invoice.pdf.query(INVOICE));
    const list = watched(client.shift.week.query(WEEK));
    await pass(CALL_DEADLINE_MS);
    expect(asked.map((x) => x.path).sort()).toEqual(["invoice.pdf", "shift.week"]);
    expect([file.now(), list.now()]).toEqual(["waiting", "ended"]);
  });
});

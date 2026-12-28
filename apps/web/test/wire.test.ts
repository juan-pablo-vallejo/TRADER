// The office's calls on the wire (wire.ts): each is given up at the contract's deadline,
// whether nothing came back or an answer stopped half way, and a file never is. A write is not
// sent at all where the browser says it has no connection.
import { CALL_DEADLINE_MS } from "@trader/api/contract";
import type { AppRouter } from "@trader/api";
import { createTRPCClient } from "@trpc/client";
import superjson from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";
import { writeFailed } from "../src/app/refusal";
import { connectionLink, wireLink } from "../src/app/wire";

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

describe("a write pressed with no connection", () => {
  const offline = (onLine: boolean) => vi.stubGlobal("navigator", { onLine });
  const online = () =>
    createTRPCClient<AppRouter>({ links: [connectionLink(), wireLink()] });
  const save = () => online().company.update.mutate({ name: "Demo Painting Co." });

  it("is not sent, and says so of itself alone in both languages", async () => {
    offline(false);
    const error = await save().catch((thrown: unknown) => thrown);
    await pass(0);
    expect(asked).toHaveLength(0);
    expect(writeFailed(en, error, en.schedule.copyFailed)).toBe(
      "No connection, so this was not sent. Try again once you are back online.",
    );
    expect(writeFailed(es, error)).toBe(
      "Sin conexión: esto no se envió. Vuelve a intentarlo cuando haya conexión.",
    );
    // What was sent before it may have been saved: a new job's customer, by the same press,
    // or a first try with other words in it.
    for (const t of [en, es]) expect(t.noConnection).not.toMatch(/saved|guard/i);
  });

  it("is sent otherwise, and one whose answer is lost may have been saved", async () => {
    offline(true);
    const lost = save().catch((thrown: unknown) => thrown);
    await pass(0);
    expect(asked.map((x) => x.path)).toEqual(["company.update"]);
    offline(false);
    await pass(CALL_DEADLINE_MS);
    const error = await lost;
    expect(writeFailed(en, error)).toBe(en.requestFailed);
    expect(writeFailed(en, error, en.schedule.copyFailed)).toBe(en.schedule.copyFailed);
  });

  it("may have gone through where one about the same record went out and had no answer", async () => {
    const client = online();
    const deactivate = (customerId: string) =>
      client.customer.deactivate
        .mutate({ customerId })
        .catch((thrown: unknown) => thrown);
    const [one, other] = [
      "0199aaaa-0000-7000-8000-0000000000c1",
      "0199aaaa-0000-7000-8000-0000000000c2",
    ] as const;
    offline(true);
    const lost = deactivate(one);
    await pass(CALL_DEADLINE_MS);
    expect(writeFailed(en, await lost)).toBe(en.requestFailed);

    offline(false);
    expect(writeFailed(en, await deactivate(other))).toBe(en.noConnection);
    const again = deactivate(one);
    await pass(CALL_DEADLINE_MS);
    expect(writeFailed(en, await again)).toBe(en.requestFailed);

    // Answered at last, what follows it is certain again.
    offline(true);
    const kept = deactivate(one);
    await pass(0);
    asked.at(-1)!.answer({ result: "deactivated" });
    await kept;
    offline(false);
    expect(writeFailed(en, await deactivate(one))).toBe(en.noConnection);
  });

  it("holds back no read", async () => {
    offline(false);
    watched(online().shift.week.query(WEEK));
    await pass(0);
    expect(asked.map((x) => x.path)).toEqual(["shift.week"]);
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

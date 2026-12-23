// The office's query client (query-client.ts): a write marks every list stale, so a screen
// opened after it reads again, and the write itself waits for no read.
import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "../src/app/query-client";

function setup() {
  const client = makeQueryClient();
  const jobs = vi.fn(async () => ["job"]);
  const invoices = vi.fn(async () => ["invoice"]);
  const read = async () => {
    await client.fetchQuery({ queryKey: ["jobs"], queryFn: jobs });
    await client.fetchQuery({ queryKey: ["invoices"], queryFn: invoices });
  };
  const write = (mutationFn: () => Promise<unknown>, onSuccess?: () => void) =>
    new MutationObserver(client, { mutationFn, onSuccess }).mutate();
  return { client, jobs, invoices, read, write };
}

describe("the office's cache after a write", () => {
  it("keeps a list for 30 s while nothing is written", async () => {
    const { jobs, read } = setup();
    await read();
    await read();
    expect(jobs).toHaveBeenCalledTimes(1);
  });

  it("reads every list again when it is next asked for", async () => {
    const { jobs, invoices, read, write } = setup();
    await read();
    await write(async () => "saved");
    await read();
    expect([jobs.mock.calls.length, invoices.mock.calls.length]).toEqual([2, 2]);
  });

  it("does the same when the answer was lost: the write may have gone", async () => {
    const { jobs, read, write } = setup();
    await read();
    await expect(write(() => Promise.reject(new Error("dropped")))).rejects.toThrow();
    await read();
    expect(jobs).toHaveBeenCalledTimes(2);
  });

  it("asks for nothing by itself, and leaves the rows on screen as they are", async () => {
    const { client, jobs, read, write } = setup();
    await read();
    const shown = new QueryObserver(client, { queryKey: ["jobs"], queryFn: jobs });
    const stop = shown.subscribe(() => undefined);
    client.setQueryData(["jobs"], ["job", "just added"]);
    await write(async () => "saved");
    expect(jobs).toHaveBeenCalledTimes(1);
    expect(shown.getCurrentResult().data).toEqual(["job", "just added"]);
    stop();
  });

  it("has marked them by the time the write's own screen hears of it", async () => {
    const { client, read, write } = setup();
    await read();
    let stale: boolean | undefined;
    await write(
      async () => "saved",
      () => {
        stale = client.getQueryState(["jobs"])?.isInvalidated;
      },
    );
    expect(stale).toBe(true);
  });
});

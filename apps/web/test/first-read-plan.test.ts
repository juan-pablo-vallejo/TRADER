// A screen's first read on the server (server/first-read.tsx), as its decisions: what is
// read, for whom, on which day, and what is sent with the page. The reads here are fakes
// under a real query client, so what is asked and what is dehydrated is the library's own.
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import {
  askerFor,
  planFirstRead,
  requestFor,
  roleOf,
  whoOf,
  type Catalog,
  type Read,
} from "../src/server/first-read-plan";

const SUNDAY_EVENING = Date.UTC(2026, 11, 14, 1, 30); // Sunday 2026-12-13, 20:30 in New York

function fake(key: string, answer: () => unknown) {
  const queryFn = vi.fn(async () => answer());
  return { read: { queryKey: [[key]], queryFn } as Read, queryFn };
}

function setup({
  role = "admin" as "admin" | "worker" | null,
  zone = "America/New_York" as string | null,
  refusal = new Error("failed"),
} = {}) {
  const me = fake("me.get", () => {
    if (role === null) throw refusal;
    return { role };
  });
  const company = fake("company.get", () => {
    if (zone === null) throw new Error("failed");
    return { name: "Co", timezone: zone };
  });
  const pull = fake("sync.pull", () => ({ company: { name: "Co", timezone: zone } }));
  const catalog: Catalog = {
    me: me.read,
    company: (r) => (r === "worker" ? pull.read : company.read),
  };
  const report = vi.fn();
  const asker = askerFor(
    new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } }),
    report,
  );
  return { me, company, pull, catalog, asker, report };
}

const asks = ({ asker, catalog }: ReturnType<typeof setup>) => [asker, catalog] as const;

const keysOf = (plan: Awaited<ReturnType<typeof planFirstRead>>) =>
  plan.kind === "sent" ? plan.state.queries.map((q) => q.queryKey) : [];

describe("the first read", () => {
  it("reads nothing for a move within the browser", () => {
    const make = vi.fn(() => "reads");
    expect(requestFor("empty", make)).toBeNull();
    expect(make).not.toHaveBeenCalled();
    expect(requestFor("document", make)).toBe("reads");
    // A browser that sends no Fetch Metadata is read for, as a document.
    expect(requestFor(null, make)).toBe("reads");
  });

  it("with no reads for this request, sends none and serves no day", async () => {
    const reads = vi.fn(() => []);
    expect(
      await planFirstRead(null, {
        at: SUNDAY_EVENING,
        path: "/schedule",
        reads,
      }),
    ).toEqual({ kind: "none", day: null });
    expect(reads).not.toHaveBeenCalled();
  });

  it("sends a worker who loads an admin's page to their landing before any admin read", async () => {
    const { catalog, asker, me, company, pull } = setup({ role: "worker" });
    const reads = vi.fn(() => [fake("shift.week", () => ({})).read]);
    const plan = await planFirstRead(
      { asker, catalog },
      {
        at: SUNDAY_EVENING,
        path: "/schedule",
        reads,
      },
    );
    expect(plan).toEqual({ kind: "away", to: "/today" });
    expect(me.queryFn).toHaveBeenCalledTimes(1);
    expect(reads).not.toHaveBeenCalled();
    expect(company.queryFn).not.toHaveBeenCalled();
    expect(pull.queryFn).not.toHaveBeenCalled();
  });

  it("sends only the reads this boundary asked for, and only those answered", async () => {
    const { catalog, asker, report } = setup();
    const people = fake("people.list", () => [{ id: "p" }]);
    const broken = fake("job.list", () => {
      throw new Error("down");
    });
    const plan = await planFirstRead(
      { asker, catalog },
      {
        at: SUNDAY_EVENING,
        path: "/schedule",
        reads: () => [people.read, broken.read],
      },
    );
    // The page's boundary: not the shell's me.get or company.get, though both were answered
    // here (the role, the zone); not the failed read, which the browser asks for itself.
    expect(keysOf(plan)).toEqual([[["people.list"]]]);
    expect(report).toHaveBeenCalledTimes(1);
    // The layout's boundary: the shell's two.
    const shell = await planFirstRead(
      { asker, catalog },
      {
        at: SUNDAY_EVENING,
        shell: true,
      },
    );
    expect(keysOf(shell)).toEqual([[["me.get"]], [["company.get"]]]);
  });

  it("serves the company's day, read in the company's zone, to the page's reads", async () => {
    const { catalog, asker } = setup();
    const reads = vi.fn(() => []);
    const plan = await planFirstRead(
      { asker, catalog },
      {
        at: SUNDAY_EVENING,
        path: "/schedule",
        reads,
      },
    );
    expect(reads).toHaveBeenCalledWith("admin", "2026-12-13");
    expect(plan).toMatchObject({ kind: "sent", day: "2026-12-13" });
  });

  it("serves a worker the day of the zone their pull carries", async () => {
    const { catalog, asker, company } = setup({
      role: "worker",
      zone: "America/Los_Angeles",
    });
    const plan = await planFirstRead(
      { asker, catalog },
      {
        at: SUNDAY_EVENING,
        path: "/today",
      },
    );
    expect(plan).toMatchObject({ kind: "sent", day: "2026-12-13" });
    expect(company.queryFn).not.toHaveBeenCalled();
  });

  it("serves no day when the company's zone could not be read", async () => {
    const { catalog, asker } = setup({ zone: null });
    const reads = vi.fn(() => []);
    const plan = await planFirstRead({ asker, catalog }, { at: SUNDAY_EVENING, reads });
    expect(reads).toHaveBeenCalledWith("admin", null);
    expect(plan).toMatchObject({ kind: "sent", day: null });
  });

  it("tells nobody from somebody whose read failed, for the page that says which", async () => {
    expect(await whoOf(...asks(setup({ role: "worker" })))).toBe("worker");
    expect(await whoOf(...asks(setup({ role: null })))).toBe("unread");
    const refusal = Object.assign(new Error("refused"), { code: "UNAUTHORIZED" });
    expect(await whoOf(...asks(setup({ role: null, refusal })))).toBe("nobody");
  });

  it("asks me.get once in a request, a refusal included", async () => {
    const { catalog, asker, me, report } = setup({ role: null });
    // The layout, the layout's boundary and the page's boundary.
    expect(await roleOf(asker, catalog)).toBeUndefined();
    expect(
      await planFirstRead({ asker, catalog }, { at: SUNDAY_EVENING, shell: true }),
    ).toEqual({
      kind: "none",
      day: null,
    });
    expect(
      await planFirstRead({ asker, catalog }, { at: SUNDAY_EVENING, path: "/schedule" }),
    ).toEqual({ kind: "none", day: null });
    expect(me.queryFn).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

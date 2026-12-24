// A kept read keeps its own query (src/admin/kept-provider.tsx): one screen reads one week
// after another, and a write then reads each of them again as itself, never as the one on
// screen.
import type * as React from "react";
import { createElement, useState } from "react";
// @ts-expect-error -- the app draws nothing with react-dom, so its types are not installed
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

type Weeks = { week: (weekStart: string) => Promise<{ weekStart: string }> };
const server = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  // Drawn to a string, a store is read as it stands.
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
}));
vi.mock("expo-router", () => ({ useFocusEffect: () => undefined }));
vi.mock("../../src/config", () => ({ apiUrl: "http://localhost" }));
vi.mock("../../src/api", () => ({
  createApi: (): Weeks => ({
    week: (weekStart) => {
      server.asked.push(weekStart);
      return Promise.resolve({ weekStart });
    },
  }),
}));
vi.mock("../../src/session", () => ({
  headersFor: () => ({}),
  useSession: () => ({ session: { kind: "test" } }),
}));
vi.mock("../../src/sync/provider", () => ({
  useSync: () => ({
    snapshot: null,
    refused: false,
    heard: <T>(answer: Promise<T>) => answer,
  }),
}));

import { READS } from "../../src/admin/kept";
import { KeptProvider, useKept, useWrote } from "../../src/admin/kept-provider";

it("reads each week again as itself after a write, whichever is on screen", async () => {
  // The next week, then this one again, as the arrows over the days go.
  const WEEKS = ["2026-12-28", "2026-12-21"];
  const read: Promise<void>[] = [];
  let wrote!: ReturnType<typeof useWrote>;
  function Schedule() {
    const [at, setAt] = useState(0);
    const weekStart = WEEKS[at]!;
    wrote = useWrote();
    const week = useKept(READS.week(weekStart), (api) =>
      (api as unknown as Weeks).week(weekStart),
    );
    // Read while it is the one on screen, as the screen's focus does.
    if (read.length === at) read.push(week.refresh());
    if (at < WEEKS.length - 1) setAt(at + 1);
    return null;
  }
  renderToStaticMarkup(createElement(KeptProvider, null, createElement(Schedule)));
  await Promise.all(read);
  expect(server.asked).toEqual(WEEKS);

  await wrote("edit");
  expect(server.asked.slice(2)).toEqual(WEEKS);
});

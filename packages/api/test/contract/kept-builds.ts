// The builds of the phone kept here, oldest first. builds/<date>-<commit>/ holds what the
// build sends (calls.json, recorded through the phone's own client by apps/mobile
// test/calls.test.ts) and the shape of what it reads (answers.json, answers.test.ts). A
// build is used for weeks; it is removed from here once TRADER_MIN_BUILD_* has passed it.
// A test hands over the `readFileSync` its calls are read with: `pnpm check:fast` finds the
// tests that read from disk by their own import of node:fs, and runs those every time.
import { readdirSync, type readFileSync } from "node:fs";
import { join } from "node:path";

import type { SuperJSONResult } from "superjson";

export const BUILDS = join(import.meta.dirname, "builds");

export type Recorded = {
  path: string;
  type: "query" | "mutation";
  input: SuperJSONResult;
};

export const builds = (read: typeof readFileSync) =>
  readdirSync(BUILDS)
    .filter((d) => /^\d{4}-\d{2}-\d{2}-[0-9a-f]{7,}$/.test(d))
    .sort()
    .map((dir) => ({
      dir,
      calls: JSON.parse(read(join(BUILDS, dir, "calls.json"), "utf8")) as Recorded[],
    }));

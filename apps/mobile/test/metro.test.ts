// What the phone's bundler does not watch (metro.config.js).
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

const config = createRequire(import.meta.url)("../metro.config.js") as {
  resolver: { blockList: RegExp[] };
};
const leftOut = (path: string) => config.resolver.blockList.some((p) => p.test(path));

describe("what the phone's bundler does not watch", () => {
  it("leaves out the office's build folder, which its dev server writes all the time", () => {
    expect(leftOut("/repo/apps/web/.next")).toBe(true);
    expect(leftOut("/repo/apps/web/.next/dev/types/package.json")).toBe(true);
  });

  it("goes on watching the rest of the workspace, as Expo sets it", () => {
    expect(leftOut("/repo/apps/web/package.json")).toBe(false);
    expect(leftOut("/repo/apps/web/src/server/router.ts")).toBe(false);
  });

  it("keeps what Expo leaves out, in patterns Metro can join: all of the same flags", () => {
    expect(leftOut("/repo/apps/mobile/src/__tests__/clock.ts")).toBe(true);
    expect(new Set(config.resolver.blockList.map((p) => p.flags)).size).toBe(1);
  });
});

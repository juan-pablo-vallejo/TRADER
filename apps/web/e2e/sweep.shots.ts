// One web cell of the sweep (sweep.config.ts names them): every catalogue entry in English
// and in Spanish, each saved as a picture and a view tree (collect.ts) under
// SWEEP_OUT/web-<cell>-<language>/, for scripts/sweep/check.mjs and the gallery. Beside
// what check.mjs reads from the tree, the collector's own faults ride in the tree: axe's
// serious and critical findings, a Tab stop with no ring or out of order, an error the page
// logged, sideways scroll, an animation under reduced motion. An entry that cannot be
// reached is a fault of its own.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { collect, type Tree } from "./collect";
import { reach, release, signedIn } from "./reach";
import { CATALOGS, SCREENS, type Lang } from "./screens";
import { tabWalk } from "./tab-walk";

const out = process.env.SWEEP_OUT ?? "";
const frame = process.env.SWEEP_PASS === "frame";
const LANGS: Lang[] = ["en", "es"];

// The catalogue's own strings that end in an ellipsis: said so on purpose.
const ellipses = (lang: Lang): string[] => {
  const found: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string" && /(…|\.\.\.)$/.test(v)) found.push(v);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(CATALOGS[lang]);
  return found;
};

// SWEEP_SCREENS narrows a run to some entries, to try a change; such a run is partial.
const only = (process.env.SWEEP_SCREENS ?? "").split(/\s+/).filter(Boolean);
const entries = SCREENS.filter(
  (e) =>
    (frame ? e.area === "auth" : e.area !== "auth") &&
    (only.length === 0 || only.includes(e.name)),
);

// A cell's record (cell.json), as the phone's (scripts/sweep/phone.mjs): the run's tree and
// fingerprint, and for each pass the entries it sets out to picture, those done, and the spans
// it ran in. Rewritten after each entry; a pass started again on the same tree skips what it
// has, so a stopped run goes on where it stopped; a record of another tree starts over.
type Pass = { expected: string[]; done: string[]; spans: [number, number][] };
type CellRecord = {
  platform: "web";
  tree: string;
  fingerprint: string;
  passes: Record<string, Pass>;
  screens: number;
  seconds: number;
};
const runTree = process.env.SWEEP_TREE ?? "unknown";
const fingerprint = process.env.SWEEP_FINGERPRINT ?? "unknown";
const readRecord = (dir: string): CellRecord | null => {
  try {
    return JSON.parse(readFileSync(join(dir, "cell.json"), "utf8")) as CellRecord;
  } catch {
    return null;
  }
};
const writeRecord = (dir: string, r: CellRecord) => {
  const passes = Object.values(r.passes);
  r.screens = passes.reduce((s, p) => s + p.done.length, 0);
  r.seconds = Math.round(
    passes.flatMap((p) => p.spans).reduce((s, [a, b]) => s + (b - a), 0) / 1000,
  );
  writeFileSync(join(dir, "cell.json.tmp"), JSON.stringify(r));
  renameSync(join(dir, "cell.json.tmp"), join(dir, "cell.json"));
};

test("every catalogue entry, pictured and read", async ({ browser }, info) => {
  expect(out, "SWEEP_OUT is set").not.toBe("");
  const use = info.project.use;
  const origin = new URL(use.baseURL ?? "").origin;
  const width = use.viewport?.width ?? 1280;
  const pass = frame ? "frame" : "main";
  const these = entries.filter((e) => !(e.narrowOnly === true && width >= 768));
  for (const lang of LANGS) {
    const dir = join(out, `web-${info.project.name}-${lang}`);
    mkdirSync(dir, { recursive: true });
    let record = readRecord(dir);
    const whole =
      record !== null &&
      Object.values(record.passes).every((p) =>
        p.expected.every((e) => p.done.includes(e)),
      );
    if (record === null || (record.tree !== runTree && !whole))
      record = {
        platform: "web",
        tree: runTree,
        fingerprint,
        passes: {},
        screens: 0,
        seconds: 0,
      };
    const mine: Pass = (record.passes[pass] ??= { expected: [], done: [], spans: [] });
    mine.expected = these.map((e) => e.name);
    const span: [number, number] = [Date.now(), Date.now()];
    mine.spans.push(span);
    const allowed = ellipses(lang);
    const pages = new Map<string, { page: Page; logged: string[] }>();
    for (const entry of these) {
      if (mine.done.includes(entry.name) && existsSync(join(dir, `${entry.name}.json`)))
        continue;
      const key = String(entry.as);
      let held = pages.get(key);
      if (held === undefined) {
        const page = await signedIn(browser, origin, entry.as, lang, {
          viewport: use.viewport,
          deviceScaleFactor: use.deviceScaleFactor,
          reducedMotion: "reduce",
          userAgent: use.userAgent,
        });
        // Each message whole: what is let pass below is told by a message's end. The
        // browser's own line for a request that failed does not say which, so its address
        // is added.
        const logged: string[] = [];
        page.on("console", (m) => {
          if (m.type() !== "error") return;
          const words = m.text().split("\n")[0]!;
          logged.push(
            words.startsWith("Failed to load") ? `${words} ${m.location().url}` : words,
          );
        });
        page.on("pageerror", (e) => logged.push(`thrown: ${e.message}`));
        held = { page, logged };
        pages.set(key, held);
      }
      const { page, logged } = held;
      logged.length = 0;
      let tree: Tree;
      try {
        await reach(page, entry, lang);
        await page.screenshot({ path: join(dir, `${entry.name}.png`), fullPage: true });
        tree = await collect(page, allowed);
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations) {
          if (v.impact === "serious" || v.impact === "critical")
            tree.faults.push(`axe ${v.id}: ${v.nodes.length} element(s)`);
        }
        if (entry.open === undefined && entry.state === undefined) {
          tree.faults.push(...new Set(await tabWalk(page)));
        }
        // A held or refused request is the state asked for, not a fault of the page's.
        // So is the browser's own line for a page that answers as its entry says (a 404).
        if (entry.state === undefined)
          tree.faults.push(
            ...logged
              .filter(
                (l) =>
                  entry.status === undefined ||
                  !l.includes(`the server responded with a status of ${entry.status} `),
              )
              // WebKit's words for a request of this same server's that the move to this
              // entry cut off (a link's prefetch, a read on its way): no fault of the page.
              .filter(
                (l) =>
                  !/due to access control checks|Failed to fetch RSC payload/.test(l),
              )
              // And its line for the one call the entry cuts (network.ts).
              .filter((l) => entry.cut === undefined || !l.includes(entry.cut))
              .map((l) => `logged: ${l.slice(0, 600)}`),
          );
      } catch (error) {
        await page
          .screenshot({ path: join(dir, `${entry.name}.png`) })
          .catch(() => undefined);
        tree = {
          platform: "web",
          width,
          height: 0,
          layoutWidth: width,
          nodes: [],
          faults: [`not reached: ${(error as Error).message.split("\n")[0]}`],
        };
      }
      await release(page, entry, lang);
      // Left before the next entry begins: what this page still says as its requests are cut
      // off would count against that one.
      await page.goto("about:blank").catch(() => undefined);
      writeFileSync(join(dir, `${entry.name}.json`), JSON.stringify(tree));
      if (!mine.done.includes(entry.name)) mine.done.push(entry.name);
      span[1] = Date.now();
      writeRecord(dir, record);
    }
    for (const { page } of pages.values()) await page.context().close();
    span[1] = Date.now();
    writeRecord(dir, record);
  }
});

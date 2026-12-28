// The office's gates, over the whole catalogue (screens.ts), in the office suite
// (local.config.ts, `trader-ws e2e`), in both languages:
//
// - axe at 390 and 1280: no serious or critical violation;
// - nothing scrolls sideways at 390, 768 or 1280;
// - a Tab walk on every screen: each stop shows its focus ring, and the stops follow the
//   page's own order.
//
// An entry marked `twice` (states.ts) is looked at twice and not six times: at 390 in Spanish,
// whose words are the longer ones, and at 1280 in English. Together they take ten minutes;
// six times each would take half an hour.
//
// A page whose shape changes at another width too says which (`widths`, screens.ts), and is
// looked at there besides, in both languages, or in Spanish alone where it is marked `twice`.
//
// LOOK_SCREENS narrows a run to some entries, to try a change; such a run is partial, and
// says so.
//
// KNOWN lists the faults still open; it only shrinks. A
// fault outside it fails the run, and so does a listed fault no longer seen.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { reach, release, signedIn, viewportOf } from "./reach";
import { SCREENS, type Entry, type Lang } from "./screens";
import { tabWalk } from "./tab-walk";

const LANGS: Lang[] = ["en", "es"];
const WIDTHS = [390, 768, 1280];
// Where an entry marked `twice` is looked at.
const TWICE = ["390 es", "1280 en"];

// As the run says them, less the count: how many rows a page holds goes by the day.
const KNOWN: readonly string[] = [
  // The week that stands while another is read is dimmed (schedule.module.css), its words
  // with it.
  "schedule-week-loading 1280 en: axe color-contrast",
  "schedule-week-loading 390 es: axe color-contrast",
];
const uncounted = (fault: string) => fault.replace(/ \(\d+\)$/, "");

const sideways = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });

// The office and public entries; sign-in's frame needs its own server (look.local.config.ts).
const only = (process.env.LOOK_SCREENS ?? "").split(/\s+/).filter(Boolean);
const ENTRIES = SCREENS.filter(
  (e) => e.area !== "auth" && (only.length === 0 || only.includes(e.name)),
);
const known = KNOWN.filter((k) => ENTRIES.some((e) => k.startsWith(`${e.name} `)));

// Whether an entry is looked at there.
const looked = (entry: Entry, width: number, lang: Lang): boolean => {
  if (entry.narrowOnly === true && width >= 768) return false;
  if (entry.twice !== true) return true;
  return WIDTHS.includes(width) ? TWICE.includes(`${width} ${lang}`) : lang === "es";
};

test("every screen and state: axe, no sideways scroll, a visible focus in order", async ({
  browser,
}) => {
  // Twenty minutes, and thirty seconds for each step that cannot be taken: the faults are said
  // at the end.
  test.setTimeout(7_200_000);
  if (only.length > 0) console.log(`screens: partial, ${ENTRIES.length} entries`);
  expect(ENTRIES.length, "the run names at least one entry").toBeGreaterThan(0);
  const found: string[] = [];
  for (const lang of LANGS) {
    const pages = new Map<string, Page>();
    for (const entry of ENTRIES) {
      const key = String(entry.as);
      let page = pages.get(key);
      if (page === undefined) {
        const origin = new URL(test.info().project.use.baseURL ?? "").origin;
        // Under reduced motion: a colour measured half way through its transition (a button
        // turning from Add to Close) is no colour the page shows at rest.
        page = await signedIn(browser, origin, entry.as, lang, {
          reducedMotion: "reduce",
        });
        pages.set(key, page);
      }
      for (const width of [...WIDTHS, ...(entry.widths ?? [])]) {
        if (!looked(entry, width, lang)) continue;
        const at = `${entry.name} ${width} ${lang}`;
        try {
          await page.setViewportSize(viewportOf(width));
          await reach(page, entry, lang);
        } catch (error) {
          found.push(`${at}: not reached: ${(error as Error).message.split("\n")[0]}`);
          await release(page, entry, lang);
          continue;
        }
        const over = await sideways(page);
        if (over > 0) found.push(`${at}: scrolls sideways by ${over} px`);
        if (width !== 768) {
          const { violations } = await new AxeBuilder({ page }).analyze();
          for (const v of violations) {
            if (v.impact === "serious" || v.impact === "critical") {
              found.push(`${at}: axe ${v.id} (${v.nodes.length})`);
            }
          }
        }
        if (entry.open === undefined && entry.state === undefined) {
          for (const fault of new Set(await tabWalk(page))) found.push(`${at}: ${fault}`);
        }
        await release(page, entry, lang);
      }
    }
    for (const page of pages.values()) await page.context().close();
  }
  const fresh = found.filter((f) => !known.includes(uncounted(f)));
  const gone = known.filter((k) => !found.some((f) => uncounted(f) === k));
  console.log(
    `screens: ${found.length} faults, ${fresh.length} not known, ${gone.length} gone`,
  );
  for (const f of fresh) console.log(`  new: ${f}`);
  for (const f of gone) console.log(`  gone: ${f}`);
  expect({ fresh, gone }).toEqual({ fresh: [], gone: [] });
});

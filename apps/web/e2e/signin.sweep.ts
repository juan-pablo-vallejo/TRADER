// One sign-in cell of the sweep (signin.sweep.config.ts): Clerk's states of the office's
// sign-in in English and Spanish, each saved as a picture and a view tree under
// SWEEP_OUT/signin-<cell>-<language>/, as sweep.shots.ts saves the web cells'. The suite's
// admin number is in Clerk's fictional range, so no text is sent and every code is 424242
// (Clerk's documentation, Test emails and phones, read 2026-11-27); it is typed, never printed.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { collect, type Tree } from "./collect";
import { CATALOGS, type Lang } from "./screens";

const out = process.env.SWEEP_OUT ?? "";
const PHONE = process.env.E2E_ADMIN_PHONE ?? "";
const NOBODY = "nobody.invited+clerk_test@example.com";

async function open(page: Page): Promise<void> {
  await page.goto("/sign-in");
  await page.waitForFunction(
    () => (window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded === true,
    undefined,
    { timeout: 60_000 },
  );
}

const send = async (page: Page, address: string) => {
  await page.locator("#sign-in-address").fill(address);
  await page.locator("#sign-in-address").press("Enter");
};

// Each state, from a fresh sign-in page.
const STATES: Record<string, (page: Page, lang: Lang) => Promise<void>> = {
  "sign-in-not-added": async (page) => {
    await send(page, NOBODY);
    await page.locator("#sign-in-note").waitFor();
  },
  "sign-in-code": async (page) => {
    await send(page, PHONE);
    await page.locator("#sign-in-code").waitFor();
  },
  "sign-in-code-refused": async (page) => {
    await send(page, PHONE);
    await page.locator("#sign-in-code").fill("000000");
    await page.locator("#sign-in-code").press("Enter");
    await page
      .locator('#sign-in-code[aria-invalid="true"], [role="alert"]')
      .first()
      .waitFor();
  },
  "sign-in-new-code": async (page, lang) => {
    await send(page, PHONE);
    await page.locator("#sign-in-code").waitFor();
    const again = page.getByRole("button", { name: CATALOGS[lang].signInForm.resend });
    await again.waitFor({ timeout: 90_000 });
    await again.click();
    // The state is the sentence that says a new code went out.
    await page
      .getByRole("status")
      .filter({ hasText: CATALOGS[lang].signInForm.codeResent })
      .waitFor();
  },
};

// A cell's record, as sweep.shots.ts keeps it: one pass, its states, those done, its spans,
// and where Clerk refused to send a code because too many were asked for (a 429 on
// prepare_first_factor, docs/TASKS.md), that refusal quoted, for the verdict to name. A state
// so stopped is not done, and runs again when the sweep is started again.
type Pass = { expected: string[]; done: string[]; spans: [number, number][] };
type CellRecord = {
  platform: "web";
  tree: string;
  fingerprint: string;
  passes: Record<string, Pass>;
  limit?: string;
  screens: number;
  seconds: number;
};
const runTree = process.env.SWEEP_TREE ?? "unknown";
const fingerprint = process.env.SWEEP_FINGERPRINT ?? "unknown";

test("sign-in's states with Clerk, pictured and read", async ({ browser }, info) => {
  expect(out, "SWEEP_OUT is set").not.toBe("");
  for (const lang of ["en", "es"] as const) {
    const dir = join(out, `signin-${info.project.name}-${lang}`);
    mkdirSync(dir, { recursive: true });
    let record: CellRecord | null;
    try {
      record = JSON.parse(readFileSync(join(dir, "cell.json"), "utf8")) as CellRecord;
    } catch {
      record = null;
    }
    const names = Object.keys(STATES);
    const was = record?.passes.clerk;
    if (
      record === null ||
      (record.tree !== runTree && !names.every((n) => was?.done.includes(n)))
    )
      record = {
        platform: "web",
        tree: runTree,
        fingerprint,
        passes: {},
        screens: 0,
        seconds: 0,
      };
    const mine: Pass = (record.passes.clerk ??= { expected: names, done: [], spans: [] });
    mine.expected = names;
    delete record.limit;
    const span: [number, number] = [Date.now(), Date.now()];
    mine.spans.push(span);
    const save = (r: CellRecord) => {
      r.screens = mine.done.length;
      r.seconds = Math.round(mine.spans.reduce((s, [a, b]) => s + (b - a), 0) / 1000);
      writeFileSync(join(dir, "cell.json.tmp"), JSON.stringify(r));
      renameSync(join(dir, "cell.json.tmp"), join(dir, "cell.json"));
    };
    for (const [name, reach] of Object.entries(STATES)) {
      if (mine.done.includes(name) && existsSync(join(dir, `${name}.json`))) continue;
      const context = await browser.newContext({
        ...info.project.use,
        reducedMotion: "reduce",
      });
      await context.addCookies([
        { name: "trader_lang", value: lang, url: info.project.use.baseURL ?? "" },
      ]);
      const page = await context.newPage();
      let limited: string | null = null;
      page.on("response", (r) => {
        if (r.status() === 429 && r.url().includes("prepare_first_factor"))
          void r
            .text()
            .catch(() => "")
            .then((body) => {
              limited = `429 ${new URL(r.url()).pathname}: ${body.slice(0, 200)}`;
            });
      });
      let tree: Tree;
      try {
        await open(page);
        await reach(page, lang);
        await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true });
        tree = await collect(page, []);
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations) {
          if (v.impact === "serious" || v.impact === "critical")
            tree.faults.push(`axe ${v.id}: ${v.nodes.length} element(s)`);
        }
      } catch (error) {
        await page.screenshot({ path: join(dir, `${name}.png`) }).catch(() => undefined);
        const width = info.project.use.viewport?.width ?? 0;
        tree = {
          platform: "web",
          width,
          height: 0,
          layoutWidth: width,
          nodes: [],
          faults: [`not reached: ${(error as Error).message.split("\n")[0]}`],
        };
      }
      await context.close();
      span[1] = Date.now();
      // Stopped at Clerk's limit: no tree, the refusal kept, and the state left to a run after.
      if (limited !== null) {
        record.limit = limited;
        save(record);
        continue;
      }
      writeFileSync(join(dir, `${name}.json`), JSON.stringify(tree));
      if (!mine.done.includes(name)) mine.done.push(name);
      save(record);
    }
    save(record);
  }
});

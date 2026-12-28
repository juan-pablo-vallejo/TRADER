// How soon Today, Schedule and Invoices show their first row of real data, signed in as the
// demo admin through the development sign-in, at 1280 wide (first-row.config.ts). For each
// screen: from the navigation's start to the moment a row of the screen's own data is in
// the DOM, read by a MutationObserver the page carries from its first byte, so the time is
// the page's own clock (`performance.now()`, zero at the navigation's start). Cold is the
// screen's first request after the server started; warm is its third. Each request is a
// full page load in a fresh tab, so no browser cache of the office's carries a list from
// one to the next. Printed as a table; written as JSON to FIRST_ROW_FILE when set.
import { writeFileSync } from "node:fs";

import { expect, test, type BrowserContext } from "@playwright/test";

import { uuidv7 } from "../src/app/uuidv7";

const ADMIN = "office@demo.invalid";
const ROUNDS = 3;
const file = process.env.FIRST_ROW_FILE ?? "";

// A row of the screen's own data, never a placeholder: a table of placeholder rows is hidden
// from a screen reader (data-table.tsx), and other placeholders are divs (loading-rows.tsx).
const SCREENS: { path: string; row: string }[] = [
  // Today's Needs attention and Money are lists: people, jobs and money.
  { path: "/today", row: "main ul li" },
  // A person's row, never the line that says nobody works on a day.
  { path: "/schedule", row: "main table:not([aria-hidden]) tbody tr:has(th)" },
  { path: "/invoices", row: "main table:not([aria-hidden]) tbody tr" },
];

// Carried into every page before its first script: the first time `row` matches.
function watchRow(row: string) {
  const w = window as unknown as { __firstRow?: number; __firstRowText?: string };
  const seen = () => {
    if (w.__firstRow !== undefined) return true;
    const found = document.querySelector(row);
    if (found === null) return false;
    w.__firstRow = performance.now();
    w.__firstRowText = (found.textContent ?? "").trim().slice(0, 60);
    return true;
  };
  const observer = new MutationObserver(() => {
    if (seen()) observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
}

async function timed(
  context: BrowserContext,
  path: string,
  row: string,
): Promise<{ ms: number; text: string }> {
  const page = await context.newPage();
  await page.addInitScript(watchRow, row);
  await page.goto(path, { waitUntil: "commit" });
  const handle = await page.waitForFunction(
    () => {
      const w = window as unknown as { __firstRow?: number; __firstRowText?: string };
      return w.__firstRow === undefined
        ? null
        : { ms: w.__firstRow, text: w.__firstRowText ?? "" };
    },
    undefined,
    { timeout: 120_000, polling: 50 },
  );
  const value = (await handle.jsonValue()) as { ms: number; text: string };
  await page.close();
  return { ms: Math.round(value.ms), text: value.text };
}

test("the first row of Today, Schedule and Invoices, timed", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto("/dev-signin");
  await page.locator("#email").fill(ADMIN);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The sign-in lands on Today: the address is taken before that page is asked for, so
  // Today's first timed request is still its first.
  await page.waitForURL((url) => !url.pathname.startsWith("/dev-signin"), {
    waitUntil: "commit",
  });
  await page.close();

  // The demo holds no invoice: one draft, written through the API, so Invoices has a row.
  // Only the API's route is compiled by it; no screen is asked for.
  const api = await context.newPage();
  await api.goto("/api/ready");
  const made = await api.evaluate(async (id) => {
    const jobs = await fetch("/api/trpc/job.list").then((r) => r.json());
    const jobId = (jobs as { result: { data: { json: { id: string }[] } } }).result.data
      .json[0]!.id;
    const res = await fetch("/api/trpc/invoice.create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: { id, jobId, currency: "USD" } }),
    });
    return res.status;
  }, uuidv7());
  expect(made, "a draft invoice is written").toBe(200);
  await api.close();

  const results: { path: string; round: number; ms: number; text: string }[] = [];
  for (const { path, row } of SCREENS) {
    for (let round = 1; round <= ROUNDS; round++) {
      const { ms, text } = await timed(context, path, row);
      results.push({ path, round, ms, text });
    }
  }
  await context.close();

  if (file !== "") writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`);
  console.log("screen | cold ms (1st) | warm ms (3rd) | first row");
  for (const { path } of SCREENS) {
    const of = results.filter((r) => r.path === path);
    console.log(
      `${path} | ${of[0]!.ms} | ${of[ROUNDS - 1]!.ms} | ${of[ROUNDS - 1]!.text}`,
    );
  }
});

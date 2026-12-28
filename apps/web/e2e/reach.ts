// How a catalogue entry (screens.ts) is reached, for the three that open them: the look
// harness (look.shots.ts), the gates (screens.local.ts) and the sweep (sweep.shots.ts). A
// page per person and language, signed in through `/dev-signin`; then the entry's address,
// its network state, and its `open` step.
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";

import { go } from "./go";
import { CATALOGS, EMAILS, type As, type Entry, type Lang } from "./screens";

const API = "**/api/trpc/**";

export async function signedIn(
  browser: Browser,
  origin: string,
  as: As,
  lang: Lang,
  options: BrowserContextOptions = {},
): Promise<Page> {
  const context = await browser.newContext({ baseURL: origin, ...options });
  await context.addCookies([{ name: "trader_lang", value: lang, url: origin }]);
  const page = await context.newPage();
  if (as !== null) {
    await go(page, "/dev-signin");
    await page.locator("#email").fill(EMAILS[as]);
    await page.locator('button[type="submit"]').first().click();
    await page.waitForURL((url) => !url.pathname.startsWith("/dev-signin"));
    // The screen sign-in lands on is let finish its reads: a move made while they are
    // on their way cuts them off, which WebKit throws into the next entry's record.
    await page
      .waitForLoadState("networkidle", { timeout: 15_000 })
      .catch(() => undefined);
  }
  return page;
}

// The widths a picture is taken at: LOOK_WIDTHS, or the three every change is looked at.
export const WIDTHS = (process.env.LOOK_WIDTHS ?? "390 768 1280")
  .split(/\s+/)
  .map(Number)
  .filter((width) => width >= 320);

export const viewportOf = (width: number) => ({
  width,
  height: width < 768 ? 844 : 900,
});

// The entry on screen, as a person would have it; its network state stays held until
// `release`.
export async function reach(page: Page, entry: Entry, lang: Lang): Promise<void> {
  const t = CATALOGS[lang];
  if (entry.state !== undefined) {
    // A page opened in the browser comes with its first read (server/first-read.tsx): a
    // first load and a failed load are what a move within the office meets, to a screen
    // its cache does not hold yet. So the move is made from Settings, by the menu's own
    // link, with the API held or refused from there on.
    await go(page, "/settings");
    await page
      .waitForLoadState("networkidle", { timeout: 15_000 })
      .catch(() => undefined);
  }
  if (entry.state === "first-load") await page.route(API, () => undefined);
  if (entry.state === "failure") await page.route(API, (route) => route.abort());
  if (entry.state === undefined) await go(page, entry.path);
  else {
    // A click the link takes as a person's, whether or not the narrow menu shows it.
    await page.locator(`nav a[href="${entry.path}"]`).dispatchEvent("click");
    await page.waitForURL((url) => url.pathname === entry.path);
  }
  if (entry.state === "first-load") {
    await page.waitForTimeout(1_500);
  } else if (entry.state === "failure") {
    await page.getByText(t.loadFailed).first().waitFor({ timeout: 30_000 });
  } else {
    await page
      .waitForLoadState("networkidle", { timeout: 15_000 })
      .catch(() => undefined);
  }
  if (entry.open !== undefined) {
    await entry.open(page, t);
    // A panel that loads its own rows is pictured with them.
    await page
      .getByRole("dialog")
      .getByRole("status", { name: t.loadingRows })
      .waitFor({ state: "detached", timeout: 30_000 })
      .catch(() => undefined);
    await page
      .waitForLoadState("networkidle", { timeout: 15_000 })
      .catch(() => undefined);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // From its top: the header stays in view wherever the page was scrolled to, and a picture
  // of the whole page would show it there, over what it lies on.
  await page.evaluate(() => window.scrollTo(0, 0));
  await noBadge(page);
}

// `next dev`'s own badge is no part of the page. Removed, not hidden by a style tag: a
// public page's policy admits no inline style, so the page refuses the tag.
export async function noBadge(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const badge of document.querySelectorAll("nextjs-portal")) badge.remove();
  });
}

// The network let go, and what the entry changed put back.
export async function release(page: Page, entry?: Entry, lang?: Lang): Promise<void> {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  if (entry?.after !== undefined && lang !== undefined) {
    await entry.after(page, CATALOGS[lang]).catch(() => undefined);
  }
}

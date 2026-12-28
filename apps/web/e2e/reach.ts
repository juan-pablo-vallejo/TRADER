// How a catalogue entry (screens.ts) is reached, for the three that open them: the look
// harness (look.shots.ts), the gates (screens.local.ts) and the sweep (sweep.shots.ts). A
// page per person and language, signed in through `/dev-signin`; then the entry's address,
// its network state (network.ts), and its `open` step.
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import type { PullOutput } from "@trader/api/contract";

import { PULL_INPUT } from "../src/app/pull-input";
import { go } from "./go";
import { network, refuseKept } from "./network";
import { CATALOGS, EMAILS, type As, type Entry, type Lang } from "./screens";

const API = "**/api/trpc/**";

// The zone of the signed-in person's company, as their own snapshot says it; none for a
// person no company has added, whose snapshot is refused.
const companyZone = (page: Page): Promise<string | undefined> =>
  page.evaluate(async (input) => {
    const asked = encodeURIComponent(JSON.stringify({ 0: { json: input } }));
    const answer = await fetch(`/api/trpc/sync.pull?batch=1&input=${asked}`);
    const [pulled] = (await answer.json()) as [
      { result?: { data: { json: PullOutput } } },
    ];
    return pulled.result?.data.json.company.timezone;
  }, PULL_INPUT);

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
    // The office takes the browser's own day for today, and a company of the harness's keeps
    // a zone of its own (look-rows.ts): its people's browser is one that sits there.
    const timezoneId = await companyZone(page);
    if (timezoneId?.startsWith("Etc/") === true) {
      const storageState = await context.storageState();
      await context.close();
      const there = { baseURL: origin, ...options, timezoneId, storageState };
      return (await browser.newContext(there)).newPage();
    }
  }
  return page;
}

// The widths a picture is taken at: LOOK_WIDTHS, or the three every change is looked at.
const asked = process.env.LOOK_WIDTHS;
export const WIDTHS = (asked ?? "390 768 1280")
  .split(/\s+/)
  .map(Number)
  .filter((width) => width >= 320);
// An entry's own: with no widths asked for, those its shape changes at too (screens.ts).
export const widthsOf = (entry: Entry): number[] =>
  asked === undefined ? [...WIDTHS, ...(entry.widths ?? [])] : WIDTHS;

export const viewportOf = (width: number) => ({
  width,
  height: width < 768 ? 844 : 900,
});

// A page outside the office whose own script fails as soon as it is drawn: once, at the
// homepage's watch on a strip of photos or at the focus a title is given, whichever comes
// first. The page that then says so has a title to focus too, and that is let be.
const broken = new WeakMap<Page, { dispose: () => Promise<void> }>();
function breaks(): void {
  let failed = false;
  const fail = () => {
    failed = true;
    throw new Error("The page's own script failed, as the harness asked");
  };
  const { observe } = ResizeObserver.prototype;
  ResizeObserver.prototype.observe = function (element, options) {
    if (!failed && element.matches("main [role=group]")) fail();
    observe.call(this, element, options);
  };
  const { focus } = HTMLElement.prototype;
  HTMLElement.prototype.focus = function (options) {
    if (!failed && this.tagName === "H1") fail();
    focus.call(this, options);
  };
}

// The entry on screen, as a person would have it; its network state stays held until
// `release`.
export async function reach(page: Page, entry: Entry, lang: Lang): Promise<void> {
  const t = CATALOGS[lang];
  // From the page's opening where its first reads are the browser's own; else once it stands,
  // for what `open` does there.
  if (entry.unread === true) await network(page, entry);
  // Within the office a state is met by a move; elsewhere the page is opened in it.
  const moves = entry.state !== undefined && entry.area === "office";
  if (entry.state === "throws" && !moves)
    broken.set(page, await page.addInitScript(breaks));
  if (moves) {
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
  if (entry.state === "throws" && moves) {
    const nothing = { result: { data: { json: null } } };
    await page.route(API, (route) => {
      const calls = new URL(route.request().url()).pathname.split(",");
      return route.fulfill({ json: calls.map(() => nothing) });
    });
  }
  if (!moves) await go(page, entry.path);
  else {
    // A click the link takes as a person's, whether or not the narrow menu shows it.
    await page
      .locator(`nav a[href="${entry.path}"]`)
      .dispatchEvent("click", { detail: 1 });
    await page.waitForURL((url) => url.pathname === entry.path);
  }
  if (entry.state === "first-load") {
    await page.waitForTimeout(1_500);
  } else if (entry.state === "failure") {
    await page.getByText(t.loadFailed).first().waitFor({ timeout: 30_000 });
  } else if (entry.state === "throws") {
    await page.getByRole("heading", { name: t.pageError }).waitFor({ timeout: 30_000 });
  } else {
    await page
      .waitForLoadState("networkidle", { timeout: 15_000 })
      .catch(() => undefined);
  }
  if (entry.unread !== true) await network(page, entry);
  if (entry.open !== undefined) {
    await entry.open(page, t);
    // A panel that loads its own rows is pictured with them, but where they never come:
    // `open` has then waited for what shows meanwhile.
    if (entry.held === undefined) {
      await page
        .getByRole("dialog")
        .getByRole("status", { name: t.loadingRows })
        .waitFor({ state: "detached", timeout: 30_000 })
        .catch(() => undefined);
      await page
        .waitForLoadState("networkidle", { timeout: 15_000 })
        .catch(() => undefined);
    }
  }
  // A move to a record takes the page's title off, and puts the record's on as it comes.
  await page
    .waitForFunction(() => document.title.trim() !== "", undefined, { timeout: 15_000 })
    .catch(() => undefined);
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

// The page as a picture: whole, but with a panel or a menu open, the window's own. To draw
// past a window's foot the browser makes it one pixel wide for a moment, and what stands in
// another place in a narrow window would close the question it asks.
export async function pictured(page: Page, path: string): Promise<void> {
  const open = await page.locator("dialog[open]").count();
  await page.screenshot({ path, fullPage: open === 0 });
}

// The network let go, and what the entry changed put back.
export async function release(page: Page, entry?: Entry, lang?: Lang): Promise<void> {
  await refuseKept(page);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await broken.get(page)?.dispose();
  broken.delete(page);
  if (entry?.after !== undefined && lang !== undefined) {
    await entry.after(page, CATALOGS[lang]).catch(() => undefined);
    // The way back may have failed, and every page after this one would be in the other
    // language.
    if (page.url().startsWith("http")) {
      const url = new URL(page.url()).origin;
      await page.context().addCookies([{ name: "trader_lang", value: lang, url }]);
    }
  }
}

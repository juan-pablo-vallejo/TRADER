// The public pages, the pages that say no, the person's menu and search, in a real browser
// against the demo data (local.config.ts): what only a drawn page can say of them.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { go } from "./go";
import { CATALOGS, EMAILS, type Lang } from "./screens";
import { signedIn } from "./reach";

const LANGS: Lang[] = ["en", "es"];
const originOf = () => new URL(test.info().project.use.baseURL ?? "").origin;

const box = async (of: Locator) => {
  const found = await of.boundingBox();
  if (found === null) throw new Error(`nothing drawn at ${of}`);
  return found;
};

// To a screen of the office, once its own listeners are there to hear a key.
const ready = async (page: Page, path: string) => {
  await go(page, path);
  await page.waitForLoadState("networkidle");
};

const sideways = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

// WCAG 1.4.12: a reader's own spacing, which nothing may be lost to. Through a sheet the
// script makes, because a public page's policy admits no style tag.
const spacedOut = (page: Page) =>
  page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }",
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });

// What a control is drawn on in the frame after the press goes down, and at rest.
async function pressedGround(page: Page, control: Locator, part?: "::after") {
  await control.scrollIntoViewIfNeeded();
  const ground = () =>
    control.evaluate(
      (element, pseudo) => getComputedStyle(element, pseudo).backgroundColor,
      part,
    );
  const at = await box(control);
  await page.mouse.move(at.x + Math.min(at.width / 2, 20), at.y + at.height / 2);
  await page.waitForTimeout(200);
  const rest = await ground();
  await page.mouse.down();
  const pressed = await ground();
  // Let go somewhere else, so nothing is followed.
  await page.mouse.move(1, 1);
  await page.mouse.up();
  return { rest, pressed };
}

test.describe("the homepage", () => {
  test("Before and after begins in a laptop's first view, the photo and the four facts at their measures", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const page = await signedIn(browser, originOf(), null, lang);
      await page.setViewportSize({ width: 1280, height: 800 });
      await go(page, "/");
      const headline = page.getByRole("heading", { level: 1 });
      const type = await headline.evaluate((h) => {
        const s = getComputedStyle(h);
        return [
          s.fontSize,
          Math.round(parseFloat(s.lineHeight)),
          s.getPropertyValue("font-optical-sizing"),
        ];
      });
      expect(type).toEqual(["48px", 52, "none"]);
      const heading = page.getByRole("heading", { name: t.home.beforeAfter });
      const begins = await box(heading);
      expect([lang, begins.y + begins.height <= 800]).toEqual([lang, true]);
      const photo = await box(page.locator("main section img").first());
      // As tall as the ratio, or as the words where a language's are taller.
      expect(photo.height).toBeGreaterThanOrEqual(467);
      if (lang === "en") expect(photo.height).toBeLessThanOrEqual(469);
      const chips = page.locator("main > ul > li");
      await expect(chips).toHaveCount(4);
      const tops = await chips.evaluateAll((all) =>
        all.map((li) => [
          Math.round(li.getBoundingClientRect().top),
          getComputedStyle(li, "::before").height,
        ]),
      );
      expect(new Set(tops.map(([top]) => top)).size).toBe(1);
      expect(new Set(tops.map(([, height]) => height))).toEqual(new Set(["32px"]));
      await page.context().close();
    }
  });

  test("on a phone the photo is a quarter lower, the facts stand two to a row with none cut, and See it finished is under its pair", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const page = await signedIn(browser, originOf(), null, lang);
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await go(page, "/");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const at = `${lang} at ${width}`;
        if (width === 390) {
          const photo = await box(page.locator("main section img").first());
          expect([at, Math.round(photo.height)]).toEqual([at, 232]);
        }
        const facts = await page.locator("main > ul > li").evaluateAll((all) =>
          all.map((li) => {
            const figure = li.querySelector("strong")!;
            const line = parseFloat(getComputedStyle(figure).lineHeight);
            const words = document.createRange();
            words.selectNodeContents(figure);
            return {
              top: Math.round(li.getBoundingClientRect().top),
              block: getComputedStyle(li, "::before").height,
              lines: Math.round(figure.getBoundingClientRect().height / line),
              cut:
                li.scrollWidth > li.clientWidth ||
                words.getBoundingClientRect().right >
                  figure.getBoundingClientRect().right + 0.5,
            };
          }),
        );
        expect([at, facts.map((f) => [f.block, f.lines, f.cut])]).toEqual([
          at,
          Array(4).fill(["24px", 1, false]),
        ]);
        expect([at, new Set(facts.map((f) => f.top)).size]).toEqual([at, 2]);
        expect([at, await sideways(page)]).toEqual([at, 0]);
        // The team's way in: its words on one line, and the page's edge kept clear.
        const team = page.locator("header").getByRole("link", { name: t.teamSignIn });
        const lines = await team.evaluate((link) => {
          const words = document.createRange();
          words.selectNodeContents(link);
          return words.getClientRects().length;
        });
        expect([at, lines]).toEqual([at, 1]);
        const way = await box(team);
        expect(way.x + way.width).toBeLessThanOrEqual(width - 16 + 0.5);
        // No title and no button wider than its own box.
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll("h1, h2, h3, a, button")]
            .filter((e) => e.getClientRects().length > 0 && e.clientWidth > 0)
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => e.textContent),
        );
        expect([at, cut]).toEqual([at, []]);
        const pair = page.locator("figure").first();
        const more = await box(pair.getByRole("button", { name: t.home.seeFinished }));
        const job = await box(pair.locator("figcaption span").first());
        expect([at, Math.round(more.x)]).toEqual([at, Math.round(job.x)]);
        expect(more.y).toBeGreaterThanOrEqual(job.y + job.height - 1);
      }
      await page.context().close();
    }
  });

  test("its four colours roll on together, and not at all under reduced motion", async ({
    browser,
  }) => {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      const page = await signedIn(browser, originOf(), null, "en", { reducedMotion });
      await go(page, "/");
      const rolls = await page.locator("main > ul > li").evaluateAll((all) =>
        all.map((li) => {
          const s = getComputedStyle(li, "::before");
          return [s.animationName === "none", s.animationDuration, s.animationDelay];
        }),
      );
      if (reducedMotion === "reduce") {
        expect(rolls.every(([none]) => none)).toBe(true);
      } else expect(rolls).toEqual(Array(4).fill([false, "0.28s", "0s"]));
      await page.context().close();
    }
  });

  test("a press on its links shows a ground at once", async ({ browser }) => {
    const page = await signedIn(browser, originOf(), null, "en");
    await page.setViewportSize({ width: 1280, height: 900 });
    await go(page, "/");
    const grey = "rgb(217, 220, 227)";
    const email = page.getByRole("link", { name: /^Email / }).first();
    expect((await pressedGround(page, email)).pressed).toBe(grey);
    const header = page.locator("header");
    const language = await pressedGround(
      page,
      header.getByRole("button", { name: "Español" }),
    );
    expect(language.pressed).not.toBe(language.rest);
    const team = await pressedGround(
      page,
      header.getByRole("link", { name: "Team sign-in" }),
      "::after",
    );
    expect(team.pressed).not.toBe(team.rest);
    const photo = await pressedGround(
      page,
      page.getByRole("region", { name: "Our work" }).getByRole("link").first(),
      "::after",
    );
    expect(photo.pressed).not.toBe(photo.rest);
    await page.context().close();
  });
});

test.describe("Get the app", () => {
  const PHONE = {
    ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15",
    android: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36",
  };
  const ON_WHATSAPP = /^https:\/\/wa\.me\/\d+$/;

  // The server here has the iPhone's link and not Android's (local.config.ts).
  test("a phone has one main button, its own store's; where the link is missing, the office's WhatsApp", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const s = CATALOGS[lang].get;
      const iphone = await signedIn(browser, originOf(), null, lang, {
        userAgent: PHONE.ios,
        viewport: { width: 390, height: 844 },
      });
      await go(iphone, "/get");
      const own = iphone.getByRole("link", { name: s.iphone });
      expect(await box(own)).toMatchObject({ x: 16, width: 358, height: 56 });
      expect(await own.evaluate((a) => getComputedStyle(a).backgroundColor)).toBe(
        "rgb(188, 12, 12)",
      );
      await expect(iphone.getByRole("main").getByRole("link")).toHaveCount(2);
      await iphone.context().close();

      const android = await signedIn(browser, originOf(), null, lang, {
        userAgent: PHONE.android,
        viewport: { width: 320, height: 844 },
      });
      await go(android, "/get");
      await expect(
        android.getByText(`${s.android}. ${s.linkMissing} ${s.askOffice}`),
      ).toBeVisible();
      const ask = android.getByRole("link", { name: s.askOnWhatsApp });
      await expect(ask).toHaveAttribute("href", ON_WHATSAPP);
      expect(await box(ask)).toMatchObject({ x: 16, width: 288, height: 52 });
      await expect(android.getByText(s.androidNote)).toBeVisible();
      await expect(android.getByRole("link", { name: s.otherIphone })).toBeVisible();
      expect([lang, await sideways(android)]).toEqual([lang, 0]);
      await android.context().close();
    }
  });

  test("a laptop is shown a line a phone, each with its button and Android's with its note", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const s = CATALOGS[lang].get;
      const page = await signedIn(browser, originOf(), null, lang);
      await page.setViewportSize({ width: 1280, height: 800 });
      await go(page, "/get");
      const line = (phone: string) =>
        page
          .getByRole("listitem")
          .filter({ has: page.getByRole("heading", { name: phone, exact: true }) });
      const [name, store] = [
        await box(line("iPhone").getByRole("heading")),
        await box(line("iPhone").getByRole("link", { name: s.iphone })),
      ];
      expect([name.x, store.x, store.width, store.height]).toEqual([280, 400, 216, 48]);
      const note = await box(line("Android").getByText(s.androidNote));
      const missing = await box(line("Android").getByText(s.linkMissing));
      expect(note.x).toBe(640);
      expect(note.x).toBeGreaterThan(missing.x + missing.width);
      await expect(page.getByText(s.askOffice, { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: s.askOnWhatsApp })).toHaveAttribute(
        "href",
        ON_WHATSAPP,
      );
      await page.context().close();
    }
  });
});

test.describe("the parts of Privacy and Terms", () => {
  const listed = (page: Page, lang: Lang) =>
    page
      .getByRole("navigation", { name: CATALOGS[lang].legal.onThisPage })
      .filter({ visible: true });

  test("each is in the list, lands clear of the top, and is marked while it is read", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const page = await signedIn(browser, originOf(), null, lang);
      for (const [path, width] of [
        ["/privacy", 1280],
        ["/terms", 1200],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await go(page, path);
        const links = listed(page, lang).getByRole("link");
        const headings = page.getByRole("article").getByRole("heading", { level: 2 });
        const names = await headings.allTextContents();
        expect(names.length).toBeGreaterThanOrEqual(8);
        expect(await links.allTextContents()).toEqual(names);
        // At the top the first part is the one.
        await expect(links.first()).toHaveAttribute("aria-current", "location");
        const at = await box(listed(page, lang));
        const text = await box(page.getByRole("article"));
        expect(at.x).toBeGreaterThanOrEqual(8);
        expect(at.x + at.width).toBeLessThan(text.x);
        for (const [i, name] of names.entries()) {
          await links.nth(i).click();
          const heading = headings.nth(i);
          await expect(heading).toBeInViewport();
          const top = (await box(heading)).y;
          expect([name, top >= 16]).toEqual([name, true]);
          await expect(links.nth(i)).toHaveAttribute("aria-current", "location");
          await expect(listed(page, lang).locator("[aria-current]")).toHaveCount(1);
          // The list has stayed where it was.
          await expect(links.first()).toBeInViewport();
        }
        expect(await sideways(page)).toBe(0);
      }
      await page.context().close();
    }
  });

  test("under 1,200 px they are a closed line over the text, which closes on the part chosen", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const page = await signedIn(browser, originOf(), null, lang);
      for (const width of [320, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await go(page, "/privacy");
        const fold = page.locator("details");
        const line = fold.locator("summary");
        await expect(line).toHaveText(CATALOGS[lang].legal.onThisPage);
        expect((await box(line)).height).toBe(48);
        await expect(fold.getByRole("link")).toHaveCount(0);
        await line.click();
        const last = fold.getByRole("link").last();
        const name = (await last.textContent())!;
        await last.click();
        await expect(fold).not.toHaveAttribute("open");
        const heading = page.getByRole("heading", { name, level: 2 });
        await expect(heading).toBeInViewport();
        expect((await box(heading)).y).toBeGreaterThanOrEqual(16);
        expect([lang, width, await sideways(page)]).toEqual([lang, width, 0]);
      }
      await page.context().close();
    }
  });
});

test("the public pages hold a reader's own spacing at 320 without a sideways scroll, in both languages", async ({
  browser,
}) => {
  for (const lang of LANGS) {
    const page = await signedIn(browser, originOf(), null, lang);
    await page.setViewportSize({ width: 320, height: 844 });
    for (const path of ["/", "/get", "/privacy", "/terms", "/nowhere-at-all"]) {
      await go(page, path);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await spacedOut(page);
      expect([lang, path, await sideways(page)]).toEqual([lang, path, 0]);
    }
    await page.context().close();
  }
});
const AXE_WIDTHS = [390, 1280];
// The serious and critical findings of axe on the page as it stands.
const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.nodes.length})`);
};

// The title of a page that says no has the focus, and no ring: no key brought it there.
const titled = async (page: Page, name: string) => {
  const title = page.getByRole("heading", { level: 1, name });
  await expect(title).toBeFocused();
  expect(await title.evaluate((h) => getComputedStyle(h).outlineStyle)).toBe("none");
  return title;
};

// The ways on of a page that says no: the first in red and the second outlined, side by side
// from 768 px, and one over the other, the width of the page, below it.
const ways = async (first: Locator, second: Locator, tall: number, narrow: boolean) => {
  const [a, b] = [await box(first), await box(second)];
  expect([Math.round(a.height), Math.round(b.height)]).toEqual([tall, tall]);
  if (narrow) {
    expect([a.x, a.width, b.x, b.width]).toEqual([16, 358, 16, 358]);
    expect(Math.round(b.y - (a.y + a.height))).toBe(8);
  } else expect(a.y).toBe(b.y);
  const red = await first.evaluate((e) => getComputedStyle(e).backgroundColor);
  const white = await second.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect([red, white]).toEqual(["rgb(188, 12, 12)", "rgb(255, 255, 255)"]);
};

test.describe("the pages that say no", () => {
  test("a visitor's wrong address: the public band, the homepage or Team sign-in, and the address small beneath", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      for (const width of AXE_WIDTHS) {
        const page = await signedIn(browser, originOf(), null, lang);
        await page.setViewportSize({ width, height: 844 });
        const answer = await page.goto("/nowhere-at-all");
        expect(answer?.status()).toBe(404);
        const title = await titled(page, t.fallback.notFoundTitle);
        await expect(page.locator("header").filter({ has: title })).toHaveCount(1);
        await expect(page.getByRole("main")).toHaveCount(1);
        await expect(
          page.getByText(
            `${t.fallback.notFoundCode} · ${t.fallback.reference}: /nowhere-at-all`,
          ),
        ).toBeVisible();
        const home = page.getByRole("link", { name: t.fallback.goHome });
        const team = page.getByRole("link", { name: t.teamSignIn });
        await ways(home, team, width < 768 ? 52 : 48, width < 768);
        expect([lang, width, await sideways(page)]).toEqual([lang, width, 0]);
        expect([lang, width, await axe(page)]).toEqual([lang, width, []]);
        await home.click();
        await page.waitForURL((url) => url.pathname === "/");
        await page.context().close();
      }
    }
  });

  test("the homepage asks for nothing of the wrong address's page: neither its sheets nor its fonts", async ({
    browser,
  }) => {
    const page = await signedIn(browser, originOf(), null, "en");
    const sheets: Promise<string>[] = [];
    const asked: string[] = [];
    page.on("response", (response) => {
      const type = response.request().resourceType();
      if (type === "stylesheet") sheets.push(response.text());
      if (type === "stylesheet" || type === "font") asked.push(response.url());
    });
    await go(page, "/");
    await page.waitForLoadState("networkidle");
    const homes = (await Promise.all(sheets)).join("\n");
    const fonts = asked.filter((url) => url.includes("/fonts/")).length;
    // The band's sheet, by its file's name, which a class carries. The page's own is the
    // homepage's too, for the day the homepage itself fails ((public)/error.tsx).
    expect(homes).not.toMatch(/public-band_/);
    expect(fonts).toBeLessThanOrEqual(2);
    // The names are the ones the wrong address's own page is drawn with.
    sheets.length = 0;
    await page.goto("/nowhere-at-all");
    await page.waitForLoadState("networkidle");
    const its = (await Promise.all(sheets)).join("\n");
    expect(its).toMatch(/public-band_/);
    await page.context().close();
  });

  test("the office's wrong address: under its header, Go to Today or Go back", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      for (const width of AXE_WIDTHS) {
        const page = await signedIn(browser, originOf(), "admin", lang);
        await page.setViewportSize({ width, height: 844 });
        const answer = await page.goto("/profile");
        expect(answer?.status()).toBe(404);
        await titled(page, t.fallback.notFoundTitle);
        await expect(
          page.getByText(
            `${t.fallback.notFoundCode} · ${t.fallback.reference}: /profile`,
          ),
        ).toBeVisible();
        const today = page.getByRole("link", { name: t.fallback.goToToday });
        const back = page.getByRole("button", { name: t.fallback.goBack });
        await ways(today, back, width < 768 ? 56 : 36, width < 768);
        expect([lang, width, await axe(page)]).toEqual([lang, width, []]);
        await back.click();
        await page.waitForURL((url) => url.pathname === "/today");
        await page.context().close();
      }
    }
  });

  test("a screen that throws: the office's header stays, with Try again and Go to Today", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      for (const width of AXE_WIDTHS) {
        const page = await signedIn(browser, originOf(), "admin", lang);
        await page.setViewportSize({ width, height: 844 });
        await go(page, "/settings");
        await page.waitForLoadState("networkidle");
        // An answer that is no list of jobs: the screen that draws it throws. Through the
        // office's own link, because a page opened in the browser comes with its first read.
        await page.route("**/api/trpc/**", async (route) => {
          const calls = new URL(route.request().url()).pathname.split("/").at(-1)!;
          await route.fulfill({
            json: calls.split(",").map(() => ({ result: { data: { json: 5 } } })),
          });
        });
        if (width < 768) {
          await page.locator("header").getByRole("button").first().click();
        }
        await page.getByRole("link", { name: t.nav.jobs, exact: true }).click();
        await titled(page, t.pageError);
        await expect(page.locator("header").first()).toBeVisible();
        await expect(page.getByText(t.pageErrorHelp)).toBeVisible();
        const again = page.getByRole("button", { name: t.fallback.tryAgain });
        const today = page.getByRole("link", { name: t.fallback.goToToday });
        await ways(again, today, width < 768 ? 56 : 36, width < 768);
        await page.unroute("**/api/trpc/**");
        await today.click();
        await page.waitForURL((url) => url.pathname === "/today");
        await expect(
          page.getByRole("heading", { level: 1, name: t.nav.today }),
        ).toBeVisible();
        await page.context().close();
      }
    }
  });

  test("signed out on Invoices with a filter and on Hours on a past week: the page says which opens again, and it does", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      for (const [path, says] of [
        ["/invoices?show=overdue", t.signedOut.opensFilter(t.nav.invoices)],
        ["/hours?range=last", t.signedOut.opensWeek(t.nav.hours)],
      ] as const) {
        const page = await signedIn(browser, originOf(), "admin", lang);
        await page.setViewportSize({ width: 1280, height: 844 });
        await go(page, path);
        await expect(page.getByRole("navigation").first()).toBeVisible();
        await page.context().clearCookies({ name: "trader-dev-email" });
        // The office is not drawn over nothing on the way there.
        await page.addInitScript(() => {
          new MutationObserver(() => {
            if (document.querySelector("header nav") !== null) {
              sessionStorage.setItem("office", "drawn");
            }
          }).observe(document, { childList: true, subtree: true });
        });
        await page.reload();
        await page.waitForURL((url) => url.pathname === "/signed-out");
        await titled(page, t.signedOut.title);
        await expect(page.getByText(says)).toBeVisible();
        await expect(page.getByText(t.signedOut.notSaved)).toHaveCount(0);
        expect(await page.evaluate(() => sessionStorage.getItem("office"))).toBeNull();
        await expect(page.getByRole("main")).toHaveCount(1);
        for (const width of AXE_WIDTHS) {
          await page.setViewportSize({ width, height: 844 });
          expect([lang, width, await sideways(page)]).toEqual([lang, width, 0]);
          expect([lang, width, await axe(page)]).toEqual([lang, width, []]);
        }
        await page.getByRole("main").getByRole("link", { name: t.signIn }).click();
        await page.locator("#email").fill(EMAILS.admin);
        await page.locator('button[type="submit"]').first().click();
        await page.waitForURL((url) => `${url.pathname}${url.search}` === path);
        await page.context().close();
      }
    }
  });

  test("a session that ends under a form says that what was typed is lost, and one ended on another tab leads there too", async ({
    browser,
  }) => {
    const t = CATALOGS.en;
    const page = await signedIn(browser, originOf(), "admin", "en");
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.clock.install();
    await go(page, "/people");
    await page.waitForLoadState("networkidle");
    const other = await page.context().newPage();
    await go(other, "/jobs?status=all");
    await other.waitForLoadState("networkidle");
    await page.getByRole("button", { name: t.addPerson }).click();
    await page.getByLabel(t.name, { exact: true }).fill("Dana");
    // Signed out on the other tab, on purpose: plain sign-in there, with nothing promised.
    await other.locator("header summary").click();
    await other.getByRole("button", { name: t.signOut }).click();
    await other.waitForURL((url) => url.pathname === "/dev-signin");
    await expect(page.getByLabel(t.name, { exact: true })).toHaveValue("Dana");
    // Come back to after half a minute, the page reads its list again.
    await page.clock.fastForward(31_000);
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
    );
    await page.waitForURL((url) => url.pathname === "/signed-out");
    await titled(page, t.signedOut.title);
    await expect(page.getByText(t.signedOut.opens(t.nav.people))).toBeVisible();
    await expect(page.getByText(t.signedOut.notSaved)).toBeVisible();
    // Back shows nothing of theirs either: the page took the office's place.
    await expect(page.getByRole("table")).toHaveCount(0);
    await page.context().close();
  });

  test("signed in, and no company has added them: ask the office, or sign out, and nothing of the office", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const page = await signedIn(browser, originOf(), "nobody", lang);
      await page.waitForURL((url) => url.pathname === "/signed-out");
      for (const width of AXE_WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const title = page.getByRole("heading", {
          level: 1,
          name: t.notAdded.title,
        });
        await expect(title).toBeVisible();
        await expect(page.getByText(t.notAdded.ask, { exact: true })).toBeVisible();
        const ask = page.getByRole("link", { name: t.get.askOnWhatsApp });
        const out = page.getByRole("button", { name: t.signOut });
        // A chat with the office and nothing written in it.
        expect(await ask.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\d+$/);
        const [a, b] = [await box(ask), await box(out)];
        expect([a.height, b.height, b.y - (a.y + a.height)]).toEqual([52, 52, 12]);
        for (const name of Object.values(t.nav)) {
          await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
        }
        await expect(page.getByText(t.signInForm.trouble)).toHaveCount(0);
        expect([lang, width, await sideways(page)]).toEqual([lang, width, 0]);
        expect([lang, width, await axe(page)]).toEqual([lang, width, []]);
      }
      await page.getByRole("button", { name: t.signOut }).click();
      await page.waitForURL((url) => url.pathname === "/dev-signin");
      await page.context().close();
    }
  });
});

// The failure: somebody signed in whose record could not be read was told that no company has
// added them.
test("signed in, and who they are could not be read: the page says that it failed, and leads back to the address", async ({
  browser,
}) => {
  for (const lang of LANGS) {
    const t = CATALOGS[lang];
    const page = await signedIn(browser, originOf(), "admin", lang);
    // An address no database takes: the read fails, and refuses nobody.
    await page
      .context()
      .addCookies([{ name: "trader-dev-email", value: "%00", url: originOf() }]);
    await go(page, "/signed-out?redirect_url=%2Fjobs");
    await titled(page, t.pageError);
    await expect(
      page.getByRole("heading", { level: 1, name: t.pageError }),
    ).toBeVisible();
    await expect(page.getByText(t.notAdded.title)).toHaveCount(0);
    await expect(page.getByRole("link", { name: t.tryAgain })).toHaveAttribute(
      "href",
      "/jobs",
    );
    await expect(page.getByRole("button", { name: t.signOut })).toBeVisible();
    for (const width of AXE_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      expect([lang, width, await sideways(page)]).toEqual([lang, width, 0]);
      expect([lang, width, await axe(page)]).toEqual([lang, width, []]);
    }
    await page.context().close();
  }
});

test("the public pages have no serious fault for axe, in both languages at 390 and 1,280", async ({
  browser,
}) => {
  for (const lang of LANGS) {
    const page = await signedIn(browser, originOf(), null, lang, {
      reducedMotion: "reduce",
    });
    for (const width of AXE_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ["/", "/get", "/privacy", "/terms"]) {
        await go(page, path);
        expect([lang, width, path, await axe(page)]).toEqual([lang, width, path, []]);
      }
    }
    await page.context().close();
  }
});

// The person's menu and the search, over an admin's Today.
test.describe("the person's menu and search", () => {
  const menuOf = (page: Page) => page.locator("header details > div");
  const searchOf = (page: Page) => page.locator("dialog[data-command]");
  const CHOSEN = "rgb(227, 224, 236)";
  const GREY = "rgb(75, 85, 99)";

  test("the menu says who is signed in, holds their lines at their measures, and Sign out is apart", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const page = await signedIn(browser, originOf(), "admin", lang);
      for (const [width, line, side] of [
        [1280, 40, 16],
        [390, 48, 20],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await ready(page, "/today");
        const name = page.locator("header summary");
        const full = (await name.locator("span").first().textContent())!;
        await name.click();
        const menu = menuOf(page);
        await expect(menu.locator("p")).toHaveText(`${full} · ${t.roles.admin}`);
        // Grey on the menu's white: the header around it writes in white.
        await expect(menu.locator("p")).toHaveCSS("color", GREY);
        const at = await box(menu);
        expect(at.width).toBe(232);
        const lines = menu.locator("a:visible, button:visible");
        await expect(lines).toHaveText([
          t.settings.title,
          t.languages[lang === "en" ? "es" : "en"],
          // A computer's narrow window has keys too.
          t.keys.open,
          t.signOut,
        ]);
        const drawn = await lines.evaluateAll((all) =>
          all.map((l) => {
            const { left, right, height, bottom, top } = l.getBoundingClientRect();
            const s = getComputedStyle(l);
            return { left, right, height, bottom, top, side: parseFloat(s.paddingLeft) };
          }),
        );
        for (const l of drawn) {
          expect([width, Math.round(l.height), l.side]).toEqual([width, line, side]);
          expect(Math.round(l.right - l.left)).toBe(230);
        }
        // Sign out stands under a hairline, 8 above it and 8 below.
        const [before, last] = [drawn.at(-2)!, drawn.at(-1)!];
        expect(Math.round(last.top - before.bottom)).toBe(17);
        // Every line answers the pointer and the press by its ground, and by no underline.
        for (let i = 0; i < drawn.length; i++) {
          const one = lines.nth(i);
          await one.hover();
          await expect
            .poll(() => one.evaluate((l) => getComputedStyle(l).backgroundColor))
            .toBe("rgb(245, 246, 248)");
          expect(await one.evaluate((l) => getComputedStyle(l).textDecorationLine)).toBe(
            "none",
          );
        }
        const pressed = await pressedGround(page, lines.nth(1));
        expect(pressed.pressed).toBe("rgb(217, 220, 227)");
        await page.keyboard.press("Escape");
        // The list of keys opens by its own key, from a table, at any width.
        await ready(page, "/people");
        await page.locator("main table tbody").locator("a, button").first().focus();
        await page.keyboard.press("?");
        await expect(page.getByRole("dialog", { name: t.keys.title })).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await page.context().close();
    }
  });

  test("a press on a tab, the person's name and the search shows a ground at once", async ({
    browser,
  }) => {
    const page = await signedIn(browser, originOf(), "admin", "en");
    await page.setViewportSize({ width: 1280, height: 900 });
    await ready(page, "/today");
    const header = page.locator("header");
    for (const control of [
      header.getByRole("link", { name: "Hours" }),
      header.getByRole("link", { name: "Today" }),
      header.getByRole("button", { name: /^Search/ }),
      header.locator("summary"),
    ]) {
      const { rest, pressed } = await pressedGround(page, control);
      expect(pressed).not.toBe(rest);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const toggle = await pressedGround(
      page,
      header.getByRole("button", { name: "Menu" }),
    );
    expect(toggle.pressed).not.toBe(toggle.rest);
    await page.context().close();
  });

  test("the search opens on what you can do, under a heading the arrows pass by", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const s = t.command;
      const page = await signedIn(browser, originOf(), "admin", lang);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await ready(page, "/today");
        const narrow = width === 390;
        await page.keyboard.press("Control+k");
        const search = searchOf(page);
        const field = search.getByRole("combobox", { name: s.title });
        await expect(field).toBeFocused();
        await expect(field).toHaveAttribute(
          "placeholder",
          narrow ? s.placeholderShort : s.placeholder,
        );
        const { x, y, width: wide } = await box(search);
        expect([x, y, wide]).toEqual(narrow ? [8, 8, 374] : [352, 24, 576]);
        const close = await box(search.getByRole("button", { name: t.close }));
        const at = await box(field);
        expect(close.x).toBeGreaterThan(at.x + at.width);
        expect(
          Math.abs(close.y + close.height / 2 - (at.y + at.height / 2)),
        ).toBeLessThan(1);

        const acts = search.getByRole("group", { name: s.whatYouCanDo });
        const options = acts.getByRole("option");
        await expect(options).toHaveText(Object.values(s.actions));
        await expect(search.getByRole("option")).toHaveCount(6);
        await expect(search.getByText(s.whatYouCanDo)).toHaveCount(1);
        await expect(search.getByText(s.whatYouCanDo)).toHaveCSS("color", GREY);
        expect(Math.round((await box(options.first())).height)).toBe(narrow ? 48 : 40);
        await expect(options.first()).toHaveAttribute("aria-selected", "true");
        const chosen = await options.first().evaluate((o) => {
          const drawn = getComputedStyle(o);
          return { ground: drawn.backgroundColor, bar: drawn.boxShadow };
        });
        expect(chosen.ground).toBe(CHOSEN);
        expect(chosen.bar).toMatch(/3px 0px 0px 0px inset$/);
        // From the first, up goes to the last: the heading is no stop between them.
        await page.keyboard.press("ArrowUp");
        await expect(options.last()).toHaveAttribute("aria-selected", "true");
        await page.keyboard.press("ArrowDown");
        await expect(options.first()).toHaveAttribute("aria-selected", "true");
        await expect(search.getByText(narrow ? s.hintTouch : s.hint)).toBeVisible();
        await expect(search.getByText(narrow ? s.hint : s.hintTouch)).toBeHidden();
        await search.getByRole("button", { name: t.close }).click();
        await expect(search).toHaveCount(0);
      }
      await page.context().close();
    }
  });

  test("what was typed is found with what it is at the line's end, or not found with the hint under it", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const s = t.command;
      const page = await signedIn(browser, originOf(), "admin", lang);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await ready(page, "/today");
        const narrow = width === 390;
        await page.keyboard.press("Control+k");
        const search = searchOf(page);
        await search.getByRole("combobox").fill("harbor");
        const job = search.getByRole("option").filter({ hasText: s.kinds.job }).first();
        await expect(job).toBeVisible();
        await expect(search.getByText(s.whatYouCanDo)).toHaveCount(0);
        const [name, detail, kind] = [0, 1, 2].map((i) => job.locator("> span").nth(i));
        await expect(kind!).toHaveText(s.kinds.job);
        const [n, d, k, whole] = [
          await box(name!),
          await box(detail!),
          await box(kind!),
          await box(job),
        ];
        expect(Math.round(whole.x + whole.width - (k.x + k.width))).toBe(
          narrow ? 12 : 16,
        );
        if (narrow) {
          expect(d.y).toBeGreaterThanOrEqual(n.y + n.height - 1);
          expect(d.x).toBe(n.x);
          expect(Math.round(whole.height)).toBe(60);
        } else {
          expect(Math.round(d.x + d.width)).toBe(Math.round(k.x));
          expect(Math.round(whole.height)).toBe(40);
        }
        // An act and a screen say no kind; a customer says theirs.
        const customer = search
          .getByRole("option")
          .filter({ hasText: s.kinds.customer })
          .first();
        await expect(customer.locator("> span")).toHaveCount(2);
        expect(await sideways(page)).toBe(0);

        await search.getByRole("combobox").fill("zzzz");
        await expect(search.getByRole("status")).toContainText(s.none);
        await expect(search.getByRole("status")).toContainText(s.placeholder);
        await expect(search.getByRole("option")).toHaveCount(0);
        if (narrow) await expect(search.getByText(s.hintNone)).toBeHidden();
        else await expect(search.getByText(s.hintNone)).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await page.context().close();
    }
  });

  test("a search whose lists did not load says so, and never that nothing has the name", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const t = CATALOGS[lang];
      const page = await signedIn(browser, originOf(), "admin", lang);
      await ready(page, "/settings");
      await page.route("**/api/trpc/**customer.list**", (route) => route.abort());
      await page.keyboard.press("Control+k");
      await searchOf(page).getByRole("combobox").fill("harbor");
      await expect(searchOf(page).getByRole("status")).toHaveText(t.command.unread);
      // Opened again once they can be read, it finds.
      await page.unroute("**/api/trpc/**customer.list**");
      await page.keyboard.press("Escape");
      await expect(searchOf(page)).toHaveCount(0);
      await page.keyboard.press("Control+k");
      await searchOf(page).getByRole("combobox").fill("harbor");
      await expect(searchOf(page).getByRole("option").first()).toBeVisible();
      await page.context().close();
    }
  });

  test("neither has a serious fault for axe, in both languages at 390 and 1,280", async ({
    browser,
  }) => {
    for (const lang of LANGS) {
      const page = await signedIn(browser, originOf(), "admin", lang);
      for (const width of AXE_WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        await ready(page, "/today");
        await page.locator("header summary").click();
        await expect(menuOf(page)).toBeVisible();
        expect([lang, width, "menu", await axe(page)]).toEqual([lang, width, "menu", []]);
        await page.keyboard.press("Control+k");
        await expect(menuOf(page)).toBeHidden();
        const field = searchOf(page).getByRole("combobox");
        for (const typed of ["", "harbor", "zzzz"]) {
          await field.fill(typed);
          await page.waitForTimeout(200);
          expect([lang, width, typed, await axe(page)]).toEqual([lang, width, typed, []]);
        }
      }
      await page.context().close();
    }
  });
});

// Every screen, panel, dialog and state of the office, the public pages and sign-in, with
// how each is reached: the one catalogue the look harness (look.shots.ts), the gates'
// spec (screens.local.ts) and the sweep's web cells read. An entry is reached from a fresh
// page: sign in as `as`, open `path`, then `open` if it has one. `state` names how the
// network is held for it, `held`, `cut` and `gives` how one procedure's is (network.ts);
// `writes` marks one that changes the demo data, which is rebuilt before every run. Words
// to click are the catalogue's own, so an entry reaches the same thing in either language.
// The pages at rest, their panels and first states are here; states.ts has the others.
import { expect, type Page } from "@playwright/test";

import { en, type Catalog } from "../src/app/i18n/en";
import { elsewhere } from "./elsewhere";
import { go, toHead } from "./go";
import type { Gives, Procedure } from "./network";
import { closePanel, commandMenu, panel } from "./panel";
import { STATES } from "./states";
import { es } from "../src/app/i18n/es";

export type Lang = "en" | "es";
export const CATALOGS: Record<Lang, Catalog> = { en, es };

// Who a page is opened as. `empty` is the admin of a company with nothing else in it,
// which the harness's own preparation writes (look-prepare.ts). `worker` has hours behind
// him and nothing planned. `nobody` signs in with an address no company has added. The others
// are the people of the companies look-rows.ts fills: the admins of a busy one, a crowded one
// and a quiet one, then workers by where their day stands, the day of the run whatever its
// weekday; `planned` has a shift later today.
export type As =
  | "admin"
  | "worker"
  | "planned"
  | "empty"
  | "nobody"
  | "busy"
  | "crowded"
  | "quiet"
  | "on-clock"
  | "on-break"
  | "left-open"
  | "day-over"
  | "no-hours"
  | null;
export const EMAILS: Record<Exclude<As, null>, string> = {
  admin: "office@demo.invalid",
  worker: "luis.herrera@demo.invalid",
  planned: "iris@look.invalid",
  empty: "empty@look.invalid",
  nobody: "nobody.invited@demo.invalid",
  busy: "busy@look.invalid",
  crowded: "crowded@look.invalid",
  quiet: "quiet@look.invalid",
  "on-clock": "rosa@look.invalid",
  "on-break": "dev@look.invalid",
  "left-open": "grace@look.invalid",
  "day-over": "paul@look.invalid",
  "no-hours": "sol@look.invalid",
};

// `first-load`: every API answer held, so the placeholders show. `failure`: every API
// request refused at the network, so the failure state shows. `throws`: every read answered
// with nothing in it, which no screen can draw, so the office's error page shows. All are
// reached by a move within the office (reach.ts): a page opened in the browser comes with
// its first read. Outside the office only `throws` is one: the page's own script fails.
export type State = "first-load" | "failure" | "throws";

export type Area = "public" | "auth" | "office";

export type Entry = {
  name: string;
  area: Area;
  path: string;
  as: As;
  state?: State;
  // One procedure whose answer never comes, or whose request is refused at the network.
  held?: Procedure;
  cut?: Procedure;
  // What the server would say, said in its place (network.ts): nothing is written.
  gives?: Gives;
  // Opened with no read made on the server and no role remembered, as a page whose server
  // could not read: its first reads are the browser's own, held, cut or given an answer.
  unread?: boolean;
  // Further widths it is looked at, where its own shape changes there: 1024, 1200.
  widths?: readonly number[];
  // The gates look at it at 390 in Spanish and at 1280 in English alone (screens.local.ts).
  twice?: boolean;
  // The page's own answer where it is not 200: the browser logs it, and that line is the
  // entry's, not a fault of the page's.
  status?: number;
  writes?: boolean;
  // Presses Send: never on staging, which has a mail service.
  sends?: boolean;
  // Only where the layout has it: the menu button exists below 768 px alone.
  narrowOnly?: boolean;
  open?: (page: Page, t: Catalog) => Promise<void>;
  // After its picture: puts back what `open` changed, so the next cell finds it again.
  after?: (page: Page, t: Catalog) => Promise<void>;
};

const main = (page: Page) => page.getByRole("main");

// Opens the first row's own panel: a row's first button inside the table.
const firstRowButton = async (page: Page) => {
  await main(page).getByRole("table").getByRole("button").first().click();
  await panel(page).waitFor();
};

// Settings, saved with its invoice terms moved by so many days. A cell of the sweep beside
// this one saves them too, and stops it as another admin would: pressed again, it is kept.
const savedTerms = async (page: Page, t: Catalog, by: number) => {
  const terms = page.locator("#company-terms");
  await terms.fill(String(Number(await terms.inputValue()) + by));
  for (let stopped = true, tries = 0; stopped && tries < 5; tries++) {
    const answer = page.waitForResponse("**/api/trpc/**company.update**");
    await page.getByRole("button", { name: t.settings.saveCompany }).click();
    stopped = (await (await answer).text()).includes('"stale"');
  }
  await page.getByRole("main").getByText(t.saved, { exact: true }).waitFor();
};

const firstLink = async (page: Page, prefix: string) => {
  const href = await main(page)
    .locator(`a[href^="${prefix}"]`)
    .first()
    .getAttribute("href");
  if (href === null) throw new Error(`no link under ${prefix}`);
  await go(page, href);
  await main(page).getByRole("heading", { level: 1 }).waitFor();
};

// A shift's card, where one is drawn. Below 720 of column Schedule shows one day, and the
// day it opens on may have none (a weekend): its day tabs are tried in turn until one does.
const shiftCard = (page: Page) =>
  main(page)
    .getByRole("button", { name: /\d:\d{2}/ })
    .filter({ visible: true });
async function busyDay(page: Page): Promise<void> {
  const tabs = main(page)
    .getByRole("group", { name: /^D[aí]/ })
    .getByRole("button");
  for (
    let i = 0;
    i < (await tabs.count()) && (await shiftCard(page).count()) === 0;
    i++
  ) {
    if (await tabs.nth(i).isVisible()) await tabs.nth(i).click();
  }
}

// The demo holds no invoice, so the first entry that needs one makes it: a draft for a job
// with hours on many days, with one line unless it is to have none, saved. Later entries on the same page
// reopen it, each kind its own.
type Kind = "draft" | "empty" | "issued" | "paid" | "void";
const made = new WeakMap<Page, Map<Kind, string>>();
async function invoiceOf(kind: Kind, page: Page, t: Catalog): Promise<void> {
  const known = made.get(page) ?? new Map<Kind, string>();
  made.set(page, known);
  const at = known.get(kind);
  if (at !== undefined) {
    await go(page, at);
    await main(page).getByRole("heading", { level: 1 }).waitFor();
    return;
  }
  const s = t.invoices;
  await go(page, "/invoices?do=invoice");
  await panel(page)
    .locator("select")
    .selectOption({ label: "Whitmore exterior repaint" });
  await panel(page).locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname));
  await page.getByRole("button", { name: s.addLine }).waitFor();
  if (kind !== "empty") {
    await page.getByRole("button", { name: s.addLine }).click();
    // The line just added takes the focus a frame later; text typed before that lands in it.
    await expect(page.getByLabel(s.description)).toBeFocused();
    await page.getByLabel(s.description).fill("Walls, two coats");
    await page.getByLabel(s.quantity).fill("10");
    await page.getByLabel(s.price).fill("50.00");
    await page.getByRole("button", { name: s.save }).click();
    await page.getByText(s.saved).waitFor();
  }
  if (kind === "issued" || kind === "paid" || kind === "void") {
    await page.getByRole("button", { name: s.issue }).click();
    await page.getByRole("button", { name: s.issue }).last().click();
    await page.getByRole("button", { name: s.recordPayment }).waitFor();
  }
  if (kind === "paid") {
    await page.getByRole("button", { name: s.recordPayment }).click();
    await page.getByRole("dialog").locator('button[type="submit"]').click();
    await main(page).getByText(s.recorded, { exact: true }).waitFor();
  }
  if (kind === "void") {
    await page.getByRole("button", { name: s.voidIt }).click();
    await page.getByRole("button", { name: s.voidIt }).last().click();
    await main(page).getByText(s.voided).waitFor();
  }
  known.set(kind, new URL(page.url()).pathname);
}
const issuedInvoice = (page: Page, t: Catalog) => invoiceOf("issued", page, t);

// Send invoice's panel, on the issued invoice.
async function sendPanel(page: Page, t: Catalog): Promise<void> {
  await issuedInvoice(page, t);
  await page.getByRole("button", { name: t.invoices.send }).click();
  await panel(page).waitFor();
}
// Sent to an address of nobody's, until the panel says what became of it.
async function sent(page: Page, t: Catalog, answer: string): Promise<void> {
  await sendPanel(page, t);
  await page.locator("#send-to").fill("customer@look.invalid");
  await page.locator("#send-to").press("Enter");
  await panel(page).getByText(answer).waitFor();
}

// The first job's details, saved over what another screen changed since they were opened. A
// cell of the sweep beside this one can put them back under it, and the save then goes
// through: typed anew and saved again, until it is stopped.
const jobBefore = new WeakMap<Page, Record<string, unknown>>();
async function stoppedDetails(page: Page, t: Catalog): Promise<void> {
  await firstRowButton(page);
  const notes = panel(page).locator('[id$="-notes"]');
  const address = panel(page).locator('[id$="-address"]');
  const jobId = new URL(page.url()).searchParams.get("job");
  const was = { notes: await notes.inputValue(), address: await address.inputValue() };
  jobBefore.set(page, { jobId, ...was });
  for (let stopped = false, tries = 0; !stopped && tries < 5; tries++) {
    await notes.fill(tries === 0 ? "Ring twice" : `Ring ${tries + 2} times`);
    await address.fill(`${tries + 9} Elm St`);
    await elsewhere(page, "job.update", {
      jobId,
      notes: "Gate code 4411\nLeave the key",
      address: "",
    });
    const answer = page.waitForResponse("**/api/trpc/**job.update**");
    await panel(page).getByRole("button", { name: t.saveDetails }).click();
    stopped = (await (await answer).text()).includes('"stale"');
  }
  await panel(page).getByText(t.changedElsewhere.nothingSaved).waitFor();
}

// The other language, by the page's own switch, until its words are the other's; and back.
async function otherLanguage(page: Page): Promise<void> {
  const title = main(page).getByRole("heading", { level: 1 });
  const said = (await title.textContent()) ?? "";
  await page.locator("[data-language-switch]").filter({ visible: true }).first().click();
  await expect(title).not.toHaveText(said);
  // The page's own title is taken off and put back in the other language.
  await expect(page).toHaveTitle(/\S/);
}
// Get the app as a phone opens it: the page goes by the name the browser gives itself.
const PHONES = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36",
};
const onPhone = (phone: keyof typeof PHONES) => async (page: Page) => {
  await page.route("**/get", (route) =>
    route.continue({
      headers: { ...route.request().headers(), "user-agent": PHONES[phone] },
    }),
  );
  await go(page, "/get");
};
// The parts of Privacy and Terms, a closed line over the text where they do not stand beside
// it.
const partsShown = (page: Page) => main(page).locator("details summary").click();

// Hours takes a second column at 1,200 px, with something in it or nothing.
const columns = (screen: string) => (screen === "hours" ? { widths: [1200] } : {});
const OFFICE = ["today", "schedule", "hours", "jobs", "customers", "invoices", "people"];

export const SCREENS: readonly Entry[] = [
  // Public, D'Sierra's own pages.
  { name: "home", area: "public", path: "/", as: null },
  // A job's strip on its finished half: a phone's alone, side by side from 768.
  {
    name: "home-finished",
    area: "public",
    path: "/",
    as: null,
    narrowOnly: true,
    open: async (page, t) => {
      await page.getByRole("button", { name: t.home.seeFinished }).first().click();
      // The strip slides there.
      const strip = await page.getByRole("group").first().elementHandle();
      await page.waitForFunction(
        (s) => s !== null && s.scrollLeft + s.clientWidth > s.scrollWidth - 2,
        strip,
      );
      await toHead(page);
    },
  },
  // A photo of the grid, larger on its own.
  {
    name: "home-photo",
    area: "public",
    path: "/",
    as: null,
    open: async (page, t) => {
      await main(page).locator('a[href*="/_next/static/media/"]').first().click();
      const photo = page.getByRole("dialog", { name: t.home.viewer }).locator("img");
      await expect(photo).toHaveJSProperty("complete", true);
    },
  },
  {
    name: "home-language",
    area: "public",
    path: "/",
    as: null,
    open: otherLanguage,
    after: otherLanguage,
  },
  // At a desk, then on each phone: one store's link is there and the other's is not.
  { name: "get", area: "public", path: "/get", as: null },
  {
    name: "get-iphone",
    area: "public",
    path: "/get",
    as: null,
    open: async (page, t) => {
      await onPhone("iphone")(page);
      await main(page).getByRole("link", { name: t.get.iphone }).waitFor();
    },
  },
  {
    name: "get-android",
    area: "public",
    path: "/get",
    as: null,
    open: async (page, t) => {
      await onPhone("android")(page);
      await main(page).getByRole("link", { name: t.get.askOnWhatsApp }).waitFor();
    },
  },
  { name: "privacy", area: "public", path: "/privacy", as: null },
  {
    name: "privacy-contents",
    area: "public",
    path: "/privacy",
    as: null,
    narrowOnly: true,
    open: partsShown,
  },
  { name: "terms", area: "public", path: "/terms", as: null },
  {
    name: "terms-contents",
    area: "public",
    path: "/terms",
    as: null,
    narrowOnly: true,
    open: partsShown,
  },
  // A wrong address, as a visitor sees it: the public page, not the office's.
  { name: "public-404", area: "public", path: "/nowhere-at-all", as: null, status: 404 },
  { name: "public-error", area: "public", path: "/", as: null, state: "throws" },
  // Where the office sends a browser it finds nobody in, and one whose person no company has
  // added: sign-in's frame, on every server.
  {
    name: "signed-out",
    area: "public",
    path: "/signed-out?unsaved=1&redirect_url=%2Finvoices%3Fshow%3Doverdue",
    as: null,
  },
  {
    name: "signed-out-week",
    area: "public",
    path: "/signed-out?redirect_url=%2Fhours%3Frange%3Dlast",
    as: null,
  },
  {
    name: "signed-out-language",
    area: "public",
    path: "/signed-out",
    as: null,
    open: otherLanguage,
    after: otherLanguage,
  },
  {
    name: "signed-out-error",
    area: "public",
    path: "/signed-out",
    as: null,
    state: "throws",
  },
  { name: "not-added", area: "public", path: "/signed-out", as: "nobody" },

  // Sign-in's frame: seen only on a server with neither Clerk nor the development
  // identity (look.local.config.ts, LOOK_PASS=frame).
  { name: "sign-in", area: "auth", path: "/sign-in", as: null },
  {
    name: "sign-in-language",
    area: "auth",
    path: "/sign-in",
    as: null,
    open: otherLanguage,
    after: otherLanguage,
  },
  {
    name: "sign-in-trouble",
    area: "auth",
    path: "/sign-in",
    as: null,
    open: (page) => main(page).locator("details summary").click(),
  },

  // The office's screens, as the demo's admin.
  ...OFFICE.map((s): Entry => ({
    name: s,
    area: "office",
    path: `/${s}`,
    as: "admin",
    ...columns(s),
  })),
  { name: "settings", area: "office", path: "/settings", as: "admin" },
  {
    name: "job",
    area: "office",
    path: "/jobs?status=all",
    as: "admin",
    open: (page) => firstLink(page, "/jobs/"),
  },
  {
    name: "job-edit",
    area: "office",
    path: "/jobs?status=all",
    as: "admin",
    open: async (page) => {
      await firstLink(page, "/jobs/");
      await page.locator('[data-opens="edit"]').click();
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    name: "invoice",
    area: "office",
    path: "/invoices",
    as: "admin",
    widths: [1024, 1200],
    writes: true,
    open: issuedInvoice,
  },
  {
    name: "invoice-draft",
    area: "office",
    path: "/invoices",
    as: "admin",
    widths: [1024, 1200],
    writes: true,
    open: (page, t) => invoiceOf("draft", page, t),
  },
  // A line typed and not saved.
  {
    name: "invoice-draft-unsaved",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    open: async (page, t) => {
      await invoiceOf("draft", page, t);
      await page.getByRole("button", { name: t.invoices.addLine }).click();
      await page.getByText(t.invoices.notSaved).waitFor();
    },
  },
  {
    name: "invoice-draft-empty",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    open: (page, t) => invoiceOf("empty", page, t),
  },
  {
    name: "invoice-paid",
    area: "office",
    path: "/invoices",
    as: "admin",
    widths: [1024, 1200],
    writes: true,
    open: (page, t) => invoiceOf("paid", page, t),
  },
  {
    name: "invoice-void",
    area: "office",
    path: "/invoices",
    as: "admin",
    widths: [1024, 1200],
    writes: true,
    open: (page, t) => invoiceOf("void", page, t),
  },

  // The shell.
  {
    name: "shell-nav-open",
    area: "office",
    path: "/today",
    as: "admin",
    narrowOnly: true,
    open: async (page) => {
      await page.locator('nav button[aria-controls="office-nav"]').click();
    },
  },
  {
    name: "shell-command",
    area: "office",
    path: "/today",
    as: "admin",
    open: async (page) => {
      await page.keyboard.press("Control+k");
      await commandMenu(page).waitFor();
    },
  },
  {
    name: "shell-account",
    area: "office",
    path: "/today",
    as: "admin",
    open: async (page) => {
      await page.locator("header details summary").click();
    },
  },
  {
    name: "shell-keys",
    area: "office",
    path: "/jobs",
    as: "admin",
    open: async (page) => {
      // The keys belong to the table: the focus is in it first.
      await main(page).getByRole("table").locator("a, button").first().focus();
      await page.keyboard.press("?");
      await panel(page).waitFor();
    },
  },
  { name: "shell-404", area: "office", path: "/profile", as: "admin", status: 404 },
  // A worker's office: their Today, Week and Me, read only.
  { name: "worker-today", area: "office", path: "/today", as: "worker" },
  { name: "worker-week", area: "office", path: "/week", as: "worker" },
  { name: "worker-me", area: "office", path: "/settings", as: "worker" },
  { name: "worker-today-planned", area: "office", path: "/today", as: "planned" },
  { name: "worker-week-planned", area: "office", path: "/week", as: "planned" },

  // Panels and dialogs.
  {
    name: "schedule-shift-new",
    area: "office",
    path: "/schedule?do=shift",
    as: "admin",
    open: async (page) => {
      await panel(page).waitFor();
    },
  },
  {
    name: "schedule-shift-panel",
    area: "office",
    path: "/schedule",
    as: "admin",
    widths: [1024],
    open: async (page) => {
      await busyDay(page);
      await shiftCard(page).first().click();
      await panel(page).waitFor();
    },
  },
  {
    name: "schedule-copy",
    area: "office",
    path: "/schedule",
    as: "admin",
    open: async (page, t) => {
      await page.getByRole("button", { name: t.schedule.copyLastWeek }).first().click();
      await panel(page).waitFor();
    },
  },
  {
    name: "schedule-toast-undo",
    area: "office",
    path: "/schedule",
    as: "admin",
    writes: true,
    open: async (page, t) => {
      await busyDay(page);
      const cards = shiftCard(page);
      const count = await cards.count();
      for (let i = 0; i < count; i++) {
        await cards.nth(i).click();
        const remove = panel(page).getByRole("button", { name: t.schedule.remove });
        if ((await remove.count()) > 0) {
          await remove.click();
          await page
            .locator("[data-toast]")
            .getByRole("button", { name: t.schedule.undo })
            .waitFor();
          return;
        }
        await closePanel(page);
      }
      throw new Error("no shift could be removed");
    },
    after: async (page, t) => {
      await page
        .locator("[data-toast]")
        .getByRole("button", { name: t.schedule.undo })
        .click();
      await page.getByText(t.schedule.undoneChange).waitFor();
    },
  },
  {
    name: "hours-day-panel",
    area: "office",
    path: "/hours?range=last",
    as: "admin",
    widths: [1024, 1200],
    open: firstRowButton,
  },
  {
    name: "hours-export",
    area: "office",
    path: "/hours?do=export",
    as: "admin",
    widths: [1200],
    open: async (page) => {
      await panel(page).waitFor();
    },
  },
  {
    name: "jobs-panel",
    area: "office",
    path: "/jobs",
    as: "admin",
    widths: [1024],
    open: firstRowButton,
  },
  {
    name: "jobs-panel-stopped",
    area: "office",
    path: "/jobs",
    as: "admin",
    writes: true,
    open: stoppedDetails,
    after: async (page) => {
      const was = jobBefore.get(page);
      if (was !== undefined) await elsewhere(page, "job.update", was);
    },
  },
  {
    name: "jobs-add",
    area: "office",
    path: "/jobs",
    as: "admin",
    open: async (page, t) => {
      await page.getByRole("button", { name: t.addJob }).first().click();
    },
  },
  {
    name: "customers-panel",
    area: "office",
    path: "/customers",
    as: "admin",
    widths: [1024],
    open: firstRowButton,
  },
  {
    name: "customers-add",
    area: "office",
    path: "/customers",
    as: "admin",
    open: async (page, t) => {
      await page.getByRole("button", { name: t.addCustomer }).first().click();
    },
  },
  {
    name: "invoices-new",
    area: "office",
    path: "/invoices?do=invoice",
    as: "admin",
    open: async (page, t) => {
      await page.getByRole("form", { name: t.invoices.newDraft }).waitFor();
    },
  },
  {
    name: "invoice-payment",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    open: async (page, t) => {
      await issuedInvoice(page, t);
      await page.getByRole("button", { name: t.invoices.recordPayment }).click();
      await panel(page).waitFor();
    },
  },
  {
    name: "invoice-send",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    open: sendPanel,
  },
  // The server here has no mail service (each config blanks its two keys), so it says so.
  {
    name: "invoice-send-failed",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    sends: true,
    open: (page, t) => sent(page, t, t.invoices.sendFailures.mail_not_configured),
  },
  // An answer that never came: refused at the network, so nothing reaches the server.
  {
    name: "invoice-send-lost",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    sends: true,
    cut: "invoice.send",
    open: (page, t) => sent(page, t, t.invoices.unknownOutcome),
  },
  {
    name: "people-invite",
    area: "office",
    path: "/people?do=invite",
    as: "admin",
  },
  {
    name: "people-panel",
    area: "office",
    path: "/people",
    as: "admin",
    widths: [1024],
    open: firstRowButton,
  },
  // A worker's panel, at what an admin's has not: the clock by notification, on or off.
  {
    name: "people-panel-worker",
    area: "office",
    path: "/people",
    as: "admin",
    open: async (page, t) => {
      await main(page)
        .getByRole("row")
        .filter({ hasText: t.roles.worker })
        .first()
        .getByRole("button")
        .first()
        .click();
      await panel(page).waitFor();
      await panel(page)
        .getByText(t.personPanel.arrival, { exact: true })
        .scrollIntoViewIfNeeded();
    },
  },

  // States.
  {
    name: "settings-saved",
    area: "office",
    path: "/settings",
    as: "admin",
    writes: true,
    // A day more on the terms: a save with nothing changed asks nothing.
    open: (page, t) => savedTerms(page, t, 1),
    after: (page, t) => savedTerms(page, t, -1),
  },
  {
    name: "people-invite-refused",
    area: "office",
    path: "/people?do=invite",
    as: "admin",
    // A number the server refuses, said under its field.
    open: async (page) => {
      await page.locator("#invite-name").fill("Look Refusal");
      await page.locator("#invite-phone").fill("123");
      await page.locator("#invite-phone").press("Enter");
      await page.locator('#invite-phone[aria-invalid="true"]').waitFor();
    },
  },
  ...OFFICE.map((s): Entry => ({
    name: `${s}-empty`,
    area: "office",
    path: `/${s}`,
    as: "empty",
    ...columns(s),
  })),
  ...["today", "schedule", "hours", "jobs", "invoices", "people"].flatMap(
    (s): Entry[] => [
      {
        name: `${s}-first-load`,
        area: "office",
        path: `/${s}`,
        as: "admin",
        state: "first-load",
        ...columns(s),
      },
      {
        name: `${s}-failure`,
        area: "office",
        path: `/${s}`,
        as: "admin",
        state: "failure",
        ...columns(s),
      },
    ],
  ),
  ...STATES,
];

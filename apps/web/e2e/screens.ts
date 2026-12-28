// Every screen, panel, dialog and state of the office, the public pages and sign-in, with
// how each is reached: the one catalogue the look harness (look.shots.ts), the gates'
// spec (screens.local.ts) and the sweep's web cells read. An entry is reached from a fresh
// page: sign in as `as`, open `path`, then `open` if it has one. `state` names how the
// network is held for it; `writes` marks one that changes the demo data, which is rebuilt
// before every run. Words to click are the catalogue's own, so an entry reaches the same
// thing in either language.
import { expect, type Page } from "@playwright/test";

import { en, type Catalog } from "../src/app/i18n/en";
import { elsewhere } from "./elsewhere";
import { go } from "./go";
import { es } from "../src/app/i18n/es";

export type Lang = "en" | "es";
export const CATALOGS: Record<Lang, Catalog> = { en, es };

// Who a page is opened as. `empty` is the admin of a company with nothing else in it,
// which the harness's own preparation writes (look-prepare.ts). `worker` has hours behind
// him and nothing planned; `planned` is a worker on this week's schedule. `nobody` signs in
// with an address no company has added.
export type As = "admin" | "worker" | "planned" | "empty" | "nobody" | null;
export const EMAILS: Record<Exclude<As, null>, string> = {
  admin: "office@demo.invalid",
  worker: "luis.herrera@demo.invalid",
  planned: "ana.ruiz@demo.invalid",
  empty: "empty@look.invalid",
  nobody: "nobody.invited@demo.invalid",
};

// `first-load`: every API answer held, so the placeholders show. `failure`: every API
// request refused at the network, so the failure state shows. Both are reached by a move
// within the office (reach.ts): a page opened in the browser comes with its first read.
export type State = "first-load" | "failure";

export type Area = "public" | "auth" | "office";

export type Entry = {
  name: string;
  area: Area;
  path: string;
  as: As;
  state?: State;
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
  await page.getByRole("dialog").waitFor();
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
  const tabs = main(page).locator("button[aria-pressed]");
  for (
    let i = 0;
    i < (await tabs.count()) && (await shiftCard(page).count()) === 0;
    i++
  ) {
    if (await tabs.nth(i).isVisible()) await tabs.nth(i).click();
  }
}

// The demo holds no invoice, so the first entry that needs one issues it: a draft for the
// first job, one line, issued. Later entries on the same page reopen it.
const issued = new WeakMap<Page, string>();
async function issuedInvoice(page: Page, t: Catalog): Promise<void> {
  const known = issued.get(page);
  if (known !== undefined) {
    await go(page, known);
    await main(page).getByRole("heading", { level: 1 }).waitFor();
    return;
  }
  const s = t.invoices;
  await go(page, "/invoices?do=invoice");
  const panel = page.getByRole("dialog", { name: s.newDraft });
  await panel.locator("select").selectOption({ index: 1 });
  await panel.locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname));
  await page.getByRole("button", { name: s.addLine }).click();
  // The line just added takes the focus a frame later; text typed before that lands in it.
  await expect(page.getByLabel(s.description)).toBeFocused();
  await page.getByLabel(s.description).fill("Walls, two coats");
  await page.getByLabel(s.quantity).fill("10");
  await page.getByLabel(s.price).fill("50.00");
  await page.getByRole("button", { name: s.save }).click();
  await page.getByText(s.saved).waitFor();
  await page.getByRole("button", { name: s.issue }).click();
  await page.getByRole("button", { name: s.issue }).last().click();
  await page.getByRole("button", { name: s.recordPayment }).waitFor();
  issued.set(page, new URL(page.url()).pathname);
}

// Send invoice's panel, on the issued invoice.
async function sendPanel(page: Page, t: Catalog): Promise<void> {
  await issuedInvoice(page, t);
  await page.getByRole("button", { name: t.invoices.send }).click();
  await page.getByRole("dialog").waitFor();
}
// Sent to an address of nobody's, until the panel says what became of it.
async function sent(page: Page, t: Catalog, answer: string): Promise<void> {
  await sendPanel(page, t);
  await page.locator("#send-to").fill("customer@look.invalid");
  await page.locator("#send-to").press("Enter");
  await page.getByRole("dialog").getByText(answer).waitFor();
}

// The first job's details, saved over what another screen changed since they were opened. A
// cell of the sweep beside this one can put them back under it, and the save then goes
// through: typed anew and saved again, until it is stopped.
const jobBefore = new WeakMap<Page, Record<string, unknown>>();
async function stoppedDetails(page: Page, t: Catalog): Promise<void> {
  await firstRowButton(page);
  const panel = page.getByRole("dialog");
  const notes = panel.locator('[id$="-notes"]');
  const address = panel.locator('[id$="-address"]');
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
    await panel.getByRole("button", { name: t.saveDetails }).click();
    stopped = (await (await answer).text()).includes('"stale"');
  }
  await panel.getByText(t.changedElsewhere.nothingSaved).waitFor();
}

const OFFICE = ["today", "schedule", "hours", "jobs", "customers", "invoices", "people"];

export const SCREENS: readonly Entry[] = [
  // Public, D'Sierra's own pages.
  { name: "home", area: "public", path: "/", as: null },
  { name: "get", area: "public", path: "/get", as: null },
  { name: "privacy", area: "public", path: "/privacy", as: null },
  { name: "terms", area: "public", path: "/terms", as: null },
  // A wrong address, as a visitor sees it: the public page, not the office's.
  { name: "public-404", area: "public", path: "/nowhere-at-all", as: null, status: 404 },
  // Where the office sends a browser it finds nobody in, and one whose person no company has
  // added: sign-in's frame, on every server.
  {
    name: "signed-out",
    area: "public",
    path: "/signed-out?unsaved=1&redirect_url=%2Finvoices%3Fshow%3Doverdue",
    as: null,
  },
  { name: "not-added", area: "public", path: "/signed-out", as: "nobody" },

  // Sign-in's frame: seen only on a server with neither Clerk nor the development
  // identity (look.local.config.ts, LOOK_PASS=frame).
  { name: "sign-in", area: "auth", path: "/sign-in", as: null },

  // The office's screens, as the demo's admin.
  ...OFFICE.map((s): Entry => ({ name: s, area: "office", path: `/${s}`, as: "admin" })),
  { name: "settings", area: "office", path: "/settings", as: "admin" },
  {
    name: "job",
    area: "office",
    path: "/jobs?status=all",
    as: "admin",
    open: (page) => firstLink(page, "/jobs/"),
  },
  {
    name: "invoice",
    area: "office",
    path: "/invoices",
    as: "admin",
    writes: true,
    open: issuedInvoice,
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
      await page.getByRole("dialog").waitFor();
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
      await page.getByRole("dialog").waitFor();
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
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    name: "schedule-shift-panel",
    area: "office",
    path: "/schedule",
    as: "admin",
    open: async (page) => {
      await busyDay(page);
      await shiftCard(page).first().click();
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    name: "schedule-copy",
    area: "office",
    path: "/schedule",
    as: "admin",
    open: async (page, t) => {
      await page.getByRole("button", { name: t.schedule.copyLastWeek }).first().click();
      await page.getByRole("dialog").waitFor();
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
        const panel = page.getByRole("dialog");
        const remove = panel.getByRole("button", { name: t.schedule.remove });
        if ((await remove.count()) > 0) {
          await remove.click();
          await page
            .locator("[data-toast]")
            .getByRole("button", { name: t.schedule.undo })
            .waitFor();
          return;
        }
        await panel.getByRole("button", { name: t.close, exact: true }).click();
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
    open: firstRowButton,
  },
  {
    name: "hours-export",
    area: "office",
    path: "/hours?do=export",
    as: "admin",
    open: async (page) => {
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    name: "jobs-panel",
    area: "office",
    path: "/jobs",
    as: "admin",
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
      await page.getByRole("dialog").waitFor();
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
    open: async (page, t) => {
      await page.route("**/api/trpc/**invoice.send**", (route) => route.abort());
      await sent(page, t, t.invoices.unknownOutcome);
    },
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
      await page.getByRole("dialog").waitFor();
      await page.getByLabel(t.personPanel.arrival).scrollIntoViewIfNeeded();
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
  })),
  ...["today", "schedule", "hours", "jobs", "invoices", "people"].flatMap(
    (s): Entry[] => [
      {
        name: `${s}-first-load`,
        area: "office",
        path: `/${s}`,
        as: "admin",
        state: "first-load",
      },
      {
        name: `${s}-failure`,
        area: "office",
        path: `/${s}`,
        as: "admin",
        state: "failure",
      },
    ],
  ),
];

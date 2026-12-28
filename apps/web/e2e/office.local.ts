// The office against the demo data, in a real browser on this machine (local.config.ts).
// Three things the unit tests cannot see and the staging smoke test sees only after a
// deploy: every office screen opens for an admin with nothing thrown and nothing refused;
// a change made in a form is read back from the server; a worker is refused the office.
// The demo database is rebuilt before every run, so what a test writes does not outlive it.
import { existsSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import {
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";

import { elsewhere } from "./elsewhere";
import { INVOICE, JOB, SHIFT } from "./look-ids";
import { network } from "./network";
import { noBadge, signedIn } from "./reach";
import { tabWalk } from "./tab-walk";

const ADMIN = "office@demo.invalid";
const WORKER = "luis.herrera@demo.invalid";
const FIXTURE_CUSTOMER = "Browser Suite Customer";
// Every screen of the office's menu.
const SCREENS = [
  "/today",
  "/schedule",
  "/hours",
  "/jobs",
  "/customers",
  "/invoices",
  "/people",
  "/settings",
];

// The development sign-in: a form that names an email and lands on the office's home.
async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/dev-signin");
  await page.locator("#email").fill(email);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/dev-signin"));
}

// What went wrong on a page while it was open: an exception in the page, an error the page
// logged, or an answer of the server's that is a failure.
function watch(page: Page): string[] {
  const wrong: string[] = [];
  page.on("pageerror", (error) => wrong.push(`thrown: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") wrong.push(`logged: ${message.text()}`);
  });
  page.on("response", (response) => {
    const { pathname } = new URL(response.url());
    if (response.status() >= 400 && !pathname.startsWith("/_next/")) {
      wrong.push(`${response.status()} ${pathname}`);
    }
  });
  return wrong;
}

// What a form says when a field it changes was changed on another screen meanwhile.
const STOPPED =
  "Nothing was saved. What is marked above was changed on another screen. Look at it, then save again to keep your change.";

test.describe.configure({ mode: "serial" });

test("every office screen opens for an admin, with nothing thrown or refused", async ({
  page,
}) => {
  const wrong = watch(page);
  await signIn(page, ADMIN);
  for (const screen of SCREENS) {
    await page.goto(screen);
    await expect(page.getByRole("heading").first(), `${screen}: a heading`).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(new URL(page.url()).pathname, `${screen}: stays where it was asked for`).toBe(
      screen,
    );
    await expect(page.getByText("Not permitted."), `${screen}: permitted`).toHaveCount(0);
    expect(wrong, `${screen}: nothing went wrong`).toEqual([]);
  }

  // An address that is no screen is answered inside the office, as not found: that 404 and
  // the browser's line about it are asked for, and anything else is a fault.
  const asked = wrong.length;
  const missing = await page.goto("/profile");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "We cannot find that page" }),
  ).toBeVisible();
  // The way on, and the address asked for, for support.
  await expect(page.getByRole("link", { name: "Go to Today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Go back" })).toBeVisible();
  await expect(
    page.getByRole("main").getByText("/profile", { exact: true }),
  ).toBeVisible();
  expect(
    wrong
      .splice(asked)
      .filter((w) => !w.startsWith("404 /profile") && !w.includes("status of 404")),
    "/profile: nothing else went wrong",
  ).toEqual([]);

  // One job, by the first link to one on the list.
  await page.goto("/jobs");
  const job = page.locator('a[href^="/jobs/"]').first();
  await expect(job, "/jobs: a link to one of them").toBeVisible();
  await job.click();
  await page.waitForURL((url) => /^\/jobs\/[0-9a-f-]{36}$/.test(url.pathname));
  await expect(page.getByRole("heading").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(wrong, "one job: nothing went wrong").toEqual([]);

  // One invoice. The demo has none, so a draft is started for the first job offered: a
  // draft takes no number, and the database is rebuilt before the next run.
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const draft = page.getByRole("dialog", { name: "New invoice" });
  await draft.locator("#invoice-job").selectOption({ index: 1 });
  await draft.locator('button[type="submit"]').click();
  // A refusal shows as a note under the form and no navigation: say what the server said.
  // The development server compiles the invoice page on its first visit, which can take
  // longer than 30 s while the rest of the suite's pages are compiling.
  const opened = await page
    .waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
      timeout: 90_000,
    })
    .then(() => true)
    .catch(() => false);
  expect(opened ? [] : ["the draft did not open", ...wrong], "a draft opens").toEqual([]);
  await expect(page.getByRole("heading").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(wrong, "one invoice: nothing went wrong").toEqual([]);
});

test("an admin adds a customer, rewrites their notes, and reads them back", async ({
  page,
}) => {
  const wrong = watch(page);
  await signIn(page, ADMIN);
  await page.goto("/customers");
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  await page.getByRole("button", { name: "Add customer" }).click();
  const form = page.getByRole("dialog", { name: "Add customer" });
  await form.getByLabel("Name").fill(FIXTURE_CUSTOMER);
  await form.getByRole("button", { name: "Add customer" }).click();
  const row = page.getByRole("row").filter({ hasText: FIXTURE_CUSTOMER });
  await expect(row).toHaveCount(1);
  // The form is gone and the focus is not on the page: it is back on the button that
  // opened the form.
  await expect(page.getByRole("button", { name: "Add customer" })).toBeFocused();

  const stamp = `browser suite ${new Date().toISOString()}`;
  await row.getByRole("button", { name: `Open ${FIXTURE_CUSTOMER}` }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Notes").fill(stamp);
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByText("Saved.")).toBeVisible();

  // Read back from the server, not from the form's own state.
  await page.reload();
  await expect(page.getByRole("dialog").getByLabel("Notes")).toHaveValue(stamp);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("a customer open on two screens: other fields both stand, the same one stops and shows what is stored", async ({
  page,
  context,
}) => {
  const wrong = watch(page);
  await signIn(page, ADMIN);
  await page.goto("/customers");
  await page.getByRole("button", { name: "Add customer" }).click();
  const form = page.getByRole("dialog", { name: "Add customer" });
  await form.getByLabel("Name").fill("Two Screens Customer");
  await form.getByLabel("Phone").fill("401-555-0131");
  await form.getByRole("button", { name: "Add customer" }).click();
  await page.getByRole("button", { name: "Open Two Screens Customer" }).click();
  const mine = page.getByRole("dialog");
  await expect(mine.getByLabel("Phone")).toHaveValue("401-555-0131");
  const second = await context.newPage();
  await second.goto(page.url());
  const theirs = second.getByRole("dialog");
  const save = (panel: typeof mine) =>
    panel.getByRole("button", { name: "Save", exact: true });

  // Each changes what the other does not.
  await theirs.getByLabel("Address").fill("9 Elm St");
  await theirs.getByLabel("Notes").fill("Gate code 4411\nLeave the key");
  await save(theirs).click();
  await expect(theirs.getByText("Saved.", { exact: true })).toBeVisible();
  await mine.getByLabel("Email").fill("two@screens.invalid");
  await save(mine).click();
  await expect(mine.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(mine.getByLabel("Address")).toHaveValue("9 Elm St");
  await expect(mine.getByLabel("Notes")).toHaveValue("Gate code 4411\nLeave the key");

  // The same two, and one nobody else touches.
  await mine.getByLabel("Notes").fill("No dog\nRing twice");
  await mine.getByLabel("Phone").fill("");
  await save(mine).click();
  await expect(mine.getByText("Saved.", { exact: true })).toBeVisible();
  await theirs.getByLabel("Notes").fill("Call first");
  await theirs.getByLabel("Phone").fill("401-555-0142");
  await theirs.getByLabel("Address").fill("10 Elm St");
  await save(theirs).click();
  await expect(theirs.getByText(STOPPED)).toBeVisible();
  const under = (field: string) => theirs.locator(`[id$="-${field}-refusal"]`);
  await expect(under("notes")).toHaveText(
    "Changed on another screen to: No dog\nRing twice",
    { useInnerText: true },
  );
  await expect(under("phone")).toHaveText("Cleared on another screen.");
  await expect(under("address")).toHaveCount(0);
  await expect(theirs.getByLabel("Phone")).toBeFocused();
  // What was typed is still there, and none of it is stored.
  await expect(theirs.getByLabel("Notes")).toHaveValue("Call first");
  await expect(theirs.getByLabel("Address")).toHaveValue("10 Elm St");
  await page.reload();
  await expect(mine.getByLabel("Notes")).toHaveValue("No dog\nRing twice");
  await expect(mine.getByLabel("Address")).toHaveValue("9 Elm St");

  // The second click of a double click, after a quick answer, is no second press.
  await save(theirs).hover();
  await second.mouse.down({ clickCount: 2 });
  await second.mouse.up({ clickCount: 2 });
  await expect(theirs.getByText(STOPPED)).toBeVisible();
  await save(theirs).click();
  await expect(theirs.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(theirs.locator('[aria-invalid="true"]')).toHaveCount(0);
  await second.close();
  await page.reload();
  await expect(mine.getByLabel("Notes")).toHaveValue("Call first");
  await expect(mine.getByLabel("Address")).toHaveValue("10 Elm St");
  await expect(mine.getByLabel("Email")).toHaveValue("two@screens.invalid");

  // Nothing changed: nothing is asked, and it says so.
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("customer.update")) asked.push(r.url());
  });
  await save(mine).click();
  await expect(mine.getByText("No change.")).toBeVisible();
  expect(asked).toEqual([]);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Ctrl or Cmd+Z brings back a removed shift while another shift's panel is open", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  // A shift's card is named with its hours; a started shift's panel offers no Remove.
  const cards = page.getByRole("main").getByRole("button", { name: /\d:\d{2}/ });
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  let removed = false;
  for (let i = count - 1; i >= 0 && !removed; i--) {
    await cards.nth(i).click();
    const panel = page.getByRole("dialog");
    const remove = panel.getByRole("button", { name: "Remove shift" });
    if (await remove.isVisible()) {
      await remove.click();
      removed = true;
    } else {
      await panel.getByRole("button", { name: "Close" }).click();
    }
  }
  expect(removed, "a shift that can be removed").toBe(true);
  await expect(page.getByText(/shift on .* removed\./)).toBeVisible();
  await expect(cards).toHaveCount(count - 1);

  // Another shift's panel now stands beside the week; Undo still answers the keyboard.
  await cards.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Undone: the shift is as it was.")).toBeVisible();
  await expect(cards).toHaveCount(count);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Undo by keyboard leaves the focus on the shift that came back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const cards = page.getByRole("main").getByRole("button", { name: /\d:\d{2}/ });
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  for (let i = count - 1; i >= 0; i--) {
    await cards.nth(i).click();
    const remove = page.getByRole("dialog").getByRole("button", { name: "Remove shift" });
    if (await remove.isVisible()) {
      await remove.focus();
      await page.keyboard.press("Enter");
      break;
    }
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  }
  // The shift is gone, so the focus went to Undo.
  const undo = page.locator("[data-toast]").getByRole("button", { name: "Undo" });
  await expect(undo).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Undone: the shift is as it was.")).toBeVisible();
  await expect(cards).toHaveCount(count);
  await expect(page.locator("[data-shift]:focus")).toHaveCount(1);
});

test("a write button keeps the focus through its write", async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto("/settings");
  await page.locator("#company-pay").fill(`browser suite ${new Date().toISOString()}`);
  const save = page.getByRole("button", { name: "Save company" });
  // Nothing grows as it waits, and nothing under it moves as its words come.
  const under = page.locator("#settings-clock");
  const boxes = async () => [
    (await save.boundingBox())?.width,
    ((await under.boundingBox())?.y ?? 0) - ((await save.boundingBox())?.y ?? 0),
  ];
  const before = await boxes();
  const letGo = await holdReads(page, "company.update");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(save).toHaveText("Save company…");
  expect(await boxes()).toEqual(before);
  await letGo(0);
  await expect(page.getByText("Saved.").first()).toBeVisible();
  expect(await boxes()).toEqual(before);
  await expect(save).toBeFocused();
});

test("Settings stops where another screen changed the same detail, and keeps what was typed", async ({
  page,
  context,
}) => {
  await signIn(page, ADMIN);
  await page.goto("/settings");
  const terms = page.locator("#company-terms");
  const was = await terms.inputValue();
  const second = await context.newPage();
  await second.goto("/settings");
  await second.locator("#company-terms").fill("45");
  await second.locator("#company-address").fill("1 Main St\nProvidence, RI");
  await second.getByRole("button", { name: "Save company" }).click();
  await expect(second.getByText("Saved.", { exact: true })).toBeVisible();
  await second.close();

  const save = page.getByRole("button", { name: "Save company" });
  await terms.fill("30");
  await page.locator("#company-pay").fill("Checks to the office.");
  await save.click();
  await expect(page.getByText(STOPPED)).toBeVisible();
  await expect(page.locator("#company-terms-refusal")).toHaveText(
    "Changed on another screen to: 45",
  );
  await expect(terms).toBeFocused();
  await expect(terms).toHaveValue("30");
  await expect(page.locator("#company-pay")).toHaveValue("Checks to the office.");
  await save.click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(terms).toHaveValue("30");
  // What this screen never touched is the other's.
  await expect(page.locator("#company-address")).toHaveValue("1 Main St\nProvidence, RI");

  await terms.fill(was);
  await page.locator("#company-address").fill("");
  await save.click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
});

test("a shift's new hours, saved in its panel, are said with Undo and the focus on it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const cards = page.getByRole("main").getByRole("button", { name: /\d:\d{2}/ });
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  for (let i = count - 1; i >= 0; i--) {
    await cards.nth(i).click();
    const end = page.getByRole("dialog").getByLabel("End");
    if (await end.isEditable()) {
      await end.fill("16:15");
      await page.getByRole("dialog").getByRole("button", { name: "Save shift" }).click();
      break;
    }
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  }
  const toast = page.locator("[data-toast]");
  await expect(toast.getByText(/changed to .*4:15\sPM/)).toBeVisible();
  await expect(toast.getByRole("button", { name: "Undo" })).toBeFocused();
});

test("Schedule says a change only once the server has: until then its card is marked and shut, and Undo comes with the words and takes the focus nobody moved", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const id = await planOne(page, freeDay(13).iso, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");
  const undo = toast.getByRole("button", { name: "Undo" });
  const letGo = await holdReads(page, "shift.update");
  const save = async (end: string) => {
    await dialog.getByLabel("End").fill(end);
    await dialog.getByRole("button", { name: "Save shift" }).click();
    await expect(dialog).toHaveCount(0);
  };

  // Drawn at once, with nothing said of it; after a moment, that it is on its way.
  await card.click();
  await save("15:00");
  await expect(card).toContainText(/8:00\sAM–3:00\sPM/);
  await expect(card).toHaveAttribute("aria-busy", "true");
  await expect(card).toHaveCSS("border-top-style", "dashed");
  await expect(toast).toHaveText("Saving…");
  await expect(undo).toHaveCount(0);
  // Its answer: the words, the way back and the focus on it.
  await letGo(0);
  await expect(toast).toContainText("changed to");
  await expect(undo).toBeFocused();
  await expect(card).not.toHaveAttribute("aria-busy");
  await expect(card).toHaveCSS("border-top-style", "solid");
  // The panel of a shift opened later keeps its focus: Undo takes it once.
  await card.click();
  await expect(dialog).toBeVisible();
  await expect(undo).not.toBeFocused();

  // Pressed while it waits, the card opens nothing; and the focus somebody put elsewhere
  // stays there when the words come.
  await save("14:00");
  await expect(toast).toHaveText("Saving…");
  // Said to be disabled, so the press is made all the same.
  await card.click({ force: true });
  await expect(page).not.toHaveURL(/shift=/);
  await expect(dialog).toHaveCount(0);
  const next = page.getByRole("button", { name: "Next week" });
  await next.focus();
  await letGo(1);
  await expect(undo).toBeVisible();
  await expect(next).toBeFocused();
  // The keys undo from there, from the moment it stands.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(undo).toHaveAttribute("aria-busy", "true");
  await expect(card).toHaveAttribute("aria-busy", "true");
  await letGo(2);
  await expect(toast).toHaveText("Undone: the shift is as it was.");
  await expect(card).toContainText(/8:00\sAM–3:00\sPM/);

  // Held, then refused: put back, said in words, and offered again with what was chosen.
  await page.unroute("**/api/trpc/**shift.update**");
  let cut = () => {};
  const until = new Promise<void>((done) => (cut = done));
  await page.route("**/api/trpc/**shift.update**", async (route) => {
    await until;
    await route.abort();
  });
  await card.click();
  await save("13:00");
  await expect(toast).toHaveText("Saving…");
  await expect(card).toContainText(/8:00\sAM–1:00\sPM/);
  cut();
  await expect(toast).toContainText("We could not tell whether that went through.");
  await expect(card).toContainText(/8:00\sAM–3:00\sPM/);
  await toast.getByRole("button", { name: "Open it again" }).click();
  await expect(dialog.getByLabel("End")).toHaveValue("13:00");
});

test("Undo stays eight seconds and longer under the pointer, and once it goes the keys undo nothing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const id = await planOne(page, freeDay(14).iso, "08:00", "12:00");
  const toast = page.locator("[data-toast]");
  const undo = toast.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("shift.remove")) asked.push(r.url());
  });
  // The keys pressed in the moment it goes, with a picture of it still leaving; and when that
  // was.
  await page.evaluate(() => {
    const at = window as unknown as { went: Promise<[number, number]> };
    at.went = new Promise((done) => {
      const watch = new MutationObserver(() => {
        if (document.querySelector("[data-toast]") !== null) return;
        watch.disconnect();
        const pictures = document.querySelectorAll("[data-leaving]").length;
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
        );
        done([performance.now(), pictures]);
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.waitForTimeout(6_000);
  await toast.hover();
  await page.waitForTimeout(8_500);
  await expect(undo).toBeVisible();
  await page.mouse.move(4, 4);
  const free = await page.evaluate(() => performance.now());
  const [went, pictures] = await page.evaluate(
    () => (window as unknown as { went: Promise<[number, number]> }).went,
  );
  expect(went - free).toBeGreaterThan(7_800);
  expect(went - free).toBeLessThan(10_000);
  expect(pictures).toBe(1);
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  await expect(page.locator(`[data-shift="${id}"]`)).toBeVisible();
  expect(asked).toEqual([]);
});

test("Escape with a time just changed in a shift's panel asks before it drops it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const cards = page.getByRole("main").getByRole("button", { name: /\d:\d{2}/ });
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  for (let i = count - 1; i >= 0; i--) {
    await cards.nth(i).click();
    const end = page.getByRole("dialog").getByLabel("End");
    if (await end.isEditable()) {
      // Changed by keyboard, the focus left in the field: the browser has said nothing yet.
      await end.focus();
      await end.press("ArrowUp");
      break;
    }
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  }
  await page.keyboard.press("Escape");
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/is not saved/)).toBeInViewport();
  // Pressed again it goes on, in the field; only Discard drops the time.
  await page.keyboard.press("Escape");
  await expect(panel.getByText(/is not saved/)).toHaveCount(0);
  await expect(panel.getByLabel("End")).toBeFocused();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toBeHidden();
});

// Whether a person sees it: the middle of it is itself, with nothing drawn over it.
const uncovered = (at: Locator) =>
  at.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top !== null && el.contains(top);
  });

test("in a scrolled panel at phone width, what is not saved is said in sight, and a refused field stands clear of the title", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  await panel
    .getByRole("button", { name: /^Correct / })
    .first()
    .click();
  const times = panel.locator('input[type="datetime-local"]');
  await expect(panel.locator("form select").first()).toBeFocused();
  // The form opens clear of the title: its first words are read, not covered.
  await expect.poll(() => uncovered(panel.locator("form label").first())).toBe(true);

  // Typed low in the form, then Escape: the question is in sight, and so is the field, which
  // has the focus again once the person goes on.
  const last = times.last();
  await last.scrollIntoViewIfNeeded();
  await panel.evaluate((d) => d.scrollBy(0, 200));
  await last.fill((await last.inputValue()).replace(/T\d{2}:\d{2}$/, "T15:45"));
  await page.keyboard.press("Escape");
  const warning = panel.getByText(/is not saved/);
  await expect(warning).toBeVisible();
  const scrolled = () => panel.evaluate((d) => d.scrollTop);
  expect(await scrolled()).toBeGreaterThan(0);
  await expect.poll(() => uncovered(warning)).toBe(true);
  await expect.poll(() => uncovered(last)).toBe(true);
  await panel.getByRole("button", { name: "Keep editing" }).click();
  await expect(warning).toHaveCount(0);
  await expect(last).toBeFocused();
  // Close is pinned with the title: the focus going to it leaves the form where it was.
  const was = await scrolled();
  await panel.getByRole("button", { name: "Close" }).focus();
  expect(await scrolled()).toBe(was);

  // Refused from the foot of the form: the field takes the focus, and it and its label are
  // below the title.
  const first = times.first();
  await first.fill((await first.inputValue()).replace(/^\d{4}/, "0206"));
  await panel.getByRole("button", { name: "Save correction" }).click();
  await expect(first).toHaveAttribute("aria-invalid", "true");
  await expect(first).toBeFocused();
  await expect.poll(() => uncovered(first)).toBe(true);
  const label = panel.locator(`label[for="${await first.getAttribute("id")}"]`);
  await expect.poll(() => uncovered(label)).toBe(true);
});

// Every panel of the office with a form, and how it is opened: the four Adds, a record, a
// shift, a payment, an email, the copy, the export, a day and its editor.
type Opened = { name: string; open: (page: Page, invoice: string) => Promise<void> };
const at =
  (path: string) =>
  async (page: Page): Promise<void> => {
    await page.goto(path);
  };
const firstDay = async (page: Page): Promise<void> => {
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
};
const PANELS: Opened[] = [
  { name: "Add job", open: at("/jobs?do=job") },
  { name: "Add customer", open: at("/customers?do=customer") },
  { name: "New invoice", open: at("/invoices?do=invoice") },
  { name: "Invite a person", open: at("/people?do=invite") },
  { name: "Add shift", open: at("/schedule?do=shift") },
  { name: "Export", open: at("/hours?range=last&do=export") },
  {
    name: "a job",
    open: async (page) => {
      await page.goto("/jobs");
      await page.getByRole("main").locator("[data-open]").first().click();
    },
  },
  {
    name: "a customer",
    open: async (page) => {
      await page.goto("/customers");
      await page.getByRole("main").locator("[data-open]").first().click();
    },
  },
  {
    name: "a shift",
    open: async (page) => {
      // One nobody has clocked in on: a started one has no Save. The test planned it.
      await page.goto(`/schedule?day=${companyDay(0).iso}`);
      await page
        .getByRole("main")
        .locator("[data-shift]")
        .filter({ visible: true, hasNotText: "Started" })
        .last()
        .click();
    },
  },
  { name: "a day", open: firstDay },
  {
    name: "a correction",
    open: async (page) => {
      await firstDay(page);
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^Correct / })
        .first()
        .click();
    },
  },
  {
    name: "missing hours",
    open: async (page) => {
      await firstDay(page);
      const panel = page.getByRole("dialog");
      await panel.getByRole("button", { name: "Add missing hours" }).click();
      // Its main button waits for a job.
      await panel.locator("#missing-job").selectOption({ index: 1 });
    },
  },
  {
    name: "a payment",
    open: async (page, invoice) => {
      await page.goto(invoice);
      await page.getByRole("button", { name: "Record a payment" }).click();
    },
  },
  {
    name: "an email",
    open: async (page, invoice) => {
      await page.goto(invoice);
      await page.getByRole("button", { name: "Send invoice" }).click();
    },
  },
];
// A panel's three pieces, in their order: its head, its body and its foot.
const headOf = (panel: Locator) => panel.locator("> div").nth(0);
const bodyOf = (panel: Locator) => panel.locator("> div").nth(1);
const footOf = (panel: Locator) => panel.locator("> div").nth(2);

// Closed with something in it not saved: asked, and given up.
async function closeAndDiscard(panel: Locator): Promise<void> {
  await panel.getByRole("button", { name: "Close" }).click();
  await panel.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toBeHidden();
}
// Where the browser stands in its history.
const place = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window as unknown as { navigation: { currentEntry: { index: number } } })
        .navigation.currentEntry.index,
  );

// An issued invoice of the test's own, by its address.
async function issuedInvoice(page: Page): Promise<string> {
  const invoice = await newDraft(page);
  await addLine(page, "Walls, two coats");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  await expect(page.getByRole("button", { name: "Record a payment" })).toBeVisible();
  return invoice;
}
async function voidInvoice(page: Page, invoice: string): Promise<void> {
  await page.goto(invoice);
  await page.getByRole("button", { name: "Void invoice" }).click();
  await page.getByRole("button", { name: "Void invoice" }).last().click();
  await expect(page.getByText("Invoice voided.")).toBeVisible();
}

test("in every panel the main button is in view at any scroll, no field that takes the focus is under the head or the foot, and Enter sends the form", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = await issuedInvoice(page);
  await planThisWeek(page, companyDay(0));
  // A form sent by Enter is counted and goes no further: `submit` where what it holds can be
  // sent, `invalid` where the browser refuses a field first.
  await page.addInitScript(() => {
    const w = window as unknown as { sent: number };
    w.sent = 0;
    for (const type of ["submit", "invalid"])
      document.addEventListener(
        type,
        (e) => {
          w.sent += 1;
          e.preventDefault();
          e.stopImmediatePropagation();
        },
        true,
      );
  });
  const found: string[] = [];
  for (const [width, height] of [
    [1280, 680],
    [390, 800],
    [390, 664],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const { name, open } of PANELS) {
      await open(page, invoice);
      const where = `${name} at ${width}x${height}`;
      const panel = page.getByRole("dialog");
      const foot = footOf(panel);
      const main = foot.getByRole("button").first();
      await expect(main, where).toBeVisible();
      await page.waitForLoadState("networkidle");
      // Narrow, it is the whole screen; wide, 512 px of it, and a day of Hours its column.
      const wide = (await panel.boundingBox())!.width;
      const own = ["a day", "a correction", "missing hours"].includes(name) ? 400 : 512;
      expect(Math.round(wide), where).toBe(width === 390 ? 390 : own);
      const inView = async (when: string) => {
        await expect(main, `${where} ${when}`).toBeVisible();
        const box = (await main.boundingBox())!;
        if (box.y < 0 || box.y + box.height > height)
          found.push(`${where}: the main button is cut ${when}`);
        if (!(await uncovered(main))) found.push(`${where}: it is covered ${when}`);
      };
      await inView("as it opens");
      await panel.evaluate((d) => d.scrollTo(0, d.scrollHeight));
      await inView("at its end");
      const sideways = await panel.evaluate((d) => d.scrollWidth - d.clientWidth);
      if (sideways > 0) found.push(`${where}: scrolls sideways by ${sideways} px`);
      // Each field, from its end to its top and back down.
      const fields = bodyOf(panel).locator(
        "input:not([type=hidden]):enabled, select:enabled, textarea:enabled",
      );
      const count = await fields.count();
      const order = [...Array(count).keys()];
      for (const i of [...[...order].reverse(), ...order]) {
        const field = fields.nth(i);
        await field.focus();
        const [top, bottom] = [
          (await headOf(panel).boundingBox())!,
          (await foot.boundingBox())!,
        ];
        const box = (await field.boundingBox())!;
        if (box.y < top.y + top.height - 1 || box.y + box.height > bottom.y + 1)
          found.push(`${where}: field ${i} is under the head or the foot`);
      }
      // Enter in a field of one line.
      const typed = bodyOf(panel).locator("form input:not([type=checkbox]):enabled");
      if ((await typed.count()) > 0) {
        await typed.first().press("Enter");
        const sent = await page.evaluate(
          () => (window as unknown as { sent: number }).sent,
        );
        if (sent === 0) found.push(`${where}: Enter sent nothing`);
      }
    }
  }
  expect(found).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await voidInvoice(page, invoice);
});

test("each Add opens in the panel by its button and by the address, with the focus in its first field, and closes to its button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const panel = page.getByRole("dialog");
  for (const [path, does, label] of [
    ["/jobs", "job", "Add job"],
    ["/customers", "customer", "Add customer"],
    ["/invoices", "invoice", "New invoice"],
    ["/people", "invite", "Invite a person"],
  ] as const) {
    await page.goto(path);
    const button = page.getByRole("main").locator(`[data-opens="${does}"]`);
    for (const by of ["its button", "the address"]) {
      if (by === "its button") await button.click();
      else await page.goto(`${path}?do=${does}`);
      await expect(panel, `${label} by ${by}`).toHaveAccessibleName(label);
      await expect(
        bodyOf(panel).locator("input, select, textarea").first(),
        `${label} by ${by}: the first field`,
      ).toBeFocused();
      // The page is behind it, and its button says what it always says.
      await expect(page.locator("dialog:modal")).toHaveCount(1);
      await expect(button).toHaveText(label);
      await panel.getByRole("button", { name: "Close" }).click();
      await expect(panel).toBeHidden();
      await expect(button, `${label} by ${by}: the focus`).toBeFocused();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  }
  // Said under the title of the two that need saying.
  await page.goto("/invoices?do=invoice");
  await expect(panel.getByText("Starts a draft. Nothing is sent.")).toBeVisible();
  await page.goto("/customers?do=customer");
  await expect(
    panel.getByText("Printed on their invoices, except the notes"),
  ).toBeVisible();

  // Enter sends each, and the page says what was made.
  await panel.getByLabel("Name").fill("Entered Customer");
  await panel.getByLabel("Name").press("Enter");
  await expect(page.getByText("Entered Customer added.")).toBeVisible();
  await expect(panel).toBeHidden();
  await page.goto("/jobs?do=job");
  await panel.getByLabel("Customer").selectOption({ label: "Entered Customer" });
  await panel.getByLabel("Job", { exact: true }).fill("Entered Job");
  await panel.getByLabel("Job", { exact: true }).press("Enter");
  await expect(page.getByText(/^Entered Job/).first()).toBeVisible();
  await expect(panel).toBeHidden();
  await page.goto("/people?do=invite");
  await panel.getByLabel("Email").fill("entered.person@demo.invalid");
  await panel.getByLabel("Name").fill("Entered Person");
  await panel.getByLabel("Name").press("Enter");
  // Their own panel opens in the form's place.
  await expect(panel).toHaveAccessibleName("Entered Person");
  await expect(page).toHaveURL(/\/people\?person=/);
});

test("Escape answers an open question with Cancel, on an invoice's page too, and a held refusal's lines start under its first word", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const panel = page.getByRole("dialog");

  // Deactivate, in a customer's panel: the question takes the place of the foot's buttons.
  await page.goto("/customers");
  await page.getByRole("main").locator("[data-open]").first().click();
  const act = panel.getByRole("button", { name: "Deactivate", exact: true });
  await act.click();
  const question = panel.getByRole("group", { name: "Deactivate" });
  await expect(question).toBeVisible();
  await expect(panel.getByRole("button", { name: "Save", exact: true })).toBeHidden();
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(act).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // Delete a draft, on the invoice's own page, wherever the focus is.
  await newDraft(page);
  const remove = page.getByRole("button", { name: "Delete draft" });
  await remove.click();
  const asked = page.getByRole("group", { name: "Delete draft" });
  await expect(asked).toBeVisible();
  await page.locator("main h1").evaluate((h) => {
    h.tabIndex = -1;
    h.focus();
  });
  await page.keyboard.press("Escape");
  await expect(asked).toHaveCount(0);
  await expect(remove).toBeFocused();
  await deleteDraft(page);

  // A refusal of two lines, at phone width.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.route("**/api/trpc/**customer.create**", (route) => route.abort());
  await page.goto("/customers?do=customer");
  await panel.getByLabel("Name").fill("Never Made");
  await panel.getByLabel("Name").press("Enter");
  const refusal = panel.getByRole("alert");
  await expect(refusal).toBeVisible();
  const lines = await refusal.evaluate((el) => {
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    range.selectNodeContents(words.nextNode()!);
    return [...range.getClientRects()].map((r) => Math.round(r.left));
  });
  expect(lines.length).toBeGreaterThan(1);
  expect(new Set(lines).size, "every line starts at one place").toBe(1);
});

test("a panel is a step of the browser's: Back closes it, Forward opens it again, and Close takes the step out", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = new URL(await issuedInvoice(page)).pathname;
  await planThisWeek(page, companyDay(0));
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const by = (does: string) => main.locator(`[data-opens="${does}"]`).first();
  const record = main.locator("[data-open]").first();
  for (const [path, opener, asked] of [
    ["/jobs", record, "job="],
    ["/jobs", by("job"), "do=job"],
    ["/customers", record, "customer="],
    ["/customers", by("customer"), "do=customer"],
    ["/people", record, "person="],
    ["/people", by("invite"), "do=invite"],
    ["/invoices", by("invoice"), "do=invoice"],
    ["/hours?range=last", main.getByRole("table").getByRole("button").first(), "day="],
    ["/hours", by("export"), "do=export"],
    ["/schedule", main.locator("[data-shift]").last(), "shift="],
    ["/schedule", by("shift"), "do=shift"],
    ["/schedule", by("copy"), "do=copy"],
    [invoice, by("pay"), "do=pay"],
    [invoice, by("send"), "do=send"],
  ] as const) {
    await page.goto(path);
    await expect(opener, `${path}: ${asked}`).toBeEnabled();
    await page.waitForLoadState("networkidle");
    const [url, was] = [page.url(), await place(page)];
    await opener.click();
    await expect(panel, asked).toBeVisible();
    await expect(page).toHaveURL((to) => to.search.includes(asked));
    expect(await place(page), `${asked} is one step`).toBe(was + 1);
    await page.evaluate(() => window.history.back());
    await expect(panel, `${asked}, Back`).toBeHidden();
    await expect(page).toHaveURL(url);
    await page.evaluate(() => window.history.forward());
    await expect(panel, `${asked}, Forward`).toBeVisible();
    // A reload keeps the panel, and that it is a step.
    await page.reload();
    await expect(panel, `${asked}, reloaded`).toBeVisible();
    await page.waitForLoadState("networkidle");
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel, `${asked}, Close`).toBeHidden();
    await expect(page).toHaveURL(url);
    expect(await place(page), `${asked}: its step is out`).toBe(was);
  }

  // The command menu's, over the page it opens on, is a step too. Its keys are heard once the
  // page is the browser's own, and pressed again until then.
  await page.goto("/jobs");
  await expect(record).toBeVisible();
  await page.waitForLoadState("networkidle");
  const was = await place(page);
  const menu = page.locator("dialog[data-command]");
  await expect(async () => {
    if (!(await menu.isVisible())) await page.keyboard.press("ControlOrMeta+k");
    await expect(menu).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await menu.getByRole("combobox").fill("new job");
  await expect(page.getByRole("option").first()).toHaveText(/New job$/);
  await page.keyboard.press("Enter");
  await expect(panel).toHaveAccessibleName("Add job");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect.poll(() => place(page)).toBe(was);

  // One the office did not open: closed, the list stays, and one Back is the page before.
  const id = (await record.getAttribute("data-open")) ?? "";
  await page.goto("/people");
  await page.goto(`/jobs?job=${id}`);
  await expect(panel).toBeVisible();
  await page.waitForLoadState("networkidle");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/jobs$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/people$/);

  await voidInvoice(page, invoice);
});

test("Schedule: a day's own add says in the address whom and which day it is for, and the grid keeps its filter behind it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const show = page.locator("#schedule-only");
  await page.waitForLoadState("networkidle");
  await show.selectOption({ label: "Ana Ruiz" });
  await expect(page).toHaveURL(/who=/);
  const url = page.url();
  const ana = await show.inputValue();
  const rows = page.locator("main table tbody tr");
  await expect(rows).toHaveCount(1);
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Add a shift for Ana Ruiz/ })
    .last()
    .click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByLabel("Person")).toHaveValue(ana);
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(page).toHaveURL(/do=shift/);
  await expect(page).toHaveURL(/day=/);
  await expect(rows).toHaveCount(1);
  // Opened again by its address: the same person and day.
  await page.reload();
  await expect(panel.getByLabel("Person")).toHaveValue(ana);
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(url);
  await expect(rows).toHaveCount(1);
});

test("what is typed in a panel is asked about once, whichever way the panel is left", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  const panel = page.getByRole("dialog");
  const record = page.getByRole("main").locator("[data-open]").first();
  const name = panel.getByLabel("Name", { exact: true });
  const question = panel.getByText("What you changed here is not saved. Discard it?");
  const keep = panel.getByRole("button", { name: "Keep editing" });
  const discard = panel.getByRole("button", { name: "Discard", exact: true });
  await record.click();
  const stored = await name.inputValue();
  await expect(panel).toBeVisible();
  const back = () => page.evaluate(() => window.history.back());
  const ways: [string, () => Promise<void>][] = [
    ["Close", () => panel.getByRole("button", { name: "Close" }).click()],
    ["Cancel", () => panel.getByRole("button", { name: "Cancel", exact: true }).click()],
    ["Escape", () => page.keyboard.press("Escape")],
    ["Back", back],
  ];
  for (const [way, leave] of ways) {
    const opened = page.url();
    await name.fill("Typed and kept");
    await leave();
    await expect(question, way).toBeVisible();
    await expect(panel.getByRole("button", { name: "Save", exact: true })).toBeHidden();
    await expect(keep, way).toBeFocused();
    // Keep editing, and Escape, are the field again, with what was typed.
    if (way === "Back") await page.keyboard.press("Escape");
    else await keep.click();
    await expect(question).toHaveCount(0);
    await expect(name, way).toBeFocused();
    await expect(name).toHaveValue("Typed and kept");
    await expect(page).toHaveURL(opened);
    await leave();
    await discard.click();
    await expect(panel, `${way}, Discard`).toBeHidden();
    await expect(page).toHaveURL(/\/customers$/);
    // Given up: the record as it is stored, and nothing to ask.
    await record.click();
    await expect(name).toHaveValue(stored);
    await leave();
    await expect(panel, `${way}, nothing typed`).toBeHidden();
    await expect(page).toHaveURL(/\/customers$/);
    await record.click();
  }

  // Two quick presses on Cancel leave the question, not the text lost.
  await name.fill("Typed and kept");
  await panel.getByRole("button", { name: "Cancel", exact: true }).dblclick();
  await expect(question).toBeVisible();
  await expect(name).toHaveValue("Typed and kept");
  // The browser asks for itself before the tab is closed or reloaded.
  expect(
    await page.evaluate(
      () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
  ).toBe(true);
  // Back once more, with the question standing, goes back.
  await back();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/customers$/);
});

// Where each row's name and each column's name stand on the page.
const places = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll("main thead th, main tbody tr > td:first-child")].map(
      (el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x + window.scrollX, y + window.scrollY, width, height]
          .map(Math.round)
          .join(" ");
      },
    ),
  );
// The control of a record's row that the focus stands on, by its row.
const rowInFocus = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      document.activeElement?.closest<HTMLElement>("main tr[data-row]")?.dataset.row ??
      null,
  );

test("from 1,024 px the list beside a record stays in use, and nothing in it moves", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const modal = page.locator("dialog:modal");
  const marked = main.locator("tr[aria-current]");
  const close = panel.getByRole("button", { name: "Close" });

  for (const [path, name] of [
    ["/customers", "customer"],
    ["/people", "person"],
    ["/jobs", "job"],
  ] as const) {
    await page.goto(path);
    const openers = main.locator("[data-open]");
    await expect(openers.nth(2)).toBeVisible();
    await page.waitForLoadState("networkidle");
    const was = await places(page);
    const ids = await openers.evaluateAll((all) =>
      all.map((el) => (el as HTMLElement).dataset.open ?? ""),
    );
    const start = await place(page);
    await openers.nth(0).click();
    await expect(panel, path).toBeVisible();
    await expect(modal, `${path}: nothing is shaded`).toHaveCount(0);
    expect(await places(page), `${path}: nothing moved`).toEqual(was);
    // From the list's top to the window's foot, at its right.
    const box = (await panel.boundingBox())!;
    const list = (await main.getByRole("table").boundingBox())!;
    expect([box.x + box.width, box.y + box.height, Math.round(box.width)]).toEqual([
      1280, 720, 512,
    ]);
    expect(Math.abs(box.y - list.y), `${path}: where the list starts`).toBeLessThan(2);
    // The row is marked, and keeps the focus; a column is whole or not there.
    await expect(marked).toHaveAttribute("data-row", ids[0]!);
    await expect.poll(() => rowInFocus(page)).toBe(ids[0]);
    const columns = await main.locator("thead th").evaluateAll((all) =>
      all.map((th) => ({
        end: th.getBoundingClientRect().right,
        seen: getComputedStyle(th).visibility === "visible",
      })),
    );
    for (const { end, seen } of columns) expect(seen, path).toBe(end <= box.x);

    // Tab: into the panel, back to the row, and from the panel's end on to the next row. A
    // job's panel starts with the link to its customer, under its name.
    await page.keyboard.press("Tab");
    await expect(
      name === "job" ? panel.getByRole("link").first() : close,
      path,
    ).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect.poll(() => rowInFocus(page)).toBe(ids[0]);
    await panel.evaluate((d) => {
      const all = [...d.querySelectorAll<HTMLElement>("a[href], button:enabled")];
      all
        .filter((el) => el.offsetParent !== null)
        .at(-1)
        ?.focus();
    });
    await page.keyboard.press("Tab");
    await expect.poll(() => rowInFocus(page)).toBe(ids[1]);

    // J and K move through the list; Enter opens the row they stand on, in its place.
    await page.keyboard.press("j");
    await expect.poll(() => rowInFocus(page)).toBe(ids[2]);
    await page.keyboard.press("k");
    await page.keyboard.press("Enter");
    await expect(marked, `${path}: Enter`).toHaveAttribute("data-row", ids[1]!);
    await expect(page).toHaveURL(new RegExp(`${name}=${ids[1]}`));
    // Another by the mouse, and one Back closes whichever is open.
    await main
      .locator(`tr[data-row="${ids[2]}"] > td`)
      .first()
      .locator("a, button")
      .first()
      .click();
    await expect(marked, `${path}: a press`).toHaveAttribute("data-row", ids[2]!);
    expect(await place(page), `${path}: still one step`).toBe(start + 1);
    await page.evaluate(() => window.history.back());
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(main.locator("[data-covered]")).toHaveCount(0);

    // Escape closes it from the list and from inside.
    for (const from of ["the list", "the panel"]) {
      await openers.nth(0).click();
      await expect(panel).toBeVisible();
      if (from === "the panel") await close.focus();
      await page.keyboard.press("Escape");
      await expect(panel, `${path}: Escape from ${from}`).toBeHidden();
      await expect.poll(() => rowInFocus(page)).toBe(ids[0]);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  }

  // On Jobs: a filter changed beside it stays, by Close and by Back.
  const all = main
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: /^All, \d+$/ });
  const only = main
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: /^Open, \d+$/ });
  await main.locator("[data-open]").first().click();
  await all.click();
  await expect(page).toHaveURL(/status=all/);
  await expect(panel).toBeVisible();
  await close.click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/jobs\?status=all$/);
  await main.locator("[data-open]").first().click();
  await only.click();
  await expect(page).not.toHaveURL(/status=/);
  await page.evaluate(() => window.history.back());
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/jobs$/);

  // The command menu, and the main button, open over it; closed, it is still there.
  await main.locator("[data-open]").first().click();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.locator("dialog[data-command]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[data-command]")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await main.locator('[data-opens="job"]').click();
  await expect(modal).toHaveAccessibleName("Add job");
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(panel).toBeVisible();
  // It starts under the strip of filters however far the page is scrolled.
  await page.evaluate(() => window.scrollTo(0, 260));
  await expect
    .poll(async () => {
      const strip = (await page.locator("main > [data-strip]").boundingBox())!;
      const list = (await main.getByRole("table").boundingBox())!;
      const top = Math.max(strip.y + strip.height, list.y);
      return Math.abs((await panel.boundingBox())!.y - top);
    })
    .toBeLessThan(2);
  // The page's other title goes there, and the focus is on it.
  await page.getByRole("link", { name: "Customers", exact: true }).first().click();
  await expect(page).toHaveURL(/\/customers$/);
  await expect(panel).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

// Safari before 18.4, Chrome before 129 and Firefox before 133 hold what is fixed in a size
// container to that container; `contain: layout` on the page's column does it in any browser.
test("an older browser, which holds a fixed box to the page's column, shows a panel where today's do", async ({
  browser,
}) => {
  const stands = async (width: number, old: boolean): Promise<string[]> => {
    const page = await browser.newPage({ viewport: { width, height: 620 } });
    await signIn(page, ADMIN);
    await page.waitForLoadState("networkidle");
    if (old) await page.addStyleTag({ content: "main { contain: layout }" });
    const box = (of: Locator) =>
      of.evaluate((el) => {
        const { x, y, right, bottom } = el.getBoundingClientRect();
        return [x, y, right, bottom].map(Math.round).join(" ");
      });
    const seen: string[] = [];
    // Within the app, so that the page stays the one the rule was put on.
    const go = async (name: string) => {
      if (width < 768) await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("link", { name, exact: true }).first().click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    };
    await go("People");
    await page.locator("main [data-open]").nth(1).click();
    const panel = page.locator("dialog[open]");
    await expect(panel).toBeVisible();
    seen.push(`a person ${await box(panel)}`);
    // The panel is placed again in the frame after the scroll.
    const scrolled = await page.evaluate(async () => {
      window.scrollTo(0, 60);
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return window.scrollY;
    });
    expect(scrolled, "the page scrolls under it").toBe(60);
    seen.push(`scrolled ${await box(panel)}`);
    await panel.locator("[data-close]").click();
    if (width >= 1200) {
      await go("Hours");
      const pane = page.locator("main div:has(> section[aria-labelledby])").first();
      await expect(pane).toBeVisible();
      seen.push(`the days that ask ${await box(pane)}`);
    }
    await page.close();
    return seen;
  };
  for (const width of [1440, 1100, 390])
    expect(await stands(width, true), `${width}`).toEqual(await stands(width, false));
});

test("a window that crosses 1,024 px turns the record's panel, and keeps it, its text and its step", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  const panel = page.getByRole("dialog");
  const modal = page.locator("dialog:modal");
  const name = panel.getByLabel("Name", { exact: true });
  const start = await place(page);
  await page.getByRole("main").locator("[data-open]").first().click();
  await expect(modal).toHaveCount(1);
  await name.fill("Typed across");
  await resized(page, 1280, 800);
  await expect(modal).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(name).toHaveValue("Typed across");
  await expect(name).toBeFocused();
  await resized(page, 1000, 800);
  await expect(modal).toHaveCount(1);
  await expect(name).toHaveValue("Typed across");
  await expect(name).toBeFocused();
  await closeAndDiscard(panel);
  await expect(page).toHaveURL(/\/customers$/);
  await expect.poll(() => place(page)).toBe(start);
});

// What is seen of a panel or a message that has gone (leaving.ts).
const picture = (page: Page): Locator => page.locator("[data-leaving]");
// Waits, from before the act that closes it, for the panel to leave the page: what stood in its
// place in that same moment, where the focus was two frames later, what a press on that control
// would then reach, and whether the picture was gone after 200 ms.
type Left = {
  inert: boolean;
  hidden: string | null;
  named: number;
  focus: string | undefined;
  reached: boolean;
  dialogs: number;
  after: number;
};
async function untilLeft(page: Page): Promise<() => Promise<Left>> {
  await page.evaluate(() => {
    const at = window as unknown as { left: Promise<unknown> };
    at.left = new Promise((done) => {
      const watch = new MutationObserver(() => {
        if (document.querySelector("dialog") !== null) return;
        watch.disconnect();
        const left = document.querySelector<HTMLElement>("[data-leaving]");
        const named = left?.querySelectorAll(
          "[id], [name], [for], [role], [href], [aria-label], [aria-labelledby], [data-close]",
        ).length;
        // The panel gives it back in its second frame; the third sees it.
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const active = document.activeElement as HTMLElement;
              const { x, y, width, height } = active.getBoundingClientRect();
              const under = document.elementFromPoint(x + width / 2, y + height / 2);
              const seen = {
                inert: left?.inert,
                hidden: left?.getAttribute("aria-hidden"),
                named,
                focus:
                  active.closest<HTMLElement>("tr[data-row]")?.dataset.row ??
                  active.dataset.opens,
                reached: active.contains(under),
                dialogs: document.querySelectorAll("dialog").length,
              };
              setTimeout(
                () =>
                  done({
                    ...seen,
                    after: document.querySelectorAll("[data-leaving]").length,
                  }),
                200,
              );
            }),
          ),
        );
      });
      watch.observe(document.body, { childList: true, subtree: true });
    });
  });
  return () => page.evaluate(() => (window as unknown as { left: Promise<Left> }).left);
}

test("a panel that closes is gone at once, by every road, and what is seen leaving is a picture nobody can press or read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  const panel = page.getByRole("dialog");
  const opener = page.getByRole("main").locator("[data-open]").first();
  await expect(opener).toBeVisible();
  const row = (await opener.getAttribute("data-open")) ?? "";
  const add = page.getByRole("button", { name: "Add customer" });
  const picturedAs = (focus: string): Left => ({
    inert: true,
    hidden: "true",
    named: 0,
    focus,
    reached: true,
    dialogs: 0,
    after: 0,
  });
  for (const [road, go] of [
    ["the X", () => panel.getByRole("button", { name: "Close" }).click()],
    ["Escape", () => page.keyboard.press("Escape")],
    ["Back", () => page.evaluate(() => window.history.back())],
  ] as const) {
    await opener.click();
    await expect(panel, road).toBeVisible();
    const left = await untilLeft(page);
    await go();
    expect(await left(), road).toEqual(picturedAs(row));
  }
  // A save: the form over the page, with its shade.
  await add.click();
  await panel.getByLabel("Name").fill("Gone At Once Customer");
  const left = await untilLeft(page);
  await panel.getByRole("button", { name: "Add customer" }).click();
  expect(await left(), "a save").toEqual(picturedAs("customer"));

  // The row answers in the frame in which its panel leaves.
  const first = (await opener.getAttribute("data-open")) ?? "";
  await opener.click();
  await expect(panel).toBeVisible();
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("dialog [data-close]")?.click();
    const watch = new MutationObserver(() => {
      if (document.querySelector("dialog") !== null) return;
      watch.disconnect();
      document.querySelector<HTMLElement>("main [data-open]")?.click();
    });
    watch.observe(document.body, { childList: true, subtree: true });
  });
  await expect(page).toHaveURL(new RegExp(`customer=${first}`));
  await expect(panel).toBeVisible();
  await expect(picture(page)).toHaveCount(0);
});

test("below 768 px a record is the whole window under the header: its way back names its place and closes it, Back and Escape do the same, and what is typed asks first", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    await page.goto("/customers");
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("dialog");
    const list = page.locator("main table");
    const opener = page.getByRole("main").locator("[data-open]").last();
    const back = panel.getByRole("button", { name: "Close, Customers" });
    // Clear of the bar at the foot, however long the list: a row under it is brought out as it
    // takes the focus.
    await opener.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const was = await page.evaluate(() => window.scrollY);
    for (const [road, go] of [
      ["the way back", () => back.click()],
      ["Escape", () => page.keyboard.press("Escape")],
      ["Back", () => page.evaluate(() => window.history.back())],
    ] as const) {
      const by = `${engine}: ${road}`;
      await opener.click();
      await expect(panel, by).toBeVisible();
      expect(await panel.boundingBox(), by).toEqual({
        x: 0,
        y: 57,
        width: 390,
        height: 844 - 57,
      });
      // Not over the header, whose menu stays in use; the list behind is seen by nobody.
      await expect(page.locator("dialog:modal"), by).toHaveCount(0);
      expect(await uncovered(page.getByRole("button", { name: "Menu" })), by).toBe(true);
      await expect(list, by).toBeHidden();
      await expect(back, by).toHaveText("Customers");
      expect((await back.boundingBox())!.height, by).toBeGreaterThanOrEqual(48);
      await go();
      await expect(panel, by).toHaveCount(0);
      await expect(opener, by).toBeFocused();
      await expect(page, by).toHaveURL(/\/customers$/);
      expect(await page.evaluate(() => window.scrollY), by).toBe(was);
    }

    // The keyboard goes through the header and the panel, and never behind it.
    await opener.click();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const lost = await page.evaluate(() => {
        const el = document.activeElement!;
        return el !== document.body &&
          el.closest("header, dialog, nextjs-portal") === null
          ? el.outerHTML.slice(0, 80)
          : null;
      });
      expect(lost, `${engine}: Tab ${i + 1}`).toBeNull();
    }

    // Typed: each road asks, and the answer is kept or given up.
    const name = panel.getByLabel("Name", { exact: true });
    await name.fill("Typed on a phone");
    for (const go of [
      () => back.click(),
      () => page.evaluate(() => window.history.back()),
    ]) {
      await go();
      await expect(panel.getByText(/is not saved/)).toBeVisible();
      await panel.getByRole("button", { name: "Keep editing" }).click();
      await expect(name).toHaveValue("Typed on a phone");
    }
    await back.click();
    await panel.getByRole("button", { name: "Discard" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/customers$/);
  });
});

test("a form half typed as the window crosses 768 px both ways keeps its text, its focus and its step, and in a low window covers the header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  await page.waitForLoadState("networkidle");
  const start = await place(page);
  await page.getByRole("button", { name: "Add job", exact: true }).click();
  const panel = page.getByRole("dialog");
  const modal = page.locator("dialog:modal");
  const name = panel.getByLabel("Job", { exact: true });
  await expect(modal).toHaveCount(0);
  await name.fill("Half ty");
  for (const [width, modals] of [
    [800, 1],
    [390, 0],
    [1280, 1],
    [390, 0],
  ] as const) {
    await resized(page, width, 844);
    await expect(modal, `at ${width}`).toHaveCount(modals);
    await expect(panel).toBeVisible();
    await expect(name).toHaveValue("Half ty");
    await expect(name).toBeFocused();
  }
  // Its main button first, Cancel beside it, 56 px tall over the window's foot.
  const [main, cancel] = [
    (await footOf(panel).getByRole("button").nth(0).boundingBox())!,
    (await footOf(panel).getByRole("button", { name: "Cancel" }).boundingBox())!,
  ];
  expect([main.height, main.y + main.height]).toEqual([56, 844 - 12]);
  expect(cancel.x).toBeGreaterThan(main.x + main.width);

  // 400 px high nothing is pinned, and the header is not over the title.
  await resized(page, 390, 400);
  expect(await uncovered(panel.getByRole("button", { name: "Close" }))).toBe(true);
  expect((await panel.boundingBox())!.y).toBe(0);
  await panel.evaluate((d) => d.scrollTo(0, 300));
  expect((await headOf(panel).boundingBox())!.y).toBeLessThan(0);
  await resized(page, 390, 844);
  await closeAndDiscard(panel);
  await expect.poll(() => place(page)).toBe(start);
});

test("below 768 px a record comes and goes in a 140 ms fade, without travel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  await page.waitForLoadState("networkidle");
  const opener = page.getByRole("main").locator("[data-open]").first();
  const row = await opener.getAttribute("data-open");
  await opener.click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  expect(
    await panel.evaluate((d) =>
      ["--open", "--open-from"].map((name) => getComputedStyle(d).getPropertyValue(name)),
    ),
  ).toEqual(["140ms", "0px"]);
  // Left the page at once: what fades is a picture of it, over the list in use again.
  const left = await untilLeft(page);
  await panel.getByRole("button", { name: "Close" }).click();
  expect(await left()).toEqual({
    inert: true,
    hidden: "true",
    named: 0,
    focus: row,
    reached: true,
    dialogs: 0,
    after: 0,
  });
  // Under reduced motion there is none.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await opener.click();
  await expect(panel).toBeVisible();
  await page.evaluate(() =>
    document.querySelector<HTMLElement>("dialog [data-close]")!.click(),
  );
  await expect(panel).toHaveCount(0);
  await expect(picture(page)).toHaveCount(0);
});

test("a panel closed while it opens, and opened while it leaves, goes on from where its text stands; with motion reduced nothing is left behind", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  await expect(page.getByRole("main").locator("[data-open]").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  // How strongly the text stands in every frame, in the panel or in the picture of it.
  type Frame = { at: number; opacity: number; off: string; left: boolean };
  const turned = (): Promise<Frame[]> =>
    page.evaluate(async () => {
      const seen: { at: number; opacity: number; off: string; left: boolean }[] = [];
      let on = true;
      const look = () => {
        const box = document.querySelector("dialog[open], [data-leaving]");
        const text = box?.querySelectorAll(":scope > div")[1];
        if (box != null && text != null) {
          const { opacity, translate } = getComputedStyle(text);
          seen.push({
            // The frame's own time, which is what the movement goes by.
            at: Number(document.timeline.currentTime),
            opacity: Number(opacity),
            off: translate,
            left: box.matches("[data-leaving]"),
          });
        }
        if (on) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      const until = async (selector: string) => {
        while (document.querySelector(selector) === null)
          await new Promise((next) => requestAnimationFrame(next));
      };
      const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
      const press = (at: string) => document.querySelector<HTMLElement>(at)?.click();
      press("main [data-open]");
      await until("dialog[open]");
      await wait(40);
      press("dialog [data-close]");
      await until("[data-leaving]");
      press("main [data-open]");
      await until("dialog[open]");
      await wait(400);
      on = false;
      press("dialog [data-close]");
      await wait(300);
      return seen;
    });
  // The most the text can gain in so many ms: what is left to it, along the curve it opens
  // by (theme.css, --open and --open-ease), which is steepest at its start.
  const along = (ms: number): number => {
    const x = Math.min(ms / 180, 1);
    const at = (s: number, a: number, b: number) =>
      3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
    let s = 0;
    while (s < 1 && at(s, 0.16, 0.32) < x) s += 0.001;
    return at(s, 0.85, 1);
  };
  let handed = false;
  for (let i = 0; i < 6 && !handed; i++) {
    const frames = await turned();
    for (const [n, now] of frames.entries()) {
      const before = frames[n - 1];
      // Off the page meanwhile, there was nothing to go on from.
      if (before === undefined || (before.left && before.opacity === 0)) continue;
      const most = before.opacity + (1 - before.opacity) * along(now.at - before.at);
      expect(now.opacity, JSON.stringify(frames)).toBeLessThanOrEqual(most + 0.03);
      if (before.left && !now.left) handed = true;
    }
    expect(frames.at(-1)).toMatchObject({ opacity: 1, off: "none" });
  }
  expect(handed, "opened while the picture was still there").toBe(true);

  // Reduced: there, or gone.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.evaluate(() => {
    const at = window as unknown as { moved: number };
    at.moved = 0;
    new MutationObserver(() => {
      at.moved += document.querySelectorAll("[data-leaving], [data-enter]").length;
    }).observe(document.body, { attributes: true, childList: true, subtree: true });
  });
  const panel = page.getByRole("dialog");
  for (const opens of [
    page.getByRole("main").locator("[data-open]").first(),
    page.getByRole("button", { name: "Add customer" }),
  ]) {
    await opens.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  }
  expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBe(
    0,
  );
});

test("five records opened 60 ms apart end on the fifth, its text whole and in its place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  const openers = page.getByRole("main").locator("[data-open]");
  await expect(openers.nth(4)).toBeVisible();
  const ids = await openers.evaluateAll((all) =>
    all.slice(0, 5).map((el) => (el as HTMLElement).dataset.open ?? ""),
  );
  await page.evaluate(async (ids) => {
    for (const id of ids) {
      document.querySelector<HTMLElement>(`main [data-open="${id}"]`)?.click();
      await new Promise((later) => setTimeout(later, 60));
    }
  }, ids);
  await expect(page).toHaveURL(new RegExp(`person=${ids[4]}`));
  const panel = page.getByRole("dialog");
  await expect(panel).toHaveCount(1);
  await expect(panel).not.toHaveAttribute("data-enter");
  expect(
    await bodyOf(panel).evaluate((el) => {
      const { opacity, translate } = getComputedStyle(el);
      return [opacity, translate];
    }),
  ).toEqual(["1", "none"]);
  await expect(picture(page)).toHaveCount(0);
});

test("beside its list, a record with something typed asks before another row, a link or the command menu leaves it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog").filter({ has: page.locator("[data-close]") });
  const openers = main.locator("[data-open]");
  const name = panel.getByLabel("Name", { exact: true });
  const question = panel.getByText("What you changed here is not saved. Discard it?");
  const keep = panel.getByRole("button", { name: "Keep editing" });
  const discard = panel.getByRole("button", { name: "Discard", exact: true });
  const second = (await openers.nth(1).getAttribute("data-open"))!;
  const ways: [string, () => Promise<void>, () => Promise<void>][] = [
    [
      "another row",
      () => openers.nth(1).click(),
      async () => {
        await expect(main.locator("tr[aria-current]")).toHaveAttribute(
          "data-row",
          second,
        );
        await expect.poll(() => rowInFocus(page)).toBe(second);
      },
    ],
    [
      "a link",
      () => page.locator('header a[href="/schedule"]').first().click(),
      () => expect(page).toHaveURL(/\/schedule$/),
    ],
    [
      "the command menu",
      async () => {
        await page.keyboard.press("ControlOrMeta+k");
        await page.keyboard.type("settings");
        await expect(page.getByRole("option").first()).toHaveText(/Settings$/);
        await page.keyboard.press("Enter");
      },
      () => expect(page).toHaveURL(/\/settings$/),
    ],
  ];
  for (const [way, leave, there] of ways) {
    await page.goto("/customers");
    await openers.nth(0).click();
    await name.fill("Typed and kept");
    await leave();
    await expect(question, way).toBeVisible();
    await expect(keep, way).toBeFocused();
    await keep.click();
    await expect(name, way).toBeFocused();
    await expect(name).toHaveValue("Typed and kept");
    await leave();
    await discard.click();
    await there();
  }

  // The answer to a save of the record before is not said in the one open now.
  let answer: () => void = () => undefined;
  await page.route("**/api/trpc/**customer.update**", async (route) => {
    await new Promise<void>((done) => (answer = done));
    await route.continue();
  });
  await page.goto("/customers");
  await openers.nth(0).click();
  await panel.getByLabel("Notes").fill("Said late");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await openers.nth(1).click();
  await expect(main.locator("tr[aria-current]")).toHaveAttribute("data-row", second);
  const title = await panel.getByRole("heading").first().innerText();
  const read = page.waitForResponse(/customer\.list/);
  answer();
  await read;
  await expect(panel.getByRole("heading").first()).toHaveText(title);
  await expect(panel.getByText("Saved.", { exact: true })).toHaveCount(0);
  await expect(panel.getByLabel("Notes")).not.toHaveValue("Said late");
});

test("Jobs and Customers are two titles in one band, each list with its counts, and a job's customer opens in Customers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const titles = page.getByRole("navigation", { name: "Jobs and customers" });
  const heading = page.getByRole("heading", { level: 1 });
  await page.goto("/jobs");
  await expect(heading).toHaveText("Jobs");
  await expect(heading).toHaveCount(1);
  const rows = main.locator("tr[data-row]");
  await expect(rows.first()).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Each filter's count is how many rows its press leaves; the status is a column of its own
  // under All alone, and only an open job is marked for want of a location.
  for (const filter of ["Open", "Complete", "Archived", "All"]) {
    const button = main.getByRole("button", { name: new RegExp(`^${filter}, \\d+$`) });
    const count = Number((await button.getAttribute("aria-label"))!.split(", ")[1]);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(count);
    await expect(main.locator('thead th[data-key="status"]')).toHaveCount(
      filter === "All" && count > 0 ? 1 : 0,
    );
  }
  for (const row of await rows.filter({ hasText: "No location" }).all())
    await expect(row.locator('td[data-key="status"]')).toHaveText("Open");

  // The customer's link has its own stop between the job's name and its Edit.
  const first = rows.first();
  const customer = first.locator('td[data-key="customer"] a');
  await first.locator("td:first-child a").focus();
  await page.keyboard.press("Tab");
  await expect(customer).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(first.locator("[data-open]")).toBeFocused();
  const name = await customer.innerText();
  await customer.click();
  await expect(page).toHaveURL(/\/customers\?customer=/);
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await page.keyboard.press("Escape");

  // By the keyboard, from one title to the other: the focus is on the new one.
  for (const [list, other] of [
    ["/customers", "Jobs"],
    ["/jobs", "Customers"],
  ] as const) {
    await page.goto(list);
    await page.waitForLoadState("networkidle");
    await titles.getByRole("link").focus();
    await page.keyboard.press("Enter");
    await expect(heading).toHaveText(other);
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCount(1);
  }

  // On a phone, in Spanish, both stand on one line.
  await inSpanish(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  const line = await page
    .getByRole("navigation", { name: "Obras y clientes" })
    .locator("> *")
    .evaluateAll((all) =>
      all.map((el) =>
        Math.round(
          (el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2,
        ),
      ),
    );
  expect(Math.abs(line[0]! - line[1]!)).toBeLessThanOrEqual(1);
  await inLanguage(page, "en");
});

test("a list of invoices that is cut short says no count, and a job from outside the filter says its status in its row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/settings");
  await page.route("**/api/trpc/**invoice.list**", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('"truncated":false', '"truncated":true');
    await route.fulfill({ response, body });
  });
  await page.locator('nav a[href="/invoices"]').click();
  const all = page.getByRole("main").getByRole("button", { name: "All", exact: true });
  await expect(all).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
  await page.goto("/invoices");
  await expect(
    page.getByRole("main").getByRole("button", { name: /^All, \d+$/ }),
  ).toBeVisible();

  await page.goto("/jobs?status=complete");
  const row = page.getByRole("main").locator("tr[data-row]").first();
  const id = (await row.getAttribute("data-row"))!;
  await page.goto(`/jobs?job=${id}`);
  await expect(page.getByRole("main").locator(`tr[data-row="${id}"]`)).toContainText(
    "Complete",
  );
});

test("a job set to a status its list leaves out says so in its panel, and closing goes to the row in its place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const rows = main.locator("tr[data-row]");
  await expect(rows.nth(1)).toBeVisible();
  const [id, next] = [
    (await rows.nth(0).getAttribute("data-row"))!,
    (await rows.nth(1).getAttribute("data-row"))!,
  ];
  const own = main.locator(`tr[data-row="${id}"]`);
  await own.locator("[data-open]").click();
  await panel.getByRole("button", { name: "Change the job's status" }).click();
  await panel.getByLabel("Status").selectOption("complete");
  await panel.getByRole("button", { name: "Set status" }).click();
  await expect(panel).toContainText(
    "Complete. It is no longer under Open. Show it under All",
  );
  await expect(own).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect.poll(() => rowInFocus(page)).toBe(next);

  // Back as it was, from the list it went to.
  await page.goto(`/jobs?status=complete&job=${id}`);
  await panel.getByRole("button", { name: "Change the job's status" }).click();
  await panel.getByLabel("Status").selectOption("open");
  await panel.getByRole("button", { name: "Set status" }).click();
  await expect(panel).toContainText("Open. It is no longer under Complete.");
  await expect(own).toHaveCount(0);
  await panel.getByRole("button", { name: "Show it under All" }).click();
  await expect(own).toHaveAttribute("aria-current", "true");
  await expect(panel.getByText("It is no longer under Complete.")).toHaveCount(0);
});

test("axe finds nothing in any panel, over the page or beside its list", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = await issuedInvoice(page);
  await planThisWeek(page, companyDay(0));
  const person: Opened = {
    name: "a person",
    open: async (page) => {
      await page.goto("/people");
      await page.getByRole("main").locator("[data-open]").first().click();
    },
  };
  const changing: Opened = {
    name: "a person's email, being changed",
    open: async (page) => {
      await page.goto("/people");
      await page.getByRole("button", { name: "Open Luis Herrera", exact: true }).click();
      await page.getByRole("button", { name: "Change the email" }).click();
    },
  };
  const unsigned: Opened = {
    name: "a person not signed in",
    open: async (page) => {
      await page.goto("/people");
      await page.getByRole("button", { name: "Open Sam Carter", exact: true }).click();
    },
  };
  const found: string[] = [];
  const look = async (where: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    for (const v of violations)
      if (v.impact === "serious" || v.impact === "critical")
        found.push(`${where}: ${v.id} at ${v.nodes.map((n) => n.target).join(", ")}`);
  };
  for (const width of [1280, 1000]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { name, open } of [...PANELS, person, changing, unsigned]) {
      await open(page, invoice);
      await expect(page.getByRole("dialog"), name).toBeVisible();
      await page.waitForLoadState("networkidle");
      await look(`${name} at ${width}`);
    }
    // With the question in the foot.
    await page.goto("/customers");
    await page.getByRole("main").locator("[data-open]").first().click();
    const panel = page.getByRole("dialog");
    await panel.getByLabel("Name", { exact: true }).fill("Typed");
    await page.keyboard.press("Escape");
    await expect(panel.getByRole("button", { name: "Keep editing" })).toBeFocused();
    await look(`the question at ${width}`);
    await panel.getByRole("button", { name: "Discard" }).click();
  }
  expect(found).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await voidInvoice(page, invoice);
});

test("Settings stands in three groups, their names beside their cards from 1,024 px, and is read down each column", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  const groups = ["settings-company", "settings-clock", "settings-me"];
  // Each group's name and its card: beside it, or under it.
  const beside = () =>
    page.evaluate(
      (ids) =>
        ids.map((id) => {
          const name = document.getElementById(id)!;
          const card = name.closest("section")!.lastElementChild!;
          return card.getBoundingClientRect().left >= name.getBoundingClientRect().right;
        }),
      groups,
    );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Company",
    "Time clock",
    "Me",
  ]);
  expect(await beside()).toEqual([true, true, true]);
  await page.setViewportSize({ width: 1024, height: 900 });
  expect(await beside()).toEqual([true, true, true]);
  await page.setViewportSize({ width: 1023, height: 900 });
  expect(await beside()).toEqual([false, false, false]);

  // Down the first column, then the second, then Save.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("#company-name").focus();
  const stops: string[] = [];
  for (let stop = 0; stop < 7; stop++) {
    stops.push(
      await page.evaluate(
        () => document.activeElement!.id || document.activeElement!.textContent!,
      ),
    );
    await page.keyboard.press("Tab");
  }
  expect(stops).toEqual([
    "company-name",
    "company-address",
    "company-phone",
    "company-email",
    "company-terms",
    "company-pay",
    "Save company",
  ]);
  const at = async (id: string) => (await page.locator(id).boundingBox())!;
  expect((await at("#company-email")).x).toBe((await at("#company-name")).x);
  expect((await at("#company-terms")).x).toBeGreaterThan((await at("#company-name")).x);
  expect((await at("#company-terms")).y).toBe((await at("#company-name")).y);
});

test("Settings says what an invoice would go out without, and that alone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/settings");
  const fields = ["#company-address", "#company-phone", "#company-email", "#company-pay"];
  const was: string[] = [];
  for (const field of fields) was.push(await page.locator(field).inputValue());
  const save = page.getByRole("button", { name: "Save company" });
  const keep = async (values: string[]) => {
    for (const [i, field] of fields.entries()) await page.locator(field).fill(values[i]!);
    await save.click();
    await expect(page.getByText(/^(Saved|No change)\.$/)).toBeVisible();
  };
  const said = page.getByText(/^No (address|phone|email).* yet\.|^Nothing under/);
  const given = ["1 Main St", "(401) 555-0100", "office@example.com", "Checks."];
  await keep(given);
  await expect(said).toHaveCount(0);
  await keep(["", given[1]!, "", given[3]!]);
  await expect(said).toHaveText("No address or email yet.");
  await keep([...given.slice(0, 3), ""]);
  await expect(said).toHaveText("Nothing under “How to pay” yet.");
  await keep(["", "", "", ""]);
  await expect(said).toHaveText(
    "No address, phone or email yet. Nothing under “How to pay” yet.",
  );
  await inLanguage(page, "es");
  await page.reload();
  await expect(
    page.getByText(
      "Falta la dirección, el teléfono y el correo. Todavía no hay nada en «Cómo pagar».",
    ),
  ).toBeVisible();
  await inLanguage(page, "en");
  await page.reload();
  await page.waitForLoadState("networkidle");
  await keep(was);
});

test("“Saved.” and the button's own end come together on Settings, whatever is read behind them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  // The company, and the person, read again: neither answer comes.
  await holdReads(page, "company.get");
  await holdReads(page, "me.get");
  const terms = page.locator("#company-terms");
  const was = await terms.inputValue();
  const company = page.getByRole("button", { name: "Save company" });
  const [details, me] = [
    page.getByRole("region", { name: "Company" }),
    page.getByRole("region", { name: "Me", exact: true }),
  ];
  for (const value of [String(Number(was) + 1), was]) {
    await terms.fill(value);
    await company.click();
    await expect(details.getByText("Saved.", { exact: true })).toBeVisible();
    await expect(company).toHaveText("Save company");
    await expect(company).not.toHaveAttribute("aria-busy");
    await expect(terms).toHaveValue(value);
  }
  const name = page.locator("#profile-name");
  const called = await name.inputValue();
  const save = me.getByRole("button", { name: "Save", exact: true });
  for (const value of [`${called} B`, called]) {
    await name.fill(value);
    await save.click();
    await expect(me.getByText("Saved.", { exact: true })).toBeVisible();
    await expect(save).not.toHaveAttribute("aria-busy");
    await expect(name).toHaveValue(value);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("Settings on a phone has no bar: each Save stands under its fields, with what came of it beside it and in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-foot]")).toBeHidden();
  const [company, me] = [
    page.getByRole("region", { name: "Company" }),
    page.getByRole("region", { name: "Me", exact: true }),
  ];
  for (const [part, field, button] of [
    [company, "#company-terms", "Save company"],
    [me, "#profile-name", "Save"],
  ] as const) {
    const input = page.locator(field);
    const save = part.getByRole("button", { name: button, exact: true });
    // Close under what it saves.
    const last = part.locator(":is(input, textarea)").last();
    const under = field === "#company-terms" ? last : input;
    const gap =
      (await save.boundingBox())!.y -
      (await under.boundingBox())!.y -
      (await under.boundingBox())!.height;
    expect(gap, button).toBeLessThan(field === "#company-terms" ? 100 : 20);
    const was = await input.inputValue();
    const changed = field === "#company-terms" ? String(Number(was) + 1) : `${was} B`;
    const writes = field === "#company-terms" ? "company.update" : "me.update";
    // Refused, saved, and put back as it was: each said by the button, in sight.
    await page.route(`**/api/trpc/**${writes}**`, (route) => route.abort());
    await input.fill(changed);
    await save.click();
    await expect(part.getByRole("alert")).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.unrouteAll({ behavior: "wait" });
    for (const value of [changed, was]) {
      await input.fill(value);
      await save.click();
      const saved = part.getByText("Saved.", { exact: true });
      await expect(saved).toBeInViewport({ ratio: 1 });
      const [words, box] = [(await saved.boundingBox())!, (await save.boundingBox())!];
      expect(words.y - (box.y + box.height), button).toBeLessThan(20);
      expect(box.y - (words.y + words.height), button).toBeLessThan(20);
    }
  }
});

test("a switch of the time clock says whether it is on, its button the act, and it asks first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  for (const [lang, name, on, off, turnOn, turnOff, saved, cancel] of [
    [
      "en",
      "Time clock",
      /^On: each clock tap records/,
      /^Off: no clock tap records/,
      "Turn location stamps on",
      "Turn location stamps off",
      "Saved.",
      "Cancel",
    ],
    [
      "es",
      "Reloj de horas",
      /^Activado: cada vez que alguien marca/,
      /^Desactivado: al marcar no se anota/,
      "Activar la ubicación al marcar",
      "Desactivar la ubicación al marcar",
      "Guardado.",
      "Cancelar",
    ],
  ] as const) {
    await inLanguage(page, lang);
    await page.goto("/settings");
    const clock = page.getByRole("region", { name });
    // On, as the demo has it: off, and on again.
    for (const [is, act, then] of [
      [on, turnOff, off],
      [off, turnOn, on],
    ] as const) {
      await expect(clock.getByText(is)).toBeVisible();
      await clock.getByRole("button", { name: act }).click();
      const question = clock.getByRole("group", { name: act });
      await expect(question.getByRole("button", { name: cancel })).toBeFocused();
      await question.getByRole("button", { name: act }).click();
      await expect(clock.getByText(then)).toBeVisible();
      await expect(clock.getByText(saved, { exact: true })).toBeVisible();
    }
    // The timezone is said last, and is no field.
    await expect(clock.locator("h3").last()).toHaveText(
      lang === "en" ? "Timezone" : "Zona horaria",
    );
    await expect(clock.locator("input")).toHaveCount(0);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id} at ${v.nodes.map((n) => n.target)}`)).toEqual(
        [],
      );
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await inLanguage(page, "en");
});

test("Settings and Me ask before a changed form is left, and not once it is as it was", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/today");
  const today = page.locator("header").getByRole("link", { name: "Today" }).first();
  await page.locator("header").locator('a[href="/schedule"]').first().click();
  await expect(page).toHaveURL(/\/schedule$/);
  for (const field of ["#company-name", "#profile-name"]) {
    await page.goto("/settings");
    const name = page.locator(field);
    await expect(name).not.toHaveValue("");
    await page.waitForLoadState("networkidle");
    const was = await name.inputValue();
    await name.fill("Changed, not saved");
    // The page waits in the browser's own window: the answer first, then the press.
    const leave = async (agree: boolean): Promise<string> => {
      const asked = page.waitForEvent("dialog");
      const pressed = today.click();
      const dialog = await asked;
      await (agree ? dialog.accept() : dialog.dismiss());
      await pressed;
      return dialog.message();
    };
    expect(await leave(false)).toBe("What you changed here is not saved. Discard it?");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(name).toHaveValue("Changed, not saved");
    await leave(true);
    await expect(page).toHaveURL(/\/today$/);
    // As it was again: nothing to ask.
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await name.fill("Changed, not saved");
    await name.fill(was);
    await today.click();
    await expect(page).toHaveURL(/\/today$/);
  }
});

test("Add shift at phone width: Days stands with its own days, and with the text spaced out at 320 px nothing runs sideways", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/schedule?do=shift");
  const panel = page.getByRole("dialog");
  const days = panel.locator("fieldset");
  const legend = days.locator("legend");
  await expect(legend).toHaveText("Days");
  const [above, name, first] = await days.evaluate((set) => {
    const before = set.previousElementSibling!.getBoundingClientRect();
    const said = set.querySelector("legend")!.getBoundingClientRect();
    const day = set.querySelector("label")!.getBoundingClientRect();
    return [before.bottom, { top: said.top, bottom: said.bottom }, day.top] as const;
  });
  expect(first - name.bottom).toBeLessThan(name.top - above);

  // WCAG 1.4.12's spacing, at the narrowest width.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(() => {
    const spaced = new CSSStyleSheet();
    spaced.replaceSync(
      "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }",
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, spaced];
  });
  expect(await panel.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  const field = (await panel.getByLabel("Person").boundingBox())!;
  expect(Math.round(field.x)).toBe(16);
  expect(Math.round(320 - field.x - field.width)).toBe(16);
});

test("Schedule keeps its week through a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const range = page.getByRole("main").locator("p[aria-live]").first();
  await expect(range).toBeVisible();
  // The week's dates stand while the week itself is still on its way: the week is waited
  // for, and after Next the address, which is what a reload reads.
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  const thisWeek = await range.textContent();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(range).not.toHaveText(thisWeek ?? "");
  await page.waitForURL((url) => url.searchParams.has("week"));
  const nextWeek = await range.textContent();
  await page.reload();
  await expect(range).toHaveText(nextWeek ?? "");

  // A person the week does not list filters nothing: the week's rows still show.
  await page.goto("/schedule?who=nobody");
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
});

test("Schedule: This week is pressed on this week and returns to it, one person is chosen in both views, and a job with no location is a link to its page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const main = page.getByRole("main");
  const grid = main.getByRole("table");
  const now = main.getByRole("button", { name: "This week", exact: true });
  const cards = grid.locator("[data-shift]");
  await expect(cards.first()).toBeVisible();
  await expect(now).toHaveAttribute("aria-pressed", "true");
  const today = companyDay(0);
  await expect(grid.locator("thead th[data-today]")).toHaveText(
    new RegExp(`^\\w{3}\\s${Number(today.iso.slice(8))} · Today$`),
  );
  await main.getByRole("button", { name: "Previous week" }).click();
  await expect(now).toHaveAttribute("aria-pressed", "false");
  await now.click();
  await expect(now).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/week=/);
  await expect(cards.first()).toBeVisible();

  // One person's shifts, by job too: the jobs they are on and no other.
  await main.getByRole("button", { name: "By job", exact: true }).click();
  // The flag stands once a job, at its name.
  const flag = page.getByRole("img", { name: "No location" });
  await expect(cards.filter({ has: flag })).toHaveCount(0);
  await expect(
    grid.getByRole("rowheader", { name: /^Harbor View unit 4B/ }).filter({ has: flag }),
  ).toHaveCount(1);
  await main.locator("#schedule-only").selectOption({ label: "Omar Haddad" });
  await expect(cards.filter({ hasNotText: "Omar Haddad" })).toHaveCount(0);
  await expect(cards.first()).toBeVisible();
  await expect(grid.getByText("1 person", { exact: true })).toHaveCount(0);

  const strip = main.locator("[data-strip]");
  await expect(strip).toContainText("No location: ");
  await strip.getByRole("link", { name: "Harbor View unit 4B" }).click();
  await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}$/);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Harbor View unit 4B");
});

test("Schedule: the plus of a day that has a shift comes under the pointer and to Tab, and adds for that day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const grid = page.getByRole("main").getByRole("table");
  const row = grid.getByRole("row", { name: /^Ana Ruiz/ });
  const day = row.locator("td", { has: page.locator("[data-shift]") }).first();
  const plus = day.getByRole("button", { name: /^Add a shift for Ana Ruiz on / });
  await expect(plus).toHaveCSS("opacity", "0");
  await day.hover();
  await expect(plus).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await expect(plus).toHaveCSS("opacity", "0");
  await day.locator("[data-shift]").last().focus();
  await page.keyboard.press("Tab");
  await expect(plus).toBeFocused();
  await expect(plus).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await panel.getByRole("button", { name: "Close" }).click();
});

test.describe("by touch", () => {
  test.use({ hasTouch: true });
  test("Schedule: the plus of a day that has a shift always shows, under its cards", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await signIn(page, ADMIN);
    await page.goto("/schedule");
    const grid = page.getByRole("main").getByRole("table");
    const row = grid.getByRole("row", { name: /^Ana Ruiz/ });
    const day = row.locator("td", { has: page.locator("[data-shift]") }).first();
    const plus = day.getByRole("button", { name: /^Add a shift for Ana Ruiz on / });
    await expect(plus).toHaveCSS("opacity", "1");
    const [card, box] = await Promise.all([
      day.locator("[data-shift]").last().boundingBox(),
      plus.boundingBox(),
    ]);
    expect(box!.y).toBeGreaterThanOrEqual(card!.y + card!.height);
    await plus.tap();
    await expect(
      page.getByRole("dialog").getByRole("checkbox", { checked: true }),
    ).toHaveCount(1);
  });
});

test("Schedule: no word leaves its card and nothing moves when a past week opens, at 1024, 1200 and 1280 in both languages", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const grid = main.getByRole("table");
  // What in a card ends nearer its edge than the card's own inner space, or past it.
  const over = () =>
    grid.locator("[data-shift]").evaluateAll((cards) =>
      cards.flatMap((card) => {
        const edge =
          card.getBoundingClientRect().right -
          parseFloat(getComputedStyle(card).paddingRight) -
          1;
        const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        const ends = [...card.querySelectorAll("svg")].map((svg) => ({
          what: "a mark",
          right: svg.getBoundingClientRect().right,
        }));
        while (texts.nextNode() !== null) {
          const node = texts.currentNode;
          if (node.parentElement!.closest(".visually-hidden") !== null) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          ends.push({
            what: node.textContent ?? "",
            right: range.getBoundingClientRect().right,
          });
        }
        // A flag stands on its name's last line, not alone under it.
        const alone = [...card.querySelectorAll('[role="img"]')].filter((flag) => {
          const word = document.createRange();
          word.selectNodeContents(flag.previousSibling!);
          return flag.getBoundingClientRect().top > word.getBoundingClientRect().bottom;
        });
        return [
          ...ends
            .filter(({ right }) => right > edge + 0.5)
            .map(({ what, right }) => `${what}: ${Math.round(right - edge)} px`),
          ...alone.map((flag) => `${flag.parentElement!.textContent}: its flag alone`),
        ];
      }),
    );
  // And what in a row's name goes past its column.
  const past = () =>
    grid.locator("tbody th").evaluateAll((heads) =>
      heads.flatMap((head) => {
        const { right } = head.getBoundingClientRect();
        return [...head.querySelectorAll("span")]
          .filter((one) => one.getBoundingClientRect().right > right)
          .map((one) => `${one.textContent} is past its column`);
      }),
    );
  const wrong: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [1024, 1200, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const view of ["", "?view=jobsite"]) {
        await page.goto(`/schedule${view}`);
        await expect(grid.locator("[data-shift]").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        for (const one of [...(await over()), ...(await past())])
          wrong.push(`${lang} at ${width}${view}, ${one}`);
      }
      await page.goto("/schedule");
      await expect(grid.locator("[data-shift]").first()).toBeVisible();
      const before = await standing(grid);
      // The week before this one is read ahead; the one before that is waited for.
      const reads = "**/api/trpc/**shift.week**";
      await page.route(reads, async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue().catch(() => undefined);
      });
      const previous = main.getByRole("button", {
        name: lang === "en" ? "Previous week" : "Semana anterior",
      });
      await previous.click();
      await previous.click();
      await expect(grid).toHaveAttribute("aria-busy", "true");
      const waits = await standing(grid);
      await expect(grid).not.toHaveAttribute("aria-busy", "true");
      const after = await standing(grid);
      await page.unroute(reads);
      // The band, the names over the grid and its first row, whose shifts give it its height;
      // the days in them are others.
      const places = (all: string[]) =>
        all.slice(0, 10).map((one) => one.split(" ").slice(-4, -1).join(" "));
      expect(places(waits), `${lang} at ${width}, on its way`).toEqual(places(before));
      expect(places(after), `${lang} at ${width}, there`).toEqual(places(before));
    }
  }
  expect(wrong).toEqual([]);
});

test("Schedule: at 768 and 390 the week is seven days in one row, each with how many shifts it holds", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const grid = main.getByRole("table");
  const tabs = main.getByRole("group", { name: "Day", exact: true }).getByRole("button");
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto("/schedule");
    await page.waitForLoadState("networkidle");
    await expect(tabs).toHaveCount(7);
    const tops = await tabs.evaluateAll((all) =>
      all.map((b) => Math.round(b.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
    // How many stands under its day: beside "22" a 5 reads as part of the date.
    expect(
      await tabs.evaluateAll((all) =>
        all.every((b) => {
          const [day, count] = [...b.children].map((e) => e.getBoundingClientRect());
          return count!.height > 0 && count!.top >= day!.bottom - 1;
        }),
      ),
    ).toBe(true);
    // At 768 the names take a third of the table, and the shifts the rest.
    if (width === 768)
      expect(
        await grid.evaluate((table) => {
          const names = table.querySelector("tbody th")!.getBoundingClientRect();
          return (
            Math.round((table.getBoundingClientRect().width / names.width) * 10) / 10
          );
        }),
      ).toBe(3);
    for (const tab of await tabs.all()) {
      await tab.click();
      await expect(tab).toHaveAttribute("aria-pressed", "true");
      const shifts = await grid.locator("[data-shift]").filter({ visible: true }).count();
      await expect(tab).toHaveAccessibleName(
        new RegExp(`, ${shifts} ${shifts === 1 ? "shift" : "shifts"}$`),
      );
    }
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test("Schedule's band on a phone keeps one height while its week comes and with every week, at 360 and 390 px in both languages", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const band = page.locator("main [data-navy]");
  const steps = band.getByRole("group");
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [360, 390]) {
      await resized(page, width, 844);
      const seen: [string, number][] = [];
      const look = async (what: string) =>
        seen.push([what, (await band.boundingBox())!.height]);
      for (const query of [
        "",
        "?week=2025-12-29",
        "?week=2026-09-28",
        "?week=2020-01-06",
      ]) {
        await page.goto(`/schedule${query}`, { waitUntil: "commit" });
        await expect(steps).toBeVisible();
        await look(`${query}, first`);
        await page.waitForLoadState("networkidle");
        await look(query);
        // The dates lie over neither arrow.
        const dates = (await steps.locator("p > span").boundingBox())!;
        const [before, after] = [
          (await steps.getByRole("button").nth(0).boundingBox())!,
          (await steps.getByRole("button").nth(1).boundingBox())!,
        ];
        expect(dates.x, query).toBeGreaterThanOrEqual(before.x + before.width);
        expect(dates.x + dates.width, query).toBeLessThanOrEqual(after.x);
        // This week is pressed on its own week alone.
        await expect(steps.locator('[aria-pressed="true"]')).toHaveCount(
          query === "" ? 1 : 0,
        );
      }
      const letGo = await holdReads(page, "shift.week");
      // The week before is read ahead; the next one is waited for.
      await steps.getByRole("button").nth(1).click();
      await expect(page.locator("main table")).toHaveAttribute("aria-busy", "true");
      await look("a week on, awaited");
      const under = page.getByRole("main").getByRole("heading", { level: 2 });
      const stood = (await under.boundingBox())!.y;
      await letGo(0);
      await expect(page.locator("main table")).not.toHaveAttribute("aria-busy", "true");
      await look("a week on");
      expect((await under.boundingBox())!.y, "what stands under the strip").toBe(stood);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      const tall = seen[0]![1];
      expect([lang, width, seen]).toEqual([
        lang,
        width,
        seen.map(([what]) => [what, tall]),
      ]);
    }
  }
  await inLanguage(page, "en");
});

// A phone's day, as it is seen: its rows from the top, who has a shift and who has none.
const phoneDay = (page: Page) =>
  page
    .getByRole("main")
    .locator("table")
    .evaluate((table) => {
      const top = (el: Element) => el.getBoundingClientRect().top;
      const rows = [...table.querySelectorAll("tbody tr")]
        .filter((tr) => tr.checkVisibility())
        .sort((a, b) => top(a) - top(b));
      const written = [...table.querySelectorAll("tbody tr")];
      return {
        rows: rows.map((tr) =>
          tr.hasAttribute("data-row")
            ? [...tr.querySelectorAll("[data-shift]")].filter((c) => c.checkVisibility())
                .length
            : tr.textContent,
        ),
        // Read and reached in the order they are seen.
        asWritten: rows.every((tr, i) => tr === written[i]),
      };
    });

test("Schedule on a phone: each day of the strip says what stands under it, who has a shift comes before who has none, and Undo brings a removed one back into both", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const cards = main.locator("[data-shift]").filter({ visible: true });
  for (const [lang, width, rowsOf, none, day] of [
    ["en", 390, [7], "No shift this day", "Day"],
    ["es", 390, [7], "Sin turno este día", "Día"],
    ["en", 320, [4, 3], "No shift this day", "Day"],
    ["es", 320, [4, 3], "Sin turno este día", "Día"],
  ] as const) {
    await inLanguage(page, lang);
    await resized(page, width, 844);
    const tabs = main.getByRole("group", { name: day, exact: true }).getByRole("button");
    for (const view of ["", "?view=jobsite"]) {
      const at = `${lang} at ${width} ${view}`;
      await page.goto(`/schedule${view}`);
      await page.waitForLoadState("networkidle");
      const boxes = await tabs.evaluateAll((all) =>
        all.map((b) => {
          const { x, y, width, height } = b.getBoundingClientRect();
          return { x, y: Math.round(y), width, height };
        }),
      );
      const rows = [...new Set(boxes.map((b) => b.y))];
      expect(
        rows.map((y) => boxes.filter((b) => b.y === y).length),
        at,
      ).toEqual(rowsOf);
      for (const [i, box] of boxes.entries()) {
        expect(Math.min(box.width, box.height), at).toBeGreaterThanOrEqual(47.9);
        const next = boxes[i + 1];
        if (next?.y === box.y)
          expect(next.x, at).toBeGreaterThanOrEqual(box.x + box.width);
      }
      let all = 0;
      for (const tab of await tabs.all()) {
        await tab.click();
        await expect(tab).toHaveAttribute("aria-pressed", "true");
        const n = await cards.count();
        all += n;
        await expect(tab).toHaveAccessibleName(new RegExp(`, ${n} (shift|turno)s?$`));
        await expect(main.getByRole("heading", { level: 2 })).toHaveText(
          new RegExp(` ${n} (shift|turno)s?$`),
        );
        const { rows, asWritten } = await phoneDay(page);
        // Still a table to a screen reader: the names' column and the day's.
        const table = main.getByRole("table");
        const people = rows.filter((row) => row !== none).length;
        await expect(table.getByRole("columnheader")).toHaveCount(2);
        await expect(table.getByRole("row")).toHaveCount(1 + rows.length);
        await expect(table.getByRole("rowheader")).toHaveCount(people);
        await expect(table.getByRole("cell")).toHaveCount(rows.length);
        expect(asWritten, at).toBe(true);
        const line = rows.indexOf(none);
        const [on, off] =
          line === -1 ? [rows, []] : [rows.slice(0, line), rows.slice(line + 1)];
        expect(
          on.every((held) => Number(held) > 0),
          at,
        ).toBe(true);
        expect(
          off.every((held) => held === 0),
          at,
        ).toBe(true);
      }
      await expect(
        main.getByText(
          lang === "en"
            ? `${all} shift${all === 1 ? "" : "s"} this week`
            : `${all} turno${all === 1 ? "" : "s"} esta semana`,
          { exact: true },
        ),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        at,
      ).toBe(0);
    }
  }
  await inLanguage(page, "en");
  await resized(page, 390, 844);

  // Three shifts in the first view, clear of the bar at its foot.
  await page.goto("/schedule");
  await page.waitForLoadState("networkidle");
  const tabs = main.getByRole("group", { name: "Day", exact: true }).getByRole("button");
  for (const tab of await tabs.all()) {
    await tab.click();
    if ((await cards.count()) >= 3) break;
  }
  const foot = (await page.locator(FOOT).boundingBox())!;
  const third = (await cards.nth(2).boundingBox())!;
  expect(third.y + third.height).toBeLessThanOrEqual(foot.y);

  // A day answers a press before it is let go.
  const other = main.locator('[aria-pressed="false"]').last();
  const still = await other.evaluate((b) => getComputedStyle(b).backgroundColor);
  await other.hover();
  await page.mouse.down();
  await expect(other).not.toHaveCSS("background-color", still);
  await page.mouse.up();

  // A shift taken away leaves the strip, the week's count and its person's place; Undo brings
  // it back into all three.
  await planOne(page, freeDay(22).iso, "08:00", "12:00");
  const count = main.getByText(/^\d+ shifts? this week$/);
  const monday = tabs.first();
  await expect(count).toHaveText("1 shift this week");
  await expect(monday).toHaveAccessibleName(/, 1 shift$/);
  expect((await phoneDay(page)).rows.slice(0, 2)).toEqual([1, "No shift this day"]);
  await cards.first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove shift" }).click();
  await expect(count).toHaveText("0 shifts this week");
  await expect(monday).toHaveAccessibleName(/, 0 shifts$/);
  expect((await phoneDay(page)).rows[0]).toBe("No shift this day");
  await page.locator("[data-toast]").getByRole("button", { name: "Undo" }).click();
  await expect(count).toHaveText("1 shift this week");
  await expect(monday).toHaveAccessibleName(/, 1 shift$/);
  expect((await phoneDay(page)).rows.slice(0, 2)).toEqual([1, "No shift this day"]);
});

test("Schedule on a phone: every shift and every plus is a target of its own, the last of them stands clear of Add shift, and nothing is pinned in a low window", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    const main = page.getByRole("main");
    const bar = page.locator(FOOT);
    for (const width of [390, 320]) {
      const at = `${engine} at ${width}`;
      await resized(page, width, 844);
      await page.goto("/schedule");
      await page.waitForLoadState("networkidle");
      const stops = main.locator("tbody button").filter({ visible: true });
      const boxes = await stops.evaluateAll((all) =>
        all.map((b) => {
          const { left, right, top, bottom } = b.getBoundingClientRect();
          return { left, right, top, bottom };
        }),
      );
      expect(boxes.length, at).toBeGreaterThan(0);
      for (const [i, box] of boxes.entries()) {
        expect(box.right - box.left, at).toBeGreaterThanOrEqual(47.9);
        expect(box.bottom - box.top, at).toBeGreaterThanOrEqual(47.9);
        for (const other of boxes.slice(i + 1))
          expect(
            box.right <= other.left ||
              other.right <= box.left ||
              box.bottom <= other.top + 0.1 ||
              other.bottom <= box.top + 0.1,
            at,
          ).toBe(true);
      }
      await page.keyboard.press("Shift");
      await stops.last().focus();
      const [last, foot] = [
        (await stops.last().boundingBox())!,
        (await bar.boundingBox())!,
      ];
      expect(last.y + last.height, at).toBeLessThanOrEqual(foot.y);
      expect(await uncovered(stops.last()), at).toBe(true);
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      expect(await uncovered(bar.getByRole("button")), at).toBe(true);

      await resized(page, width, 400);
      await page.evaluate(() => window.scrollTo(0, 0));
      expect((await bar.boundingBox())!.y, at).toBeGreaterThan(400);
    }
  });
});

test("Schedule keeps the focus, the day and what is typed in Add shift as the window goes over 768 px and back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const week = freeDay(23);
  // The second person by name alone has a shift: their row changes place with the width.
  const id = await planOne(page, week.iso, "08:00", "12:00", 2);
  const main = page.getByRole("main");
  const widths = [800, 390, 1280, 390];
  for (const stop of [
    page.locator(`[data-shift="${id}"]`),
    main.getByRole("button", { name: "Copy last week" }),
    main.getByRole("button", { name: "By job" }),
  ]) {
    await stop.focus();
    for (const width of widths) {
      await resized(page, width, 844);
      await expect(stop, `at ${width}`).toBeFocused();
    }
  }
  const { asWritten } = await phoneDay(page);
  expect(asWritten).toBe(true);

  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Person").selectOption({ label: "Ana Ruiz" });
  await panel.getByRole("checkbox").nth(2).check();
  await panel.getByLabel("End").fill("16:45");
  for (const width of widths) {
    await resized(page, width, 844);
    await expect(panel.getByLabel("End")).toBeFocused();
    await expect(panel.getByLabel("End")).toHaveValue("16:45");
    await expect(panel.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await expect(panel.getByRole("button", { name: "Add 1 shift" })).toHaveCount(1);
  }
  await closeAndDiscard(panel);

  // A shift's Remove, once at every width: the form's last line on a phone.
  await page.locator(`[data-shift="${id}"]`).click();
  const remove = panel.getByRole("button", { name: "Remove shift" });
  for (const width of widths) {
    await resized(page, width, 844);
    await expect(remove).toHaveCount(1);
    await expect(footOf(panel).getByRole("button", { name: "Remove shift" })).toHaveCount(
      width < 768 ? 0 : 1,
    );
  }
});

test("a week still on its way reads: axe finds nothing in it, at a desk in English and on a phone in Spanish", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  for (const [lang, width, next] of [
    ["en", 1280, "Next week"],
    ["es", 390, "Semana siguiente"],
  ] as const) {
    await inLanguage(page, lang);
    await resized(page, width, 900);
    await page.goto("/schedule");
    await page.waitForLoadState("networkidle");
    await holdReads(page, "shift.week");
    await page.getByRole("button", { name: next }).click();
    await expect(page.locator("main table")).toHaveAttribute("aria-busy", "true");
    // Its bars stand.
    await page.waitForTimeout(700);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  await inLanguage(page, "en");
});

// Answers of one read, held until they are let go: each by the order it was asked in, and only
// once it has left the page.
async function holdReads(page: Page, read: string) {
  const held: ((() => void) | undefined)[] = [];
  await page.route(`**/api/trpc/**${read}**`, async (route) => {
    await new Promise<void>((done) => held.push(done));
    await route.continue().catch(() => undefined);
  });
  return async (nth: number) => {
    await expect.poll(() => held[nth] !== undefined).toBe(true);
    held[nth]!();
    held[nth] = undefined;
  };
}

// The bars of a table, frame by frame from now until they stand or it has its figures: how
// strongly the first was seen, by the time since it was put there; and how the answer came.
const barsOf = (table: Locator) =>
  table.evaluate(
    (el) =>
      new Promise<{ bars: [number, number][]; came: string | undefined }>((done) => {
        const bars: [number, number][] = [];
        let came: string | undefined;
        const frame = () => {
          const bar = el.querySelector("[data-bar]");
          came ??= el.dataset.came;
          if (bar !== null)
            bars.push([
              Number(bar.getAnimations()[0]?.currentTime ?? 0),
              Number(getComputedStyle(bar).opacity),
            ]);
          if ((bars.length > 0 && bar === null) || bars.at(-1)?.[1] === 1)
            done({ bars, came });
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
  );

// Where a table and its names stand: its days' names, its rows' names, the band over it.
const standing = (table: Locator) =>
  table.evaluate((el) =>
    [
      document.querySelector("main [data-navy]")!,
      ...el.querySelectorAll("thead th, tbody tr > :first-child"),
    ]
      // What only a phone shows stands nowhere here.
      .filter((one) => one.checkVisibility())
      .map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        const says = one.matches("[data-navy]") ? "the band" : one.textContent;
        return [says, ...[x, y, width, height].map(Math.round)].join(" ");
      }),
  );

test("another week in Schedule: its days with the press, no shift of the week before, and bars after a moment", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const main = page.getByRole("main");
  const grid = main.getByRole("table");
  await expect(grid.locator("[data-shift]").first()).toBeVisible();
  const names = await grid.locator("tbody th").allInnerTexts();
  const range = main.locator("p[aria-live]").first();
  const thisWeek = await range.textContent();
  const letGo = await holdReads(page, "shift.week");
  const next = page.getByRole("button", { name: "Next week" });
  await next.click();
  // The dates are the new week's in the band and over its days; the rows keep their names,
  // and nothing in them is of the week before, opens or adds.
  await expect(grid).toHaveAttribute("aria-busy", "true");
  await expect(range).not.toHaveText(thisWeek ?? "");
  const asked = await range.textContent();
  expect(await grid.locator("tbody th").allInnerTexts()).toEqual(names);
  await expect(grid.getByRole("button")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add shift", exact: true }),
  ).toBeDisabled();
  await expect(next).toBeFocused();
  const { bars } = await barsOf(grid);
  expect(bars.filter(([at, seen]) => at < 300 && seen > 0)).toEqual([]);
  expect(bars.at(-1)![1]).toBe(1);
  // Its shifts come: the names over the days and the first row stand where they stood.
  const before = await standing(grid);
  await letGo(0);
  await expect(grid).not.toHaveAttribute("aria-busy", "true");
  const after = await standing(grid);
  expect(after.slice(0, 9)).toEqual(before.slice(0, 9));
  await expect(range).toHaveText(asked ?? "");
  await expect(
    grid.getByRole("button", { name: /^Add a shift for / }).first(),
  ).toBeEnabled();

  // Two presses, and the answers in the wrong order: the last week asked for is drawn.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto("/schedule?week=2031-03-03");
  await expect(grid).toBeVisible();
  await page.waitForLoadState("networkidle");
  const letGoOf = await holdReads(page, "shift.week");
  await next.click();
  await expect(range).toContainText("Mar 10");
  await next.click();
  await expect(range).toContainText("Mar 17");
  await letGoOf(1);
  await expect(grid).not.toHaveAttribute("aria-busy", "true");
  await letGoOf(0);
  await page.waitForTimeout(300);
  await expect(range).toContainText("Mar 17");
  await expect(grid.getByRole("columnheader", { name: /^Mon 17/ })).toBeVisible();
  await expect(
    grid.getByRole("button", { name: /^Add a shift for .*Mar 17/ }).first(),
  ).toBeEnabled();
});

// A week's dates as the band of Hours says them: "Dec 14 – 20, 2026".
const DATES = /^\w{3}\s\d+(,\s\d{4})?\s–\s(\w{3}\s)?\d+,\s\d{4}$/;

test("Hours: other dates show at once with no figure under them, and a filter keeps its rows until the filtered ones come", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours");
  const main = page.getByRole("main");
  const table = main.getByRole("table");
  await expect(table).toBeVisible();
  const band = main.getByText(DATES);
  const total = main
    .getByText("Recorded", { exact: true })
    .locator("xpath=following-sibling::*");
  // The dates and the total on the band, and every word of the table.
  const shown = async () => ({
    dates: await band.innerText(),
    total: (await total.innerText()).trim(),
    table: await table.innerText(),
  });
  const thisWeek = await shown();
  const names = await table.locator("tbody td:first-child").allInnerTexts();
  const letGo = await holdReads(page, "labor.hours");
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(table).toHaveAttribute("aria-busy", "true");
  // The dates asked for, over the names alone: no figure, no total, nothing to open.
  const empty = await shown();
  expect(empty.dates).not.toBe(thisWeek.dates);
  expect(empty.total).toBe("");
  expect(await table.locator("tbody td:first-child").allInnerTexts()).toEqual(names);
  expect(
    (await table.locator("td:not(:first-child)").allInnerTexts()).join("").trim(),
  ).toBe("");
  await expect(table.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export for payroll" })).toBeEnabled();
  const { bars } = await barsOf(table);
  expect(bars.filter(([at, seen]) => at < 300 && seen > 0)).toEqual([]);
  expect(bars.at(-1)![1]).toBe(1);
  const before = await standing(table);
  await letGo(0);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  // The band, the columns' names and the first three rows; who else has hours that week is
  // another list.
  expect((await standing(table)).slice(0, 13)).toEqual(before.slice(0, 13));
  const lastWeek = await shown();
  expect(lastWeek.dates).toBe(empty.dates);
  expect(lastWeek.total).not.toBe(thisWeek.total);
  // The unit is in the column's name and in the band, never in a cell.
  expect(lastWeek.total).toMatch(/^[\d,.]+\sh$/);
  expect(lastWeek.table).toContain("Total, h");
  expect(lastWeek.table).not.toMatch(/\d\sh\b/);

  // The same dates with a filter: the rows stay everyone's until its own come, every word as
  // strong as it was, and what says that they wait comes after a moment, beside them.
  await page.getByLabel("Flagged only").check();
  await expect(table).toHaveAttribute("aria-busy", "true");
  expect(await shown()).toEqual(lastWeek);
  expect(
    await table.evaluate((el) => {
      const strengths: string[] = [];
      for (let on: Element | null = el; on !== null; on = on.parentElement)
        strengths.push(getComputedStyle(on).opacity);
      return strengths.filter((one) => one !== "1");
    }),
  ).toEqual([]);
  await letGo(1);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(main.getByRole("row").filter({ hasText: "Sam Carter" })).toHaveCount(0);

  // Dates that cannot be read say so under the dates asked for, never under the ones before.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/api/trpc/**labor.hours**", (route) => route.abort());
  await page.getByRole("button", { name: "This week" }).click();
  await expect(main.getByRole("alert")).toContainText("Try again");
  await expect(main.getByText(thisWeek.dates).first()).toBeVisible();
  await expect(main.getByText(lastWeek.dates)).toHaveCount(0);
});

test("Hours: the arrows beside the dates go one week, never past this one, and leave with dates that are no week", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  const back = main.getByRole("button", { name: "Previous week", exact: true });
  const on = main.getByRole("button", { name: "Next week", exact: true });
  const thisWeek = main.getByRole("button", { name: "This week", exact: true });
  const from = page.locator("#hours-from");
  const monday = (weeks: number) => companyDay(lastMonday() + 7 * weeks).iso;
  // This week: nothing is recorded after it.
  await expect(from).toHaveValue(monday(1));
  await expect(on).toHaveCount(0);
  await back.click();
  await expect(from).toHaveValue(monday(0));
  await expect(page).toHaveURL(/range=last/);
  await back.click();
  await expect(from).toHaveValue(monday(-1));
  await page.reload();
  await expect(from).toHaveValue(monday(-1));
  await on.click();
  await expect(from).toHaveValue(monday(0));
  // The step onto this week takes its own arrow away: the focus is kept, beside the dates.
  await on.press("Enter");
  await expect(from).toHaveValue(monday(1));
  await expect(on).toHaveCount(0);
  await expect(thisWeek).toBeFocused();

  // Eight days are no week: no arrow, and This week leads back.
  await page.goto(
    `/hours?range=dates&from=${companyDay(lastMonday()).iso}&to=${companyDay(lastMonday() + 7).iso}`,
  );
  await expect(main.getByRole("table")).toBeVisible();
  await expect(back).toHaveCount(0);
  await expect(on).toHaveCount(0);
  await thisWeek.click();
  await expect(from).toHaveValue(monday(1));
  await expect(back).toBeVisible();
});

test("Hours at 1,023: Other dates opens the two dates in place, and what is typed there is kept while they are out of sight", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1023, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours");
  await page.waitForLoadState("networkidle");
  const other = page.getByRole("button", { name: "Other dates" });
  const from = page.locator("#hours-from");
  const through = page.locator("#hours-to");
  await expect(from).toBeHidden();
  await expect(other).toHaveAttribute("aria-expanded", "false");
  await other.click();
  await expect(other).toHaveAttribute("aria-expanded", "true");
  await from.fill("2026-01-05");
  await through.fill("2026-01-11");
  await other.click();
  await expect(from).toBeHidden();
  // Export takes them unseen, and they stand there still.
  await page.getByRole("button", { name: "Export for payroll" }).click();
  await expect(page.getByRole("dialog").getByText("Jan 5 – 11, 2026")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await other.click();
  await expect(from).toHaveValue("2026-01-05");
  await expect(through).toHaveValue("2026-01-11");
  // Dates the rule refuses come into sight with the reason.
  await through.fill("2026-03-11");
  await other.click();
  await expect(from).toBeVisible();
  await expect(page.locator("#hours-dates").getByRole("alert")).toBeVisible();
  // From 1,024 px the row has the room, and the button is gone.
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(other).toBeHidden();
  await expect(from).toBeVisible();
  // The row is one line there, in both languages.
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    await page.goto("/hours");
    await expect(from).toBeVisible();
    const row = await page.locator("main > [data-strip]").boundingBox();
    expect(row!.height, lang).toBe(60);
  }
});

test("a quick answer shows no bar, and answers in the wrong order leave the dates asked for last", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // Each read is answered from the page before, 100 ms after it is asked.
  const answers = new Map<string, { status: number; body: string }>();
  for (const [path, read, press] of [
    ["/hours", "labor.hours", "Previous week"],
    ["/schedule", "shift.week", "Next week"],
  ] as const) {
    await page.route(`**/api/trpc/**${read}**`, async (route) => {
      const url = route.request().url();
      const known = answers.get(url);
      if (known !== undefined) {
        await new Promise((done) => setTimeout(done, 100));
        return route.fulfill({ ...known, contentType: "application/json" });
      }
      const response = await route.fetch();
      answers.set(url, { status: response.status(), body: await response.text() });
      return route.fulfill({ response });
    });
    const table = page.getByRole("main").getByRole("table");
    for (const quick of [false, true]) {
      await page.goto(path);
      await expect(table).toBeVisible();
      await page.waitForLoadState("networkidle");
      const button = page.getByRole("button", { name: press });
      if (!quick) {
        await button.click();
        await expect(table).toHaveAttribute("aria-busy", "true");
        await expect(table).not.toHaveAttribute("aria-busy", "true");
        await page.waitForLoadState("networkidle");
        continue;
      }
      const drawn = barsOf(table);
      await button.click();
      const { bars, came } = await drawn;
      expect(bars.length, path).toBeGreaterThan(0);
      expect(bars.filter(([, seen]) => seen > 0)).toEqual([]);
      // The figures come in by the fade, beside names that stand.
      expect(came, path).toBe("cells");
      await expect(table).not.toHaveAttribute("data-came", /./);
    }
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.goto("/hours?range=dates&from=2031-03-03&to=2031-03-09");
  const main = page.getByRole("main");
  const table = main.getByRole("table");
  await expect(table).toBeVisible();
  const letGo = await holdReads(page, "labor.hours");
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(table).toHaveAttribute("aria-busy", "true");
  await page.getByRole("button", { name: "This week" }).click();
  const range = main.locator("p[aria-live]").first();
  const asked = await range.textContent();
  await letGo(1);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  const words = await table.innerText();
  await letGo(0);
  await page.waitForTimeout(300);
  expect(await range.textContent()).toBe(asked);
  expect(await table.innerText()).toBe(words);
});

test("a first load shows the page's own frame at once, and its rows take the bars' place without moving it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  for (const [path, from, link, read, act] of [
    ["/jobs", "/settings", 'nav a[href="/jobs"]', "job.list", "Add job"],
    ["/people", "/settings", 'nav a[href="/people"]', "people.list", "Invite a person"],
  ] as const) {
    await page.goto(from);
    await page.waitForLoadState("networkidle");
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((done) => (answer = done));
    await page.route(`**/api/trpc/**${read}**`, async (route) => {
      await answered;
      await route.continue();
    });
    await page.locator(link).first().click();
    await page.waitForURL((url) => url.pathname === path);
    const table = page.locator("main table");
    await expect(table.locator("[data-bar]").first(), path).toBeAttached();
    // One word for a screen reader; the title, the columns' names and the button for the eye.
    await expect(page.getByRole("main").getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("status", { name: "Loading" })).toBeAttached();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: act, exact: true })).toBeVisible();
    expect((await table.locator("thead").innerText()).trim(), path).not.toBe("");
    const { bars } = await barsOf(table);
    expect(bars.filter(([at, seen]) => at < 300 && seen > 0)).toEqual([]);
    const heights = () =>
      table.evaluate((el) => [
        Math.round(el.getBoundingClientRect().top),
        Math.round(el.querySelector("thead")!.getBoundingClientRect().height),
        Math.round(el.querySelector("tbody tr")!.getBoundingClientRect().height),
      ]);
    const before = await heights();
    // Pressed now, the form opens as soon as it can: the press is not lost.
    await page.getByRole("button", { name: act, exact: true }).click();
    answer();
    await expect(table.locator("tbody tr[data-row]").first(), path).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
    expect(await heights(), path).toEqual(before);
    await expect(page.getByRole("dialog"), path).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

// A list whose first read does not come, and one with nothing in it, are the page as it always
// is, its card under its columns' names: in the card, what is the matter and the one way on.
test("a list that does not load or has nothing in it keeps its card and its columns' names: Try again keeps its place and the focus until the rows are back, and Hours with nothing flagged offers all of it", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const failed = main.getByRole("alert");
  const again = main.getByRole("button", { name: "Try again" });
  const names = main.locator("thead [role=columnheader]");
  const lists = [
    ["Jobs", "job.list"],
    ["Invoices", "invoice.list"],
    ["People", "people.list"],
    ["Hours", "labor.hours"],
  ] as const;
  for (const [width, pages] of [
    [1280, lists],
    [390, lists.slice(1)],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, read] of pages) {
      // Asked for by the browser, not with the page: from another page of the office.
      await page.goto("/settings");
      await page.waitForLoadState("networkidle");
      let cut = true;
      let answer: (() => void) | undefined;
      await page.route(`**/api/trpc/**${read}**`, async (route) => {
        if (cut) return route.abort();
        await new Promise<void>((done) => (answer = done));
        await route.continue().catch(() => undefined);
      });
      if (width < 768) await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("link", { name, exact: true }).click();
      await expect(failed, `${name}, ${width}`).toContainText("This page did not load.");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
      expect((await names.allInnerTexts()).join("").trim(), name).not.toBe("");
      // The names and what is the matter are in one card.
      const card = (await failed.evaluate((el) => {
        const table = el.closest("main")!.querySelector("table")!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return { left: box.left - table.left, right: table.right - box.right };
      }))!;
      expect(card.left, name).toBeGreaterThan(0);
      expect(card.right, name).toBeGreaterThan(0);
      const stood = await again.boundingBox();

      cut = false;
      await again.focus();
      await page.keyboard.press("Enter");
      await expect(failed).toContainText("Loading");
      await expect(again).toHaveAttribute("aria-busy", "true");
      await expect(again).toBeFocused();
      expect(await again.boundingBox(), `${name}: the button stays`).toEqual(stood);
      await expect.poll(() => answer !== undefined).toBe(true);
      answer!();
      await expect(failed).toHaveCount(0);
      if (name !== "Invoices") {
        await expect(main.locator("tbody tr[data-row]").first(), name).toBeVisible();
      } else {
        // Its figures, lost with the list, are asked for with it.
        await expect(main.locator("[data-navy]")).toContainText("Paid this month");
      }
      await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  }

  // Nothing in it: the same card, and for Hours' flagged days the way back to all of them. A
  // week long before anybody's hours has none.
  await page.setViewportSize({ width: 1280, height: 900 });
  const [from, to] = [lastMonday() - 70, lastMonday() - 64].map((n) => companyDay(n).iso);
  await page.goto(`/hours?range=dates&from=${from}&to=${to}&flagged=1`);
  await page.waitForLoadState("networkidle");
  await expect(main.getByText("Nothing is flagged on these days.").first()).toBeVisible();
  expect((await names.allInnerTexts()).join("").trim()).not.toBe("");
  await main.getByRole("button", { name: "Show all" }).click();
  await expect(page.getByLabel("Flagged only")).not.toBeChecked();
  await expect(main.locator("tbody tr").first()).toContainText("0.00");
});

test("a job and an invoice that do not load are named on the band, and a page of the admins' keeps no room for its button", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const draft = new URL(await newDraft(page)).pathname;
  await page.goto("/jobs");
  const job = await page.locator('main a[href^="/jobs/"]').first().getAttribute("href");
  const main = page.getByRole("main");
  for (const [path, cut, title] of [
    [job!, "job.read", "Job"],
    [draft, "invoice.read", "Invoice"],
  ] as const) {
    await network(page, { unread: true, cut });
    await page.goto(path);
    await expect(main.getByRole("alert"), path).toContainText("This page did not load.");
    await expect(main.getByRole("heading", { level: 1 }), path).toHaveText(title);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  await page.goto(draft);
  await deleteDraft(page);

  // The sentence stands under the band at the page's own space, as on a page that says no.
  const under = async (words: string) => {
    const said = main.getByText(words);
    await expect(said).toBeVisible();
    return said.evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        document.querySelector("main [data-navy]")!.getBoundingClientRect().bottom,
    );
  };
  await page.goto("/jobs/00000000-0000-7000-8000-000000000000");
  const space = await under("The address may be mistyped");
  await signIn(page, WORKER);
  for (const path of ["/people", "/customers"]) {
    // Who they are is not read, or the office takes a worker to their own Today.
    await network(page, { unread: true, cut: "me.get" });
    await page.goto(path);
    await main.getByRole("button", { name: "Try again" }).click();
    expect(await under("This screen is for the office's admins."), path).toBeCloseTo(
      space,
      0,
    );
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

// A read that fails behind rows already on screen: every later read answers 500, the
// clock moves past the 30 s a list stays fresh, and the tab is shown again, which is when
// TanStack Query refetches.
async function failTheNextRefresh(page: Page): Promise<void> {
  await page.route("**/api/trpc/**", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
      : route.continue(),
  );
  await page.clock.fastForward("01:00");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("a failed refresh keeps the rows on Today, Schedule, Hours, an invoice and a day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const draft = new URL(await newDraft(page)).pathname;
  await page.clock.install();

  const screens: { path: string; rows: (p: Page) => ReturnType<Page["locator"]> }[] = [
    {
      path: "/today",
      rows: (p) => p.getByRole("main").getByRole("heading", { level: 2 }).first(),
    },
    { path: "/schedule", rows: (p) => p.getByRole("main").getByRole("table") },
    { path: "/hours?range=last", rows: (p) => p.getByRole("main").getByRole("table") },
    {
      path: draft,
      rows: (p) => p.getByRole("main").getByRole("heading", { level: 1 }),
    },
  ];
  for (const screen of screens) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto(screen.path);
    await expect(screen.rows(page), `${screen.path}: its rows`).toBeVisible();
    // The rows come with the page, stamped with the server's time; this page's clock has
    // been moved on by the screens before it, so it finds them stale and reads them again
    // at once. That read is let finish: it is not the refresh that is to fail.
    await page.waitForLoadState("networkidle");
    await failTheNextRefresh(page);
    await expect(
      page.locator("[data-refresh-failed]"),
      `${screen.path}: the line`,
    ).toBeVisible();
    // "Try again" ends the sentence: on its last line, a word's space after it.
    const [level, room] = await page
      .locator("[data-refresh-failed] > span")
      .evaluate((said) => {
        const line = (at: Node) => {
          const range = document.createRange();
          range.selectNodeContents(at);
          return [...range.getClientRects()].at(-1)!;
        };
        const act = line(said.querySelector("button")!);
        const words = line(said.firstChild!);
        return [Math.abs(act.bottom - words.bottom), act.left - words.right];
      });
    expect(level, `${screen.path}: Try again is level`).toBeLessThan(1);
    expect(room, `${screen.path}: Try again follows`).toBeLessThan(8);
    await expect(screen.rows(page), `${screen.path}: the rows stay`).toBeVisible();
    await expect(page.getByText("This page did not load.")).toHaveCount(0);
  }

  // A day's panel on Hours.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(panel.locator("section")).toBeVisible();
  await failTheNextRefresh(page);
  await expect(panel).toBeVisible();
  await expect(panel.locator("section")).toBeVisible();

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto(draft);
  await deleteDraft(page);
});

test("what is said at a field or over a panel's buttons moves none of them, and a question stands clear of its own", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const place = async (at: Locator) => (await at.boundingBox())!;
  // Without movement: a panel coming in has not yet come to its place.
  const viewport = { width: 1280, height: 900 };
  const still = { viewport, reducedMotion: "reduce" } as const;

  // End early, beside a time that is refused: Rosa is on the clock in a prepared company.
  const busy = await signedIn(browser, baseURL!, "busy", "en", still);
  await busy.goto("/schedule");
  await busy.locator(`[data-shift="${SHIFT.rosa}"]`).click();
  const shift = busy.getByRole("dialog");
  const early = shift.getByRole("button", { name: "End early" });
  const time = shift.locator('input[type="time"]');
  await expect(early).toBeEnabled();
  const [stood, now] = [await place(early), await time.inputValue()];
  await time.fill("18:30");
  await expect(
    shift.getByText("Choose a time before the end the shift has now."),
  ).toBeVisible();
  expect(await place(early)).toEqual(stood);

  // Its question, in the panel's foot: 12 px over its button, as every question is.
  await time.fill(now);
  await early.click();
  const question = shift.getByRole("group", { name: "End early" });
  const says = await place(question.locator("p"));
  const agree = await place(question.getByRole("button", { name: "End early" }));
  expect(agree.y - says.y - says.height).toBeCloseTo(12, 0);
  await question.getByRole("button", { name: "Cancel" }).click();

  // Hours names who is still on the clock there: each name's target begins where the one
  // before it ends.
  await busy.setViewportSize({ width: 390, height: 800 });
  await busy.goto("/hours");
  const names = busy
    .getByRole("region", { name: "Still on the clock" })
    .getByRole("button");
  await expect(names).toHaveCount(3);
  const targets = await Promise.all((await names.all()).map(place));
  for (const [i, target] of targets.slice(1).entries())
    expect(target.y).toBeCloseTo(targets[i]!.y + targets[i]!.height, 0);

  // In the week, where a tablet's column has no room for the words beside it, the clock stands
  // in the middle of its row; where there is room, over them.
  const row = busy.getByRole("row", { name: /^Rosa Medina/ });
  const running = row.getByRole("button", { name: /^on the clock/ });
  const middle = async (at: Locator) => {
    const { y, height } = await place(at);
    return y + height / 2;
  };
  await busy.setViewportSize({ width: 768, height: 900 });
  await expect(running).toHaveCount(1);
  const off = (await middle(running.locator("svg"))) - (await middle(row));
  expect(Math.abs(off)).toBeLessThan(1.5);
  await busy.setViewportSize(viewport);
  const words = running.getByText("on the clock");
  expect((await place(words)).height).toBeGreaterThan(12);
  expect(await middle(words)).toBeGreaterThan(await middle(running.locator("svg")));

  // An invoice's acts on a tablet share a row with what is owed: the file's name comes under
  // them.
  await busy.setViewportSize({ width: 768, height: 900 });
  await busy.goto(`/invoices/${INVOICE.paid}`);
  const pdf = busy.getByRole("button", { name: "Download PDF" });
  const owed = busy.getByText("Owed", { exact: true }).filter({ visible: true });
  const at = await place(pdf);
  expect(at.y).toBeLessThan((await place(owed)).y + 24);
  await pdf.click();
  await expect(busy.getByRole("status").getByText(/\.pdf/)).toBeVisible();
  await expect(pdf).toBeEnabled();
  expect(await place(pdf)).toEqual(at);
  await busy.context().close();

  // Dates that are no week have the arrows' room on a phone, and stay on one line.
  const phone = {
    viewport: { width: 390, height: 800 },
    reducedMotion: "reduce",
  } as const;
  const spanish = await signedIn(browser, baseURL!, "busy", "es", phone);
  await spanish.goto("/hours?range=dates&from=2020-01-06&to=2020-01-19");
  const dates = spanish.getByRole("group", { name: "Horas" }).getByText("6–19 ene 2020");
  expect((await place(dates)).height).toBeLessThan(28);
  await spanish.context().close();

  // Dates Hours refuses: what stands beside them stays.
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  const beside = [
    main.getByText("Flagged only", { exact: true }),
    main.getByRole("button", { name: "Export for payroll" }),
  ];
  const were = await Promise.all(beside.map(place));
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByLabel("Through").fill("2026-03-31");
  await page.getByRole("button", { name: "Show these dates" }).click();
  await expect(
    main.getByText("Choose up to 31 days, the first no later than the last."),
  ).toBeVisible();
  expect(await Promise.all(beside.map(place))).toEqual(were);

  // The file's name, said once it is saved.
  await page.goto("/hours?range=last&do=export");
  const panel = page.getByRole("dialog");
  const download = panel.getByRole("button", { name: "Download CSV" });
  await expect(download).toBeEnabled();
  const before = await place(download);
  await download.click();
  await expect(panel.getByRole("status").getByText(/\.csv/)).toBeVisible();
  await expect(download).toBeEnabled();
  expect(await place(download)).toEqual(before);
});

test("a job's second Create invoice opens the same draft, and each act ends with its sentence", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);

  // A job waits for its invoice only while it has a shift today or later: the week's last
  // day, which is never behind today, is given one first.
  await planThisWeek(page, companyDay(lastMonday() + 13));

  // A job whose next step is its invoice.
  await page.goto("/jobs?status=all");
  const links = page.getByRole("main").locator('a[href^="/jobs/"]');
  await expect(links.first()).toBeVisible();
  const hrefs = await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  let jobPath: string | null = null;
  for (const href of hrefs) {
    await page.goto(href!);
    // At the end of its steps: beside its invoices it stands on every job with no draft.
    const create = page
      .getByRole("region", { name: "Where this job stands" })
      .getByRole("button", { name: "Create invoice" });
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    if (await create.isVisible()) {
      jobPath = href;
      break;
    }
  }
  expect(jobPath, "a job waiting for its invoice").not.toBeNull();
  await page.getByRole("button", { name: "Create invoice" }).click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  const draft = page.url();

  // Back on the job, its draft is opened, not another made.
  await page.goto(jobPath!);
  await page.getByRole("link", { name: "Open its draft" }).click();
  await page.waitForURL(draft);

  // Save, issue: each says so.
  await page.getByRole("button", { name: "Add a line" }).click();
  // The editor puts the focus in the line just added, a frame later: waited for, or a
  // late frame takes the focus back while the next field is being typed in.
  await expect(page.getByLabel("Description")).toBeFocused();
  await page.getByLabel("Description").fill("Walls, two coats");
  await page.getByLabel("Quantity").fill("10");
  await page.getByLabel("Price each").fill("50.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  await expect(page.getByText(/^Issued as invoice \d+\.$/)).toBeVisible();
  // Where it stands, as steps: issued, not yet paid, with each step's own act. Send invoice
  // opens on the address to send to.
  await expect(page.locator('[data-step="issued"][data-reached="yes"]')).toBeVisible();
  await expect(page.locator('[data-step="paid"][data-reached="no"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await page.getByRole("button", { name: "Send invoice" }).click();
  await expect(page.getByRole("dialog").getByLabel("Send to")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // A payment: a refused amount is said at its field, which takes the focus; a panel closed
  // without recording forgets what was typed; one recorded hands the focus to its step.
  const pay = page.getByRole("button", { name: "Record a payment" });
  await pay.click();
  const amount = page.getByRole("dialog").getByLabel("Amount", { exact: true });
  await amount.fill("abc");
  await amount.press("Enter");
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Enter the amount paid, above zero.",
  );
  // So is a day still to come, and nothing is sent; with both wrong, one press marks both
  // and the first takes the focus.
  const paidOn = page.getByRole("dialog").getByLabel("Paid on");
  const today = await paidOn.inputValue();
  let sent = 0;
  page.on("request", (asked) => {
    if (asked.url().includes("invoice.recordPayment")) sent += 1;
  });
  const record = page.getByRole("dialog").getByRole("button", { name: "Record payment" });
  const ahead = /^That day has not come yet\. Today is [A-Z][a-z]{2}\s\d{1,2},\s\d{4}\.$/;
  await amount.fill("100.00");
  await paidOn.fill("2099-01-01");
  await record.click();
  await expect(paidOn).toHaveAttribute("aria-invalid", "true");
  await expect(paidOn).toBeFocused();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(ahead);
  await amount.fill("abc");
  await record.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText([
    "Enter the amount paid, above zero.",
    ahead,
  ]);
  await expect(amount).toBeFocused();
  await paidOn.fill(today);
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Enter the amount paid, above zero.",
  );
  expect(sent).toBe(0);
  await amount.fill("999999");
  await amount.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(/still owed\.$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog").getByText(/is not saved/)).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await pay.click();
  // Not what was typed: the amount starts again at what is owed.
  await expect(amount).toHaveValue("500.00");
  await amount.fill("100.00");
  await amount.press("Enter");
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not yet: Paid" })).toBeFocused();
  // A payment that stands keeps the invoice from being voided: that is said in place of
  // the question, and goes once the payment is reversed.
  await expect(
    page.getByText("A payment still stands against this invoice."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Void invoice" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reverse the payment of $100.00" }).click();
  await page
    .getByRole("button", { name: "Reverse the payment of $100.00" })
    .last()
    .click();
  await expect(page.getByText("Payment reversed.")).toBeVisible();
  await expect(
    page.getByText("A payment still stands against this invoice."),
  ).toHaveCount(0);

  // Void: said on the page that is now the void invoice.
  await page.getByRole("button", { name: "Void invoice" }).click();
  await page.getByRole("button", { name: "Void invoice" }).last().click();
  await expect(page.getByText("Invoice voided.")).toBeVisible();

  // A draft deleted: said on the list it goes back to.
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const form = page.getByRole("dialog", { name: "New invoice" });
  await form.locator("#invoice-job").selectOption({ index: 1 });
  await form.locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Delete draft" }).last().click();
  await page.waitForURL((url) => url.pathname === "/invoices");
  await expect(page.getByText("Draft deleted.")).toBeVisible();

  // A customer added says so.
  await page.goto("/customers");
  await page.getByRole("button", { name: "Add customer" }).click();
  await page
    .getByRole("dialog", { name: "Add customer" })
    .getByLabel("Name")
    .fill("Sentence Customer");
  await page
    .getByRole("dialog", { name: "Add customer" })
    .getByRole("button", { name: "Add customer" })
    .click();
  await expect(page.getByText("Sentence Customer added.")).toBeVisible();
});

test("Hours: Export takes the typed dates, a day line is a full target, a correction survives a reconnect", async ({
  page,
}) => {
  await signIn(page, ADMIN);

  // Export, pressed with dates typed and not shown: the file is for those dates.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/hours");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("From").fill("2026-01-05");
  await page.getByLabel("Through").fill("2026-01-11");
  // The office's buttons keep their shared look: the density's text, radius and cursor.
  const look = await page
    .getByRole("button", { name: "Show these dates" })
    .evaluate((b) => {
      const c = getComputedStyle(b);
      return [c.fontSize, c.cursor, c.borderTopLeftRadius !== "0px"];
    });
  expect(look).toEqual(["15px", "pointer", true]);
  await page.getByRole("button", { name: "Export for payroll" }).click();
  await expect(page.getByRole("dialog").getByText("Jan 5 – 11, 2026")).toBeVisible();
  await page.keyboard.press("Escape");

  // At phone width each day of a week is a target of its own.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/hours?range=last");
  const day = page.getByRole("main").getByRole("table").getByRole("button").first();
  await expect(day).toBeVisible();
  expect((await day.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);

  // A correction being typed in a day's panel is kept through a reconnect.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  await panel
    .getByRole("button", { name: /^Correct / })
    .first()
    .click();
  const time = panel.locator('input[type="datetime-local"]').first();
  await expect(time).toBeVisible();
  const typed = (await time.inputValue()).replace(/T\d{2}:\d{2}$/, "T06:15");
  await time.fill(typed);
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await page.waitForTimeout(1500);
  await expect(time).toHaveValue(typed);
});

// The demo company's day, `n` days from today, as the address writes it and as the office
// says it: "2026-11-16", "Mon, Nov 16" and "Nov 16, 2026".
function companyDay(n: number): { iso: string; weekDay: string; long: string } {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const at = new Date(`${today}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + n);
  const said = (options: Intl.DateTimeFormatOptions) =>
    at.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  return {
    iso: at.toISOString().slice(0, 10),
    weekDay: said({ weekday: "short", month: "short", day: "numeric" }),
    long: said({ year: "numeric", month: "short", day: "numeric" }),
  };
}

// Last week's Monday, in days from today.
const lastMonday = () =>
  -(((new Date(`${companyDay(0).iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 7);

// A day of a week nobody is planned in, whenever this runs: the demo plans the week it is
// opened in and none after it. `week` is the test's own, from 4 up; day 0 is its Monday.
const freeDay = (week: number, day = 0) => companyDay(lastMonday() + 7 * week + day);

test("Hours: a blank past day opens on the person's shift, and what is added there fills the week", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // Last week's Wednesday: Sam has a shift that day and no hours anywhere.
  const monday = lastMonday();
  const wednesday = companyDay(monday + 2);
  await page.goto(`/schedule?week=${companyDay(monday).iso}`);
  await page
    .getByRole("button", { name: `Add a shift for Sam Carter on ${wednesday.weekDay}` })
    .click();
  const shift = page.getByRole("dialog");
  await shift
    .getByLabel("Job", { exact: true })
    .selectOption({ label: "Whitmore exterior repaint" });
  await shift.getByLabel("Start").fill("08:00");
  await shift.getByLabel("End").fill("12:00");
  await shift.locator('button[type="submit"]').click();
  await expect(shift).toBeHidden();

  // The page itself, before any script runs, holds the row of a person with no hours.
  const html = await (await page.request.get("/hours?range=last")).text();
  expect(html).toContain("Sam Carter");
  await page.goto("/hours?range=last");
  const row = page.getByRole("main").getByRole("row").filter({ hasText: "Sam Carter" });
  const day = (iso: string) => row.locator(`td[data-key="${iso}"]`).getByRole("button");
  await expect(row.getByRole("button")).toHaveCount(7);
  await expect(row).toContainText("0.00");

  // By keyboard: the day opens, and its form stands on that day's shift.
  const cell = day(wednesday.iso);
  await expect(cell).toHaveAccessibleName(
    `Sam Carter, ${wednesday.weekDay}: no hours, open the day`,
  );
  await cell.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  const missing = panel.getByRole("button", { name: "Add missing hours" });
  await missing.click();
  const start = panel.locator("#missing-start");
  const end = panel.locator("#missing-end");
  await expect(start).toHaveValue(`${wednesday.iso}T08:00`);
  await expect(end).toHaveValue(`${wednesday.iso}T12:00`);

  // A year mistyped is refused under its field, and nothing is sent.
  await start.fill(`0206${wednesday.iso.slice(4)}T08:00`);
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.locator("#missing-start-refusal")).toHaveText(
    "Enter a date from 2000 to 2099 and a time. A time the clocks skipped that day cannot be used.",
  );
  await start.fill(`${wednesday.iso}T08:00`);
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(missing).toBeFocused();

  // Hours typed on another day are saved there, and the note says which.
  const tuesday = companyDay(monday + 1);
  await missing.click();
  await start.fill(`${tuesday.iso}T09:00`);
  await end.fill(`${tuesday.iso}T10:30`);
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(
    panel.getByText(`Saved on another day: ${tuesday.long}.`, { exact: true }),
  ).toBeVisible();
  await expect(missing).toBeFocused();

  // The week behind the panel holds both, and the focus is back on the day.
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(cell).toBeFocused();
  await expect(cell).toContainText("4.00");
  await expect(day(tuesday.iso)).toContainText("1.50");
  await expect(row.getByRole("cell").last()).toHaveText("5.50", { useInnerText: true });

  // One person asked for, with nothing recorded on the dates: named, with a row, and a day
  // opens up to today and no further. At phone width each of those is a full target.
  const id = (await row.getAttribute("data-row")) ?? "";
  await page.goto(
    `/hours?range=dates&from=${companyDay(-3).iso}&to=${companyDay(3).iso}&person=${id}`,
  );
  await expect(page.getByText("Only Sam Carter.")).toBeVisible();
  await expect(row.getByRole("button")).toHaveCount(4);
  await expect(day(companyDay(0).iso)).toHaveAccessibleName(
    `Sam Carter, ${companyDay(0).weekDay}: no hours, open the day`,
  );
  await page.setViewportSize({ width: 390, height: 800 });
  const box = await day(companyDay(0).iso).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  await page.setViewportSize({ width: 1280, height: 900 });

  // With the flagged alone, a person with nothing flagged has no row.
  await page.getByLabel("Flagged only").check();
  await expect(page.getByText("Nothing is flagged on these days.")).toBeVisible();
  await expect(page.getByText("Only Sam Carter.")).toBeVisible();
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Hours: what came of a correction is seen after its panel was closed: refused, unanswered, saved", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  const said = main.getByRole("alert");
  const day = (n: number) =>
    main
      .getByRole("row")
      .filter({ hasText: "Sam Carter" })
      .locator(`td[data-key="${companyDay(lastMonday() + n).iso}"]`);
  const who = (n: number) => `Sam Carter, ${companyDay(lastMonday() + n).weekDay}`;
  const panel = page.getByRole("dialog");
  const missing = panel.getByRole("button", { name: "Add missing hours" });
  const send = panel.getByRole("button", { name: /^Add hours/ });
  const close = panel.getByRole("button", { name: "Close" });

  // The write leaves at the press and waits; `answer` then ends it as it is told to.
  let answer: () => void = () => undefined;
  let sent = 0;
  const hold = async (end: (route: Route) => Promise<void>) => {
    await page.unroute("**/api/trpc/**labor.correct**");
    await page.route("**/api/trpc/**labor.correct**", async (route) => {
      sent += 1;
      await new Promise<void>((done) => (answer = done));
      await end(route);
    });
  };
  const add = async (from: string, to: string) => {
    const before = sent;
    await missing.click();
    await panel
      .locator("#missing-job")
      .selectOption({ label: "Whitmore exterior repaint" });
    await panel.locator("#missing-start").fill(from);
    await panel.locator("#missing-end").fill(to);
    await send.press("Enter");
    await expect.poll(() => sent).toBe(before + 1);
  };
  const on = (n: number, time: string) => `${companyDay(lastMonday() + n).iso}T${time}`;

  // Refused: the button keeps the focus while it waits, the panel closes when asked to, and
  // the page says whose day it was and why.
  await hold((route) => route.continue());
  await day(3).getByRole("button").click();
  await add(`${companyDay(1).iso}T08:00`, `${companyDay(1).iso}T09:00`);
  await expect(send).toHaveText("Add hours…");
  await expect(send).toHaveAttribute("aria-busy", "true");
  await expect(send).toBeFocused();
  await close.click();
  await expect(panel).toBeHidden();
  await expect(said).toHaveCount(0);
  answer();
  await expect(said).toHaveText(
    `${who(3)}: Not saved. One of these times has not happened yet.`,
  );
  await expect(said).toBeInViewport();

  // The day opened again answers for itself. Written, but the answer lost: the page says it
  // cannot tell, and the week is read again, so the hours are there.
  await day(3).getByRole("button").click();
  await hold(async (route) => {
    await route.fetch();
    await route.abort();
  });
  await add(on(3, "09:00"), on(3, "12:00"));
  await close.click();
  await expect(panel).toBeHidden();
  await expect(said).toHaveCount(0);
  answer();
  await expect(said).toHaveText(
    `${who(3)}: We could not tell whether that went through. Look at the day's hours before you try again.`,
  );
  await expect(day(3)).toContainText("3.00");

  // Saved: the figure changes with no further press. What another day still has to say stands.
  await hold((route) => route.continue());
  await day(4).getByRole("button").click();
  await add(on(4, "07:00"), on(4, "09:30"));
  await close.click();
  await expect(panel).toBeHidden();
  answer();
  await expect(day(4)).toContainText("2.50");
  await expect(said).toHaveCount(1);
  await expect(said).toContainText(who(3));

  // Saved on another day than the panel's: the page names it.
  await day(4).getByRole("button").click();
  await add(on(0, "06:00"), on(0, "07:00"));
  await close.click();
  await expect(panel).toBeHidden();
  answer();
  await expect(
    main.getByText(`${who(4)}: Saved on another day: ${companyDay(lastMonday()).long}.`, {
      exact: true,
    }),
  ).toBeVisible();
  await expect(day(0)).toContainText("1.00");

  // Export opened before the answer: its file is asked for once the correction is in, and
  // holds it.
  let files = 0;
  page.on("request", (request) => {
    if (request.url().includes("labor.export")) files += 1;
  });
  const sum = main
    .getByText("Recorded", { exact: true })
    .locator("xpath=following-sibling::*");
  const were = parseFloat((await sum.innerText()).replaceAll(",", ""));
  const file = panel.getByRole("listitem");
  const download = panel.getByRole("button", { name: "Download CSV" });
  const exported = main.getByRole("button", { name: "Export for payroll" });
  await day(4).getByRole("button").click();
  await add(on(4, "13:00"), on(4, "14:00"));
  await close.click();
  await exported.click();
  await expect(panel.getByText("Hours only: no rates and no pay.")).toBeVisible();
  await expect(file).toHaveCount(0);
  await expect(download).toBeDisabled();
  expect(files).toBe(0);
  answer();
  await expect(file.first()).toHaveText(`${(were + 1).toFixed(2)} h in all`);
  await expect(download).toBeEnabled();
  expect(files).toBe(1);
  await close.click();
  await expect(panel).toBeHidden();

  // A refusal that comes behind the open file is said once the page can be seen again.
  await day(4).getByRole("button").click();
  await add(`${companyDay(1).iso}T08:00`, `${companyDay(1).iso}T09:00`);
  await close.click();
  await exported.click();
  answer();
  await expect(file.first()).toHaveText(`${(were + 1).toFixed(2)} h in all`);
  await expect(page.locator("main").getByText(`${who(4)}: Not saved.`)).toHaveCount(0);
  await close.click();
  await expect(
    main.getByText(`${who(4)}: Not saved. One of these times has not happened yet.`),
  ).toBeInViewport();

  // The editor closed and the panel still open: said in the panel, under its own control,
  // with the focus left where it is.
  await day(4).getByRole("button").click();
  const correct = panel.getByRole("button", { name: /^Correct / }).first();
  await correct.click();
  await panel
    .locator('input[type="datetime-local"]')
    .last()
    .fill(`${companyDay(1).iso}T08:00`);
  const before = sent;
  await panel.getByRole("button", { name: "Save correction" }).click();
  await expect.poll(() => sent).toBe(before + 1);
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: /^Save correction/ })).toHaveCount(0);
  answer();
  await expect(
    panel.getByText("Not saved. One of these times has not happened yet."),
  ).toBeVisible();
  await expect(correct).toBeFocused();
  await page.unroute("**/api/trpc/**labor.correct**");
});

test("Hours: a stretch past twelve hours and a clock-out on a break are marked on their day until corrected", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  // Last week's Saturday, which nobody else worked.
  const saturday = companyDay(lastMonday() + 5);
  const main = page.getByRole("main");
  const cell = main
    .getByRole("row")
    .filter({ hasText: "Sam Carter" })
    .locator(`td[data-key="${saturday.iso}"]`);
  const panel = page.getByRole("dialog");
  const entry = (name: string) => panel.getByRole("listitem").filter({ hasText: name });
  const correct = panel.getByRole("button", { name: /^Correct / });
  const save = panel.getByRole("button", { name: "Save correction" });
  const long = /over 12 hours on the clock/i;
  const onBreak = /clocked out on a break/i;

  // In at 7:00 AM and out at 8:30 PM: the clock-out says so, and the clock-in does not. On a
  // job no other test bills: these hours stay.
  await cell.getByRole("button").click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel.locator("#missing-job").selectOption({ label: "Harbor View unit 4B" });
  await panel.locator("#missing-start").fill(`${saturday.iso}T07:00`);
  await panel.locator("#missing-end").fill(`${saturday.iso}T20:30`);
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(entry("Clock out")).toContainText(long);
  await expect(entry("Clock out")).not.toContainText(onBreak);
  await expect(entry("Clock in")).not.toContainText(long);

  // A break from noon that nobody ended: all the time after it is break, and it says so.
  await correct.click();
  await panel.getByRole("button", { name: "Add an entry" }).click();
  await panel
    .getByLabel("Entry 1", { exact: true })
    .selectOption({ label: "Break start" });
  await panel.getByLabel("Entry 1 time").fill(`${saturday.iso}T12:00`);
  await save.click();
  await expect(entry("Clock out")).toContainText(onBreak);
  await expect(entry("Clock out")).toContainText(long);
  await expect(entry("Break start")).not.toContainText(onBreak);

  // The day in the week counts them by name, beside the hours the entries give.
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(cell).toContainText("5.00");
  await expect(cell.getByRole("img")).toHaveAccessibleName(
    "4 flags: Corrected, Entered by hand, Clocked out on a break, Over 12 hours on the clock",
  );

  // On dates that are not a week the day's line says both, and it opens the same day.
  await page.goto(
    `/hours?range=dates&from=${companyDay(lastMonday()).iso}&to=${companyDay(lastMonday() + 7).iso}&flagged=1`,
  );
  const line = main.getByRole("row").filter({ hasText: saturday.weekDay });
  await expect(line).toContainText(onBreak);
  await expect(line).toContainText(long);
  await line.getByRole("button").click();

  // The clock-out put back to 5:00 PM and the break ended: neither is true any more.
  await correct.click();
  await panel.getByLabel("Clock out", { exact: true }).fill(`${saturday.iso}T17:00`);
  await panel.getByRole("button", { name: "Add an entry" }).click();
  await panel.getByLabel("Entry 1", { exact: true }).selectOption({ label: "Break end" });
  await panel.getByLabel("Entry 1 time").fill(`${saturday.iso}T12:30`);
  await save.click();
  await expect(entry("Clock out")).toContainText("Was ");
  await expect(panel.getByText(onBreak)).toHaveCount(0);
  await expect(panel.getByText(long)).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(line).toContainText("9.50");
  await expect(line).toContainText("Corrected");
  await expect(line).not.toContainText(onBreak);
  await expect(line).not.toContainText(long);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Hours: a day that was only sent later has no mark, is counted under the week, and says why Flagged only lists it", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  // The demo's two weeks were kept on the phones and sent later; Tom's last Tuesday was an
  // ordinary day besides.
  const cell = main
    .getByRole("row")
    .filter({ hasText: "Tom Nguyen" })
    .locator(`td[data-key="${companyDay(lastMonday() + 1).iso}"]`);
  await expect(cell).toContainText("8.00");
  await expect(cell).not.toContainText("Sent later");
  await expect(cell.getByRole("img")).toHaveCount(0);
  await expect(
    main.getByText(/ \d+ more days were only sent later, from the phone;/),
  ).toBeVisible();

  await page.getByLabel("Flagged only").check();
  const mark = cell.getByRole("img", { name: "Sent later", exact: true });
  await expect(mark).toBeVisible();
  await expect(mark).toHaveText("");
  await expect(cell).toContainText("8.00");

  // The day says it of each entry.
  await cell.getByRole("button").click();
  const entries = page.getByRole("dialog").getByRole("listitem");
  await expect(entries.filter({ hasText: "Clock in" })).toContainText("Sent later");
  await expect(entries.filter({ hasText: "Clock out" })).toContainText("Sent later");
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Hours: a line of Still on the clock opens that person's day, on dates whose list has no row for it", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  // Last week's Sunday: Sam clocked in at 8:00 AM and never out.
  const sunday = companyDay(lastMonday() + 6);
  await page.goto("/hours?range=last");
  await main
    .getByRole("row")
    .filter({ hasText: "Sam Carter" })
    .locator(`td[data-key="${sunday.iso}"]`)
    .getByRole("button")
    .click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel
    .locator("#missing-job")
    .selectOption({ label: "Whitmore exterior repaint" });
  await panel.locator("#missing-start").fill(`${sunday.iso}T08:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();

  // Fourteen days are a list, which holds only the days with hours counted.
  await page.goto(
    `/hours?range=dates&from=${companyDay(lastMonday()).iso}&to=${companyDay(lastMonday() + 13).iso}`,
  );
  const line = main
    .getByRole("region", { name: "Still on the clock" })
    .getByRole("button", {
      name: `Sam Carter at Whitmore exterior repaint, since ${sunday.weekDay}`,
    });
  await expect(main.getByRole("row").filter({ hasText: sunday.weekDay })).toHaveCount(0);
  await line.press("Enter");
  await expect(panel.getByRole("heading", { name: "Sam Carter" })).toBeVisible();
  await expect(headOf(panel)).toContainText(sunday.weekDay);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(line).toBeFocused();

  // At phone width the line is a full target, and its words keep to the page.
  await page.setViewportSize({ width: 390, height: 800 });
  const box = await line.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1280, height: 900 });

  // The clock-out written there puts the time in the list and takes the line away.
  await line.click();
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Add an entry" }).click();
  await panel.getByLabel("Entry 1 time").fill(`${sunday.iso}T10:00`);
  await panel.getByRole("button", { name: "Save correction" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(line).toHaveCount(0);
  await expect(
    main.getByRole("row").filter({ hasText: sunday.weekDay }).first(),
  ).toContainText("2.00");
  expect(wrong, "nothing went wrong").toEqual([]);
});

// The days of last week that ask for a look, as the table marks them: by date, and on one
// date by row.
const askingCells = (page: Page) =>
  page
    .getByRole("main")
    .locator("tbody tr[data-row]")
    .evaluateAll((rows) =>
      rows
        .flatMap((row, index) =>
          [...row.querySelectorAll("td[data-key]")]
            .filter((cell) =>
              /^\d/.test(cell.querySelector("[role=img]")?.textContent ?? ""),
            )
            .map((cell) => ({
              name: row.querySelector("td")!.textContent!.trim(),
              day: cell.getAttribute("data-key")!,
              open: cell.querySelector("[data-open]")!.getAttribute("data-open")!,
              index,
            })),
        )
        .sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index),
    );

test("Hours: two arrows go through the days that ask for a look, stop at the first and the last, and keep the focus", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  await expect(main.locator("tbody [role=img]").first()).toBeVisible();
  const days = await askingCells(page);
  expect(days.length).toBeGreaterThan(2);
  const panel = page.getByRole("dialog");
  const back = panel.getByRole("button", { name: "Previous flagged day" });
  const on = panel.getByRole("button", { name: "Next flagged day" });
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await main.locator(`[data-open="${days[0]!.open}"]`).click();
  const said = async (n: number) => {
    await expect(panel).toHaveAccessibleName(days[n]!.name);
    await expect(headOf(panel)).toContainText(`flagged day ${n + 1} of ${days.length}`);
    await expect(panel.getByRole("listitem").first()).toBeVisible();
  };
  await said(0);
  // At the first the arrow back is there, says that it goes nowhere, and does nothing.
  await expect(back).toHaveAttribute("aria-disabled", "true");
  await back.press("Enter");
  await said(0);
  await expect(back).toBeFocused();
  for (let n = 1; n < days.length; n++) {
    await on.press("Enter");
    await said(n);
    await expect(on).toBeFocused();
  }
  await expect(on).toHaveAttribute("aria-disabled", "true");
  await on.press("Enter");
  await said(days.length - 1);
  await back.click();
  await said(days.length - 2);
  // They leave with a form, and what is typed there is asked about before a link leaves it.
  await panel
    .getByRole("button", { name: /^Correct / })
    .first()
    .click();
  await expect(on).toHaveCount(0);
  await expect(headOf(panel)).toContainText("Correct from ");
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(on).toBeVisible();
  // One Close from any of them, and the focus is on the day shown last.
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(
    main.locator(`[data-open="${days[days.length - 2]!.open}"]`),
  ).toBeFocused();
  expect(writes, "an arrow stores nothing").toEqual([]);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Hours: a day says what was planned and leads to its week, day and person on Schedule", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const monday = companyDay(lastMonday());
  await main
    .getByRole("row")
    .filter({ hasText: "Tom Nguyen" })
    .locator(`td[data-key="${monday.iso}"]`)
    .getByRole("button")
    .click();
  await expect(panel.getByText(/^Planned: /).first()).toBeVisible();
  await expect(panel.getByText(/^Worker · Total, .*: [\d.]+\sh$/)).toBeVisible();
  const link = panel.getByRole("link", { name: "See the schedule" });
  // It leaves while a form is open.
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await expect(link).toHaveCount(0);
  await panel.getByRole("button", { name: "Cancel" }).click();
  await link.click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/schedule" &&
      url.searchParams.get("week") === monday.iso &&
      url.searchParams.get("day") === monday.iso,
  );
  const table = main.getByRole("table");
  await expect(table).toContainText("Tom Nguyen");
  await expect(table).not.toContainText("Sam Carter");
});

test("Today's Correct opens the week, the day and one empty clock out; neither a reload nor Back opens the form again", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  // Luis clocked in on last week's Sunday and never out.
  const sunday = companyDay(lastMonday() + 6);
  await page.goto("/hours?range=last");
  const cell = main
    .getByRole("row")
    .filter({ hasText: "Luis Herrera" })
    .locator(`td[data-key="${sunday.iso}"]`);
  await cell.getByRole("button").click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel.locator("#missing-job").selectOption({ label: "Harbor View unit 4B" });
  await panel.locator("#missing-start").fill(`${sunday.iso}T08:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();

  const correct = main.getByRole("link", {
    name: "Correct Luis Herrera's time in Hours",
  });
  await page.goto("/today");
  await correct.click();
  const out = panel.getByLabel("Clock out", { exact: true });
  await expect(out).toBeFocused();
  // No time is proposed.
  await expect(out).toHaveValue("");
  await expect(
    panel.getByText("Type when they stopped. Nothing is filled in for you."),
  ).toBeVisible();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("from") === companyDay(lastMonday()).iso &&
      url.searchParams.get("to") === sunday.iso &&
      !url.searchParams.has("open"),
  );
  // Reloaded, the day alone; and so it is when Back comes to it from another page.
  await page.reload();
  await expect(panel.getByRole("button", { name: /^Correct / })).toBeVisible();
  await expect(panel.locator("form")).toHaveCount(0);
  await panel.getByRole("link", { name: "See the schedule" }).click();
  await page.waitForURL((url) => url.pathname === "/schedule");
  await page.goBack();
  await expect(panel.getByRole("button", { name: /^Correct / })).toBeVisible();
  await expect(panel.locator("form")).toHaveCount(0);

  // Again from Today, and written.
  await page.goto("/today");
  await correct.click();
  await expect(out).toBeFocused();
  await out.fill(`${sunday.iso}T09:30`);
  await expect(panel.getByText("These times give 1 h 30 min worked.")).toBeVisible();
  await panel.getByRole("button", { name: "Save correction" }).click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Correct / })).toBeFocused();
  await expect(panel.getByText("Still on the clock", { exact: true })).toHaveCount(0);

  // The same address once the time has its end: the day, and no form.
  await page.goto(`${new URL(page.url()).pathname}${new URL(page.url()).search}&open=1`);
  await expect(panel.getByRole("button", { name: /^Correct / })).toBeVisible();
  await expect(page).toHaveURL((url) => !url.searchParams.has("open"));
  await expect(panel.locator("form")).toHaveCount(0);

  // Left as it was found: the time is voided.
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Void this time" }).click();
  await panel
    .getByRole("group", { name: "Void this time" })
    .getByRole("button", { name: "Void this time" })
    .click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  // The record keeps it: who, when, and what it said.
  await expect(
    panel.getByRole("listitem").filter({ hasText: "Clock out" }),
  ).toContainText("Recorded by ");
  await expect(panel.getByRole("listitem").last()).toContainText("Voids this time");
  expect(wrong, "nothing went wrong").toEqual([]);
});

// Today on a phone: each matter is named, then marked and said, then has its act on a line of
// its own; the way to each job is a target; and nothing stands at the window's foot.
async function todayOnAPhone(page: Page): Promise<void> {
  const main = page.getByRole("main");
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [390, 320]) {
      const at = `${lang} at ${width}`;
      await resized(page, width, 844);
      await page.goto("/today");
      await expect(main.getByRole("table")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const matters = await main.locator("li:has(> div)").evaluateAll((rows) =>
        rows.map((li) => {
          const box = (el: Element) => el.getBoundingClientRect();
          const [badge, , act] = [...li.children];
          const [name, said] = [...li.querySelectorAll("p")];
          return {
            named: box(name!).bottom <= box(badge!).top,
            said: box(said!).bottom > box(badge!).top,
            alone: box(act!).top >= Math.max(box(badge!).bottom, box(said!).bottom),
            // A person with no number has words in its place.
            tall: act!.matches("a") ? Math.round(box(act!).height) : 48,
            in: box(act!).right <= box(li).right,
          };
        }),
      );
      expect(matters.length, at).toBeGreaterThan(0);
      expect(matters, at).toEqual(
        matters.map(() => ({
          named: true,
          said: true,
          alone: true,
          tall: 48,
          in: true,
        })),
      );
      // The time at the row's end leaves the name and the job room to be read.
      const rooms = await main
        .locator("tr[data-row]")
        .evaluateAll((rows) =>
          rows.map(
            (tr) =>
              tr.lastElementChild!.getBoundingClientRect().left -
              tr.firstElementChild!.getBoundingClientRect().left,
          ),
        );
      expect(Math.min(...rooms), at).toBeGreaterThanOrEqual(112);
      // The job under each name is pressed from over its line to under it, and by nothing else.
      const jobs = main.locator("tr[data-row] a");
      for (const job of await jobs.all()) {
        const missed = await job.evaluate((a) => {
          // In the window's middle: the development server has a mark of its own at the foot.
          a.scrollIntoView({ block: "center" });
          const lines = [...a.getClientRects()];
          const { left, top } = lines[0]!;
          const { bottom, left: under } = lines.at(-1)!;
          if (bottom - top < 47.9) return [a.textContent, bottom - top];
          return [
            [left + 4, top + 1],
            [under + 4, bottom - 1],
          ].flatMap(([x, y]) => {
            const met = document.elementFromPoint(x!, y!);
            return met === a ? [] : [a.textContent, y, met?.outerHTML.slice(0, 200)];
          });
        });
        expect(missed, at).toEqual([]);
      }
      expect(await main.locator("[data-foot] button").count(), at).toBe(0);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
        at,
      ).toBe(0);
    }
  }
}

test("Today: a clock left open on an earlier day is in the figure and in the list with its day, every act says whom or what it is for, and Owed opens the unpaid invoices", async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  // Sam clocked in at noon on last week's Sunday and never out; an earlier test may have given
  // that morning an entry of its own.
  const sunday = companyDay(lastMonday() + 6);
  await page.goto("/hours?range=last");
  const row = main.getByRole("row").filter({ hasText: "Sam Carter" });
  if ((await row.count()) === 0) {
    // A person with no hours that week has no row: asked for, they have one.
    await page.goto("/people");
    const id = await main
      .getByRole("button", { name: "Open Sam Carter", exact: true })
      .getAttribute("data-open");
    await page.goto(
      `/hours?range=dates&from=${companyDay(lastMonday()).iso}&to=${sunday.iso}&person=${id}`,
    );
  }
  await row.locator(`td[data-key="${sunday.iso}"]`).getByRole("button").click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel.locator("#missing-job").selectOption({ label: "Harbor View unit 4B" });
  await panel.locator("#missing-start").fill(`${sunday.iso}T12:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();
  // Somebody is expected or late whatever the weekday.
  await planThisWeek(page, companyDay(0));

  const found: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [1280, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/today");
      await expect(main.getByRole("table")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).analyze();
      for (const v of violations)
        found.push(`${lang} at ${width}: ${v.id} ${v.nodes[0]?.target}`);
      if (width === 390) found.push(...(await outOfOrder(main)));
      // One place for the act, in every row.
      const ends = await main
        .getByRole("region", {
          name: lang === "en" ? "Needs attention" : "Requiere atención",
        })
        .locator("li")
        .evaluateAll((rows) =>
          rows.map((li) => {
            const act = li.lastElementChild!.getBoundingClientRect();
            const box = li.getBoundingClientRect();
            return li.clientWidth > 600
              ? Math.round(box.right - act.right)
              : Math.round(act.left - box.left);
          }),
        );
      expect(new Set(ends).size, `${lang} at ${width}: the acts' edge`).toBe(1);
    }
  }
  expect(found).toEqual([]);
  await todayOnAPhone(page);

  await inLanguage(page, "en");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/today");
  const table = main.getByRole("table", { name: "Who and where" });
  const onTheClock = table.locator("tbody").filter({
    has: page.getByRole("rowheader", { name: "On the clock now" }),
  });
  await expect(
    onTheClock.locator("tr[data-row]").filter({ hasText: "Sam Carter" }),
  ).toContainText(/Harbor View unit 4B.*since\s.+\s\d+,\s12:00\sPM/);
  const running = await onTheClock.locator("tr[data-row]").count();
  await expect(
    main.locator("[data-navy] p", { hasText: /^On the clock now/ }),
  ).toHaveText(`On the clock now${running}`);
  await expect(main.getByText("Nobody right now.")).toHaveCount(0);
  // The jobs start under each other in both lists.
  const [what, job] = await Promise.all([
    main.locator("li p").first().boundingBox(),
    table.locator("tbody a").first().boundingBox(),
  ]);
  expect(Math.abs(what!.x - job!.x)).toBeLessThan(1);

  for (const line of await main
    .getByRole("region", { name: "Needs attention" })
    .getByRole("listitem")
    .all()) {
    const about = (await line.locator("p").first().innerText()).trim();
    const act = line.locator("> :last-child");
    if ((await act.getAttribute("href")) === null) await expect(act).toContainText(about);
    else await expect(act).toHaveAccessibleName(new RegExp(about));
  }
  await expect(main.getByRole("link", { name: "See the schedule" })).toBeVisible();

  // A refresh that fails says as of when, once.
  const band = main.locator("[data-navy]");
  await expect(band).toContainText("As of ");
  await failTheNextRefresh(page);
  await expect(page.locator("[data-refresh-failed]")).toBeVisible();
  await expect(band).not.toContainText("As of ");
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await band.getByRole("link").click();
  await expect(page).toHaveURL(/\/invoices\?show=outstanding$/);

  // Left as it was found: the time is voided, and Hours says of nobody that they are still on
  // the clock.
  await page.goto("/today");
  await main.getByRole("link", { name: "Correct Sam Carter's time in Hours" }).click();
  await panel.getByRole("button", { name: "Void this time" }).click();
  await panel
    .getByRole("group", { name: "Void this time" })
    .getByRole("button", { name: "Void this time" })
    .click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
});

test("Hours: at rest its second column lists the days that ask for a look; a row opens its day, three follow each other without a close, and Close gives the row back", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  await expect(main.locator("tbody [role=img]").first()).toBeVisible();
  const days = await askingCells(page);
  const list = main.getByRole("region", { name: "Asks for a look" });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(days.length);
  await expect(list).toContainText(`${days.length} days, `);
  await expect(list).toContainText(
    /\d+ more days were only sent later, from the phone\./,
  );
  for (const [n, day] of days.entries())
    await expect(rows.nth(n)).toContainText(day.name);

  const panel = page.getByRole("dialog");
  const cell = (n: number) => main.locator(`td [data-open="${days[n]!.open}"]`);
  const start = await place(page);
  const row = rows.first().getByRole("button");
  const where = (await list.locator("xpath=..").boundingBox())!;
  await row.click();
  await expect(panel).toHaveAccessibleName(days[0]!.name);
  // In the list's own place, level with the table, with the focus on the day's cell.
  expect(where.y).toBe((await main.locator("[data-keys]").boundingBox())!.y);
  expect(await panel.boundingBox()).toEqual(where);
  expect(Math.round(where.y + where.height)).toBe(776);
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  await expect(list).toHaveCount(0);
  await expect(cell(0)).toBeFocused();
  await expect(cell(0)).toHaveAttribute("aria-current", "true");
  // Escape gives the row back.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(row).toBeFocused();

  // Three in a row by the mouse, then by the keyboard, in one step of the browser's.
  for (const by of ["mouse", "keyboard"]) {
    for (const n of [0, 1, 2]) {
      if (by === "mouse") await cell(n).click();
      else await cell(n).press("Enter");
      await expect(panel, by).toHaveAccessibleName(days[n]!.name);
      await expect(headOf(panel)).toContainText(`flagged day ${n + 1} of `);
      await expect(cell(n)).toBeFocused();
      expect(await place(page)).toBe(start + 1);
    }
    // Tab goes in, Shift and Tab back to the cell.
    await page.keyboard.press("Tab");
    await expect(
      panel.getByRole("button", { name: "Previous flagged day" }),
    ).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cell(2)).toBeFocused();
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(cell(2)).toBeFocused();
  }

  // One red button in view: an open form has it. Typed there, another day asks first.
  const exports = main.getByRole("button", { name: "Export for payroll" });
  const red = "rgb(188, 12, 12)";
  await expect(exports).toHaveCSS("background-color", red);
  await cell(0).click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await expect(exports).not.toHaveCSS("background-color", red);
  await panel.locator("#missing-start").fill(`${days[0]!.day}T05:00`);
  await cell(1).click();
  await expect(panel.getByText(/is not saved/)).toBeVisible();
  await expect(panel).toHaveAccessibleName(days[0]!.name);
  await panel.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toHaveAccessibleName(days[1]!.name);
  await expect(exports).toHaveCSS("background-color", red);
  await panel.getByRole("button", { name: "Close" }).click();

  // One person's hours narrow both; with no flag there, it says so.
  const person = await main
    .getByRole("row")
    .filter({ hasText: days[0]!.name })
    .getAttribute("data-row");
  await page.goto(`/hours?range=last&person=${person}`);
  await expect(rows).toHaveCount(days.filter((d) => d.name === days[0]!.name).length);
  await page.goto("/hours?range=dates&from=2031-03-03&to=2031-03-09");
  await expect(list).toContainText("0 days, ");
  await expect(list).toContainText("Nothing is flagged on these days.");
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Hours: one address is a column at 1,200 px and a panel at 1,199, and what is typed in it outlives every width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const monday = companyDay(lastMonday());
  await main
    .getByRole("row")
    .filter({ hasText: "Tom Nguyen" })
    .locator(`td[data-key="${monday.iso}"]`)
    .getByRole("button")
    .click();
  await page.waitForURL(/day=/);
  const box = async () => {
    const { x, width } = (await panel.boundingBox())!;
    return [x, width];
  };
  for (const [width, at] of [
    [1200, [768, 400]],
    [1199, [687, 512]],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    await expect(panel).toBeVisible();
    await expect(page.locator("dialog:modal")).toHaveCount(0);
    await expect.poll(box).toEqual(at);
  }
  await panel.getByRole("button", { name: /^Correct / }).click();
  const time = panel.locator('input[type="datetime-local"]').first();
  const typed = `${monday.iso}T06:15`;
  await time.fill(typed);
  for (const width of [1200, 1280, 1199, 1023, 1199, 1200, 390, 1280]) {
    await resized(page, width, 800);
    await expect(time, `at ${width}`).toHaveValue(typed);
    await expect(time, `at ${width}`).toBeFocused();
    // Under 768 px it is the whole window, and the header stays in use.
    await expect(page.locator("dialog:modal")).toHaveCount(width === 1023 ? 1 : 0);
  }
  await page.keyboard.press("Escape");
  await expect(panel.getByText(/is not saved/)).toBeVisible();
  await panel.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toBeHidden();
});

test("Hours at 1,100 px: each day of the week opens whole beside the names, with the focus, and the order in the page is the order seen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const table = main.getByRole("table");
  const row = main.getByRole("row").filter({ hasText: "Tom Nguyen" });
  await expect(row).toBeVisible();
  await page.waitForLoadState("networkidle");
  // Each column's day, where it stands and whether it is seen, in the order of the page; in
  // the names, in a person's row and in Everyone's.
  const columns = () =>
    table.evaluate((t) =>
      ["thead tr", "tbody tr", "tfoot tr"].map((at) =>
        [...t.querySelector(at)!.children].map((cell) => ({
          day: cell.getAttribute("data-key") ?? cell.getAttribute("data-label"),
          x: Math.round(cell.getBoundingClientRect().x),
          end: cell.getBoundingClientRect().right,
          seen: getComputedStyle(cell).visibility === "visible",
        })),
      ),
    );
  const stands = async () => {
    const box = (await row.boundingBox())!;
    return [box.x, box.y, box.height, await page.evaluate(() => window.scrollY)];
  };
  const [was, were] = [await stands(), await columns()];
  for (let n = 0; n < 7; n++) {
    const day = companyDay(lastMonday() + n);
    const cell = row.locator(`td[data-key="${day.iso}"]`);
    await cell.getByRole("button").click();
    await expect(headOf(panel)).toContainText(day.weekDay);
    const over = (await panel.boundingBox())!.x;
    const box = (await cell.boundingBox())!;
    expect(box.x + box.width, `${day.weekDay} is beside the panel`).toBeLessThanOrEqual(
      over,
    );
    await expect(cell.getByRole("button"), day.weekDay).toBeFocused();
    expect(await stands(), "the names stay").toEqual(was);
    const [names, person, everyone] = await columns();
    expect(names!.map((c) => c.x)).toEqual(
      [...names!.map((c) => c.x)].sort((a, b) => a - b),
    );
    expect(person!.map((c) => c.day)).toEqual(names!.map((c) => c.day));
    expect(everyone!.map((c) => c.x)).toEqual(names!.map((c) => c.x));
    for (const c of names!) expect(c.seen, `${c.day}`).toBe(c.end <= over);
    // Reloaded, it stands the same.
    if (n === 6) {
      await page.reload();
      await expect.poll(async () => (await columns())[0]).toEqual(names);
    }
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toBeHidden();
    await expect(cell.getByRole("button"), day.weekDay).toBeFocused();
    expect(await columns(), "the week as it was").toEqual(were);
  }
});

test("axe finds nothing on Hours: its week, a day, both forms and the export, in both languages", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const found: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [1280, 1100, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const look = async (what: string) => {
        await page.waitForLoadState("networkidle");
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations)
          if (v.impact === "serious" || v.impact === "critical")
            found.push(`${lang} ${what} at ${width}: ${v.id} ${v.nodes[0]?.target}`);
      };
      await page.goto("/hours?range=last");
      await expect(main.locator("tbody [data-open]").first()).toBeVisible();
      await look("the week");
      await main.locator("tbody [data-open]").first().click();
      await expect(panel.getByRole("listitem").first()).toBeVisible();
      await look("a day");
      await bodyOf(panel).locator('[id^="correct-toggle-"]').first().click();
      await expect(panel.locator("form")).toBeVisible();
      await look("a correction");
      await panel.getByRole("button", { name: /^(Cancel|Cancelar)$/ }).click();
      await footOf(panel).getByRole("button").first().click();
      await expect(panel.locator("#missing-job")).toBeVisible();
      await look("missing hours");
      await page.goto("/hours?range=last&do=export");
      await expect(panel.getByRole("listitem").first()).toBeVisible();
      await look("the export");
    }
  }
  expect(found).toEqual([]);
});

test("Hours at phone width: a refusal that comes as its panel closes is still in sight", async ({
  page,
}) => {
  // Frames come late, as on a slow machine: the answer is here before the closed panel has
  // given the focus back to its day, far down the page.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (run) =>
      window.setTimeout(() => run(performance.now()), 700);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  let answer: () => void = () => undefined;
  let sent = false;
  await page.route("**/api/trpc/**labor.correct**", async (route) => {
    sent = true;
    await new Promise<void>((done) => (answer = done));
    await route.continue();
  });
  const main = page.getByRole("main");
  const day = main
    .getByRole("row")
    .filter({ hasText: "Sam Carter" })
    .getByRole("button")
    .last();
  await day.click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel
    .locator("#missing-job")
    .selectOption({ label: "Whitmore exterior repaint" });
  await panel.locator("#missing-start").fill(`${companyDay(1).iso}T08:00`);
  await panel.locator("#missing-end").fill(`${companyDay(1).iso}T09:00`);
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect.poll(() => sent).toBe(true);
  await panel.getByRole("button", { name: "Close" }).click();
  answer();
  await expect(day).toBeFocused();
  await expect(main.getByRole("alert")).toContainText("Not saved.");
  await expect(main.getByRole("alert")).toBeInViewport();
});

test("Hours' week on a phone: a person is a name line and seven days, each a target, four and three at 320; nine people are under two windows, and the days' names stay under the header", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    const main = page.getByRole("main");
    const table = main.getByRole("table");
    // How the days of each person stand: how many to a row, and what is under a target or
    // over another.
    const days = () =>
      table.evaluate((t) => {
        const rows = new Set<string>();
        const faults: string[] = [];
        for (const row of t.querySelectorAll("tbody tr[data-row]")) {
          const cells = [...row.querySelectorAll("td:not(:first-child, :last-child)")];
          const boxes = cells.map((cell) => cell.getBoundingClientRect());
          const tops = [...new Set(boxes.map((box) => Math.round(box.top)))];
          rows.add(
            tops
              .map((top) => boxes.filter((b) => Math.round(b.top) === top).length)
              .join(" and "),
          );
          const open = [...row.querySelectorAll("button")].map((button) => ({
            at: button.textContent,
            box: button.getBoundingClientRect(),
            wide: button.scrollWidth > button.clientWidth + 1,
          }));
          open.forEach(({ at, box, wide }, i) => {
            if (box.width < 47.9 || box.height < 47.9 || wide)
              faults.push(`${at}: ${box.width} by ${box.height}`);
            for (const other of open.slice(i + 1))
              if (
                box.left < other.box.right - 0.5 &&
                other.box.left < box.right - 0.5 &&
                box.top < other.box.bottom - 0.5 &&
                other.box.top < box.bottom - 0.5
              )
                faults.push(`${at} is over ${other.at}`);
          });
        }
        return { rows: [...rows], faults };
      });
    for (const [width, lang, rows] of [
      [390, "en", "7"],
      [390, "es", "7"],
      [360, "es", "4 and 3"],
      [320, "es", "4 and 3"],
      [320, "en", "4 and 3"],
    ] as const) {
      await resized(page, width, 844);
      await inLanguage(page, lang);
      await page.goto("/hours?range=last");
      await expect(table.locator("[data-open]").first()).toBeVisible();
      expect([engine, width, lang, await days()]).toEqual([
        engine,
        width,
        lang,
        { rows: [rows], faults: [] },
      ]);
      // Tab goes over the page as it is read: along a line, then down, and to the bar last.
      const order = await main.evaluate((el) => {
        const stops = [...el.querySelectorAll<HTMLElement>("a, button, input")].filter(
          (stop) => stop.getClientRects().length > 0,
        );
        const bar = stops.pop()!;
        const back = stops.filter((stop, i) => {
          if (i === 0) return false;
          const [was, is] = [stops[i - 1]!, stop].map((one) =>
            one.getBoundingClientRect(),
          );
          return (
            is!.bottom <= was!.top + 1 ||
            (is!.top < was!.bottom - 1 && is!.left < was!.left)
          );
        });
        return {
          back: back.map((stop) => stop.textContent),
          last: bar.getAttribute("data-opens"),
        };
      });
      expect([engine, width, lang, order]).toEqual([
        engine,
        width,
        lang,
        { back: [], last: "export" },
      ]);
    }

    // The page with nine people in it, whoever the company has by then.
    await resized(page, 390, 844);
    const long = await table.evaluate((t) => {
      const people = [...t.querySelectorAll("tbody tr[data-row]")];
      const tall = Math.max(...people.map((row) => row.getBoundingClientRect().height));
      return document.documentElement.scrollHeight + (9 - people.length) * tall;
    });
    expect(long, engine).toBeLessThan(2 * 844);

    // The names over a long list, and the keyboard's own day clear of them.
    await forty(page);
    await page.evaluate(() => window.scrollTo(0, 1200));
    const names = () =>
      table.evaluate((t) => {
        const box = t.querySelector("thead")!.getBoundingClientRect();
        const over = document.elementFromPoint(box.x + box.width / 2, box.y + 20);
        return { top: Math.round(box.top), seen: over?.closest("thead") !== null };
      });
    expect([engine, await names()]).toEqual([engine, { top: 57, seen: true }]);
    const first = table.locator("tbody [data-open]").first();
    await page.keyboard.press("Shift");
    await first.focus();
    const under = await table.evaluate(
      (t) => t.querySelector("thead")!.getBoundingClientRect().bottom,
    );
    expect((await first.boundingBox())!.y, engine).toBeGreaterThanOrEqual(under - 0.5);
    const last = table.locator("tbody [data-open]").last();
    await last.focus();
    const at = (await last.boundingBox())!;
    expect(at.y + at.height, engine).toBeLessThanOrEqual(
      (await page.locator(FOOT).boundingBox())!.y,
    );
    // In a low window they go with the page.
    await resized(page, 390, 400);
    await page.evaluate(() => window.scrollTo(0, 1200));
    expect((await names()).top, engine).toBeLessThan(0);
  });
});

test("Hours' week on a phone says a day's flags and a clock still running to a screen reader, in a day no larger than a target", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  // Every day with hours has a clock still running too.
  await page.route("**/api/trpc/**labor.hours**", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll(
      '"openSessions":0',
      '"openSessions":1',
    );
    await route.fulfill({ response, body });
  });
  await page.goto("/people");
  await page.goto("/hours?range=last");
  const week = page.getByRole("main").getByRole("table");
  // The server's own first draw has none: read again, the answer is the one above.
  await page.getByLabel("Flagged only").check();
  const day = week
    .getByRole("button", { name: /^\d+\.\d\d \d+ flags?: .+, on the clock/ })
    .first();
  await expect(day).toBeVisible();
  const box = (await day.boundingBox())!;
  expect(Math.round(box.height)).toBe(48);
  expect(await day.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("Hours' band on a phone keeps one height while its figures come and with every range, at 360 and 390 px in both languages", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const band = page.locator("main [data-navy]");
  const steps = band.getByRole("group");
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [360, 390]) {
      await resized(page, width, 844);
      const seen: [string, number][] = [];
      const look = async (what: string) =>
        seen.push([what, (await band.boundingBox())!.height]);
      for (const query of [
        "",
        "?range=last",
        "?range=dates&from=2025-12-29&to=2026-01-04",
        "?range=dates&from=2025-12-20&to=2026-01-10",
        "?range=dates&from=2020-01-06&to=2020-01-19",
      ]) {
        await page.goto(`/hours${query}`, { waitUntil: "commit" });
        await expect(steps).toBeVisible();
        await look(`${query}, first`);
        await page.waitForLoadState("networkidle");
        await look(query);
      }
      // A step to another week, while its figure is on its way and once it is here.
      await page.goto("/hours?range=last");
      await page.waitForLoadState("networkidle");
      let go: () => void = () => undefined;
      const held = new Promise<void>((done) => (go = done));
      await page.route("**/api/trpc/**labor.hours**", async (route) => {
        await held;
        await route.continue();
      });
      await steps.getByRole("button").first().click();
      await expect(band.getByText(/\d\.\d\d/)).toHaveCount(0);
      await look("a week back, awaited");
      go();
      await expect(band.getByText(/\d\.\d\d/)).toBeVisible();
      await look("a week back");
      await page.unroute("**/api/trpc/**labor.hours**");
      const tall = seen[0]![1];
      expect([lang, width, seen]).toEqual([
        lang,
        width,
        seen.map(([what]) => [what, tall]),
      ]);
      // Each step is a target, and none is over another.
      const boxes = await steps.locator("button").evaluateAll((all) =>
        all.map((b) => {
          const { left, right, top, bottom } = b.getBoundingClientRect();
          return { left, right, top, bottom };
        }),
      );
      for (const [i, box] of boxes.entries()) {
        expect(box.right - box.left).toBeGreaterThanOrEqual(47.9);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(47.9);
        for (const other of boxes.slice(i + 1))
          expect(
            box.right <= other.left ||
              other.right <= box.left ||
              box.bottom <= other.top ||
              other.bottom <= box.top,
          ).toBe(true);
      }
    }
  }
});

test("Hours on a phone: Export stands once in the bar, takes the dates just typed and refuses a bad range, and what is typed is kept as the window crosses 768 px", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    for (const [width, lang] of [
      [390, "en"],
      [320, "es"],
    ] as const) {
      await inLanguage(page, lang);
      await resized(page, width, 844);
      await page.goto("/hours?range=last");
      await page.waitForLoadState("networkidle");
      const at = `${engine} ${lang} at ${width}`;
      const bar = page.locator(FOOT);
      const button = page.getByRole("main").locator('[data-opens="export"]');
      await expect(button, at).toHaveCount(1);
      const stands = async (when: string) => {
        expect([at, when, await button.boundingBox()]).toEqual([
          at,
          when,
          { x: 16, y: 844 - 68, width: width - 32, height: 56 },
        ]);
        expect(await uncovered(button), `${at}, ${when}`).toBe(true);
      };
      await stands("at its top");
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await stands("at its end");
      await page.evaluate(() => window.scrollTo(0, 0));

      const from = page.locator("#hours-from");
      const through = page.locator("#hours-to");
      const others = page.locator('[aria-controls="hours-dates"]');
      await expect(from, at).toBeHidden();
      await others.click();
      await from.fill("2026-01-05");
      await through.fill("2026-01-11");
      // The same fields and the same button on both sides of 768.
      await through.focus();
      await resized(page, 1280, 844);
      await expect(through, at).toBeFocused();
      await expect(from, at).toHaveValue("2026-01-05");
      await expect(bar, at).toBeHidden();
      await resized(page, width, 844);
      await expect(through, at).toHaveValue("2026-01-11");
      await expect(bar.locator('[data-opens="export"]'), at).toHaveCount(1);

      // Refused, the range is said under its field and nothing is exported.
      await through.fill("2025-01-11");
      await expect(page.locator("#hours-dates").getByRole("alert"), at).toBeVisible();
      await expect(button, at).toBeDisabled();
      await through.fill("2026-01-11");
      await button.click();
      const panel = page.getByRole("dialog");
      await expect(
        panel.getByText(lang === "en" ? "Jan 5 – 11, 2026" : "5–11 ene 2026"),
        at,
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panel, at).toHaveCount(0);
      await expect(button, at).toBeFocused();
    }
    // 400 px high: the bar goes with the page.
    await resized(page, 390, 400);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect((await page.locator(FOOT).boundingBox())!.y, engine).toBeGreaterThan(400);
  });
});

test("a day of Hours on a phone is the whole window: its way back names the dates, the arrows stand beside the title, its acts in the foot, and a form half typed is kept as the window crosses 768 px", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    const main = page.getByRole("main");
    const panel = page.getByRole("dialog");
    for (const [width, lang] of [
      [390, "en"],
      [320, "es"],
    ] as const) {
      await inLanguage(page, lang);
      await resized(page, width, 844);
      await page.goto("/hours?range=last");
      await expect(main.locator("tbody [role=img]").first()).toBeVisible();
      const at = `${engine} ${lang} at ${width}`;
      const days = await askingCells(page);
      const dates = (await main.getByRole("group").getByRole("paragraph").innerText())
        .replace(/\s+/g, " ")
        .trim();
      await main.locator(`[data-open="${days[1]!.open}"]`).click();
      await expect(panel.getByRole("listitem").first(), at).toBeVisible();
      const back = panel.locator("[data-close]");
      const place = `${lang === "en" ? "Hours" : "Horas"}, ${dates}`;
      expect((await back.innerText()).replace(/\s+/g, " "), at).toBe(place);

      // The two arrows: a full target each, right of the title and clear of the way back,
      // white on the head's navy; and the acts in the foot, in view.
      const box = async (one: Locator) => (await one.boundingBox())!;
      const head = headOf(panel);
      const title = await box(head.locator("h2"));
      const arrows = head.locator("button:not([data-close])");
      const [before, after] = [arrows.nth(0), arrows.nth(1)];
      for (const arrow of [before, after]) {
        const its = await box(arrow);
        expect([at, its.width, its.height]).toEqual([at, 48, 48]);
        expect(its.x, at).toBeGreaterThanOrEqual(title.x + title.width);
        const way = await box(back);
        expect(
          its.y >= way.y + way.height || its.x >= way.x + way.width,
          `${at}: an arrow over the way back`,
        ).toBe(true);
        expect(await arrow.evaluate((el) => getComputedStyle(el).color), at).toBe(
          "rgb(255, 255, 255)",
        );
      }
      expect((await box(after)).x, at).toBeGreaterThanOrEqual((await box(before)).x + 48);
      // A week over New Year has longer dates: they end under the first arrow, whose whole
      // target is its own there too.
      const words = back.locator("span");
      const say = (text: string) =>
        words.evaluate((el, said) => {
          el.firstChild!.nodeValue = said;
        }, text);
      const said = await words.innerText();
      await say("Hours, Dec 28, 2026 – Jan 3, 2027");
      const [way, first] = [await box(back), await box(before)];
      expect(way.x + way.width, `${at}: longer dates`).toBeGreaterThan(first.x + 8);
      expect(way.y + way.height, `${at}: longer dates`).toBeGreaterThan(first.y + 8);
      expect(
        await before.evaluate(
          (el, [x, y]) => el.contains(document.elementFromPoint(x!, y!)),
          [first.x + 6, first.y + 6],
        ),
        `${at}: the arrow's own corner`,
      ).toBe(true);
      await say(said);
      const add = footOf(panel).getByRole("button").first();
      await expect(add, at).toBeInViewport({ ratio: 1 });
      expect((await box(add)).height, at).toBe(56);
      await expect(footOf(panel).getByRole("link"), at).toBeInViewport({ ratio: 1 });
      expect(
        await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
        `${at}: sideways`,
      ).toBe(0);

      // On to the next flagged day, and the way back to the day shown last.
      await after.click();
      await expect(after, at).toBeFocused();
      await back.click();
      await expect(panel, at).toHaveCount(0);
      await expect(main.locator(`[data-open="${days[2]!.open}"]`), at).toBeFocused();

      // A form half typed: the same field, and the same words, on both sides of 768.
      await main.locator(`[data-open="${days[2]!.open}"]`).click();
      await footOf(panel).getByRole("button").first().click();
      const start = panel.locator("#missing-start");
      await start.fill("2026-01-05T06:15");
      await resized(page, 1280, 844);
      await expect(start, at).toBeFocused();
      await expect(start, at).toHaveValue("2026-01-05T06:15");
      await resized(page, width, 844);
      await expect(start, at).toHaveValue("2026-01-05T06:15");
      await back.click();
      await panel
        .getByRole("button", { name: lang === "en" ? "Discard" : "Descartar" })
        .click();
      await expect(panel, at).toHaveCount(0);
    }
  });
});

test("the office for a screen reader: titles, names, row headers, quiet regions, the skip link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);

  // Each screen names itself.
  for (const [path, title] of [
    ["/today", "Today"],
    ["/schedule", "Schedule"],
    ["/hours", "Hours"],
    ["/jobs", "Jobs"],
    ["/customers", "Customers"],
    ["/invoices", "Invoices"],
    ["/people", "People"],
    ["/settings", "Settings"],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} · TRADER`);
  }

  // A day's cell is named by the figure it shows, then whose and which day; rows have headers.
  await page.goto("/hours?range=last");
  const cell = page.getByRole("main").getByRole("table").getByRole("button").first();
  await expect(cell).toBeVisible();
  const shows = (await cell.evaluate((b) => b.firstChild?.textContent ?? "")).trim();
  expect(shows.length).toBeGreaterThan(0);
  await expect(cell).toHaveAccessibleName(
    new RegExp(`^${shows.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  );
  await expect(page.getByRole("rowheader").first()).toBeVisible();

  // A result note's status region is on the page before its words.
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Save company" })).toBeVisible();
  expect(await page.locator('main [role="status"]:empty').count()).toBeGreaterThan(0);

  // The page's first stop skips to the screen.
  await page.goto("/today");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("focus is placed, the account menu closes, a wrong address keeps the office's header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);

  // Add job opens with the focus in its first field.
  await page.goto("/jobs");
  await page.getByRole("button", { name: "Add job" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add job" }).locator("input, select").first(),
  ).toBeFocused();

  // The account menu closes on a choice, on a press elsewhere and as Tab leaves it.
  await page.goto("/today");
  const name = page.locator("header summary");
  await name.click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(page.locator("header details")).not.toHaveAttribute("open", "");
  await name.click();
  await page.getByRole("main").click({ position: { x: 5, y: 5 } });
  await expect(page.locator("header details")).not.toHaveAttribute("open", "");
  await name.click();
  const stops = await page.locator("header details").locator("a, button").count();
  for (let stop = 0; stop < stops; stop++) await page.keyboard.press("Tab");
  await expect(page.locator("header details")).toHaveAttribute("open", "");
  await page.keyboard.press("Tab");
  await expect(page.locator("header details")).not.toHaveAttribute("open", "");
  // A press on the menu's own edge, or on who it says is signed in, leaves the focus on
  // nothing: it stays open, and Escape closes it from there too.
  for (const y of [3, 20]) {
    await name.click();
    await page.locator("header details > div").click({ position: { x: 40, y } });
    await expect(page.locator("header details")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(page.locator("header details")).not.toHaveAttribute("open", "");
    await expect(name).toBeFocused();
  }
  // The search opened by its keys closes it, from there and from one of its lines; closed
  // again, the focus is on the name where it was on a line.
  const search = page.locator("dialog[data-command]");
  await name.click();
  await page.locator("header details > div").click({ position: { x: 40, y: 3 } });
  await page.keyboard.press("Control+k");
  await expect(search.getByRole("combobox")).toBeFocused();
  await expect(page.locator("header details")).not.toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await name.click();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(search.getByRole("combobox")).toBeFocused();
  await expect(page.locator("header details")).not.toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(name).toBeFocused();

  // A wrong address is answered inside the office.
  await page.goto("/no-such-screen");
  await expect(page.getByRole("navigation", { name: "Office" })).toBeVisible();
  await expect(page).toHaveTitle("We cannot find that page · TRADER");
  // The page changed under the person: the focus starts at what it now says.
  await expect(
    page.getByRole("heading", { level: 1, name: "We cannot find that page" }),
  ).toBeFocused();
});

// Safari gives a pressed link or button no focus, so the name loses its own to nothing as
// the press lands: a thing Chrome never does, nor Safari's own engine off a Mac, and why
// this one runs in that engine and on a Mac alone.
test("the person's menu takes a press in Safari", async ({ baseURL }) => {
  test.skip(process.platform !== "darwin", "here the engine gives a press the focus");
  const browser = await webkit.launch();
  try {
    const page = await signedIn(
      browser,
      baseURL!,
      "admin",
      "en",
      devices["Desktop Safari"],
    );
    const name = page.locator("header summary");
    await name.click();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings/);
    await name.click();
    await page.getByRole("button", { name: "Español" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.locator("header details")).not.toHaveAttribute("open", "");
    await name.click();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(name).toHaveCount(0);
  } finally {
    await browser.close();
  }
});

test("People: Make a worker asks first and not on one's own row; J leaves a control outside a table alone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  const rows = page.getByRole("main").getByRole("table").getByRole("rowheader");
  await expect(rows.first()).toBeVisible();

  // J pressed with the focus on a control outside any table moves nothing, and an arrow
  // from the page scrolls it as ever: neither takes the focus into the table.
  await page
    .locator("header")
    .getByRole("button", { name: /^Search/ })
    .focus();
  await page.keyboard.press("j");
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("ArrowDown");
  expect(
    await page.evaluate(() => document.activeElement?.closest("[data-keys]") ?? null),
  ).toBeNull();

  // One's own row offers no change of role.
  const own = (await page.locator("header summary").innerText()).trim();
  await page
    .getByRole("main")
    .getByRole("button", { name: `Open ${own}`, exact: true })
    .first()
    .click();
  const panel = page.getByRole("dialog");
  await expect(
    panel.getByText("Your own role is changed by another admin."),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();

  // Another admin's row: Make a worker says what it takes away before it does it.
  const row = page
    .getByRole("main")
    .getByRole("table")
    .getByRole("button")
    .filter({ hasNotText: own })
    .first();
  await row.click();
  const admin = panel.getByRole("button", { name: "Make an admin" });
  const promoted = await admin.isVisible();
  if (promoted) {
    await admin.click();
    await panel
      .getByRole("group", { name: "Make an admin" })
      .getByRole("button", { name: "Make an admin" })
      .click();
    // The confirmed button gave way to its opposite, which takes the focus it had.
    await expect(panel.getByRole("button", { name: "Make a worker" })).toBeFocused();
    // Said as done, with what became of their shifts: no alert, and one Escape closes.
    await expect(
      panel.getByRole("status").filter({ hasText: /^Saved\. .*coming shift/ }),
    ).toBeVisible();
    await expect(panel.getByRole("alert")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await row.click();
  }
  await panel.getByRole("button", { name: "Make a worker" }).click();
  await expect(panel.getByText(/will no longer open this office/)).toBeVisible();
  // A worker made an admin here is put back: the screens' sweep (screens.local.ts) later
  // removes a shift and undoes it, and an admin has no shifts, so the undo is refused.
  if (promoted) {
    await panel
      .getByRole("group", { name: "Make a worker" })
      .getByRole("button", { name: "Make a worker" })
      .click();
    await expect(panel.getByRole("button", { name: "Make an admin" })).toBeVisible();
  }
});

test("small fixes: a small favicon, job names link, archiving asks, the right captions", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });

  // The favicon is a small icon, not the 2048 px logo.
  const icon = await request.get("/favicon.ico");
  expect((await icon.body()).length).toBeLessThan(8_000);

  await signIn(page, ADMIN);

  // Today names jobs as links to their pages, whether somebody is expected on one or late
  // for it; its money links are filtered.
  await planThisWeek(page, companyDay(0));
  await page.goto("/today");
  await expect(page.locator('main a[href^="/jobs/"]').first()).toBeVisible();
  await expect(page.locator('main a[href="/invoices?show=drafts"]')).toBeVisible();

  // A shift's panel links to its job.
  await page.goto("/schedule");
  await page
    .getByRole("main")
    .getByRole("button", { name: /\d:\d{2}/ })
    .first()
    .click();
  const jobLink = page.getByRole("dialog").locator('a[href^="/jobs/"]');
  await expect(jobLink).toHaveText("Open the job page");
  const card = await page.locator('[data-shift][aria-current="true"]').textContent();
  await jobLink.click();
  // The page names in its title the job that the shift's card names.
  await expect(page).toHaveTitle(/^.+ · Jobs · TRADER$/);
  expect(card).toContain((await page.title()).split(" · ")[0]);
  await page.goto("/schedule");
  await page.keyboard.press("Escape");

  // Archiving a job says what it does before it does it.
  await page.goto("/jobs");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Change the job's status" }).click();
  await panel.getByLabel("Status").selectOption("archived");
  await panel.getByRole("button", { name: "Set status" }).click();
  await expect(panel.getByText(/leaves the phones' job list/)).toBeVisible();
  // Escape answers the question with Cancel and leaves the panel; pressed again, it closes.
  await page.keyboard.press("Escape");
  await expect(panel.getByText(/leaves the phones' job list/)).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Set status" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await page.waitForLoadState("networkidle");

  // Settings says who changes the signed-in admin's email.
  await page.goto("/settings");
  // An admin's own email is changed by TRADER support, not by the office.
  await expect(
    page.getByText("Ask TRADER support to change it: support@jpteq.app").first(),
  ).toBeVisible();
});

test("I sent it says what it did, and the focus goes to the button that stays", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-write"]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  // The demo's one invitation that is not sent yet, beside the one an earlier test made.
  await page
    .getByRole("row")
    .filter({ hasText: "Not sent", hasNotText: "Entered Person" })
    .getByRole("button")
    .first()
    .click();
  const panel = page.getByRole("dialog");
  const copy = panel.getByRole("button", { name: "Copy the message" });
  await copy.click();
  const sent = panel.getByRole("button", { name: "I sent it" });
  // The server notes it and its answer is lost: pressed again, it is the same note.
  const notes = "**/api/trpc/**noteInvitation**";
  await expect(sent).toBeVisible();
  await page.route(notes, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await sent.click();
  await expect(
    panel.getByText("That may not have gone through. Trying again is safe."),
  ).toBeVisible();
  await page.unroute(notes);
  await sent.click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Marked as sent." }),
  ).toBeVisible();
  await expect(panel.getByText(/^By WhatsApp from /)).toHaveCount(1);
  await expect(sent).toHaveCount(0);
  await expect(copy).toBeFocused();
});

test("People: somebody invited opens in the form's place, with the message to send and the row marked behind", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  await page.getByRole("button", { name: "Invite a person" }).click();
  const form = page.getByRole("dialog", { name: "Invite a person" });
  await form.getByLabel("Name").fill("Zoe Invited");
  await form.getByLabel("Mobile number").fill("4015550177");
  await form.getByLabel("Email").fill("zoe.invited@demo.invalid");
  await form.getByRole("button", { name: "Invite", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Zoe Invited" });
  await expect(panel).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page).toHaveURL(/\/people\?person=/);
  await expect(page.locator("main tr[aria-current]")).toContainText("Zoe Invited");
  // The message comes first, each way of sending it in the foot, and nothing says it was sent.
  await expect(panel.locator("h3").first()).toHaveText("Invitation");
  await expect(panel.locator("[data-invitation]")).toContainText("Zoe Invited");
  await expect(headOf(panel)).toContainText("Not sent");
  for (const way of ["Send by WhatsApp", "Send by email"])
    await expect(
      footOf(panel)
        .getByLabel(way)
        .or(footOf(panel).getByText(way, { exact: true }))
        .first(),
    ).toBeVisible();
  await expect(panel.getByText(/^(Sent|By WhatsApp|By email, sent)/)).toHaveCount(0);
  // Back is the list, not the form.
  await page.goBack();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Their panel again, deactivated: why nothing changes, and the one act that is left.
  await page.getByRole("button", { name: "Open Zoe Invited", exact: true }).click();
  await panel.getByRole("button", { name: "Deactivate" }).click();
  await panel
    .getByRole("group", { name: "Deactivate" })
    .getByRole("button", { name: "Deactivate" })
    .click();
  const back = panel.getByRole("button", { name: "Reactivate" });
  await expect(back).toBeFocused();
  await expect(headOf(panel)).toContainText("Deactivated");
  await expect(
    panel.getByText("Reactivate this person first to change this."),
  ).toBeVisible();
  await expect(panel.getByText("Change", { exact: true })).toHaveCount(0);
  await expect(footOf(panel).getByRole("button")).toHaveCount(1);
});

test("People: one fact is open at a time, Cancel gives the focus back, and what is typed is asked about first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  await page.getByRole("button", { name: "Open Luis Herrera", exact: true }).click();
  const panel = page.getByRole("dialog");
  const id = new URL(page.url()).searchParams.get("person")!;
  // Where their work is, for a worker.
  await expect(panel.getByRole("link", { name: "Their week in Hours" })).toHaveAttribute(
    "href",
    `/hours?person=${id}`,
  );
  await expect(panel.getByRole("link", { name: "See the schedule" })).toHaveAttribute(
    "href",
    `/schedule?who=${id}`,
  );
  const number = panel.getByRole("button", { name: "Change the sign-in number" });
  const email = panel.getByRole("button", { name: "Change the email" });
  const phoneField = panel.locator('input[type="tel"]');
  const emailField = panel.locator('input[type="email"]');
  await number.click();
  await expect(phoneField).toBeFocused();
  await bodyOf(panel).getByRole("button", { name: "Cancel" }).click();
  await expect(number).toBeFocused();
  // Nothing typed: the other opens in its place.
  await number.click();
  await email.click();
  await expect(phoneField).toHaveCount(0);
  await expect(emailField).toBeFocused();
  // Something typed: asked about, and it stays where it is unless it is given up.
  await emailField.fill("typed@demo.invalid");
  await number.click();
  await expect(panel.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await panel.getByRole("button", { name: "Keep editing" }).click();
  await expect(emailField).toHaveValue("typed@demo.invalid");
  await number.click();
  await panel.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(emailField).toHaveCount(0);
  await expect(phoneField).toBeFocused();
  await expect(panel.getByText("luis.herrera@demo.invalid")).toBeVisible();
});

test("a person on a phone: a fact opens with its Save and Cancel whole and in view, the ways to send an invitation share the bar, and what takes something away ends the panel", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const panel = page.getByRole("dialog");
  const inSight = async (at: Locator, said: string) => {
    await expect(at, said).toBeInViewport({ ratio: 1 });
    expect(await uncovered(at), said).toBe(true);
  };
  for (const width of [390, 320]) {
    await resized(page, width, 844);
    await page.goto("/people");
    await page.getByRole("button", { name: "Open Luis Herrera", exact: true }).click();
    await expect(panel.getByRole("button", { name: "Close, People" })).toBeVisible();
    // Its facts in two cards on the panel's ground, and nothing in the bar.
    const cards = await panel.locator("section > h3 + div").evaluateAll((all) =>
      all.map((el) => {
        const { boxShadow, backgroundColor } = getComputedStyle(el);
        return [boxShadow !== "none", backgroundColor];
      }),
    );
    expect(cards).toEqual([
      [true, "rgb(255, 255, 255)"],
      [true, "rgb(255, 255, 255)"],
    ]);
    await expect(footOf(panel)).toBeHidden();
    for (const change of [
      "Change the sign-in number",
      "Change the email",
      "Change location stamps",
    ]) {
      const opener = panel.getByRole("button", { name: change });
      await opener.click();
      const at = `${change} at ${width}`;
      for (const name of ["Save", "Cancel"])
        await inSight(
          bodyOf(panel).getByRole("button", { name, exact: true }),
          `${name}, ${at}`,
        );
      await bodyOf(panel).getByRole("button", { name: "Cancel" }).click();
      await expect(opener, at).toBeFocused();
    }
    // The two that take something away are the panel's last, and ask in the bar.
    const deactivate = bodyOf(panel).getByRole("button", { name: "Deactivate" });
    await expect(
      bodyOf(panel).getByRole("button", { name: "Sign out everywhere" }),
    ).toBeVisible();
    await deactivate.click();
    const question = footOf(panel).getByRole("group", { name: "Deactivate" });
    await inSight(question.getByRole("button", { name: "Deactivate" }), "the question");
    // The development server's own badge stands over the bar's left end.
    await noBadge(page);
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(deactivate).toBeFocused();
    await expect(footOf(panel)).toBeHidden();

    await page.goto("/people");
    await page.getByRole("button", { name: "Open Sam Carter", exact: true }).click();
    const ways = footOf(panel).locator("a, button");
    await expect(ways).toHaveCount(2);
    const [chat, email] = [
      (await ways.nth(0).boundingBox())!,
      (await ways.nth(1).boundingBox())!,
    ];
    expect([chat.y, chat.height], `at ${width}`).toEqual([email.y, email.height]);
    expect(Math.abs(chat.width - email.width), `at ${width}`).toBeLessThanOrEqual(1);
    await expect(bodyOf(panel).getByRole("button", { name: "Deactivate" })).toBeVisible();
  }
});

test("a customer's jobs are in their panel, each with its state, and the list's count opens them there", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/customers");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  await page.getByRole("button", { name: "Add customer" }).click();
  await panel.getByLabel("Name").fill("Jobs Fixture");
  await footOf(panel).getByRole("button", { name: "Add customer" }).click();
  await expect(page.getByText("Jobs Fixture added.")).toBeVisible();
  const row = main.getByRole("row").filter({ hasText: "Jobs Fixture" });
  // None: the count is a figure, and the panel says so.
  await expect(row.getByRole("link")).toHaveCount(0);
  await row.locator("[data-open]").click();
  const customerId = new URL(page.url()).searchParams.get("customer")!;
  const jobs = panel.getByRole("region", { name: "Jobs" });
  await expect(jobs).toContainText("No jobs yet.");
  await panel.getByRole("button", { name: "Close" }).click();

  const made = [
    "019b0000-0000-7000-8000-0000000000a1",
    "019b0000-0000-7000-8000-0000000000a2",
  ];
  await elsewhere(page, "job.create", { id: made[0], customerId, name: "Fixture done" });
  await elsewhere(page, "job.create", { id: made[1], customerId, name: "Fixture open" });
  await elsewhere(page, "job.setStatus", { jobId: made[0], status: "archived" });
  await page.reload();
  // The count, spoken with whose it is: the panel at its jobs, the focus there; the archived
  // one is not counted, stands last and says what it is.
  const count = main.getByRole("link", { name: "1 job of Jobs Fixture" });
  await expect(count).toHaveText("1", { useInnerText: true });
  await count.click();
  await expect(page).toHaveURL(new RegExp(`customer=${customerId}&at=jobs`));
  await expect(jobs.getByRole("heading", { name: "Jobs" })).toBeFocused();
  await expect(jobs.getByRole("listitem")).toHaveCount(2);
  await expect(jobs.getByRole("listitem").first()).toContainText(/Fixture open.*Open/);
  await expect(jobs.getByRole("listitem").last()).toContainText(/Fixture done.*Archived/);
  // Escape closes it, beside its list, and the focus is on the customer's row.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect.poll(() => rowInFocus(page)).toBe(customerId);

  // Deactivated, they are still in the list and a link opens them, their state at the head.
  await elsewhere(page, "job.setStatus", { jobId: made[1], status: "archived" });
  await elsewhere(page, "customer.deactivate", { customerId });
  await page.goto("/jobs?status=archived");
  await main.getByRole("link", { name: "Jobs Fixture" }).first().click();
  await expect(panel).toHaveAccessibleName("Jobs Fixture");
  await expect(headOf(panel)).toContainText("Deactivated");
  await expect(headOf(panel)).toContainText(
    "Printed on their invoices, except the notes",
  );
  await expect(panel.getByRole("button", { name: "Reactivate" })).toBeVisible();

  // Phone and email joined at 768 in Spanish: nothing runs past the page's edge.
  await inSpanish(page);
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/customers");
  await expect(main.getByRole("table")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await inLanguage(page, "en");
});

test("a wrong address: a visitor gets the public page, with the homepage and Team sign-in, and nothing of the office", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const missing = await page.goto("/nowhere-at-all");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "We cannot find that page" }),
  ).toBeFocused();
  await expect(page.getByRole("link", { name: "Go to the homepage" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(page.getByRole("link", { name: "Team sign-in" })).toBeVisible();
  // On the public pages' band, and nothing of the office: no tabs, no way to Today.
  await expect(page.locator("header")).toContainText("D’Sierra Painting");
  await expect(page.getByRole("navigation", { name: "Office" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Go to Today" })).toHaveCount(0);
  await expect(page.getByText("/nowhere-at-all", { exact: true })).toBeVisible();
  await expect(page.getByText("Error 404 · Reference: /nowhere-at-all")).toBeVisible();
});

test("Schedule: Add shift opens on the person's last job and hours, and says so", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const add = page.getByRole("dialog");
  const job = add.getByLabel("Job", { exact: true });
  // Nobody chosen: no job, and nothing said.
  await expect(job).toHaveValue("");
  const said = add.getByText(
    "Their last job and hours are filled in. Change what differs.",
  );
  await expect(said).toHaveCount(0);
  // Ana is on this week's schedule: her last job and its hours stand in the form.
  await add.getByLabel("Person").selectOption({ label: "Ana Ruiz" });
  await expect(said).toBeVisible();
  await expect(job).not.toHaveValue("");
  // A job the admin chooses by hand is not written over by choosing another person.
  await job.selectOption({ index: 1 });
  const chosen = await job.inputValue();
  await add.getByLabel("Person").selectOption({ index: 1 });
  await expect(job).toHaveValue(chosen);
  await add.getByRole("button", { name: "Close" }).click();
});

test("Schedule: a shift nobody has started is given to another job, and Undo gives it back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  const cards = page.getByRole("main").locator("[data-shift]");
  await expect(cards.first()).toBeVisible();
  const dialog = page.getByRole("dialog");
  const job = dialog.getByLabel("Job", { exact: true });
  let id = "";
  let was = "";
  let now = "";
  for (let i = (await cards.count()) - 1; i >= 0; i--) {
    // Read before the press: beside a panel the days change place, and the cards with them.
    id = (await cards.nth(i).getAttribute("data-shift")) ?? "";
    await cards.nth(i).click();
    if (await job.isVisible()) {
      // The shift's own person and job stand in the form.
      await expect(dialog.getByLabel("Person")).not.toHaveValue("");
      was = await job.inputValue();
      const other = await job
        .locator("option")
        .evaluateAll(
          (options, own) =>
            (options as HTMLOptionElement[]).find((o) => o.value !== own)?.value ?? "",
          was,
        );
      await job.selectOption(other);
      now = other;
      await dialog.getByRole("button", { name: "Save shift" }).click();
      break;
    }
    await dialog.getByRole("button", { name: "Close" }).click();
  }
  expect(now, "a shift nobody has started").not.toBe("");
  const toast = page.locator("[data-toast]");
  const undo = toast.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  // Opened again, it is on the job it was given to.
  const card = page.locator(`[data-shift="${id}"]`);
  await card.click();
  await expect(job).toHaveValue(now);
  await dialog.getByRole("button", { name: "Close" }).click();
  await undo.click();
  await expect(toast.getByText("Undone: the shift is as it was.")).toBeVisible();
  await card.click();
  await expect(job).toHaveValue(was);
  await dialog.getByRole("button", { name: "Close" }).click();
});

test("Schedule: a shift nobody has started is given to another person, and Undo gives it back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // A week nobody is planned in, so no day of the other person's can overlap.
  await page.goto(`/schedule?week=${freeDay(4).iso}`);
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Person").selectOption({ index: 1 });
  await dialog.getByLabel("Job", { exact: true }).selectOption({ index: 1 });
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByRole("button", { name: "Add 1 shift" }).click();
  const toast = page.locator("[data-toast]");
  await expect(toast).toContainText("1 shift added.");
  const card = page.getByRole("main").locator("[data-shift]").first();
  await expect(card).toBeVisible();
  const id = (await card.getAttribute("data-shift")) ?? "";
  await card.click();
  const person = dialog.getByLabel("Person");
  const was = await person.inputValue();
  const other = await person
    .locator("option")
    .evaluateAll(
      (options, own) =>
        (options as HTMLOptionElement[]).find((o) => o.value !== own)?.value ?? "",
      was,
    );
  expect(other).not.toBe("");
  await person.selectOption(other);
  await dialog.getByRole("button", { name: "Save shift" }).click();
  const undo = toast.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  // Opened again, it is the other person's.
  const moved = page.locator(`[data-shift="${id}"]`);
  await moved.click();
  await expect(person).toHaveValue(other);
  await dialog.getByRole("button", { name: "Close" }).click();
  await undo.click();
  await expect(toast.getByText("Undone: the shift is as it was.")).toBeVisible();
  await moved.click();
  await expect(person).toHaveValue(was);
  await dialog.getByRole("button", { name: "Close" }).click();
});

test("a deactivated person's shifts stay on Schedule marked, by person and by job, as the question before Deactivate says", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Luis Herrera", exact: true })
    .click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Deactivate" }).click();
  await expect(panel.getByRole("group", { name: "Deactivate" })).toContainText(
    "Their coming shifts stay on the schedule, marked.",
  );

  // Priya was given a shift of this week before she was deactivated.
  await page.goto("/schedule");
  const table = page.getByRole("main").getByRole("table");
  await expect(table.getByRole("rowheader", { name: /^Priya Shah/ })).toContainText(
    "Deactivated",
  );
  await page.getByRole("button", { name: "By job", exact: true }).click();
  const marked = table.locator("[data-shift]").filter({ hasText: "Deactivated" });
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText("Priya Shah");
});

// One shift planned through the office's own form, for the first person of its list or
// another, on the first job, on the Monday of a week nobody is planned in; its id.
async function planOne(
  page: Page,
  monday: string,
  start: string,
  end: string,
  person = 1,
): Promise<string> {
  await page.goto(`/schedule?week=${monday}`);
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Person").selectOption({ index: person });
  await add.getByLabel("Job", { exact: true }).selectOption({ index: 1 });
  await add.getByRole("checkbox").first().check();
  await add.getByLabel("Start").fill(start);
  await add.getByLabel("End").fill(end);
  await add.getByRole("button", { name: "Add 1 shift" }).click();
  await expect(page.locator("[data-toast]")).toContainText("1 shift added.");
  const card = page.getByRole("main").locator("[data-shift]").first();
  await expect(card).toBeVisible();
  return (await card.getAttribute("data-shift")) ?? "";
}

// One shift on a day of this week, planned through the office's own form for the first person
// of its list. The demo plans Monday to Friday: at a weekend nobody is expected, and no job
// has a shift ahead. Where the person has one already (the demo's, or what an earlier run
// left) the form refuses a second over it, and the premise holds either way.
async function planThisWeek(
  page: Page,
  day: ReturnType<typeof companyDay>,
): Promise<void> {
  await page.goto("/schedule");
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Person").selectOption({ index: 1 });
  await add.getByLabel("Job", { exact: true }).selectOption({
    label: "Whitmore exterior repaint",
  });
  await add.getByRole("checkbox", { name: day.weekDay, exact: true }).check();
  const save = add.getByRole("button", { name: "Add 1 shift" });
  if (await save.isEnabled()) {
    await save.click();
    // Said in the toast with Undo, as a change or a removal is, and no line opens above
    // the grid.
    const toast = page.locator("[data-toast]");
    await expect(toast).toContainText("1 shift added.");
    await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
  } else {
    await expect(add.getByText("One person is on one job at a time.")).toBeVisible();
    await add.getByRole("button", { name: "Close" }).click();
  }
}

// The tab another admin works in, on the schedule before the first tab opens anything there:
// `next dev` reloads a page once, when another first loads its route.
async function secondTab(context: BrowserContext): Promise<Page> {
  const other = await context.newPage();
  await other.goto("/schedule");
  await other.waitForLoadState("networkidle");
  return other;
}

// A shift's new hours, saved through its panel in the other tab and taken by the server.
async function inOtherTab(
  other: Page,
  monday: string,
  id: string,
  hours: { start?: string; end?: string },
): Promise<void> {
  await other.goto(`/schedule?week=${monday}`);
  await other.locator(`[data-shift="${id}"]`).click();
  const panel = other.getByRole("dialog");
  if (hours.start !== undefined) await panel.getByLabel("Start").fill(hours.start);
  if (hours.end !== undefined) await panel.getByLabel("End").fill(hours.end);
  const answer = other.waitForResponse((r) => r.url().includes("shift.update"));
  await panel.getByRole("button", { name: "Save shift" }).click();
  expect(await (await answer).text()).toContain('"updated"');
}

test("Schedule: what somebody else changed while a panel was open is kept, and the same field stops, is shown, and is saved on a second press", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const other = await secondTab(context);
  const monday = freeDay(5).iso;
  const id = await planOne(page, monday, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");

  // Two fields: both are kept.
  await card.click();
  await inOtherTab(other, monday, id, { end: "15:00" });
  await dialog.getByLabel("Start").fill("09:00");
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(card).toContainText(/9:00\sAM–3:00\sPM/);

  // One field: nothing is saved, and what was typed waits beside what is stored.
  await card.click();
  await inOtherTab(other, monday, id, { end: "14:00" });
  await dialog.getByLabel("End").fill("17:00");
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(toast).toContainText(
    "Nothing was saved. This shift was changed on another screen.",
  );
  await expect(card).toContainText(/9:00\sAM–2:00\sPM/);
  await toast.getByRole("button", { name: "Open it again" }).click();
  await expect(dialog.getByLabel("Start")).toHaveValue("09:00");
  await expect(dialog.getByLabel("End")).toHaveValue("17:00");
  await expect(dialog.getByLabel("End")).toBeFocused();
  await expect(
    dialog.getByText(/^Changed on another screen to: 2:00\sPM$/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(toast.getByText(/changed to 9:00\sAM–5:00\sPM/)).toBeVisible();
  await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(card).toContainText(/9:00\sAM–5:00\sPM/);
  await other.close();
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Schedule: a panel opened on an older copy and not touched sends nothing, and Undo never goes over a later change", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const other = await secondTab(context);
  const monday = freeDay(6).iso;
  const id = await planOne(page, monday, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("shift.update")) sent.push(r.url());
  });
  const refused = "It could not be undone. This shift was changed on another screen.";

  // Undo of the add itself, once somebody has given the shift other hours: it stays.
  await toast.hover();
  await inOtherTab(other, monday, id, { end: "15:30" });
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toContainText(refused);
  await expect(card).toContainText(/8:00\sAM–3:30\sPM/);
  await toast.getByRole("button", { name: "Close" }).click();
  await expect(toast).toHaveCount(0);

  // The week behind the open panel is read again, with somebody else's hours in it.
  await card.click();
  await inOtherTab(other, monday, id, { start: "10:00", end: "15:00" });
  await page.clock.fastForward("01:00");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(card).toContainText(/10:00\sAM–3:00\sPM/);
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(toast).toContainText("No change.");
  expect(sent, "an untouched form sends nothing").toEqual([]);
  await expect(card).toContainText(/10:00\sAM–3:00\sPM/);

  // Undo of a change somebody else has changed since: refused, and theirs stands.
  await card.click();
  await dialog.getByLabel("End").fill("17:00");
  const answer = page.waitForResponse((r) => r.url().includes("shift.update"));
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await answer;
  await toast.hover();
  await inOtherTab(other, monday, id, { end: "13:00" });
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toContainText(refused);
  await expect(card).toContainText(/10:00\sAM–1:00\sPM/);
  await other.close();
});

// The failures: the choice fell back to the shift's own person in silence, and a removed
// shift was offered to be opened again, to the same answer.
test("Schedule: a person or a job chosen and then gone from the lists stays chosen and is refused in words, and a shift removed elsewhere is not offered again", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const id = await planOne(page, freeDay(12).iso, "08:00", "16:00");
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");
  const save = dialog.getByRole("button", { name: "Save shift" });
  const openAgain = toast.getByRole("button", { name: "Open it again" });
  const person = dialog.getByLabel("Person");
  const job = dialog.getByLabel("Job", { exact: true });
  // Chooses one the shift does not have, and says which.
  const chooseAnother = async (field: typeof person) => {
    const own = await field.inputValue();
    const other = await field
      .locator("option")
      .evaluateAll(
        (options, has) =>
          (options as HTMLOptionElement[]).find((o) => o.value !== has)?.value ?? "",
        own,
      );
    await field.selectOption(other);
    return other;
  };
  // The lists behind the open panel, read again as they are when the window is come back to.
  const readAgain = async (list: RegExp) => {
    const read = page.waitForResponse((r) => list.test(r.url()));
    await page.clock.fastForward("01:00");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await read;
  };

  await page.locator(`[data-shift="${id}"]`).click();
  const userId = await chooseAnother(person);
  await elsewhere(page, "people.deactivate", { userId });
  await readAgain(/people\.list/);
  await expect(person).toHaveValue(userId);
  await save.click();
  await expect(toast).toContainText("Nothing was saved. That person is deactivated.");
  await elsewhere(page, "people.reactivate", { userId });
  await openAgain.click();
  await expect(person).toHaveValue(userId);
  // What was refused stands in it, not saved.
  await closeAndDiscard(dialog);

  await page.locator(`[data-shift="${id}"]`).click();
  const jobId = await chooseAnother(job);
  await elsewhere(page, "job.setStatus", { jobId, status: "archived" });
  await readAgain(/job\.list/);
  await expect(job).toHaveValue(jobId);
  await save.click();
  await expect(toast).toContainText("Nothing was saved. That job is archived.");
  await elsewhere(page, "job.setStatus", { jobId, status: "open" });
  await toast.getByRole("button", { name: "Close" }).click();

  await page.locator(`[data-shift="${id}"]`).click();
  await dialog.getByLabel("End").fill("15:00");
  await elsewhere(page, "shift.remove", { shiftId: id });
  await save.click();
  await expect(toast).toContainText(
    "Nothing was saved. This shift was removed on another screen.",
  );
  await expect(openAgain).toHaveCount(0);
  await expect(page.locator(`[data-shift="${id}"]`)).toHaveCount(0);
});

test("Schedule: a shift goes to another week, what stands there stops it in words, and Undo brings it back", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // The Monday it is first sent to holds another shift of the same person.
  const [monday, nextMonday, nextTuesday] = [freeDay(7), freeDay(8), freeDay(8, 1)];
  await planOne(page, nextMonday.iso, "08:00", "12:00");
  const id = await planOne(page, monday.iso, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");

  await card.click();
  await dialog.getByLabel("Day").fill(nextMonday.iso);
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(toast).toContainText(
    /Nothing was saved\. This shift and another shift overlap during 8:00\sAM–12:00\sPM\./,
  );
  await expect(card).toBeVisible();

  // Opened again on the day chosen; another day of that week is free.
  await toast.getByRole("button", { name: "Open it again" }).click();
  await expect(dialog.getByLabel("Day")).toHaveValue(nextMonday.iso);
  await dialog.getByLabel("Day").fill(nextTuesday.iso);
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await expect(toast).toContainText(`shift moved to ${nextTuesday.weekDay}`);
  await expect(card).toHaveCount(0);
  await toast.hover();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${nextMonday.iso}`));
  await expect(card).toContainText(/8:00\sAM–4:00\sPM/);
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast.getByText("Undone: the shift is as it was.")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${monday.iso}`));
  await expect(card).toContainText(/8:00\sAM–4:00\sPM/);
  await page.reload();
  await expect(card).toBeVisible();
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("Schedule: a change that is refused or gets no answer opens again with everything chosen, and no answer claims nothing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // Whom the shift is given to is on a job of their own, that day at that hour.
  const nextMonday = freeDay(10);
  await planOne(page, nextMonday.iso, "08:00", "12:00", 2);
  const id = await planOne(page, freeDay(9).iso, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  const toast = page.locator("[data-toast]");
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  const value = (name: string, index: number) =>
    field(name).locator("option").nth(index).getAttribute("value");
  const save = () => dialog.getByRole("button", { name: "Save shift" }).click();
  const openAgain = () => toast.getByRole("button", { name: "Open it again" }).click();
  const unknown =
    "We could not tell whether that went through. Look at the week. Trying again is safe.";

  await card.click();
  // The form lists the shift's own person and job too: whoever is not the one it has.
  const chosen = { Day: nextMonday.iso, Start: "09:00", End: "11:00" };
  const others = async (name: "Person" | "Job") => {
    const own = await field(name).inputValue();
    const [a, b] = [await value(name, 0), await value(name, 1)];
    return (a === own ? b : a) ?? "";
  };
  const person = await others("Person");
  const job = await others("Job");
  const holds = async (hours: { Start: string; End: string }) => {
    await expect(field("Person")).toHaveValue(person);
    await expect(field("Job")).toHaveValue(job);
    await expect(field("Day")).toHaveValue(chosen.Day);
    await expect(field("Start")).toHaveValue(hours.Start);
    await expect(field("End")).toHaveValue(hours.End);
  };
  await field("Person").selectOption(person);
  await field("Job").selectOption(job);
  await field("Day").fill(chosen.Day);
  await field("Start").fill(chosen.Start);
  await field("End").fill(chosen.End);

  // Refused by the server: the reason, and the panel back with all five.
  await save();
  await expect(toast).toContainText("Nothing was saved. This shift and another shift");
  await openAgain();
  await holds(chosen);
  await expect(dialog.getByText("This shift and another shift")).toBeVisible();

  // The request never arrives: nothing says what came of it, and the week stands.
  const free = { Start: "13:00", End: "15:00" };
  await field("Start").fill(free.Start);
  await field("End").fill(free.End);
  await page.route(/shift\.update/, (route) => route.abort());
  await save();
  await expect(toast).toContainText(unknown);
  await expect(toast).not.toContainText(/nothing/i);
  await expect(card).toContainText(/8:00\sAM–4:00\sPM/);

  // Another panel is open: the way back waits for it, and takes nothing from it.
  const way = toast.getByRole("button", { name: "Open it again" });
  await card.click();
  await expect(dialog).toBeVisible();
  await expect(way).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(way).toBeVisible();

  // It arrives and its answer is lost: the week, read again, no longer holds the shift, and
  // the same change sent again is the same change.
  await page.unroute(/shift\.update/);
  await page.route(/shift\.update/, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await openAgain();
  await holds(free);
  await save();
  await expect(card).toHaveCount(0);
  await expect(toast).toContainText(unknown);
  await openAgain();
  await holds(free);
  await page.unroute(/shift\.update/);
  await save();
  await expect(toast).toContainText(`shift moved to ${nextMonday.weekDay}`);

  // An Undo that gets no answer says the same, and is offered again.
  await page.route(/shift\.update/, (route) => route.abort());
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toContainText(unknown);
  await page.unroute(/shift\.update/);
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast.getByText("Undone: the shift is as it was.")).toBeVisible();
  await expect(card).toContainText(/8:00\sAM–4:00\sPM/);
});

test("Schedule: Correct in Hours, on a started shift of last week, opens that person's day", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // The demo holds last week's hours and plans nothing in it.
  await page.goto("/schedule");
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page).toHaveURL(/week=/);
  const monday = new URL(page.url()).searchParams.get("week") ?? "";
  const id = await planOne(page, monday, "08:00", "12:00");
  // Only a phone's clock-in starts a shift: the server's answer is given as started here.
  await page.route("**/api/trpc/**shift.week**", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll('"locked":false', '"locked":true');
    await route.fulfill({ response, body });
  });
  await page.goto("/schedule");
  await page.getByRole("button", { name: "Previous week" }).click();
  const started = page.locator(`[data-shift="${id}"]`);
  await expect(started).toContainText("Started");
  await started.click();
  const dialog = page.getByRole("dialog");
  const name = await dialog.getByRole("heading", { level: 2 }).innerText();
  await dialog.getByRole("link", { name: "Correct in Hours" }).click();
  await expect(page).toHaveURL(/\/hours\?range=dates&from=.+&to=.+&who=.+&day=.+/);
  await expect(page.getByRole("dialog").getByRole("heading", { level: 2 })).toHaveText(
    name,
  );
  // The week behind the panel is the shift's own.
  const asked = new URL(page.url()).searchParams;
  const [from, to, day] = ["from", "to", "day"].map((key) => asked.get(key) ?? "");
  expect(new Date(`${from}T00:00:00Z`).getUTCDay(), "from a Monday").toBe(1);
  expect(new Date(`${to}T00:00:00Z`).getUTCDay(), "to a Sunday").toBe(0);
  expect(from! <= day! && day! <= to!, "the day is in it").toBe(true);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("a call that never gets an answer is given up: Schedule puts the shift back, Settings keeps what was typed, a list offers Try again", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const id = await planOne(page, freeDay(11).iso, "08:00", "16:00");
  const card = page.locator(`[data-shift="${id}"]`);
  const dialog = page.getByRole("dialog");
  // A connection that went quiet: the request is neither answered nor cut.
  const quiet = /shift\.update|company\.update|people\.list/;
  await page.route(quiet, () => undefined);

  await card.click();
  await dialog.getByLabel("End").fill("15:00");
  let asked = page.waitForRequest(/shift\.update/);
  await dialog.getByRole("button", { name: "Save shift" }).click();
  await asked;
  await expect(card).toContainText(/8:00\sAM–3:00\sPM/);
  await page.clock.fastForward("00:25");
  await expect(page.locator("[data-toast]")).toContainText(
    "We could not tell whether that went through.",
  );
  await expect(card).toContainText(/8:00\sAM–4:00\sPM/);

  await page.goto("/settings");
  const address = page.locator("#company-address");
  const was = await address.inputValue();
  const typed = `${was}, Suite 2`;
  const save = page.getByRole("button", { name: "Save company" });
  const said = page.getByText("That may not have gone through. Trying again is safe.");
  await address.fill(typed);
  asked = page.waitForRequest(/company\.update/);
  await save.click();
  await asked;
  await expect(save).toHaveAttribute("aria-busy", "true");
  await page.clock.fastForward("00:25");
  await expect(said).toBeVisible();
  await expect(address).toHaveValue(typed);

  asked = page.waitForRequest(/people\.list/);
  // What was typed is not saved: the browser asks, and is told to leave.
  page.once("dialog", (question) => void question.accept());
  await page.getByRole("link", { name: "People", exact: true }).click();
  await asked;
  // The tab asks for its list before its screen is there: the screen is waited for too.
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toHaveCount(0);
  await page.clock.fastForward("00:25");
  await expect(again).toBeVisible();

  // The connection is back: the list is read, and the same save goes through, the demo's
  // own address after it.
  await page.unroute(quiet);
  await again.click();
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.goto("/settings");
  for (const value of [typed, was]) {
    await address.fill(value);
    await save.click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page.reload();
    // Read on the server's page, typed in once it is alive: React sets a field up as it takes
    // the page over, which drops a selection, and a field emptied in that moment keeps its text
    // but the first character.
    await page.waitForLoadState("networkidle");
    await expect(address).toHaveValue(value);
  }
});

test("People: the clock by notification is turned on and off for a worker, and an admin has no such switch", async ({
  page,
}) => {
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");

  // One's own row, an admin's: an admin never clocks, and the panel offers nothing.
  const own = (await page.locator("header summary").innerText()).trim();
  await main
    .getByRole("button", { name: `Open ${own}`, exact: true })
    .first()
    .click();
  await expect(panel.getByRole("heading", { name: "What they can do" })).toBeVisible();
  for (const ofTheClock of ["Location stamps", "Clock by notification"])
    await expect(panel.getByText(ofTheClock, { exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();

  // A worker's: off until an admin turns it on, and it says what the phone then does.
  await main
    .getByRole("button", { name: "Open Luis Herrera", exact: true })
    .first()
    .click();
  await expect(
    panel.getByText("Their phone asks them before it starts.", { exact: false }),
  ).toBeVisible();
  // The button names the act, and the focus stays on it as it comes to name the other.
  const on = panel.getByRole("button", { name: "Turn on: Clock by notification" });
  const off = panel.getByRole("button", { name: "Turn off: Clock by notification" });
  await on.click();
  await expect(panel.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(off).toBeFocused();
  await expect(on).toHaveCount(0);

  // Kept: the panel opens on it after a reload. Then off again, as the demo holds it.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await off.click();
  await expect(panel.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(on).toBeFocused();
  expect(wrong).toEqual([]);
});

test("a worker's office is their Today, Week and Me, read only, and asks for nothing an admin's gate would refuse", async ({
  page,
}) => {
  const wrong = watch(page);
  // Every call the browser makes: a worker's office asks only for what every role may
  // (role.ts) and writes nothing; a write is a POST.
  const calls: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/trpc/")) return;
    for (const path of pathname.slice("/api/trpc/".length).split(","))
      calls.push(`${request.method()} ${path}`);
  });
  await signIn(page, WORKER);
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Office" });
  await expect(menu.getByRole("link")).toHaveText(["Today", "Week", "Me"]);
  // The company's name in the header, from their own pull.
  await expect(page.locator("header")).toContainText("Demo Painting Co.");
  // Their day, the state said once, and where the clock is: the phone.
  await expect(page.getByText("Worked today")).toBeVisible();
  await expect(page.getByText(/off the clock/i)).toHaveCount(1);
  await expect(page.getByText("You clock in and out in the TRADER app")).toBeVisible();
  await expect(page.getByRole("link", { name: "Get the app" })).toHaveAttribute(
    "href",
    "/get",
  );
  // Nothing on it writes.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);

  // Week, by the menu: their hours by day, each session's flags in words; nothing planned
  // says so.
  await menu.getByRole("link", { name: "Week" }).click();
  await expect(page).toHaveURL(/\/week$/);
  await expect(page.getByRole("heading", { level: 1, name: "Week" })).toBeVisible();
  await expect(page.getByText("Nothing scheduled. Ask the office.")).toBeVisible();
  await expect(page.getByText("Your hours, the last two weeks")).toBeVisible();
  await expect(page.getByText(/^Phone clock off:/).first()).toBeVisible();
  // Each week under its dates, with its days in it.
  const hours = page.getByRole("region", { name: "Your hours, the last two weeks" });
  await expect(hours.getByRole("heading", { level: 3 }).first()).toHaveText(/\s–\s/);
  await expect(hours.getByRole("heading", { level: 4 }).first()).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);

  // Me: what the office changes, as facts, and the language, which they do.
  await menu.getByRole("link", { name: "Me" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
  await expect(
    page.getByText("The office changes your name, number and email."),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("combobox")).toHaveCount(1);

  // An admin's screen, asked for by its address, is not drawn: they land on their Today.
  for (const address of ["/customers", "/schedule", "/invoices"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
  }

  // The command menu holds their three screens and none of the office's actions.
  await page.getByRole("button", { name: "Search" }).click();
  const found = page.getByRole("listbox", { name: "What was found" });
  await expect(found.getByRole("option")).toHaveText([/Today$/, /Week$/, /Me$/]);
  await expect(page.getByPlaceholder("A page: Today, Week, Me")).toBeFocused();
  await expect(page.getByText("What you can do")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.waitForLoadState("networkidle");

  const asked = [...new Set(calls)];
  expect(
    asked.filter((c) => !/^GET (me\.[a-zA-Z]+|sync\.pull|status\.get)$/.test(c)),
    "calls an admin's gate would refuse, or writes",
  ).toEqual([]);
  expect(wrong, "nothing went wrong").toEqual([]);
});

test("a worker's three pages stand in one column, and nothing in them is cut, covered or sideways at any width", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, WORKER);
  // Their own pull, with the last two entries put on one day and the later one still
  // running: a clock left on since an earlier day, and a day with two entries.
  type Pulled = {
    json: { sessions: Record<string, unknown>[] };
    meta: { values: Record<string, unknown>; referentialEqualities?: unknown };
  };
  await page.route("**/api/trpc/**sync.pull**", async (route) => {
    const response = await route.fetch();
    const answers = (await response.json()) as { result: { data: Pulled } }[];
    for (const { result } of answers) {
      const { json, meta } = result.data;
      if (json?.sessions === undefined) continue;
      const order = json.sessions
        .map((s, i) => [String(s.startedAt), i] as const)
        .filter(([, i]) => json.sessions[i]!.voided !== true)
        .sort(([a], [b]) => (a < b ? 1 : -1));
      const [last, before] = [order[0]![1], order[1]![1]];
      json.sessions[before]!.workDate = json.sessions[last]!.workDate;
      Object.assign(json.sessions[last]!, { endedAt: null, state: "working" });
      delete meta.values[`sessions.${last}.endedAt`];
      // Else its clock-out entry would be given the same nothing for its time.
      delete meta.referentialEqualities;
    }
    await route.fulfill({ response, json: answers });
  });
  const faults: unknown[] = [];
  for (const [lang, left, inAll] of [
    ["en", "You are still on the clock at", " in all"],
    ["es", "Sigues trabajando en", " en total"],
  ] as const) {
    await inLanguage(page, lang);
    for (const path of ["/today", "/week", "/settings"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      if (path !== "/settings") {
        await page.clock.fastForward("01:00");
        await page.evaluate(() => {
          window.dispatchEvent(new Event("visibilitychange"));
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await expect(page.getByRole("main")).toContainText(
          path === "/today" ? left : inAll,
        );
      }
      for (const width of [1280, 1024, 768, 390, 320]) {
        await resized(page, width, 844);
        const seen = await page.getByRole("main").evaluate((main) => {
          const root = document.documentElement;
          const found: string[] = [];
          const by = root.scrollWidth - root.clientWidth;
          if (by > 0) found.push(`the page runs ${by} px sideways`);
          // Under the band, everything stands in the one column.
          const column = main.querySelector("[data-navy]")!.parentElement!
            .nextElementSibling as HTMLElement;
          const { left, right } = column.getBoundingClientRect();
          if (right - left > 792) found.push(`the column is ${right - left} px wide`);
          // No line of words lies over another, or runs past the column.
          const lines: [string, DOMRect][] = [];
          const words = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
          while (words.nextNode() !== null) {
            const text = words.currentNode;
            if (text.textContent!.trim() === "") continue;
            if (text.parentElement!.closest(".visually-hidden, select") !== null)
              continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            for (const line of range.getClientRects())
              if (line.width > 1) lines.push([text.textContent!, line]);
          }
          lines.forEach(([said, a], i) => {
            if (a.left < left - 1 || a.right > right + 1) found.push(`"${said}" is cut`);
            for (const [other, b] of lines.slice(i + 1)) {
              const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (across > 1 && down > 4) found.push(`"${said}" lies over "${other}"`);
            }
          });
          // Each mark is as large as it was drawn, whatever its words take.
          for (const mark of column.querySelectorAll("svg"))
            if (mark.getBoundingClientRect().width < Number(mark.getAttribute("width")))
              found.push("a mark is squeezed");
          // Below 768 px a thing to press is 48 px tall.
          if (root.clientWidth < 768)
            for (const target of column.querySelectorAll("a, select"))
              if (target.getBoundingClientRect().height < 48)
                found.push(`"${target.textContent}" is under 48 px`);
          return found;
        });
        if (seen.length > 0) faults.push([lang, path, width, seen]);
        if (width !== 1280 && width !== 390) continue;
        await noBadge(page);
        const { violations } = await new AxeBuilder({ page }).analyze();
        const serious = violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => v.id);
        const walked = await tabWalk(page);
        if (serious.length + walked.length > 0)
          faults.push([lang, path, width, serious, walked]);
      }
      await resized(page, 1280, 900);
    }
  }
  expect(faults).toEqual([]);
});

test("a screen opened in the browser arrives with its rows, and is the signed-in person's alone", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  // The page itself, before any script runs: Today's Money card is a row of the server's
  // data, and no placeholder row stands in for it.
  const response = await page.request.get("/today");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain("Drafts waiting");
  expect(html).not.toContain('aria-label="Loading"');
  // Never kept by a shared cache: it is this person's.
  expect(response.headers()["cache-control"]).toContain("no-store");

  // Another person's page, asked for with their own session, is their own.
  await signIn(page, WORKER);
  const theirs = await (await page.request.get("/today")).text();
  expect(theirs).toContain("Worked today");
  expect(theirs).not.toContain("Drafts waiting");
});

test("shared pieces: the skip link's height, J from the page, a row named once, each band's fact", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  // Below 768 the skip link is a target as every other: 48 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/today");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(48);

  await page.setViewportSize({ width: 1280, height: 900 });
  // People's band says how many people the office has now.
  await page.goto("/people");
  const rows = page.locator("main table tbody tr");
  await expect(rows.first()).toBeVisible();
  const band = page.getByRole("main").locator("p", { hasText: /^Active/ });
  await expect(band).toHaveText(/^Active\d+$/);
  // J, with the focus on no control, starts at the table's first row; its control is
  // named once.
  await page.locator("h1").click();
  await page.keyboard.press("j");
  const first = rows.first().locator("button").first();
  await expect(first).toBeFocused();
  await expect(first).toHaveAccessibleName(/^Open [^,]+$/);
  // Enter in a panel's field presses its own button, which asks first. A worker's panel:
  // an admin's addresses are not changed there.
  await page.getByRole("button", { name: "Open Luis Herrera", exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Change the email" }).click();
  await panel.locator('input[type="email"]').press("Enter");
  await expect(panel.getByRole("group", { name: "Change the email" })).toBeVisible();
  await page.keyboard.press("Escape");

  // A list has its mark; a field that is typed in has none, or it reads as a list.
  await page.goto("/people?do=invite");
  const invite = page.getByRole("main").locator("form");
  await expect(invite.locator("select").first()).toHaveCSS("background-image", /^url/);
  for (const field of await invite.locator("input").all()) {
    await expect(field).toHaveCSS("background-image", "none");
  }

  // Invoices' band carries what is owed, what is overdue and what was paid this month.
  await page.goto("/invoices");
  await expect(page.locator("main [data-navy] p")).toHaveText([
    /^Owed\$[\d,]+\.\d\d/,
    /^Overdue\$[\d,]+\.\d\d/,
    /^Paid this month\$[\d,]+\.\d\d/,
  ]);
});

test("Invoices' band always says three figures: a zero where there is none, and each currency under the other, whole at 390", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const answer = async (
    totals: Record<string, { currency: string; cents: number }[]>,
  ) => {
    await page.unrouteAll({ behavior: "wait" });
    await page.route("**/api/trpc/**", async (route) => {
      const response = await route.fetch();
      let body = await response.text();
      for (const [name, sums] of Object.entries(totals))
        body = body.replace(
          new RegExp(`"${name}":\\[[^\\]]*\\]`),
          `"${name}":${JSON.stringify(sums)}`,
        );
      await route.fulfill({ response, body });
    });
    // A move within the office: a page opened in the browser comes with its first read.
    await page.goto("/settings");
    await page.locator('nav a[href="/invoices"]').first().click();
    await page.waitForURL("**/invoices");
  };
  const facts = page.locator("main [data-navy] p");
  await answer({ outstanding: [], overdue: [], paidThisMonth: [] });
  await expect(facts).toHaveText(["Owed$0.00", "Overdue$0.00", "Paid this month$0.00"]);
  await answer({
    outstanding: [
      { currency: "EUR", cents: 123_456_789 },
      { currency: "USD", cents: 987_654_321 },
    ],
    overdue: [],
    paidThisMonth: [{ currency: "EUR", cents: 100 }],
  });
  // A zero is in the currency of the money there is.
  await expect(facts).toHaveText([
    "Owed€1,234,567.89$9,876,543.21",
    "Overdue€0.00",
    "Paid this month€1.00",
  ]);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const cut = await facts.locator("span").evaluateAll((all) =>
      all.flatMap((el) => {
        const { left, right } = el.getBoundingClientRect();
        return left < 0 || right > document.documentElement.clientWidth + 0.5
          ? [el.textContent]
          : [];
      }),
    );
    expect(cut, `cut at ${width}`).toEqual([]);
    // Two amounts of one figure stand one under the other.
    const [first, second] = await facts
      .first()
      .locator("span")
      .evaluateAll((all) => all.slice(1).map((el) => el.getBoundingClientRect().top));
    expect(second!, `at ${width}`).toBeGreaterThan(first!);
  }
  await page.unrouteAll({ behavior: "wait" });
});

// The header holds the room the person's name last took (name-room.ts), so the search
// beside it stands, on the first paint, where it stays once the name has come.
test("the header's search does not move when the person's name arrives", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // A first page draws the name, which is when its room is kept.
    await page.goto("/people");
    await expect(page.locator("header summary")).toBeVisible();
    const opener = page.locator("header").getByRole("button", { name: /^Search/ });
    const loaded = (await opener.boundingBox())!.x;
    // The next page, with every answer of the API held back: the first paint alone.
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/api/trpc/**", async (route) => {
      await held;
      await route.continue();
    });
    // The name comes with the page (server/first-read.tsx): the first paint holds it,
    // and the search already stands where it stays.
    await page.goto("/people", { waitUntil: "domcontentloaded" });
    await expect(opener).toBeVisible();
    await expect(page.locator("header summary")).toBeVisible();
    expect(
      Math.abs((await opener.boundingBox())!.x - loaded),
      `at ${width}`,
    ).toBeLessThan(1);
    release();
    await expect(page.locator("header summary")).toBeVisible();
    expect(
      Math.abs((await opener.boundingBox())!.x - loaded),
      `at ${width}`,
    ).toBeLessThan(1);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

// The header's row from 768 up (header-row.tsx): the six tabs on one line whole, nothing
// past the page's own edge, and what gives way in its order: the search to its icon, then the
// company's name, then the person's name.
test("the header's tabs keep one row at 768, 860, 900, 1024 and 1280, in both languages", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  const seen: string[] = [];
  const order = ["whole", "search", "name", "person"];
  for (const lang of ["en", "es"]) {
    await page
      .context()
      .addCookies([
        { name: "trader_lang", value: lang, url: new URL(page.url()).origin },
      ]);
    let before = 0;
    for (const width of [1280, 1024, 900, 860, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/people");
      await expect(page.locator("header summary")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const row = await page.locator("header [data-fit]").evaluate((r) => {
        const tabs = [...r.querySelectorAll("nav li")].map((li) => {
          const box = li.getBoundingClientRect();
          return { top: Math.round(box.top), height: Math.round(box.height) };
        });
        const ends = [...r.children].map((held) => held.getBoundingClientRect().right);
        const list = document.querySelector("main table")!.getBoundingClientRect();
        return {
          over: Math.round(Math.max(...ends) - list.right),
          tops: new Set(tabs.map((t) => t.top)).size,
          count: tabs.length,
          fold: r.hasAttribute("data-person")
            ? "person"
            : r.hasAttribute("data-name")
              ? "name"
              : r.hasAttribute("data-search")
                ? "search"
                : "whole",
        };
      });
      seen.push(`${lang} ${width}: ${row.fold}`);
      expect(row.count, `${lang} ${width}: six tabs`).toBe(6);
      expect(row.tops, `${lang} ${width}: the tabs on one line`).toBe(1);
      expect(
        row.over,
        `${lang} ${width}: nothing past the page's edge`,
      ).toBeLessThanOrEqual(0);
      // Narrower gives way at least as much.
      expect(order.indexOf(row.fold), `${lang} ${width}`).toBeGreaterThanOrEqual(before);
      before = order.indexOf(row.fold);
      // The search keeps its name whatever it shows.
      await expect(
        page
          .locator("header")
          .getByRole("button", { name: lang === "en" ? /^Search/ : /^Buscar/ }),
      ).toBeVisible();
    }
  }
  console.log(`the header's row: ${seen.join("; ")}`);
  // A reader's own spacing (WCAG 1.4.12), taken up while the page stands: at 768 nothing of
  // the row runs past the window.
  for (const lang of ["en", "es"]) {
    await page
      .context()
      .addCookies([
        { name: "trader_lang", value: lang, url: new URL(page.url()).origin },
      ]);
    await page.goto("/people");
    await expect(page.locator("header summary")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }",
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
    await expect
      .poll(
        () =>
          page
            .locator("header [data-fit]")
            .evaluate((r) =>
              Math.max(
                ...[...r.children].map((held) =>
                  Math.round(held.getBoundingClientRect().right - (innerWidth - 32)),
                ),
              ),
            ),
        { message: `${lang} 768: a reader's own spacing` },
      )
      .toBeLessThanOrEqual(0);
  }
  await page
    .context()
    .addCookies([{ name: "trader_lang", value: "en", url: new URL(page.url()).origin }]);
});

// The chosen tab is semibold, and the room for it is kept in each.
test("the header's tabs keep their place from one page to another", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const places = async (path: string) => {
    await page.goto(path);
    await expect(page.locator("header summary")).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return page.locator("header nav li").evaluateAll((all) =>
      all.map((li) => {
        const { x, width } = li.getBoundingClientRect();
        return [x, width];
      }),
    );
  };
  const today = await places("/today");
  expect(today).toHaveLength(6);
  for (const path of ["/schedule", "/invoices", "/people", "/settings"]) {
    expect([path, await places(path)]).toEqual([path, today]);
  }
});

test("the command menu reaches every screen and every new action by keyboard, in both languages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/today");
  await page.waitForLoadState("networkidle");
  const opener = page.locator("header").getByRole("button", { name: /^Search/ });
  // The hint names the key of this machine's own keyboard.
  const cap = (await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent)))
    ? "⌘K"
    : "Ctrl K";
  await expect(opener.locator("kbd")).toHaveText(cap);
  const run = async (typed: string, option: RegExp) => {
    await page.keyboard.press("Control+k");
    const menu = page.locator("dialog[data-command]");
    await menu.getByRole("combobox").fill(typed);
    const found = menu.getByRole("listbox").getByRole("option");
    await expect(found.first()).toHaveText(option);
    await page.keyboard.press("Enter");
  };
  await run("sett", /Settings$/);
  await expect(page).toHaveURL(/\/settings$/);
  await run("customers", /Customers$/);
  await expect(page).toHaveURL(/\/customers$/);
  // A new action opens its screen's own form, with the focus in it.
  await run("new job", /New job$/);
  await expect(page).toHaveURL(/\/jobs\?do=job$/);
  const panel = page.getByRole("dialog");
  await expect(panel.locator("form :focus")).toHaveCount(1);
  // Closing the form takes the asking out of the address.
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(panel).toBeHidden();
  await run("new cust", /New customer$/);
  await expect(page.locator("#new-customer-name")).toBeFocused();
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/\/customers$/);

  await inSpanish(page);
  await page.goto("/today");
  // The key is the page's own listener: the page is let finish loading first.
  await page.waitForLoadState("networkidle");
  await run("ajustes", /Ajustes$/);
  await expect(page).toHaveURL(/\/settings$/);
  await run("obra nueva", /Obra nueva$/);
  await expect(panel.locator("form :focus")).toHaveCount(1);

  // The keyboard list names the menu's key and Undo's.
  await page.goto("/people");
  await page.waitForLoadState("networkidle");
  await page.locator("main table tbody").locator("a, button").first().focus();
  await page.keyboard.press("?");
  const keys = page.getByRole("dialog");
  await expect(keys.locator("kbd", { hasText: cap })).toHaveCount(1);
  await expect(keys.locator("kbd", { hasText: cap.replace("K", "Z") })).toHaveCount(1);
  // Every key's sentence starts on one edge, however wide the keys beside it.
  const edges = await keys
    .locator("dd")
    .evaluateAll((all) => all.map((dd) => dd.getBoundingClientRect().x));
  expect(edges.length).toBeGreaterThan(5);
  expect(new Set(edges).size).toBe(1);
});

// The office in a language: its cookie, set before the next page is drawn.
async function inLanguage(page: Page, lang: "en" | "es"): Promise<void> {
  await page
    .context()
    .addCookies([{ name: "trader_lang", value: lang, url: new URL(page.url()).origin }]);
}
const inSpanish = (page: Page) => inLanguage(page, "es");

test("a required field is refused under it in the office's language, not the browser's bubble", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  await inSpanish(page);
  await page.goto("/customers");
  await page.getByRole("button", { name: "Agregar cliente" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "Agregar cliente" }).click();
  await expect(form.getByText("Completa este campo.")).toBeVisible();
  const name = form.locator("#new-customer-name");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("A");
  await expect(form.getByText("Completa este campo.")).toHaveCount(0);
});

// One field-error pattern (field.tsx): whoever refuses a field, the browser, the screen or
// the server, the sentence stands under that field, the field is marked and described by
// it, every refused field is marked on the one press, and the first takes the focus.
test("every refused field is marked on one press, its reason under it, the focus on the first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const under = async (field: string, sentence: string) => {
    const control = page.locator(`#${field}`);
    await expect(control).toHaveAttribute("aria-invalid", "true");
    const said = page.locator(`#${field}-refusal`);
    await expect(said).toHaveText(sentence);
    expect((await control.getAttribute("aria-describedby"))?.split(" ")[0]).toBe(
      `${field}-refusal`,
    );
    // Directly under its control, in the control's own column. Both boxes are read in one
    // pass: the focus is scrolling the page to the first refused field meanwhile, and two
    // reads a moment apart measure the scroll, not the form.
    const [c, s] = await page.evaluate((id) => {
      const box = (el: Element | null) => {
        const r = el!.getBoundingClientRect();
        return { x: r.x, y: r.y, height: r.height };
      };
      return [
        box(document.getElementById(id)),
        box(document.getElementById(`${id}-refusal`)),
      ] as const;
    }, field);
    expect(s.y).toBeGreaterThanOrEqual(c.y + c.height);
    expect(s.y - (c.y + c.height)).toBeLessThan(16);
    expect(Math.abs(s.x - c.x)).toBeLessThan(2);
  };

  // The invite form: the screen's refusal (no address) beside the browser's (no name).
  await page.goto("/people?do=invite");
  const invite = page.getByRole("dialog");
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await under("invite-phone", "Enter a mobile number or an email.");
  await under("invite-name", "Fill this in.");
  await expect(page.locator("#invite-phone")).toBeFocused();
  await page.locator("#invite-phone").fill("4015550142");
  await expect(page.locator("#invite-phone-refusal")).toHaveCount(0);
  await expect(page.locator("#invite-phone")).not.toHaveAttribute("aria-invalid");

  // Settings: two refusals of the screen's at once, and each hint stays under its refusal.
  await page.goto("/settings");
  await page.locator("#company-phone").fill("abc");
  await page.locator("#company-terms").fill("-5");
  await page.getByRole("button", { name: "Save company" }).click();
  await under(
    "company-phone",
    "Enter a phone number WhatsApp can open, with its country code.",
  );
  await under("company-terms", "Enter a whole number of days from 0 to 365.");
  await expect(page.locator("#company-phone")).toBeFocused();
  for (const field of ["company-phone", "company-terms"]) {
    const [said, hint] = [
      await page.locator(`#${field}-refusal`).boundingBox(),
      await page.locator(`#${field}-hint`).boundingBox(),
    ];
    expect(hint!.y).toBeGreaterThanOrEqual(said!.y + said!.height);
  }

  // A job's panel: coordinates that are not a pair, under Location and not under Save.
  await page.goto("/jobs");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  const location = panel.locator('input[id$="-location"]');
  await location.fill("not a place");
  await panel.getByRole("button", { name: "Save details" }).click();
  await under(
    (await location.getAttribute("id"))!,
    "That is not a pair of coordinates or a maps address that shows them. It looks like 41.8240, -71.4128.",
  );
  await expect(location).toBeFocused();
});

test("a panel opened by its address gives the focus back to its row when it closes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const edit = page.getByRole("main").locator("[data-open]").first();
  await expect(edit).toBeVisible();
  // Named by the word it shows, then the job.
  await expect(edit).toHaveAccessibleName(/^Edit \w/);
  const id = await edit.getAttribute("data-open");
  await page.goto(`/jobs?job=${id}`);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-open="${id}"]`)).toBeFocused();
  // The search button's name begins with the word it shows.
  await expect(
    page.locator("header").getByRole("button", { name: /^Search/ }),
  ).toBeVisible();
});

test("a day that closes gives the keyboard back to its own cell, wherever it was opened from, and to the row that took its place once it is gone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const close = panel.getByRole("button", { name: "Close" });
  // Elena clocked in on last week's Saturday and never out, which Today asks about.
  const saturday = companyDay(lastMonday() + 5);
  await page.goto("/hours?range=last");
  await main
    .getByRole("row")
    .filter({ hasText: "Elena Petrov" })
    .locator(`td[data-key="${saturday.iso}"]`)
    .getByRole("button")
    .click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel
    .locator("#missing-job")
    .selectOption({ label: "Whitmore exterior repaint" });
  await panel.locator("#missing-start").fill(`${saturday.iso}T13:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();

  // The day opened from Today: what was pressed went with that page.
  await page.goto("/today");
  await main
    .getByRole("link", { name: "Correct Elena Petrov's time in Hours" })
    .press("Enter");
  await expect(panel.getByRole("heading", { name: "Elena Petrov" })).toBeVisible();
  await expect(headOf(panel)).toContainText(saturday.weekDay);
  await expect(panel.getByLabel("Clock out", { exact: true })).toBeFocused();
  await close.press("Enter");
  await expect(
    main
      .getByRole("row")
      .filter({ hasText: "Elena Petrov" })
      .locator(`td[data-key="${saturday.iso}"]`)
      .getByRole("button"),
  ).toBeFocused();

  // The line that opened the day goes when its clock-out is written: the day has a row of
  // its own by then.
  await page.goto(
    `/hours?range=dates&from=${companyDay(lastMonday()).iso}&to=${companyDay(lastMonday() + 13).iso}`,
  );
  const line = main
    .getByRole("region", { name: "Still on the clock" })
    .getByRole("button", { name: /^Elena Petrov / });
  await line.press("Enter");
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Add an entry" }).click();
  await panel.getByLabel("Entry 1 time").fill(`${saturday.iso}T14:00`);
  await panel.getByRole("button", { name: "Save correction" }).click();
  await expect(line).toHaveCount(0);
  await close.press("Enter");
  const row = main.getByRole("row").filter({ hasText: saturday.weekDay });
  const held = row.filter({ hasText: "1.00" });
  await expect(held.getByRole("button")).toBeFocused();
  await expect(held).toBeInViewport();

  // With the mouse, far down the list: the row goes with the time it held, and the page
  // stays where it is.
  await held.getByRole("button").click();
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Void this time" }).click();
  await panel
    .getByRole("group", { name: "Void this time" })
    .getByRole("button", { name: "Void this time" })
    .click();
  await expect(held).toHaveCount(0);
  const at = () => page.evaluate(() => window.scrollY);
  const before = await at();
  expect(before).toBeGreaterThan(200);
  await close.click();
  await expect(main.locator("tbody tr[data-row] :focus")).toHaveCount(1);
  expect(await at()).toBe(before);
});

test("Hours: what holds the focus and goes with the figures leaves it on the page's heading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { level: 1 });
  const panel = page.getByRole("dialog");
  const close = panel.getByRole("button", { name: "Close" });
  // Omar is on the clock since last week's Sunday.
  const sunday = companyDay(lastMonday() + 6);
  await page.goto("/hours?range=last");
  const row = main.getByRole("row").filter({ hasText: "Omar Haddad" });
  const id = (await row.getAttribute("data-row")) ?? "";
  await row.locator(`td[data-key="${sunday.iso}"]`).getByRole("button").click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel
    .locator("#missing-job")
    .selectOption({ label: "Whitmore exterior repaint" });
  await panel.locator("#missing-start").fill(`${sunday.iso}T09:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();
  await close.click();
  await expect(panel).toBeHidden();

  // The clock-out is sent and the day closed before the answer: the line that opened it has
  // the focus back, and goes when the answer comes.
  const line = main
    .getByRole("region", { name: "Still on the clock" })
    .getByRole("button", { name: /^Omar Haddad / });
  await line.press("Enter");
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Add an entry" }).click();
  await panel.getByLabel("Entry 1 time").fill(`${sunday.iso}T10:00`);
  let answer: () => void = () => undefined;
  let sent = false;
  await page.route("**/api/trpc/**labor.correct**", async (route) => {
    await new Promise<void>((done) => {
      answer = done;
      sent = true;
    });
    await route.continue();
  });
  await panel.getByRole("button", { name: "Save correction" }).press("Enter");
  await expect.poll(() => sent).toBe(true);
  await close.press("Enter");
  await expect(line).toBeFocused();
  answer();
  await expect(line).toHaveCount(0);
  await expect(heading).toBeFocused();
  // The heading is no control, so J starts the table from there as it does from the page.
  await page.keyboard.press("j");
  await expect(
    main.getByRole("table").locator("tbody :is(a, button)").first(),
  ).toBeFocused();

  // One person's hours, then everyone's: the button that asked for them goes.
  await page.goto(`/hours?range=last&person=${id}`);
  await main.getByRole("button", { name: "Show everyone" }).press("Enter");
  await expect(main.getByText("Only Omar Haddad.")).toHaveCount(0);
  await expect(heading).toBeFocused();
});

test("at phone width: Correct brings its form into view, Settings holds its room, rows and the header keep their lines", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, ADMIN);

  // Correct, in a day's panel: the form in view with the focus in its first field.
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const panel = page.getByRole("dialog");
  await panel
    .getByRole("button", { name: /^Correct/ })
    .first()
    .click();
  const first = panel.locator('form[id^="correct-"]').locator("input, select").first();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  await page.keyboard.press("Escape");

  // Settings: Me stays where it first stood while Company and Time clock arrive above it, but
  // for the line of what an invoice would go out without, where there is one.
  await page.route("**/api/trpc/**company.get**", async (route) => {
    await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await page.goto("/settings");
  const me = page.locator("#settings-me");
  await expect(me).toBeVisible();
  const before = (await me.boundingBox())?.y ?? 0;
  await expect(page.getByRole("button", { name: "Save company" })).toBeVisible({
    timeout: 15_000,
  });
  const after = (await me.boundingBox())?.y ?? 0;
  expect(Math.abs(after - before)).toBeLessThan(80);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // The header keeps the person's first name, whole.
  const name = page.locator("header summary");
  await expect(name).toBeVisible();
  expect((await name.innerText()).trim()).not.toContain(" ");
  expect((await name.boundingBox())?.width ?? 0).toBeGreaterThan(40);

  // A name's target is its whole line, up to its status; a row's Edit is under it, a target
  // tall.
  await page.goto("/customers");
  const row = page.getByRole("main").locator("tbody tr").first();
  const open = row.locator("td").first().getByRole("button");
  const rowBox = (await row.boundingBox())!;
  const openBox = (await open.boundingBox())!;
  const status = (await row.locator('td[data-key="status"]').boundingBox())!;
  expect(openBox.x - rowBox.x).toBe(16);
  expect(status.x - openBox.x - openBox.width).toBe(8);
  expect(openBox.height).toBeGreaterThanOrEqual(48);
  await page.goto("/jobs");
  const job = page.getByRole("main").locator("tbody tr").first();
  const editBox = (await job.locator("[data-open]").boundingBox())!;
  const nameBox = (await job.locator("td").first().boundingBox())!;
  expect(editBox.height).toBeGreaterThanOrEqual(48);
  expect(editBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
});

test("a press anywhere in a list's row opens what its name opens, and its links, its Edit and a selected number keep their own", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page);
  const main = page.getByRole("main");
  const row = main.locator("tbody tr[data-row]").first();
  const dialog = page.getByRole("dialog");
  // The arrow at the row's end: words of nothing, over the last cell.
  const arrow = async () => {
    const box = (await row.boundingBox())!;
    return [box.x + box.width - 28, box.y + box.height / 2] as const;
  };
  const list = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(row).toBeVisible();
    await expect(row).toHaveCSS("cursor", "pointer");
  };
  const grounds = () =>
    row
      .locator("> td")
      .evaluateAll((cells) => cells.map((c) => getComputedStyle(c).backgroundColor));
  const pressed = "rgb(217, 220, 227)";

  for (const path of ["/customers", "/people"]) {
    await list(path);
    // The whole row answers in the first frame, then opens.
    await page.mouse.move(...(await arrow()));
    await page.mouse.down();
    expect(new Set(await grounds())).toEqual(new Set([pressed]));
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect(row).toHaveAttribute("aria-current", "true");
  }
  for (const path of ["/jobs", "/invoices"]) {
    await list(path);
    const to = await row.locator("td:first-child a").getAttribute("href");
    await page.mouse.click(...(await arrow()));
    await expect(page).toHaveURL(new RegExp(`${to}$`));
  }

  // A job's Edit is its own, on its own ground; an invoice's job goes to the job.
  await list("/jobs");
  const edit = row.getByRole("button", { name: /^Edit/ });
  await edit.hover();
  await page.mouse.down();
  expect((await grounds()).filter((ground) => ground === pressed)).toHaveLength(1);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/jobs\?/);
  await list("/invoices");
  const job = row.locator('td[data-key="job"] a');
  const itsJob = await job.getAttribute("href");
  await job.click();
  await expect(page).toHaveURL(new RegExp(`${itsJob}$`));

  // A number selected to be copied opens nothing, nor does a press with a key held or with
  // the middle button.
  await list("/people");
  const number = main
    .locator('tbody td[data-key="phone"] span')
    .filter({ hasText: /\d/ })
    .first();
  const box = (await number.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => String(getSelection()))).toMatch(/\d{3}/);
  await page.evaluate(() => getSelection()?.removeAllRanges());
  const role = row.locator('td[data-key="role"]');
  await role.click({ modifiers: ["Control"] });
  await role.click({ button: "middle" });
  await page.waitForTimeout(300);
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/people$/);
});

test("at 1280 every row of the office's lists is one row high, in both languages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const tall: string[] = [];
  for (const lang of ["en", "es"]) {
    await page
      .context()
      .addCookies([
        { name: "trader_lang", value: lang, url: new URL(page.url()).origin },
      ]);
    for (const path of ["/jobs?status=all", "/customers", "/people", "/invoices"]) {
      await page.goto(path);
      const table = page.getByRole("main").getByRole("table").first();
      // The screen's own heading, then what it read: a list with nothing in it has no
      // table to measure.
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      if ((await table.count()) === 0) continue;
      // The table keeps to its column: nothing in it asks for more width than it has.
      const [wide, room] = await table.evaluate((t) => {
        const box = t.parentElement!;
        const style = getComputedStyle(box);
        const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        return [
          Math.round(t.getBoundingClientRect().width),
          Math.round(box.clientWidth - pad),
        ];
      });
      if (wide! > room! + 1)
        tall.push(`${lang} ${path}: the table is ${wide} px in a column of ${room}`);
      const heights = await table
        .locator("tbody tr")
        .evaluateAll((rows) =>
          rows.map((r) => Math.round(r.getBoundingClientRect().height)),
        );
      // A row of one line, its hairline counted.
      heights.forEach((h, i) => {
        if (h > 48) tall.push(`${lang} ${path}: row ${i + 1} is ${h} px`);
      });
    }
  }
  expect(tall).toEqual([]);
});

// Forty rows in the page's list: its own, copied on the page alone.
async function forty(page: Page): Promise<Locator> {
  const table = page.getByRole("main").getByRole("table").first();
  await table.evaluate((t) => {
    const body = t.querySelector("tbody")!;
    const own = [...body.children];
    for (let n = own.length; n < 40; n++)
      body.append(own[n % own.length]!.cloneNode(true));
  });
  return table;
}

test("in a long list the columns' names lie over the rows, and never over the one the keyboard is on", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signIn(page, ADMIN);
  const table = page.getByRole("main").getByRole("table").first();
  const openers = table.locator("tbody tr td:first-child :is(a, button)");
  // What has the focus stands in a row, whole: clear of the names over it, and above the
  // window's foot.
  const clear = () =>
    table.evaluate((t) => {
      const row = document.activeElement!.closest("tbody tr");
      if (row === null) return "the focus is in no row";
      const { top, bottom } = row.getBoundingClientRect();
      const names = t.querySelector("thead th")!.getBoundingClientRect().bottom;
      const hidden = Math.max(names - top, bottom - innerHeight);
      return hidden > 0.5 ? `${Math.round(hidden)} px of the row are out of sight` : "";
    });
  for (const [path, width, height] of [
    ["/jobs?status=all", 768, 1024],
    ["/jobs?status=all", 1280, 800],
    ["/customers", 768, 1024],
    ["/people", 1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await forty(page);
    const at = `${path} at ${width}`;
    const hidden: string[] = [];
    const press = async (key: string, times: number) => {
      for (let n = 1; n <= times; n++) {
        await page.keyboard.press(key);
        const fault = await clear();
        if (fault !== "") hidden.push(`${key}, press ${n}: ${fault}`);
      }
    };
    // Up from the last row and down again, a row at a time; then a stop at a time, both ways.
    await openers.last().focus();
    await press("k", 39);
    await expect(openers.first()).toBeFocused();
    // The ring is the row's: the link has the focus, and its whole row the edge.
    expect(
      await openers.first().evaluate((a) => {
        const of = (e: Element) => getComputedStyle(e);
        const row = of(a.closest("tr")!);
        return [of(a).outlineStyle, row.outlineStyle, row.outlineWidth];
      }),
    ).toEqual(["none", "solid", "2px"]);
    await press("j", 39);
    await expect(openers.last()).toBeFocused();
    await press("Shift+Tab", 30);
    await openers.first().focus();
    await press("Tab", 30);
    expect([at, hidden]).toEqual([at, []]);
  }

  // People's rows on their way under the names: at the last one's place it is what shows.
  const shows: boolean[] = [];
  for (const y of [300, 313, 326]) {
    shows.push(
      await table.evaluate((t, to) => {
        window.scrollTo(0, to);
        const name = [...t.querySelectorAll("thead th")].at(-1)!;
        const box = name.getBoundingClientRect();
        const at = [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
        return name.contains(document.elementFromPoint(...at));
      }, y),
    );
  }
  expect(shows).toEqual([true, true, true]);
});

// The keyboard's ring round a stop, once it has the focus: whether its columns' names cover it,
// the words of another line it touches, and where its own words stand.
const ringed = (stop: Locator) =>
  stop.evaluate((e) => {
    const lines = (of: Node) => {
      const range = document.createRange();
      range.selectNodeContents(of);
      return [...range.getClientRects()].filter((line) => line.width > 2);
    };
    const { outlineOffset, outlineStyle, outlineWidth } = getComputedStyle(e);
    const out = parseFloat(outlineOffset) + parseFloat(outlineWidth);
    const box = e.getBoundingClientRect();
    const own = lines(e);
    const names = e.closest("table")?.tHead?.getBoundingClientRect().bottom ?? 0;
    const touched: string[] = [];
    const words = document.createTreeWalker(
      e.closest("dialog, main")!,
      NodeFilter.SHOW_TEXT,
    );
    while (words.nextNode()) {
      const text = words.currentNode;
      const at = text.parentElement!;
      if (e.contains(at) || at.closest(".visually-hidden") || !at.checkVisibility())
        continue;
      // A letter's own height, less than its line's.
      const half = parseFloat(getComputedStyle(at).fontSize) * 0.36;
      for (const line of lines(text)) {
        const middle = (line.top + line.bottom) / 2;
        const besideIt = own.some((o) => o.top < middle && middle < o.bottom);
        const across = line.left < box.right + out && line.right > box.left - out;
        const down = middle - half < box.bottom + out && middle + half > box.top - out;
        if (!besideIt && across && down) touched.push(text.textContent!);
      }
    }
    return {
      drawn: outlineStyle !== "none",
      covered: box.top - out < names - 0.5,
      touched,
      stands: own.map(({ left, top }) => [Math.round(left), Math.round(top)]).join(" "),
    };
  });

test("the keyboard's ring is whole in a list's first row, touches no other line's words, and moves nothing", async ({
  browser,
  baseURL,
}) => {
  const page = await signedIn(browser, baseURL!, "busy", "en", {
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  const row = "main tbody tr";
  const stops: [width: number, path: string, stop: string][] = [
    [1280, "/jobs?status=all", `${row} td:nth-child(2) a`],
    [1280, "/jobs?status=all", `${row} td button`],
    [1280, "/hours", `${row} td:nth-child(2) button`],
    [1280, "/today", "main a:has-text('$')"],
    [1280, `/jobs/${JOB.elm}`, "main a[href^='/customers']"],
    [1280, `/schedule?shift=${SHIFT.rosa}`, "dialog a:text-is('Open the job page')"],
    // The customer over the job, in one cell.
    [768, "/invoices", `${row} td:nth-child(2) a`],
    [768, "/invoices", `${row} td:nth-child(2) div a`],
    [390, "/today", "main a:has-text('$')"],
    [390, `/jobs/${JOB.elm}`, "main a[href^='/customers']"],
  ];
  const faults: string[] = [];
  for (const [width, path, selector] of stops) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const stop = page.locator(selector).filter({ visible: true }).first();
    const before = await ringed(stop);
    // By the keyboard: a ring is drawn after a key, not after a press.
    await page.keyboard.press("Shift");
    await stop.focus();
    const ring = await ringed(stop);
    const at = `${width} ${path} ${selector}`;
    if (!ring.drawn) faults.push(`${at}: no ring`);
    if (ring.covered) faults.push(`${at}: under the columns' names`);
    if (ring.touched.length > 0) faults.push(`${at}: through ${ring.touched.join(", ")}`);
    if (ring.stands !== before.stands)
      faults.push(`${at}: from ${before.stands} to ${ring.stands}`);
  }
  expect(faults).toEqual([]);
  await page.context().close();
});

// The page's own lists, and every page of the office: its menu's screens, then a job's own
// page, a draft's and an issued invoice's.
const LISTS = ["/jobs?status=all", "/customers", "/invoices", "/people"] as const;
async function everyPage(page: Page): Promise<string[]> {
  await newDraft(page);
  await addLine(page, "Trim");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  await expect(page.getByText(/^Issued as invoice \d+\.$/)).toBeVisible();
  const issued = new URL(page.url()).pathname;
  const draft = new URL(await newDraft(page)).pathname;
  await addLine(page, "Exterior walls, two coats of paint");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.goto("/jobs?status=all");
  const job = page.getByRole("main").locator('a[href^="/jobs/"]').first();
  return [
    ...SCREENS.map((path) => (path === "/jobs" ? "/jobs?status=all" : path)),
    (await job.getAttribute("href"))!,
    draft,
    issued,
  ];
}

// A window made another size, and the page drawn for it.
async function resized(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

test("the navy band has two heights from 768 px up, and nothing under it moves when what it waits for comes", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const [job, , issued] = (await everyPage(page)).slice(-3);
  // Each page, the page it is reached from within the office, the link there, and its height:
  // one more line where a way back stands over the title.
  const nav = (path: string) => `nav a[href="${path}"]`;
  const pages: [path: string, from: string, link: string, height: number][] = [
    ["/today", "/settings", nav("/today"), 133],
    ["/schedule", "/settings", nav("/schedule"), 133],
    ["/hours", "/settings", nav("/hours"), 133],
    ["/invoices", "/settings", nav("/invoices"), 133],
    ["/people", "/settings", nav("/people"), 133],
    ["/settings", "/today", 'header details a[href="/settings"]', 133],
    ["/jobs", "/settings", nav("/jobs"), 133],
    ["/customers", "/jobs", 'main a[href="/customers"]', 133],
    [job!, "/jobs?status=all", `main a[href="${job}"]`, 161],
    [issued!, "/invoices", `main a[href="${issued}"]`, 161],
  ];
  // The band's foot, the strip's place, and where the list starts: its placeholder, then
  // the list.
  const drawn = async () => {
    const seen: Record<number, (number | null)[]> = {};
    for (const width of [768, 1024, 1280]) {
      await resized(page, width, 900);
      seen[width] = await page.evaluate(() => {
        const top = (e: Element | null) =>
          e === null ? null : Math.round(e.getBoundingClientRect().top + scrollY);
        const band = document.querySelector("main [data-navy]")!;
        const strip = document.querySelector("main > [data-strip]");
        // The placeholder is told from a note by its name. Today's cards and a record's
        // parts are no list under the head.
        const listed = strip !== null || location.pathname === "/hours";
        const list = document.querySelector(
          'main [role="status"][aria-label], main table',
        );
        return [
          Math.round(band.getBoundingClientRect().bottom + scrollY),
          top(strip),
          top(listed ? list : null),
        ];
      });
    }
    return seen;
  };
  const wrong: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const [path, from, link, height] of pages) {
      await page.goto(from);
      await page.waitForLoadState("networkidle");
      const way = page.locator(link).first();
      await way.waitFor({ state: "attached" });
      let answer: () => void = () => undefined;
      const answered = new Promise<void>((done) => (answer = done));
      await page.route("**/api/trpc/**", async (route) => {
        await answered;
        // The invoices' figures as a busy company has them, one in two currencies.
        const response = await route.fetch();
        const body = (await response.text())
          .replace('"overdue":[]', '"overdue":[{"currency":"USD","cents":1234567}]')
          .replace(
            '"paidThisMonth":[]',
            '"paidThisMonth":[{"currency":"EUR","cents":50000},{"currency":"USD","cents":1234567}]',
          );
        await route.fulfill({ response, body });
      });
      await way.dispatchEvent("click");
      await page.waitForURL((url) => url.pathname === path);
      await page.waitForTimeout(300);
      const before = await drawn();
      answer();
      await page.unrouteAll({ behavior: "wait" });
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (path === "/invoices")
        await expect(page.locator("main [data-navy] p")).toHaveText([
          lang === "en" ? /^Owed\$[\d,.]+$/ : /^Por cobrar\$[\d,.]+$/,
          lang === "en" ? "Overdue$12,345.67" : "Vencido$12,345.67",
          lang === "en"
            ? "Paid this month€500.00$12,345.67"
            : "Cobrado este mesEUR 500.00$12,345.67",
        ]);
      const after = await drawn();
      for (const [width, [foot]] of [
        ...Object.entries(before),
        ...Object.entries(after),
      ]) {
        if (foot !== height)
          wrong.push(`${lang} ${path} at ${width}: the band is ${foot} px high`);
      }
      // What stood there stands there still; a job's own buttons come with the job.
      for (const [width, places] of Object.entries(before)) {
        const then = after[Number(width)]!;
        if (places.some((place, i) => place !== null && place !== then[i]))
          wrong.push(`${lang} ${path} at ${width}: ${places} became ${then}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});

test("over a long list the header, the filters and the columns' names stay, one right under the other, and in a low window none does", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await everyPage(page);
  // Where the three stand, and whether a row shows between them or through them.
  const stand = () =>
    page.evaluate(() => {
      const box = (e: Element | null) => e?.getBoundingClientRect();
      const header = box(document.querySelector("header"))!;
      const strip = box(document.querySelector("main > [data-strip]"));
      const names = [...document.querySelectorAll("main thead th")]
        .map((th) => th.getBoundingClientRect())
        .filter((r) => r.width > 0);
      const foot = names[0]!.bottom;
      const through: string[] = [];
      for (let y = 0; y < foot; y++)
        for (const part of [0.05, 0.2, 0.4, 0.6, 0.8, 0.95]) {
          const x = Math.round(innerWidth * part);
          if (document.elementFromPoint(x, y)?.closest("tbody"))
            through.push(`${x},${y}`);
        }
      return {
        header: [header.top, header.bottom],
        strip: strip === undefined ? null : [strip.top, strip.bottom],
        names: [...new Set(names.map((r) => `${r.top} to ${r.bottom}`))],
        through,
      };
    });
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const [width, height] of [
      [1280, 800],
      [768, 1024],
    ] as const) {
      for (const path of LISTS) {
        await resized(page, width, height);
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await forty(page);
        await page.evaluate(() => window.scrollTo(0, 300));
        const at = `${lang} ${path} at ${width}`;
        expect([at, await stand()]).toEqual([
          at,
          { header: [0, 57], strip: [57, 117], names: ["117 to 157"], through: [] },
        ]);
        // A low window: every one of them has gone up with the page.
        await resized(page, width, 479);
        await page.evaluate(() => window.scrollTo(0, 400));
        const low = await stand();
        expect([at, low.header[1]! <= 0, low.strip![1]! <= 0]).toEqual([at, true, true]);
        expect(
          await page.evaluate(
            () =>
              document.querySelector("main thead th")!.getBoundingClientRect().bottom <=
              0,
          ),
          `${at}, 479 high: the names went with the page`,
        ).toBe(true);
      }
    }
  }
  // Schedule's days stand under its row of controls, which in Spanish has a line more: the
  // jobs with no location. Hours' stand under its row.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/schedule");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 400));
  const week = await stand();
  expect([week.header, week.strip?.[0], week.through]).toEqual([[0, 57], 57, []]);
  expect(week.names[0]).toMatch(new RegExp(`^${week.strip![1]} to `));
  await page.goto("/hours?range=last");
  await page.waitForLoadState("networkidle");
  await forty(page);
  await page.evaluate(() => window.scrollTo(0, 500));
  expect(await stand()).toEqual({
    header: [0, 57],
    strip: [57, 117],
    names: ["117 to 157"],
    through: [],
  });
});

test("no page of the office scrolls sideways at any width, in both languages", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const paths = [...(await everyPage(page)), "/hours?range=last"];
  const over: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const path of paths) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      for (const width of [
        320, 390, 600, 700, 768, 784, 820, 860, 900, 940, 1024, 1200, 1280,
      ]) {
        await resized(page, width, 900);
        const by = await page.evaluate(
          () =>
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        if (by > 0) over.push(`${lang} ${path} at ${width}: ${by} px`);
      }
    }
  }
  expect(over).toEqual([]);
});

// A phone's width in this engine and in Safari's, each signed in as the admin. Safari's is
// asked only where it is installed; where it is not, the test says so of itself.
async function onPhones(
  browser: Browser,
  baseURL: string,
  look: (page: Page, engine: string) => Promise<void>,
): Promise<void> {
  const engines: [string, () => Promise<Browser>][] = [
    ["Chromium", () => Promise.resolve(browser)],
  ];
  if (existsSync(webkit.executablePath()))
    engines.push(["WebKit", () => webkit.launch()]);
  else
    test.info().annotations.push({
      type: "not run",
      description: "WebKit is not installed here",
    });
  for (const [engine, open] of engines) {
    const opened = await open();
    const page = await signedIn(opened, baseURL, "admin", "en", {
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      await look(page, engine);
    } finally {
      await page.context().close();
      if (opened !== browser) await opened.close();
    }
  }
}
// The bar at the window's foot, and the page's main button in it.
const FOOT = "[data-foot]";

// The failure: the bar is carried to its place as the page wakes, and a press that had come
// first lost its button from under it.
test("on a phone a press on the main button that comes before the page is awake is taken", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    await page.goto("/invoices");
    await page.waitForLoadState("networkidle");
    // Come again, its scripts wait until the button is held down.
    let wake = () => {};
    const down = new Promise<void>((done) => (wake = done));
    await page.route(/\/_next\/static\/.+\.js/, async (route) => {
      await down;
      await route.continue();
    });
    await page.reload({ waitUntil: "commit" });
    const act = page.getByRole("button", { name: "New invoice" });
    const { x, y, width, height } = (await act.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    wake();
    await expect
      .poll(
        () =>
          act.evaluate((button) =>
            Object.keys(button).some((key) => key.startsWith("__reactProps")),
          ),
        { message: `${engine}: awake`, timeout: 60_000 },
      )
      .toBe(true);
    await page.mouse.up();
    await expect(page.getByRole("dialog", { name: "New invoice" }), engine).toBeVisible();
    await expect(page.locator(FOOT).getByText("New invoice"), engine).toHaveCount(1);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});

test("below 768 px the main button stands once, in a bar at the window's foot, at the page's top and at a long list's end, and no row the keyboard is on is under it", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(600_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    if (engine === "Chromium") {
      await page.setViewportSize({ width: 1280, height: 900 });
      await everyPage(page);
    }
    for (const [width, lang] of [
      [390, "en"],
      [320, "es"],
    ] as const) {
      await inLanguage(page, lang);
      for (const path of ["/schedule", ...LISTS]) {
        await resized(page, width, 844);
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const at = `${engine} ${lang} ${path} at ${width}`;
        const bar = page.locator(FOOT);
        // Schedule's other, Copy week, is a quiet one of the page's own.
        const button = page
          .getByRole("main")
          .locator('button[data-opens]:not([data-opens="copy"])');
        await expect(button, at).toHaveCount(1);
        await expect(bar.locator("button"), at).toHaveCount(1);
        const stands = async (when: string) => {
          const seen = await bar.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const own = el.querySelector("button")!.getBoundingClientRect();
            const main = document.querySelector("main")!;
            const over = document.elementFromPoint(
              own.x + own.width / 2,
              own.y + own.height / 2,
            );
            return {
              bar: [box.left, Math.round(box.top), box.width, Math.round(box.bottom)],
              button: [own.left, Math.round(own.top), own.width, own.height],
              pressed: el.contains(over),
              last: main.lastElementChild === el,
            };
          });
          expect([at, when, seen]).toEqual([
            at,
            when,
            {
              bar: [0, 844 - 81, width, 844],
              button: [16, 844 - 68, width - 32, 56],
              pressed: true,
              last: true,
            },
          ]);
        };
        await stands("at its top");
        if (path !== "/schedule") {
          const table = await forty(page);
          await stands("over a long list");
          // The keyboard on the last row, on its last control, then back up on its name.
          const row = table.locator("tbody tr").last();
          for (const stop of [
            row.locator("a, button").filter({ visible: true }).last(),
            row.locator("td:first-child :is(a, button)"),
          ]) {
            // The focus on nothing first: a row without an Edit has one control for both.
            await page.evaluate(() => {
              (document.activeElement as HTMLElement).blur();
              window.scrollTo(0, 0);
            });
            await page.keyboard.press("Shift");
            await stop.focus();
            const [name, foot] = [
              (await stop.boundingBox())!,
              (await bar.boundingBox())!,
            ];
            expect(name.y + name.height, `${at}: the last row`).toBeLessThanOrEqual(
              foot.y,
            );
          }
        }
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await stands("at its end");
        // The page's last line stands clear of the bar and of what fades over it.
        const clear = await bar.evaluate((el) => {
          const before = [...el.parentElement!.children].filter(
            (c) => c !== el && c.getClientRects().length > 0,
          );
          const ends = Math.max(...before.map((c) => c.getBoundingClientRect().bottom));
          return el.getBoundingClientRect().top - ends;
        });
        expect(clear, `${at}: the page's end`).toBeGreaterThanOrEqual(20);
      }
    }
  });
});

test("the bar at a phone's foot: a message stands over it, a low window pins nothing, and the main button keeps the focus as the window crosses 768 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const day = freeDay(17);
  await page.goto(`/schedule?week=${day.iso}`);
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Person").selectOption({ index: 1 });
  await form.getByLabel("Job", { exact: true }).selectOption({ index: 1 });
  await form.getByRole("checkbox", { name: day.weekDay, exact: true }).check();
  await form.getByRole("button", { name: "Add 1 shift" }).click();
  const bar = page.locator(FOOT);
  const undo = page.locator("[data-toast]").getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await expect(form).toBeHidden();
  const said = (await page.locator("[data-toast]").boundingBox())!;
  expect(said.y + said.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
  expect(await uncovered(undo)).toBe(true);

  // Focused in the bar, it is the same button in the row of filters, and the same again.
  await page.goto("/jobs?status=all");
  await page.waitForLoadState("networkidle");
  const add = page.getByRole("button", { name: "Add job", exact: true });
  await add.focus();
  await expect(bar.getByRole("button", { name: "Add job" })).toBeFocused();
  await resized(page, 1280, 844);
  await expect(page.locator("main > [data-strip]").getByText("Add job")).toBeFocused();
  await expect(bar).toBeHidden();
  await resized(page, 390, 844);
  await expect(bar.getByRole("button", { name: "Add job" })).toBeFocused();

  // 400 px high: the header, the filters and the bar all go with the page.
  await resized(page, 390, 400);
  await page.goto("/jobs?status=all");
  await page.waitForLoadState("networkidle");
  await forty(page);
  expect((await bar.boundingBox())!.y).toBeGreaterThan(400);
  await page.evaluate(() => window.scrollTo(0, 600));
  const pinned = await page.evaluate(() =>
    ["header", "main > [data-strip]", "[data-foot]"].filter((at) => {
      const { top, bottom } = document.querySelector(at)!.getBoundingClientRect();
      return bottom > 0 && top < innerHeight;
    }),
  );
  expect(pinned).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(add).toBeInViewport({ ratio: 1 });
});

test("the bar at a phone's foot holds two buttons with a total and a refusal over them, whole, under 245 px at 320 px in Spanish", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await signIn(page, ADMIN);
  await inSpanish(page);
  await page.goto("/customers");
  await page.waitForLoadState("networkidle");
  // What an invoice's page puts there: its total, why it was refused, and two acts.
  const measured = (words: [string, string]) =>
    page.locator(FOOT).evaluate(async (foot, [first, second]) => {
      const held = foot.firstElementChild!;
      const button = held.querySelector("button")!;
      button.textContent = first;
      held.querySelectorAll("p, button + button").forEach((el) => el.remove());
      const other = button.cloneNode() as HTMLButtonElement;
      other.textContent = second;
      button.after(other);
      for (const said of [
        "Total $1,527.50",
        "Esta factura no se emitió. Agrega una línea con un monto antes de emitirla.",
      ]) {
        const line = document.createElement("p");
        line.className = "secondary";
        line.textContent = said;
        button.before(line);
      }
      // As it is drawn: its new height is told before the frame after it.
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const box = (el: Element) => el.getBoundingClientRect();
      return {
        tall: box(foot).height,
        foot: Math.round(box(foot).bottom),
        tops: new Set([...held.querySelectorAll("button")].map((b) => box(b).top)).size,
        cut: [...held.children].filter(
          (el) => el.scrollWidth > el.clientWidth + 1 || box(el).right > 304.5,
        ).length,
      };
    }, words);
  const long = await measured(["Emitir la factura", "Guardar el borrador"]);
  expect(long.tall).toBeLessThan(245);
  expect(long).toMatchObject({ foot: 844, tops: 2, cut: 0 });
  // Two short ones share a row.
  expect(await measured(["Enviar", "Anotar un pago"])).toMatchObject({
    foot: 844,
    tops: 1,
    cut: 0,
  });
});

test("a list is a table from 768 px, no wider than its column, and rows in one card at 390; eleven of its rows are in view at 1280 by 800, and nine of Hours' week", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  await everyPage(page);
  // How many rows stand whole over the window's foot, the page at its top.
  const whole = (table: Locator) =>
    table
      .locator("tbody tr")
      .evaluateAll(
        (rows) =>
          rows.filter((r) => r.getBoundingClientRect().bottom <= innerHeight).length,
      );
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const path of LISTS) {
      await resized(page, 1280, 800);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const table = await forty(page);
      const at = `${lang} ${path}`;
      expect(await whole(table), `${at}: rows in view`).toBeGreaterThanOrEqual(11);
      await resized(page, 1280, 680);
      expect(await whole(table), `${at}, 680 high`).toBeGreaterThanOrEqual(8);
      const shape = () =>
        table.evaluate((t) => {
          const page = getComputedStyle(t.closest("main")!);
          const room =
            t.closest("main")!.clientWidth -
            parseFloat(page.paddingLeft) -
            parseFloat(page.paddingRight);
          return {
            table: getComputedStyle(t).display,
            row: getComputedStyle(t.querySelector("tbody tr")!).display,
            within: t.getBoundingClientRect().width <= room + 0.5,
          };
        });
      await resized(page, 768, 1024);
      expect([at, await shape()]).toEqual([
        at,
        { table: "table", row: "table-row", within: true },
      ]);
      await resized(page, 390, 844);
      expect([at, await shape()]).toEqual([
        at,
        { table: "block", row: "grid", within: true },
      ]);
    }
    await resized(page, 1280, 800);
    await page.goto("/hours");
    await page.waitForLoadState("networkidle");
    const week = await forty(page);
    expect(await whole(week), `${lang} /hours: people in view`).toBeGreaterThanOrEqual(9);
    await resized(page, 1280, 680);
    expect(await whole(week), `${lang} /hours, 680 high`).toBeGreaterThanOrEqual(7);
  }
});

test("on a phone a list's rows are one card: nothing to press is under 48 px or over another, the arrow is at the row's middle, and Tab goes down the rows as they are read", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(300_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    if (engine === "Chromium") {
      await page.setViewportSize({ width: 1280, height: 900 });
      await everyPage(page);
    }
    await page.goto("/jobs");
    const job = await page
      .getByRole("main")
      .locator("tbody td:first-child a")
      .first()
      .getAttribute("href");
    for (const lang of ["en", "es"] as const) {
      await inLanguage(page, lang);
      for (const path of [...LISTS, job!]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        for (const width of [390, 320]) {
          await resized(page, width, 844);
          const faults = await page
            .getByRole("main")
            .locator("table")
            .evaluateAll((tables) => {
              const root = document.documentElement;
              const found: string[] = [];
              if (root.scrollWidth > root.clientWidth)
                found.push(`runs ${root.scrollWidth - root.clientWidth} px sideways`);
              for (const table of tables) {
                const card = table.querySelector("tbody")!;
                if (getComputedStyle(card).boxShadow === "none")
                  found.push("its rows are in no card");
                for (const row of table.querySelectorAll<HTMLTableRowElement>(
                  "tr[data-row]",
                )) {
                  const name = row.cells[0]!.textContent;
                  const at = row.getBoundingClientRect();
                  if (row.scrollWidth > row.clientWidth)
                    found.push(`${name}: a cell runs past its row`);
                  const presses = [...row.querySelectorAll("a, button")]
                    .filter((el) => el.getClientRects().length > 0)
                    .map((el) => ({
                      said: el.textContent,
                      box: el.getBoundingClientRect(),
                    }));
                  presses.forEach(({ said, box }, i) => {
                    if (box.width < 48 || box.height < 48)
                      found.push(`${said}: ${box.width} by ${box.height}`);
                    if (box.top < at.top - 0.5 || box.bottom > at.bottom + 0.5)
                      found.push(`${said}: out of its row`);
                    for (const { said: other, box: b } of presses.slice(i + 1))
                      if (
                        box.left < b.right &&
                        b.left < box.right &&
                        box.top < b.bottom - 0.5 &&
                        b.top < box.bottom - 0.5
                      )
                        found.push(`${said} and ${other} overlap`);
                  });
                  // The arrow: of a row whose name opens it, clear of every cell.
                  if (row.cells[0]!.querySelector("a, button") === null) continue;
                  const arrow = getComputedStyle(row, "::after");
                  if (Math.abs(parseFloat(arrow.top) - at.height / 2) > 1)
                    found.push(`${name}: its arrow is at ${arrow.top} of ${at.height}`);
                  const free = at.right - parseFloat(arrow.right) - 7;
                  for (const cell of row.cells)
                    if (cell.getBoundingClientRect().right > free)
                      found.push(`${name}: ${cell.dataset.key} is under the arrow`);
                }
              }
              return [...new Set(found)];
            });
          expect(faults, `${engine} ${lang} ${path} at ${width}`).toEqual([]);
        }
        await resized(page, 390, 844);
      }
    }

    // Down the rows: a job's name, then its customer and its Edit on the last line, then the
    // next job's name.
    await inLanguage(page, "en");
    await page.goto("/jobs");
    await page.waitForLoadState("networkidle");
    const rows = page.getByRole("main").locator("tbody tr[data-row]");
    await rows.first().locator("td:first-child a").focus();
    for (const at of [0, 1]) {
      await expect(rows.nth(at).locator("td:first-child a"), engine).toBeFocused();
      // Safari's Tab passes links by unless Option is held.
      const tab = engine === "WebKit" ? "Alt+Tab" : "Tab";
      await page.keyboard.press(tab);
      await expect(rows.nth(at).locator('[data-key="customer"] a'), engine).toBeFocused();
      await page.keyboard.press(tab);
      await expect(rows.nth(at).locator("[data-open]"), engine).toBeFocused();
      await page.keyboard.press(tab);
    }
  });
});

test("on a phone three jobs, four invoices and six people are in view, a fact a line, and a list's filters stand on one line or half on each", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const issued = new URL(await issuedInvoice(page)).pathname;
  const main = page.getByRole("main");
  const whole = async () => {
    const foot = (await page.locator(FOOT).boundingBox())!.y;
    return main
      .locator("tr[data-row]")
      .evaluateAll(
        (rows, foot) =>
          rows.filter((row) => row.getBoundingClientRect().bottom <= foot).length,
        foot,
      );
  };
  const middle = async (at: Locator) => {
    const { y, height } = (await at.boundingBox())!;
    return y + height / 2;
  };
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    await resized(page, 390, 844);
    await page.goto("/people");
    await page.waitForLoadState("networkidle");
    expect(await whole(), `${lang}: people in view`).toBeGreaterThanOrEqual(6);
    // What they are here and their number on one line, and the role on no other.
    const luis = main.getByRole("row").filter({ hasText: "Luis Herrera" });
    await expect(luis.locator('td[data-key="phone"]')).toHaveText(
      lang === "en" ? /Worker · \(401\) 555-0101$/ : /Trabajador · \(401\) 555-0101$/,
    );
    await expect(luis.locator('td[data-key="role"]')).toBeHidden();
    // Whoever has no number is still said to be what they are.
    await expect(
      main
        .getByRole("row")
        .filter({ hasText: "Dana Ortiz" })
        .locator('td[data-key="phone"]')
        .getByText(/^Admin/),
    ).toBeVisible();

    await page.goto("/customers");
    await page.waitForLoadState("networkidle");
    await expect(
      main.locator('td[data-key="jobs"]').getByText(lang === "en" ? "2 jobs" : "2 obras"),
    ).not.toHaveCount(0);

    await page.goto("/jobs");
    await page.waitForLoadState("networkidle");
    expect(await whole(), `${lang}: jobs in view`).toBeGreaterThanOrEqual(3);
    const job = main.getByRole("row").filter({ hasText: "Harbor View unit 4B" });
    const [week, toDate] = [
      job.getByText(lang === "en" ? /h this week$/ : /h esta semana$/).last(),
      job.getByText(lang === "en" ? /h to date$/ : /h hasta hoy$/).last(),
    ];
    expect(await middle(week), `${lang}: its hours`).toBe(await middle(toDate));
    expect(
      Math.abs(
        (await middle(job.locator('[data-key="customer"] a'))) -
          (await middle(job.locator("[data-open]"))),
      ),
      `${lang}: the last line`,
    ).toBeLessThanOrEqual(1);

    // Each row as tall as an issued one, the tallest there is: what is owed over its word at
    // the right, whose it is and what for, then the day it is due with Not sent on its line.
    await page.goto("/invoices?show=outstanding");
    await page.waitForLoadState("networkidle");
    await forty(page);
    expect(await whole(), `${lang}: invoices in view`).toBeGreaterThanOrEqual(4);
    const invoice = main
      .locator("tr", { has: page.locator(`a[href="${issued}"]`) })
      .first();
    const shown = async (key: string) =>
      (await invoice.locator(`td[data-key="${key}"]`).innerText()).replace(/\s+/g, " ");
    expect(await shown("balance")).toBe(lang === "en" ? "$500.00 owed" : "$500.00 saldo");
    expect(await shown("due")).toMatch(
      lang === "en" ? /^Due \w+ \d+, \d+ Not sent$/ : /^Vence el .+ Sin enviar$/,
    );
    await expect(invoice.locator('td[data-key="issued"]')).toBeHidden();
    await expect(invoice.locator("a").filter({ visible: true })).toHaveCount(1);
    const [name, state, due, unsent] = await Promise.all(
      [
        invoice.locator("td:first-child a"),
        invoice
          .locator('td[data-key="status"]')
          .getByText(lang === "en" ? "Issued" : "Emitida")
          .last(),
        invoice
          .locator('td[data-key="due"]')
          .getByText(lang === "en" ? /^Due / : /^Vence /)
          .last(),
        invoice
          .locator('td[data-key="due"]')
          .getByText(lang === "en" ? "Not sent" : "Sin enviar")
          .last(),
      ].map(middle),
    );
    expect(
      Math.abs(name! - state!),
      `${lang}: the status beside the number`,
    ).toBeLessThan(3);
    expect(
      Math.abs(due! - unsent!),
      `${lang}: Not sent on the due day's line`,
    ).toBeLessThan(3);
    // In the table each of the two marks stands level with its own words.
    await resized(page, 1280, 844);
    const level = await invoice.locator('td[data-key="status"]').evaluate((cell) =>
      [...cell.querySelectorAll("svg")]
        .filter((mark) => mark.getClientRects().length > 0)
        .map((mark) => {
          const words = document.createRange();
          words.selectNodeContents(mark.parentElement!);
          const [m, w] = [
            mark.getBoundingClientRect(),
            [...words.getClientRects()].at(-1)!,
          ];
          return Math.abs(m.top + m.height / 2 - (w.top + w.height / 2));
        }),
    );
    expect(level, `${lang}: the status and Not sent`).toHaveLength(2);
    expect(Math.max(...level), `${lang}: a mark beside its words`).toBeLessThan(2);
    // What is owed begins on the number's line, and neither covers the status, also where the
    // status goes under the number.
    for (const width of [390, 320]) {
      await resized(page, width, 844);
      const [number, status, amount] = await invoice.evaluate((row) =>
        ["number", "status", "balance"].map((key) => {
          const cell = row.querySelector(`td[data-key="${key}"]`)!;
          const words = document.createRange();
          words.selectNodeContents(cell);
          const { left, top } = cell.getBoundingClientRect();
          const drawn = [...words.getClientRects()].filter((box) => box.width > 0);
          return {
            left,
            top,
            right: Math.max(...drawn.map((box) => box.right)),
            bottom: Math.max(...drawn.map((box) => box.bottom)),
          };
        }),
      );
      const at = `${lang} at ${width}`;
      expect(amount!.top, `${at}: what is owed`).toBe(number!.top);
      expect(
        status!.right <= amount!.left || (status!.top >= number!.bottom && width === 320),
        `${at}: the status clear of both`,
      ).toBe(true);
    }

    // Invoices has five, which at 320 px take three lines.
    for (const [path, width] of [
      ["/jobs", 390],
      ["/jobs", 320],
      ["/invoices", 390],
    ] as const) {
      await resized(page, width, 844);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { lines, tight } = await main
        .locator('[role="group"]:has(> * > [aria-pressed])')
        .evaluate((group) => {
          const lines: Record<number, number> = {};
          let tight = 0;
          for (const button of group.querySelectorAll("button")) {
            const { top, left, right } = button.getBoundingClientRect();
            lines[Math.round(top)] = (lines[Math.round(top)] ?? 0) + 1;
            const word = button.firstElementChild!.getBoundingClientRect();
            const last = button.lastElementChild!.getBoundingClientRect();
            if (word.left - left < 7.5 || right - last.right < 7.5) tight++;
          }
          return { lines: Object.values(lines), tight };
        });
      const at = `${lang} ${path} at ${width}: ${lines.join(" and ")}`;
      expect(tight, `${at}: words close to their box`).toBe(0);
      expect(lines.length, at).toBeLessThanOrEqual(2);
      if (lines.length === 2)
        expect(Math.abs(lines[0]! - lines[1]!), at).toBeLessThanOrEqual(1);
    }
  }
  await inLanguage(page, "en");
  await voidInvoice(page, issued);
});

// The controls of a page or a panel, each under or beside the one before it: read and reached
// in the order they are seen. The bar at the foot, pinned over what goes under it, is last.
const outOfOrder = (within: Locator) =>
  within.evaluate((el) => {
    const stops = [
      ...el.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea"),
    ].filter((at) => at.checkVisibility({ visibilityProperty: true }));
    return stops.flatMap((at, i) => {
      const next = stops[i + 1];
      if (next === undefined || next.closest("[data-foot], dialog > div:nth-of-type(3)"))
        return [];
      const [a, b] = [at.getBoundingClientRect(), next.getBoundingClientRect()];
      return b.bottom <= a.top + 1
        ? [`${next.textContent || next.id} comes after ${at.textContent || at.id}`]
        : [];
    });
  });

test("on a phone the lists, a job's and an invoice's page, Settings and their panels are read and reached as they are seen, run nowhere sideways, and axe finds nothing in them", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const main = page.getByRole("main");
  const first = main.locator("[data-open]").first();
  const job = (await first.getAttribute("data-open"))!;
  await page.goto("/customers");
  const customer = (await first.getAttribute("data-open"))!;
  await page.goto("/people");
  const idOf = async (name: string) =>
    (await main
      .getByRole("row")
      .filter({ hasText: name })
      .locator("[data-open]")
      .getAttribute("data-open"))!;
  const [luis, sam] = [await idOf("Luis Herrera"), await idOf("Sam Carter")];
  const issued = new URL(await issuedInvoice(page)).pathname;
  const draft = new URL(await newDraft(page, "Whitmore exterior repaint")).pathname;
  await addLine(page, "Trim");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  const faults: unknown[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const path of [
      "/jobs?status=all",
      "/customers",
      "/people",
      "/settings",
      `/jobs/${job}`,
      "/jobs?do=job",
      `/jobs?job=${job}`,
      "/customers?do=customer",
      `/customers?customer=${customer}`,
      "/people?do=invite",
      `/people?person=${luis}`,
      `/people?person=${sam}`,
      "/invoices",
      "/invoices?do=invoice",
      draft,
      issued,
      `${issued}?do=pay`,
      `${issued}?do=send`,
    ]) {
      await resized(page, 390, 844);
      await page.goto(path);
      const opens = /[?&](do|job|customer|person)=/.test(path);
      const at = opens ? page.getByRole("dialog") : main;
      await expect(at).toBeVisible();
      await page.waitForLoadState("networkidle");
      // A draft line's Remove is of the whole line: it stands by the description and is
      // reached after the line's last field.
      const order = (await outOfOrder(at)).filter(
        (said) => !/^(Remove line|Quitar la línea) \d+ comes after/.test(said),
      );
      const { violations } = await new AxeBuilder({ page }).analyze();
      await resized(page, 320, 844);
      const by = await at.evaluate(
        (el) =>
          Math.max(el.scrollWidth, document.documentElement.scrollWidth) -
          document.documentElement.clientWidth,
      );
      if (order.length + violations.length > 0 || by > 0)
        faults.push([
          lang,
          path,
          order,
          violations.map((v) => `${v.id} at ${v.nodes.map((n) => n.target).join(", ")}`),
          by,
        ]);
    }
  }
  expect(faults).toEqual([]);
  await inLanguage(page, "en");
  await page.goto(draft);
  await deleteDraft(page);
  await voidInvoice(page, issued);
});

test("a list on a phone is still a table to a screen reader: its rows, its columns' names, a name for each row and a cell for each fact", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  // The demo has no invoice: a list of none has no row to read.
  const draft = await newDraft(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const reader = await page.context().newCDPSession(page);
  for (const path of ["/jobs", "/customers", "/invoices", "/people", "/hours"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const drawn = await page
      .getByRole("main")
      .locator("table")
      .evaluate((table: HTMLTableElement) => ({
        table: 1,
        columnheader: table.tHead!.rows[0]!.cells.length,
        rowheader: table.querySelectorAll("tr[data-row], tfoot tr, tbody tr > th").length,
        row: table.rows.length,
        cell: [...table.querySelectorAll("td:not(:first-child)")].filter(
          (cell) => getComputedStyle(cell).display !== "none",
        ).length,
      }));
    const { nodes } = (await reader.send("Accessibility.getFullAXTree")) as {
      nodes: { ignored: boolean; role?: { value: string } }[];
    };
    const count = (role: string) =>
      nodes.filter((node) => !node.ignored && node.role?.value === role).length;
    const read = Object.fromEntries(
      Object.keys(drawn).map((role) => [role, count(role)]),
    );
    expect([path, read]).toEqual([path, drawn]);
  }
  await page.goto(draft);
  await deleteDraft(page);
});

// Names, addresses and emails are the company's to choose: as long as a real one's, they take
// another line in their own column. An email of a usual length keeps to one beside them.
test("a long name and a long email take another line: no list grows past its column, and no word touches its row's edge", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await everyPage(page);
  const JOB = "Repintado de pasillos y escaleras, Escuela Primaria Greenfield";
  const CUSTOMER = "Asociación de Propietarios Harbor View Condominiums";
  const PERSON = "María Guadalupe Hernández Rodríguez";
  const names = [
    ["Greenfield hallway repaint", JOB],
    ["Greenfield Elementary", CUSTOMER],
    ["55 School St", "1455 Old Post Road, Suite 204"],
    ["Ana Ruiz", PERSON],
  ] as const;
  const emails = [
    [
      "facilities@greenfield.invalid",
      "mantenimiento.instalaciones@greenfieldelementary.invalid",
    ],
    ["ana.ruiz@demo.invalid", "maria.guadalupe.hernandez.rodriguez@demo.invalid"],
  ] as const;
  let longer: readonly (readonly [string, string])[] = [...names, ...emails];
  await page.route("**/api/trpc/**", async (route) => {
    const response = await route.fetch();
    let body = await response.text();
    for (const [short, long] of longer) body = body.replaceAll(short, long);
    await route.fulfill({ response, body });
  });
  const faults: string[] = [];
  const look = async (path: string, said: string) => {
    await resized(page, 1280, 900);
    await page.locator(`a[href="${path}"]`).first().click();
    await expect(page).toHaveURL(path);
    const list = page.getByRole("main").getByRole("table");
    await expect(list.getByText(said).filter({ visible: true }).first()).toBeVisible();
    for (const width of [390, 768, 860, 1024, 1280]) {
      await resized(page, width, 900);
      const seen = await list.evaluate((table) => {
        const page = document.documentElement;
        const by = page.scrollWidth - page.clientWidth;
        const found = by > 0 ? [`the page runs ${by} px sideways`] : [];
        if (getComputedStyle(table).display !== "table") return found;
        for (const row of table.querySelectorAll("tbody tr")) {
          const { top, bottom } = row.getBoundingClientRect();
          const words = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          while (words.nextNode() !== null) {
            const text = words.currentNode;
            if (text.parentElement!.closest(".visually-hidden") !== null) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            for (const line of range.getClientRects()) {
              if (line.width > 0 && Math.min(line.top - top, bottom - line.bottom) < 4)
                found.push(`"${text.textContent}" touches its row's edge`);
            }
          }
          const email = row.querySelector('td[data-key="email"]');
          if (email === null || email.textContent!.length > 32) continue;
          const drawn = document.createRange();
          drawn.selectNodeContents(email);
          const lines = new Set([...drawn.getClientRects()].map((line) => line.top));
          if (lines.size > 1)
            found.push(`${email.textContent} is on ${lines.size} lines`);
        }
        return found;
      });
      faults.push(...new Set(seen.map((fault) => `${path} at ${width}: ${fault}`)));
    }
  };
  // A page opened in the browser comes with its first read: these are moves within the
  // office, from Settings on.
  await page.goto("/settings");
  await look("/people", PERSON);
  await look("/jobs", JOB);
  await look("/customers", CUSTOMER);
  await look("/invoices", JOB);
  await look("/hours", PERSON);
  longer = names;
  await page.goto("/settings");
  await look("/people", PERSON);
  await look("/jobs", JOB);
  await look("/customers", CUSTOMER);
  expect(faults).toEqual([]);
  await page.unrouteAll({ behavior: "wait" });
});

test("the skip link and the header's menus lie over what stays in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  // Whether each of these is what shows at its own middle.
  const onTop = (all: Locator) =>
    all.evaluateAll((links) =>
      links.map((a) => {
        const { left, right, top, bottom } = a.getBoundingClientRect();
        const shown = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        return a.contains(shown);
      }),
    );
  await page.goto("/jobs?status=all");
  await page.waitForLoadState("networkidle");
  await forty(page);
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  expect(await onTop(skip)).toEqual([true]);
  // The person's menu reaches over the filters and the names.
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.locator("header summary").click();
  const theirs = page.locator("header details").locator("a, button");
  await expect(theirs.first()).toBeVisible();
  const lies = await onTop(theirs);
  expect(lies.length).toBeGreaterThan(1);
  expect(lies).not.toContain(false);
  const strip = page.locator("main > [data-strip]");
  const last = (await theirs.last().boundingBox())!;
  expect(last.y + last.height).toBeGreaterThan((await strip.boundingBox())!.y);
  // On a phone, the menu of the office's screens over the list.
  await page.keyboard.press("Escape");
  await resized(page, 390, 844);
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.locator('nav button[aria-controls="office-nav"]').click();
  const screens = page.locator("#office-nav a");
  await expect(screens.first()).toBeVisible();
  expect(await onTop(screens)).toEqual(Array(await screens.count()).fill(true));
});

test("on a phone the header's menus: a choice opens its page at the top, and Tab past the end, a press outside and Escape close them, the focus left where it can go on", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  await onPhones(browser, baseURL!, async (page, engine) => {
    await page.goto("/customers");
    await page.waitForLoadState("networkidle");
    const toggle = page.locator('nav button[aria-controls="office-nav"]');
    const screens = page.locator("#office-nav a");
    const name = page.locator("header summary");
    const person = page.locator("header details");
    // Safari's Tab passes links by unless Option is held.
    const tab = engine === "WebKit" ? "Alt+Tab" : "Tab";

    // A choice, from far down a list: the next page stands at its top, title and all.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await toggle.click();
    await screens.filter({ hasText: "Schedule" }).click();
    await expect(page, engine).toHaveURL(/\/schedule$/);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main"), engine).toBeFocused();
    expect(await page.evaluate(() => window.scrollY), engine).toBe(0);
    await expect(screens.first(), engine).toBeHidden();

    // Pressed, each has the focus, and Tab goes into it and out at its end.
    await toggle.click();
    await expect(toggle, engine).toBeFocused();
    await page.keyboard.press(tab);
    await expect(screens.first(), engine).toBeFocused();
    await screens.last().focus();
    await page.keyboard.press(tab);
    await expect(toggle, engine).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() => document.activeElement === document.body),
      engine,
    ).toBe(false);
    await name.click();
    await expect(name, engine).toBeFocused();
    await page.keyboard.press(tab);
    await expect(person.getByRole("link").first(), engine).toBeFocused();

    // Escape is heard with the focus on nothing too, and gives it back.
    await page.keyboard.press("Escape");
    await expect(name, engine).toBeFocused();
    await toggle.click();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect(screens.first(), engine).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(screens.first(), engine).toBeHidden();
    await expect(toggle, engine).toBeFocused();

    // The search's hint is the short one from its first frame.
    for (const [lang, hint] of [
      ["en", "A person, a job, a customer…"],
      ["es", "Una persona, una obra, un cliente…"],
    ] as const) {
      await inLanguage(page, lang);
      await page.goto("/customers");
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => {
        const seen = new Set<string>();
        (window as unknown as { hints: Set<string> }).hints = seen;
        new MutationObserver(() => {
          const field = document.querySelector<HTMLInputElement>("[data-command] input");
          if (field !== null) seen.add(field.placeholder);
        }).observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
        });
      });
      await page.locator('header button[aria-haspopup="dialog"]').click();
      await expect(page.locator("[data-command] input"), engine).toBeFocused();
      expect(
        await page.evaluate(() => [
          ...(window as unknown as { hints: Set<string> }).hints,
        ]),
        engine,
      ).toEqual([hint]);
      await page.keyboard.press("Escape");
    }
  });
});

test("the chosen filter has a box and the others none, and choosing another moves none of them", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  for (const [path, width] of [
    ["/jobs", 1280],
    ["/invoices", 1280],
    ["/invoices", 768],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const filters = page.getByRole("main").locator('[role="group"] button[aria-pressed]');
    const read = () =>
      filters.evaluateAll(async (all) => {
        // Its colours go over in a moment: read at rest.
        await Promise.allSettled(document.getAnimations().map((a) => a.finished));
        return all.map((b) => {
          const { left, width } = b.getBoundingClientRect();
          const { borderTopColor, boxShadow } = getComputedStyle(b);
          return {
            chosen: b.getAttribute("aria-pressed") === "true",
            // An edge drawn, and drawn twice as strong as a hairline.
            boxed: borderTopColor !== "rgba(0, 0, 0, 0)" && boxShadow !== "none",
            place: `${Math.round(left * 10)} ${Math.round(width * 10)}`,
          };
        });
      });
    const before = await read();
    expect(before.filter((b) => b.chosen)).toHaveLength(1);
    expect(before.map((b) => b.boxed)).toEqual(before.map((b) => b.chosen));
    await filters.last().click();
    await expect(filters.last()).toHaveAttribute("aria-pressed", "true");
    const after = await read();
    expect(after.map((b) => b.boxed)).toEqual(after.map((b) => b.chosen));
    expect(after.map((b) => b.place)).toEqual(before.map((b) => b.place));
  }
});

test("at 768: Hours' day lines are a target tall, and a Spanish draft line's fields sit level", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours?range=last");
  const line = page.getByRole("main").getByRole("table").locator("tbody td").nth(1);
  await expect(line).toBeVisible();
  expect((await line.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36);

  const draft = await newDraft(page);
  await inSpanish(page);
  await page.goto(draft);
  await page.getByRole("button", { name: "Agregar una línea" }).click();
  const box = async (label: string) =>
    (await page.getByLabel(label, { exact: true }).last().boundingBox())!;
  // At this width the page holds a line's whole row: the description and the three figures
  // share it, level, under one row of names, whatever the names' length.
  const level = async () => {
    const what = await box("Descripción");
    for (const label of ["Cantidad", "Unidad", "Precio por unidad"])
      expect((await box(label)).y, label).toBe(what.y);
  };
  await level();
  const name = page
    .getByRole("main")
    .locator('form [aria-hidden="true"] > span', { hasText: "Precio por unidad" });
  const at = (await name.boundingBox())!;
  const first = page.getByLabel("Precio por unidad", { exact: true }).first();
  expect(at.y + at.height).toBeLessThanOrEqual((await first.boundingBox())!.y);
  // A reason under one field moves none of them.
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByLabel("Descripción", { exact: true }).last()).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await level();
  await page.getByRole("button", { name: "Borrar borrador" }).click();
  await page.getByRole("button", { name: "Borrar borrador" }).last().click();
  await page.waitForURL((url) => url.pathname === "/invoices");
});

test("a draft with no lines says why by its buttons, and once deleted is not read again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const wrong = watch(page);
  await signIn(page, ADMIN);
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const form = page.getByRole("dialog", { name: "New invoice" });
  await form.locator("#invoice-job").selectOption({ index: 1 });
  await form.locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  await expect(
    page.getByText("This draft cannot be issued until it has a line."),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  // A line with nothing in it and a tax that is no amount: each wrong field says its own
  // reason under itself on the one press, and the first takes the focus.
  await page.getByRole("button", { name: "Add a line" }).click();
  await expect(page.getByLabel("Description")).toBeFocused();
  await page.locator("#invoice-tax").fill("x");
  await page.getByRole("button", { name: "Save draft" }).click();
  const line = page.getByRole("main").locator('input[id$="-d"]').first();
  const base = (await line.getAttribute("id"))!.slice(0, -2);
  for (const [field, sentence] of [
    [`${base}-d`, "Fill this in."],
    [`${base}-q`, "Enter a quantity above zero."],
    [`${base}-p`, "Enter a price."],
    ["invoice-tax", "Enter the tax as an amount, or 0."],
  ] as const) {
    await expect(page.locator(`[id="${field}"]`)).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(`[id="${field}-refusal"]`)).toHaveText(sentence);
  }
  await expect(line).toBeFocused();
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Delete draft" }).last().click();
  await page.waitForURL((url) => url.pathname === "/invoices");
  await page.waitForLoadState("networkidle");
  expect(wrong, "nothing asked of the deleted draft").toEqual([]);
});

test("dates typed into Hours before the page takes over are kept", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // The page's scripts are held back until the dates are typed into its markup.
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/_next/static/chunks/**", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/hours", { waitUntil: "domcontentloaded" });
  await page.locator("#hours-from").fill("2026-01-05");
  await page.locator("#hours-to").fill("2026-01-11");
  release();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#hours-from")).toHaveValue("2026-01-05");
  await expect(page.locator("#hours-to")).toHaveValue("2026-01-11");
});

test("a row just added fades in and no other; a draft asks the command menu too; a taken address names who has it; a refused clock-in is said under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Every row ever marked as just added, by its text: the mark is taken off once it has
  // played, so it is caught as it is set.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { fresh: string[] }).fresh = seen;
    new MutationObserver((changes) => {
      for (const change of changes) {
        const row = change.target as HTMLElement;
        if (row.hasAttribute("data-fresh")) seen.push(row.textContent ?? "");
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-fresh"],
    });
  });
  const fresh = () =>
    page.evaluate(() => (window as unknown as { fresh: string[] }).fresh);
  await signIn(page, ADMIN);

  // A list as it first arrives fades nothing; the customer added to it fades in, alone.
  await page.goto("/customers");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  expect(await fresh()).toEqual([]);
  const added = "Fresh Row Customer";
  await page.getByRole("button", { name: "Add customer" }).click();
  const form = page.getByRole("dialog", { name: "Add customer" });
  await form.getByLabel("Name").fill(added);
  await form.getByRole("button", { name: "Add customer" }).click();
  await expect(page.getByRole("row").filter({ hasText: added })).toHaveCount(1);
  await expect.poll(fresh).toHaveLength(1);
  expect((await fresh())[0]).toContain(added);
  // Read again, the same rows are no news.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("row").filter({ hasText: added })).toHaveCount(1);
  expect(await fresh()).toEqual([]);

  // A draft with a line not saved: the command menu asks before it leaves, as a link does.
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const invoice = page.getByRole("dialog", { name: "New invoice" });
  await invoice.locator("#invoice-job").selectOption({ index: 1 });
  await invoice.locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  await page.waitForLoadState("networkidle");
  const draft = page.url();
  await page.getByRole("button", { name: "Add a line" }).click();
  // The line the person added fades in, once. (The draft's own row faded into the list
  // behind this page as it was made, on the same document.)
  const lines = async () => (await fresh()).filter((row) => row.includes("Remove line"));
  await expect.poll(lines).toHaveLength(1);
  const leave = async (agree: boolean) => {
    const asked: string[] = [];
    page.once("dialog", (dialog) => {
      asked.push(dialog.message());
      void (agree ? dialog.accept() : dialog.dismiss());
    });
    await page.keyboard.press("Control+k");
    const menu = page.locator("dialog[data-command]");
    await menu.getByRole("combobox").fill("customers");
    await expect(menu.getByRole("listbox").getByRole("option").first()).toHaveText(
      /Customers$/,
    );
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    expect(asked).toEqual([
      "This draft has changes that are not saved. Leave without saving them?",
    ]);
  };
  await leave(false);
  expect(page.url()).toBe(draft);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeVisible();
  await leave(true);
  await expect(page).toHaveURL(/\/customers$/);
  // The draft is deleted, so the screens' sweep after this meets the invoices it expects.
  await page.goto(draft);
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Delete draft" }).last().click();
  await page.waitForURL((url) => url.pathname === "/invoices");

  // An email another person signs in with: the refusal under the field names them.
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Tom Nguyen", exact: true })
    .click();
  const person = page.getByRole("dialog");
  const email = person.locator('input[type="email"]');
  await person.getByRole("button", { name: "Change the email" }).click();
  await email.fill("luis.herrera@demo.invalid");
  await person.getByRole("button", { name: "Save", exact: true }).click();
  await person
    .getByRole("group", { name: "Change the email" })
    .getByRole("button", { name: "Change the email" })
    .click();
  await expect(
    person.getByText("Luis Herrera already has that email. Nothing was changed."),
  ).toBeVisible();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  // Where the confirming button stood, nothing that acts has come.
  await expect(person.getByRole("button", { name: "Sign out everywhere" })).toHaveCount(
    0,
  );

  // Missing hours that start while the person is on the clock: the server names the
  // clock-in, and its sentence stands under that field, which takes the focus.
  await page.goto("/hours?range=last");
  await page.getByRole("main").getByRole("table").getByRole("button").first().click();
  const day = page.getByRole("dialog");
  await day
    .getByRole("button", { name: /^Correct / })
    .first()
    .click();
  const began = await day.locator('input[type="datetime-local"]').first().inputValue();
  const inside = new Date(new Date(`${began}:00Z`).getTime() + 60_000)
    .toISOString()
    .slice(0, 16);
  // One editor at a time: the foot holds the open one's buttons.
  await expect(day.getByRole("button", { name: "Add missing hours" })).toHaveCount(0);
  await day.getByRole("button", { name: "Cancel" }).click();
  await day.getByRole("button", { name: "Add missing hours" }).click();
  await day.locator("#missing-job").selectOption({ index: 1 });
  await day.locator("#missing-start").fill(inside);
  await day.getByRole("button", { name: "Add hours" }).click();
  await expect(day.locator("#missing-start-refusal")).toHaveText(
    "They are already on the clock at that time. End or correct that time first.",
  );
  await expect(day.locator("#missing-start")).toBeFocused();
});

// A new draft for the job named, or for the first one offered, reached from the list as a
// person reaches it.
async function newDraft(page: Page, job?: string): Promise<string> {
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const form = page.getByRole("dialog", { name: "New invoice" });
  await form
    .locator("#invoice-job")
    .selectOption(job === undefined ? { index: 1 } : { label: job });
  await form.locator('button[type="submit"]').click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  await page.waitForLoadState("networkidle");
  return page.url();
}

async function addLine(page: Page, description: string): Promise<void> {
  await page.getByRole("button", { name: "Add a line" }).click();
  await expect(page.getByLabel("Description").last()).toBeFocused();
  await page.getByLabel("Description").last().fill(description);
  await page.getByLabel("Quantity").last().fill("10");
  await page.getByLabel("Price each").last().fill("50.00");
}

async function deleteDraft(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Delete draft" }).last().click();
  await page.waitForURL((url) => url.pathname === "/invoices");
}

// The failure: the id was the form's, whatever job it held. Once a lost answer had made the
// first draft, a start for another job was refused at every press, which said that trying
// again is safe.
test("a new invoice whose answer is lost is one draft for its job, and another job's is its own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New invoice" }).click();
  const form = page.getByRole("dialog", { name: "New invoice" });
  const job = form.locator("#invoice-job");
  const start = form.locator('button[type="submit"]');
  const ids: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("invoice.create"))
      ids.push(/"id":"([0-9a-f-]{36})"/.exec(r.postData() ?? "")?.[1] ?? "none");
  });
  await page.route(/invoice\.create/, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await job.selectOption({ index: 1 });
  for (const presses of [1, 2]) {
    await start.click();
    await expect(
      form.getByText("That may not have gone through. Trying again is safe."),
    ).toBeVisible();
    expect(ids).toHaveLength(presses);
  }
  expect(ids[1], "the same start").toBe(ids[0]);
  await page.unroute(/invoice\.create/);
  await job.selectOption({ index: 2 });
  await start.click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname), {
    timeout: 90_000,
  });
  expect(ids[2], "another draft").not.toBe(ids[0]);
  expect(page.url()).toContain(ids[2]!);
  await deleteDraft(page);
  // The one whose answer was lost was made, once.
  await page.goto(`/invoices/${ids[0]}`);
  await deleteDraft(page);
});

// The failure: both said what is said of a write ("That may not have gone through"), and
// nothing beside it asked again.
test("a page of a company with no crew says why and where to add one, in a card where its rows would be", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // The crew, gone from the list as the browser reads it.
  await network(page, {
    unread: true,
    gives: {
      "people.list": (_, said) => said.filter((person) => person.role !== "worker"),
      "shift.week": (_, said) => ({ ...said, shifts: [] }),
    },
  });
  const main = page.getByRole("main");
  await page.goto("/schedule");
  const why = main.getByText("There is no active crew, so there are no shifts to show.");
  await expect(why).toBeVisible();
  await expect(main.getByText("No shifts this week.")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Add people" })).toHaveAttribute(
    "href",
    "/people",
  );
  const top = () =>
    why.evaluate((el) => {
      const card = [...el.closest("main")!.querySelectorAll<HTMLElement>("div")].find(
        (box) =>
          box.contains(el) &&
          getComputedStyle(box).backgroundColor === "rgb(255, 255, 255)",
      )!;
      return card.getBoundingClientRect().top;
    });
  const stood = await top();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto("/schedule");
  const grid = main.getByRole("table");
  await expect(grid).toBeVisible();
  expect((await grid.boundingBox())!.y).toBeCloseTo(stood, 0);
});

test("Export's file, a day and a job's hours that cannot be read say so, and Try again reads them, with what was lost beside them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const reads = /labor\.export|invoice\.suggest/;
  // The week before, which has hours whenever this runs.
  await page.goto("/hours");
  await page.getByRole("button", { name: "Previous week", exact: true }).click();
  await page.waitForLoadState("networkidle");
  await page.route(reads, (route) => route.abort());
  await page.getByRole("button", { name: "Export for payroll" }).click();
  const panel = page.getByRole("dialog");
  const download = panel.getByRole("button", { name: "Download CSV" });
  await expect(panel.getByRole("alert")).toContainText(
    "The file could not be made. Check the connection and try again.",
  );
  await expect(download).toBeDisabled();
  await page.unroute(reads);
  await panel.getByRole("button", { name: "Try again" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(3);
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(download).toBeEnabled();

  // A day, and with it the jobs its form chooses from.
  await page.goto("/hours?range=last");
  await page.waitForLoadState("networkidle");
  const day = /labor\.ledger|job\.list|shift\.week/;
  await page.route(day, (route) => route.abort());
  await page
    .getByRole("main")
    .getByRole("row")
    .filter({ hasText: "Sam Carter" })
    .locator(`td[data-key="${companyDay(lastMonday() + 6).iso}"]`)
    .getByRole("button")
    .click();
  await expect(panel.getByRole("alert")).toContainText("This page did not load.");
  await page.unroute(day);
  await panel.getByRole("button", { name: "Try again" }).click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await expect(
    panel.locator("#missing-job option", { hasText: "Whitmore exterior repaint" }),
  ).toHaveCount(1);

  await page.route(reads, (route) => route.abort());
  await newDraft(page, "Whitmore exterior repaint");
  const drawn = page.getByRole("region", { name: "This job's hours" });
  await expect(drawn.getByRole("alert")).toContainText("This page did not load.");
  await page.unroute(reads);
  await drawn.getByRole("button", { name: "Try again" }).click();
  await expect(drawn.getByRole("listitem").first()).toBeVisible();
  await expect(drawn.getByRole("alert")).toHaveCount(0);
  await deleteDraft(page);
});

test("a draft: Save is the main button until it is saved, then Issue; Back asks before it drops a change", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const draft = await newDraft(page);
  const save = page.getByRole("button", { name: "Save draft" });
  const issue = page.getByRole("button", { name: "Issue invoice" });
  // Nothing to issue: Save is the main button.
  await expect(save).toHaveClass(/primary/);
  await addLine(page, "Walls, two coats");
  await expect(save).toHaveClass(/primary/);

  // Back, with a line not saved: asked, and a no leaves everything where it was.
  const back = async (agree: boolean): Promise<string> => {
    const asked = page.waitForEvent("dialog", { timeout: 30_000 });
    await page.evaluate(() => window.history.back());
    const dialog = await asked;
    await (agree ? dialog.accept() : dialog.dismiss());
    return dialog.message();
  };
  const question =
    "This draft has changes that are not saved. Leave without saving them?";
  expect(await back(false)).toBe(question);
  expect(page.url()).toBe(draft);
  await expect(page.getByLabel("Description")).toHaveValue("Walls, two coats");

  await save.click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(issue).toHaveClass(/primary/);
  await expect(save).toHaveClass(/secondary/);
  await page.getByLabel("Description").fill("Walls, three coats");
  await expect(save).toHaveClass(/primary/);

  // A yes goes back, once, to the list the draft was opened from.
  expect(await back(true)).toBe(question);
  await expect(page).toHaveURL(/\/invoices$/);

  // With nothing changed, Back is only Back.
  await page
    .locator(`a[href="${new URL(draft).pathname}"]`)
    .first()
    .click();
  await expect(page.getByLabel("Description")).toHaveValue("Walls, two coats");
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/invoices$/);
  await page.goto(draft);
  await deleteDraft(page);
});

test("a job's hours by day say where a day is billed already, and who is still on the clock", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const wrong = watch(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const job = "Whitmore exterior repaint";

  // The Saturday after the crew's two weeks: Ana clocked in and never out.
  const saturday = companyDay(lastMonday() + 5);
  const cell = page
    .getByRole("main")
    .getByRole("row")
    .filter({ hasText: "Ana Ruiz" })
    .locator(`td[data-key="${saturday.iso}"]`);
  const panel = page.getByRole("dialog");
  await page.goto("/hours?range=last");
  await cell.getByRole("button").click();
  await panel.getByRole("button", { name: "Add missing hours" }).click();
  await panel.locator("#missing-job").selectOption({ label: job });
  await panel.locator("#missing-start").fill(`${saturday.iso}T08:00`);
  await panel.locator("#missing-end").fill("");
  await panel.getByRole("button", { name: "Add hours" }).click();
  await expect(panel.getByText("Still on the clock", { exact: true })).toBeVisible();

  // That day is listed on the job's invoice with its sentence and nothing to copy.
  const days = page
    .getByRole("region", { name: "This job's hours" })
    .getByRole("listitem");
  const open = days.filter({ hasText: "Labor, Sat, " });
  // The last day anybody finished: the days are listed from the last.
  const copy = days.getByRole("button", { name: /^Copy hours/ }).first();
  const first = await newDraft(page, job);
  await expect(open).toContainText(
    "1 person is still on the clock. That time is not in these hours.",
  );
  await expect(open).not.toContainText(/\d\s?h\b/);
  await expect(open.getByRole("button")).toHaveCount(0);
  await expect(copy).toHaveAccessibleDescription("");

  // Marked the moment it is copied, before Save, and not once its line is removed. The
  // line keeps its day whatever is typed over it.
  await copy.click();
  await expect(copy).toHaveAccessibleDescription("On this draft");
  await page.getByRole("button", { name: "Remove line 1" }).click();
  await expect(copy).toHaveAccessibleDescription("");
  await copy.click();
  await expect(page.getByLabel("Description")).toBeFocused();
  await page.getByLabel("Description").fill("Siding, first coat");
  await page.getByLabel("Quantity").fill("7");
  await page.getByLabel("Price each").fill("65.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.reload();
  await expect(copy).toHaveAccessibleDescription("On this draft");

  // A second invoice for the job: the day is on the first one, a draft and then issued, and
  // can still be billed again.
  const second = await newDraft(page, job);
  await expect(copy).toHaveAccessibleDescription("On another draft");
  await page.goto(first);
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  const issued = page.getByText(/^Issued as invoice \d+\.$/);
  await expect(issued).toBeVisible();
  const number = /\d+/.exec(await issued.innerText())![0];
  await page.goto(second);
  // With the 7 h typed on its line, whatever the day's own figure is.
  await expect(copy).toHaveAccessibleDescription(`On invoice ${number}: 7.00 h`);
  await copy.click();
  await expect(copy).toHaveAccessibleDescription(
    `On this draft On invoice ${number}: 7.00 h`,
  );
  await page.getByRole("button", { name: "Remove line 1" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  // Void, the first one frees its day.
  await page.goto(first);
  await page.getByRole("button", { name: "Void invoice" }).click();
  await page.getByRole("button", { name: "Void invoice" }).last().click();
  await expect(page.getByText("Invoice voided.")).toBeVisible();
  await page.goto(second);
  await expect(copy).toHaveAccessibleDescription("");
  await deleteDraft(page);

  // Left as it was: nobody still on the clock.
  await page.goto("/hours?range=last");
  await cell.getByRole("button").click();
  await panel.getByRole("button", { name: /^Correct / }).click();
  await panel.getByRole("button", { name: "Void this time" }).click();
  await panel.getByRole("button", { name: "Void this time" }).last().click();
  await expect(panel.getByText("Saved.")).toBeVisible();
  expect(wrong, "nothing went wrong").toEqual([]);
});

// A draft in each state it can be in, whole and with nothing for axe.
test("a draft is whole in each of its states, from 1,280 to 320 px, with one red button at the most", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page, "Whitmore exterior repaint");
  const main = page.getByRole("main");
  const issue = main.getByRole("button", { name: "Issue invoice" });
  const save = main.getByRole("button", { name: "Save draft" });
  const found: string[] = [];
  const look = async (state: string, red: string[]) => {
    // A button on its way says so, and has its own words again a moment after the answer.
    await expect
      .poll(
        () =>
          main
            .locator('button[class*="primary"]:not(:disabled)')
            .evaluateAll((all) => all.map((b) => b.textContent)),
        { message: state },
      )
      .toEqual(red);
    for (const width of [1280, 1199, 768, 390, 320]) {
      await resized(page, width, 900);
      const at = `${state} at ${width}`;
      const seen = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const card = box(document.getElementById("invoice-stands")!.closest("section")!);
        const paper = box(document.querySelector("main form")!);
        const more = box(document.getElementById("invoice-hours")!);
        return {
          over: document.documentElement.scrollWidth - innerWidth,
          beside: card.left >= paper.right && more.left >= paper.right,
          // Under 768 px the card is the bar, and nothing of it stands over the page.
          stacked:
            (innerWidth < 768 ? card.height === 0 : card.bottom < paper.top) &&
            paper.bottom + 16 <= more.top,
        };
      });
      if (seen.over > 0) found.push(`${at}: ${seen.over} px sideways`);
      if (width >= 1200 ? !seen.beside : !seen.stacked) found.push(`${at}: out of place`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      found.push(
        ...violations.map((v) => `${at}: ${v.id} at ${v.nodes.map((n) => n.target)}`),
      );
    }
    await resized(page, 1280, 900);
  };
  await expect(issue).toBeDisabled();
  await look("no lines", ["Save draft"]);
  await main.getByRole("button", { name: "Add a line" }).click();
  await expect(main.getByText("Not saved yet.")).toBeVisible();
  await expect(main.getByText("Save the draft before issuing it.")).toBeVisible();
  await expect(issue).toBeDisabled();
  await look("not saved", ["Save draft"]);
  await save.click();
  await expect(page.getByLabel("Description")).toHaveAttribute("aria-invalid", "true");
  await look("refused", ["Save draft"]);
  await page.getByLabel("Description").fill("Walls, two coats");
  await page.getByLabel("Quantity").fill("10");
  await page.getByLabel("Price each").fill("50.00");
  await save.click();
  await expect(main.getByText("Draft saved.")).toBeVisible();
  await expect(main.getByText("Not saved yet.")).toHaveCount(0);
  await expect(issue).toBeEnabled();
  await look("saved", ["Issue invoice"]);
  await main
    .getByRole("button", { name: /^Copy hours/ })
    .first()
    .click();
  await look("a day copied", ["Save draft"]);
  await main.getByRole("button", { name: "Remove line 2" }).click();
  await expect(page.getByLabel("Description")).toBeFocused();
  await save.click();
  await expect(main.getByText("Draft saved.")).toBeVisible();
  await issue.click();
  await look("asked whether to issue", ["Issue invoice"]);
  await page.keyboard.press("Escape");
  await main.getByRole("button", { name: "Delete draft" }).click();
  await look("asked whether to delete", ["Issue invoice"]);
  await page.keyboard.press("Escape");
  expect(found).toEqual([]);
  await deleteDraft(page);
});

test("on a phone a draft's total, what is said of it and its two buttons are the bar, under 245 px with a refusal at 320 px in Spanish, and Issue asks in it", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const draft = new URL(await newDraft(page, "Whitmore exterior repaint")).pathname;
  const main = page.getByRole("main");
  const foot = page.locator(FOOT);
  const tall = async () => (await foot.boundingBox())!.height;
  const drawn = foot.getByRole("button").filter({ visible: true });
  await expect(drawn).toHaveText(["Issue invoice", "Save draft"]);
  await expect(
    foot.getByText("This draft cannot be issued until it has a line."),
  ).toBeVisible();
  await addLine(page, "Walls, two coats");
  // The work first: the line, then the tax, and under them the day it is due, by the keyboard
  // as by the eye.
  const tops = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'main form input[id$="-d"], #invoice-tax, #invoice-due',
        ),
      ]
        .map(
          (e) => [e.id.replace(/^line-.*-/, ""), e.getBoundingClientRect().top] as const,
        )
        .map(([id, top], i, all) => [id, i === 0 || top > all[i - 1]![1]]),
    );
  expect(await tops()).toEqual([
    ["d", true],
    ["invoice-tax", true],
    ["invoice-due", true],
  ]);
  await expect(foot.getByText("Not saved yet.")).toBeVisible();
  await expect(foot.getByText("$500.00", { exact: true })).toBeVisible();
  const last = main.getByRole("button", { name: "Delete draft" });
  await last.scrollIntoViewIfNeeded();
  expect(await uncovered(last)).toBe(true);

  // Said in the bar, and the page under it stays where it is.
  await page.evaluate(() => scrollTo(0, 300));
  const scroll = await page.evaluate(() => scrollY);
  await drawn.last().click();
  await expect(foot.getByText("Draft saved.")).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(scroll);
  expect(await uncovered(foot.getByText("Draft saved."))).toBe(true);
  expect(await tall()).toBeLessThan(125);

  // The question takes the buttons' place; no other button stands with its two.
  await drawn.first().click();
  await expect(drawn).toHaveText(["Issue invoice", "Cancel"]);
  await expect(drawn.last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(drawn).toHaveText(["Issue invoice", "Save draft"]);
  await expect(drawn.first()).toBeFocused();

  // One and the same at every width: the focus stays on it as the window changes.
  for (const width of [1280, 768, 390]) {
    await resized(page, width, 844);
    await expect(main.getByRole("button", { name: "Issue invoice" })).toHaveCount(1);
    await expect(main.getByRole("button", { name: "Issue invoice" })).toBeFocused();
    await expect(foot.getByRole("button")).toHaveCount(width < 768 ? 2 : 0);
  }

  await inLanguage(page, "es");
  await resized(page, 320, 844);
  await page.goto(draft);
  await page.waitForLoadState("networkidle");
  const s = {
    noSeries:
      "Esta empresa todavía no tiene una serie de números de factura. Se crea cuando se da de alta la empresa.",
    lost: "No pudimos saber si eso se hizo. La factura se volvió a leer: revísala; intentarlo de nuevo es seguro.",
  };
  await page.route("**/api/trpc/**invoice.issue**", (route) =>
    route.fulfill({
      json: [
        { result: { data: { json: { result: "rejected", code: "no_number_series" } } } },
      ],
    }),
  );
  await foot.getByRole("button", { name: "Emitir factura" }).click();
  await foot.getByRole("button", { name: "Emitir factura" }).click();
  await expect(foot.getByRole("alert")).toHaveText(s.noSeries);
  expect(await uncovered(foot.getByRole("alert"))).toBe(true);
  expect(await tall(), "refused to issue").toBeLessThan(245);
  await page.route("**/api/trpc/**invoice.update**", (route) => route.abort());
  await page.locator("#invoice-due").fill("2099-01-31");
  await foot.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(foot.getByRole("alert")).toHaveText(s.lost);
  expect(await tall(), "a save with no answer").toBeLessThan(245);
  expect(
    await foot.evaluate((el) => [
      el.scrollWidth - el.clientWidth,
      Math.round(el.getBoundingClientRect().bottom),
    ]),
  ).toEqual([0, 844]);
  await page.unrouteAll({ behavior: "wait" });
  await inLanguage(page, "en");
  page.once("dialog", (leave) => void leave.accept());
  await page.goto(draft);
  await deleteDraft(page);
});

test("a draft's fields are met in the order they are read, at 1,280 and at 1,199 px, and keep what is typed while the window changes", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page, "Whitmore exterior repaint");
  await addLine(page, "Walls, two coats");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  const main = page.getByRole("main");
  for (const width of [1280, 1199]) {
    await resized(page, width, 900);
    await main.locator('a[href^="/jobs/"]').focus();
    const met: string[] = [];
    // A day's field has a stop for each of its parts: it is counted once.
    for (let i = 0; i < 40 && met.at(-1) !== "Delete draft"; i++) {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(() => {
        const at = document.activeElement!;
        const label = (at as HTMLInputElement).labels?.[0];
        return (label ?? at).textContent!;
      });
      if (name !== met.at(-1)) met.push(name);
    }
    expect(met.slice(0, 11), `at ${width}`).toEqual([
      "Issue invoice",
      "Save draft",
      "Add them",
      "Due",
      "Description",
      "Quantity",
      "Unit",
      "Price each",
      "Remove line 1",
      "Add a line",
      "Tax",
    ]);
    expect(met.slice(11, -2).every((name) => name.startsWith("Copy hours: "))).toBe(true);
    expect(met.at(-2)).toMatch(/^Show all \d+ days$/);
    expect(met.at(-1)).toBe("Delete draft");
  }
  const words = page.getByLabel("Description");
  await words.fill("");
  await words.focus();
  let typed = "";
  for (const width of [1280, 1199, 1024, 767, 320, 768, 1280]) {
    await resized(page, width, 900);
    await page.keyboard.type(`${width} `);
    typed += `${width} `;
    await expect(words).toBeFocused();
    await expect(words).toHaveValue(typed);
  }
  await deleteDraft(page);
});

test("Enter in any field of a draft saves it, and never issues it", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page);
  await addLine(page, "Walls");
  const issues: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("invoice.issue")) issues.push(r.url());
  });
  const enter = async (field: Locator) => {
    const answer = page.waitForResponse((r) => r.url().includes("invoice.update"));
    await field.press("Enter");
    expect((await answer).ok()).toBe(true);
    await expect(page.getByText("Draft saved.")).toBeVisible();
    // Its button is busy until the draft is read again, and a press meanwhile sends nothing.
    await expect(page.getByRole("button", { name: "Save draft" })).not.toHaveAttribute(
      "aria-busy",
    );
  };
  for (const [label, value] of [
    ["Description", "Walls, two coats"],
    ["Quantity", "12.5"],
    ["Unit", "h"],
    ["Price each", "60.00"],
    ["Tax", "5.00"],
    ["Due", "2099-01-31"],
  ] as const) {
    const field = page.getByRole("main").getByLabel(label, { exact: true });
    await field.fill(value);
    await expect(page.getByText("Draft saved.")).toHaveCount(0);
    await enter(field);
    // Saved, with Issue the main button: Enter saves again.
    await enter(field);
  }
  expect(issues).toEqual([]);
  await page.reload();
  await expect(page.getByLabel("Quantity")).toHaveValue("12.5");
  await expect(page.locator("#invoice-due")).toHaveValue("2099-01-31");
  await expect(page.getByRole("button", { name: "Issue invoice" })).toBeEnabled();
  await deleteDraft(page);
});

test("a draft of twelve lines, one of nine figures, is read whole at every width", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page);
  for (let n = 1; n <= 12; n++) await addLine(page, `Room ${n}, two coats`);
  await page.getByLabel("Quantity").first().fill("1");
  await page.getByLabel("Price each").first().fill("1234567.89");
  await page.locator("#invoice-tax").fill("1234567.89");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  const cut: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    await page.reload();
    await page.waitForLoadState("networkidle");
    for (const width of [1280, 1024, 768, 320]) {
      await resized(page, width, 900);
      cut.push(
        ...(await page.evaluate((at) => {
          const wrong: string[] = [];
          const over = document.documentElement.scrollWidth - innerWidth;
          if (over > 0) wrong.push(`${at}: ${over} px sideways`);
          const lines = [...document.querySelectorAll('main form [role="group"]')];
          if (lines.length !== 12) wrong.push(`${at}: ${lines.length} lines`);
          for (const input of document.querySelectorAll<HTMLInputElement>(
            'main form input[inputmode="decimal"]',
          ))
            if (input.scrollWidth > input.clientWidth)
              wrong.push(`${at}: ${input.value} is cut`);
          for (const line of lines) {
            // The line's own parts, in their order, none over another in its row.
            const parts = [...line.querySelectorAll("input, button, p > span")]
              .map((e) => e.getBoundingClientRect())
              .filter((r) => r.width > 1);
            for (const [i, a] of parts.entries())
              for (const b of parts.slice(i + 1))
                if (
                  a.left < b.right - 1 &&
                  b.left < a.right - 1 &&
                  a.top < b.bottom - 1 &&
                  b.top < a.bottom - 1
                )
                  wrong.push(`${at}: two parts of a line overlap`);
            if (parts.some((r) => r.right > innerWidth || r.left < 0))
              wrong.push(`${at}: a part of a line is off the page`);
            const what = line.querySelector("input")!.getBoundingClientRect();
            const drop = line.querySelector("button")!.getBoundingClientRect();
            if (Math.abs(what.top - drop.top) > 1)
              wrong.push(`${at}: Remove line is not level with its line`);
          }
          return wrong;
        }, `${lang} ${width}`)),
      );
    }
    await resized(page, 1280, 900);
  }
  await inLanguage(page, "en");
  await page.reload();
  expect([...new Set(cut)]).toEqual([]);
  await deleteDraft(page);
});

test("a draft says what its company has not given yet, all, some or none, and the way there asks first", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const draft = await newDraft(page);
  const main = page.getByRole("main");
  const fields = ["#company-address", "#company-phone", "#company-email"];
  const was: string[] = [];
  const keep = async (values: string[]) => {
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    if (was.length === 0)
      for (const field of fields) was.push(await page.locator(field).inputValue());
    for (const [i, field] of fields.entries()) await page.locator(field).fill(values[i]!);
    await page.getByRole("button", { name: "Save company" }).click();
    await expect(page.getByText(/^(Saved|No change)\.$/)).toBeVisible();
    await page.goto(draft);
  };
  const said = main.getByText(/^No (address|phone|email).* yet\./);
  const add = main.getByRole("link", { name: "Add them" });
  await keep(["", "", ""]);
  await expect(said).toHaveText("No address, phone or email yet. Add them");
  // In the ink of what asks for attention, beside its flag, and not in the page's grey.
  await expect(said.locator("..").locator("svg")).toBeVisible();
  const ink = (words: Locator) => words.evaluate((e) => getComputedStyle(e).color);
  expect(await ink(said)).not.toBe(await ink(main.getByText("From", { exact: true })));
  await keep(["1 Main St", "", "office@example.com"]);
  await expect(said).toHaveText("No phone yet. Add them");
  await expect(main.getByText("1 Main St", { exact: true })).toBeVisible();
  await expect(main.getByText("office@example.com", { exact: true })).toBeVisible();
  // It keeps nobody from issuing, and an edit not saved is asked about on the way.
  await addLine(page, "Trim");
  const question = page.waitForEvent("dialog");
  const pressed = add.click();
  const dialog = await question;
  expect(dialog.message()).toBe(
    "This draft has changes that are not saved. Leave without saving them?",
  );
  await dialog.dismiss();
  await pressed;
  expect(page.url()).toBe(draft);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Issue invoice" })).toBeEnabled();
  await add.click();
  await expect(page).toHaveURL(/\/settings$/);
  await keep(["1 Main St", "(401) 555-0100", "office@example.com"]);
  await expect(main.getByText("1 Main St", { exact: true })).toBeVisible();
  await expect(said).toHaveCount(0);
  await expect(add).toHaveCount(0);
  await keep(was);
  await deleteDraft(page);
});

test("a job's hours show their last three days and any day with somebody on the clock, then every day when asked", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  // The oldest day has somebody still on the clock.
  await page.route("**/api/trpc/**invoice.suggest**", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('"onTheClock":0', '"onTheClock":1');
    await route.fulfill({ response, body });
  });
  await newDraft(page, "Whitmore exterior repaint");
  const drawn = page.getByRole("region", { name: "This job's hours" });
  const days = drawn.getByRole("listitem");
  const all = drawn.getByRole("button", { name: /^Show all \d+ days$/ });
  await expect(days).toHaveCount(4);
  await expect(days.last()).toContainText("1 person is still on the clock.");
  await expect(drawn.getByText(/^\d+\.\d{2}\sh recorded on \d+ days, /)).toBeVisible();
  const count = Number(/\d+/.exec(await all.innerText())![0]);
  expect(count).toBeGreaterThan(4);
  await all.click();
  await expect(days).toHaveCount(count);
  await expect(all).toHaveCount(0);
  await expect(days.nth(3).getByRole("button")).toBeFocused();
  await page.unrouteAll({ behavior: "wait" });
  await deleteDraft(page);
});

test("the payment's button says the amount typed, and none it cannot read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = await issuedInvoice(page);
  await page.getByRole("button", { name: "Record a payment" }).click();
  const panel = page.getByRole("dialog");
  const send = panel.locator('button[type="submit"]');
  const amount = panel.getByLabel("Amount", { exact: true });
  await expect(send).toHaveText("Record payment of $500.00");
  await amount.fill("120.5");
  await expect(send).toHaveText("Record payment of $120.50");
  for (const unread of ["", "abc", "0"]) {
    await amount.fill(unread);
    await expect(send).toHaveText("Record payment");
  }
  await closeAndDiscard(panel);
  await voidInvoice(page, invoice);
});

test("a draft changed elsewhere is read into a page with nothing unsaved, never over an edit, and nothing goes over it", async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const draft = await newDraft(page);
  await addLine(page, "First words");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  const other = await context.newPage();
  const rewrite = async (words: string) => {
    await other.goto(draft);
    await other.waitForLoadState("networkidle");
    await other.getByLabel("Description").fill(words);
    await other.getByRole("button", { name: "Save draft" }).click();
    await expect(other.getByText("Draft saved.")).toBeVisible();
  };
  // The tab shown again after a list's 30 s, which reads the draft again.
  const shownAgain = async () => {
    const read = page.waitForResponse((r) => r.url().includes("invoice.read"));
    await page.clock.fastForward("01:00");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await read;
  };
  const words = page.getByLabel("Description");
  await rewrite("Second words");
  await shownAgain();
  await expect(words).toHaveValue("Second words");

  await words.fill("My own words");
  await rewrite("Third words");
  await shownAgain();
  await expect(words).toHaveValue("My own words");

  // Saving would lose the third words: nothing is written, and both are still there. So it
  // is at every press, and said while more is typed.
  const save = page.getByRole("button", { name: "Save draft" });
  const pressSave = async () => {
    const answer = page.waitForResponse((r) => r.url().includes("invoice.update"));
    await save.click();
    await answer;
  };
  const refused = page.getByText(
    "This draft was changed on another screen, and was not saved.",
  );
  await pressSave();
  await expect(refused).toBeVisible();
  await words.fill("My own words, and more");
  await expect(refused).toBeVisible();
  await pressSave();
  await expect(refused).toBeVisible();
  await expect(words).toHaveValue("My own words, and more");
  await other.goto(draft);
  await expect(other.getByLabel("Description")).toHaveValue("Third words");

  // The saved draft takes their place once it is asked for, and not before.
  const load = page.getByRole("button", { name: "Load the saved draft" });
  await load.click();
  await expect(
    page.getByText("The changes you have not saved here will be lost."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(words).toHaveValue("My own words, and more");
  await load.click();
  await load.click();
  await expect(words).toHaveValue("Third words");
  await expect(words).toBeFocused();
  await expect(refused).toHaveCount(0);
  await expect(load).toHaveCount(0);
  await words.fill("Fourth words");
  await pressSave();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  // With nothing typed there is nothing to lose: the saved draft is shown at once.
  await rewrite("Fifth words");
  await pressSave();
  await expect(refused).toBeVisible();
  await expect(words).toHaveValue("Fifth words");
  await expect(load).toHaveCount(0);

  // Nor is it issued as it was read, though the other words come to the same total.
  await rewrite("Sixth words");
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  await expect(
    page.getByText(
      "This draft was changed on another screen, and was not issued. Look at it again, then issue it.",
    ),
  ).toBeVisible();
  await expect(words).toHaveValue("Sixth words");
  await other.close();

  await deleteDraft(page);
});

test("a draft's own saves follow one another, with answers lost among them", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page);
  await addLine(page, "First words");
  const words = page.getByLabel("Description");
  const save = page.getByRole("button", { name: "Save draft" });
  const saved = page.getByText("Draft saved.");
  await save.click();
  await expect(saved).toBeVisible();
  await words.fill("Second words");
  await save.click();
  await expect(saved).toBeVisible();

  // One is stored and its answer dropped, the next never arrives, and the draft cannot be
  // read either: which of them is stored, the page cannot know.
  const reads = "**/api/trpc/**invoice.read**";
  const writes = "**/api/trpc/**invoice.update**";
  await page.route(reads, (route) => route.abort());
  const lost = async (text: string, arrives: boolean) => {
    await page.route(writes, async (route) => {
      if (arrives) await route.fetch();
      await route.abort();
    });
    await words.fill(text);
    await save.click();
    await expect(
      page.getByText(
        "We could not tell whether that went through. The invoice was read again: look at it, and trying again is safe.",
      ),
    ).toBeVisible({ timeout: 30_000 });
    await page.unroute(writes);
  };
  await lost("Third words", true);
  await lost("Fourth words", false);
  await words.fill("Fifth words");
  await save.click();
  await expect(saved).toBeVisible();
  await page.unroute(reads);
  await page.reload();
  await expect(words).toHaveValue("Fifth words");

  await deleteDraft(page);
});

test("a payment and an email whose answers are lost are not made twice", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await newDraft(page);
  await addLine(page, "Trim");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).last().click();
  await expect(page.getByText(/^Issued as invoice \d+\.$/)).toBeVisible();

  const unknown =
    "We could not tell whether that went through. The invoice was read again: look at it, and trying again is safe.";
  const dialog = page.getByRole("dialog");
  const amount = dialog.getByLabel("Amount", { exact: true });
  const payment = (sum: string) =>
    page.getByRole("button", { name: `Reverse the payment of ${sum}` });

  // The server records it, its answer is dropped, and the invoice cannot be read either.
  const writes = "**/api/trpc/**recordPayment**";
  const reads = "**/api/trpc/**invoice.read**";
  await page.route(writes, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.route(reads, (route) => route.abort());
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("100.00");
  await amount.press("Enter");
  await expect(dialog.getByText(unknown)).toBeVisible({ timeout: 30_000 });
  // Sent again as it stands: the same payment, listed once.
  await page.unroute(writes);
  await page.unroute(reads);
  await amount.press("Enter");
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(payment("$100.00")).toHaveCount(1);

  // The answer alone dropped: the invoice read again lists it, and that is the answer.
  await page.route(writes, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("50.00");
  await amount.press("Enter");
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(payment("$50.00")).toHaveCount(1);
  await page.unroute(writes);

  // An answer that comes after its panel was closed belongs to its own payment. The first
  // press hangs; the same payment sent again is recorded; then the first one's failure comes
  // while another payment is being typed.
  let fail: () => void = () => undefined;
  let held = false;
  await page.route(writes, async (route) => {
    if (held) return route.continue();
    held = true;
    await new Promise<void>((done) => (fail = done));
    await route.abort();
  });
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("20.00");
  await amount.press("Enter");
  await expect.poll(() => held).toBe(true);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Record a payment" }).click();
  await expect(amount).toHaveValue("20.00");
  await amount.press("Enter");
  await expect(payment("$20.00")).toHaveCount(1);
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("30.00");
  const again = page.waitForResponse(reads);
  fail();
  await again;
  await expect(amount).toHaveValue("30.00");
  await expect(page.getByText("Payment recorded.")).toHaveCount(0);
  await closeAndDiscard(dialog);
  await page.unroute(writes);

  // The first try is recorded and its answer is slow; the amount is changed and sent again;
  // then the first answer comes. What stands is the first, and the page says so.
  const answers: (() => void)[] = [];
  await page.route(writes, async (route) => {
    const first = answers.length === 0;
    const answer = first ? await route.fetch() : null;
    await new Promise<void>((done) => answers.push(done));
    await (answer === null ? route.continue() : route.fulfill({ response: answer }));
  });
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("15.00");
  await amount.press("Enter");
  await expect.poll(() => answers.length).toBe(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("25.00");
  await amount.press("Enter");
  await expect.poll(() => answers.length).toBe(2);
  answers[0]!();
  await expect(page.getByText(/^The first try had already arrived/)).toBeVisible();
  await expect(page.getByText("Payment recorded.")).toHaveCount(0);
  await expect(payment("$15.00")).toHaveCount(1);
  const conflict = page.waitForResponse(writes);
  answers[1]!();
  await conflict;
  await expect(payment("$25.00")).toHaveCount(0);
  await page.unroute(writes);

  // A refusal that comes after the panel was closed is said on the page.
  let refuse: () => void = () => undefined;
  let asked = false;
  await page.route(writes, async (route) => {
    asked = true;
    await new Promise<void>((done) => (refuse = done));
    await route.continue();
  });
  await page.getByRole("button", { name: "Record a payment" }).click();
  await amount.fill("99999.00");
  await amount.press("Enter");
  await expect.poll(() => asked).toBe(true);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  refuse();
  await expect(page.getByText(/more than/i)).toBeVisible();
  // One that comes once the panel is open again is said there: it covers the page.
  asked = false;
  await page.getByRole("button", { name: "Record a payment" }).click();
  await expect(page.getByText(/more than/i)).toHaveCount(0);
  await amount.fill("88888.00");
  await amount.press("Enter");
  await expect.poll(() => asked).toBe(true);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Record a payment" }).click();
  await expect(amount).toHaveValue("88888.00");
  refuse();
  await expect(dialog.getByText(/more than/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.unroute(writes);

  // The page left before the answer, and opened again from what the browser holds: the act is
  // where it was, as it was sent. Its answer closes the panel opened since, and is said.
  const record = page.getByRole("button", { name: /^Record a payment/ });
  const leaveAndReturn = async () => {
    await page
      .getByRole("main")
      .getByRole("link", { name: "Invoices", exact: true })
      .click();
    await expect(record).toHaveCount(0);
    // The way back was a Back: the list stood just before.
    await page.goForward();
    await expect(record).toBeVisible();
  };
  let arrive: () => void = () => undefined;
  let presses = 0;
  await page.route(writes, async (route) => {
    const answer = await route.fetch();
    presses += 1;
    await new Promise<void>((done) => (arrive = done));
    await route.fulfill({ response: answer });
  });
  await record.click();
  await amount.fill("10.00");
  await amount.press("Enter");
  await expect.poll(() => presses).toBe(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await leaveAndReturn();
  await record.click();
  await expect(amount).toHaveValue("10.00");
  arrive();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(payment("$10.00")).toHaveCount(1);

  // The answer that comes while the page is left: opened again it shows the invoice as it was
  // before, and no payment is begun from that. Once read again it lists the one payment.
  await record.click();
  await amount.fill("5.00");
  await amount.press("Enter");
  await expect.poll(() => presses).toBe(2);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Invoices", exact: true })
    .click();
  await expect(record).toHaveCount(0);
  const answered = page.waitForResponse(writes);
  arrive();
  await answered;
  let read: () => void = () => undefined;
  await page.route(reads, async (route) => {
    await new Promise<void>((done) => (read = done));
    await route.continue();
  });
  await page.goForward();
  await expect(record).toBeVisible();
  await expect(payment("$5.00")).toHaveCount(0);
  await expect(record).toHaveAttribute("aria-busy", "true");
  // Forced: Playwright waits for a busy button to be enabled before it clicks one.
  await record.click({ force: true });
  await expect(dialog).toHaveCount(0);
  read();
  await expect(payment("$5.00")).toHaveCount(1);
  await page.unroute(reads);
  await page.unroute(writes);
  await record.click();
  await expect(amount).not.toHaveValue("5.00");
  await dialog.getByRole("button", { name: "Close" }).click();

  // An email that never gets an answer: every press, the panel opened again and the page
  // left and opened again included, sends the one id.
  const ids: string[] = [];
  await page.route("**/api/trpc/**invoice.send**", async (route) => {
    const body = route.request().postDataJSON() as Record<
      string,
      { json: { id: string } }
    >;
    ids.push(body["0"]!.json.id);
    await route.abort();
  });
  await page.getByRole("button", { name: "Send invoice" }).click();
  const to = dialog.getByLabel("Send to");
  await to.fill("lost.answer@demo.invalid");
  await to.press("Enter");
  await expect(dialog.getByText(unknown)).toBeVisible();
  await closeAndDiscard(dialog);
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Send invoice" }).click();
  await expect(to).toHaveValue("lost.answer@demo.invalid");
  await expect(dialog.getByText(unknown)).toBeVisible();
  await to.press("Enter");
  await expect.poll(() => ids.length).toBe(2);
  await expect(dialog.getByText(unknown)).toBeVisible();
  await closeAndDiscard(dialog);
  await leaveAndReturn();
  await page.getByRole("button", { name: "Send invoice" }).click();
  await expect(to).toHaveValue("lost.answer@demo.invalid");
  await to.press("Enter");
  await expect.poll(() => ids.length).toBe(3);
  expect(new Set(ids).size).toBe(1);
  await expect(dialog.getByText(unknown)).toBeVisible();
  await closeAndDiscard(dialog);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Left as the suite's other tests leave theirs: nothing paid, and void.
  for (const sum of ["$100.00", "$50.00", "$20.00", "$15.00", "$10.00", "$5.00"]) {
    await payment(sum).click();
    await payment(sum).last().click();
    await expect(page.getByText("Payment reversed.")).toBeVisible();
    await expect(payment(sum)).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Void invoice" }).click();
  await page.getByRole("button", { name: "Void invoice" }).last().click();
  await expect(page.getByText("Invoice voided.")).toBeVisible();
});

// Where an issued invoice stands, as its steps say it: each step's name, the marks they carry
// and the red button, if there is one.
async function stands(page: Page) {
  const status = page.locator("#invoice-stands").locator("..");
  await expect(status.locator("li[data-step]").first()).toBeVisible();
  return {
    steps: await status
      .locator("li[data-step]")
      .evaluateAll((all) =>
        all.map((li) => [
          (li as HTMLElement).dataset.is,
          li.querySelector("h3 [aria-hidden]")?.textContent ??
            li.querySelector("h3")!.textContent,
        ]),
      ),
    red: await page
      .getByRole("main")
      .locator('button[class*="primary"]')
      .evaluateAll((all) => all.map((b) => b.textContent)),
  };
}

test("an issued invoice says where it stands in each of its states, with one red act at the most, beside the page from 1,200 px and over it below", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = new URL(await issuedInvoice(page)).pathname;
  const main = page.getByRole("main");
  const found: string[] = [];
  // What a mail service would have answered, and a day gone by: put into the answer as the
  // page reads the invoice on its way from the list.
  const went = ['"outcome":"failed"', '"outcome":"sent"'] as const;
  const look = async (
    state: string,
    english: [is: string, name: string][],
    spanish: string[],
    red: [string, string] | null,
    changed: readonly (readonly [string, string])[] = [],
  ) => {
    for (const [i, lang] of (["es", "en"] as const).entries()) {
      await inLanguage(page, lang);
      await page.goto("/invoices");
      await page.waitForLoadState("networkidle");
      await page.route("**/api/trpc/**invoice.read**", async (route) => {
        const response = await route.fetch();
        let body = await response.text();
        for (const [from, to] of changed) body = body.replaceAll(from, to);
        await route.fulfill({ response, body });
      });
      await main.locator(`a[href="${invoice}"]`).first().click();
      await page.waitForURL((url) => url.pathname === invoice);
      await page.waitForLoadState("networkidle");
      expect(await stands(page), `${state}, ${lang}`).toEqual({
        steps: english.map(([is, name], at) => [is, lang === "en" ? name : spanish[at]]),
        red: red === null ? [] : [red[1 - i]],
      });
      for (const width of [1280, 1199, 1024, 768, 390, 320]) {
        await resized(page, width, 900);
        const at = `${state}, ${lang}, ${width}`;
        const seen = await page.evaluate(() => {
          const status = document
            .getElementById("invoice-stands")!
            .closest("section")!
            .getBoundingClientRect();
          const sheet = document
            .querySelector("main table")!
            .closest("section")!
            .getBoundingClientRect();
          return {
            over: document.documentElement.scrollWidth - innerWidth,
            beside: status.left >= sheet.right,
            above: status.bottom <= sheet.top,
          };
        });
        if (seen.over > 0) found.push(`${at}: ${seen.over} px sideways`);
        if (width >= 1200 ? !seen.beside : !seen.above) found.push(`${at}: out of place`);
        if (width === 1280 || width === 768 || width === 320) {
          const { violations } = await new AxeBuilder({ page }).analyze();
          found.push(...violations.map((v) => `${at}: ${v.id}`));
        }
      }
      await resized(page, 1280, 900);
      await page.unrouteAll({ behavior: "wait" });
    }
  };
  // Pays what is given, then is left on the page as the server has it.
  const pay = async (sum: string) => {
    await page.goto(invoice);
    await page.getByRole("button", { name: "Record a payment" }).click();
    const amount = page.getByRole("dialog").getByLabel("Amount", { exact: true });
    await amount.fill(sum);
    await amount.press("Enter");
    await expect(main.getByText("Payment recorded.")).toBeVisible();
  };
  const reverse = async (sum: string) => {
    const act = page.getByRole("button", { name: `Reverse the payment of ${sum}` });
    await act.click();
    await act.last().click();
    await expect(act).toHaveCount(0);
  };
  const send = ["Send invoice", "Enviar factura"] as [string, string];
  const record = ["Record a payment", "Anotar un pago"] as [string, string];

  await look(
    "never sent",
    [
      ["done", "Issued"],
      ["next", "Next: send it"],
      ["later", "Paid"],
    ],
    ["Emitida", "Lo siguiente: enviarla", "Pagada"],
    send,
  );
  // Paid and never sent: that step stays open between the two, and nothing calls for it.
  await pay("500.00");
  await expect(page.getByRole("heading", { name: "Done: Paid in full" })).toBeFocused();
  await look(
    "paid, never sent",
    [
      ["done", "Issued"],
      ["later", "Sent"],
      ["done", "Paid in full"],
    ],
    ["Emitida", "Enviada", "Pagada por completo"],
    null,
  );
  await expect(main.getByText("No payment recorded yet.")).toHaveCount(0);
  await reverse("$500.00");

  // This server has no mail service, and says so.
  await page.getByRole("button", { name: "Send invoice" }).click();
  await page.getByLabel("Send to").fill("customer@demo.invalid");
  await page.getByLabel("Send to").press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await closeAndDiscard(page.getByRole("dialog"));
  await look(
    "refused",
    [
      ["done", "Issued"],
      ["refused", "Not sent"],
      ["later", "Paid"],
    ],
    ["Emitida", "Sin enviar", "Pagada"],
    send,
  );
  await expect(
    main.getByText("Email is not set up for this office yet. Nothing was sent."),
  ).toBeVisible();
  const sent: [string, string][] = [
    ["done", "Issued"],
    ["done", "Sent"],
    ["next", "Next: record a payment"],
  ];
  const enviada = ["Emitida", "Enviada", "Lo siguiente: anotar un pago"];
  await look("sent", sent, enviada, record, [went]);
  await expect(main.getByText(/^Sent to customer@demo\.invalid by /)).toBeVisible();
  await expect(main.getByText("Overdue")).toHaveCount(0);
  await look("overdue", sent, enviada, record, [
    went,
    ['"status":"issued"', '"status":"overdue"'],
  ]);
  await expect(main.getByText("Overdue").filter({ visible: true })).toHaveCount(1);
  await pay("200.00");
  await look("partly paid", sent, enviada, record, [went]);
  await expect(main.getByText("Paid: $200.00")).toBeVisible();
  await expect(
    main.getByText("$300.00", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await pay("300.00");
  await look(
    "paid",
    [
      ["done", "Issued"],
      ["done", "Sent"],
      ["done", "Paid in full"],
    ],
    ["Emitida", "Enviada", "Pagada por completo"],
    null,
    [went],
  );
  await expect(
    main.getByText("A payment still stands against this invoice."),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: "Void invoice" })).toHaveCount(0);

  // Void: what it had stays readable, and nothing is offered but its PDF.
  await page.goto(invoice);
  await reverse("$200.00");
  await reverse("$300.00");
  await voidInvoice(page, invoice);
  await look(
    "void",
    [
      ["over", "Void"],
      ["done", "Issued"],
      ["over", "Email to the customer"],
      ["over", "Payments"],
    ],
    ["Anulada", "Emitida", "Enviar por correo al cliente", "Pagos"],
    null,
  );
  await expect(main.getByText(/^Voided by .+ cannot be issued again\.$/)).toBeVisible();
  await expect(main.getByText("Owed", { exact: true })).toHaveCount(0);
  await expect(main.getByRole("button")).toHaveText(["Download PDF"]);
  expect(found).toEqual([]);
});

test("on a phone sending and recording share the bar, the invoice's next step first and red, what is owed and when is on the band, and each act is one and the same at every width", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  const invoice = new URL(await issuedInvoice(page)).pathname;
  const main = page.getByRole("main");
  const acts = page.locator(FOOT).getByRole("button");
  const steps = page.getByRole("list").filter({ has: page.locator("li[data-step]") });
  const send = main.getByRole("button", { name: "Send invoice" });
  const record = main.getByRole("button", { name: "Record a payment" });
  // Which of the bar's buttons is red, their lines, and whether each is whole and pressed.
  const bar = () =>
    acts.evaluateAll((all) =>
      all.map((b) => {
        const box = b.getBoundingClientRect();
        const over = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        return [
          b.textContent,
          getComputedStyle(b).color === "rgb(255, 255, 255)" ? "red" : "outlined",
          box.height,
          b.contains(over),
        ];
      }),
    );
  const lines = async () =>
    new Set(
      await acts.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top)),
    ).size;
  await page.goto(invoice);
  await page.waitForLoadState("networkidle");
  const toSend = [
    ["Send invoice", "red", 56, true],
    ["Record a payment", "outlined", 56, true],
  ];
  expect(await bar()).toEqual(toSend);
  expect(await lines()).toBe(1);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  expect(await bar()).toEqual(toSend);
  expect(await uncovered(main.getByText("Total", { exact: true }))).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  await expect(
    main.getByText("Owed", { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(main.getByText("$500.00", { exact: true }).first()).toBeInViewport({
    ratio: 1,
  });
  await expect(steps.getByRole("button")).toHaveCount(0);

  // The panel is the whole window, leads back to the invoice, and gives the focus back.
  await record.click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: /Invoice \d+$/ })).toBeVisible();
  const [amount, day] = [
    (await panel.getByLabel("Amount", { exact: true }).boundingBox())!,
    (await panel.getByLabel("Paid on").boundingBox())!,
  ];
  expect(amount.y).toBe(day.y);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(record).toBeFocused();

  // From 768 px up each stands in its own step, once, and keeps the focus on the way.
  for (const width of [1280, 768, 390]) {
    await resized(page, width, 844);
    await expect(record).toBeFocused();
    await expect(record).toHaveCount(1);
    await expect(steps.getByRole("button")).toHaveText(
      width < 768 ? [] : ["Send invoice", "Record a payment"],
    );
    await expect(acts).toHaveCount(width < 768 ? 2 : 0);
  }

  // Sent, the payment is what comes next: first, and red. This server has no mail service, so
  // the answer to the send it refused is read as one that went.
  await send.click();
  await page.getByLabel("Send to").fill("customer@demo.invalid");
  await page.getByLabel("Send to").press("Enter");
  await expect(panel.getByRole("alert")).toBeVisible();
  await closeAndDiscard(panel);
  await expect(acts).toHaveText(["Send invoice", "Record a payment"]);
  await page.goto("/invoices");
  await page.route("**/api/trpc/**invoice.read**", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      '"outcome":"failed"',
      '"outcome":"sent"',
    );
    await route.fulfill({ response, body });
  });
  await main.locator(`a[href="${invoice}"]`).first().click();
  await expect(acts).toHaveText(["Record a payment", "Send invoice"]);
  expect((await bar()).map(([, look]) => look)).toEqual(["red", "outlined"]);
  await record.focus();
  await page.keyboard.press("Tab");
  await expect(send).toBeFocused();
  await page.unrouteAll({ behavior: "wait" });

  // The longest words, on the narrowest window: one under the other, whole.
  await inLanguage(page, "es");
  await resized(page, 320, 844);
  await page.goto(invoice);
  await page.waitForLoadState("networkidle");
  expect((await bar()).map(([words, look]) => [words, look])).toEqual([
    ["Enviar factura", "red"],
    ["Anotar un pago", "outlined"],
  ]);
  expect((await page.locator(FOOT).boundingBox())!.height).toBeLessThanOrEqual(146);
  await inLanguage(page, "en");

  // Void, there is nothing to do: no bar, and nothing owed.
  await voidInvoice(page, invoice);
  await expect(acts).toHaveCount(0);
  await expect(page.locator(FOOT)).toBeHidden();
  await expect(main.getByText("Owed", { exact: true })).toHaveCount(0);
});

test("an issued invoice is read by the keyboard as it stands, leads back to its row in the list, and an address with none says so", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const invoice = new URL(await issuedInvoice(page)).pathname;
  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { level: 1 });
  await page.goto("/invoices?show=outstanding");
  const row = main.locator("tr[data-row]", { has: page.locator(`a[href="${invoice}"]`) });
  const id = await row.getAttribute("data-row");
  await row.locator(`a[href="${invoice}"]`).click();
  await page.waitForURL((url) => url.pathname === invoice);
  await page.waitForLoadState("networkidle");
  const customer = await main.locator('a[href^="/customers?"]').innerText();
  const job = await main.locator('a[href^="/jobs/"]').innerText();
  for (const width of [1280, 1199]) {
    await resized(page, width, 900);
    await main.getByRole("link", { name: "Invoices", exact: true }).focus();
    const met: string[] = [];
    for (let i = 0; i < 7; i++) {
      met.push(await page.evaluate(() => document.activeElement?.textContent ?? ""));
      await page.keyboard.press("Tab");
    }
    expect(met, `at ${width}`).toEqual([
      "Invoices",
      customer,
      job,
      "Send invoice",
      "Record a payment",
      "Download PDF",
      "Void invoice",
    ]);
  }
  await main.getByRole("link", { name: "Invoices", exact: true }).click();
  await expect(page).toHaveURL(/\/invoices\?show=outstanding$/);
  await expect.poll(() => rowInFocus(page)).toBe(id);
  await voidInvoice(page, invoice);
  expect(await stands(page)).toEqual({
    steps: [
      ["over", "Void"],
      ["done", "Issued"],
      ["over", "Email to the customer"],
    ],
    red: [],
  });
  await expect(main.getByText("It was never sent.")).toBeVisible();

  await page.goto("/invoices/00000000-0000-4000-8000-000000000000");
  await expect(heading).toHaveText("There is no invoice at this address");
  await expect(heading).toBeFocused();
  await expect(page).toHaveTitle("There is no invoice at this address · TRADER");
});

test("a job's page: whose it is, what comes next once, its details beside it from 1,024 px, and its panel over it", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs?status=all");
  const main = page.getByRole("main");
  await main
    .getByRole("link", { name: "Greenfield hallway repaint: where the job stands" })
    .click();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Greenfield hallway repaint");
  await expect(heading).toHaveCount(1);
  const jobId = new URL(page.url()).pathname.split("/").at(-1)!;
  await page.waitForLoadState("networkidle");

  // The invoice's act stands in one place, at the end of the steps or beside the invoices.
  const acts = main.getByText(/^(Create invoice|Open its draft)$/);
  await expect(acts).toHaveCount(1);
  // One step at most is next, and each says to a reader where it stands.
  const steps = page.getByRole("region", { name: "Where this job stands" });
  expect(await steps.locator('li[data-is="next"]').count()).toBeLessThanOrEqual(1);
  for (const step of await steps.locator("li").all())
    await expect(step).toContainText(/Next: |Done: |Not yet: /);

  // Two columns from 1,024 px, one under it with the details last.
  const topOf = async (name: string) =>
    (await main.getByRole("heading", { name, exact: true }).boundingBox())!;
  await expect
    .poll(async () => (await topOf("Details")).y - (await topOf("People")).y)
    .toBe(0);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect
    .poll(async () => (await topOf("Details")).y - (await topOf("People")).y)
    .toBe(0);
  // The crew's list ends with its column, short of the details.
  const crew = (await main.getByRole("table").first().boundingBox())!;
  expect(crew.x + crew.width).toBeLessThan((await topOf("Details")).x);
  await page.setViewportSize({ width: 1023, height: 900 });
  await expect
    .poll(async () => (await topOf("Details")).y - (await topOf("Invoices")).y)
    .toBeGreaterThan(0);
  await page.setViewportSize({ width: 1280, height: 900 });

  // Edit opens the panel here; what it saves is on the page, and the focus goes back to it.
  const panel = page.getByRole("dialog");
  const edit = main.getByRole("button", { name: "Edit Greenfield hallway repaint" });
  await edit.click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${jobId}\\?do=edit$`));
  await panel.getByLabel("Notes").fill("Side door, ring twice");
  await panel.getByRole("button", { name: "Save details" }).click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(main.locator("dl")).toContainText("Side door, ring twice");
  await expect(edit).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/jobs/${jobId}$`));
  await elsewhere(page, "job.update", { jobId, notes: "" });

  // The same panel, at the location, from what says there is none.
  const set = main.getByRole("button", { name: "Set the location" });
  await set.click();
  await expect(panel.getByLabel("Location (optional)")).toBeFocused();
  await expect(panel.getByText("No location yet.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(set).toBeFocused();

  // Nothing for axe on the page, on its panel and with the status open in it.
  const found: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const at of ["", "?do=edit"]) {
      await page.goto(`/jobs/${jobId}${at}`);
      await page.waitForLoadState("networkidle");
      if (at !== "")
        await panel.locator("button", { hasText: /^(Change|Cambiar)$/ }).click();
      const { violations } = await new AxeBuilder({ page }).analyze();
      found.push(...violations.map((v) => `${lang}${at}: ${v.id}`));
    }
  }
  expect(found).toEqual([]);
  await inLanguage(page, "en");

  // An address with no job: the page says so in its title, which has the focus.
  await page.goto("/jobs/00000000-0000-4000-8000-000000000000");
  await expect(heading).toHaveText("There is no job at this address");
  await expect(heading).toBeFocused();
  await expect(page).toHaveTitle("There is no job at this address · TRADER");
});

test("on a phone the one thing to do for a job stands in the bar, red where its steps have it and outlined where they have not, and what is refused is said in view", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  await page.goto("/jobs?status=all");
  const main = page.getByRole("main");
  const names = main.locator("tr[data-row] td:first-child a");
  await expect(names.first()).toBeVisible();
  const hrefs = await names.evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
  const steps = page.getByRole("region", { name: "Where this job stands" });
  const ACTS = /^(Schedule|Create invoice|Open its draft)$/;
  const looks = new Set<string>();
  let makes: string | null = null;
  for (const href of hrefs) {
    await resized(page, 390, 844);
    await page.goto(href);
    await page.waitForLoadState("networkidle");
    const act = page.locator(FOOT).locator("a, button");
    await expect(act, href).toHaveCount(1);
    await expect(act, href).toHaveText(ACTS);
    expect(await uncovered(act), href).toBe(true);
    await expect(steps.getByText(ACTS), href).toHaveCount(0);
    // The card ends with its last step, or with what it has to say.
    const end = await steps.evaluate((card) => {
      const last = [...card.children].filter((c) => c.clientHeight > 0).at(-1)!;
      return card.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom;
    });
    expect(end, href).toBeLessThanOrEqual(16);
    const red = await act.evaluate(
      (el) => getComputedStyle(el).color === "rgb(255, 255, 255)",
    );
    const said = await act.innerText();
    looks.add(red ? "red" : "outlined");
    if (said === "Create invoice") makes = href;
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await uncovered(act), `${href}, at its end`).toBe(true);
    // The same one stands where the page has it from 768 px: red, with the steps.
    await resized(page, 1280, 900);
    await expect(steps.getByText(said, { exact: true }), href).toHaveCount(red ? 1 : 0);
    await expect(main.getByText(said, { exact: true }), href).toHaveCount(1);
  }
  expect([...looks].sort()).toEqual(["outlined", "red"]);

  // Pressed from the page's end, with the answer lost.
  await resized(page, 390, 844);
  await page.goto(makes!);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.route("**/api/trpc/**invoice.create**", (route) => route.abort());
  await page.locator(FOOT).getByRole("button", { name: "Create invoice" }).click();
  const refusal = main.getByRole("alert");
  await expect(refusal).toBeInViewport({ ratio: 1 });
  expect(await uncovered(refusal)).toBe(true);
  await page.unrouteAll({ behavior: "wait" });
});

test("a job's page leads back to Jobs as it was left: its filter, its scroll and the job's row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^All, \d+$/ }).click();
  const last = main.locator("tr[data-row]").last();
  await last.scrollIntoViewIfNeeded();
  const id = await last.getAttribute("data-row");
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(0);
  await last.locator("td:first-child a").click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${id}$`));
  await page.waitForLoadState("networkidle");
  await main.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs\?status=all$/);
  await expect.poll(() => rowInFocus(page)).toBe(id);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);

  // Come to from elsewhere, it leads to the list all the same.
  await page.goto("/today");
  await page.goto(`/jobs/${id}`);
  await main.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs$/);
});

test("a job's status opens in its place, and what is typed in the details stands through it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const main = page.getByRole("main");
  // A job of its own, with no hours.
  await page.getByRole("button", { name: "Add job" }).click();
  const add = page.getByRole("dialog", { name: "Add job" });
  await add.getByLabel("Customer").selectOption({ label: "Greenfield Elementary" });
  await add.getByLabel("Job", { exact: true }).fill("Status In Place Job");
  await add.locator('button[type="submit"]').click();
  await main
    .getByRole("row")
    .filter({ hasText: "Status In Place Job" })
    .locator("[data-open]")
    .click();
  const panel = page.getByRole("dialog");
  const jobId = new URL(page.url()).searchParams.get("job")!;
  const change = panel.getByRole("button", { name: "Change the job's status" });
  const status = panel.getByLabel("Status");
  const set = panel.getByRole("button", { name: "Set status" });
  const notes = panel.getByLabel("Notes");

  // Cancel, and the focus is on what opened it.
  await change.click();
  await status.selectOption("archived");
  await bodyOf(panel).getByRole("button", { name: "Cancel" }).click();
  await expect(change).toBeFocused();

  // Archiving is asked about; Escape sends nothing, and what was typed is there.
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("job.setStatus")) sent.push(r.url());
  });
  await notes.fill("Typed and not sent");
  await change.click();
  await status.selectOption("archived");
  await set.click();
  await expect(panel.getByText(/leaves the phones' job list/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel.getByText(/leaves the phones' job list/)).toHaveCount(0);
  expect(sent).toEqual([]);
  await expect(notes).toHaveValue("Typed and not sent");

  // Changed on another screen meanwhile: said at the status, and the details stand.
  await elsewhere(page, "job.setStatus", { jobId, status: "complete" });
  await status.selectOption("archived");
  await set.click();
  await panel
    .getByRole("group", { name: "Set status" })
    .getByRole("button", { name: "Set status" })
    .click();
  await expect(panel.getByText("Changed on another screen to: Complete")).toBeVisible();
  await expect(notes).toHaveValue("Typed and not sent");
  await status.selectOption("complete");
  await bodyOf(panel).getByRole("button", { name: "Cancel" }).click();
  await panel.getByRole("button", { name: "Save details" }).click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();

  // Closed, with no hours: its page says there is nothing to invoice, and names no next step.
  await panel.getByRole("link", { name: "Open the job page" }).click();
  const steps = page.getByRole("region", { name: "Where this job stands" });
  await expect(steps).toContainText("No hours were recorded on this job");
  await expect(steps.locator('li[data-is="next"]')).toHaveCount(0);
  await elsewhere(page, "job.setStatus", { jobId, status: "archived" });
});

test("a job's notes are saved without a word of its place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  await page.getByRole("main").locator("[data-open]").first().click();
  const panel = page.getByRole("dialog");
  const saved = async (): Promise<Record<string, unknown>> => {
    const asked = page.waitForRequest((r) => r.url().includes("job.update"));
    await panel.getByRole("button", { name: "Save details", exact: true }).click();
    const body = (await asked).postDataJSON() as Record<
      string,
      { json: Record<string, unknown> }
    >;
    await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
    return body["0"]!.json;
  };
  await panel.getByLabel("Notes").fill(`browser suite ${new Date().toISOString()}`);
  const notes = await saved();
  expect(notes).not.toHaveProperty("location");
  expect(notes).not.toHaveProperty("radiusM");
  // A place typed here is sent, and the next save of the notes leaves it alone again.
  const place = panel.getByLabel("Location (optional)");
  const was = await place.inputValue();
  await place.fill("41.8111, -71.4222");
  expect(await saved()).toHaveProperty("location");
  await panel.getByLabel("Notes").fill("");
  expect(await saved()).not.toHaveProperty("location");
  // Put back where it was.
  await place.fill(was);
  expect(await saved()).toHaveProperty("location");
});

test("a job with no location is looked up by any save, and Google's silence is not put on the address", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  const job = page.getByRole("row").filter({ hasText: "Greenfield hallway repaint" });
  await job.locator("[data-open]").click();
  const panel = page.getByRole("dialog");
  const jobId = new URL(page.url()).searchParams.get("job")!;
  const place = panel.getByLabel("Location (optional)");
  await expect(place).toHaveValue("");

  // The suite has no key, so Google's side of the server's answer is put into it here.
  const sent: unknown[] = [];
  let lookup: unknown = { outcome: "no_answer" };
  await page.route("**/api/trpc/**job.update**", async (route) => {
    const body = route.request().postDataJSON() as Record<string, { json: unknown }>;
    sent.push(body["0"]!.json);
    const response = await route.fetch();
    const answers = (await response.json()) as {
      result: { data: { json: { lookup: unknown } } };
    }[];
    answers[0]!.result.data.json.lookup = lookup;
    await route.fulfill({ response, json: answers });
  });
  const save = panel.getByRole("button", { name: "Save details", exact: true });
  const silence = panel.getByText(
    "Google did not answer, so the location is not set. Save this job again later.",
  );
  await save.click();
  await expect(silence).toBeVisible();
  await expect(panel.getByText("No change.", { exact: true })).toBeVisible();
  expect(sent).toEqual([{ jobId, seen: {} }]);
  // What was changed is saved all the same.
  await panel.getByLabel("Notes").fill("Ring twice");
  await save.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(silence).toBeVisible();

  // Found by a later press: the place fills its field, and there is nothing left to ask.
  await elsewhere(page, "job.setLocation", {
    jobId,
    location: { lat: 41.8301, lng: -71.4101, radiusM: 250 },
  });
  lookup = {
    outcome: "found",
    address: "55 School St, Seekonk, MA 02771, USA",
    exact: true,
    lat: 41.8301,
    lng: -71.4101,
  };
  await save.click();
  await expect(
    panel.getByText("Found: 55 School St, Seekonk, MA 02771, USA"),
  ).toBeVisible();
  await expect(silence).toHaveCount(0);
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(place).toHaveValue("41.8301, -71.4101");
  await save.click();
  await expect(panel.getByText("No change.", { exact: true })).toBeVisible();
  expect(sent).toHaveLength(3);
  await page.unroute("**/api/trpc/**job.update**");

  // Put back as it was.
  await place.fill("");
  await panel.getByLabel("Notes").fill("");
  await save.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(place).toHaveValue("");
});

test("a job's form left open never writes over the place set from the phone meanwhile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/jobs");
  // A job of its own: one with an invoice keeps its customer, and other tests leave
  // invoices on the demo's.
  await page.getByRole("button", { name: "Add job" }).click();
  const add = page.getByRole("dialog", { name: "Add job" });
  await add.getByLabel("Customer").selectOption({ label: "Greenfield Elementary" });
  await add.getByLabel("Job", { exact: true }).fill("Left Open Job");
  await add.locator('button[type="submit"]').click();
  const job = page.getByRole("row").filter({ hasText: "Left Open Job" });
  await job.locator("[data-open]").click();
  const panel = page.getByRole("dialog");
  const jobId = new URL(page.url()).searchParams.get("job")!;
  const customer = panel.getByLabel("Customer");
  const address = panel.getByLabel("Address");
  const place = panel.getByLabel("Location (optional)");
  const radius = panel.getByLabel("Radius (m)");
  const save = panel.getByRole("button", { name: "Save details", exact: true });

  await elsewhere(page, "job.setLocation", {
    jobId,
    location: { lat: 41.8301, lng: -71.4101, radiusM: 300 },
  });
  await address.fill("9 Elm St, Cranston, RI");
  await save.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(place).toHaveValue("41.8301, -71.4101");
  await expect(radius).toHaveValue("300");

  // Typed over a place and a customer that have changed since.
  await elsewhere(page, "job.setLocation", {
    jobId,
    location: { lat: 41.8302, lng: -71.4102, radiusM: 350 },
  });
  const [harbor] = await customer
    .locator("option", { hasText: "Harbor View Condos" })
    .evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
  await elsewhere(page, "job.update", { jobId, customerId: harbor });
  await customer.selectOption({ label: "Whitmore Residence" });
  await place.fill("41.9, -71.5");
  await radius.fill("500");
  await save.click();
  await expect(panel.getByText(STOPPED)).toBeVisible();
  for (const [field, stored] of [
    ["customerId", "Harbor View Condos"],
    ["location", "41.8302, -71.4102"],
    ["radiusM", "350"],
  ]) {
    await expect(panel.locator(`#job-${jobId}-${field}-refusal`)).toHaveText(
      `Changed on another screen to: ${stored}`,
    );
  }
  await expect(customer).toBeFocused();
  await expect(place).toHaveValue("41.9, -71.5");
  await save.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(place).toHaveValue("41.9, -71.5");
  await expect(customer.locator("option:checked")).toHaveText("Whitmore Residence");

  // Out of the lists the other tests choose from.
  await elsewhere(page, "job.setStatus", { jobId, status: "archived" });
});

// The failure: these panels sent their one setting touched or not, so a page left open undid
// what another admin had chosen since, and said Saved.
test("a worker's location and a job's status stop where another screen set them meanwhile, and an untouched press sends nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const sent: string[] = [];
  page.on("request", (r) => {
    if (/setLocationStamps|setArrival|setStatus/.test(r.url())) sent.push(r.url());
  });
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Luis Herrera", exact: true })
    .click();
  const panel = page.getByRole("dialog");
  const userId = new URL(page.url()).searchParams.get("person")!;
  const stamps = panel.locator(`#location-${userId}`);
  const change = panel.getByRole("button", { name: "Change location stamps" });
  const saveLocation = panel.getByRole("button", { name: "Save", exact: true });
  const same = panel.getByText("No change.", { exact: true });
  await change.click();
  await expect(stamps).toBeFocused();
  await expect(stamps).toHaveValue("company");
  await elsewhere(page, "people.setLocationStamps", { userId, locationStamps: false });
  await elsewhere(page, "people.setArrival", { userId, arrivalOffer: true });
  sent.length = 0;
  await saveLocation.click();
  await expect(same).toHaveCount(1);
  expect(sent, "nothing is sent by an untouched press").toEqual([]);

  await stamps.selectOption("on");
  await saveLocation.click();
  await expect(panel.getByText(STOPPED)).toBeVisible();
  await expect(panel.locator(`#location-${userId}-refusal`)).toHaveText(
    "Changed on another screen to: Off",
  );
  await expect(stamps).toBeFocused();
  await expect(stamps).toHaveValue("on");
  await saveLocation.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(change).toBeFocused();
  await page.reload();
  await change.click();
  await expect(stamps).toHaveValue("on");
  await elsewhere(page, "people.setLocationStamps", { userId, locationStamps: null });
  await elsewhere(page, "people.setArrival", { userId, arrivalOffer: false });

  await page.goto("/jobs");
  const job = page.getByRole("row").filter({ hasText: "Greenfield hallway repaint" });
  await job.locator("[data-open]").click();
  const jobId = new URL(page.url()).searchParams.get("job")!;
  const status = panel.getByLabel("Status");
  const set = panel.getByRole("button", { name: "Set status" });
  const changeStatus = panel.getByRole("button", { name: "Change the job's status" });
  await changeStatus.click();
  await expect(status).toBeFocused();
  await expect(status).toHaveValue("open");
  await elsewhere(page, "job.setStatus", { jobId, status: "complete" });
  sent.length = 0;
  await set.click();
  await expect(same).toBeVisible();
  expect(sent, "nothing is sent by an untouched press").toEqual([]);
  // Archiving asks first, and stops all the same.
  await status.selectOption("archived");
  await set.click();
  const question = panel.getByRole("group", { name: "Set status" });
  await question.getByRole("button", { name: "Set status" }).click();
  await expect(panel.getByText(STOPPED)).toBeVisible();
  await expect(panel.locator(`#job-status-${jobId}-refusal`)).toHaveText(
    "Changed on another screen to: Complete",
  );
  await expect(status).toBeFocused();
  await expect(status).toHaveValue("archived");
  await status.selectOption("open");
  await set.click();
  await expect(panel.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(changeStatus).toBeFocused();
  await page.reload();
  await changeStatus.click();
  await expect(status).toHaveValue("open");
});

test("two filters changed in one breath both stand, on the screen and in the address", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/hours");
  await page.waitForLoadState("networkidle");
  const flagged = page.getByLabel("Flagged only");
  const before = page.getByRole("button", { name: "Previous week", exact: true });
  const first = await flagged.elementHandle();
  const second = await before.elementHandle();
  await page.evaluate(
    ([a, b]) => {
      (a as HTMLElement).click();
      (b as HTMLElement).click();
    },
    [first, second],
  );
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("flagged") === "1" && url.searchParams.get("range") === "last",
  );
  await expect(flagged).toBeChecked();
  await page.reload();
  await expect(flagged).toBeChecked();
  // The week before this one: there is a week to go on to.
  await expect(
    page.getByRole("button", { name: "Next week", exact: true }),
  ).toBeVisible();
});

test("Schedule: Add shift knows a person's last job from the week before the one opened", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/schedule");
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Next week" }).click();
  await page.waitForURL((url) => url.searchParams.has("week"));
  // Opened on that week, with nothing kept of the one before: nobody is planned in it.
  await page.reload();
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).first().click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Person").selectOption({ label: "Ana Ruiz" });
  await expect(add.getByLabel("Job", { exact: true })).not.toHaveValue("");
  await expect(
    add.getByText("Their last job and hours are filled in. Change what differs."),
  ).toBeVisible();
  await add.getByRole("button", { name: "Close" }).click();
});

test("Schedule: a day the server refuses in Add shift is marked and said by its name, and the others are added", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const monday = freeDay(15);
  const wednesday = freeDay(15, 2);
  const other = await secondTab(context);
  await page.goto(`/schedule?week=${monday.iso}`);
  await expect(page.getByRole("main").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Add shift", exact: true }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Person").selectOption({ index: 1 });
  await add.getByLabel("Job", { exact: true }).selectOption({ index: 1 });
  await add.getByLabel("Start").fill("08:00");
  await add.getByLabel("End").fill("12:00");
  // The days by the keyboard: Tab goes from one to the next, Space chooses.
  const first = add.getByRole("checkbox", { name: monday.weekDay, exact: true });
  await first.focus();
  await page.keyboard.press("Space");
  await expect(first).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const third = add.getByRole("checkbox", { name: wednesday.weekDay, exact: true });
  await expect(third).toBeFocused();
  await page.keyboard.press("Space");
  await expect(third).toBeChecked();
  await expect(add.getByRole("button", { name: "Add 2 shifts" })).toBeEnabled();
  // Meanwhile, elsewhere: the same person's Monday morning is given away.
  await planOne(other, monday.iso, "10:00", "14:00");
  await add.getByRole("button", { name: "Add 2 shifts" }).click();
  const said = add.getByRole("alert");
  await expect(said).toHaveText(
    new RegExp(
      `^${monday.weekDay.replaceAll(" ", "\\s")}: not added\\. This shift and .+10:00\\sAM–2:00\\sPM overlap during 10:00\\sAM–12:00\\sPM\\.$`,
    ),
  );

  await expect(first).toHaveAttribute("aria-invalid", "true");
  await expect(first).toHaveAccessibleDescription(/not added/);
  await expect(third).not.toBeChecked();
  await expect(add.getByText("1 shift added.")).toBeVisible();
  await expect(add.getByRole("region", { name: /^Overlaps/ })).toHaveCount(0);
  // The day and what is said of it each on a whole line, not one word under another.
  expect((await said.boundingBox())!.width).toBeGreaterThan(300);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  // No longer asked for, nothing more is said of it.
  await first.uncheck();
  await expect(said).toHaveCount(0);
  await add.getByRole("button", { name: "Close" }).click();
  await expect(add).toBeHidden();
  await expect(page.locator("[data-shift]")).toHaveCount(2);
});

test("Schedule: at 1,024 and 1,280 px each day's shift opens whole beside the names, with the focus, and the week comes back as it was", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, ADMIN);
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => freeDay(16, n));
  await page.goto(`/schedule?week=${days[0]!.iso}`);
  const main = page.getByRole("main");
  const grid = main.getByRole("table");
  const panel = page.getByRole("dialog");
  await expect(grid).toBeVisible();
  const add = main.getByRole("button", { name: "Add shift", exact: true });
  await add.click();
  await panel.getByLabel("Person").selectOption({ index: 1 });
  await panel.getByLabel("Job", { exact: true }).selectOption({ index: 1 });
  for (const { weekDay } of days)
    await panel.getByRole("checkbox", { name: weekDay, exact: true }).check();
  await panel.getByRole("button", { name: "Add 7 shifts" }).click();
  const cards = grid.locator("[data-shift]");
  await expect(cards).toHaveCount(7);
  // Without the toast, which stays while its Undo has the focus.
  await page.reload();
  await expect(cards).toHaveCount(7);
  const names = () =>
    grid.locator("thead th").evaluateAll((all) =>
      all.map((th) => {
        const { x, right } = th.getBoundingClientRect();
        const seen = getComputedStyle(th).visibility === "visible";
        return { says: th.textContent, x: Math.round(x), right, seen };
      }),
    );
  const edge = (el: Locator) =>
    el.evaluate((one) => getComputedStyle(one).borderTopWidth);
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForLoadState("networkidle");
    const were = await names();
    const stood = await standing(grid);
    const button = (await add.boundingBox())!;
    expect(await edge(add), "Add shift is the red one").toBe("0px");
    for (const day of days) {
      const card = cards.filter({ hasText: day.weekDay });
      await card.click();
      await expect(headOf(panel)).toContainText(day.weekDay);
      const over = (await panel.boundingBox())!.x;
      const box = (await card.boundingBox())!;
      expect(box.x + box.width, `${day.weekDay} at ${width}`).toBeLessThanOrEqual(over);
      await expect(card).toBeFocused();
      await expect(card).toHaveAttribute("aria-current", "true");
      // The names, the rows and the page where they stood; the days move by whole columns.
      const now = await names();
      expect(now.map((c) => c.x)).toEqual(were.map((c) => c.x));
      expect(now.map((c) => c.says).sort()).toEqual(were.map((c) => c.says).sort());
      for (const c of now) expect(c.seen, `${c.says}`).toBe(c.right <= over);
      const rows = (all: string[]) => all.filter((_, n) => n < 2 || n > 8);
      expect(rows(await standing(grid))).toEqual(rows(stood));
      // Save has the red; the button that gave it up is no wider and no narrower.
      expect(await edge(add)).toBe("1px");
      expect(await add.boundingBox()).toEqual(button);
      await panel.getByRole("button", { name: "Close" }).click();
      await expect(panel).toBeHidden();
      await expect(card).toBeFocused();
      expect(await names(), "the week as it was").toEqual(were);
    }
  }
  // A reload keeps the shift open and its place; Back closes it.
  const last = cards.filter({ hasText: days[6]!.weekDay });
  await last.click();
  await expect(panel).toBeVisible();
  const open = await names();
  await page.reload();
  await expect(headOf(panel)).toContainText(days[6]!.weekDay);
  await expect.poll(names).toEqual(open);
  await panel.getByRole("button", { name: "Close" }).click();
  await last.click();
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(last).toBeFocused();
  // An address of a shift that is not there opens nothing, and says so.
  await page.goto(
    `/schedule?week=${days[0]!.iso}&shift=00000000-0000-7000-8000-000000000999`,
  );
  await expect(page.locator("[data-toast]")).toContainText(
    "This shift was removed on another screen.",
  );
  await expect(panel).toBeHidden();
  await expect(page).not.toHaveURL(/shift=/);
});

test("Schedule: under the job a shift is on stand its address and its notes, line by line, and those of another job once it is chosen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const id = await planOne(page, freeDay(24).iso, "08:00", "12:00");
  const panel = page.getByRole("dialog");
  const job = panel.getByLabel("Job", { exact: true });
  await page.locator(`[data-shift="${id}"]`).click();
  const harbor = await job
    .locator("option")
    .filter({ hasText: "Harbor View unit 4B" })
    .getAttribute("value");
  await panel.getByRole("button", { name: "Close" }).click();
  const lines = Array.from({ length: 9 }, (_, n) => `Line ${n + 1} for the crew`);
  await elsewhere(page, "job.update", { jobId: harbor, notes: lines.join("\n") });
  await page.reload();
  await page.locator(`[data-shift="${id}"]`).click();
  await job.selectOption({ label: "Whitmore exterior repaint" });
  await expect(panel.getByText("This job has no location yet.")).toHaveCount(0);
  await expect(panel.locator("dl").first()).not.toContainText("Line 1 for the crew");
  await job.selectOption(harbor);
  await expect(panel.getByText("This job has no location yet.")).toBeVisible();
  await expect(job).toHaveAccessibleDescription("This job has no location yet.");
  await expect(panel.locator("dl").first()).toContainText("200 Allens Ave");
  const notes = panel.getByRole("group", { name: "Notes for the crew" });
  expect((await notes.innerText()).split("\n")).toEqual(lines);
  // Part of them in view, the rest by the keyboard too.
  await notes.focus();
  await page.keyboard.press("End");
  await expect.poll(() => notes.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await elsewhere(page, "job.update", { jobId: harbor, notes: null });
});

test("Schedule: Copy last week names each person's jobs and days, creates as many as its button says, and takes the copy back whole", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await planOne(page, freeDay(18).iso, "08:00", "12:00", 1);
  await planOne(page, freeDay(18).iso, "13:00", "17:00", 2);
  await page.goto(`/schedule?week=${freeDay(19).iso}`);
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const cards = main.locator("[data-shift]");
  const copy = main.getByRole("button", { name: "Copy last week" });
  await copy.click();
  await expect(
    panel.getByRole("heading", { name: "2 shifts will be created" }),
  ).toBeVisible();
  await expect(panel.getByText(/^Mon · 8:00\sAM–12:00\sPM$/)).toBeVisible();
  await expect(panel.getByText(/^Mon · 1:00.*–5:00\sPM$/)).toBeVisible();
  await panel.getByRole("button", { name: "Create 2 shifts" }).click();
  await expect(page.getByText("Created 2 shifts.")).toBeVisible();
  await expect(cards).toHaveCount(2);
  // Again: both are left out with why, there is nothing to create, and the copy can go.
  await copy.click();
  await expect(
    panel.getByRole("heading", { name: "2 shifts are left out" }),
  ).toBeVisible();
  await expect(panel.getByText(/12:00\sPM · already there$/)).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Create/ })).toHaveCount(0);
  const undo = footOf(panel).getByRole("button", { name: "Undo copy of 2 shifts" });
  // Someone clocked in on one of them first: said of the copy, which stays.
  const refuse = "**/api/trpc/**shift.copyUndo**";
  await page.route(refuse, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([
        { result: { data: { json: { result: "rejected", code: "locked" } } } },
      ]),
    }),
  );
  await undo.click();
  await panel.getByRole("button", { name: "Undo copy of 2 shifts" }).click();
  await expect(
    panel.getByText(
      "A copy of 2 shifts cannot be undone: someone has clocked in on one of them.",
    ),
  ).toBeVisible();
  await page.unroute(refuse);
  await undo.click();
  await panel.getByRole("button", { name: "Undo copy of 2 shifts" }).click();
  await expect(page.getByText("Removed 2 shifts.")).toBeVisible();
  await expect(cards).toHaveCount(0);
});

test("axe finds nothing on Schedule: its week both ways, a shift, a started one, a new one that overlaps, and the copy, in both languages", async ({
  page,
}) => {
  test.setTimeout(400_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const week = freeDay(20);
  const id = await planOne(page, week.iso, "08:00", "12:00");
  const panel = page.getByRole("dialog");
  const found: string[] = [];
  for (const lang of ["en", "es"] as const) {
    await inLanguage(page, lang);
    for (const width of [1280, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const look = async (what: string) => {
        await page.waitForLoadState("networkidle");
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations)
          found.push(`${lang} ${what} at ${width}: ${v.id} ${v.nodes[0]?.target}`);
        if (width !== 390) return;
        // On a phone it is reached in the order it is seen, and runs nowhere sideways at 320.
        const at = (await panel.count()) > 0 ? panel : page.getByRole("main");
        for (const wrong of await outOfOrder(at)) found.push(`${lang} ${what}: ${wrong}`);
        await resized(page, 320, 900);
        const by = await at.evaluate(
          (el) =>
            Math.max(el.scrollWidth, document.documentElement.scrollWidth) -
            document.documentElement.clientWidth,
        );
        if (by > 0) found.push(`${lang} ${what} at 320: ${by} px sideways`);
        await resized(page, 390, 900);
      };
      for (const view of ["", "?view=jobsite"]) {
        await page.goto(`/schedule${view}`);
        await expect(page.getByRole("main").getByRole("table")).toBeVisible();
        await look(`the week ${view}`);
      }
      await page.goto(`/schedule?week=${week.iso}&shift=${id}`);
      await expect(panel).toBeVisible();
      await look("a shift");
      // Only a phone's clock-in starts a shift: the server's answer is given as started here.
      const weeks = "**/api/trpc/**shift.week**";
      await page.route(weeks, async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replaceAll(
          '"locked":false',
          '"locked":true',
        );
        await route.fulfill({ response, body });
      });
      await page.goto(`/schedule?week=${freeDay(21).iso}`);
      await page
        .getByRole("button", {
          name: lang === "en" ? "Previous week" : "Semana anterior",
        })
        .click();
      await page.locator(`[data-shift="${id}"]`).click();
      await expect(
        panel.getByRole("heading", { name: lang === "en" ? "Started" : "Empezado" }),
      ).toBeVisible();
      await look("a started shift");
      await page.unroute(weeks);
      await page.goto(`/schedule?week=${week.iso}&do=shift`);
      await panel.locator("select").nth(0).selectOption({ index: 1 });
      await panel.locator("select").nth(1).selectOption({ index: 1 });
      await panel.locator('input[type="time"]').nth(0).fill("09:00");
      await panel.locator('input[type="time"]').nth(1).fill("11:00");
      await panel.getByRole("checkbox").nth(0).check();
      await panel.getByRole("checkbox").nth(1).check();
      await expect(panel.getByRole("region")).toHaveCount(1);
      await look("a new shift that overlaps");
      await page.goto(`/schedule?week=${freeDay(21).iso}`);
      await page
        .getByRole("button", { name: lang === "en" ? "Copy last week" : /^Copiar/ })
        .click();
      await expect(panel.getByRole("listitem").first()).toBeVisible();
      await look("the copy");
    }
  }
  expect(found).toEqual([]);
});

test("People: Sign out everywhere asks first, says when it was not done, and pressed again it is", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog");
  const act = panel.getByRole("button", { name: "Sign out everywhere" });
  const question = panel.getByRole("group", { name: "Sign out everywhere" });

  // Not in an admin's panel, nor in that of a person who has never signed in.
  const own = (await page.locator("header summary").innerText()).trim();
  for (const name of [own, "Sam Carter"]) {
    await main
      .getByRole("button", { name: `Open ${name}`, exact: true })
      .first()
      .click();
    await expect(panel.getByRole("heading", { name: "What they can do" })).toBeVisible();
    await expect(act).toHaveCount(0);
    await panel.getByRole("button", { name: "Close" }).click();
  }

  // It says what it does, and does nothing before the answer.
  const writes = "**/api/trpc/**signOutEverywhere**";
  let asked = 0;
  await page.route(writes, async (route) => {
    asked += 1;
    await route.abort();
  });
  await main
    .getByRole("button", { name: "Open Luis Herrera", exact: true })
    .first()
    .click();
  await act.click();
  await expect(question).toContainText(
    "Luis Herrera is signed out of every phone and browser within a minute",
  );
  await expect(question).toContainText("Nothing they recorded is lost.");
  expect(asked).toBe(0);

  // The provider or the connection failed: never said as done.
  await question.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(
    panel.getByRole("alert").filter({ hasText: "they may still be signed in" }),
  ).toBeVisible();
  expect(asked).toBe(1);

  await page.unroute(writes);
  await act.click();
  await question.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Signed out everywhere." }),
  ).toBeVisible();
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

test("two quick presses on Deactivate only ask: the second, a mouse's or a finger's, answers nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  let asked = 0;
  await page.route("**/api/trpc/**deactivate**", async (route) => {
    asked += 1;
    await route.abort();
  });
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Luis Herrera", exact: true })
    .click();
  const panel = page.getByRole("dialog");
  const act = panel.getByRole("button", { name: "Deactivate", exact: true });
  const question = panel.getByRole("group", { name: "Deactivate" });
  await act.scrollIntoViewIfNeeded();

  // A double click opens the question in the panel's foot. Had its own Deactivate come to
  // stand under the pointer, the second press of the two would have landed on it.
  await act.dblclick();
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: "Deactivate", exact: true })
    .dispatchEvent("click", { detail: 2 });
  await expect(question).toBeVisible();
  expect(asked, "the second of two presses is no answer").toBe(0);
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);

  // Two quick taps in Safari on a phone, where each says it is the first.
  await act.evaluate(async (button) => {
    const tap = (on: Element) => {
      on.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }),
      );
      on.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
      );
    };
    const asking = () =>
      button
        .closest("dialog")!
        .querySelector('[role="group"][aria-label="Deactivate"] button');
    tap(button);
    while (asking() === null) await new Promise(requestAnimationFrame);
    tap(asking()!);
  });
  await expect(question).toBeVisible();
  expect(asked, "nobody was deactivated").toBe(0);

  // A press of its own is the answer.
  await question.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect.poll(() => asked).toBe(1);
});

test("People: an empty field where there is no number asks about nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Omar Haddad", exact: true })
    .click();
  const person = page.getByRole("dialog");
  const number = person.locator('input[type="tel"]');
  const change = person.getByRole("button", { name: "Change the sign-in number" });
  const save = person.getByRole("button", { name: "Save", exact: true });
  const question = person.getByRole("group", { name: "Change the sign-in number" });
  await change.click();
  const had = await number.inputValue();
  const answer = async (to: string) => {
    await number.fill(to);
    await save.click();
    await expect(question).toContainText("signed out everywhere");
    await question.getByRole("button", { name: "Change the sign-in number" }).click();
    await expect(
      person.getByRole("status").filter({ hasText: "Changed." }),
    ).toBeVisible();
    await expect(change).toBeFocused();
    await change.click();
  };
  await answer("");
  // There is none left to take away: no question, and none that says they are signed out.
  await save.click();
  await expect(question).toHaveCount(0);
  await expect(
    person.getByRole("status").filter({ hasText: "No change." }),
  ).toBeVisible();
  await answer(had);
  await expect(number).toHaveValue(had);
});

test("People: an address edited after the question is asked is asked about again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, ADMIN);
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("people.setEmail")) sent.push(r.url());
  });
  await page.goto("/people");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Open Tom Nguyen", exact: true })
    .click();
  const person = page.getByRole("dialog");
  const email = person.locator('input[type="email"]');
  const question = person.getByRole("group", { name: "Change the email" });
  await person.getByRole("button", { name: "Change the email" }).click();
  // The one already there signs nobody out unless their sign-in has to be corrected, and
  // the question says when it does.
  await email.press("Enter");
  await expect(question).toContainText("already has tom.nguyen@demo.invalid");
  await expect(question).toContainText(
    "If it does not, it is corrected, and they are signed out everywhere.",
  );
  await email.fill("tom.first@demo.invalid");
  await email.press("Enter");
  await expect(question).toContainText("tom.first@demo.invalid");
  // Typed over: the question goes, and Enter asks about what is there now.
  await email.fill("tom.second@demo.invalid");
  await expect(question).toHaveCount(0);
  await email.press("Enter");
  await expect(question).toContainText("tom.second@demo.invalid");
  expect(sent, "nothing is changed by Enter alone").toEqual([]);
  await person.getByRole("button", { name: "Close" }).click();
});

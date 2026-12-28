// The office's sign-in against Clerk's development instance, in a real browser on this
// machine (clerk.config.ts, run by `scripts/staging.sh local`). What no unit test can see:
// the form only exists where Clerk is the identity, and its every step is Clerk's answer.
// Each test is named for what a person sees.
import { join } from "node:path";

import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";

import { LAST_ADDRESS_KEY } from "../src/app/(auth)/sign-in/last-address";
import { clerk, READDRESS_PHONE, readdressLogin } from "./clerk-fixtures";
import { submit } from "./panel";
import { noBadge, viewportOf, WIDTHS } from "./reach";
import { signInByTicket } from "./ticket-session";
import { mintTicket } from "./tickets";

// The sign-in page with Clerk loaded in it: before that, the form has nothing to ask with.
async function openSignIn(page: Page, path = "/sign-in"): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(
    () => (window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded === true,
    undefined,
    { timeout: 60_000 },
  );
}

// The page asks Clerk for a passkey by itself as it opens, for the offer the browser makes in
// the field, and that starts a sign-in of its own. Held here, as a slow connection holds it,
// until the test lets it go: a press can come before its answer or after it.
const startsSignIn = (request: Request) =>
  new URL(request.url()).pathname === "/v1/client/sign_ins";
const isOffer = (request: Request) =>
  startsSignIn(request) && request.postData()?.includes("strategy=passkey") === true;
async function holdOffer(page: Page): Promise<() => void> {
  let letGo!: () => void;
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(
    (url) => url.pathname === "/v1/client/sign_ins",
    async (route) => {
      if (isOffer(route.request())) await held;
      await route.continue();
    },
  );
  return letGo;
}

// Google's page itself is never loaded: that the browser asks for it is the answer.
async function pressGoogle(page: Page): Promise<{ asked: Promise<Request> }> {
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  const asked = page.waitForRequest(
    (request) => new URL(request.url()).host === "accounts.google.com",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: "Continue with Google" }).click();
  return { asked };
}

// One of the suite's two people signed in by a single-use ticket, made with the development
// instance's key for this run alone: their numbers are asked for no code (Clerk limits and
// locks a number asked too often), and the ticket is never printed.
// On staging (passkey.config.ts) the admin's ticket is made by `scripts/staging.sh` and
// handed over instead: the key stays with the script.
async function signInAs(page: Page, phone: string): Promise<void> {
  const given = phone === ADMIN_PHONE ? (process.env.E2E_ADMIN_TICKET ?? "") : "";
  if (given !== "") {
    expect(await signInByTicket(page, given), "the ticket signs in").toBe(true);
    return;
  }
  const made = await mintTicket(
    { secretKey: process.env.CLERK_SECRET_KEY ?? "", fetch },
    phone,
  );
  if (!made.ok) throw new Error(`no sign-in ticket: ${made.failure}`);
  expect(await signInByTicket(page, made.ticket), "the ticket signs in").toBe(true);
}
const ADMIN_PHONE = process.env.E2E_ADMIN_PHONE ?? "";

// The account menu in the office's header, which only a person added by a company is drawn.
const account = (page: Page) => page.getByRole("banner").locator("summary");

// A device's own lock, as Chromium's virtual authenticator: it holds a passkey made on this
// page and answers for it at once, as a laptop's fingerprint reader would.
async function addAuthenticator(context: BrowserContext, page: Page): Promise<void> {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

test.describe.configure({ mode: "serial" });

test("Continue with Google, pressed as the page opens, leaves for accounts.google.com", async ({
  page,
}) => {
  const letGo = await holdOffer(page);
  await openSignIn(page);
  const { asked } = await pressGoogle(page);
  letGo();
  await asked;
});

// An address nobody's login holds, at Clerk's reserved test domain: no mail is ever sent.
const NOBODY = "nobody.invited+clerk_test@example.com";
const NOT_ADDED = "No company has added this sign-in. Ask the office.";

test("an address filled before the script arrives is kept and answered", async ({
  page,
}) => {
  // The page's scripts are held back until the field has been filled, as a slow phone or a
  // password manager fills it before the page is the browser's.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/_next/static/chunks/**", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/sign-in", { waitUntil: "commit" });
  const field = page.locator("#sign-in-address");
  await field.fill(NOBODY);
  release();
  await page.waitForFunction(
    () => (window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded === true,
    undefined,
    { timeout: 60_000 },
  );
  await expect(field).toHaveValue(NOBODY);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.locator("#sign-in-note")).toHaveText(NOT_ADDED);
});

test("an unknown email is told to ask the office, and so is a Google account nobody holds", async ({
  page,
}) => {
  await openSignIn(page);
  await page.locator("#sign-in-address").fill(NOBODY);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.locator("#sign-in-note")).toHaveText(NOT_ADDED);
  // Still the first step: nothing was sent, so there is no code to ask for.
  await expect(page.locator("#sign-in-code")).toHaveCount(0);

  // The callback page with no sign-in behind it: back to the form, told it failed and not
  // that the account is unknown, which only Clerk's answer can say; no field is marked.
  await page.goto("/sign-in/sso-callback");
  await page.waitForURL(
    (url) => url.pathname === "/sign-in" && url.search.includes("refused"),
  );
  await expect(page.locator("#sign-in-note")).toHaveText(
    "That did not go through. Check your connection and try again.",
  );
  await expect(page.locator("#sign-in-address")).toHaveAttribute("aria-invalid", "false");
});

test("when Clerk's script never arrives, the form and the Google return say so", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.route("**/npm/@clerk/**", (route) => route.abort());
  await page.goto("/sign-in");
  await expect(page.locator("#sign-in-note")).toHaveText(
    "Sign-in could not load. Check your connection, then reload this page.",
    { timeout: 20_000 },
  );
  await page.goto("/sign-in/sso-callback");
  await expect(page.getByText("Sign-in could not load.", { exact: false })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("link", { name: "Back to sign-in" })).toBeVisible();
  await expect(page.getByText("Signing you in…")).toHaveCount(0);
});

// Clerk's library can be there before the page's own script, and what the server drew says that
// it is on its way: were the browser's first draw another, React would draw the form anew.
for (const path of ["/sign-in", "/signed-out?redirect_url=%2Ftoday"])
  test(`an address typed on ${path} stays when Clerk is there before the page's own script`, async ({
    page,
  }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/_next\/static\/chunks\/app\/.*page\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(path, { waitUntil: "commit" });
    const field = page.locator("#sign-in-address");
    await field.fill(NOBODY);
    await page.waitForFunction(
      () =>
        (window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded === true,
      undefined,
      { timeout: 60_000 },
    );
    release();
    await expect(page.getByRole("button", { name: "Send me a code" })).toBeEnabled({
      timeout: 30_000,
    });
    await expect(field).toHaveValue(NOBODY);
  });

// Here and not beside its pair: Clerk takes five new sign-ins in ten seconds from one place
// (Clerk's docs, read 2026-12-24), and the test above starts none.
test("Continue with Google, pressed once the page has settled, leaves for accounts.google.com", async ({
  page,
}) => {
  await openSignIn(page);
  // The page's own request is answered, and the sign-in it started is the one held.
  await page.waitForFunction(() => {
    const { Clerk } = window as unknown as {
      Clerk?: { client?: { signIn?: { id?: string } } };
    };
    return Clerk?.client?.signIn?.id !== undefined;
  });
  const { asked } = await pressGoogle(page);
  await asked;
});

test.describe("in Spanish on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: "es-US" });

  test("the form is in Spanish at 390 wide, and nothing scrolls sideways", async ({
    page,
  }) => {
    await openSignIn(page);
    await expect(page.getByRole("heading", { name: "Acceso del equipo" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continuar con Google" }),
    ).toBeVisible();
    await page.locator("#sign-in-address").fill(NOBODY);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("#sign-in-note")).toHaveText(
      "Ninguna empresa ha agregado este acceso. Pregunta en la oficina.",
    );
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(sideways, "the page is wider than the screen").toBe(false);
  });
});

// A passkey's own states, which no other run reaches, pictured where LOOK_DIR names a
// folder, in both languages by the menu's own switch, which keeps what the page says. Never
// on staging (a ticket handed over), and in Settings the passkeys alone: the page beside
// them names the number signed in with.
async function picture(
  page: Page,
  name: string,
  of: Locator = page.locator("body"),
): Promise<void> {
  const dir = process.env.LOOK_DIR ?? "";
  if (dir === "" || (process.env.E2E_ADMIN_TICKET ?? "") !== "") return;
  const was = page.viewportSize()!;
  await noBadge(page);
  for (const [lang, other] of [
    ["en", "Español"],
    ["es", "English"],
  ] as const) {
    for (const width of WIDTHS) {
      await page.setViewportSize(viewportOf(width));
      await of.screenshot({ path: join(dir, `${width}-${lang}-${name}.png`) });
    }
    await page.setViewportSize(was);
    await account(page).click();
    await page.getByRole("button", { name: other }).click();
  }
}

test("an admin is offered a passkey on Today, signs in with it, and removes it", async ({
  page,
  context,
}) => {
  await addAuthenticator(context, page);
  await signInAs(page, ADMIN_PHONE);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Passkeys" });
  await expect(section.getByRole("heading", { name: "Passkeys" })).toBeVisible();
  // Whatever an earlier run left behind is cleared first: the run starts from none.
  const removeAll = async () => {
    const remove = section.getByRole("button", { name: "Remove", exact: true });
    while ((await remove.count()) > 0) {
      await remove.first().click();
      await section
        .getByRole("group", { name: "Remove" })
        .getByRole("button", { name: "Remove" })
        .click();
      await expect(section.getByText("Passkey removed.")).toBeVisible();
    }
    await expect(section.getByText("No passkeys yet.")).toBeVisible();
  };
  await removeAll();

  // A ticket's session counts as just signed in (Clerk's factorVerificationAge is [0, -1]),
  // so Today makes the offer it makes after a code.
  await page.goto("/today");
  const band = page.getByRole("region", { name: "Passkeys" });
  await expect(band.getByRole("button", { name: "Add a passkey" })).toBeVisible();
  await picture(page, "passkey-offer");
  await band.getByRole("button", { name: "Add a passkey" }).click();
  await expect(
    band.getByText("Passkey added. Next time, choose Use a passkey."),
  ).toBeVisible();
  await picture(page, "passkey-added");
  await page.goto("/settings");
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await picture(page, "passkeys", page.locator('[aria-labelledby="settings-passkeys"]'));

  await account(page).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/sign-in");
  // The button, alone: a browser that offers no passkey in the field (some do not), so the
  // field's own offer, which this authenticator would answer by itself, never starts.
  await page.addInitScript(() => {
    window.PublicKeyCredential.isConditionalMediationAvailable = async () => false;
  });
  await openSignIn(page);
  await page.getByRole("button", { name: "Use a passkey" }).click();
  await page.waitForURL((url) => url.pathname === "/today");
  await expect(account(page)).toBeVisible();

  await page.goto("/settings");
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await removeAll();
});

// Signed out: the sign-in page, and nobody signed in as Clerk has it.
async function signedOut(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === "/sign-in");
  await page.waitForFunction(
    () => (window as unknown as { Clerk?: { user?: unknown } }).Clerk?.user === null,
  );
}

// Back, to the page its person signed out on: nobody is there, so the office leaves it for
// plain sign-in, which promises to open nothing again (session-gate.tsx). It is the same page
// of the browser's until then: words drawn for a moment and then taken away count as shown,
// and are remembered past the fresh page sign-in is.
async function backShowsNothing(page: Page, path: string, theirs: string): Promise<void> {
  await page.evaluate((words) => {
    new MutationObserver(() => {
      if (document.body.innerText.includes(words)) sessionStorage.setItem("drawn", "yes");
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }, theirs);
  await page.evaluate(
    (on) =>
      window.addEventListener("popstate", () => {
        if (window.location.pathname === on) sessionStorage.setItem("back", "yes");
      }),
    path,
  );
  await page.goBack({ waitUntil: "commit" });
  await page.waitForFunction(
    () =>
      sessionStorage.getItem("back") === "yes" && window.location.pathname === "/sign-in",
  );
  await expect(page.getByRole("heading", { name: "Team sign-in" })).toBeVisible();
  expect(new URL(page.url()).search, "nothing is promised").toBe("");
  await expect(account(page)).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText(theirs);
  expect(
    await page.evaluate(() => sessionStorage.getItem("drawn")),
    "words of theirs were drawn, if only for a moment",
  ).toBeNull();
}

for (const pressed of ["once Clerk has loaded", "before Clerk has loaded"] as const) {
  test(`Back after Sign out pressed ${pressed} shows nothing of the person who signed out`, async ({
    page,
  }) => {
    await signInAs(page, ADMIN_PHONE);
    // Clerk has loaded once its API has answered who is signed in, and goes on without the
    // answer after seven seconds (clerk-js 6.43.1, read 2026-12-24): held back, it is a slow
    // connection, or someone quick.
    let answer: () => void = () => undefined;
    if (pressed === "before Clerk has loaded") {
      const held = new Promise<void>((resolve) => (answer = resolve));
      await page.route(
        (url) => url.pathname === "/v1/client",
        async (route) => {
          await held;
          await route.continue();
        },
      );
    }
    await page.goto("/people");
    const row = page.getByRole("main").getByRole("table").getByRole("rowheader").first();
    await expect(row).toBeVisible();
    const person = (await row.innerText()).trim();
    const loaded = () =>
      (window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded === true;
    if (pressed === "once Clerk has loaded") await page.waitForFunction(loaded);
    await account(page).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    if (pressed === "before Clerk has loaded")
      expect(await page.evaluate(loaded), "Clerk has not loaded yet").toBe(false);
    answer();
    await signedOut(page);
    await backShowsNothing(page, "/people", person);
  });
}

test("a save answered after Sign out brings nothing back for Back to show", async ({
  page,
  context,
}) => {
  await signInAs(page, ADMIN_PHONE);
  await page.goto("/invoices?do=invoice");
  const form = page.getByRole("form", { name: "New invoice" });
  await form.locator("#invoice-job").selectOption({ index: 1 });
  await submit(page).click();
  await page.waitForURL((url) => /^\/invoices\/[0-9a-f-]{36}$/.test(url.pathname));
  const draft = new URL(page.url()).pathname;
  const title = await page.getByRole("heading", { level: 1 }).innerText();

  // Changed on another screen meanwhile: the save is refused, and the draft as it is stored
  // comes with the refusal, to be shown.
  await page.getByLabel("Tax").fill("1.00");
  const other = await context.newPage();
  await other.goto(draft);
  await other.waitForLoadState("networkidle");
  await other.getByLabel("Tax").fill("2.00");
  await other.getByRole("button", { name: "Save draft" }).click();
  await expect(other.getByText("Draft saved.")).toBeVisible();
  await other.close();
  const isSave = (url: URL | string) => String(url).includes("invoice.update");
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(isSave, async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  const refused = page.waitForResponse((response) => isSave(response.url()));
  await page.getByRole("button", { name: "Save draft" }).click();
  await account(page).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signedOut(page);
  answer();
  expect(await (await refused).text()).toContain('"stale"');
  await backShowsNothing(page, draft, title);
});

test("a worker whose phone is lost is signed out everywhere, and so is one given an email by the office", async ({
  page,
  browser,
}) => {
  test.setTimeout(420_000);
  const name = "Readdress Fixture";
  const email = "readdress.fixture+clerk_test@example.com";
  await signInAs(page, ADMIN_PHONE);
  await page.goto("/people");
  await page.getByRole("button", { name: "Invite a person" }).click();
  const form = page.getByRole("form", { name: "Invite a person" });
  await form.getByLabel("Mobile number").fill(READDRESS_PHONE.slice(2));
  await form.getByLabel("Name").fill(name);
  await submit(page).click();
  await expect(page.getByRole("dialog", { name })).toContainText(
    "They have not signed in yet.",
  );

  // The worker, in a browser of their own. Their first request binds their login to the row.
  const asks = (at: Page) =>
    at.evaluate(async () => (await fetch("/api/trpc/me.get")).status);
  const theirs = await browser.newContext();
  const lost = await theirs.newPage();
  await signInAs(lost, READDRESS_PHONE);
  expect(await asks(lost), "signed in, they are answered").toBe(200);

  // Clerk holds no session of theirs at once. A token already issued is verified without a
  // call to Clerk and lives a minute at most: their next request after it is refused.
  const isOut = async (at: Page) => {
    const login = await readdressLogin();
    expect(login, "the suite's login exists").not.toBeNull();
    const live = (await clerk(
      `/sessions?${new URLSearchParams({ user_id: login!.id, status: "active" }).toString()}`,
    )) as unknown[];
    expect(live, "no active session at Clerk").toHaveLength(0);
    await expect.poll(() => asks(at), { timeout: 90_000, intervals: [5_000] }).toBe(401);
  };

  // The number stays theirs and nothing is changed. That the office says it was done is
  // also Clerk's answer for the phone app's keys: the act fails when they cannot be read.
  // The page is opened again first, since it was read before they had ever signed in.
  await page.goto("/people");
  await page.getByRole("button", { name: `Open ${name}` }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Sign out everywhere" }).click();
  await panel
    .getByRole("group", { name: "Sign out everywhere" })
    .getByRole("button", { name: "Sign out everywhere" })
    .click();
  await expect(
    panel.getByText("Signed out everywhere. They sign in again with the same address."),
  ).toBeVisible();
  await isOut(lost);
  await theirs.close();

  // On another phone, with the same number.
  const replaced = await browser.newContext();
  const worker = await replaced.newPage();
  await signInAs(worker, READDRESS_PHONE);
  expect(await asks(worker), "signed in again, they are answered").toBe(200);

  const change = async (to: string, done: string) => {
    await panel.getByRole("button", { name: "Change the email" }).click();
    await panel.getByLabel("Email", { exact: true }).fill(to);
    await panel.getByRole("button", { name: "Save", exact: true }).click();
    await panel
      .getByRole("group", { name: "Change the email" })
      .getByRole("button", { name: "Change the email" })
      .click();
    await expect(panel.getByText(done)).toBeVisible();
  };
  await change(email, "Changed. They are signed out, and sign in with it from now on.");
  await isOut(worker);
  await replaced.close();

  // A code asked for the moment the page is ready, before its own request for a passkey is
  // answered, is checked where it was sent: a wrong one is said to be wrong, and not that the
  // connection failed. (The right one is nobody's to know: the instance's test mode is off.)
  // Then "Use a different number or email": the address this browser kept is gone from it, and
  // the field to type another in shows.
  const shared = await browser.newContext();
  const desk = await shared.newPage();
  await openSignIn(desk);
  const kept = () => desk.evaluate((key) => localStorage.getItem(key), LAST_ADDRESS_KEY);
  await desk.evaluate(
    ([key, value]) => localStorage.setItem(key!, value!),
    [LAST_ADDRESS_KEY, email],
  );
  const letGo = await holdOffer(desk);
  await openSignIn(desk);
  await desk.getByRole("button", { name: "Send a code to the email ending" }).click();
  // Longer than Clerk takes to send a code: a form that did not wait has sent its own by now,
  // and the passkey's answer lands last.
  await desk.waitForTimeout(1_500);
  const answered = desk
    .waitForResponse((r) => isOffer(r.request()))
    .then(() => performance.now());
  const asked = desk
    .waitForRequest((r) => startsSignIn(r) && !isOffer(r), { timeout: 15_000 })
    .then(
      () => performance.now(),
      () => null,
    );
  letGo();
  const answeredAt = await answered;
  await expect(desk.getByLabel("Code", { exact: true })).toBeVisible();
  await desk.getByLabel("Code", { exact: true }).fill("000000");
  await expect(desk.locator("#sign-in-note")).toHaveText(
    "That code did not work. Check it, or ask for a new one.",
  );
  // On the passkey's answer, and not at the end of the time a press would wait for it.
  const askedAt = await asked;
  expect(askedAt, "asked for after the passkey's was let go").not.toBeNull();
  expect(askedAt! - answeredAt).toBeGreaterThanOrEqual(0);
  expect(askedAt! - answeredAt).toBeLessThan(2_000);
  expect(await kept()).toBe(email);
  await desk.getByRole("button", { name: "Use a different number or email" }).click();
  await expect(desk.getByLabel("Mobile number or email")).toBeVisible();
  expect(await kept()).toBeNull();
  await shared.close();

  // Taken away again, so the next run starts where this one did.
  await change("", "Changed. They are signed out, and sign in with it from now on.");
});

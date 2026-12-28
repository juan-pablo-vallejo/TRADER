// The frame every screen sits in: three layouts, and which host's `/` is whose. Read from
// the files themselves where the fact is one of structure: a public page that imported the
// session frame would load Clerk for every visitor.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ADMIN_DESTINATIONS } from "../src/app/destinations";
import { addressFor, getAppUrl, listedOrigins } from "../src/server/addresses";
import { isPublicPath, OFFICE_HOME, PUBLIC_PATHS } from "../src/server/sign-in-paths";

const at = (path: string) =>
  fileURLToPath(new URL(`../src/app/${path}`, import.meta.url));
const read = (path: string) => readFileSync(at(path), "utf8");

describe("the three layouts", () => {
  it("keeps Clerk and the query client out of the public pages", () => {
    for (const file of [
      "(public)/layout.tsx",
      "(public)/page.tsx",
      "(public)/site-header.tsx",
      "(public)/gallery.tsx",
      "(public)/pair-strip.tsx",
    ]) {
      const source = read(file);
      expect(source, file).not.toMatch(/from "@clerk|session-frame|providers|useQuery/);
    }
    // The document itself loads neither: each layout beneath it chooses.
    expect(read("layout.tsx")).not.toMatch(/from "@clerk|session-frame|providers/);
  });

  it("writes no style of its own on a public page: the one inline style is next/image's", () => {
    // A public page's policy admits a `style` attribute, for a photo's blurred stand-in,
    // and nothing else inline (csp.ts, proxy.ts). The pages still write none themselves.
    for (const file of [
      "(public)/layout.tsx",
      "(public)/page.tsx",
      "(public)/site-header.tsx",
      "(public)/gallery.tsx",
      "(public)/pair-strip.tsx",
      "(public)/public-band.tsx",
      "(public)/get/page.tsx",
      "(public)/legal-page.tsx",
      "(public)/legal-contents.tsx",
      "[...missing]/visitor-not-found.tsx",
      "(auth)/signed-out/page.tsx",
      // Sign-in too: a server with no Clerk keys serves it under the policy that admits
      // no inline style at all, so its two pictures are plain <img> as the band's mark is.
      "(auth)/sign-in-frame.tsx",
      "(auth)/sign-in/page.tsx",
      "(auth)/sign-in/sign-in-form.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/style=\{|<style\b|dangerouslySetInnerHTML/);
    }
    for (const file of ["(public)/public-band.tsx", "(auth)/sign-in-frame.tsx"]) {
      expect(read(file), file).not.toMatch(/<Image\b|import Image from "next\/image"/);
    }
  });

  it("moves a before-and-after strip with a button, never the page's address", () => {
    // A link to `#finished-0` drops the focus, moves the page and adds a step to Back;
    // the strip's control is a button that scrolls the strip alone, and the strip takes a
    // Tab stop only while it scrolls.
    const strip = read("(public)/pair-strip.tsx");
    expect(strip).toContain(
      '<button type="button" className={styles.swipe} onClick={show}>',
    );
    expect(strip).toContain("element.scrollTo({ left:");
    expect(strip).toContain("{...(scrolls && { tabIndex: 0 })}");
    expect(strip).not.toMatch(/href=|location\.|history\.|scrollIntoView/);
    expect(read("(public)/page.tsx")).not.toMatch(/#finished-|tabIndex/);
  });

  it("takes a sign-in step's in-progress word away when the step has its answer", () => {
    // "Sending…" beside a refusal says a send is under way when nothing is: the act is
    // cleared with the answer and with the failure, and kept only while leaving.
    const attempt = read("(auth)/sign-in/sign-in-form.tsx")
      .split("const attempt = async")[1]!
      .split("const sendCode")[0]!;
    expect(attempt.match(/setDoing\(act\)/g)).toHaveLength(1);
    expect(
      attempt.match(/setBusy\(false\);[\s\S]{0,260}?setDoing\(null\);/g),
    ).toHaveLength(2);
    expect(attempt.indexOf("if (answer === LEAVING) return;")).toBeLessThan(
      attempt.indexOf("setDoing(null)"),
    );
  });

  it("gives the office and sign-in the session frame, and only the office its menu", () => {
    const office = read("(office)/layout.tsx");
    const auth = read("(auth)/layout.tsx");
    for (const layout of [office, auth]) expect(layout).toMatch(/<SessionFrame[ >]/);
    // The office's screens are tabs in its header: no column of their own beside the page.
    expect(office).toContain("<Header />");
    // Behind the gate, header and all: no office is drawn for nobody (session-gate.tsx).
    expect(office.indexOf("<SessionGate>")).toBeGreaterThan(-1);
    expect(office.indexOf("<SessionGate>")).toBeLessThan(office.indexOf("<Header />"));
    expect(office.indexOf("<KeyboardRows />")).toBeLessThan(
      office.indexOf("</SessionGate>"),
    );
    expect(office).not.toContain("<Nav");
    expect(read("header.tsx")).toContain("<Nav />");
    expect(auth).not.toMatch(/<Nav|<Header/);
    // Nor anything of sign-in's own page: this layout is also around the not-found screen
    // /sign-in answers under the development identity, which must not wear its frame.
    expect(auth).not.toMatch(/data-brand|auth\.module|import [^;]*sign-in-frame/);
    expect(read("(auth)/sign-in/page.tsx")).toContain("<SignInFrame>");
  });

  it("reads no session in the not-found Next renders with every page", () => {
    // The root's not-found is drawn into each page served, the homepage included, where
    // no proxy of Clerk's has run: a session read there threw on every visit.
    const root = read("not-found.tsx");
    expect(root).not.toMatch(/first-read|next\/headers|\(office\)|async function/);
    // The one that asks whose page it is serves the addresses that are no page, alone.
    expect(read("[...missing]/not-found.tsx")).toContain("signedInRole()");
    // Nor does the root's draw the public band: Next would send its sheet with the homepage.
    for (const file of ["not-found.tsx", "public-not-found.tsx", "status-screen.tsx"]) {
      expect(read(file), file).not.toMatch(/import [^;]*(?:public-band|brand-fonts)/);
    }
  });

  it("offers nobody the office's Today from a page a visitor may be on", () => {
    // The root's boundary is also sign-in's: whoever reads it may be nobody yet.
    for (const file of ["error.tsx", "public-not-found.tsx"]) {
      expect(read(file), file).toContain('href: "/"');
      expect(read(file), file).not.toMatch(/goToToday|\/today/);
    }
    expect(read("(public)/error.tsx")).toContain('from "../error"');
    expect(read("(office)/error.tsx")).toContain("t.fallback.goToToday");
  });

  it("sets the crash page in the house's faces, and fetches none", () => {
    // Its document has no `--font-inter`: a list with a name missing and no stand-in is no
    // list at all, and the browser's serif is drawn.
    expect(read("theme.css")).toMatch(/--font: var\(--font-inter, "Inter"\)/);
    expect(read("global-error.module.css")).toContain(
      "font-family: var(--font-display);",
    );
    expect(read("global-error.tsx")).not.toMatch(/brand-fonts|next\/font|preload/);
  });

  it("puts every office screen in the office's layout", () => {
    for (const screen of [
      "schedule",
      "hours",
      "jobs",
      "customers",
      "invoices",
      "people",
      "today",
      "settings",
    ]) {
      expect(existsSync(at(`(office)/${screen}/page.tsx`)), screen).toBe(true);
    }
    expect(existsSync(at("(auth)/sign-in/page.tsx"))).toBe(true);
  });

  it("serves the font from the app itself, with its license beside it", () => {
    expect(existsSync(at("fonts/InterVariable.woff2"))).toBe(true);
    expect(read("fonts/Inter-LICENSE.txt")).toContain("SIL Open Font License");
    expect(read("layout.tsx")).toContain("next/font/local");
    // D'Sierra's two, Bodoni Moda and Inter's Latin cut: files of the app's own at fixed
    // addresses, their licenses kept, declared in one sheet that the homepage, sign-in and
    // the office (its band's title) import; the first two ask for their headline's font
    // themselves. Not next/font, whose preloads this build puts on every route.
    const web = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
    for (const file of ["BodoniModa-latin-5.3.0.woff2", "Inter-latin-5.3.0.woff2"]) {
      expect(existsSync(web(`public/fonts/${file}`)), file).toBe(true);
      expect(read("brand-fonts.css")).toContain(`url("/fonts/${file}")`);
    }
    // And Google's own, for its button on sign-in: the same way, its licence kept.
    expect(existsSync(web("public/fonts/GoogleSans-latin-500-5.3.2.woff2"))).toBe(true);
    expect(read("brand-fonts.css")).toContain(
      'url("/fonts/GoogleSans-latin-500-5.3.2.woff2")',
    );
    expect(read("fonts/GoogleSans-LICENSE.txt")).toContain("SIL Open Font License");
    for (const license of ["BodoniModa-LICENSE.txt", "Inter-LICENSE.txt"]) {
      expect(read(`fonts/${license}`), license).toContain("SIL Open Font License");
    }
    const importers = ["(public)/page.tsx", "(auth)/sign-in-frame.tsx"];
    for (const file of importers) {
      expect(read(file), file).toContain('import "../brand-fonts.css";');
      expect(read(file), file).toContain(
        'const HEADING_FONT = "/fonts/BodoniModa-latin-5.3.0.woff2";',
      );
      expect(read(file), file).toContain("preload(HEADING_FONT,");
      expect(read(file), file).not.toMatch(/from "next\/font/);
    }
    expect(read("(office)/layout.tsx")).toContain('import "../brand-fonts.css";');
    for (const file of ["layout.tsx", "(public)/layout.tsx", "(auth)/layout.tsx"]) {
      expect(read(file), file).not.toContain("brand-fonts.css");
    }
    expect(read("fonts/BodoniModa-LICENSE.txt")).toContain("SIL Open Font License");
    expect(read("(public)/layout.tsx")).not.toMatch(/from "next\/font/);
    // The office's Inter is every script it draws, 352 KB: no page is made to fetch it
    // before its own text asks.
    expect(read("layout.tsx")).toContain("preload: false");
    expect(read("(public)/home.module.css")).toContain("font-family: var(--font-home);");
    expect(read("(auth)/auth.module.css")).toContain("font-family: var(--font-home);");
    expect(read("(auth)/sign-in-frame.tsx")).toContain("data-brand");
    // And nothing beside either page's root inherits the office's face and fetches it.
    expect(read("theme.css")).toMatch(
      /html:has\(\[data-brand\]\) \{\s*font-family: system-ui, sans-serif;/,
    );
  });

  it("opens the menu on Today, then as a week is worked, with Customers beside Jobs", () => {
    // The menu draws the one list of destinations (destinations.ts).
    expect(read("nav.tsx")).toContain("destinationsOf(");
    const order = ADMIN_DESTINATIONS.map((d) => d.href);
    expect(order).toEqual([
      "/today",
      "/schedule",
      "/hours",
      "/jobs",
      "/invoices",
      "/people",
    ]);
    expect(ADMIN_DESTINATIONS[3]?.also).toEqual(["/customers"]);
  });
});

describe("the public pages", () => {
  it("are four exact addresses, and nothing of the office or the API", () => {
    expect([...PUBLIC_PATHS]).toEqual(["/", "/get", "/privacy", "/terms"]);
    for (const path of ["/", "/get", "/get/", "/privacy", "/terms"]) {
      expect([path, isPublicPath(path)]).toEqual([path, true]);
    }
    for (const path of [
      "/schedule",
      "/sign-in",
      "/api/trpc/me.get",
      "/api/ready",
      "/get/more",
      "/terms/../schedule",
      "/Terms",
      "",
    ]) {
      expect([path, isPublicPath(path)]).toEqual([path, false]);
    }
  });

  it("are passed by the proxy before Clerk's middleware is reached", () => {
    const proxy = readFileSync(
      fileURLToPath(new URL("../src/proxy.ts", import.meta.url)),
      "utf8",
    );
    const skip = proxy.indexOf(
      "if (isPublicPath(request.nextUrl.pathname)) return pass(request, null);",
    );
    expect(skip).toBeGreaterThan(0);
    expect(skip).toBeLessThan(proxy.indexOf("return clerkMiddleware("));
    // And theirs is the policy that admits a `style` attribute, by the same list.
    expect(proxy).toContain("styleAttributes: isPublicPath(request.nextUrl.pathname),");
  });
});

describe("which address a page is served at", () => {
  const PRODUCTION = {
    CLERK_AUTHORIZED_PARTIES: "https://app.jpteq.app,https://dsierrapainting.jpteq.app",
    TRADER_HOME_HOST: "dsierrapainting.jpteq.app",
  };
  const at = (
    env: Record<string, string | undefined>,
    host: string | null,
    path: string,
  ) => {
    const [pathname = "/", query] = path.split("?");
    return addressFor(env, {
      host,
      pathname,
      search: query === undefined ? "" : `?${query}`,
    });
  };
  const SERVE = { kind: "serve" };
  const to = (where: string) => ({ kind: "redirect", to: where });

  it("the home host: `/` is the homepage, and everything else answers as anywhere", () => {
    const home = "dsierrapainting.jpteq.app";
    for (const path of [
      "/",
      "/get",
      "/sign-in",
      "/schedule",
      "/hours?range=last",
      "/privacy",
    ]) {
      expect([path, at(PRODUCTION, home, path)]).toEqual([path, SERVE]);
    }
    // However the browser spelled the host.
    expect(at(PRODUCTION, "DSierraPainting.JPTEQ.app", "/")).toEqual(SERVE);
    expect(at(PRODUCTION, "dsierrapainting.jpteq.app.", "/")).toEqual(SERVE);
  });

  it("the neutral host: `/` goes to the office, and everything else is served", () => {
    const neutral = "app.jpteq.app";
    expect(at(PRODUCTION, neutral, "/")).toEqual(to("/today"));
    for (const path of ["/get", "/sign-in", "/schedule", "/invoices/abc", "/terms"]) {
      expect([path, at(PRODUCTION, neutral, path)]).toEqual([path, SERVE]);
    }
  });

  it("an unlisted host: a page goes to the same path on the first listed origin", () => {
    const stray = "trader-abc123.vercel.app";
    expect(at(PRODUCTION, stray, "/schedule")).toEqual(
      to("https://app.jpteq.app/schedule"),
    );
    expect(at(PRODUCTION, stray, "/hours?range=last&flagged=1")).toEqual(
      to("https://app.jpteq.app/hours?range=last&flagged=1"),
    );
    expect(at(PRODUCTION, stray, "/")).toEqual(to("https://app.jpteq.app/"));
    expect(at(PRODUCTION, "www.jpteq.app", "/sign-in")).toEqual(
      to("https://app.jpteq.app/sign-in"),
    );
    // Sent on, it is then the neutral host's own `/`: two steps, never a loop.
    expect(at(PRODUCTION, "app.jpteq.app", "/")).toEqual(to("/today"));
    expect(at(PRODUCTION, "app.jpteq.app", "/schedule")).toEqual(SERVE);
  });

  it("never moves the API: the phone and the readiness check name a host of their own", () => {
    for (const path of ["/api/ready", "/api/trpc/sync.pull", "/api", "/trpc/x"]) {
      expect([path, at(PRODUCTION, "trader-abc123.vercel.app", path)]).toEqual([
        path,
        SERVE,
      ]);
    }
  });

  it("no variable at all: `/` stays the homepage on whatever host asked", () => {
    for (const env of [{}, { TRADER_HOME_HOST: "" }, { TRADER_HOME_HOST: "  " }]) {
      for (const host of ["localhost:3000", "staging.example", "anything.at.all"]) {
        expect(at(env, host, "/")).toEqual(SERVE);
        expect(at(env, host, "/schedule")).toEqual(SERVE);
      }
    }
    // Staging: its one origin listed, no home host. `/` is the homepage there.
    const staging = { CLERK_AUTHORIZED_PARTIES: "https://staging.example" };
    expect(at(staging, "staging.example", "/")).toEqual(SERVE);
    expect(at(staging, "old.example", "/get")).toEqual(to("https://staging.example/get"));
  });

  it("reads only origins from the list, and serves when a request names no host", () => {
    expect(
      listedOrigins({
        CLERK_AUTHORIZED_PARTIES:
          " https://a.example , not a url,https://b.example/path ",
      }).map((o) => o.origin),
    ).toEqual(["https://a.example"]);
    expect(at(PRODUCTION, null, "/schedule")).toEqual(SERVE);
    expect(at(PRODUCTION, "", "/")).toEqual(SERVE);
    // A port is part of a host: a local server on another port is not the listed one.
    const local = { CLERK_AUTHORIZED_PARTIES: "http://localhost:3000" };
    expect(at(local, "localhost:3000", "/schedule")).toEqual(SERVE);
    expect(at(local, "localhost:4000", "/schedule")).toEqual(
      to("http://localhost:3000/schedule"),
    );
  });

  it("says where the app is got from by the deployment's own configuration", () => {
    // The host whose `/` is the homepage, where one is named.
    expect(
      getAppUrl({
        TRADER_HOME_HOST: "dsierrapainting.example",
        CLERK_AUTHORIZED_PARTIES: "https://app.example,https://dsierrapainting.example",
      }),
    ).toBe("https://dsierrapainting.example/get");
    // Else the first origin a session may be issued to: staging.
    expect(getAppUrl({ CLERK_AUTHORIZED_PARTIES: "https://staging.example" })).toBe(
      "https://staging.example/get",
    );
    // A server that names neither has no link, and a host that is not one is not used.
    expect(getAppUrl({})).toBeNull();
    expect(
      getAppUrl({ TRADER_HOME_HOST: "evil.example/x?", CLERK_AUTHORIZED_PARTIES: "" }),
    ).toBeNull();
  });

  it("is carried out by the proxy before Clerk or the page", () => {
    const proxy = readFileSync(
      fileURLToPath(new URL("../src/proxy.ts", import.meta.url)),
      "utf8",
    );
    const decided = proxy.indexOf("const address = addressFor(");
    expect(decided).toBeGreaterThan(0);
    expect(decided).toBeLessThan(proxy.indexOf("return clerkMiddleware("));
    expect(decided).toBeLessThan(proxy.indexOf("if (isPublicPath("));
  });

  it("sends a signed-in person to Today", () => {
    expect(OFFICE_HOME).toBe("/today");
  });
});

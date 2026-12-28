// What sign-in's form draws under its field, as markup and from the source where a step
// needs Clerk's answer: the refusal, whose words are its own with the mark beside them; the
// office's WhatsApp, under the two refusals that say to ask and no other; the code's hint.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { SignInForm } from "../src/app/(auth)/sign-in/sign-in-form";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";

vi.mock("../src/app/i18n", () => ({ useStrings: () => ({ t: en }) }));
vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ loaded: true }),
  useSignIn: () => ({ signIn: {} }),
}));

// Vitest reads a component's JSX as `React.createElement`; Next's build needs no such name.
beforeAll(() => void vi.stubGlobal("React", React));
afterAll(() => void vi.unstubAllGlobals());

const ASK = "https://wa.me/14015550100";
const form = (props: Partial<React.ComponentProps<typeof SignInForm>>) =>
  renderToStaticMarkup(
    React.createElement(SignInForm, {
      returnTo: "/today",
      googleBack: null,
      askHref: ASK,
      ...props,
    }),
  );
const source = readFileSync(
  fileURLToPath(new URL("../src/app/(auth)/sign-in/sign-in-form.tsx", import.meta.url)),
  "utf8",
);

describe("the form on the signed-out page", () => {
  it("opens under that page's title and sentences, with every way in it has on sign-in", () => {
    const ended = { title: en.signedOut.title, says: ["One.", "Two."] };
    const html = form({ ended });
    const plain = form({});
    expect(html).toMatch(/<h1 tabindex="-1"[^>]*>You are signed out<\/h1>/i);
    expect(html).not.toContain(en.teamSignIn);
    expect(html.indexOf("One.")).toBeLessThan(html.indexOf("Two."));
    expect(html.indexOf("Two.")).toBeLessThan(html.indexOf(en.signInForm.google));
    // From Google's button on, the two are one form.
    const from = (page: string) => page.slice(page.indexOf('<button type="button"'));
    expect(from(html)).toBe(from(plain));
  });
});

describe("the form as the server draws it", () => {
  // Here Clerk has loaded: the browser's first draw is this one too (use-served.ts).
  it("says that Clerk is on its way, whatever the browser may know already", () => {
    const html = form({});
    expect(html).toContain(en.signInForm.gettingReady);
    expect(html.match(/ disabled=""/g)).toHaveLength(2);
  });
});

describe("a refusal on sign-in", () => {
  it("is its sentence alone, with the problem's mark hidden from it", () => {
    const html = form({ googleBack: "google_refused" });
    const note = /<p id="sign-in-note"[^>]*>(.*?)<\/p>/.exec(html)![1]!;
    expect(note.replace(/<[^>]*>/g, "")).toBe(en.signInForm.googleRefused);
    expect(note).toMatch(/^<svg[^>]* aria-hidden="true"/);
  });

  it("has the office's WhatsApp under it where it says to ask, with nothing written in it", () => {
    const html = form({ googleBack: "google_refused" });
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`href="${ASK}"`);
    expect(html).toContain(en.get.askOnWhatsApp);
    expect(html.indexOf(ASK)).toBeGreaterThan(html.indexOf('id="sign-in-note"'));
    // The number refused as nobody's says the same, and no other note does.
    expect(source).toContain('new Set<Note>(["unknown", "google_refused"])');
  });

  it("has none under any other refusal, before one, or where the office has no number", () => {
    for (const html of [
      form({ googleBack: "failed" }),
      form({}),
      form({ googleBack: "google_refused", askHref: null }),
    ]) {
      expect(html).not.toContain("wa.me");
      expect(html).not.toContain(en.get.askOnWhatsApp);
    }
  });
});

describe("the code's field", () => {
  it("says under it how many digits it takes, and is described by that and by a refusal", () => {
    expect([en.signInForm.codeDigits(6), es.signInForm.codeDigits(6)]).toEqual([
      "6 digits",
      "6 dígitos",
    ]);
    const code = source.slice(source.indexOf('id="sign-in-code"'));
    expect(code).toMatch(
      /shown !== null \? "sign-in-code-hint sign-in-note" : "sign-in-code-hint"/,
    );
    expect(code).toMatch(
      /<p id="sign-in-code-hint"[^>]*>\s*\{s\.codeDigits\(SIGN_IN_CODE_LENGTH\)\}/,
    );
  });
});

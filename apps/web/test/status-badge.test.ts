// What a status and a day's flags draw (status-badge.tsx), as markup. A status is a badge
// while it is open and its word after its mark alone once it is finished (status-look.ts).
// A day's flags are a mark and its number in the week, one line of words in a day: a flag
// asks for a look or it does not (contract/clock.ts, asksForLook), and only the ones that do
// are marked and counted.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { en } from "../src/app/i18n/en";
import {
  FlagCount,
  FlagWords,
  StatusBadge,
  type Flag,
  type Look,
} from "../src/app/status-badge";
import {
  CUSTOMER_LOOK,
  INVOICE_LOOK,
  JOB_LOOK,
  PERSON_LOOK,
} from "../src/app/status-look";

// The words are the English catalog's, with no page around them to choose a language.
vi.mock("../src/app/i18n", () => ({ useStrings: () => ({ t: en }) }));

// Vitest reads a component's JSX as `React.createElement`; Next's build needs no such name.
beforeAll(() => void vi.stubGlobal("React", React));
afterAll(() => void vi.unstubAllGlobals());

const text = (html: string) => html.replace(/<[^>]*>/g, "");
const marks = (html: string) => html.match(/<svg/g)?.length ?? 0;

describe("a status", () => {
  const said = (looks: Record<string, Look>) =>
    Object.entries(looks).map(([status, { tone, plain }]) => [
      status,
      tone,
      plain === true ? "plain" : "badge",
    ]);

  it("is a badge while it is open or asks for something, and plain once it is finished", () => {
    expect(said(INVOICE_LOOK)).toEqual([
      ["draft", "attention", "badge"],
      ["issued", "active", "badge"],
      ["partly_paid", "active", "badge"],
      ["paid", "done", "plain"],
      ["overdue", "problem", "badge"],
      ["void", "neutral", "plain"],
      ["not_sent", "neutral", "plain"],
    ]);
    expect(said(JOB_LOOK)).toEqual([
      ["open", "active", "badge"],
      ["complete", "done", "plain"],
      ["archived", "neutral", "plain"],
    ]);
    expect(said(CUSTOMER_LOOK)).toEqual([
      ["active", "done", "plain"],
      ["deactivated", "neutral", "badge"],
    ]);
    expect(said(PERSON_LOOK)).toEqual([
      ["not_sent", "neutral", "badge"],
      ["sent", "attention", "badge"],
      ["verified", "done", "plain"],
      ["deactivated", "neutral", "badge"],
    ]);
  });

  it("is its mark and its word in both forms", () => {
    const drawn = (look: Look) =>
      renderToStaticMarkup(React.createElement(StatusBadge, { ...look, label: "Paid" }));
    for (const look of [{ tone: "done" }, { tone: "done", plain: true }] as const) {
      expect([marks(drawn(look)), text(drawn(look))]).toEqual([1, "Paid"]);
    }
    expect(drawn({ tone: "done", plain: true })).not.toBe(drawn({ tone: "done" }));
  });
});

describe("a day's flags in the week", () => {
  const drawn = (...flags: Flag[]) =>
    renderToStaticMarkup(React.createElement(FlagCount, { flags }));
  const listed = (...flags: Flag[]) =>
    renderToStaticMarkup(React.createElement(FlagCount, { flags, quiet: true }));

  it("are no mark at all on a day that was only sent later", () => {
    expect(drawn("offline")).toBe("");
    expect(drawn()).toBe("");
  });

  it("are one mark, counting and naming only those that ask for a look", () => {
    const html = drawn("offline", "location", "corrected");
    expect(marks(html)).toBe(1);
    expect(text(html)).toBe("2");
    expect(html).toContain(`aria-label="${en.flagCount(2, "Location, Corrected")}"`);
    expect(text(drawn("offline", "location"))).toBe("1");
  });

  it("are a mark without a number, named, where flagged days alone are listed and none asks", () => {
    const html = listed("offline");
    expect(marks(html)).toBe(1);
    expect(text(html)).toBe("");
    expect(html).toContain(`aria-label="${en.reasonTags.offline}"`);
    // One that asks looks the same with and without the list; a day with no flag has none.
    expect(listed("offline", "location")).toBe(drawn("offline", "location"));
    expect(listed()).toBe("");
  });
});

describe("a day's flags in words", () => {
  const drawn = (flags: Flag[], said?: Partial<Record<Flag, string>>, asks?: boolean) =>
    renderToStaticMarkup(React.createElement(FlagWords, { flags, said, asks }));

  it("are one line after one mark, however many ask for a look", () => {
    const html = drawn(["corrected", "location"], { location: en.offSite });
    expect(marks(html)).toBe(1);
    expect(text(html)).toBe("Corrected, off-site");
  });

  it("follow a clock still running, which is a sentence of its own", () => {
    const html = renderToStaticMarkup(
      React.createElement(FlagWords, {
        flags: ["corrected", "user_timed"],
        lead: en.stillOpen,
      }),
    );
    expect(text(html)).toBe("Still on the clock. Corrected, entered by hand");
  });

  it("say what was only sent later last, and never mark it", () => {
    expect(text(drawn(["offline", "user_timed"]))).toBe("Entered by hand, sent later");
    expect(marks(drawn(["offline"]))).toBe(0);
    expect(text(drawn(["offline"]))).toBe("Sent later");
    expect(drawn([])).toBe("");
  });

  it("say every one in its order, with no mark, on an entry that no longer counts", () => {
    const html = drawn(["offline", "location"], { location: en.offSite }, false);
    expect(marks(html)).toBe(0);
    expect(text(html)).toBe("Sent later, off-site");
  });
});

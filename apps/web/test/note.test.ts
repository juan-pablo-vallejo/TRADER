// What a note draws before its words (note.tsx), as markup: the mark of its tone, never the
// colour alone. A refusal is the problem's cross; where nobody can tell whether something went
// through it is the attention's flag, whichever page says it and in whichever language.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";
import { Note } from "../src/app/note";
import { ToneIcon } from "../src/app/status-badge";

vi.mock("../src/app/i18n", () => ({ useStrings: () => ({ t: en }) }));

// Vitest reads a component's JSX as `React.createElement`; Next's build needs no such name.
beforeAll(() => void vi.stubGlobal("React", React));
afterAll(() => void vi.unstubAllGlobals());

// Every sentence of a catalog that stands by itself.
const sentences = (of: unknown): string[] =>
  typeof of === "string"
    ? [of]
    : typeof of === "object" && of !== null
      ? Object.values(of).flatMap(sentences)
      : [];
const mark = (tone: "done" | "attention" | "problem") =>
  renderToStaticMarkup(React.createElement(ToneIcon, { tone }));
const drawn = (text: string) => {
  const html = renderToStaticMarkup(React.createElement(Note, { text }));
  return {
    marks: (["done", "attention", "problem"] as const).filter((tone) =>
      html.includes(mark(tone)),
    ),
    alert: html.includes('role="alert"'),
  };
};

describe("a note's mark", () => {
  it("is the flag for every sentence that cannot tell whether something went through", () => {
    for (const [t, says] of [
      [en, /^(That may not have gone|We could not tell whether that went) through/],
      [es, /^(Puede que eso no se haya hecho|No pudimos saber si eso se hizo)/],
    ] as const) {
      const unknown = sentences(t).filter((text) => says.test(text));
      expect(unknown.length).toBeGreaterThanOrEqual(7);
      // Hours names the day before what it says.
      for (const text of [...unknown, `Ana Ruiz, Mon, Dec 21: ${unknown[0]}`])
        expect([text, drawn(text)]).toEqual([
          text,
          { marks: ["attention"], alert: true },
        ]);
    }
  });

  it("is the cross for a refusal, and for what was not sent", () => {
    for (const text of [en, es].flatMap((t) => [t.noConnection, t.notPermitted]))
      expect([text, drawn(text)]).toEqual([text, { marks: ["problem"], alert: true }]);
  });

  it("is the check for Saved., and none for No change.", () => {
    expect(drawn(en.saved)).toEqual({ marks: ["done"], alert: false });
    expect(drawn(en.unchanged)).toEqual({ marks: [], alert: false });
  });
});

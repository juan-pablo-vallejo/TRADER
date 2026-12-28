// The workers' two catalogs (every string they see in English and Spanish). The
// compiler already holds both to one shape; this holds what it cannot: that no entry is
// left blank, that a Spanish entry is not the English one left untranslated, and that a
// sentence built from a name carries the name in both.
import { describe, expect, it } from "vitest";

import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

type Leaf = string | ((...args: never[]) => string);
type Tree = { [key: string]: Leaf | Tree };

function leaves(tree: Tree, path = ""): [string, Leaf][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object"
      ? leaves(value, `${path}${key}.`)
      : [[`${path}${key}`, value] as [string, Leaf]],
  );
}

const said = (leaf: Leaf) =>
  typeof leaf === "string" ? leaf : (leaf as (name: string) => string)("Ana Ruiz");

// Words that are the same in both languages on purpose: each language's own
// name for itself, shown where the language is chosen, and Apple's names for an iPhone's
// lock, which are not translated.
const SAME = new Set([
  "fallback.notFoundCode",
  "me.english",
  "me.spanish",
  "biometric.names.faceId",
  "biometric.names.touchId",
  // An invoice's words that Spanish shares, and the ones built of figures and names alone.
  "invoices.subtotal",
  "invoices.total",
  "invoices.lineOf",
  "invoices.paymentLine",
  "invoices.draftTotal",
]);

describe("the catalogs", () => {
  const english = leaves(en as unknown as Tree);
  const spanish = new Map(leaves(es as unknown as Tree));

  it("have the same entries", () => {
    expect([...spanish.keys()].sort()).toEqual(english.map(([key]) => key).sort());
  });

  it("leave nothing blank, and translate everything that is not a name", () => {
    for (const [key, leaf] of english) {
      const other = spanish.get(key)!;
      expect([key, said(leaf).trim() !== ""]).toEqual([key, true]);
      expect([key, said(other).trim() !== ""]).toEqual([key, true]);
      expect([key, said(leaf) === said(other)]).toEqual([key, SAME.has(key)]);
    }
  });

  // An office can have set no number to write to, and a person none: a sentence that names
  // WhatsApp stands only over the button that opens it, and where there is none the office is
  // asked another way (entry.askAddNoChat, entry.askCheckNoChat, week.emptyNoChat).
  it("name WhatsApp only where there is a number to write to", () => {
    for (const catalog of [en, es]) {
      const naming = leaves(catalog as unknown as Tree)
        .filter(([, leaf]) => /whatsapp/i.test(said(leaf)))
        .map(([key]) => key);
      expect(naming.sort()).toEqual([
        "crew.person.whatsApp",
        "crew.person.whatsAppSpoken",
        "entry.askAdd",
        "entry.askCheck",
        "today.whatsAppSpoken",
        "week.empty",
      ]);
    }
  });

  // Week's band says that no shift is ahead.
  it("say on Week's empty card only whom to ask, never again that there is no shift", () => {
    for (const { week } of [en, es]) {
      expect(week.noNext).toMatch(/shift|turno/);
      for (const words of [week.empty, week.emptyNoChat])
        expect(words).not.toMatch(/shift|turno/);
    }
  });

  it("carry a name through a sentence built from one", () => {
    expect(en.today.clockInAt("Elm St porch")).toContain("Elm St porch");
    expect(es.today.clockInAt("Elm St porch")).toContain("Elm St porch");
  });
});

// Every wording a leaf can produce: with names in its blanks, and with one and with many.
const wordings = (leaf: Leaf) =>
  typeof leaf === "string"
    ? [leaf]
    : [
        ["Ana Ruiz", "B", "C"],
        [1, 1, 1],
        [2, 2, 2],
      ].map((args) => (leaf as (...args: unknown[]) => string)(...args));

// A whole word or phrase, whatever its letters: JavaScript's \b ends a word at an accent.
const word = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternatives})(?![\\p{L}\\p{N}_])`, "iu");

// Words the phone does not show: the office's list (apps/web/test/i18n.test.ts) but for
// the work session, which only the office leaves unnamed, and the phone's own: a shift
// reminder is a "recordatorio", a flag stays an "aviso". "jobsite" stays only in a sentence
// about a place.
const RETIRED = {
  both: [
    word("roster|repair\\p{L}*|ledger|plantilla"),
    word("attendance|asistencia|employees?|edited|editad[oa]|editó|fix|profile|perfil"),
  ],
  en: [
    word("\\p{L}+n't|(?:we|you|they|it|that|there)'(?:ll|re|ve|d|s)"),
    word("your office"),
  ],
  es: [
    word("entrar|entra|entrando|entrada marcada|tu oficina|activados|desactivados"),
    word("avisos|avisarte"),
    /^(Sí|No)(:|$)/,
  ],
};
const PLACE = word("location|away from|standing at");

// The two pages before the phone's prompts and Me's three lines on the clock by
// notification are fixed words that only the owner changes (they say "your office", "tu
// oficina"): no word rule rewrites them.
const APPROVED = new Set([
  "locationPage.title",
  "locationPage.body",
  "arrival.title",
  "arrival.body",
  "arrival.me.on",
  "arrival.me.setUp",
  "arrival.me.off",
]);

describe("the phone's words", () => {
  it("leave out every retired word, in both languages", () => {
    const found: string[] = [];
    for (const [language, catalog] of [
      ["en", en],
      ["es", es],
    ] as const) {
      const rules = [...RETIRED.both, ...RETIRED[language]];
      for (const [key, leaf] of leaves(catalog as unknown as Tree)) {
        if (APPROVED.has(key)) continue;
        for (const text of wordings(leaf)) {
          for (const rule of rules) {
            if (rule.test(text)) found.push(`${language} ${key}: ${text}`);
          }
          if (word("jobsites?").test(text) && !PLACE.test(text)) {
            found.push(`${language} ${key}: ${text}`);
          }
        }
      }
    }
    expect([...new Set(found)]).toEqual([]);
  });

  // The owner's own words keep their plain space, and the page that shows them holds the name
  // together (app/arrival-page.tsx).
  it("never break the name of an iPhone's lock over two lines", () => {
    for (const catalog of [en, es]) {
      expect(catalog.arrival.body).toContain("Face ID");
      expect(catalog.arrival.body.split("\n\n")).toHaveLength(4);
      const broken = leaves(catalog as unknown as Tree)
        .filter(([, leaf]) => wordings(leaf).some((text) => /(Face|Touch) ID/.test(text)))
        .map(([key]) => key);
      expect(broken).toEqual(["arrival.body"]);
    }
  });
});

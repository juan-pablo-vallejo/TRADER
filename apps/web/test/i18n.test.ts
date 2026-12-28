// The office's two catalogs and the choice between them. The compiler already holds both
// catalogs to one shape (i18n/en.ts); this holds what it cannot: that no entry is blank,
// that a Spanish entry is not the English one left untranslated, that a sentence built
// from a name carries it in both, and that the language is chosen from the cookie, else
// the browser, else English.
import { EARLY_MINUTES } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { formatters } from "../src/app/format";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";
import { chooseLanguage, fromAcceptLanguage, localeOf } from "../src/app/i18n/language";

type Leaf = string | ((...args: never[]) => string);
type Tree = { [key: string]: Leaf | Tree };

function leaves(tree: Tree, path = ""): [string, Leaf][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object"
      ? leaves(value, `${path}${key}.`)
      : [[`${path}${key}`, value] as [string, Leaf]],
  );
}

// A sentence as it reads with something in every blank: a name, and a number that is not 1.
const said = (leaf: Leaf) =>
  typeof leaf === "string"
    ? leaf
    : (leaf as (...args: unknown[]) => string)("Ana Ruiz", "B", "C", "D");
const counted = (leaf: Leaf, n: number) =>
  typeof leaf === "string" ? leaf : (leaf as (n: number) => string)(n);

// The same in both languages on purpose: the product's name, each language under its own
// name, a dash for nothing, an id's label, and patterns that are only their blanks.
const SAME = new Set([
  "todayScreen.whatsApp",
  "fallback.notFoundCode",
  "languages.en",
  "languages.es",
  "dayOf",
  "duration",
  "hoursValue",

  "invoices.total",
  "invoices.comesTo",
  "invoices.subtotal",
  "invoices.by",
  "invoices.hoursOf",
]);

describe("the office's catalogs", () => {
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

  it("say one and many, in both", () => {
    for (const catalog of [en, es]) {
      expect(counted(catalog.schedule.people, 1)).not.toBe(
        counted(catalog.schedule.people, 2),
      );
      expect(catalog.schedule.inWeek(1)).toContain(catalog.schedule.shifts(1));
      expect(catalog.schedule.inWeek(20)).toContain(catalog.schedule.shifts(20));
      expect(catalog.schedule.added(1)).toContain("1");
      expect(catalog.schedule.added(3)).toContain("3");
      expect(catalog.week.exportOpen(1)).toContain("1");
      expect(catalog.week.exportFlagged(4)).toContain("4");
      // An invoice's list of hours says who is still on the clock as Hours does: the first
      // sentence is the same, and what the time is left out of is its own.
      const [people] = catalog.week.exportOpen(2).split(". ");
      expect(catalog.invoices.stillOnTheClock(2).split(". ")[0]).toBe(people);
      expect(catalog.invoices.stillOnTheClock(1)).not.toContain("2");
      expect(catalog.jobsUnarchived(2)).toContain("2");
    }
  });

  it("say under a week of hours what its marks ask, and count the days with none", () => {
    const [enRule, esRule] = [en.week.flagsLine(0), es.week.flagsLine(0)];
    expect(enRule).toBe("Every entry counts. A flag with a number asks for a look.");
    expect(esRule).toBe(
      "Todos los registros cuentan. Un aviso con número pide revisión.",
    );
    expect([en.week.flagsLine(1), en.week.flagsLine(26)]).toEqual([
      `${enRule} 1 more day was only sent later, from the phone; the day says which entries.`,
      `${enRule} 26 more days were only sent later, from the phone; the day says which entries.`,
    ]);
    expect([es.week.flagsLine(1), es.week.flagsLine(26)]).toEqual([
      `${esRule} Otro día solo se envió después, desde el teléfono; el día dice qué registros.`,
      `${esRule} Otros 26 días solo se enviaron después, desde el teléfono; el día dice qué registros.`,
    ]);
  });

  it("say before payroll how many entries ask for a look, none and one by themselves", () => {
    expect([0, 1, 6].map(en.week.exportFlagged)).toEqual([
      "No entries ask for a look.",
      "1 entry asks for a look.",
      "6 entries ask for a look.",
    ]);
    expect([0, 1, 6].map(es.week.exportFlagged)).toEqual([
      "Ningún registro pide revisión.",
      "1 registro pide revisión.",
      "6 registros piden revisión.",
    ]);
  });

  it("say how early a clock-in is taken with the rule's own number", () => {
    expect(en.settings.enforcementIs.on).toContain(`from ${EARLY_MINUTES} minutes`);
    expect(es.settings.enforcementIs.on).toContain(`desde ${EARLY_MINUTES} minutos`);
  });

  it("carry a name through a sentence built from one", () => {
    for (const catalog of [en, es]) {
      expect(catalog.deactivatePersonEffect("Ana Ruiz")).toContain("Ana Ruiz");
      expect(catalog.invoices.issueEffect("$1,250.00")).toContain("$1,250.00");
    }
  });
});

// Every wording a leaf can produce: with names in its blanks, and with one and with many.
const wordings = (leaf: Leaf) =>
  typeof leaf === "string"
    ? [leaf]
    : [
        ["Ana Ruiz", "B", "C", "D"],
        [1, 1, 1, 1],
        [2, 2, 2, 2],
      ].map((args) => (leaf as (...args: unknown[]) => string)(...args));

// A whole word or phrase, whatever its letters: JavaScript's \b ends a word at an accent.
const word = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternatives})(?![\\p{L}\\p{N}_])`, "iu");

// Words the office does not show. It has one word per thing per language (People and
// Personal, Hours, Correct, "corrected", "Iniciar sesión", "Trabajando", On and Off, full
// forms, "the office", no noun for a work session), and these are the others. "jobsite"
// stays only in a sentence about a place.
const UNUSED_WORDS = {
  both: [
    word("roster|repair\\p{L}*|ledger|plantilla"),
    word("attendance|asistencia|employees?|edited|editad[oa]|editó|fix|profile|perfil"),
  ],
  en: [
    word("sessions?"),
    word("\\p{L}+n't|(?:we|you|they|it|that|there)'(?:ll|re|ve|d|s)"),
    word("your office"),
  ],
  es: [
    word("entrar|entra|entrando|entrada marcada|tu oficina|activados|desactivados"),
    word("anular sesión|sesión abierta|sesiones"),
    /^(Sí|No)(:|$)/,
  ],
};
const PLACE = word("location|away from|standing at");

// Words that change only with the owner's approval: no word rule rewrites them. The
// clock by notification's sentence in a worker's panel says "a scheduled jobsite", the place
// the phone watches.
const APPROVED = new Set(["personPanel.arrivalExplain"]);

describe("the office's words", () => {
  it("leave out every retired word, in both languages", () => {
    const found: string[] = [];
    for (const [language, catalog] of [
      ["en", en],
      ["es", es],
    ] as const) {
      const rules = [...UNUSED_WORDS.both, ...UNUSED_WORDS[language]];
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
});

describe("names and labels", () => {
  it("name the search button with its visible word first", () => {
    for (const catalog of [en, es]) {
      expect(catalog.command.title.startsWith(catalog.command.open)).toBe(true);
    }
  });

  it("put no Spanish article before a time the person types", () => {
    // "a la 1:45", "a las 2:30": the article is the hour's, so a label that ends where a
    // time field begins cannot choose it.
    const found = leaves(es as unknown as Tree)
      .filter(([, leaf]) => typeof leaf === "string" && /\ba las?$/.test(leaf))
      .map(([key]) => key);
    expect(found).toEqual([]);
  });
});

describe("the language a page is drawn in", () => {
  it("is the person's own choice when they made one", () => {
    expect(chooseLanguage("es", "en-US,en;q=0.9")).toBe("es");
    expect(chooseLanguage("en", "es-MX,es;q=0.9")).toBe("en");
  });

  it("starts from the browser's language", () => {
    expect(chooseLanguage(undefined, "es-MX,es;q=0.9,en;q=0.8")).toBe("es");
    expect(chooseLanguage(undefined, "en-US,en;q=0.9,es;q=0.8")).toBe("en");
    // By weight, not by the order written.
    expect(chooseLanguage(undefined, "en;q=0.5, es;q=0.9")).toBe("es");
    expect(fromAcceptLanguage("fr-CA, es-419;q=0.8, en;q=0.7")).toBe("es");
    // Refused outright is not asked for.
    expect(fromAcceptLanguage("es;q=0, en;q=0.1")).toBe("en");
  });

  it("is English when neither says, or says something the office does not have", () => {
    expect(chooseLanguage(undefined, undefined)).toBe("en");
    expect(chooseLanguage(null, "fr-FR,de;q=0.8")).toBe("en");
    expect(chooseLanguage("fr", null)).toBe("en");
    expect(chooseLanguage("", "")).toBe("en");
    expect(chooseLanguage("ES", "es")).toBe("es");
  });
});

describe("dates and money in each language", () => {
  const inEnglish = formatters("en", en);
  const inSpanish = formatters("es", es);

  it("write a day in the language, its parts on one line", () => {
    expect(inEnglish.day("2026-11-16")).toBe("Nov\u00a016,\u00a02026");
    expect(inSpanish.day("2026-11-16")).toMatch(/16\s.*nov.*\s2026/);
    expect(inEnglish.weekDay("2026-11-16")).toBe("Mon,\u00a0Nov\u00a016");
    expect(inSpanish.weekDay("2026-11-16")).toMatch(/^lun/);
  });

  it("write dollars as a United States check does, in either", () => {
    expect(localeOf("es")).toBe("es-US");
    expect(inEnglish.money(125050, "USD")).toBe("$1,250.50");
    expect(inSpanish.money(125050, "USD")).toMatch(/1,250\.50/);
  });

  it("end a sentence once after a time that ends in a point of its own", () => {
    const at = new Date("2026-12-26T10:48:00Z");
    for (const [words, said] of [
      [en, inEnglish],
      [es, inSpanish],
    ] as const) {
      const sentence = words.invoices.voidedBy(
        "Dana",
        said.stamp(at, "America/New_York"),
      );
      expect(sentence).toMatch(/5:48/);
      expect(sentence).not.toContain("..");
    }
  });

  it("write a length of time from the catalog", () => {
    const length = "7\u00a0h\u00a005\u00a0min";
    expect(inEnglish.duration(7 * 3_600_000 + 5 * 60_000)).toBe(length);
    expect(inSpanish.duration(7 * 3_600_000 + 5 * 60_000)).toBe(length);
  });
});

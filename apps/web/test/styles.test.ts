// The office is drawn from its tokens alone, read from the source itself, as the phone's
// is (apps/mobile/test/styles.test.ts). Outside theme.css, brand-fonts.css and theme.ts,
// nothing under src:
//
// - names a colour: no hex, rgb(), hsl() or named colour (`transparent`, `currentColor`
//   and `inherit` are not a colour of the brand's and stay);
// - writes a length into a declaration: no px, rem, em, ch or pt number but 0;
// - puts an inline `style` on an element;
// - asks a query of any length but the named ones (ASKED, below), in a stylesheet or in a
//   script.
//
// No file is excused: the list of those not yet moved emptied, and went.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

type Rule = "colour" | "length" | "inline" | "media";

const src = fileURLToPath(new URL("../src", import.meta.url).href);
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const THEME = new Set(["app/theme.css", "app/brand-fonts.css", "app/theme.ts"]);
const sources = files(src)
  .filter((path) => /\.(css|tsx?)$/.test(path))
  .map((path) => [relative(src, path), readFileSync(path, "utf8")] as const)
  .filter(([file]) => !THEME.has(file));

// The named colours a stylesheet could reach for; the keywords above are left out.
const NAMED =
  /\b(white|black|red|green|blue|gray|grey|silver|navy|maroon|purple|teal|olive|lime|aqua|fuchsia|orange|yellow|pink|brown|gold|indigo|violet|crimson|tomato|coral|salmon|beige|ivory|khaki|lavender|plum|orchid|tan|wheat|azure|cyan|magenta|snow|linen)\b/;
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const FUNC = /\b(rgba?|hsla?)\(/;
const LENGTH = /(?<![\w.-])-?(\d+(?:\.\d+)?)(px|rem|em|ch|pt)\b/g;

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");

// The lengths a query may name, by what it asks (theme.css says what changes at each). A
// window: 768 px, 1,024 px and 1,200 px of width, and one under 480 px high. A column: the
// 700 px a table needs, written as the last pixel under it or as the first that holds one, and
// the 336 px that seven targets side by side do (Hours' week on a phone).
const ASKED = {
  "media width": ["768px", "1024px", "1200px"],
  "media height": ["479px"],
  "container width": ["336px", "699px", "700px"],
} as const;
// Schedule's seven days need a wider column than a table does: its own, and no other file's.
const SCHEDULE = "app/(office)/schedule/schedule.module.css";
const SCHEDULE_COLUMN = "719px";

// The lengths a stylesheet's queries name that are not on the list, each with its question.
function unnamed(file: string, css: string): string[] {
  const out: string[] = [];
  for (const query of css.matchAll(/@(media|container)[^{]*/g)) {
    for (const [question] of query[0].matchAll(/\([^()]*\)/g)) {
      const asks = `${query[1]} ${/\bheight\b/.test(question) ? "height" : "width"}`;
      const named: readonly string[] = [
        ...(ASKED[asks as keyof typeof ASKED] ?? []),
        ...(file === SCHEDULE && asks === "container width" ? [SCHEDULE_COLUMN] : []),
      ];
      for (const [length] of question.matchAll(LENGTH)) {
        if (!named.includes(length)) out.push(`${query[1]} ${question}`);
      }
    }
  }
  return out;
}

// The questions a script asks of the window, each a whole string (use-wide.ts,
// `matchMedia`), that are not on the list. A picture's `sizes` is a list, and no question.
const asked = (source: string): string[] =>
  [...source.matchAll(/(["'`])(\([^"'`]*\b(?:width|height)\b[^"'`]*\))\1/g)].map(
    (m) => m[2]!,
  );
const unnamedInScript = (file: string, source: string): string[] =>
  asked(source).flatMap((question) => unnamed(file, `@media ${question} {`));

// A file's offences, by rule, each as the text that offends.
function offences(file: string, source: string): Record<Rule, string[]> {
  const out: Record<Rule, string[]> = { colour: [], length: [], inline: [], media: [] };
  if (file.endsWith(".css")) {
    const css = stripComments(source);
    out.media.push(...unnamed(file, css));
    const body = css.replace(/@(media|container)[^{]*/g, "");
    for (const m of body.matchAll(/([-a-z]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
      const value = m[2]!;
      // A token's own name (`var(--navy-700)`) is no colour written down.
      const bare = value.replace(/var\(--[\w-]+/g, "var(");
      if (HEX.test(bare) || FUNC.test(bare) || NAMED.test(bare)) {
        out.colour.push(`${m[1]}: ${value.trim()}`);
      }
      for (const [whole, n] of value.matchAll(LENGTH)) {
        if (Number(n) !== 0) out.length.push(`${m[1]}: ${whole}`);
      }
    }
  } else {
    for (const m of source.matchAll(/["'`](#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\()/g)) {
      out.colour.push(m[1]!);
    }
    for (const m of source.matchAll(/\bstyle=\{/g)) out.inline.push(m[0]);
    out.media.push(...unnamedInScript(file, source));
  }
  return out;
}

const RULES: Rule[] = ["colour", "length", "inline", "media"];

describe("the office's styles", () => {
  it("name no colour, length, inline style or width of their own outside the theme", () => {
    for (const [file, source] of sources) {
      const found = offences(file, source);
      for (const rule of RULES) {
        expect([file, rule, found[rule]]).toEqual([file, rule, []]);
      }
    }
  });

  // A name that nothing sets makes no error: the whole declaration that reads it is void, and
  // a field asked to be so wide has no width of its own. A script sets one by its name in
  // quotes (foot-bar.tsx, leaving.ts), and next/font its own.
  it("read no custom property that nothing sets", () => {
    const all = files(src)
      .filter((path) => /\.(css|tsx?)$/.test(path))
      .map(
        (path) =>
          [relative(src, path), stripComments(readFileSync(path, "utf8"))] as const,
      );
    const set = new Set(
      all.flatMap(([file, source]) =>
        [
          ...source.matchAll(
            file.endsWith(".css") ? /(--[\w-]+)\s*:/g : /["'`](--[\w-]+)["'`]/g,
          ),
        ].map((m) => m[1]!),
      ),
    );
    const lost = all.flatMap(([file, source]) =>
      [...source.matchAll(/var\(\s*(--[\w-]+)/g)]
        .filter((m) => !set.has(m[1]!))
        .map((m) => `${file} reads ${m[1]}`),
    );
    expect(lost).toEqual([]);
  });

  it("ask a query of the named widths and the one height alone", () => {
    const rule = (query: string) => `${query} { .a { color: inherit; } }`;
    const any = "app/table.module.css";
    for (const query of [
      "@media (min-width: 768px)",
      "@media (width < 768px)",
      "@media (width < 1024px)",
      "@media (min-width: 1200px)",
      "@media (max-height: 479px)",
      "@media (min-width: 768px) and (max-height: 479px)",
      "@media (width < 768px) and (height > 479px)",
      "@media (width < 768px) and (hover: none)",
      "@media (hover: hover) and (pointer: fine)",
      "@container (max-width: 699px)",
      "@container (min-width: 700px)",
      "@container (min-width: 336px) and (max-width: 699px)",
    ]) {
      expect([query, unnamed(any, rule(query))]).toEqual([query, []]);
    }
    for (const query of [
      "@media (min-width: 900px)",
      "@media (min-width: 48rem)",
      "@media (max-height: 768px)",
      "@media (min-width: 700px)",
      "@container (min-width: 768px)",
      "@container (max-width: 720px)",
      "@container (max-width: 719px)",
    ]) {
      expect([query, unnamed(any, rule(query)).length]).toEqual([query, 1]);
    }
    // A script asks the same.
    const scripts = sources.filter(([file]) => !file.endsWith(".css"));
    expect(scripts.flatMap(([, source]) => asked(source)).length).toBeGreaterThan(5);
    const wide = (question: string) => `const wide = window.matchMedia("${question}");`;
    expect(unnamedInScript(any, wide("(width < 768px)"))).toEqual([]);
    expect(unnamedInScript(any, wide("(min-width: 720px)"))).toHaveLength(1);
    // Schedule's column is Schedule's alone.
    expect(unnamed(SCHEDULE, rule("@container (max-width: 719px)"))).toEqual([]);
    expect(unnamed(SCHEDULE, rule("@media (max-width: 719px)"))).toHaveLength(1);
  });

  it("asks every length on the list somewhere: a width no page changes at is not named", () => {
    const queries = sources
      .filter(([file]) => file.endsWith(".css"))
      .flatMap(([, css]) => stripComments(css).match(/@(media|container)[^{]*/g) ?? []);
    for (const [asks, lengths] of Object.entries(ASKED)) {
      const [kind, side] = asks.split(" ") as [string, string];
      for (const length of lengths) {
        expect(
          queries.some(
            (query) =>
              query.startsWith(`@${kind}`) &&
              (query.match(/\([^()]*\)/g) ?? []).some(
                (question) => question.includes(side) && question.includes(length),
              ),
          ),
          `${asks} ${length}`,
        ).toBe(true);
      }
    }
  });
});

// The phone's screens are built on its tokens and shared pieces, so a new screen costs
// little and every phone draws the same: read from the source itself.
//
// - No number or colour written into a style outside theme.ts: a size is a token. 0, and
//   1 as a flex weight, are not sizes.
// - No Text, TextInput or Pressable taken from react-native outside src/ui/: the app's own
//   pieces carry its font, its voice and its 48-point target.
// - Every control is the one Press (ui/press.tsx), so each shows a press and wears the
//   focus ring; a sheet's shade is no control, and no screen reader stops on it.
// - A page scrolls with its margins inside (ui/controls.tsx, Page; a sheet's own scroll and
//   sign-in's the same): outside them the sides of a focus ring and a card's lift are cut.
// - No Dimensions.get: a screen asks layout.ts, which follows the window as it changes.
// - A style never changes a word's case: it is read as the catalogs write it.
// - Every radio, checkbox, switch and tab says its state to a screen reader.
// - What a person only reads is text, and no field: one that wraps keeps a drag that starts
//   on it, on an iPhone, and the page stays still.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("../src", import.meta.url).href);
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const sources = files(src)
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => [relative(src, path), readFileSync(path, "utf8")] as const);

const STYLE_NUMBER =
  /\b(fontSize|lineHeight|letterSpacing|width|height|minHeight|minWidth|maxWidth|maxHeight|padding\w*|margin\w*|gap|rowGap|columnGap|borderRadius|border\w*Width|top|left|right|bottom|size|shadowRadius|shadowOpacity|elevation|opacity|flex|flexGrow|flexShrink)\s*[:=]\s*\{?\s*(-?\d+(?:\.\d+)?)\b/g;
const COLOUR = /["'`](#[0-9a-fA-F]{3,8}|rgba?\()/g;

// A number in a style: not 0, and not 1 as a flex weight.
function numbers(source: string): string[] {
  return [...source.matchAll(STYLE_NUMBER)]
    .filter(([, , value]) => value !== "0")
    .filter(([, key, value]) => !(/^flex(Grow|Shrink)?$/.test(key!) && value === "1"))
    .map(([, key, value]) => `${key}: ${value}`);
}

describe("the phone's styles", () => {
  it("write no size or colour outside theme.ts", () => {
    for (const [file, source] of sources) {
      if (file === "theme.ts") continue;
      expect([file, numbers(source)]).toEqual([file, []]);
      expect([file, [...source.matchAll(COLOUR)].map((m) => m[1])]).toEqual([file, []]);
      expect([file, source.includes("hairlineWidth")]).toEqual([file, false]);
    }
  });

  it("takes Text, TextInput and Pressable from the app's own pieces", () => {
    for (const [file, source] of sources) {
      if (file.startsWith("ui/")) continue;
      const imported =
        /import\s*\{([^}]*)\}\s*from\s*"react-native"/.exec(source)?.[1] ?? "";
      const raw = imported
        .split(",")
        .map((name) => name.trim().replace(/^type\s+/, ""))
        .filter((name) => ["Text", "TextInput", "Pressable"].includes(name));
      expect([file, raw]).toEqual([file, []]);
    }
  });

  // The files that draw an element, by its tag.
  const drawing = (tag: string): string[] =>
    sources
      .filter(([, source]) => new RegExp(`<${tag}\\b`).test(source))
      .map(([file]) => file)
      .sort();

  it("draws every control through the one Press", () => {
    expect(drawing("Pressable")).toEqual(["ui/press.tsx", "ui/sheet.tsx"]);
  });

  it("scrolls a page with its margins inside", () => {
    expect(drawing("ScrollView")).toEqual([
      "ui/controls.tsx",
      "ui/phone-sign-in.tsx",
      "ui/sheet.tsx",
    ]);
  });

  it("reads the window through layout.ts, never Dimensions.get", () => {
    for (const [file, source] of sources) {
      expect([file, source.includes("Dimensions.get")]).toEqual([file, false]);
    }
  });

  it("shows every word in the case it is written in", () => {
    for (const [file, source] of sources) {
      expect([file, source.includes("textTransform")]).toEqual([file, false]);
    }
  });

  it("says the state of every radio, checkbox, switch and tab", () => {
    for (const [file, source] of sources) {
      for (const m of source.matchAll(
        /accessibilityRole=\{?["']?(radio|checkbox|switch|tab)\b/g,
      )) {
        // The element's own props: from its role to the end of its opening tag.
        const rest = source.slice(m.index);
        const tag = rest.slice(0, rest.search(/\n\s*>|\/>/) + 1);
        expect([file, m[1], /accessibilityState=/.test(tag)]).toEqual([file, m[1], true]);
      }
    }
  });

  it("draws what a person only reads as text, never as a field they cannot type in", () => {
    for (const [file, source] of sources) {
      expect([file, source.includes("editable={false}")]).toEqual([file, false]);
    }
  });
});

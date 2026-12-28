// The app's one text field (src/ui/field.tsx) in use and out of it, drawn with no phone beneath
// it (drawn.ts). The failures, on Android: with a ring of its own that came with the focus, what
// was typed moved to the field's edge; with one that was there from the start, no ring showed.
import type * as React from "react";
import { expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  ...(await import("./drawn")).hooks,
}));
vi.mock("react-native", () => ({
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  TextInput: "TextInput",
  View: "View",
}));
vi.mock("../src/i18n", () => ({ useSpeech: () => "en-US" }));
vi.mock("../src/layout", () => ({ useLayout: () => ({ wholeInField: () => true }) }));
vi.mock("../src/fonts", () => ({ fontFile: () => "Figtree" }));
vi.mock("../src/ui/controls", () => ({ text: {} }));
vi.mock("../src/ui/text", () => ({ Text: "Text" }));

import { color, size } from "../src/theme";
import { Field } from "../src/ui/field";
import { drawn } from "./drawn";

type Style = Record<string, unknown>;
const flat = (style: unknown): Style =>
  Array.isArray(style)
    ? (Object.assign({}, ...style.map(flat)) as Style)
    : ((style || {}) as Style);
const RING = {
  outlineWidth: 2,
  outlineOffset: 2,
  outlineColor: color.controlBorder,
  outlineStyle: "solid",
};
const EDGE = { borderWidth: 1, borderRadius: size.radiusCard };
const MARGINS = { paddingHorizontal: 12, paddingVertical: 8 };

const field = (props: object) => {
  const page = drawn(Field, { testID: "field", ...props });
  const frame = () => page.part("field").over.at(-1)!;
  return {
    page,
    frame,
    worn: () => flat(frame().props.style),
    own: () => flat(page.part("field").props.style),
    tell: async (what: "onFocus" | "onBlur") => {
      page.part("field").props[what]();
      await page.settle();
    },
  };
};

it("changes nothing of its own in use: the frame around it takes the ring, and gives it back", async () => {
  const told: string[] = [];
  const { frame, worn, own, tell } = field({
    style: [EDGE, MARGINS],
    onFocus: () => told.push("focus"),
    onBlur: () => told.push("blur"),
  });
  const [place, look] = [worn(), own()];
  expect(place).toEqual({ borderRadius: size.radiusCard });
  expect(look).toEqual({ ...EDGE, ...MARGINS, flexGrow: 1, fontFamily: "Figtree" });
  await tell("onFocus");
  expect(worn()).toEqual({ ...place, ...RING });
  expect(own()).toEqual(look);
  await tell("onBlur");
  expect(worn()).toEqual(place);
  expect(own()).toEqual(look);
  expect(told).toEqual(["focus", "blur"]);
  // A view the phone has from the start: made at the focus, it would take the focus away.
  expect(frame().props.collapsable).toBe(false);
});

it("shares its frame, and the frame's edge, with what stands before it", async () => {
  const { worn, own, tell } = field({ lead: "$", frame: EDGE, style: MARGINS });
  expect(worn()).toEqual(EDGE);
  await tell("onFocus");
  expect(worn()).toEqual({ ...EDGE, ...RING });
  expect(own()).toEqual({ ...MARGINS, fontFamily: "Figtree" });
});

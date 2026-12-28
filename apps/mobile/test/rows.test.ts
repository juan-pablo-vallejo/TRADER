// What a row of a card is drawn as: a person's (src/ui/person-row.tsx), and the still ones in
// its place while an answer is awaited (src/ui/still.tsx). Drawn to a string, the phone's own
// views as plain tags.
import { createElement, type ReactNode } from "react";
// @ts-expect-error -- the app draws nothing with react-dom, so its types are not installed
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ text: "default", shared: true }));
type Props = { testID?: string; children?: ReactNode };
const drawn = vi.hoisted(() => async (tag: string) => {
  const { createElement: draw } = await import("react");
  return ({ testID, children }: Props) => draw(tag, { id: testID }, children);
});
vi.mock("react-native", async () => ({
  Animated: { View: await drawn("fades") },
  StyleSheet: { create: <T>(styles: T) => styles, absoluteFill: {} },
  View: await drawn("view"),
}));
vi.mock("@expo/vector-icons", async () => ({ Ionicons: await drawn("icon") }));
vi.mock("../src/layout", () => ({ useLayout: () => phone }));
vi.mock("../src/motion", () => ({ useFade: () => ({ is: "open", opacity: 1 }) }));
vi.mock("../src/ui/choice", async () => ({ Pill: await drawn("pill") }));
vi.mock("../src/ui/controls", () => ({ text: {} }));
vi.mock("../src/ui/press", async () => ({ Press: await drawn("press") }));
vi.mock("../src/ui/rows", async (whole) => ({
  ...(await whole<typeof Rows>()),
  Chevron: await drawn("arrow"),
}));
vi.mock("../src/ui/text", async () => ({ Text: await drawn("text") }));

import { PersonRow } from "../src/ui/person-row";
import type * as Rows from "../src/ui/rows";
import { blank, StillCard } from "../src/ui/still";

const markup = (element: ReactNode) => renderToStaticMarkup(element) as string;
const count = (drawing: string, what: string) => drawing.split(what).length - 1;

describe("a still card", () => {
  // The failure: the whole card faded in, and Android drew its shadow alone meanwhile, a thick
  // grey frame with nothing in it.
  it("stands from its first frame: only its bars come in", () => {
    const card = markup(createElement(StillCard, { rows: 3 }));
    expect(count(card, "<fades>")).toBeGreaterThan(0);
    expect(count(card, "<fades></fades>")).toBe(count(card, "<fades>"));
  });

  it("has a bar for each line it is told of, over the line itself", () => {
    const parts = [
      [createElement("text", null, "Billed Dec 21")],
      [blank.body, blank.body],
    ];
    const card = markup(createElement(StillCard, { rows: 2, parts }));
    expect(count(card, "<fades></fades>")).toBe(6);
    expect(count(card, "Billed Dec 21")).toBe(2);
  });

  it("is a person's row where it is told nothing, as many lines as that has", () => {
    const lines = (text: string, shared: boolean) => {
      Object.assign(phone, { text, shared });
      return count(markup(createElement(StillCard)), "<fades></fades>");
    };
    expect(lines("default", true)).toBe(2);
    // One under the other: the name with its badge, the hours and the job; at the largest
    // text the badge under the name.
    expect(lines("large", false)).toBe(3);
    expect(lines("huge", false)).toBe(4);
  });
});

describe("a person's row at the largest text", () => {
  // The failure: "En descanso" broke in two beside the arrow on a phone of 320 points.
  it("has its arrow beside the name alone, and every other part under both", () => {
    Object.assign(phone, { text: "huge", shared: false });
    const badge = { label: "En descanso", testID: "break" } as never;
    const row = markup(
      createElement(PersonRow, {
        testID: "row",
        name: "Omar Haddad",
        hours: "7:00 AM – 3:00 PM",
        job: "Elm St porch",
        badges: [badge],
        onPress: () => undefined,
      }),
    );
    expect(row).toMatch(
      /<view><text id="row-name">Omar Haddad<\/text><arrow><\/arrow><\/view><view><pill id="break"><\/pill><\/view><text>7:00 AM – 3:00 PM<\/text><text>Elm St porch<\/text>/,
    );
  });
});

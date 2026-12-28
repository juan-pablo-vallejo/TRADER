// What of a page is brought into view under a finger that types (src/ui/scrolled.ts,
// useClearField), over boxes that say where they stand. How far a box is moved is layout.ts's.
import type * as React from "react";
import { beforeEach, expect, it, vi } from "vitest";

const focused = vi.hoisted(() => ({ field: null as unknown }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  ...(await import("./drawn")).hooks,
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: {},
  Animated: {},
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "ios" },
  TextInput: { State: { currentlyFocusedInput: () => focused.field } },
  useWindowDimensions: () => ({}),
}));
vi.mock("../src/motion", () => ({ useReduceMotion: () => true }));

import { useClearField } from "../src/ui/scrolled";
import { drawn } from "./drawn";

const box = (y: number, height: number) => ({
  current: {
    measureLayout: (
      _within: unknown,
      stands: (x: number, y: number, width: number, height: number) => void,
    ) => stands(0, y, 300, height),
  },
});
type Box = Parameters<typeof useClearField>[1];

// The label, the field and its button; and with them the links, down to the last.
const GROUP = box(100, 170);
const scrollTo = vi.fn();
const seen = (view: number, offset: number, group?: unknown, whole?: unknown) => {
  const at = { current: { offset, content: 900, view } };
  let found!: ReturnType<typeof useClearField>;
  drawn(() => {
    found = useClearField(at, group as Box, whole as Box);
    return null;
  }, {});
  (found.scroller as { current: unknown }).current = {
    getInnerViewRef: () => ({}),
    scrollTo,
  };
  return found;
};

beforeEach(() => {
  scrollTo.mockClear();
  focused.field = box(130, 72).current;
});

it("is all down to the last link where it has the room, else what must be seen", () => {
  // 340 points of it, over a keypad that leaves 400, and then 300.
  seen(400, 0, GROUP, box(100, 340)).clear();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 52, animated: false });
  seen(300, 0, GROUP, box(100, 340)).clear();
  expect(scrollTo).toHaveBeenCalledOnce();
  seen(200, 0, GROUP, box(100, 340)).clear();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 82, animated: false });
});

it("is the field alone where nothing goes with it, and nothing where none is typed in", () => {
  seen(150, 0).clear();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 64, animated: false });
  scrollTo.mockClear();
  focused.field = null;
  seen(150, 0, GROUP).clear();
  expect(scrollTo).not.toHaveBeenCalled();
});

it("is counted from the top on a page that has just begun there", () => {
  // The page before was read to its end: from there the label would be brought down to the edge.
  const found = seen(400, 600, GROUP);
  found.toTop();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
  found.clear();
  expect(scrollTo).toHaveBeenCalledOnce();
});

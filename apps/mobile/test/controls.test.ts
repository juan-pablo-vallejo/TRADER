// The words of a button at work (src/ui/controls.tsx, Button), drawn with no phone beneath it
// (drawn.ts): what is read, and what only keeps the room for it.
import { expect, it, vi } from "vitest";

const layout = vi.hoisted(() => ({ text: "default" }));
vi.mock("react-native", () => ({
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: unknown) => styles },
  View: "View",
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
vi.mock("expo-router", () => ({ useScrollToTop: () => undefined }));
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("../src/layout", () => ({ useLayout: () => layout }));
vi.mock("../src/motion", () => ({ useReduceMotion: () => false }));
vi.mock("../src/ui/band-frame", () => ({
  BandFrame: "BandFrame",
  useBandFrame: () => null,
}));
vi.mock("../src/ui/press", () => ({ Press: "Press" }));
vi.mock("../src/ui/text", () => ({ Text: "Text" }));

import { Button } from "../src/ui/controls";
import { drawn, type Part } from "./drawn";

// Its words as they are read, and the ones that are there for their room alone.
const words = (given: Omit<Parameters<typeof Button>[0], "testID" | "onPress">) => {
  const page = drawn(Button, { testID: "act", onPress: () => undefined, ...given });
  const unseen = (part: Part) => part.props.accessibilityElementsHidden === true;
  const texts = page.parts().filter((part) => part.type === "Text");
  return {
    read: texts.filter((part) => !unseen(part)).map((part) => part.props.children),
    room: texts.filter(unseen).map((part) => part.props.children),
    busy: page.part("act").props.accessibilityState.busy as unknown,
  };
};

it("says what it does as it was named, or three dots after its own words", () => {
  const save = { label: "Save", atWork: "Saving…" };
  expect(words({ ...save, busy: false })).toEqual({
    read: ["Save"],
    room: ["Saving…"],
    busy: false,
  });
  expect(words({ ...save, busy: true })).toEqual({
    read: ["Saving…"],
    room: ["Saving…"],
    busy: true,
  });
  expect(words({ label: "Sign in", busy: true })).toEqual({
    read: ["Sign in…"],
    room: ["Sign in…"],
    busy: true,
  });
  // One that never works keeps no room for it.
  expect(words({ label: "Close" })).toEqual({
    read: ["Close"],
    room: [],
    busy: undefined,
  });
});

it("says it beside a vendor's mark too, on a line of its own", () => {
  const google = { label: "Continue with Google", mark: "G" };
  expect(words({ ...google, busy: true })).toEqual({
    read: ["Continue with Google…"],
    room: [],
    busy: true,
  });
});

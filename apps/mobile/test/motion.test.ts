// What fades (src/motion.ts) and the shade behind a sheet (src/ui/shade.tsx).
import { describe, expect, it, vi } from "vitest";

// React Native's own module does not load in a test; the rules here need none of it.
vi.mock("react-native", () => ({
  AccessibilityInfo: {},
  Animated: {},
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));

import { presence, type Presence } from "../src/motion";
import { time } from "../src/theme";
import { shade, shaded } from "../src/ui/shade";

const after = (...events: Parameters<typeof presence>[1][]): Presence =>
  events.reduce(presence, "closed");

describe("something that fades", () => {
  it("is open, closing until its fade is over, and closed", () => {
    expect(after()).toBe("closed");
    expect(after("open")).toBe("open");
    expect(after("open", "close")).toBe("closing");
    expect(after("open", "close", "gone")).toBe("closed");
  });

  it("opened again while it closes is open, whatever the first fade says at its end", () => {
    expect(after("open", "close", "open")).toBe("open");
    expect(after("open", "close", "open", "gone")).toBe("open");
    expect(after("open", "close", "open", "close", "gone")).toBe("closed");
  });

  it("never shown is never drawn on its way out", () => {
    expect(after("close")).toBe("closed");
    expect(after("close", "gone")).toBe("closed");
  });

  it("comes slower than it goes, and a message with Undo stands eight seconds", () => {
    expect(time).toMatchObject({ in: 180, out: 100, toast: 8000 });
  });
});

describe("the shade", () => {
  it("stands while any sheet is open, one closing as the next opens included", () => {
    expect(shaded()).toBe(false);
    const first = shade();
    expect(shaded()).toBe(true);
    const second = shade();
    first();
    expect(shaded()).toBe(true);
    second();
    expect(shaded()).toBe(false);
  });
});

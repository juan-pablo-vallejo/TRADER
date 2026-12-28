// The width and text classes a screen fits itself to (src/layout.ts), at their edges.
import { describe, expect, it, vi } from "vitest";

// React Native's own module does not load in a test; the classes need none of it.
vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
}));

import {
  abreast,
  ageLines,
  bandShut,
  besideTimer,
  brokenWord,
  clearOffset,
  level,
  low,
  markSize,
  narrow,
  paired,
  roomy,
  scrollEdges,
  shared,
  signSize,
  textClass,
  underEdge,
  widthClass,
} from "../src/layout";

describe("the layout classes", () => {
  it("reads the window's width", () => {
    expect(widthClass(320)).toBe("compact");
    expect(widthClass(359)).toBe("compact");
    expect(widthClass(360)).toBe("regular");
    expect(widthClass(440)).toBe("regular");
  });

  it("gives a name its own line up to 360 points, and shares it from an iPhone SE on", () => {
    expect(narrow(320)).toBe(true);
    expect(narrow(360)).toBe(true);
    expect(narrow(375)).toBe(false);
    expect(narrow(402)).toBe(false);
  });

  it("puts a button beside words where they keep the narrowest phone's line, else under", () => {
    expect([roomy(320, 1), roomy(360, 1), roomy(375, 1.118)]).toEqual([true, true, true]);
    // Android's next sizes on its small phones, and an iPhone SE's second.
    expect([roomy(320, 1.15), roomy(360, 1.15), roomy(375, 1.235)]).toEqual([
      false,
      false,
      false,
    ]);
    expect([roomy(411, Math.fround(1.3)), roomy(440, 2)]).toEqual([false, false]);
  });

  it("lets a person's row share its lines where a phone has the narrowest one's room", () => {
    // The ordinary size, and an iPhone's next: from an iPhone SE on.
    for (const width of [375, 384, 402, 411, 440]) expect(shared(width, 1)).toBe(true);
    for (const width of [320, 360]) expect(shared(width, 1)).toBe(false);
    expect([shared(375, 1.118), shared(402, 1.118)]).toEqual([true, true]);
    // The one after: no longer on an iPhone SE.
    expect([shared(375, 1.235), shared(402, 1.235)]).toEqual([false, true]);
    // At a larger text never, however wide the phone.
    expect([shared(440, Math.fround(1.3)), shared(1024, 2)]).toEqual([false, false]);
  });

  it("stands a break's words beside its clock only where they are whole on two lines", () => {
    // The ordinary size: beside it from an iPhone of 390 points on.
    for (const width of [390, 402, 411, 440])
      expect(besideTimer(width, 1, "0:41:07")).toBe(120);
    for (const width of [320, 360, 375, 384])
      expect(besideTimer(width, 1, "0:41:07")).toBe(null);
    // From ten hours on the clock is a figure longer.
    expect([
      besideTimer(402, 1, "10:41:07"),
      besideTimer(411, 1, "10:41:07"),
      besideTimer(440, 1, "10:41:07"),
    ]).toEqual([null, null, 120]);
    // At a larger text they need a wider phone, and grow with it.
    expect(besideTimer(402, 1.118, "0:41:07")).toBe(null);
    expect(besideTimer(440, 1.118, "0:41:07")).toBeCloseTo(134.16);
    for (const text of [1.235, 1.353, 1.64, 3.12])
      expect(besideTimer(440, text, "0:41:07")).toBe(null);
  });

  it("stands short things two and two only where their longest word is whole", () => {
    // The ordinary size: from an iPhone SE on, and not on the commonest small Android.
    for (const width of [375, 384, 402, 411, 440]) expect(paired(width, 1)).toBe(true);
    for (const width of [320, 360]) expect(paired(width, 1)).toBe(false);
    // An iPhone's two next sizes, and Android's: a wider phone alone.
    expect([paired(402, 1.118), paired(440, 1.118)]).toEqual([false, true]);
    expect([paired(402, 1.235), paired(440, 1.235)]).toEqual([false, true]);
    expect([paired(411, 1.15), paired(448, 1.15)]).toEqual([false, true]);
    // At a larger text never, however wide the phone.
    expect([paired(440, Math.fround(1.3)), paired(1024, 2)]).toEqual([false, false]);
  });

  it("stands an invoice's two lesser buttons side by side only where their words are whole", () => {
    // The ordinary size: on every phone, the narrowest too.
    for (const width of [320, 360, 375, 402, 411, 440])
      expect(abreast(width, 1)).toBe(true);
    // The next sizes: not at 320 points.
    expect([abreast(320, 1.15), abreast(360, 1.15), abreast(375, 1.235)]).toEqual([
      false,
      true,
      true,
    ]);
    // A larger text needs a wider phone.
    expect([abreast(360, 1.3), abreast(402, 1.353), abreast(411, 1.5)]).toEqual([
      false,
      true,
      false,
    ]);
    // At the largest never, however wide the phone.
    expect(abreast(1024, 2)).toBe(false);
  });

  it("stands an amount beside its customer's name only where the longest word is whole", () => {
    const [short, long] = ["Harbor View Condos", "Construcciones Medina"];
    // The ordinary size: on every phone, but for the longest words on the narrowest.
    for (const width of [320, 360, 375, 402, 411, 440])
      expect(level(width, 1, short, "$2,485.00")).toBe(true);
    expect([level(320, 1, long, "$2,485.00"), level(360, 1, long, "$2,485.00")]).toEqual([
      false,
      true,
    ]);
    // The next sizes, and a small iPhone's largest before the accessibility ones.
    expect([
      level(360, 1.15, short, "$12,485.00"),
      level(360, 1.15, long, "$2,485.00"),
    ]).toEqual([true, false]);
    expect([
      level(375, 1.353, short, "$2,485.00"),
      level(375, 1.353, long, "$2,485.00"),
    ]).toEqual([true, false]);
    // At the largest never, however wide the phone.
    expect(level(1024, 2, short, "$2,485.00")).toBe(false);
  });

  it("sets an answer's age beside a title on one line, on two, or on the page", () => {
    // The phone's own text size: whole from the commonest small Android on, two at 320.
    for (const width of [360, 375, 402, 411, 440]) expect(ageLines(width, 1)).toBe(1);
    expect(ageLines(320, 1)).toBe(2);
    // A larger text needs a wider phone for the same.
    expect([ageLines(411, 1.15), ageLines(402, 1.235)]).toEqual([1, 2]);
    expect([ageLines(360, 1.15), ageLines(320, 1.15)]).toEqual([2, 0]);
    expect([ageLines(402, 1.353), ageLines(360, 1.3)]).toEqual([2, 0]);
    // At the largest the band keeps its title alone, however wide the phone.
    expect([ageLines(402, 1.8), ageLines(1024, 2)]).toEqual([0, 0]);
  });

  it("reads the phone's text size", () => {
    expect(textClass(1)).toBe("default");
    expect(textClass(1.29)).toBe("default");
    expect(textClass(1.3)).toBe("large");
    expect(textClass(1.5)).toBe("large");
    // Android's own steps come in single precision: 1.2999999523162842.
    expect(textClass(Math.fround(1.3))).toBe("large");
    // iOS's accessibility sizes, from the first, and Android's largest two.
    expect([textClass(1.64), textClass(3.12)]).toEqual(["huge", "huge"]);
    expect([textClass(Math.fround(1.8)), textClass(2)]).toEqual(["huge", "huge"]);
  });

  it("says what of a scrolling view is hidden over it and under its foot", () => {
    const page = { content: 900, view: 500 };
    expect(scrollEdges({ ...page, offset: 0 })).toEqual({ above: false, below: true });
    expect(scrollEdges({ ...page, offset: 200 })).toEqual({ above: true, below: true });
    expect(scrollEdges({ ...page, offset: 400 })).toEqual({ above: true, below: false });
    // An iPhone pulls a page past both its ends, and a phone rounds to parts of a point.
    expect(scrollEdges({ ...page, offset: 440 }).below).toBe(false);
    expect(scrollEdges({ ...page, offset: -40 }).above).toBe(false);
    expect(scrollEdges({ ...page, offset: 399.6 }).below).toBe(false);
    // A page that fits, and one not laid out yet.
    expect(scrollEdges({ offset: 0, content: 300, view: 500 }).below).toBe(false);
    expect(scrollEdges({ offset: 0, content: 900, view: 0 }).below).toBe(false);
  });

  it("scrolls the field being typed in clear of what stands over and under it", () => {
    const view = 200;
    // Under the foot, or half under it: up until all of it and a little more shows.
    expect(clearOffset({ y: 400, height: 48 }, { offset: 0, view })).toBe(260);
    expect(clearOffset({ y: 170, height: 48 }, { offset: 0, view })).toBe(30);
    // Over the top: down to it, and never past the page's own top.
    expect(clearOffset({ y: 100, height: 48 }, { offset: 180, view })).toBe(88);
    expect(clearOffset({ y: 4, height: 48 }, { offset: 60, view })).toBe(0);
    // Clear already: nothing moves under the finger.
    expect(clearOffset({ y: 100, height: 48 }, { offset: 0, view })).toBeNull();
    // Taller than what shows: its top.
    expect(clearOffset({ y: 400, height: 300 }, { offset: 0, view })).toBe(388);
  });

  it("draws the mark on sign-in by the room the phone has", () => {
    // An iPhone 17, a common Android, a narrow one, an iPhone SE.
    expect(markSize(402, 874, "default")).toBe(88);
    expect(markSize(360, 768, "large")).toBe(88);
    expect(markSize(320, 712, "default")).toBe(56);
    expect(markSize(375, 667, "default")).toBe(48);
    for (const [width, height] of [
      [402, 874],
      [320, 712],
      [375, 667],
    ] as const)
      expect(markSize(width, height, "huge")).toBe(56);
    expect([low(667), low(699), low(700), low(712)]).toEqual([true, true, false, false]);
  });

  it("draws a page's sign whole, smaller or not at all by the room over its title", () => {
    expect([signSize(200), signSize(121)]).toEqual([96, 96]);
    expect([signSize(120), signSize(80)]).toEqual([64, 64]);
    expect(signSize(79)).toBeNull();
  });

  it("finds a word split across two lines", () => {
    expect(brokenWord(["One line"])).toBe(false);
    expect(brokenWord(["Clock ", "in"])).toBe(false);
    expect(brokenWord(["Gate code 4411.", "Park"])).toBe(false);
    expect(brokenWord(["well-", "known"])).toBe(false);
    expect(brokenWord(["Line one\n", "Line two"])).toBe(false);
    expect(brokenWord(["Contraseñ", "a"])).toBe(true);
    expect(brokenWord(["Sincroniz", "ación"])).toBe(true);
    expect(brokenWord(["first ", "Wor", "d"])).toBe(true);
    // A time of day that loses its last mark, or a figure, to the next line.
    expect(brokenWord(["7:00 a. m", "."])).toBe(true);
    expect(brokenWord(["10:0", "0 a. m."])).toBe(true);
    expect(brokenWord(["until 3:30 p. m. ", "today"])).toBe(false);
  });
});

// Its row is 64 points high, under a margin of 16 (src/theme.ts).
describe("the band over a page that scrolls", () => {
  // An iPhone 17's Crew: the open band covers 58 points of a page that scrolls 300.
  const crew = { range: 300, over: 58 };
  // Whether it is shut at each of these places in turn, from open.
  const through = (offsets: number[], page = crew): boolean[] => {
    let shut = false;
    return offsets.map((offset) => {
      shut = bandShut(offset, page, shut);
      return shut;
    });
  };

  it("shuts once the first row has left the view, and opens at the page's top", () => {
    expect(through([0, 40, 79, 80, 300])).toEqual([false, false, false, true, true]);
    expect(through([200, 79, 40, 1, 0])).toEqual([true, true, true, true, false]);
  });

  it("does not flicker around either edge", () => {
    expect(through([79, 80, 79, 81, 78])).toEqual([false, true, true, true, true]);
    expect(through([200, 1, 0, 1, 0, 79])).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("takes a bounce past either end for that end", () => {
    expect(through([200, 30, -24, -3, 0, 2])).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(through([290, 340, 300])).toEqual([true, true, true]);
  });

  it("stays open over a page too short to scroll, however far it is pulled", () => {
    expect(through([60, 140, 0], { range: -120, over: 58 })).toEqual([
      false,
      false,
      false,
    ]);
    // Or one that ends before its first row is gone.
    expect(through([79, 140, 79], { range: 79, over: 58 })).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("uncovers the list, never the bare page over it", () => {
    // A worker's Today on the clock: its band covers more than the first row.
    expect(through([80, 115, 116], { range: 300, over: 116 })).toEqual([
      false,
      false,
      true,
    ]);
  });
});

describe("a list that begins near the end of the view", () => {
  const list = { y: 400, first: 90 };

  it("stands where it is while its heading and first row are whole", () => {
    expect(underEdge(list, 490)).toBe(0);
    expect(underEdge(list, 700)).toBe(0);
  });

  it("begins under the edge where they would be cut through", () => {
    for (const view of [401, 430, 489]) {
      expect(list.y + underEdge(list, view)).toBe(view);
    }
  });

  it("is left alone where the page scrolls to it already", () => {
    expect(underEdge(list, 400)).toBe(0);
    expect(underEdge(list, 300)).toBe(0);
  });
});

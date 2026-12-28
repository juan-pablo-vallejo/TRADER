// How a screen fits the phone it is on, from the window alone: never which phone it is.
//
// Width: `compact` under 360 points (a small Android, an iPhone SE at zoom), and `regular`.
// Text: from the phone's text size, `default`, `large` from 1.3 times, and `huge` from 1.6
// times (iOS's accessibility sizes, Android's largest two). A screen asks the class, and the
// shared pieces answer it: at `large` rows wrap, a mark sits above its words and a button's
// words take the lines they need; at `huge` everything stacks, the navy band keeps only its
// title, a foot keeps at most its one main button and the rest scrolls, and no line count is
// capped.
import { useWindowDimensions } from "react-native";

import { border, grows, size, space } from "./theme";

export type WidthClass = "compact" | "regular";
export type TextClass = "default" | "large" | "huge";

export const widthClass = (width: number): WidthClass =>
  width < 360 ? "compact" : "regular";

export const textClass = (fontScale: number): TextClass => {
  // Android hands over its 1.3 in single precision, a hair under it.
  const times = Math.round(fontScale * 100) / 100;
  return times >= 1.6 ? "huge" : times >= 1.3 ? "large" : "default";
};

// The lines the age of an answer takes at the right end of a band's title (ui/age-line.tsx),
// beside the longest of them, "Schedule" and "Facturas": one; two on a small phone or at a
// larger text; none where not even two fit, or the band keeps its title alone, and then it
// stands on the page. Counted in points of the phone's own text size, the page's margins and
// the gap between the two left out.
export const ageLines = (width: number, fontScale: number): 0 | 1 | 2 => {
  const room = (width - 40) / fontScale;
  if (room < 260 || textClass(fontScale) === "huge") return 0;
  return room < 317 ? 2 : 1;
};

// Up to 360 points, the commonest small Android: a name has no room beside its hours, "De
// 7:00 a. m. a 3:30 p. m." being most of the line, nor one column of names beside another.
// `compact` begins below it, where two buttons have no room side by side either.
export const narrow = (width: number): boolean => width <= 360;

// Whether a phone leaves its words the narrowest one's line, 320 points of its own text size,
// so that a button may stand beside them: a small Android does at the ordinary size alone, an
// iPhone SE up to the size after its own.
export const roomy = (width: number, fontScale: number): boolean =>
  width / fontScale >= 320;

// Whether a person's row shares its lines (ui/person-row.tsx): the name with the hours, the
// job with the badge.
export const shared = (width: number, fontScale: number): boolean =>
  !narrow(width) && textClass(fontScale) === "default" && roomy(width, fontScale);

// Whether short things stand two and two (ui/choice.tsx): names in two columns, a word before
// its time's arrows. Counted in points of the phone's own text size, the page's margins, the
// gaps and each one's edge left out, so that a mark and the longest of the app's own words
// there, "Transferencia", are whole: from an iPhone SE on at the ordinary size, and at the
// next ones on wider phones alone.
export const paired = (width: number, fontScale: number): boolean =>
  !narrow(width) &&
  textClass(fontScale) === "default" &&
  (width - 108) / fontScale >= 267;

// Whether an invoice's two lesser buttons stand side by side at the page's foot: where the
// longest of their words, "Enviar por correo al cliente" on two lines beside "Abriendo…", are
// whole. Counted as above; else one over the other.
export const abreast = (width: number, fontScale: number): boolean =>
  textClass(fontScale) !== "huge" && (width - 92) / fontScale >= 225;

// Whether an amount stands at the end of its customer's line in the invoices' list: where the
// name's longest word is whole beside it, a letter of either being about 10.4 points wide.
// Counted as above; else it stands under the name.
export const level = (
  width: number,
  fontScale: number,
  name: string,
  amount: string,
): boolean => {
  const word = Math.max(...name.split(" ").map((part) => part.length));
  const room = (width - 104) / fontScale;
  return textClass(fontScale) !== "huge" && (word + amount.length) * 10.4 <= room;
};

// How wide the words after a break's stopped clock are beside it, on two lines; null where
// they have no room there, and then they stand under it on one. The clock is a figure 37
// points wide, twice a colon of 18, and as many figures as it shows.
export const besideTimer = (
  width: number,
  fontScale: number,
  shown: string,
): number | null => {
  const timer = (shown.length - 2) * 37 + 2 * 18;
  const words = size.besideTimer * fontScale;
  const room = width - 2 * space[4] - timer * Math.min(fontScale, grows.timer) - space[3];
  return words <= room ? words : null;
};

// Whether the band over a page that scrolls is shut to its one line (ui/band-frame.tsx), from
// how far the page is scrolled, how far it can be, how much of the page the open band covers,
// and whether it is shut now. It shuts once the first row has left the view, and not before
// what it uncovers is the list, never the bare page over it; it opens at the page's top. In
// the gap between the two it stays as it is, so it never flickers. An iPhone pulls a page past
// both its ends: past the bottom counts as the bottom, so a page too short to scroll never
// shuts it, and past the top as the top.
export const bandShut = (
  offset: number,
  page: { range: number; over: number },
  shut: boolean,
): boolean => {
  const at = Math.min(offset, page.range);
  if (at <= 0) return false;
  return shut || at >= Math.max(space[4] + size.row, page.over);
};

// The room left over a list so that its first row is not cut through where the view ends, over
// a foot that stands still (ui/day-entries.tsx): none where its heading and that row stand
// whole in the view, or begin under its edge already; else what moves them under the edge,
// where the page scrolls to them.
export const underEdge = (list: { y: number; first: number }, view: number): number =>
  list.y >= view || list.y + list.first <= view ? 0 : view - list.y;

// Whether something of a scrolling view is hidden over its top and under its foot
// (ui/foot.tsx). A point is no difference: the phones round to parts of one. Before the view
// has been laid out nothing is said to be hidden.
export const scrollEdges = (at: {
  offset: number;
  content: number;
  view: number;
}): { above: boolean; below: boolean } => ({
  above: at.offset > border.hairline,
  below: at.view > 0 && at.content - at.view - at.offset > border.hairline,
});

// How far a view must be scrolled for the field being typed in to stand clear in it, with a
// little room at both ends; null where it already does. Of a field taller than the view its
// top is shown.
export const clearOffset = (
  field: { y: number; height: number },
  at: { offset: number; view: number },
): number | null => {
  const highest = Math.max(0, field.y - space[3]);
  const lowest = field.y + field.height + space[3] - at.view;
  if (at.offset >= lowest && at.offset <= highest) return null;
  return at.offset > highest ? highest : Math.min(lowest, highest);
};

// A low screen, an iPhone SE's: sign-in stands closer there, so that every button is in view.
export const low = (height: number): boolean => height < 700;

// D'Sierra's mark over sign-in's title: whole where the phone has the room.
export const markSize = (width: number, height: number, text: TextClass): number => {
  if (text === "huge") return size.markSmall;
  if (low(height)) return size.markLow;
  return widthClass(width) === "compact" ? size.markSmall : size.mark;
};

// The sign on a page that asks for a permission (ui/band.tsx), by the free height over the
// title: whole, smaller, or none where it would crowd the words.
export const signSize = (free: number): number | null =>
  free > size.sign + space[6]
    ? size.sign
    : free >= size.signLow + space[4]
      ? size.signLow
      : null;

export function useLayout(): {
  width: WidthClass;
  narrow: boolean;
  roomy: boolean;
  shared: boolean;
  paired: boolean;
  abreast: boolean;
  level: (name: string, amount: string) => boolean;
  besideTimer: (shown: string) => number | null;
  low: boolean;
  text: TextClass;
  ageLines: 0 | 1 | 2;
  mark: number;
} {
  const { width, height, fontScale } = useWindowDimensions();
  return {
    width: widthClass(width),
    narrow: narrow(width),
    roomy: roomy(width, fontScale),
    shared: shared(width, fontScale),
    paired: paired(width, fontScale),
    abreast: abreast(width, fontScale),
    level: (name, amount) => level(width, fontScale, name, amount),
    besideTimer: (shown) => besideTimer(width, fontScale, shown),
    low: low(height),
    text: textClass(fontScale),
    ageLines: ageLines(width, fontScale),
    mark: markSize(width, height, textClass(fontScale)),
  };
}

// A word split across two lines: a line that ends in a letter or a figure, and the next that
// begins with one, or with the mark that closes a word (the last one of "7:00 a. m."). A
// break at a space leaves the space on the line before, and one at a hyphen leaves the
// hyphen, so neither is a split. The letters are English's and Spanish's.
const WORD = "0-9A-Za-zÀ-ÖØ-öø-ÿ";
const ENDS = new RegExp(`[${WORD}]$`);
const BEGINS = new RegExp(`^[${WORD}.,;:!?)%…]`);
export const brokenWord = (lines: readonly string[]): boolean =>
  lines.some(
    (line, i) => i + 1 < lines.length && ENDS.test(line) && BEGINS.test(lines[i + 1]!),
  );

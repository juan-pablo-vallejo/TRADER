// A week's day columns beside the panel of what is open in one of them, a day in Hours or a
// shift in Schedule (use-days-in-place.ts): the panel covers the right part of the table, so
// the days change place by whole columns, and by no more than it takes for the opened day to
// stand whole between the names and the panel. The days before those follow, under the panel.
// The order in the page is the order seen, for the keyboard and a screen reader too.

// How many whole days stand between the names and the panel: where the names end, where the
// panel starts, and how wide a day is.
export const daysBeside = (names: number, panel: number, day: number): number =>
  Math.max(1, Math.floor((panel - names) / day));

// The days in the order they stand. `opened`: the opened day's place in the week, or -1 for
// none of them.
export function daysInOrder(
  days: readonly string[],
  opened: number,
  room: number,
): string[] {
  const first = Math.max(0, opened - room + 1);
  return [...days.slice(first), ...days.slice(0, first)];
}

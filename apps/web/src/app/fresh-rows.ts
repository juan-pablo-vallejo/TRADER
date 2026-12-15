// Which rows of a list fade in as they arrive (use-fresh-rows.ts): a row whose key was not
// in the previous drawing of an already-drawn list, and only while the person's own write
// is behind it. A first paint has no previous drawing; a read that returns the same rows
// has no new key; a filter change brings rows with no write of the person's behind them.
// Pure.

// How long a write stays the reason for a row that arrives: long enough for a save to
// answer and the list to be read again, short enough that a filter changed after it is
// its own act.
export const FRESH_WINDOW = 10_000;

export function freshKeys(
  previous: readonly string[] | null,
  next: readonly string[],
  // When the person's latest write was sent, in ms; null when there was none.
  lastWrite: number | null,
  now: number,
): string[] {
  if (previous === null || lastWrite === null) return [];
  if (now - lastWrite > FRESH_WINDOW) return [];
  const before = new Set(previous);
  return next.filter((key) => !before.has(key));
}

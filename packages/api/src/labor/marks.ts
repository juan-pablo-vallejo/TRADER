// The marks of a stretch on the clock: what its shape says the office may want to look at
// before payroll. Pure: no database, no clock. A flag is about one entry, judged as it is
// written and stored with it (sync/flags.ts); a mark is about a stretch from its clock-in to
// its clock-out as they stand now, so it is worked out at every read and stored nowhere, and
// it goes when a correction or a void takes away what it was about. The reads show it beside
// the flags of the clock-out, the entry that would be corrected. Like a flag it is evidence:
// it changes no figure.
import { LONG_STRETCH_HOURS, MARKS, type Mark } from "../contract/clock";
import { REASON_ORDER, type EntryFlag } from "../sync/flags";
import type { Session } from "./fold";

// What a day can be flagged with, in the order it is shown: its entries' flags, then the marks.
export type DayFlag = EntryFlag | Mark;
export const DAY_FLAGS: readonly DayFlag[] = [...REASON_ORDER, ...MARKS];

const HOUR_MS = 3_600_000;

export function marksOf(s: Session): Mark[] {
  if (s.voided || s.elapsedMs === null) return [];
  const holds: Record<Mark, boolean> = {
    ended_on_break: s.endedOnBreak,
    long_stretch: s.elapsedMs > LONG_STRETCH_HOURS * HOUR_MS,
  };
  return MARKS.filter((mark) => holds[mark]);
}

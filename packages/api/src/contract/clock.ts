// The clock's rule, the one copy: which entry may follow which. The server's fold
// (labor/fold.ts) refuses anything else; the phone's clock reads its own records through the
// same table, so it never shows a state the server will not reach, and never offers a tap the
// server will refuse.
import type { ENTRY_FLAGS } from "./enums";

// Where a person's clock stands: off, on the clock, or on a break.
export type ClockStep = "idle" | "working" | "paused";

// An entry that moves the clock; a void names a session and is not a step in it.
export type ClockEntry = "started" | "paused" | "resumed" | "ended";

export const CLOCK_TRANSITIONS: Readonly<
  Record<ClockStep, Readonly<Partial<Record<ClockEntry, ClockStep>>>>
> = {
  idle: { started: "working" },
  working: { paused: "paused", ended: "idle" },
  paused: { resumed: "working", ended: "idle" },
};

// Where an entry leaves the clock, or undefined when the server refuses it from there.
export const clockAfter = (step: ClockStep, entry: ClockEntry): ClockStep | undefined =>
  CLOCK_TRANSITIONS[step][entry];

// How many minutes before a shift's start a clock-in is admitted, where the schedule is
// enforced (shifts/eligibility.ts); the phone offers the shift from the same minute.
export const EARLY_MINUTES = 15;

// How many hours one stretch may last, from clock-in to clock-out with its breaks, before the
// office is asked to look at it (labor/marks.ts): a longer one is marked, one of exactly this
// long is not.
export const LONG_STRETCH_HOURS = 12;

// What a stretch can be marked with. `ended_on_break`: the clock-out came while a break was
// running, so all the time since that break began is break. `long_stretch`: more than
// LONG_STRETCH_HOURS from clock-in to clock-out, breaks included.
export const MARKS = ["ended_on_break", "long_stretch"] as const;
export type Mark = (typeof MARKS)[number];

// Whether a flag or a mark asks the office for a look. Every one does but `offline`, which
// says how the entry came, kept on the phone and sent later, and nothing against its time.
export const asksForLook = (flag: (typeof ENTRY_FLAGS)[number] | Mark): boolean =>
  flag !== "offline";

// Whether a person's day on a job has a line of its own, on Hours' list and in the payroll
// file: one with hours, and a marked one whatever its hours round to, since a break nobody
// ended can take a whole day.
export const hasLine = (day: { hundredths: number; flags: readonly string[] }): boolean =>
  day.hundredths > 0 || MARKS.some((mark) => day.flags.includes(mark));

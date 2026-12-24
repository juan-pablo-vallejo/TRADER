// The early clock-in, minute by minute: one table of cases for the rule's three copies. The
// server admits the start (src/shifts/eligibility.ts), the phone offers it (apps/mobile
// src/sync/clock.ts) and the office shows a worker what their phone offers (apps/web
// (office)/week/worker-view.ts). Each copy's own suite runs the whole table, so a copy that
// answers one minute its own way turns its suite red: a phone never offers a clock-in the
// server refuses, nor hides one it takes.
//
// At each minute, the shift a clock-in is taken on, or none; and with none, what a screen
// says instead: the start of the next shift that day, or null when none is left. The times
// are written out, and not worked out from EARLY_MINUTES, so the table holds the number too.
type Minute = { minute: string; on: string | null; next: string | null };

const on = (minute: string, id: string): Minute => ({ minute, on: id, next: null });
const later = (minute: string, next: string): Minute => ({ minute, on: null, next });
const over = (minute: string): Minute => ({ minute, on: null, next: null });

export const EARLY_CASES: {
  name: string;
  shifts: { id: string; start: string; end: string }[];
  expected: Minute[];
}[] = [
  {
    name: "one shift",
    shifts: [{ id: "A", start: "08:00", end: "12:00" }],
    expected: [
      later("00:00", "08:00"),
      later("07:44", "08:00"),
      on("07:45", "A"),
      on("07:46", "A"),
      on("07:59", "A"),
      on("08:00", "A"),
      on("11:59", "A"),
      over("12:00"),
      over("23:59"),
    ],
  },
  {
    // The second is inside its fifteen minutes while the first still runs: the first holds.
    name: "two shifts that touch",
    shifts: [
      { id: "A", start: "08:00", end: "12:00" },
      { id: "B", start: "12:00", end: "16:00" },
    ],
    expected: [
      later("07:44", "08:00"),
      on("07:45", "A"),
      on("11:44", "A"),
      on("11:45", "A"),
      on("11:59", "A"),
      on("12:00", "B"),
      on("15:59", "B"),
      over("16:00"),
    ],
  },
  {
    // The gap is shorter than fifteen minutes: the first until it ends, then the second.
    name: "two shifts ten minutes apart",
    shifts: [
      { id: "A", start: "08:00", end: "12:00" },
      { id: "B", start: "12:10", end: "16:00" },
    ],
    expected: [
      later("07:44", "08:00"),
      on("07:45", "A"),
      on("11:54", "A"),
      on("11:55", "A"),
      on("11:59", "A"),
      on("12:00", "B"),
      on("12:09", "B"),
      on("12:10", "B"),
      on("15:59", "B"),
      over("16:00"),
    ],
  },
  {
    name: "two shifts an hour apart",
    shifts: [
      { id: "A", start: "08:00", end: "12:00" },
      { id: "B", start: "13:00", end: "16:00" },
    ],
    expected: [
      later("07:44", "08:00"),
      on("07:45", "A"),
      on("11:59", "A"),
      later("12:00", "13:00"),
      later("12:44", "13:00"),
      on("12:45", "B"),
      on("12:59", "B"),
      on("13:00", "B"),
      on("15:59", "B"),
      over("16:00"),
    ],
  },
];

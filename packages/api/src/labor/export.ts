// labor.export: payroll hours for any range of work dates, as a file. One row per worker,
// work date and job with hours that have ended; the figure is that cell's own
// (labor/hours.ts: the day's total on the job, rounded once, half-up to the hundredth) and
// nothing here adds or rounds. Each row carries the flags of the entries behind it and the
// marks of its stretches (labor/marks.ts), so whoever runs payroll sees what the office may
// still want to look at; a marked day is a row even at 0.00 (contract/clock.ts, hasLine).
// Hours only: no rate, no pay. There is no pay period: the same range
// asked again later answers what the ledger says then, and nothing is frozen by an export.
// Names are today's; ids are in the file so a renamed person or job is still the same one. A
// read: no write.
import { z } from "zod";

import { workDay } from "../shifts/write";
import type { Tx } from "../core/context";
import { csv, hoursText, text } from "../core/csv";
import type { AppUser } from "../core/resolve-user";
import { readHours, type HoursOutput } from "./day-hours";
import { hasLine } from "../contract/clock";
import { compareNames } from "../contract/order";

// Any range that runs forward: a year of payroll is one file.
export const exportInput = z
  .strictObject({ from: workDay, to: workDay })
  .refine((v) => v.from <= v.to, {
    message: "A range runs forward.",
    path: ["to"],
  });

export const exportOutput = z.strictObject({
  filename: z.string(),
  csv: z.string(),
  // What the file adds up to, for the office to check against the screen.
  hundredths: z.number().int(),
  // What the range still holds that the office may want to settle first: entries that
  // carry a flag or a mark, those of them that ask for a look, and sessions with no
  // clock-out, whose time is in no row of the file.
  flaggedEntries: z.number().int(),
  askingEntries: z.number().int(),
  openSessions: z.number().int(),
});

export const PAYROLL_COLUMNS = [
  "employee",
  "employee_id",
  "work_date",
  "job",
  "job_id",
  "hours",
  "flags",
] as const;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Pure: the file of what the hours read answered. By employee name, then work date, then job.
export function payrollCsv(cells: HoursOutput["cells"]): string {
  const rows = cells
    .filter(hasLine)
    .sort(
      (a, b) =>
        compareNames(a.worker.name, b.worker.name) ||
        compare(a.worker.id, b.worker.id) ||
        compare(a.workDate, b.workDate) ||
        compareNames(a.job.name, b.job.name) ||
        compare(a.job.id, b.job.id),
    )
    .map((c) => [
      text(c.worker.name),
      c.worker.id,
      c.workDate,
      text(c.job.name),
      c.job.id,
      hoursText(c.hundredths),
      c.flags.join(" "),
    ]);
  return csv([[...PAYROLL_COLUMNS], ...rows]);
}

export async function exportHours(
  tx: Tx,
  user: AppUser,
  input: z.infer<typeof exportInput>,
): Promise<z.infer<typeof exportOutput>> {
  const read = await readHours(tx, user, input);
  return {
    filename: `payroll-hours-${input.from}-to-${input.to}.csv`,
    csv: payrollCsv(read.cells),
    hundredths: read.totals.hundredths,
    flaggedEntries: read.totals.flaggedEntries,
    askingEntries: read.totals.askingEntries,
    openSessions: read.totals.openSessions,
  };
}

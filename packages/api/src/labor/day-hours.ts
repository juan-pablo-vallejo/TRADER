// The one place labor is aggregated from the database, and labor.hours, the office's read of
// it.
//
// readDayHours folds the whole ledger of each worker named (the fold is defined over all of
// it), read in one statement, so a cell is one committed state; the cells are
// labor/hours.ts's, computed there and nowhere else. Plain reads under RLS: no lock, no
// write, and no ledger row is touched.
//
// labor.hours answers the cells of a range of work dates, for the company or one person,
// optionally on one job: hours as rounded hundredths with each cell's flags, sessions still
// open counted beside them and never inside, and the sums of those cells per worker and for
// the whole answer: a total is the sum of rounded cells and is never rounded again, so the
// Hours screen and whatever exports it read one figure and add nothing themselves. With them
// it names who the range is about, so a person nobody recorded anything for is on the screen
// too. The range is refused past its bound, never truncated, and there is no limit, so
// nothing in it is left out.
import { companies, jobs, users, entries } from "@trader/db/schema";
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";

import { workDay } from "../shifts/write";
import type { Tx } from "../core/context";
import { groupBy } from "../core/group";
import type { AppUser } from "../core/resolve-user";
import { forbidden } from "../core/trpc";
import { readJob } from "../jobs/list";
import { sessionAccounting } from "./accounting";
import { dayHours, type DayCell } from "./hours";
import { RANGE_REFUSAL, rangeWithinBound } from "./ledger";
import { DAY_FLAGS } from "./marks";
import { compareNames } from "../contract/order";

// Every cell of the workers named, whatever its date or job: the caller selects.
export async function readDayHours(
  tx: Tx,
  workerIds: readonly string[],
  timeZone: string,
): Promise<DayCell[]> {
  if (workerIds.length === 0) return [];
  const rows = await tx
    .select()
    .from(entries)
    .where(inArray(entries.workerId, [...workerIds]));

  const ledgers = groupBy(rows, (r) => r.workerId);
  const flags = new Map(rows.map((r) => [r.id, r.flags]));
  return [...ledgers].flatMap(([workerId, ledger]) =>
    dayHours(workerId, sessionAccounting(ledger), timeZone, (id) => flags.get(id) ?? []),
  );
}

export async function companyZone(tx: Tx, companyId: string): Promise<string> {
  const [company] = await tx
    .select({ timezone: companies.timezone })
    .from(companies)
    .where(eq(companies.id, companyId));
  if (company === undefined) throw new Error("the caller's company is not visible");
  return company.timezone;
}

export const hoursInput = z
  .strictObject({
    from: workDay,
    to: workDay,
    workerId: z.uuid().optional(),
    jobId: z.uuid().optional(),
    // Only the cells that carry a flag or a mark: every sum below is then of those.
    flagged: z.boolean().optional(),
  })
  .refine(rangeWithinBound, RANGE_REFUSAL);

// The figures of a cell, and of any sum of cells: integer hundredths and counts.
const figures = {
  // Hundredths of an hour: the day's milliseconds, rounded once, half-up.
  hundredths: z.number().int(),
  // Sessions with no clock-out yet: nothing of theirs is above.
  openSessions: z.number().int(),
  // Entries that carry a flag, a stretch's marks being its clock-out's, each counted once.
  flaggedEntries: z.number().int(),
  // Those of them that ask for a look: every one but an entry that was only sent later.
  askingEntries: z.number().int(),
};
type Figures = { [K in keyof typeof figures]: number };

const NOTHING: Figures = {
  hundredths: 0,
  openSessions: 0,
  flaggedEntries: 0,
  askingEntries: 0,
};

// The sum of cells' figures. Each cell was rounded once (hours.ts); nothing is rounded here.
function sumOf(cells: readonly Figures[]): Figures {
  const sum = { ...NOTHING };
  for (const c of cells) {
    sum.hundredths += c.hundredths;
    sum.openSessions += c.openSessions;
    sum.flaggedEntries += c.flaggedEntries;
    sum.askingEntries += c.askingEntries;
  }
  if (!Object.values(sum).every(Number.isSafeInteger)) {
    throw new Error("a total of hours is a whole number of hundredths");
  }
  return sum;
}

export const hoursOutput = z.strictObject({
  // The zone every work date here was judged in.
  timezone: z.string(),
  // Who the range is about, by name then id: the one person asked for; else every active
  // worker, with or without hours, and anyone else with a cell below.
  people: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
  // By work date, then worker id, then job id.
  cells: z.array(
    z.strictObject({
      worker: z.strictObject({ id: z.uuid(), name: z.string() }),
      job: z.strictObject({ id: z.uuid(), name: z.string() }),
      workDate: z.iso.date(),
      ...figures,
      // Every flag of the entries behind the cell, and every mark of its stretches
      // (marks.ts), in their order.
      flags: z.array(z.enum(DAY_FLAGS)),
    }),
  ),
  // Each worker with a cell above and the sum of their cells, by name then id; and that
  // sum day by day, over every job of the day, with the day's flags: a week's row.
  workers: z.array(
    z.strictObject({
      worker: z.strictObject({ id: z.uuid(), name: z.string() }),
      ...figures,
      days: z.array(
        z.strictObject({
          workDate: z.iso.date(),
          ...figures,
          flags: z.array(z.enum(DAY_FLAGS)),
        }),
      ),
    }),
  ),
  // Every work date with a cell above and the sum of that day's cells, by date: the row
  // that closes a week.
  days: z.array(z.strictObject({ workDate: z.iso.date(), ...figures })),
  // The sum of every cell above.
  totals: z.strictObject(figures),
});

export type HoursOutput = z.infer<typeof hoursOutput>;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const listHours = (
  tx: Tx,
  user: AppUser,
  input: z.infer<typeof hoursInput>,
): Promise<HoursOutput> => readHours(tx, user, input);

// The read itself, over any range: labor.hours bounds its own, the payroll export does not.
export async function readHours(
  tx: Tx,
  user: AppUser,
  input: {
    from: string;
    to: string;
    workerId?: string;
    jobId?: string;
    flagged?: boolean;
  },
): Promise<HoursOutput> {
  // A person or a job that is not visible (another tenant's, under RLS) is the one FORBIDDEN,
  // never an empty answer that could be read as "nothing recorded".
  const columns = { id: users.id, name: users.name };
  const asked =
    input.workerId === undefined
      ? undefined
      : await tx.select(columns).from(users).where(eq(users.id, input.workerId));
  if (asked?.length === 0) throw forbidden();
  if (input.jobId !== undefined && (await readJob(tx, input.jobId)) === undefined) {
    throw forbidden();
  }
  const timezone = await companyZone(tx, user.companyId);

  // Who could have a session in the range: a session starts at its effective start's
  // recorded time, so its worker has an event recorded within the range's days in any zone —
  // a day either side covers every offset. Their whole ledgers are then folded.
  const workerIds =
    input.workerId !== undefined
      ? [input.workerId]
      : (
          await tx
            .selectDistinct({ id: entries.workerId })
            .from(entries)
            .where(
              and(
                gte(entries.clientTimestamp, sql`${input.from}::date - 1`),
                lt(entries.clientTimestamp, sql`${input.to}::date + 2`),
              ),
            )
        ).map((r) => r.id);

  const kept = (await readDayHours(tx, workerIds, timezone)).filter(
    (c) =>
      c.workDate >= input.from &&
      c.workDate <= input.to &&
      (input.jobId === undefined || c.jobId === input.jobId) &&
      (input.flagged !== true || c.flags.length > 0),
  );
  const idsOf = (key: "workerId" | "jobId") => [...new Set(kept.map((c) => c[key]))];
  const people = (
    asked ??
    (await tx
      .select(columns)
      .from(users)
      .where(
        or(
          and(eq(users.role, "worker"), isNull(users.deactivatedAt)),
          inArray(users.id, idsOf("workerId")),
        ),
      ))
  ).sort((a, b) => compareNames(a.name, b.name) || compare(a.id, b.id));
  if (kept.length === 0) {
    return { timezone, people, cells: [], workers: [], days: [], totals: NOTHING };
  }

  const theirJobs = await tx
    .select({ id: jobs.id, name: jobs.name })
    .from(jobs)
    .where(inArray(jobs.id, idsOf("jobId")));
  const named = (of: { id: string; name: string }[], id: string) => {
    const found = of.find((r) => r.id === id);
    if (found === undefined) throw new Error(`a referenced row is not visible: ${id}`);
    return found;
  };

  const cells = kept
    .sort(
      (a, b) =>
        compare(a.workDate, b.workDate) ||
        compare(a.workerId, b.workerId) ||
        compare(a.jobId, b.jobId),
    )
    .map((c) => ({
      worker: named(people, c.workerId),
      job: named(theirJobs, c.jobId),
      workDate: c.workDate,
      hundredths: c.hundredths,
      openSessions: c.openSessions,
      flaggedEntries: c.flaggedEntries,
      askingEntries: c.askingEntries,
      flags: c.flags,
    }));
  // The days of some cells, each with the sum of its cells and the flags any of them holds.
  const byDay = (of: typeof cells) =>
    [...new Set(of.map((c) => c.workDate))].sort(compare).map((workDate) => {
      const those = of.filter((c) => c.workDate === workDate);
      return {
        workDate,
        ...sumOf(those),
        flags: DAY_FLAGS.filter((f) => those.some((c) => c.flags.includes(f))),
      };
    });
  const workers = people.flatMap((worker) => {
    const theirs = cells.filter((c) => c.worker.id === worker.id);
    return theirs.length === 0 ? [] : [{ worker, ...sumOf(theirs), days: byDay(theirs) }];
  });
  return {
    timezone,
    people,
    cells,
    workers,
    days: byDay(cells).map(({ flags: _, ...day }) => day),
    totals: sumOf(cells),
  };
}

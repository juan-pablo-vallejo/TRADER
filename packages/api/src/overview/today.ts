// overview.today: the company's today as the Crew tab and the office read it, the money
// figures of the office's Today included. Admin only, at the gate. A plain read under RLS:
// no lock, no write.
//
// Sessions are the one fold's (labor/fold.ts), over the whole ledger of each person who
// could matter: anyone with an entry timed since yesterday, and anyone whose ledger holds
// more clock-ins than clock-outs, which is exactly an open session however old. Time worked
// is milliseconds as of `asOf`, the running interval of an open session included: a figure
// for a glance at the crew, never payroll's (labor/hours.ts rounds and counts ended
// sessions only). What the answer means for a person (on the clock, late, done) is
// contract/crew.ts's to name, from this answer and the minute.
import { shifts, users, entries } from "@trader/db/schema";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import { groupBy } from "../core/group";
import type { AppUser } from "../core/resolve-user";
import { job, listJobs } from "../jobs/list";
import { daysBefore, KEEP_DAYS } from "../contract/places";
import { sessionAccounting } from "../labor/accounting";
import { companyZone } from "../labor/day-hours";
import { workDate } from "../labor/work-date";
import { compareNames } from "../contract/order";
import { addDays, instantNear, mondayOf } from "../contract/calendar";

const wallTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const person = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  // What WhatsApp opens a chat with: the number they sign in with, else their contact phone.
  phone: z.string().nullable(),
});

const clock = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("off") }),
  z.strictObject({
    status: z.enum(["working", "paused"]),
    jobId: z.uuid(),
    // The open session's clock-in, and its day in the company's zone: earlier than `today`
    // when somebody forgot to clock out.
    since: z.date(),
    sinceDay: z.iso.date(),
  }),
]);

export const todayOutput = z.strictObject({
  timezone: z.string(),
  // The company's work date now, and the instant every figure here was computed at.
  today: z.iso.date(),
  asOf: z.date(),
  // Whoever has a shift below or began a session today, by name, then id.
  people: z.array(
    z.strictObject({
      person,
      // Today's, in time order. A deactivated person's only where they clocked in on it:
      // nobody waits for them on the rest.
      shifts: z.array(
        z.strictObject({
          id: z.uuid(),
          jobId: z.uuid(),
          start: wallTime,
          end: wallTime,
          // Somebody clocked in on it: a clock-in locked it, or a session of theirs began
          // on its job today. Of two shifts on one job, the session starts the one whose
          // hours it shares, else the nearer.
          clockedIn: z.boolean(),
        }),
      ),
      clock,
      // Time worked in sessions begun today, breaks left out, up to `asOf`.
      workedMs: z.number().int().nonnegative(),
      // The jobs of those sessions, for the list by job.
      workedJobIds: z.array(z.uuid()),
    }),
  ),
  // Sessions still open that began before today, oldest first.
  earlier: z.array(
    z.strictObject({
      person,
      jobId: z.uuid(),
      since: z.date(),
      sinceDay: z.iso.date(),
      state: z.enum(["working", "paused"]),
    }),
  ),
  // Every job named above, by name then id, with its location: the phone sets a jobsite's
  // place through `job.setLocation`.
  jobs: z.array(job),
  // What the office's Today says of money: counts and sums as the invoices stand, each
  // behind a link to its own list. Whole cents; a currency is never added to another.
  money: z.strictObject({
    // What customers owe, per currency: issued invoices, not void, with something still
    // owed after the payments that stand, and how many invoices that is.
    owed: z.array(
      z.strictObject({
        currency: z.string(),
        cents: z.number().int().nonnegative(),
        invoices: z.number().int().positive(),
      }),
    ),
    // The part of that past its due date on the company's today.
    overdue: z.array(
      z.strictObject({
        currency: z.string(),
        cents: z.number().int().nonnegative(),
        invoices: z.number().int().positive(),
      }),
    ),
    // Drafts: written, not issued.
    drafts: z.number().int().nonnegative(),
    // Jobs marked complete with no invoice that stands: no draft, and none issued that
    // was not voided.
    completeJobsNotInvoiced: z.number().int().nonnegative(),
  }),
  // Jobsites with a shift from today to Sunday and no location: the clock cannot find
  // them, so the office's Today asks for one. By name, then id.
  unlocated: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
});

type TodayOutput = z.infer<typeof todayOutput>;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// A shift or a session: its job, and its time in milliseconds.
type Span = { jobId: string; from: number; to: number };

// How far apart two are. Below zero, they share some time.
const apart = (a: Span, b: Span) => Math.max(a.from - b.to, b.from - a.to);

// Whether one of a person's sessions of the day started this shift: one on its job that
// shares its hours or, sharing those of none of their shifts there, is nearest to it. So a
// shift alone on its job is started by any session there; of two, the second waits for its
// own clock-in, and a session worked through both starts both.
const startedBy = (sessions: Span[], shift: Span, day: Span[]) =>
  sessions.some(
    (s) =>
      s.jobId === shift.jobId &&
      (apart(s, shift) < 0 ||
        day.every((o) => o.jobId !== s.jobId || apart(s, shift) <= apart(s, o))),
  );

export async function overviewToday(
  tx: Tx,
  user: AppUser,
  now: Date = new Date(),
): Promise<TodayOutput> {
  const timezone = await companyZone(tx, user.companyId);
  const today = workDate(now, timezone);

  const shiftRows = await tx
    .select({
      id: shifts.id,
      userId: shifts.userId,
      jobId: shifts.jobId,
      start: shifts.expectedStart,
      end: shifts.expectedEnd,
      lockedAt: shifts.lockedAt,
    })
    .from(shifts)
    .where(eq(shifts.workDate, today))
    .orderBy(asc(shifts.expectedStart), asc(shifts.id));

  // Who has a session that could show: an entry timed since yesterday covers every session
  // begun today in any zone, and more starts than ends (roots only: a correction or a void
  // is neither) is an open session, however long ago it began.
  const active = await tx.execute<{ id: string }>(sql`
    select worker_id as id from entries
    group by worker_id
    having max(client_timestamp) >= ${today}::date - 1
      or count(*) filter (where type = 'started' and corrects_event_id is null)
       > count(*) filter (where type = 'ended' and corrects_event_id is null)
  `);
  const workerIds = active.rows.map((r) => r.id);
  const ledger =
    workerIds.length === 0
      ? []
      : await tx.select().from(entries).where(inArray(entries.workerId, workerIds));
  const ledgers = groupBy(ledger, (row) => row.workerId);

  type Clock = z.infer<typeof clock>;
  // `begun`: the sessions begun today, an open one up to now.
  type Worked = { clock: Clock; workedMs: number; begun: Span[] };
  const worked = new Map<string, Worked>();
  const earlier: { userId: string; jobId: string; since: Date; sinceDay: string }[] = [];
  const earlierState = new Map<string, "working" | "paused">();
  for (const [workerId, rows] of ledgers) {
    const mine: Worked = { clock: { status: "off" }, workedMs: 0, begun: [] };
    for (const s of sessionAccounting(rows).structural.sessions) {
      const day = workDate(s.startedAt, timezone);
      if (!s.complete && s.state !== "ended") {
        mine.clock = {
          status: s.state,
          jobId: s.jobId,
          since: s.startedAt,
          sinceDay: day,
        };
        if (day < today) {
          earlier.push({
            userId: workerId,
            jobId: s.jobId,
            since: s.startedAt,
            sinceDay: day,
          });
          earlierState.set(workerId, s.state);
        }
      }
      if (day !== today || s.voided) continue;
      mine.begun.push({
        jobId: s.jobId,
        from: s.startedAt.getTime(),
        to: (s.endedAt ?? now).getTime(),
      });
      // Closed intervals are the fold's. An open session that is working has one more,
      // still running: from its clock-in to now, less the time already counted either way.
      const running =
        !s.complete && s.state === "working"
          ? Math.max(0, now.getTime() - s.startedAt.getTime() - s.workedMs - s.breakMs)
          : 0;
      mine.workedMs += s.workedMs + running;
    }
    worked.set(workerId, mine);
  }

  const shiftsOf = groupBy(shiftRows, (row) => row.userId);
  const shown = new Set([
    ...shiftsOf.keys(),
    ...[...worked].filter(([, w]) => w.begun.length > 0).map(([id]) => id),
  ]);
  const named = new Set([...shown, ...earlier.map((e) => e.userId)]);
  const personRows =
    named.size === 0
      ? []
      : await tx
          .select({
            id: users.id,
            name: users.name,
            phone: users.phone,
            signInPhone: users.signInPhone,
            deactivatedAt: users.deactivatedAt,
          })
          .from(users)
          .where(inArray(users.id, [...named]));
  const personOf = new Map(
    personRows.map((p) => [
      p.id,
      // The number the office has on file first: a contact phone, which no one writes for
      // a worker (schema/users.ts), must not stand before it.
      { id: p.id, name: p.name, phone: p.signInPhone ?? p.phone },
    ]),
  );
  const who = (id: string) => {
    const found = personOf.get(id);
    if (found === undefined) throw new Error(`a referenced person is not visible: ${id}`);
    return found;
  };

  const deactivated = new Set(
    personRows.filter((p) => p.deactivatedAt !== null).map((p) => p.id),
  );
  const instantOf = (wall: string) => instantNear(today, wall, timezone).getTime();

  const people = [...shown]
    .map((id) => {
      const mine = worked.get(id);
      const begun = mine?.begun ?? [];
      const day = (shiftsOf.get(id) ?? []).map((s) => {
        const [start, end] = [s.start.slice(0, 5), s.end.slice(0, 5)];
        return { ...s, start, end, from: instantOf(start), to: instantOf(end) };
      });
      return {
        person: who(id),
        shifts: day
          .map((s) => ({
            id: s.id,
            jobId: s.jobId,
            start: s.start,
            end: s.end,
            clockedIn: s.lockedAt !== null || startedBy(begun, s, day),
          }))
          .filter((s) => s.clockedIn || !deactivated.has(id)),
        clock: mine?.clock ?? ({ status: "off" } as const),
        workedMs: mine?.workedMs ?? 0,
        workedJobIds: [...new Set(begun.map((s) => s.jobId))].sort(compare),
      };
    })
    .filter((p) => p.shifts.length > 0 || p.workedJobIds.length > 0)
    .sort(
      (a, b) =>
        compareNames(a.person.name, b.person.name) || compare(a.person.id, b.person.id),
    );

  const jobIds = new Set<string>();
  for (const p of people) {
    for (const s of p.shifts) jobIds.add(s.jobId);
    for (const id of p.workedJobIds) jobIds.add(id);
    if (p.clock.status !== "off") jobIds.add(p.clock.jobId);
  }
  for (const e of earlier) jobIds.add(e.jobId);
  const listed =
    jobIds.size === 0 ? [] : (await listJobs(tx, now)).filter((j) => jobIds.has(j.id));
  if (listed.length !== jobIds.size) throw new Error("a referenced job is not visible");

  // Money. What is owed is derived as the invoice list derives it (invoices/read.ts): the
  // stored line amounts and tax, less the payments that stand.
  const owed = await tx.execute<{
    currency: string;
    cents: string;
    invoices: number;
    overdue: string;
    overdue_invoices: number;
  }>(sql`
    select x.currency, sum(x.owed)::bigint as cents, count(*)::int as invoices,
      coalesce(sum(x.owed) filter (where x.due_on < ${today}::date), 0)::bigint as overdue,
      (count(*) filter (where x.due_on < ${today}::date))::int as overdue_invoices
    from (
      select i.currency, i.due_on,
        i.tax_cents
          + coalesce((select sum(l.amount_cents) from invoice_line_items l
              where l.invoice_id = i.id), 0)
          - coalesce((select sum(p.amount_cents) from invoice_payments p
              where p.invoice_id = i.id and p.reverses_payment_id is null
                and not exists (select 1 from invoice_payments r
                  where r.reverses_payment_id = p.id)), 0) as owed
      from invoices i
      where i.number is not null and i.voided_at is null
    ) x
    where x.owed > 0
    group by x.currency
    order by x.currency
  `);
  // The counts, and the jobsites that need attention before the clock can find them: a
  // shift on them from today to the week's Sunday, and no location: none stored, or a
  // `google` one read more than 30 days before `now` (contract/places.ts, as servedPlace).
  // In this one statement, so the read keeps its budget.
  const sunday = addDays(mondayOf(today), 6);
  const keptSince = daysBefore(now, KEEP_DAYS).toISOString();
  const counts = await tx.execute<{
    drafts: number;
    uninvoiced: number;
    unlocated: { id: string; name: string }[];
  }>(sql`
    select
      (select count(*)::int from invoices i where i.number is null) as drafts,
      (select count(*)::int from jobs j
        where j.status = 'complete'
          and not exists (select 1 from invoices i
            where i.job_id = j.id and i.voided_at is null)) as uninvoiced,
      (select coalesce(json_agg(json_build_object('id', j.id, 'name', j.name)), '[]')
        from jobs j
        where (j.location_lat is null
            or (j.location_source = 'google'
              and (j.located_at is null or j.located_at < ${keptSince}::timestamptz)))
          and exists (select 1 from shifts s where s.job_id = j.id
            and s.work_date between ${today}::date and ${sunday}::date)) as unlocated
  `);

  return {
    timezone,
    today,
    asOf: now,
    people,
    earlier: earlier
      .sort(
        (a, b) => a.since.getTime() - b.since.getTime() || compare(a.userId, b.userId),
      )
      .map((e) => ({
        person: who(e.userId),
        jobId: e.jobId,
        since: e.since,
        sinceDay: e.sinceDay,
        state: earlierState.get(e.userId) ?? "working",
      })),
    jobs: listed.sort((a, b) => compareNames(a.name, b.name) || compare(a.id, b.id)),
    money: {
      owed: owed.rows.map((r) => ({
        currency: r.currency,
        cents: Number(r.cents),
        invoices: r.invoices,
      })),
      overdue: owed.rows
        .filter((r) => r.overdue_invoices > 0)
        .map((r) => ({
          currency: r.currency,
          cents: Number(r.overdue),
          invoices: r.overdue_invoices,
        })),
      drafts: counts.rows[0]?.drafts ?? 0,
      completeJobsNotInvoiced: counts.rows[0]?.uninvoiced ?? 0,
    },
    unlocated: (counts.rows[0]?.unlocated ?? []).sort(
      (a, b) => compareNames(a.name, b.name) || compare(a.id, b.id),
    ),
  };
}

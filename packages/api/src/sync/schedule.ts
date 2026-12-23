// A clock-in judged by the weekly schedule. Enforcement is the company's own setting, an
// admin's to change (company.update) and read here in the record's transaction: a phone is
// never believed about it. Off, nothing below `scheduleEnforced` runs and push never reads a shift.
//
// A start is placed by reading its recorded instant as a day and a minute on the company's
// wall clock; the shift's own times are never turned into instants.
// It is admitted when that person's day resolves and the minute is inside a shift's eligible
// time, or at most fifteen minutes before the next one (eligibility.ts, admitStart) — and the
// shift is on the job the start names. A day that does not resolve admits nothing.
//
// The day's lock (shifts/day.ts) is taken after the scope's row locks and the worker's
// timeline lock, and held to the end of the record's transaction: the schedule a start was
// admitted on is the schedule its shift is locked under, and an office write to that day
// either committed before this read or waits and is judged against the lock.
import { companies, shifts } from "@trader/db/schema";
import { eq, inArray, sql } from "drizzle-orm";

import { loadDay, lockDays, lockPersonDays } from "../shifts/day";
import { admitStart, resolveDay } from "../shifts/eligibility";
import type { Tx } from "../core/context";

export async function scheduleEnforced(tx: Tx): Promise<boolean> {
  // One row: the tenant's own, under row-level security.
  const [company] = await tx
    .select({ enforced: companies.scheduleEnforced })
    .from(companies);
  if (company === undefined) throw new Error("the caller's company is not visible");
  return company.enforced;
}

type StartJudgement = { admitted: true; shiftId: string } | { admitted: false };

export async function judgeStart(
  tx: Tx,
  workerId: string,
  jobId: string,
  clientTimestamp: Date,
): Promise<StartJudgement> {
  const { rows } = await tx.execute<{ day: string; minute: string }>(sql`
    select to_char(${clientTimestamp.toISOString()}::timestamptz at time zone c.timezone,
        'YYYY-MM-DD') as day,
      to_char(${clientTimestamp.toISOString()}::timestamptz at time zone c.timezone,
        'HH24:MI') as minute
    from companies c
  `);
  const at = rows[0];
  if (at === undefined) throw new Error("the caller's company is not visible");
  await lockPersonDays(tx, workerId, [at.day]);
  const day = await loadDay(tx, workerId, at.day);
  const resolved = resolveDay(day.shifts);
  if (resolved.result !== "resolved") return { admitted: false };
  const admission = admitStart(resolved, at.minute);
  if (admission.result === "none" || admission.jobId !== jobId)
    return { admitted: false };
  return { admitted: true, shiftId: admission.shiftId };
}

// A voided clock-in no longer holds its shift. The lock passes to the earliest clock-in of
// the same person on the same job, on the shift's day in the company's zone, that stands and
// that the day would admit on this very shift: a lock held by a start outside the shift's
// time would refuse every later write to the day (shifts/day.ts, judgeDay). One stands when
// it is not voided, is no correction and is not corrected (a correction's own row and a
// corrected one carry times that may not be the clock-in's) and holds no other shift's lock.
// With none, the lock comes off, and the shift can be edited, moved or removed again. The
// database refuses any other handover (check_shift_mutation). Written only by a correction
// that voids, under the worker's timeline lock: nothing else moves a lock of theirs.
export async function releaseVoided(tx: Tx, voidedIds: string[]) {
  if (voidedIds.length === 0) return;
  const freed = await tx
    .select({
      id: shifts.id,
      userId: shifts.userId,
      jobId: shifts.jobId,
      workDate: shifts.workDate,
    })
    .from(shifts)
    .where(inArray(shifts.lockedByEventId, voidedIds));
  await lockDays(tx, freed);
  for (const shift of freed) {
    const resolved = resolveDay((await loadDay(tx, shift.userId, shift.workDate)).shifts);
    const { rows } = await tx.execute<{ id: string; minute: string }>(sql`
      select e.id, to_char(e.client_timestamp at time zone c.timezone, 'HH24:MI') as minute
      from entries e
      join companies c on c.id = e.company_id
      where e.worker_id = ${shift.userId} and e.job_id = ${shift.jobId}
        and e.type = 'started' and e.corrects_event_id is null
        and (e.client_timestamp at time zone c.timezone)::date = ${shift.workDate}
        and not exists (
          select 1 from entries v
          where (v.type = 'voided' and v.voids_event_id = e.id) or v.corrects_event_id = e.id
        )
        and not exists (select 1 from shifts o where o.locked_by_event_id = e.id)
      order by e.client_timestamp, e.id
    `);
    const next = rows.find((start) => {
      if (resolved.result !== "resolved") return false;
      const admission = admitStart(resolved, start.minute);
      return admission.result !== "none" && admission.shiftId === shift.id;
    });
    await tx
      .update(shifts)
      .set(
        next === undefined
          ? { lockedByEventId: null, lockedAt: null }
          : { lockedByEventId: next.id },
      )
      .where(eq(shifts.id, shift.id));
  }
}

// Once: a second start on a shift already locked leaves the first lock as it is. The database
// holds the rest — the event is a `started` of the shift's own person on its own job.
export async function lockShift(tx: Tx, shiftId: string, eventId: string) {
  await tx.execute(sql`
    update shifts set locked_at = now(), locked_by_event_id = ${eventId}
    where id = ${shiftId} and locked_at is null
  `);
}

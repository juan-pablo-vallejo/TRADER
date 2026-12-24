// shift.create, update and remove: the weekly schedule's writers. They touch shifts and
// nothing else: an admin may schedule any active worker of the company on any job of the
// company that is not archived. An admin is never scheduled (`user_admin`): no shift is made
// for one, and one left from before the person was made an admin is not changed, only
// removed. A shift given to another person or another job by `update` is held to the same
// rules as one made for them.
//
// Every write is judged over the person's whole day before anything is written (day.ts,
// judgeDay); a refusal carries its reasons and writes nothing. A shift a clock-in has locked
// is not changed or removed here at all: its end alone may move earlier, through move.ts,
// which shares `lockShift` below. The day and the times are kept as written (schema,
// shifts.ts, says why); a shift lies within its day, so the end is after the start.
//
// Ids are the browser's (UUIDv7): a `create` sent again finds its shift and answers
// `duplicate`, writing nothing; the same id with other contents is `id_conflict`.
//
// Lock order: `create` takes the job FOR SHARE, then the caller and the person FOR SHARE in
// id order (what a push takes, so it never waits on one, and an archival, a deactivation or
// a change of role committed while it waited is seen). `update` and `remove` take the caller
// and the shift's person the same way, the person read from the shift; an `update` that
// names a job takes it FOR SHARE first, as `create` does, and one that names a person takes
// them with the other two, in the same statement. All of them then take the day's lock
// (day.ts), by person and then by day where there are several, and only then a shift's row.
// No worker lock: a shift is not labor.
import { shifts, jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import { editedShift, samePlan } from "../contract/shifts";
import { lockActiveSelf, lockUsersShare } from "../core/locks";
import type { AppUser } from "../core/resolve-user";
import { forbidden } from "../core/trpc";
import {
  type DayShift,
  judgeDay,
  loadDay,
  lockDays,
  lockPersonDays,
  refusalSchema,
  refused,
  toWallTime,
  wallTime,
  workDay,
} from "./day";
import { planned, plannedShifts } from "./list";

// The office's other dates go by it too (labor/, invoices/).
export { workDay };

// The days one `create` may plan: two working weeks.
const MAX_DAYS = 14;

// Both are HH:MM, so text order is time order.
const endsAfterStart = (v: { expectedStart: string; expectedEnd: string }) =>
  v.expectedEnd > v.expectedStart;
const END_AFTER_START = {
  message: "The end must be after the start.",
  path: ["expectedEnd"],
};

export const createInput = z
  .strictObject({
    userId: z.uuid(),
    jobId: z.uuid(),
    expectedStart: wallTime,
    expectedEnd: wallTime,
    days: z
      .array(z.strictObject({ id: z.uuid({ version: "v7" }), workDate: workDay }))
      .min(1)
      .max(MAX_DAYS)
      .refine((days) => new Set(days.map((d) => d.workDate)).size === days.length, {
        message: "A day is named once.",
      })
      .refine((days) => new Set(days.map((d) => d.id)).size === days.length, {
        message: "A shift id is used once.",
      }),
  })
  .refine(endsAfterStart, END_AFTER_START);

// The shift as the caller read it before it changed it or took it away.
const seenShift = z.strictObject({
  userId: z.uuid(),
  jobId: z.uuid(),
  workDate: workDay,
  expectedStart: wallTime,
  expectedEnd: wallTime,
});

export const updateInput = z
  .strictObject({
    shiftId: z.uuid(),
    workDate: workDay,
    expectedStart: wallTime,
    expectedEnd: wallTime,
    // Whom the shift is for and where, when they change. Left out, they stay: a phone
    // that knows neither field sends what it always did.
    userId: z.uuid().optional(),
    jobId: z.uuid().optional(),
    // With it, the call changes only what differs from it, and never writes over what
    // somebody else has changed since. Left out, the plan is replaced whole, as it always
    // was for a phone that does not send it.
    seen: seenShift.optional(),
  })
  .refine(endsAfterStart, END_AFTER_START);

// With `seen`, only the shift as it was seen is removed; left out, whatever it has become.
export const removeInput = z.strictObject({
  shiftId: z.uuid(),
  seen: seenShift.optional(),
});

export type CreateInput = z.infer<typeof createInput>;
export type UpdateInput = z.infer<typeof updateInput>;
type RemoveInput = z.infer<typeof removeInput>;

const dayKey = { id: z.uuid(), workDate: z.iso.date() };

// Who and where a shift may not be planned: a deactivated person, an archived job, an admin.
const notPlannable = z.strictObject({
  result: z.literal("rejected"),
  code: z.enum(["user_inactive", "job_archived", "user_admin"]),
});

export const createOutput = z.discriminatedUnion("result", [
  // One answer per day asked for, in day order. A refused day writes nothing and leaves the
  // other days as they are answered.
  z.strictObject({
    result: z.literal("planned"),
    days: z.array(
      z.union([
        z.strictObject({ ...dayKey, result: z.literal("created") }),
        // This id is already this shift: a resend. Nothing is written.
        z.strictObject({ ...dayKey, result: z.literal("duplicate") }),
        z.strictObject({
          ...dayKey,
          result: z.literal("rejected"),
          code: z.literal("id_conflict"),
        }),
        ...refusalSchema.map((r) => r.extend(dayKey)),
      ]),
    ),
  }),
  // `user_admin`: the person is an admin, who is never scheduled.
  notPlannable,
]);

// `locked`: a clock-in was admitted on this shift; attendance is corrected in the labor
// ledger. `stale`: somebody else changed the shift since the caller read it, or it moved to
// another day or person while this call waited. It says what is `stored` now: nothing, for a
// shift that is no longer there.
const lockedOrStale = z.strictObject({
  result: z.literal("rejected"),
  code: z.enum(["locked", "stale"]),
  stored: planned.optional(),
});

const stale = async (tx: Tx, shiftId: string) => ({
  result: "rejected" as const,
  code: "stale" as const,
  stored: (await plannedShifts(tx, eq(shifts.id, shiftId), new Date()))[0],
});

// The shift's person is an admin now: it may be removed, never changed.
export const personAdmin = z.strictObject({
  result: z.literal("rejected"),
  code: z.literal("user_admin"),
});

// `user_admin` is the shift's own person, or the one it is given to; the other two are of a
// person or a job the call names anew.
export const updateOutput = z.union([
  z.strictObject({ result: z.enum(["updated", "unchanged"]) }),
  lockedOrStale,
  notPlannable,
  ...refusalSchema,
]);

export const removeOutput = z.union([
  z.strictObject({ result: z.enum(["removed", "unchanged"]) }),
  lockedOrStale,
  ...refusalSchema,
]);

export async function createShifts(
  tx: Tx,
  user: AppUser,
  input: CreateInput,
): Promise<z.infer<typeof createOutput>> {
  const [job] = await tx
    .select({ id: jobs.id, status: jobs.status })
    .from(jobs)
    .where(eq(jobs.id, input.jobId))
    .for("share");
  // A missing id and another tenant's (invisible under RLS) are one answer.
  if (job === undefined) throw forbidden();
  const person = (await lockUsersShare(tx, user, [input.userId])).get(input.userId)!;
  if (person.deactivatedAt !== null) return { result: "rejected", code: "user_inactive" };
  if (person.role === "admin") return { result: "rejected", code: "user_admin" };
  if (job.status === "archived") return { result: "rejected", code: "job_archived" };

  const asked = [...input.days].sort((a, b) => (a.workDate < b.workDate ? -1 : 1));
  await lockPersonDays(
    tx,
    person.id,
    asked.map((d) => d.workDate),
  );

  const days: Extract<z.infer<typeof createOutput>, { result: "planned" }>["days"] = [];
  for (const { id, workDate } of asked) {
    const key = { id, workDate };
    const [existing] = await tx
      .select({
        userId: shifts.userId,
        jobId: shifts.jobId,
        workDate: shifts.workDate,
        expectedStart: shifts.expectedStart,
        expectedEnd: shifts.expectedEnd,
      })
      .from(shifts)
      .where(eq(shifts.id, id));
    if (existing !== undefined) {
      const same =
        existing.userId === person.id &&
        existing.jobId === job.id &&
        existing.workDate === workDate &&
        toWallTime(existing.expectedStart) === input.expectedStart &&
        toWallTime(existing.expectedEnd) === input.expectedEnd;
      days.push(
        same
          ? { ...key, result: "duplicate" }
          : { ...key, result: "rejected", code: "id_conflict" },
      );
      continue;
    }

    const day = await loadDay(tx, person.id, workDate);
    const shift: DayShift = {
      id,
      jobId: job.id,
      start: input.expectedStart,
      end: input.expectedEnd,
      lockedStart: null,
    };
    const judged = judgeDay({ shifts: [...day.shifts, shift] });
    if (!judged.ok) {
      days.push({ ...key, ...refused(judged.refusal) });
      continue;
    }
    const inserted = await tx
      .insert(shifts)
      .values({
        id,
        companyId: user.companyId,
        userId: person.id,
        jobId: job.id,
        workDate,
        expectedStart: input.expectedStart,
        expectedEnd: input.expectedEnd,
      })
      // The id is named: taken by a row this tenant cannot see, it is refused; the exact
      // shift was judged above, and any other violation is a defect and must be raised.
      .onConflictDoNothing({ target: shifts.id })
      .returning({ id: shifts.id });
    if (inserted.length === 0) {
      days.push({ ...key, result: "rejected", code: "id_conflict" });
      continue;
    }
    days.push({ ...key, result: "created" });
  }
  return { result: "planned", days };
}

// The shift read, the caller and its person re-read under their locks, its days locked, and
// the shift read again under its row lock. `gone` is a shift that is not there — never made,
// removed meanwhile, or another tenant's and so invisible. The first read names whom to
// lock; a shift given to another person or moved to another day while this call waited is
// `stale`, since its locks are then not the ones held. `personIsAdmin` is the person's role
// as locked. `to` is where an update would put it: that day, and that person with their
// day, are locked too, and `toPerson` is them as locked.
export async function lockShift(
  tx: Tx,
  user: AppUser,
  shiftId: string,
  to: { workDate?: string; userId?: string } = {},
) {
  const read = () =>
    tx
      .select({
        id: shifts.id,
        userId: shifts.userId,
        jobId: shifts.jobId,
        workDate: shifts.workDate,
        expectedStart: shifts.expectedStart,
        expectedEnd: shifts.expectedEnd,
        lockedAt: shifts.lockedAt,
      })
      .from(shifts)
      .where(eq(shifts.id, shiftId));
  const [seen] = await read();
  if (seen === undefined) {
    await lockActiveSelf(tx, user, "admin");
    return { state: "gone" as const };
  }
  const toUser = to.userId ?? seen.userId;
  const toDay = to.workDate ?? seen.workDate;
  const people = await lockUsersShare(tx, user, [seen.userId, toUser]);
  await lockDays(tx, [
    { userId: seen.userId, workDate: seen.workDate },
    { userId: seen.userId, workDate: toDay },
    { userId: toUser, workDate: toDay },
  ]);
  const [row] = await read().for("no key update");
  if (row === undefined) return { state: "gone" as const };
  // Moved to a day, or given to a person, whose lock this call does not hold.
  if (row.workDate !== seen.workDate || row.userId !== seen.userId) {
    return { state: "stale" as const };
  }
  return {
    state: "held" as const,
    row,
    personIsAdmin: people.get(seen.userId)!.role === "admin",
    toPerson: people.get(toUser)!,
  };
}

// The plan of a shift's row, times to the minute.
const planOfRow = (row: {
  userId: string;
  jobId: string;
  workDate: string;
  expectedStart: string;
  expectedEnd: string;
}) => ({
  userId: row.userId,
  jobId: row.jobId,
  workDate: row.workDate,
  expectedStart: toWallTime(row.expectedStart),
  expectedEnd: toWallTime(row.expectedEnd),
});

// The day, the times, and the person and the job where the call names them. A change that
// keeps the shift's own person and job is allowed whatever has become of them since, but for
// a person made an admin: it grants nothing, and the read shows what stands in the way. A
// person or a job the shift is given to is held to `create`'s rules.
//
// A call that says what it saw changes only what differs from it (contract, editedShift). A
// field somebody else has changed since to something else is `stale`, and so is a plan the
// day refuses while the caller has not seen the shift as it is: its form could not show why.
export async function updateShift(
  tx: Tx,
  user: AppUser,
  input: UpdateInput,
): Promise<z.infer<typeof updateOutput>> {
  // Before any user's lock, as `create` takes it. A missing id and another tenant's
  // (invisible under RLS) are one answer.
  let job: { id: string; status: string } | undefined;
  if (input.jobId !== undefined) {
    [job] = await tx
      .select({ id: jobs.id, status: jobs.status })
      .from(jobs)
      .where(eq(jobs.id, input.jobId))
      .for("share");
    if (job === undefined) throw forbidden();
  }
  // The day and the person it would go to, where the call changes them: their locks.
  const held = await lockShift(tx, user, input.shiftId, {
    workDate: input.workDate === input.seen?.workDate ? undefined : input.workDate,
    userId: input.userId === input.seen?.userId ? undefined : input.userId,
  });
  // Missing, removed meanwhile, or another tenant's: one answer, and to a caller that says
  // what it saw, a `stale` with nothing stored.
  if (held.state === "gone") {
    if (input.seen === undefined) throw forbidden();
    return { result: "rejected", code: "stale" };
  }
  if (held.state === "stale") return stale(tx, input.shiftId);
  const { row, toPerson } = held;
  const stored = planOfRow(row);
  const saw = input.seen ?? stored;
  const { plan, conflicts } = editedShift(
    saw,
    {
      userId: input.userId ?? saw.userId,
      jobId: input.jobId ?? saw.jobId,
      workDate: input.workDate,
      expectedStart: input.expectedStart,
      expectedEnd: input.expectedEnd,
    },
    stored,
  );
  if (samePlan(plan, stored)) return { result: "unchanged" };
  if (held.personIsAdmin) return { result: "rejected", code: "user_admin" };
  if (row.lockedAt !== null) return { result: "rejected", code: "locked" };
  if (conflicts.length > 0) return stale(tx, row.id);
  const given = plan.userId !== row.userId;
  if (given) {
    if (toPerson.deactivatedAt !== null)
      return { result: "rejected", code: "user_inactive" };
    if (toPerson.role === "admin") return { result: "rejected", code: "user_admin" };
  }
  if (plan.jobId !== row.jobId && job!.status === "archived") {
    return { result: "rejected", code: "job_archived" };
  }

  const from = await loadDay(tx, row.userId, row.workDate);
  const shift: DayShift = {
    id: row.id,
    jobId: plan.jobId,
    start: plan.expectedStart,
    end: plan.expectedEnd,
    lockedStart: null,
  };
  const others = from.shifts.filter((s) => s.id !== row.id);
  const moved = given || plan.workDate !== row.workDate;
  // The day it leaves, then the one it goes to.
  let judged = judgeDay({ shifts: moved ? others : [...others, shift] });
  if (moved && judged.ok) {
    const to = await loadDay(tx, plan.userId, plan.workDate);
    judged = judgeDay({ shifts: [...to.shifts, shift] });
  }
  if (!judged.ok) {
    return samePlan(saw, stored) ? refused(judged.refusal) : stale(tx, row.id);
  }

  await tx.update(shifts).set(plan).where(eq(shifts.id, row.id));
  return { result: "updated" };
}

// A shift that is not there — never made, already removed, or another tenant's and so
// invisible — is `unchanged`: a retry is harmless and the answer says nothing of other
// companies.
export async function removeShift(
  tx: Tx,
  user: AppUser,
  input: RemoveInput,
): Promise<z.infer<typeof removeOutput>> {
  const held = await lockShift(tx, user, input.shiftId);
  if (held.state === "gone") return { result: "unchanged" };
  if (held.state === "stale") return stale(tx, input.shiftId);
  const { row } = held;
  if (row.lockedAt !== null) return { result: "rejected", code: "locked" };
  if (input.seen !== undefined && !samePlan(input.seen, planOfRow(row))) {
    return stale(tx, row.id);
  }

  const day = await loadDay(tx, row.userId, row.workDate);
  const judged = judgeDay({ shifts: day.shifts.filter((s) => s.id !== row.id) });
  if (!judged.ok) return refused(judged.refusal);

  await tx.delete(shifts).where(eq(shifts.id, row.id));
  return { result: "removed" };
}

// people.setRole: a role changes only by a deliberate action in People. One user's role, judged
// under lock.ts's locks: demoting the last active admin is `rejected` `last_admin`, so a
// company can never lose its last admin to a demotion, two admins racing included. An admin may
// demote themself while another remains; their call commits and the next is FORBIDDEN. The
// same role again is `unchanged` and writes nothing.
//
// An admin never clocks and is never scheduled: making a person an admin removes, in the same
// transaction, their shifts that have not started — not locked by a clock-in, on the
// company's today or later — and the answer says how many. A started shift stays: what
// admitted a clock-in is never undone. The days are locked after the users rows, as every
// writer of shifts takes them (shifts/day.ts), so no shift is made for them meanwhile.
//
// A person on the clock, with a session not ended, is `rejected` `on_the_clock`: the office
// ends their time in Hours, or they clock out, first. Their timeline lock is taken after the
// users rows, the order sync.push takes them in (sync/scope.ts, then sync/labor.ts), so a
// clock-in in flight either commits first and the promotion is refused, or waits on the users
// row and is refused `not_permitted` by the role it then reads.
import { ROLES } from "../contract/enums";
import { companies, shifts, users } from "@trader/db/schema";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import type { AppUser } from "../core/resolve-user";
import { openSession } from "../labor/fold";
import { loadWorkerTimeline } from "../labor/timeline";
import { workDate } from "../labor/work-date";
import { lockPersonDays } from "../shifts/day";
import { readPerson, person, type Person } from "./list";
import { isActiveAdmin, lockPeopleRows } from "./lock";

export const setRoleInput = z.strictObject({
  userId: z.uuid(),
  role: z.enum(ROLES),
});

type SetRoleInput = z.infer<typeof setRoleInput>;

export const changeOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), user: person }),
  // Already so. Nothing is written.
  z.strictObject({ result: z.literal("unchanged"), user: person }),
  // The target is the company's last active admin. Nothing is written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("last_admin") }),
]);

export type ChangeResult = z.infer<typeof changeOutput>;

// As changeOutput, the change saying how many coming shifts it removed: none but for a
// person made an admin.
export const setRoleOutput = z.discriminatedUnion("result", [
  z.strictObject({
    result: z.literal("updated"),
    user: person,
    shiftsRemoved: z.number().int().nonnegative(),
  }),
  z.strictObject({ result: z.literal("unchanged"), user: person }),
  z.strictObject({
    result: z.literal("rejected"),
    // `on_the_clock`: the person to be made admin has a session not ended. Nothing is written.
    code: z.enum(["last_admin", "on_the_clock"]),
  }),
]);

type SetRoleResult = z.infer<typeof setRoleOutput>;

// The person's shifts not yet started, from the company's today on, removed under their
// days' locks. Knowingly left: a started shift stays, and a void of its clock-in made after
// the promotion unlocks it, so an admin can hold an unlocked shift; the office sees it
// marked and removes it, and a push refuses it.
async function removeComingShifts(
  tx: Tx,
  user: AppUser,
  userId: string,
): Promise<number> {
  const [company] = await tx
    .select({ timezone: companies.timezone })
    .from(companies)
    .where(eq(companies.id, user.companyId));
  if (company === undefined) throw new Error("the caller's company is not visible");
  const today = workDate(new Date(), company.timezone);
  const coming = and(
    eq(shifts.userId, userId),
    gte(shifts.workDate, today),
    isNull(shifts.lockedAt),
  );
  const seen = await tx.select({ workDate: shifts.workDate }).from(shifts).where(coming);
  if (seen.length === 0) return 0;
  const days = [...new Set(seen.map((s) => s.workDate))];
  await lockPersonDays(tx, userId, days);
  // Again under the days' locks: a shift moved or locked meanwhile is seen as it now is,
  // and only the days held are touched.
  const removed = await tx
    .delete(shifts)
    .where(and(coming, inArray(shifts.workDate, days)))
    .returning({ id: shifts.id });
  return removed.length;
}

// The row after the locks, as People shows it. Consumed here and by deactivation.ts.
export async function answerWith<R extends "updated" | "unchanged" | "rejected">(
  tx: Tx,
  result: R,
  id: string,
): Promise<{ result: R; user: Person }> {
  const user = await readPerson(tx, id);
  if (user === undefined) throw new Error("a locked users row is not visible");
  return { result, user };
}

export async function setRole(
  tx: Tx,
  user: AppUser,
  input: SetRoleInput,
): Promise<SetRoleResult> {
  const { target, otherActiveAdmins } = await lockPeopleRows(tx, user, input.userId);
  if (target.role === input.role) return answerWith(tx, "unchanged", target.id);
  if (isActiveAdmin(target) && otherActiveAdmins === 0) {
    return { result: "rejected", code: "last_admin" };
  }
  if (input.role === "admin") {
    const timeline = await loadWorkerTimeline(tx, target.id);
    if (openSession(timeline.events) !== null) {
      return { result: "rejected", code: "on_the_clock" };
    }
  }
  // An admin never clocks: the clock by notification goes off with the promotion, and stays
  // off for a person made a worker again until an admin turns it on (arrival.ts).
  await tx
    .update(users)
    .set(
      input.role === "admin"
        ? { role: input.role, arrivalOffer: false }
        : { role: input.role },
    )
    .where(eq(users.id, target.id));
  const shiftsRemoved =
    input.role === "admin" ? await removeComingShifts(tx, user, target.id) : 0;
  return { ...(await answerWith(tx, "updated", target.id)), shiftsRemoved };
}

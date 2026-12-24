// people.setLocationStamps: whether one person's clock taps are stamped with a location. Three
// answers: on, off, or null, which is "as the company" (companies.location_stamps). The
// person's own setting wins where it is set (sync/scope.ts, stampsOn). It changes what the
// next tap records and nothing already recorded. Judged under lock.ts's locks, as every
// writer of people is. The same value again is `unchanged` and writes nothing. `seen` is what
// the caller's panel showed: another admin's setting since then is never written over
// (core/seen.ts).
import { users } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import type { AppUser } from "../core/resolve-user";
import { staleFields } from "../core/seen";
import { person } from "./list";
import { lockPeopleRows } from "./lock";
import { answerWith } from "./role";

const setting = z.strictObject({ locationStamps: z.boolean().nullable() });

export const setLocationStampsInput = setting.extend({
  userId: z.uuid(),
  seen: setting.optional(),
});

export type SetLocationStampsInput = z.infer<typeof setLocationStampsInput>;

export const setLocationStampsOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), user: person }),
  z.strictObject({ result: z.literal("unchanged"), user: person }),
  // Set to something else since the caller saw it. Nothing is written, and the person is
  // answered as stored.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("stale"),
    user: person,
  }),
]);

export async function setLocationStamps(
  tx: Tx,
  user: AppUser,
  input: SetLocationStampsInput,
) {
  const { target } = await lockPeopleRows(tx, user, input.userId);
  const [now] = await tx
    .select({ locationStamps: users.locationStamps })
    .from(users)
    .where(eq(users.id, target.id));
  if (now === undefined) throw new Error("a locked users row is not visible");
  if (staleFields(["locationStamps"], input, input.seen, now).length > 0) {
    const stored = await answerWith(tx, "rejected", target.id);
    return { ...stored, code: "stale" as const };
  }
  if (now.locationStamps === input.locationStamps) {
    return answerWith(tx, "unchanged", target.id);
  }
  await tx
    .update(users)
    .set({ locationStamps: input.locationStamps })
    .where(eq(users.id, target.id));
  return answerWith(tx, "updated", target.id);
}

// people.setArrival: whether the clock by notification is on for one worker. Off for everyone
// until an admin turns it on; the phone then asks the person before it starts, and nothing
// tells the office what they answered. A worker's alone: an admin never clocks, so turning it
// on for one is `rejected` `not_a_worker`, and making a person an admin turns theirs off
// (role.ts). What the phone is told also needs that person's location stamps on
// (sync/scope.ts, arrivalOn). It changes what the phone offers from its next pull and nothing recorded.
// Judged under lock.ts's locks, as every writer of people is. The same value again is
// `unchanged` and writes nothing.
import { users } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import type { AppUser } from "../core/resolve-user";
import { person } from "./list";
import { lockPeopleRows } from "./lock";
import { answerWith } from "./role";

export const setArrivalInput = z.strictObject({
  userId: z.uuid(),
  arrivalOffer: z.boolean(),
});

type SetArrivalInput = z.infer<typeof setArrivalInput>;

export const setArrivalOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), user: person }),
  z.strictObject({ result: z.literal("unchanged"), user: person }),
  // The target is an admin. Nothing is written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("not_a_worker") }),
]);

type SetArrivalResult = z.infer<typeof setArrivalOutput>;

export async function setArrival(
  tx: Tx,
  user: AppUser,
  input: SetArrivalInput,
): Promise<SetArrivalResult> {
  const { target } = await lockPeopleRows(tx, user, input.userId);
  if (target.role !== "worker") return { result: "rejected", code: "not_a_worker" };
  const [now] = await tx
    .select({ arrivalOffer: users.arrivalOffer })
    .from(users)
    .where(eq(users.id, target.id));
  if (now === undefined) throw new Error("a locked users row is not visible");
  if (now.arrivalOffer === input.arrivalOffer) {
    return answerWith(tx, "unchanged", target.id);
  }
  await tx
    .update(users)
    .set({ arrivalOffer: input.arrivalOffer })
    .where(eq(users.id, target.id));
  return answerWith(tx, "updated", target.id);
}

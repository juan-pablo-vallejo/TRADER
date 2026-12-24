// people.signOutEverywhere: the office ends every sign-in of one worker, for a phone that
// was lost while its number stays theirs. They sign in again with the same address. It is
// held to this:
//
// - A worker's only, and an active one's: an admin's sign-in is not the office's to end,
//   and a deactivated person is answered nowhere.
// - The provider is handed the row and the addresses it already has, as an address change
//   hands them (address.ts), and `fresh`: whatever could sign in as the person before is
//   ended (core/identity.ts, readdress), and the addresses stay.
// - It takes the locks an address change takes: the addresses handed over are the row's as
//   the change before it left them, and never put back one that was taken away.
// - Nothing is written here, so who asked for it is on no record. Every entry stays as it
//   is, and one still on a phone waits there for the person's next sign-in.
// - A provider that fails or cannot be reached fails the call, with perhaps some of it done:
//   asked again, it ends what is left.
import { z } from "zod";

import type { Tx } from "../core/context";
import type { IdentityDirectory } from "../core/identity";
import type { AppUser } from "../core/resolve-user";
import { lockBoth } from "./address";
import type { TargetInput } from "./deactivation";

const REFUSALS = [
  "admin",
  "deactivated",
  // No login is this row's: none carries its tag, and it has never signed in, or the login
  // it signed in with is gone. Nobody is signed in as this person.
  "no_login",
  "company_closed",
] as const;

export const signOutOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("signed_out") }),
  z.strictObject({ result: z.literal("rejected"), code: z.enum(REFUSALS) }),
]);

export async function signOutEverywhere(
  tx: Tx,
  user: AppUser,
  input: TargetInput,
  directory: IdentityDirectory,
): Promise<z.infer<typeof signOutOutput>> {
  const person = await lockBoth(tx, user, input.userId);
  if (person.role === "admin") return { result: "rejected", code: "admin" };
  if (person.deactivatedAt !== null) return { result: "rejected", code: "deactivated" };
  const { id, subject, email, signInPhone: phone } = person;
  const end = (addresses: { email: string | null; phone: string | null }) =>
    directory.readdress({ id, subject, ...addresses, fresh: true });
  let told = await end({ email, phone });
  // One of the two is another login's, so it was never on theirs (a person invited with an
  // email someone else signs in with has a login by number alone). `held` ends nothing: the
  // login is handed the other one.
  if (told === "held" && email !== null && phone !== null) {
    told = await end({ email: null, phone });
    if (told === "held") told = await end({ email, phone: null });
  }
  if (told === "held") throw new Error("a login holds none of its row's addresses");
  if (told === "no_login") return { result: "rejected", code: "no_login" };
  return { result: "signed_out" };
}

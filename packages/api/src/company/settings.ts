// company.get and company.update: the caller's own company as the office's Settings shows
// it. The details print on an invoice (address, phone, email, how to pay, the terms in
// days); the two switches decide what the time clock does: whether a clock-in is judged by
// the schedule (sync/schedule.ts) and whether a tap is stamped with a location
// (sync/scope.ts). The zone is read and never written here: hours already recorded are
// placed on days by it. Admin only, at the gate.
//
// `update` writes the keys it is given and no others, so one switch is saved without
// resending the rest, and stops where one changed since the caller's form opened
// (core/seen.ts). The company's row is held FOR NO KEY UPDATE, then the caller
// (lockActiveSelf): companies before users, as everywhere. A push reads the switches with
// no lock, in its own record's transaction: a change counts for the records after it.
import { companies } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import { lockActiveSelf } from "../core/locks";
import type { AppUser } from "../core/resolve-user";
import { staleFields } from "../core/seen";

export const company = z.strictObject({
  name: z.string(),
  timezone: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  // A few lines, printed as typed under "How to pay".
  paymentInstructions: z.string().nullable(),
  // Days from issue to due. Zero is due on receipt.
  invoiceTermsDays: z.number().int(),
  scheduleEnforced: z.boolean(),
  locationStamps: z.boolean(),
});

export type Company = z.infer<typeof company>;

// Optional text is NULL at the boundary: blank, whitespace included, never reaches a column.
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v === "" ? null : v));

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const settings = z.strictObject({
  name: z.string().trim().min(1).max(200),
  address: text(500),
  phone: text(32),
  // Contact data, not identity: no uniqueness, no verification.
  email: z.preprocess(blankToNull, z.email().max(254).nullable()),
  paymentInstructions: text(2000),
  invoiceTermsDays: z.number().int().min(0).max(365),
  scheduleEnforced: z.boolean(),
  locationStamps: z.boolean(),
});
const SETTINGS = settings.keyof();

// The keys to change, each left alone when it is not sent; `seen` is what they held when the
// caller's form opened, as company.get served them.
export const updateInput = settings
  .partial()
  .extend({ seen: company.omit({ timezone: true }).partial().optional() })
  .refine((v) => SETTINGS.options.some((f) => v[f] !== undefined), {
    message: "Nothing to change.",
  });

export type UpdateInput = z.infer<typeof updateInput>;

export const updateOutput = z.union([
  company,
  // These keys changed since the caller's form opened (core/seen.ts). Nothing is written, and
  // the company is answered as stored.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("stale"),
    fields: z.array(SETTINGS),
    company,
  }),
]);

const columns = {
  name: companies.name,
  timezone: companies.timezone,
  address: companies.address,
  phone: companies.phone,
  email: companies.email,
  paymentInstructions: companies.paymentInstructions,
  invoiceTermsDays: companies.invoiceTermsDays,
  scheduleEnforced: companies.scheduleEnforced,
  locationStamps: companies.locationStamps,
};

export async function readCompany(tx: Tx, user: AppUser): Promise<Company> {
  const [row] = await tx
    .select(columns)
    .from(companies)
    .where(eq(companies.id, user.companyId));
  if (row === undefined) throw new Error("the caller's company is not visible");
  return row;
}

export async function updateCompany(
  tx: Tx,
  user: AppUser,
  { seen, ...change }: UpdateInput,
): Promise<z.infer<typeof updateOutput>> {
  const [held] = await tx
    .select(columns)
    .from(companies)
    .where(eq(companies.id, user.companyId))
    .for("no key update");
  if (held === undefined) throw new Error("the caller's company is not visible");
  await lockActiveSelf(tx, user, "admin");
  const fields = staleFields(SETTINGS.options, change, seen, held);
  if (fields.length > 0) {
    return { result: "rejected", code: "stale", fields, company: held };
  }
  // Only the keys given: `undefined` is a column drizzle leaves out of the SET.
  await tx.update(companies).set(change).where(eq(companies.id, user.companyId));
  return readCompany(tx, user);
}

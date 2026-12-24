// customer.create, update, deactivate and reactivate: jobs belong to a customer. Contact
// fields are free text, blank stored as NULL; nothing is unique but the id. `update` writes
// the fields it is given and no others, and stops where one changed since the caller's form
// opened (core/seen.ts). A customer with a job not yet archived cannot be deactivated
// (`jobs_unarchived`): a customer with live work is not retired, and a complete job still
// awaits invoicing. Judged under the customer row FOR NO KEY UPDATE, which a job writer's
// FOR SHARE on the customer (jobs/write.ts) conflicts with, so a job never lands under a
// customer being deactivated. Every writer re-reads the caller under lock after its rows
// (lockActiveSelf): users come after customers in the lock order.
import { customers } from "@trader/db/schema";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { lockActiveSelf } from "../core/locks";
import type { Tx } from "../core/context";
import type { AppUser } from "../core/resolve-user";
import { staleFields } from "../core/seen";
import { forbidden } from "../core/trpc";
import { customer, readCustomer, type Customer } from "./list";

// Optional text is NULL at the boundary: blank, whitespace included, never reaches a column.
// Left out of an update, it is a column left alone.
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v === "" ? null : v));

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

// Contact data, not identity: no uniqueness, no verification.
const email = z.email().max(254).nullable();

const contact = z.strictObject({
  name: z.string().trim().min(1).max(200),
  address: text(500),
  phone: text(32),
  email: z.preprocess(blankToNull, email),
  notes: text(2000),
});
const FIELDS = contact.keyof();
const { address, phone, notes } = contact.shape;

// The new customer's id is the office's, made when the form opens and kept on a retry: a
// resend whose answer was lost finds its own row and writes nothing. What is left out of a
// new customer is none.
export const createInput = contact.extend({
  id: z.uuid({ version: "v7" }),
  address: address.default(null),
  phone: phone.default(null),
  email: z.preprocess(blankToNull, email.default(null)),
  notes: notes.default(null),
});

export type CreateInput = z.infer<typeof createInput>;

// The fields to change, each left alone when it is not sent; `seen` is what they held when
// the caller's form opened, as customer.list served them.
export const updateInput = contact
  .partial()
  .extend({
    customerId: z.uuid(),
    seen: customer
      .pick({ name: true, address: true, phone: true, email: true, notes: true })
      .partial()
      .optional(),
  })
  .refine((v) => FIELDS.options.some((f) => v[f] !== undefined), {
    message: "Nothing to change.",
  });

export type UpdateInput = z.infer<typeof updateInput>;

export const targetInput = z.strictObject({ customerId: z.uuid() });

export type TargetInput = z.infer<typeof targetInput>;

export const createOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("created"), customer }),
  // This id is already this customer, as sent: a resend. Nothing is written.
  z.strictObject({ result: z.literal("duplicate"), customer }),
  // The id is held by other contents, or by a row this caller cannot see. Nothing is
  // written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("id_conflict") }),
]);
export const updateOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), customer }),
  // These fields changed since the caller's form opened (core/seen.ts). Nothing is written,
  // and the customer is answered as stored.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("stale"),
    fields: z.array(FIELDS),
    customer,
  }),
]);
export const deactivateOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), customer }),
  // Already so. Nothing is written.
  z.strictObject({ result: z.literal("unchanged"), customer }),
  // Jobs of this customer are not archived. Nothing is written.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("jobs_unarchived"),
    unarchivedJobs: z.number().int(),
  }),
]);
export const reactivateOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), customer }),
  z.strictObject({ result: z.literal("unchanged"), customer }),
]);

type Locked = { id: string; deactivatedAt: Date | null };

// The customer row, held to commit. A missing id and another tenant's (invisible under RLS)
// are one answer.
async function lockCustomer(tx: Tx, id: string, mode: "no key update" | "share") {
  const [row] = await tx
    .select({
      id: customers.id,
      deactivatedAt: customers.deactivatedAt,
      name: customers.name,
      address: customers.address,
      phone: customers.phone,
      email: customers.email,
      notes: customers.notes,
    })
    .from(customers)
    .where(eq(customers.id, id))
    .for(mode);
  if (row === undefined) throw forbidden();
  return row;
}

// A job writer's view: the customer FOR SHARE, so a deactivation waits for it.
export const lockCustomerShare = (tx: Tx, id: string): Promise<Locked> =>
  lockCustomer(tx, id, "share");

async function answerWith<R extends string>(
  tx: Tx,
  result: R,
  id: string,
): Promise<{ result: R; customer: Customer }> {
  const row = await readCustomer(tx, id);
  if (row === undefined) throw new Error("a locked customers row is not visible");
  return { result, customer: row };
}

const fields = (input: z.infer<typeof contact>) => ({
  name: input.name,
  address: input.address,
  phone: input.phone,
  email: input.email,
  notes: input.notes,
});

export async function createCustomer(tx: Tx, user: AppUser, input: CreateInput) {
  await lockActiveSelf(tx, user, "admin");
  const [row] = await tx
    .insert(customers)
    .values({ id: input.id, companyId: user.companyId, ...fields(input) })
    .onConflictDoNothing({ target: customers.id })
    .returning({ id: customers.id });
  if (row !== undefined) return answerWith(tx, "created" as const, row.id);
  // The id is taken: by this customer as sent (a resend), or by anything else.
  const held = await readCustomer(tx, input.id);
  const own = fields(input);
  if (
    held !== undefined &&
    held.name === own.name &&
    held.address === own.address &&
    held.phone === own.phone &&
    held.email === own.email &&
    held.notes === own.notes
  ) {
    return { result: "duplicate" as const, customer: held };
  }
  return { result: "rejected" as const, code: "id_conflict" as const };
}

// Allowed on a deactivated customer: contact details may still be corrected.
export async function updateCustomer(tx: Tx, user: AppUser, input: UpdateInput) {
  const { customerId, seen, ...change } = input;
  const target = await lockCustomer(tx, customerId, "no key update");
  await lockActiveSelf(tx, user, "admin");
  const stale = staleFields(FIELDS.options, change, seen, target);
  if (stale.length > 0) {
    const stored = await answerWith(tx, "rejected" as const, target.id);
    return { ...stored, code: "stale" as const, fields: stale };
  }
  // Only the fields given: `undefined` is a column drizzle leaves out of the SET.
  await tx.update(customers).set(change).where(eq(customers.id, target.id));
  return answerWith(tx, "updated" as const, target.id);
}

export async function deactivateCustomer(tx: Tx, user: AppUser, input: TargetInput) {
  const target = await lockCustomer(tx, input.customerId, "no key update");
  await lockActiveSelf(tx, user, "admin");
  if (target.deactivatedAt !== null)
    return answerWith(tx, "unchanged" as const, target.id);
  // Read after the lock, so a job created under FOR SHARE on this row is counted or waits.
  const { rows } = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from jobs
    where customer_id = ${target.id} and status <> 'archived'
  `);
  const unarchivedJobs = rows[0]?.n ?? 0;
  if (unarchivedJobs > 0) {
    return {
      result: "rejected" as const,
      code: "jobs_unarchived" as const,
      unarchivedJobs,
    };
  }
  // The database's clock, as created_at is stamped; updated_at follows through the ORM.
  await tx
    .update(customers)
    .set({ deactivatedAt: sql`now()` })
    .where(eq(customers.id, target.id));
  return answerWith(tx, "updated" as const, target.id);
}

export async function reactivateCustomer(tx: Tx, user: AppUser, input: TargetInput) {
  const target = await lockCustomer(tx, input.customerId, "no key update");
  await lockActiveSelf(tx, user, "admin");
  if (target.deactivatedAt === null)
    return answerWith(tx, "unchanged" as const, target.id);
  await tx
    .update(customers)
    .set({ deactivatedAt: null })
    .where(eq(customers.id, target.id));
  return answerWith(tx, "updated" as const, target.id);
}

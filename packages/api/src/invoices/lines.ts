// An invoice's arithmetic (docs/ARCHITECTURE.md, invariant 6: money is whole cents).
// A line's amount is its quantity times its unit price, rounded half-up to
// the cent — what the database's own check computes (invoice_line_items) — worked in
// integers: the quantity in thousandths, never a float. The subtotal is the sum of the
// lines; the total adds the tax the admin entered. A price is whatever the admin typed. Pure.
import { z } from "zod";

// A quantity at the API boundary: a decimal string with at most nine integer and three
// fractional digits (numeric(12,3)) and above zero, rewritten as Postgres prints the column
// ("2.5" becomes "2.500"), so equal quantities compare equal as text. Never a float.
export const quantity = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,3})?$/)
  .transform((q) => {
    const [whole, fraction = ""] = q.split(".");
    return `${BigInt(whole!).toString()}.${fraction.padEnd(3, "0")}`;
  })
  .refine((q) => q !== "0.000", "quantity must be above zero");

// What an `integer` column holds: the ceiling of every amount stored.
export const MAX_CENTS = 2_147_483_647;
export const MAX_LINES = 100;

const cents = z.number().int().min(0).max(MAX_CENTS);

// The work date a line's hours were copied from. Any day an entry can be on: a phone's wrong
// clock puts hours far from today, and a day that is offered must be a day that saves.
// Postgres has no year 0.
const copiedFrom = z.iso.date().refine((day) => day >= "0001-01-01", {
  message: "A day after the year 0.",
});

export const lineInput = z.strictObject({
  id: z.uuid({ version: "v7" }),
  description: z.string().trim().min(1).max(500),
  quantity,
  unit: z.string().trim().min(1).max(32).nullable(),
  // What the customer is charged for one unit: entered by the admin, never derived.
  unitPriceCents: cents,
  // Null on a line typed by hand. It tells the office which days are billed already and
  // prints nowhere.
  workDate: copiedFrom.nullable().default(null),
});
export const taxInput = cents;

// Null when the amount would not fit the column.
export function amountCents(quantityText: string, unitPriceCents: number): number | null {
  const [whole, fraction = ""] = quantityText.split(".");
  const thousandths = BigInt(whole!) * 1000n + BigInt(fraction.padEnd(3, "0"));
  const rounded = (thousandths * BigInt(unitPriceCents) + 500n) / 1000n;
  return rounded > BigInt(MAX_CENTS) ? null : Number(rounded);
}

export function totals(lines: readonly { amountCents: number }[], taxCents: number) {
  const subtotalCents = lines.reduce((n, l) => n + l.amountCents, 0);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

// Hundredths of an hour as a line's quantity: "8.50".
export const hoursQuantity = (hundredths: number) =>
  `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, "0")}`;

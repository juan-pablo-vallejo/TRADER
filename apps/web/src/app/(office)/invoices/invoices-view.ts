// What the invoice list and Record a payment work out from the server's answers. Pure.
import { OUTSTANDING, type InvoiceStatus } from "@trader/api/contract";

import { amount } from "../../format";

// Not sent: an invoice something is still owed on that no email has gone for. A draft has
// nothing to send, and a paid or void one nothing to ask for. The phone names it the same.
export const notSent = (row: { status: InvoiceStatus; lastSentAt: Date | null }) =>
  OUTSTANDING.includes(row.status) && row.lastSentAt === null;

// Where Record a payment's amount starts: what is owed, as the field reads it, and still
// the admin's to change. Nothing owed leaves it empty.
export const payingFrom = (owedCents: number): string =>
  owedCents > 0 ? amount(owedCents) : "";

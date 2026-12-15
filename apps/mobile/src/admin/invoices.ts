// What the Invoices tab works out from the office's answers (`invoice.list`, `invoice.read`,
// `invoice.send`, `invoice.recordPayment`). Pure: the screens draw what these answer, and
// the server judges every write as it does the office's. Money is whole cents throughout;
// a status is the server's (contract/invoice-status.ts), named in the office's tones.
import { addDays, OUTSTANDING, type InvoiceStatus } from "@trader/api/contract";

import type { Api } from "../api";

export type InvoiceList = Awaited<ReturnType<Api["invoice"]["list"]["query"]>>;
export type InvoiceRow = InvoiceList["items"][number];
export type Invoice = Awaited<ReturnType<Api["invoice"]["read"]["query"]>>;
export type Totals = Awaited<ReturnType<Api["invoice"]["totals"]["query"]>>;
type SendAnswer = Awaited<ReturnType<Api["invoice"]["send"]["mutate"]>>;
type PayAnswer = Awaited<ReturnType<Api["invoice"]["recordPayment"]["mutate"]>>;

export type Tone = "neutral" | "active" | "done" | "attention" | "problem";

// The office's mapping (apps/web's invoices-screen.tsx, STATUS_TONES): one thing, one tone,
// on the phone and at the desk.
export const STATUS_TONES: Record<InvoiceStatus, Tone> = {
  draft: "attention",
  issued: "active",
  partly_paid: "active",
  paid: "done",
  overdue: "problem",
  void: "neutral",
};

// Not sent: an invoice something is still owed on that no email has gone for, as the
// office's list says it (apps/web's invoices-view.ts).
export const notSent = (row: { status: InvoiceStatus; lastSentAt: Date | null }) =>
  OUTSTANDING.includes(row.status) && row.lastSentAt === null;

// An issued invoice is emailed, paid or not; a draft has no page yet and a void one is
// never sent again.
export const canEmail = (invoice: { state: "draft" | "issued" | "void" }) =>
  invoice.state === "issued";

// A payment is recorded while an issued invoice is still owed something.
export const canPay = (invoice: {
  state: "draft" | "issued" | "void";
  owedCents: number;
}) => invoice.state === "issued" && invoice.owedCents > 0;

// Cents as the amount field shows them: "1250.50".
export const amountText = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

// The amount typed, in whole cents; null when it is not one. The cents follow a point or a
// comma, as a Spanish keypad offers; anything with three digits after its mark is a
// thousands separator, never cents, and is refused rather than read a thousand times small.
export function centsOf(typed: string): number | null {
  const match = /^\s*\$?\s*(\d+)(?:[.,](\d{1,2}))?\s*$/.exec(typed);
  if (match === null) return null;
  const value = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(value) ? value : null;
}

// The day paid, a day earlier or later at a tap, never after the company's today: a
// payment is a note of money that has arrived.
export function paidOnStep(day: string, by: -1 | 1, today: string): string {
  const next = addDays(day, by);
  return next > today ? today : next;
}

// Why a payment was not recorded, by the server's own code; null once it is (a duplicate
// is the same payment, recorded the first time). No answer is `failed`.
export type PayProblem =
  Extract<PayAnswer, { result: "rejected" }>["code"] | "bad_amount" | "failed";
export function paymentProblem(answer: PayAnswer | undefined): PayProblem | null {
  if (answer === undefined) return "failed";
  return answer.result === "rejected" ? answer.code : null;
}

// One address, roughly: said wrong under the field before anything is sent. The server's
// own check (invoice.send's input) is the rule.
export const looksLikeEmail = (typed: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed.trim());

// What became of an email: sent, now or the first time this send was asked; the mail
// service's failure; or the server's refusal. A repeat of a send that failed, and no
// answer at all, are `failed`: it may be sent again.
export type SendVerdict =
  | "sent"
  | Extract<SendAnswer, { result: "failed" }>["failure"]
  | Extract<SendAnswer, { result: "rejected" }>["code"]
  | "failed";
export function sendVerdict(answer: SendAnswer | undefined): SendVerdict {
  if (answer === undefined) return "failed";
  switch (answer.result) {
    case "sent":
      return "sent";
    case "duplicate":
      return answer.outcome === "sent" ? "sent" : "failed";
    case "failed":
      return answer.failure;
    case "rejected":
      return answer.code;
  }
}

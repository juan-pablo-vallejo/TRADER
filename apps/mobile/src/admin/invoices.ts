// What the Invoices tab works out from the office's answers (`invoice.list`, `invoice.read`,
// `invoice.send`, `invoice.recordPayment`). Pure: the screens draw what these answer, and
// the server judges every write as it does the office's. Money is whole cents throughout;
// a status is the server's (contract/invoice-status.ts), named in the office's tones.
import {
  addDays,
  mainAction,
  OUTSTANDING,
  type InvoiceAction,
  type InvoiceStatus,
  type PaymentMethod,
} from "@trader/api/contract";

import type { Api } from "../api";
import { dayName, DOT } from "../format";
import type { Catalog } from "../i18n/catalog";
import { noVerdict } from "../sync/crew";
import { signInRefused } from "../sync/failures";

export type InvoiceList = Awaited<ReturnType<Api["invoice"]["list"]["query"]>>;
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

// The figure at the end of an invoice's row, and which word says what it is: what is owed, or
// what a draft comes to. None where nothing is owed: a paid or a void one's mark says it.
export const rowFigure = (row: {
  status: InvoiceStatus;
  owedCents: number;
  totalCents: number;
}): { cents: number; unit: "owed" | "total" } | null =>
  row.status === "draft"
    ? { cents: row.totalCents, unit: "total" }
    : row.owedCents > 0
      ? { cents: row.owedCents, unit: "owed" }
      : null;

// The line under a row's customer: the invoice's number and the day it is due. A draft has no
// number, and its mark says what it is: its day alone, or null.
export function rowLine(
  row: { number: number | null; dueOn: string | null },
  language: string,
  s: Pick<Catalog["invoices"], "number" | "dueOn">,
): string | null {
  const parts = [
    ...(row.number === null ? [] : [s.number(row.number)]),
    ...(row.dueOn === null ? [] : [s.dueOn(dayName(row.dueOn, language))]),
  ];
  return parts.length === 0 ? null : parts.join(DOT);
}

// The invoice's next step, which its main button is: the office's own rule
// (contract/invoice-status.ts, mainAction), read from the sends that went. A draft's is to
// issue it, which the phone does not do: its screen then has no main button.
export const nextStep = (invoice: {
  status: InvoiceStatus;
  sends: readonly { outcome: "sent" | "failed" }[];
}): InvoiceAction | null =>
  mainAction({
    status: invoice.status,
    sent: invoice.sends.some((x) => x.outcome === "sent"),
  });

// An issued invoice is emailed, paid or not; a draft has no page yet and a void one is
// never sent again.
export const canEmail = (invoice: { state: "draft" | "issued" | "void" }) =>
  invoice.state === "issued";

// A payment is recorded while an issued invoice is still owed something.
export const canPay = (invoice: {
  state: "draft" | "issued" | "void";
  owedCents: number;
}) => invoice.state === "issued" && invoice.owedCents > 0;

// Whether either can be begun from the invoice as this phone holds it (admin/kept.ts): not
// where it could not be read, nor after a write that changed it until it is read again. A
// payment whose answer came once its screen was left is missing from that copy, which offers
// the amount as still owed: recorded from it, it would be two payments.
export const canBegin = (kept: { failed: boolean; stale: boolean }): boolean =>
  !kept.failed && !kept.stale;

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

// Whether the amount typed is more than is still owed: said at its field while it is typed.
// It stops nothing: the server judges it, and a payment sent again may be the very one that
// brought the sum down.
export const isOver = (typed: string, owedCents: number): boolean =>
  (centsOf(typed) ?? 0) > owedCents;

// The day paid as its field shows it: today is named, any other day is its date.
export const paidDay = (
  day: string,
  today: string,
  language: string,
  todayWord: string,
): string =>
  day === today ? `${todayWord}${DOT}${dayName(day, language)}` : dayName(day, language);

// The day paid, a day earlier or later at a tap, never after the company's today: a
// payment is a note of money that has arrived.
export function paidOnStep(day: string, by: -1 | 1, today: string): string {
  const next = addDays(day, by);
  return next > today ? today : next;
}

// A request the server would not read as it was written, though the phone's rougher check
// had let it through: refused like any other, for the one field each sheet leaves to it (an
// amount past what a payment can hold, an address). Any other failure is no answer.
type Refused<C extends string> = { result: "rejected"; code: C };
export const refusedAs =
  <C extends string>(code: C) =>
  (error: unknown): Refused<C> => {
    const why = (error as { data?: { code?: unknown } | null } | null | undefined)?.data;
    if (why?.code !== "BAD_REQUEST") throw error;
    return { result: "rejected", code };
  };

// Why a payment was not recorded, by the server's own code; null once it is (a duplicate
// is the same payment, recorded the first time). No answer is `failed`, or `sign_in` where
// the server refused the sign-in.
export type PayProblem =
  | Extract<PayAnswer, { result: "rejected" }>["code"]
  | "bad_amount"
  | "failed"
  | "sign_in";
export function paymentProblem(
  answer: PayAnswer | Refused<"bad_amount"> | undefined,
  error?: unknown,
): PayProblem | null {
  if (answer === undefined) return noVerdict(error, "failed");
  return answer.result === "rejected" ? answer.code : null;
}

// What Record a payment's sheet holds, and Email to customer's. `byLast`: the method stands at
// the customer's last one, which the sheet then says.
export type PayForm = {
  paid: string;
  paidOn: string;
  method: PaymentMethod;
  byLast: boolean;
  memo: string;
};
export type EmailForm = { to: string };

// The payments, or the emails, sent from the invoices' sheets, one act an invoice, held
// outside the screen: leaving the invoice and coming back finds the act where it was. The id
// is the act's, not the form's: it is kept until the invoice holds something under it. The
// server answers a repeat of one id as a duplicate and refuses other contents under it, so
// whatever the form holds by then, and in whatever order its tries arrive, one act is never
// recorded or emailed twice. The office keeps its own the same way (apps/web's
// invoice-screen.tsx, useAct).
export type SheetWrite<F> = {
  id: string;
  // The form as it was last sent, while no answer to it is known; null otherwise.
  form: F | null;
};
type Answer = { result: string; code?: string };

export function createWrites<F>(mint: () => string) {
  // By whose it is and its invoice, `of`: whoever else signs in is given nothing.
  const held = new Map<string, SheetWrite<F>>();
  return {
    // The act a sheet opens on: the one under way, as it was sent, unless the invoice lists
    // it by now.
    open(of: string, listed: readonly string[]): SheetWrite<F> {
      const write = held.get(of);
      return write === undefined || listed.includes(write.id)
        ? { id: mint(), form: null }
        : write;
    },
    // Whether an act's last try got no answer: it may be on record.
    unanswered(of: string, act: string): boolean {
      const write = held.get(of);
      return write?.id === act && write.form !== null;
    },
    // One try of an act, held as it is sent from the moment it leaves. Gives the server's
    // answer, undefined where none came and the act stands, with the error it ended in; the
    // id of the sheet's next try; and whether another try's answer had ended the act before
    // this one came.
    async send<A extends Answer>(
      of: string,
      write: { id: string; form: F },
      ask: (id: string) => Promise<A>,
    ): Promise<{ answer: A | undefined; error?: unknown; next: string; late: boolean }> {
      const before = held.get(of);
      held.set(of, write);
      let error: unknown;
      const answer = await ask(write.id).catch((reason: unknown) => {
        error = reason;
        return undefined;
      });
      const now = held.get(of);
      const late = now?.id !== write.id;
      const nothing = { id: write.id, form: null };
      if (answer === undefined) {
        // A refused sign-in is the server's word that this try wrote nothing: what is not
        // known is what became of one before it.
        if (now === write && signInRefused(error)) {
          held.set(of, before?.id === write.id ? before : nothing);
        }
        return { answer, error, next: write.id, late };
      }
      if (answer.result !== "rejected" || answer.code === "id_conflict") {
        if (!late) held.delete(of);
        return { answer, next: mint(), late };
      }
      // Refused: nothing is there under the id, which the next try uses.
      if (now === write) held.set(of, nothing);
      return { answer, next: write.id, late };
    },
  };
}

// One address, roughly: said wrong under the field before anything is sent. The server's
// own check (invoice.send's input) is the rule.
export const looksLikeEmail = (typed: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed.trim());

// What became of an email: sent, now or the first time this send was asked; the mail
// service's failure; `not_sent`, a repeat of a send that failed; or the server's refusal. No
// answer is `failed`: whether it went is not known; or `sign_in`, as a payment's is.
export type SendVerdict =
  | "sent"
  | "not_sent"
  | Extract<SendAnswer, { result: "failed" }>["failure"]
  | Extract<SendAnswer, { result: "rejected" }>["code"]
  | "bad_address"
  | "failed"
  | "sign_in";
export function sendVerdict(
  answer: SendAnswer | Refused<"bad_address"> | undefined,
  error?: unknown,
): SendVerdict {
  if (answer === undefined) return noVerdict(error, "failed");
  switch (answer.result) {
    case "sent":
      return "sent";
    case "duplicate":
      return answer.outcome === "sent" ? "sent" : "not_sent";
    case "failed":
      return answer.failure;
    case "rejected":
      return answer.code;
  }
}

// What the invoice list, a draft's editor and Record a payment work out from the server's
// answers. Pure.
import type { AppRouter } from "@trader/api";
import {
  dayIn,
  mainAction,
  MAX_SEEN_DRAFTS,
  OUTSTANDING,
  type InvoiceStatus,
  type PaymentMethod,
} from "@trader/api/contract";
import type { inferRouterInputs } from "@trpc/server";

import { NO_CONNECTION } from "../../error-code";
import { amount, cents } from "../../format";
import type { Catalog } from "../../i18n/en";
import type { StepIs } from "../../steps";
import { localDay } from "../../url-filters";

// Not sent: an invoice something is still owed on that no email has gone for. A draft has
// nothing to send, and a paid or void one nothing to ask for. The phone names it the same.
export const notSent = (row: { status: InvoiceStatus; lastSentAt: Date | null }) =>
  OUTSTANDING.includes(row.status) && row.lastSentAt === null;

// Where Record a payment's amount starts: what is owed, as the field reads it, and still
// the admin's to change. Nothing owed leaves it empty.
export const payingFrom = (owedCents: number): string =>
  owedCents > 0 ? amount(owedCents) : "";

// Record a payment's form as its button opens it: the amount owed, and "Paid on" the
// browser's own day at that moment, or the company's while that is still the one before,
// since no later day is taken (`paidAhead`). Taken as it opens, not when the page was
// drawn: a page left open overnight, or served on the company's day, would offer a day
// that is not today, and a payment is reversed, never edited.
export const paymentOpened = (owedCents: number, now: Date, zone: string) => {
  const own = localDay(now);
  const today = dayIn(now, zone);
  return { paid: payingFrom(owedCents), paidOn: own < today ? own : today };
};

// Whether a day typed as paid is after `today`, the company's: a payment is a note of money
// that has arrived. The phone stops at the same day; the server takes a later one. A year
// of five digits, which the field takes too, is later than any of four.
export const paidAhead = (paidOn: string, today: string): boolean =>
  paidOn.length > today.length || paidOn > today;

// A payment or an email being sent from its panel. The id is the act's, not the form's: it
// is kept, the panel closed and opened again or the page left included, until the invoice
// lists something under it. The server answers a repeat of one id as a duplicate and refuses
// other contents under it, so whatever the form holds by then, one act is never recorded or
// emailed twice.
export type PanelWrite<Form> = {
  id: string;
  // The form as it was last sent, while no answer to it is known; null otherwise.
  sent: Form | null;
  // Its answer never came: whether it went is not known.
  lost: boolean;
  // The invoice was read since, and does not list it.
  reread: boolean;
  // Recorded, or sent: the act is over, and its panel closes.
  taken: boolean;
};

export const newWrite = (id: string): PanelWrite<never> => ({
  id,
  sent: null,
  lost: false,
  reread: false,
  taken: false,
});

export const sending = <Form>(write: PanelWrite<Form>, form: Form): PanelWrite<Form> => ({
  ...write,
  sent: form,
});

export const unanswered = <Form>(write: PanelWrite<Form>): PanelWrite<Form> => ({
  ...write,
  lost: true,
  reread: false,
});
export const readSince = <Form>(write: PanelWrite<Form>): PanelWrite<Form> => ({
  ...write,
  reread: true,
});
// What is said of one meanwhile: that the invoice was read again, only where it was.
export const lostWords = (t: Catalog, write: PanelWrite<unknown>): string =>
  write.reread ? t.invoices.unknownOutcome : t.requestFailed;

// Refused: nothing is held under the id, which the next press uses.
export const settled = <Form>(write: PanelWrite<Form>): PanelWrite<Form> =>
  newWrite(write.id);

export const taken = <Form>(write: PanelWrite<Form>): PanelWrite<Form> => ({
  ...newWrite(write.id),
  taken: true,
});

// Whether the invoice on screen was read before the act that is over: it neither lists it
// nor counts it in what is owed, so no other is begun from it.
export const behind = (
  write: PanelWrite<unknown>,
  recorded: readonly string[],
): boolean => write.taken && !recorded.includes(write.id);

// The write a panel opens on: the one still unanswered, unless the invoice lists it by now.
export const reopened = <Form>(
  write: PanelWrite<Form>,
  recorded: readonly string[],
  mint: () => string,
): PanelWrite<Form> => (recorded.includes(write.id) ? newWrite(mint()) : write);

// A payment as it is typed, and as the server holds it.
export type PaymentTyped = {
  paid: string;
  paidOn: string;
  method: PaymentMethod;
  memo: string;
};
export type PaymentHeld = {
  amountCents: number;
  paidOn: string;
  method: string;
  note: string | null;
};

export const memoOf = (typed: string): string | null =>
  typed.trim() === "" ? null : typed.trim();

// Whether what was typed is what the server holds: the comparison the server itself makes
// of a repeated id.
export const samePayment = (typed: PaymentTyped, held: PaymentHeld): boolean =>
  cents(typed.paid) === held.amountCents &&
  typed.paidOn === held.paidOn &&
  typed.method === held.method &&
  memoOf(typed.memo) === held.note;

// The server keeps an address trimmed and in lower case.
export const sameAddress = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

// Whether an error says for certain that the server took nothing: it refused the request
// itself, or was never sent it (wire.ts). Any other error, or none at all, leaves the outcome
// unknown.
export const nothingTaken = (code: string | undefined): boolean =>
  code === "BAD_REQUEST" ||
  code === "UNAUTHORIZED" ||
  code === "FORBIDDEN" ||
  code === NO_CONNECTION;

// A line as it is typed: the price is text until it is a price. `workDate` is the day its
// hours were copied from, which no field shows and no edit changes; null on a line typed by
// hand.
export type DraftLine = {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  price: string;
  workDate: string | null;
};

// A stored draft as its editor's fields write it. `dueOn` is the day it is due, or empty:
// issuing then sets it from the company's terms.
export const draftOf = (invoice: {
  lines: readonly {
    id: string;
    description: string;
    quantity: string;
    unit: string | null;
    unitPriceCents: number;
    workDate: string | null;
  }[];
  taxCents: number;
  dueOn: string | null;
}): { lines: DraftLine[]; tax: string; dueOn: string } => ({
  lines: invoice.lines.map((l) => ({
    id: l.id,
    description: l.description,
    quantity: l.quantity.replace(/\.?0+$/, ""),
    unit: l.unit ?? "",
    price: amount(l.unitPriceCents),
    workDate: l.workDate,
  })),
  tax: amount(invoice.taxCents),
  dueOn: invoice.dueOn ?? "",
});

// A draft as Save and Issue name it to the server: all that a save writes. Taken from the
// invoice as it was read, or from a save as it was sent.
type SeenDraft = NonNullable<
  inferRouterInputs<AppRouter>["invoice"]["update"]["seen"]
>[number];
export const seenOf = ({ taxCents, dueOn, lines }: SeenDraft): SeenDraft => ({
  taxCents,
  dueOn,
  lines: lines.map(({ id, description, quantity, unit, unitPriceCents, workDate }) => ({
    id,
    description,
    quantity,
    unit,
    unitPriceCents,
    workDate,
  })),
});

// The drafts that may be the stored one as far as a page can tell, once a save's answer
// never came: those it knew of, and the one it sent. One sent again is named once. Past what
// the server takes, the first and the latest are kept: with no signal at all, the first is
// the one still stored.
export const maybeStored = (known: SeenDraft[], sent: SeenDraft): SeenDraft[] =>
  known.some((draft) => JSON.stringify(draft) === JSON.stringify(sent))
    ? known
    : [...known.slice(0, 1), ...[...known.slice(1), sent].slice(1 - MAX_SEEN_DRAFTS)];

// Where a day of the job's hours is billed already, each place in the office's words: the
// lines on screen, so a day just copied is marked before it is saved; the job's other
// drafts; and each of its invoices that stands, with the hours of the day it holds, as the
// day can have grown since.
export const billedOn = (
  day: {
    workDate: string;
    otherDrafts: number;
    invoices: readonly { number: number; quantity: string | null }[];
  },
  lines: readonly DraftLine[],
  words: Pick<Catalog["invoices"], "onThisDraft" | "onOtherDrafts" | "onInvoice">,
): string[] => [
  ...(lines.some((l) => l.workDate === day.workDate) ? [words.onThisDraft] : []),
  ...(day.otherDrafts > 0 ? [words.onOtherDrafts(day.otherDrafts)] : []),
  ...day.invoices.map((i) => words.onInvoice(i.number, i.quantity)),
];

// Where an invoice that has its number stands after it was issued: whether it was sent and
// whether it is paid. One is next at the most, and only it has the main button
// (contract/invoice-status.ts, mainAction). A paid invoice that was never sent leaves that
// step open, and nothing asks for it. A void one has no step to come: both are over.
export const stepsOf = (invoice: {
  status: InvoiceStatus;
  sends: readonly { outcome: "sent" | "failed" }[];
}): { next: "send" | "record" | null; sent: StepIs; paid: StepIs } => {
  const went = invoice.sends.some((x) => x.outcome === "sent");
  if (invoice.status === "void")
    return { next: null, sent: went ? "done" : "over", paid: "over" };
  const act = mainAction({ status: invoice.status, sent: went });
  const next = act === "issue" ? null : act;
  return {
    next,
    sent: went
      ? "done"
      : invoice.sends.length > 0
        ? "refused"
        : next === "send"
          ? "next"
          : "later",
    paid: invoice.status === "paid" ? "done" : next === "record" ? "next" : "later",
  };
};

// The days of a job's hours that its draft lists, newest first: the last three, until all are
// asked for. A day with somebody still on the clock is listed however old it is, since its
// hours are not whole.
const DAYS_SHOWN = 3;
export const daysShown = <Day extends { workDate: string; onTheClock: number }>(
  labor: readonly Day[],
  all: boolean,
): Day[] =>
  [...labor]
    .sort((a, b) => b.workDate.localeCompare(a.workDate))
    .filter((day, i) => all || i < DAYS_SHOWN || day.onTheClock > 0);

// How many days there are to show, for the button that shows them all: of days with hours, as the
// count over the list is; null where one of them has only a clock still running.
export const daysInAll = (labor: readonly { hundredths: number }[]): number | null =>
  labor.every((day) => day.hundredths > 0) ? labor.length : null;

// What was recorded on a job in all, from the days that have hours; null where none has yet.
export const recordedOn = (
  labor: readonly { workDate: string; hundredths: number }[],
): { hundredths: number; days: number; from: string; to: string } | null => {
  const days = labor
    .filter((day) => day.hundredths > 0)
    .map((day) => day.workDate)
    .sort();
  if (days.length === 0) return null;
  return {
    hundredths: labor.reduce((sum, day) => sum + day.hundredths, 0),
    days: days.length,
    from: days[0]!,
    to: days.at(-1)!,
  };
};

// Whether the editor takes the draft as it is now stored: it was stored again since the
// editor last looked, and nothing on screen is unsaved.
export const takesStored = (seen: string, stored: string, dirty: boolean): boolean =>
  stored !== seen && !dirty;

// A draft's main button: Issue, once what is on screen is stored and has a line to issue;
// Save until then.
export const draftMain = (draft: {
  dirty: boolean;
  storedLines: number;
}): "save" | "issue" => (draft.dirty || draft.storedLines === 0 ? "save" : "issue");

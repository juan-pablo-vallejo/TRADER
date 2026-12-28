// A form whose sign-in ended while it was open: a shift's, or an invoice's payment or email.
// Signing in again is a sign-out first (ui/sign-in-again.tsx), which takes every screen with
// it, so what was chosen in the form is kept here, in the app's memory alone, until its own
// admin is back; then the page it stood on opens it again (ui/person-sheet.tsx,
// app/(tabs)/schedule.tsx, app/(tabs)/invoices/[id].tsx). It keeps the write's id with what
// was sent under it: a shift the server took before it refused the sign-in is sent as the
// same shift; what became of an invoice's act is admin/invoices.ts's to know (createWrites).
// Whoever else signs in is given nothing, and it is let go.
import type { ShiftPlan } from "@trader/api/contract";

import type { HeldWrite } from "../sync/crew";
import { canEmail, canPay, type EmailForm, type Invoice, type PayForm } from "./invoices";
import type { WeekShift } from "./schedule";

// The tab the form was opened on, or its invoice's own page.
export type FormTab = "/today" | "/crew" | "/schedule" | `/invoices/${string}`;

// What ui/add-shift.tsx holds, with what of it nobody chose (`given`).
export type AddFields = {
  personId: string | null;
  jobId: string | null;
  start: string;
  end: string;
};
export type LeftAdd = {
  form: "add";
  day: string;
  // Fixed as the form opened, from a person's own sheet; else null.
  person: { id: string; name: string } | null;
  fields: AddFields;
  given: AddFields;
  byLast: boolean;
  touched: { job: boolean; hours: boolean };
  held: HeldWrite;
};
export type LeftMove = {
  form: "move";
  // The day it was made on: a move is of today, and over once that day is.
  day: string;
  personId: string;
  jobId: string | null;
  end: string;
  // Where the end started.
  from: string;
  held: HeldWrite | null;
};
export type LeftShift = {
  form: "shift";
  shift: WeekShift;
  conflicts: (keyof ShiftPlan)[];
  plan: ShiftPlan;
  // "End early at", and where it started.
  endAt: string;
  from: string;
};
// The act the sheet was on, what stood in its form, and what the form had opened with.
export type LeftPay = {
  form: "pay";
  act: string;
  fields: PayForm;
  given: Omit<PayForm, "byLast">;
};
export type LeftEmail = {
  form: "email";
  act: string;
  fields: EmailForm;
  given: EmailForm;
};
export type LeftForm = LeftAdd | LeftMove | LeftShift | LeftPay | LeftEmail;

// Whether an invoice's left form still has something to do: not once the invoice lists its
// act, nor where it can be paid, or sent, no more.
export const standsStill = (
  left: LeftForm,
  invoice: Pick<Invoice, "state" | "owedCents"> & {
    payments: readonly { id: string }[];
    sends: readonly { id: string }[];
  },
): left is LeftPay | LeftEmail =>
  left.form === "pay"
    ? canPay(invoice) && !invoice.payments.some(({ id }) => id === left.act)
    : left.form === "email" &&
      canEmail(invoice) &&
      !invoice.sends.some(({ id }) => id === left.act);

// One form, held in memory alone. Another person's is let go when an admin's screen next asks
// for one: until then it stands, offered to nobody.
export function createLeft() {
  let left: { by: string; tab: FormTab; what: LeftForm } | null = null;
  const of = (by: string) => {
    if (left !== null && left.by !== by) left = null;
    return left;
  };
  return {
    keep(by: string, tab: FormTab, what: LeftForm): void {
      left = { by, tab, what };
    },
    // Where the person's form stands; null with none of theirs.
    tab: (by: string): FormTab | null => of(by)?.tab ?? null,
    // The person's form, once, for the page it stood on.
    take(by: string, tab: FormTab): LeftForm | null {
      const mine = of(by);
      if (mine === null || mine.tab !== tab) return null;
      left = null;
      return mine.what;
    },
  };
}

// The app's one.
export const leftForm = createLeft();

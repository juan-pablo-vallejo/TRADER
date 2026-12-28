// A shift form whose sign-in ended while it was open. Signing in again is a sign-out first
// (ui/sign-in-again.tsx), which takes every screen with it, so what was chosen in the form is
// kept here, in the app's memory alone, until its own admin is back; then the tab it stood on
// opens it again (ui/person-sheet.tsx, app/(tabs)/schedule.tsx). It keeps the write's id with
// what was sent under it: a shift the server took before it refused the sign-in is sent as
// the same shift. Whoever else signs in is given nothing, and it is let go.
import type { ShiftPlan } from "@trader/api/contract";

import type { HeldWrite } from "../sync/crew";
import type { WeekShift } from "./schedule";

// The tab the form was opened on.
export type FormTab = "/today" | "/crew" | "/schedule";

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
export type LeftForm = LeftAdd | LeftMove | LeftShift;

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
    // The person's form, once, for the tab it stood on.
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

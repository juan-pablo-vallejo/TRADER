// Schedule edits that show at once. Moving, changing or removing a shift nobody has
// clocked in on is drawn in the week's cache before the server answers, and the server
// still decides: a refusal, or no answer at all, puts the shift back exactly as it was and
// hands the answer back so the screen can say why from its own code; nothing says that it was
// made before the server does. Undo is the opposite
// change sent the same way, never a write withheld: an update back to what the shift
// was (its person and job with it, where they changed), or the removed shift planned again
// under its own id.
//
// A change is worked out from the shift as its panel was opened on it, and says so to the
// server: it names what its form changed and nothing else, so what somebody else changed
// meanwhile is kept, and where both changed the same thing the server refuses it, `stale`.
//
// Only these three. A started shift, Copy last week, adding a shift, and everything
// outside Schedule wait for the server; nothing append-only is ever drawn before it is
// written. Pure but for the cache it is handed.
import { editedShift, planOf, type ShiftPlan } from "@trader/api/contract";

import type { Stored, Week, WeekShift } from "./schedule-view";

// What a shift's form holds: its day, its hours, its person and its job.
type Form = Pick<
  WeekShift,
  "workDate" | "expectedStart" | "expectedEnd" | "worker" | "job"
>;

// `shift` is the shift as the panel was opened on it, and `to` what the form changed of it.
type Edit = { kind: "update"; shift: WeekShift; to: Partial<Form> };
export type Change =
  | Edit
  | { kind: "remove"; shift: WeekShift }
  // Only ever an undo: the removed shift, planned again.
  | { kind: "restore"; shift: WeekShift };

// What a form asks of the shift it was opened on: what differs, and nothing when it was not
// touched.
export const askedOf = (shift: Form, form: Form): Partial<Form> => ({
  ...(form.workDate === shift.workDate ? {} : { workDate: form.workDate }),
  ...(form.expectedStart === shift.expectedStart
    ? {}
    : { expectedStart: form.expectedStart }),
  ...(form.expectedEnd === shift.expectedEnd ? {} : { expectedEnd: form.expectedEnd }),
  ...(form.worker.id === shift.worker.id ? {} : { worker: form.worker }),
  ...(form.job.id === shift.job.id ? {} : { job: form.job }),
});

// What an edit and a removal send: each says what it saw.
export const updateOf = ({ shift, to }: Edit) => {
  const { workDate, expectedStart, expectedEnd } = { ...shift, ...to };
  return {
    shiftId: shift.id,
    workDate,
    expectedStart,
    expectedEnd,
    // Named only when they change: the server then holds them to a new shift's rules.
    userId: to.worker?.id,
    jobId: to.job?.id,
    seen: planOf(shift),
  };
};
export type Removal = { shiftId: string; seen: ShiftPlan };
export const removalOf = (shift: WeekShift): Removal => ({
  shiftId: shift.id,
  seen: planOf(shift),
});

// What the office did, in its own words: a shift on another day was moved; the same day
// at other hours was changed.
export const said = (change: Change): "moved" | "changed" | "removed" | "restored" =>
  change.kind === "update"
    ? change.to.workDate !== undefined
      ? "moved"
      : "changed"
    : change.kind === "remove"
      ? "removed"
      : "restored";

// The week as it reads once the change is made. A shift given a day of another week leaves
// this one, and comes back into it when Undo gives it the day it had.
export function applied(week: Week, change: Change): Week {
  switch (change.kind) {
    case "update": {
      const { shift, to } = change;
      const comes =
        to.workDate !== undefined && !week.shifts.some((s) => s.id === shift.id);
      return {
        ...week,
        shifts: [...week.shifts, ...(comes ? [shift] : [])]
          .map((s) => (s.id === shift.id ? { ...s, ...to } : s))
          .filter((s) => week.days.includes(s.workDate)),
      };
    }
    case "remove":
      return { ...week, shifts: week.shifts.filter((s) => s.id !== change.shift.id) };
    case "restore":
      return week.shifts.some((s) => s.id === change.shift.id)
        ? week
        : { ...week, shifts: [...week.shifts, change.shift] };
  }
}

// The change that undoes one.
export function inverse(change: Change): Change {
  switch (change.kind) {
    case "update": {
      const left = { ...change.shift, ...change.to };
      return { kind: "update", shift: left, to: askedOf(left, change.shift) };
    }
    case "remove":
      return { kind: "restore", shift: change.shift };
    case "restore":
      return { kind: "remove", shift: change.shift };
  }
}

// The panel of a change that was not made, opened again: what was chosen, over the shift as
// it is stored where the answer says so. From then on that is the shift it was opened on:
// saved once more, it goes over what the panel shows. `conflicts` are the fields somebody
// else changed too.
export type Reopened = {
  shift: WeekShift;
  form: Form;
  conflicts: (keyof ShiftPlan)[];
};
export function reopened(change: Change, stored?: Stored): Reopened {
  const shift = { ...change.shift, ...stored };
  if (change.kind !== "update") return { shift, form: shift, conflicts: [] };
  const { conflicts } = editedShift(
    planOf(change.shift),
    planOf({ ...change.shift, ...change.to }),
    planOf(shift),
  );
  return { shift, form: { ...shift, ...change.to }, conflicts };
}

// One week in the query cache.
export type WeekCache = {
  read(): Week | undefined;
  write(week: Week | undefined): void;
  // Stops a fetch in flight from landing over what was just drawn.
  hold(): Promise<unknown>;
  // Asks the server for the week as it now stands.
  refresh(): Promise<unknown>;
};

export type Outcome<A> =
  | { outcome: "done"; answer: A }
  // The server said no: its answer carries the code.
  | { outcome: "refused"; answer: A }
  // No answer came, for the reason the call threw.
  | { outcome: "failed"; error: unknown };

// Draws the change, sends it, and puts its shift back as it was unless the server took it.
// The others stay as they are by then: an answer can be waited for while more is changed.
export async function attempt<A extends { result: string }>(
  cache: WeekCache,
  change: Change,
  send: () => Promise<A>,
): Promise<Outcome<A>> {
  await cache.hold();
  const before = cache.read();
  if (before !== undefined) cache.write(applied(before, change));
  const putBack = () => {
    const now = cache.read();
    if (before === undefined || now === undefined) return;
    const own = (s: WeekShift) => s.id === change.shift.id;
    cache.write({
      ...now,
      shifts: [...before.shifts.filter(own), ...now.shifts.filter((s) => !own(s))],
    });
  };
  let answer: A;
  try {
    answer = await send();
  } catch (error) {
    putBack();
    void cache.refresh();
    return { outcome: "failed", error };
  }
  if (answer.result === "rejected") {
    putBack();
    void cache.refresh();
    return { outcome: "refused", answer };
  }
  void cache.refresh();
  return { outcome: "done", answer };
}

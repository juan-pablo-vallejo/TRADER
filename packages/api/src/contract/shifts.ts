// An edit of a shift made on a copy of it that may no longer be the newest, field by field.
// One rule for the server, which writes by it, and for both forms, which show by it: after a
// refusal the form holds exactly what its next Save writes. Pure. Part of the client-safe
// contract.

// What a shift plans: whom, where, which day ("YYYY-MM-DD") and from when to when ("HH:MM").
export type ShiftPlan = {
  userId: string;
  jobId: string;
  workDate: string;
  expectedStart: string;
  expectedEnd: string;
};

const FIELDS = [
  "userId",
  "jobId",
  "workDate",
  "expectedStart",
  "expectedEnd",
] as const satisfies readonly (keyof ShiftPlan)[];

// The plan of a shift as a week lists it.
export const planOf = (shift: {
  worker: { id: string };
  job: { id: string };
  workDate: string;
  expectedStart: string;
  expectedEnd: string;
}): ShiftPlan => ({
  userId: shift.worker.id,
  jobId: shift.job.id,
  workDate: shift.workDate,
  expectedStart: shift.expectedStart,
  expectedEnd: shift.expectedEnd,
});

export const samePlan = (a: ShiftPlan, b: ShiftPlan): boolean =>
  FIELDS.every((field) => a[field] === b[field]);

// `seen` is the shift as the edit was opened on it, `asked` what its form holds, and
// `stored` the shift as it is now. `plan` is what the edit comes to: a field it changed is as
// asked, and every other is as stored, whoever changed it. `conflicts` are the fields it
// changed that somebody else has changed since, to something else.
export function editedShift(
  seen: ShiftPlan,
  asked: ShiftPlan,
  stored: ShiftPlan,
): { plan: ShiftPlan; conflicts: (keyof ShiftPlan)[] } {
  const plan = { ...stored };
  const conflicts: (keyof ShiftPlan)[] = [];
  for (const field of FIELDS) {
    if (asked[field] === seen[field]) continue;
    plan[field] = asked[field];
    if (stored[field] !== seen[field] && stored[field] !== asked[field]) {
      conflicts.push(field);
    }
  }
  return { plan, conflicts };
}

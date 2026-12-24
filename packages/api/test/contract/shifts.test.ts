// An edit made on a copy of a shift that is no longer the newest, field by field: the rule
// shift.update writes by and both forms show by.
import { describe, expect, it } from "vitest";

import { editedShift, type ShiftPlan } from "../../src/contract";

const seen: ShiftPlan = {
  userId: "ana",
  jobId: "elm",
  workDate: "2026-11-16",
  expectedStart: "07:00",
  expectedEnd: "15:30",
};

describe("editedShift", () => {
  it("is what was asked where nobody else changed the shift", () => {
    const asked = { ...seen, workDate: "2026-11-23", expectedEnd: "14:00" };
    expect(editedShift(seen, asked, seen)).toEqual({ plan: asked, conflicts: [] });
  });

  it("keeps what somebody else changed in every field the edit leaves alone", () => {
    const stored = { ...seen, userId: "luis", expectedStart: "08:00" };
    expect(editedShift(seen, { ...seen, jobId: "bay" }, stored)).toEqual({
      plan: { ...stored, jobId: "bay" },
      conflicts: [],
    });
    expect(editedShift(seen, seen, stored)).toEqual({ plan: stored, conflicts: [] });
  });

  it("names each field both changed, keeping what was asked there", () => {
    const stored = { ...seen, workDate: "2026-11-17", expectedEnd: "12:00" };
    const asked = { ...seen, workDate: "2026-11-18", expectedEnd: "14:00" };
    expect(editedShift(seen, asked, stored)).toEqual({
      plan: asked,
      conflicts: ["workDate", "expectedEnd"],
    });
  });

  it("has no conflict in a field both changed to the same, nor once the stored one is seen", () => {
    const stored = { ...seen, expectedEnd: "12:00" };
    expect(editedShift(seen, stored, stored)).toEqual({ plan: stored, conflicts: [] });
    const asked = { ...stored, expectedEnd: "14:00" };
    expect(editedShift(stored, asked, stored)).toEqual({ plan: asked, conflicts: [] });
  });
});

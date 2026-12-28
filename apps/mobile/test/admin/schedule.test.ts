// Schedule on the admin's phone: the week's days, a day's shifts, the job a new shift is
// offered, its hours, ending a started shift early, and a removed shift planned again.
import { describe, expect, it, vi } from "vitest";

// React Native's own module does not load in a test; the strip's classes need none of it.
vi.mock("react-native", () => ({ useWindowDimensions: () => ({}) }));

import {
  carriedOn,
  editOf,
  editProblem,
  endEarlyOffered,
  endEarlyProblem,
  filledIn,
  lacking,
  offeredJob,
  offeredShift,
  offeredTimes,
  removalOf,
  restoreOf,
  seenRefusal,
  sheetShift,
  shiftsOn,
  steppedEnd,
  storedNow,
  stripColumns,
  stripGap,
  weekDays,
  writeRefusal,
  type Week,
  type WeekShift,
} from "../../src/admin/schedule";
import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";

const ANA = "01900000-0000-7000-8000-000000000001";
const LUIS = "01900000-0000-7000-8000-000000000002";
const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";

let n = 0;
const shift = (
  who: { id: string; name: string },
  jobId: string,
  workDate: string,
  start: string,
  end: string,
  extra: Partial<WeekShift> = {},
): WeekShift => ({
  id: `01900000-0000-7000-8000-${String((n += 1)).padStart(12, "0")}`,
  workDate,
  expectedStart: start,
  expectedEnd: end,
  worker: { ...who, active: true },
  job: {
    id: jobId,
    name: jobId === J ? "Elm St" : "Oak Ave",
    status: "open",
    located: true,
  },
  mayClockIn: true,
  blockedBy: null,
  locked: false,
  copyId: null,
  ...extra,
});
const ana = { id: ANA, name: "Ana Ruiz" };
const luis = { id: LUIS, name: "Luis Herrera" };
const week = (weekStart: string, shifts: WeekShift[]): Week => ({
  weekStart,
  timezone: "America/New_York",
  days: weekDays(weekStart),
  shifts,
});

describe("the week", () => {
  it("is Monday to Sunday", () => {
    expect(weekDays("2026-12-14")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    // Across a month's end.
    expect(weekDays("2026-12-28").at(-1)).toBe("2027-01-03");
  });

  it("shows a day's shifts by start, then end, then name", () => {
    const w = week("2026-12-14", [
      shift(luis, J, "2026-12-15", "07:00", "15:30"),
      shift(ana, K, "2026-12-15", "07:00", "15:30"),
      shift(ana, J, "2026-12-15", "06:00", "07:00"),
      shift(ana, J, "2026-12-16", "05:00", "06:00"),
    ]);
    expect(
      shiftsOn(w, "2026-12-15").map((s) => [s.worker.name, s.expectedStart]),
    ).toEqual([
      ["Ana Ruiz", "06:00"],
      ["Ana Ruiz", "07:00"],
      ["Luis Herrera", "07:00"],
    ]);
    expect(shiftsOn(w, "2026-12-17")).toEqual([]);
  });
});

describe("the week's strip", () => {
  it("holds all seven days in a row only where each is a whole target", () => {
    // 16 pt of page on each side; seven 48 pt days need 336 pt between them.
    expect(stripColumns(390, 1)).toBe(7);
    expect(stripColumns(375, 1)).toBe(7);
    expect(stripColumns(360, 1)).toBe(4);
    expect(stripColumns(320, 1)).toBe(4);
  });

  it("goes to four a row at any larger text", () => {
    expect(stripColumns(430, 1.3)).toBe(4);
    expect(stripColumns(430, 1.8)).toBe(4);
    expect(stripColumns(320, 3)).toBe(4);
  });

  // The failure: the space between the days was left out of the sum, so from 375 to 414 pt,
  // most iPhones, Sunday stood past the page's edge, and nothing scrolls it into reach.
  it("ends its last day inside the page's edge on every phone", () => {
    for (const width of [320, 360, 375, 390, 393, 402, 414, 430, 440]) {
      for (const scale of [1, 1.3, 2, 3.1]) {
        const columns = stripColumns(width, scale);
        const row = columns * 48 + (columns - 1) * stripGap(width, scale);
        expect(row, `${width} pt, text ${scale}`).toBeLessThanOrEqual(width - 32);
      }
    }
    // Where there is room the days stand as far apart as anything else on the page; at the
    // largest text half as far, so a day's name has its room.
    expect(stripGap(430, 1)).toBe(8);
    expect(stripGap(360, 1)).toBe(8);
    expect(stripGap(360, 2)).toBe(4);
  });
});

describe("the job a new shift offers", () => {
  it("is offered only while that job is open", () => {
    expect(offeredJob(K, [J, K])).toBe(K);
    expect(offeredJob(K, [J])).toBeNull();
    expect(offeredJob(null, [J])).toBeNull();
  });
});

describe("the hours a new shift offers", () => {
  it("are the usual day on any other day", () => {
    expect(offeredTimes("2026-12-15", { day: "2026-12-14", minute: "10:10" })).toEqual({
      start: "07:00",
      end: "15:30",
    });
  });

  it("are Crew's today: from the next quarter hour", () => {
    expect(offeredTimes("2026-12-14", { day: "2026-12-14", minute: "10:10" })).toEqual({
      start: "10:15",
      end: "15:30",
    });
    expect(offeredTimes("2026-12-14", { day: "2026-12-14", minute: "16:00" })).toEqual({
      start: "16:00",
      end: "18:00",
    });
  });
});

describe("ending a started shift early", () => {
  const started = shift(ana, J, "2026-12-14", "07:00", "15:30", { locked: true });

  it("offers the time now while it is under way, else a quarter before its end", () => {
    expect(endEarlyOffered(started, { day: "2026-12-14", minute: "11:40" })).toBe(
      "11:40",
    );
    expect(endEarlyOffered(started, { day: "2026-12-14", minute: "16:00" })).toBe(
      "15:15",
    );
    expect(endEarlyOffered(started, { day: "2026-12-15", minute: "08:00" })).toBe(
      "15:15",
    );
  });

  it("refuses an end that is not earlier, or not after the start", () => {
    expect(endEarlyProblem(started, "15:30")).toBe("not_earlier");
    expect(endEarlyProblem(started, "16:00")).toBe("not_earlier");
    expect(endEarlyProblem(started, "07:00")).toBe("not_after_start");
    expect(endEarlyProblem(started, "12:00")).toBeNull();
  });
});

describe("a removed shift planned again", () => {
  it("is the same person, job, day and hours, under its own id", () => {
    const removed = shift(ana, K, "2026-12-16", "08:00", "12:00");
    expect(restoreOf(removed, () => "minted")).toEqual({
      userId: ANA,
      jobId: K,
      expectedStart: "08:00",
      expectedEnd: "12:00",
      days: [{ id: removed.id, workDate: "2026-12-16" }],
    });
  });

  it("takes a new id where its own is not one the server plans under", () => {
    const old = shift(ana, K, "2026-12-16", "08:00", "12:00", {
      id: "6f1c8a10-2b3d-4c5e-8f60-718293a4b5c6",
    });
    expect(restoreOf(old, () => "minted").days[0]!.id).toBe("minted");
  });
});

describe("a shift changed in its sheet", () => {
  const x = shift(ana, J, "2026-12-16", "08:00", "12:00");
  const kept = {
    workDate: "2026-12-16",
    expectedStart: "08:00",
    expectedEnd: "12:00",
    userId: ANA,
    jobId: J,
  };

  it("is no change when everything is as it was", () => {
    expect(editOf(x, kept).same).toBe(true);
  });

  it("is no change in a sheet not touched, whatever the week has read since it opened", () => {
    const newest = { ...x, expectedEnd: "14:00", worker: { ...luis, active: true } };
    const on = sheetShift(x, week("2026-12-14", [newest]));
    expect(editOf(on, kept).same).toBe(true);
    // Moved to another week, or removed: the sheet still works from what it opened on.
    expect(sheetShift(x, week("2026-12-14", []))).toBe(x);
    expect(sheetShift(x, null)).toBe(x);
  });

  it("is shown as it is now once someone has clocked in on it", () => {
    const started = { ...x, expectedEnd: "14:00", locked: true };
    expect(sheetShift(x, week("2026-12-14", [started]))).toBe(started);
  });

  it("names neither the person nor the job when only the day or the hours change", () => {
    const edit = editOf(x, { ...kept, workDate: "2026-12-17", expectedEnd: "13:00" });
    expect(edit.same).toBe(false);
    expect(edit.to).toMatchObject({
      shiftId: x.id,
      workDate: "2026-12-17",
      expectedStart: "08:00",
      expectedEnd: "13:00",
    });
    expect(edit.back).toMatchObject({
      shiftId: x.id,
      workDate: "2026-12-16",
      expectedStart: "08:00",
      expectedEnd: "12:00",
    });
    for (const write of [edit.to, edit.back]) {
      expect(write).not.toHaveProperty("userId");
      expect(write).not.toHaveProperty("jobId");
    }
  });

  it("says what it saw, and its Undo what it undoes", () => {
    const form = { ...kept, workDate: "2026-12-17", userId: LUIS };
    const edit = editOf(x, form);
    expect(edit.to.seen).toEqual(kept);
    expect(edit.back.seen).toEqual(form);
    expect(removalOf(x)).toEqual({ shiftId: x.id, seen: kept });
  });

  it("goes on over what somebody else stored, with what was chosen, and is then saved", () => {
    const form = { ...kept, expectedEnd: "13:00", userId: LUIS };
    const { locked: _l, copyId: _c, ...row } = x;
    const stored = { ...row, expectedStart: "09:00", expectedEnd: "11:00" };
    const on = carriedOn(x, form, stored);
    expect(on.shift).toEqual({ ...x, expectedStart: "09:00", expectedEnd: "11:00" });
    // Theirs where only they changed it; what was chosen where both did.
    expect(on.form).toEqual({ ...form, expectedStart: "09:00" });
    expect(on.conflicts).toEqual(["expectedEnd"]);
    const again = editOf(on.shift, on.form);
    expect(again.to).toEqual({
      shiftId: x.id,
      workDate: "2026-12-16",
      expectedStart: "09:00",
      expectedEnd: "13:00",
      userId: LUIS,
      seen: { ...kept, expectedStart: "09:00", expectedEnd: "11:00" },
    });
  });

  // The failure: the start chosen here and the end stored there crossed, every save was
  // refused as one that could not be told, and the end could not be moved past the start.
  it("says so when its start and the end stored meanwhile cross, and End steps past it", () => {
    const { locked: _l, copyId: _c, ...row } = x;
    const form = { ...kept, expectedStart: "11:30" };
    expect(editProblem(form)).toBeNull();
    const on = carriedOn(x, form, { ...row, expectedEnd: "11:00" });
    expect(on.conflicts).toEqual([]);
    expect(on.form).toEqual({ ...kept, expectedStart: "11:30", expectedEnd: "11:00" });
    expect(editProblem(on.form)).toBe("not_after_start");
    expect(editProblem({ ...form, expectedEnd: "11:30" })).toBe("not_after_start");
    let end = on.form.expectedEnd;
    for (const next of ["11:15", "11:30", "11:45"]) {
      end = steppedEnd("11:30", end, next);
      expect(end).toBe(next);
    }
    // From there never back to the start, and never over midnight.
    expect(steppedEnd("11:30", "11:45", "11:30")).toBe("11:45");
    expect(steppedEnd("11:30", "23:45", "00:00")).toBe("23:45");
  });

  it("names the person and the job that change, and Undo names the ones it had", () => {
    const edit = editOf(x, { ...kept, userId: LUIS, jobId: K });
    expect(edit.same).toBe(false);
    expect(edit.to).toMatchObject({ shiftId: x.id, ...kept, userId: LUIS, jobId: K });
    expect(edit.back).toMatchObject({ shiftId: x.id, ...kept });
    // One of the two alone.
    const person = editOf(x, { ...kept, userId: LUIS });
    expect(person.to).toHaveProperty("userId", LUIS);
    expect(person.to).not.toHaveProperty("jobId");
    expect(person.back).not.toHaveProperty("jobId");
    expect(person.back).toHaveProperty("userId", ANA);
  });
});

// The failure: "changed to 9:00 AM – 11:44 AM" over a row that ended at 2:00 PM. The end was
// somebody else's, stored while the sheet stood open.
describe("a shift saved in its sheet", () => {
  const x = shift(ana, J, "2026-12-26", "08:00", "11:44");
  const stored = { ...x, expectedStart: "09:00", expectedEnd: "14:00" };

  it("is said with the hours the office holds, once the week is read again", () => {
    const again = { value: week("2026-12-21", [stored]), stale: false };
    expect(storedNow(again, x.id)).toBe(stored);
  });

  it("is said without any until then, and where it is in this week no more", () => {
    const before = week("2026-12-21", [x]);
    expect(storedNow({ value: before, stale: true }, x.id)).toBeNull();
    expect(storedNow({ value: null, stale: false }, x.id)).toBeNull();
    expect(storedNow({ value: week("2026-12-21", []), stale: false }, x.id)).toBeNull();
    expect(en.schedule.did.edited("Ana Ruiz")).toBe("Ana Ruiz's shift changed.");
    expect(es.schedule.did.edited("Ana Ruiz")).toBe("El turno de Ana Ruiz cambió.");
  });
});

describe("a schedule write's refusal", () => {
  it("is the server's own code, in the tab's words", () => {
    expect(writeRefusal({ result: "updated" })).toBeNull();
    expect(writeRefusal({ result: "unchanged" })).toBeNull();
    expect(writeRefusal({ result: "rejected", code: "locked" })).toBe("locked");
    expect(writeRefusal({ result: "rejected", code: "stale" })).toBe("stale");
    expect(writeRefusal({ result: "rejected", code: "not_earlier" })).toBe("not_earlier");
    expect(writeRefusal({ result: "rejected", code: "user_admin" })).toBe("user_admin");
    expect(writeRefusal({ result: "rejected", code: "schedule" })).toBe("schedule");
    // A shift someone clocked in on that day: not Crew's move's sentence.
    expect(writeRefusal({ result: "rejected", code: "started" })).toBe("clocked");
    // The id taken meanwhile: the week changed, read it again.
    expect(writeRefusal({ result: "rejected", code: "id_conflict" })).toBe("stale");
    expect(writeRefusal({ result: "rejected", code: "new_code" })).toBe("failed");
  });

  it("tells somebody else's change from their removal, in a write that says what it saw", () => {
    const stored = { id: "one" };
    expect(seenRefusal({ result: "updated" })).toBeNull();
    expect(seenRefusal({ result: "rejected", code: "stale", stored })).toBe("changed");
    expect(seenRefusal({ result: "rejected", code: "stale" })).toBe("gone");
    expect(seenRefusal({ result: "rejected", code: "locked" })).toBe("locked");
    expect(seenRefusal({ result: "rejected", code: "started" })).toBe("clocked");
  });

  it("with no answer claims nothing: it may have been made, and a try again is safe", () => {
    const { unknown, failed } = en.crew.refusal;
    expect(unknown).toMatch(/could not tell.*safe/);
    expect(es.crew.refusal.unknown).toMatch(/No pudimos saber.*seguro/);
    for (const words of [unknown, es.crew.refusal.unknown])
      expect(words).not.toMatch(/nothing|did not|no se (guardó|cambió|pudo)/i);
    expect(unknown).not.toBe(failed);
  });

  it("reads a planned day's own answer", () => {
    const id = "01900000-0000-7000-8000-000000000099";
    expect(
      writeRefusal({
        result: "planned",
        days: [{ id, workDate: "2026-12-14", result: "created" }],
      }),
    ).toBeNull();
    expect(
      writeRefusal({
        result: "planned",
        days: [{ id, workDate: "2026-12-14", result: "duplicate" }],
      }),
    ).toBeNull();
    expect(
      writeRefusal({
        result: "planned",
        days: [{ id, workDate: "2026-12-14", result: "rejected", code: "schedule" }],
      }),
    ).toBe("schedule");
    expect(writeRefusal({ result: "planned", days: [] })).toBe("failed");
  });
});

describe("a new shift with something still to choose", () => {
  const says = (personId: string | null, jobId: string | null) => {
    const lacks = lacking(personId, jobId);
    return lacks === null ? null : [en.crew.form[lacks], es.crew.form[lacks]];
  };

  it("is told what it lacks: a person, a job, or both", () => {
    expect(says(null, null)).toEqual([
      "Choose a person and a job.",
      "Elige una persona y una obra.",
    ]);
    expect(says(null, J)).toEqual(["Choose a person.", "Elige una persona."]);
    expect(says(ANA, null)).toEqual(["Choose a job.", "Elige una obra."]);
    expect(says(ANA, J)).toBeNull();
  });
});

describe("what a new shift opens with", () => {
  const before = week("2026-12-07", [shift(ana, K, "2026-12-11", "06:30", "14:00")]);
  const NOW = { day: "2026-12-14", minute: "05:00" };

  it("is the job and the hours of the person's latest shift, and says they were filled", () => {
    expect(offeredShift([before], ANA, [J, K], "2026-12-15", NOW)).toEqual({
      jobId: K,
      start: "06:30",
      end: "14:00",
      filled: true,
    });
  });

  it("keeps the hours and leaves the job to choose once that job is no longer open", () => {
    expect(offeredShift([before], ANA, [J], "2026-12-15", NOW)).toEqual({
      jobId: null,
      start: "06:30",
      end: "14:00",
      filled: true,
    });
  });

  // The failure: "Their last job and hours are filled in." over a list with no job chosen.
  it("says what of it was filled in, and nothing of what was set by hand", () => {
    const said = (jobId: string | null, job: boolean, hours: boolean) => {
      const which = filledIn({ jobId }, { job, hours });
      return which === null ? null : en.crew.form[which];
    };
    expect(said(K, false, false)).toBe("Their last job and hours are filled in.");
    expect(said(null, false, false)).toBe("Their last hours are filled in.");
    expect(said(K, true, false)).toBe("Their last hours are filled in.");
    expect(said(K, false, true)).toBe("Their last job is filled in.");
    expect(said(null, false, true)).toBeNull();
    expect(said(K, true, true)).toBeNull();
  });

  it("is the usual day with no job for a person with no shift kept, or nobody chosen", () => {
    const usual = { jobId: null, start: "07:00", end: "15:30", filled: false };
    expect(offeredShift([before], LUIS, [J, K], "2026-12-15", NOW)).toEqual(usual);
    expect(offeredShift([before], null, [J, K], "2026-12-15", NOW)).toEqual(usual);
  });

  it("starts from now today, once the last shift's start has passed", () => {
    expect(
      offeredShift([before], ANA, [K], "2026-12-14", {
        day: "2026-12-14",
        minute: "10:10",
      }),
    ).toMatchObject({ start: "10:15", end: "14:00", filled: true });
  });
});

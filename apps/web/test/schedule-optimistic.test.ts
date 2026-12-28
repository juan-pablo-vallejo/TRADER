// Schedule edits that show at once (optimistic.ts), against a real query cache: a move, an
// edit and a removal are each drawn before the server answers, and each is put back
// exactly as it was when the answer is a refusal or never comes. Undo is the opposite
// change, and a removed shift comes back under its own id. Each is worked out from the
// shift as its panel was opened on it, so none goes over what somebody else changed since.
import { addDays, planOf } from "@trader/api/contract";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import {
  applied,
  askedOf,
  attempt,
  inverse,
  removalOf,
  reopened,
  said,
  updateOf,
  type Change,
  type WeekCache,
} from "../src/app/(office)/schedule/optimistic";
import type { Week, WeekShift } from "../src/app/(office)/schedule/schedule-view";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const shift = (n: number, workDate: string, start: string, end: string): WeekShift => ({
  id: id(100 + n),
  workDate,
  expectedStart: start,
  expectedEnd: end,
  worker: { id: id(1), name: "Ana", active: true },
  job: { id: id(11), name: "Kitchen", status: "open", located: true },
  mayClockIn: true,
  blockedBy: null,
  locked: false,
  copyId: null,
});
const MONDAY = shift(1, "2026-11-16", "08:00", "16:00");
const TUESDAY = shift(2, "2026-11-17", "08:00", "12:00");
const PAT = { id: id(2), name: "Pat", active: true };
const PORCH = { id: id(12), name: "Porch", status: "open", located: false } as const;
const week = (shifts: WeekShift[]): Week =>
  ({
    weekStart: "2026-11-16",
    timezone: "America/New_York",
    days: Array.from({ length: 7 }, (_, i) => `2026-11-${16 + i}`),
    shifts,
  }) as Week;

const KEY = ["shift", "week", { weekStart: "2026-11-16" }];
function cached(start: Week) {
  const client = new QueryClient();
  client.setQueryData(KEY, start);
  const calls = { hold: 0, refresh: 0 };
  const cache: WeekCache = {
    read: () => client.getQueryData<Week>(KEY),
    write: (next) => client.setQueryData(KEY, next),
    hold: () => {
      calls.hold += 1;
      return client.cancelQueries({ queryKey: KEY });
    },
    refresh: () => {
      calls.refresh += 1;
      return Promise.resolve();
    },
  };
  return { cache, calls, now: () => client.getQueryData<Week>(KEY)! };
}
// An answer the test gives when it chooses, so the cache is read while the send is out.
function pending<A>() {
  let answer!: (a: A) => void;
  let fail!: (e: Error) => void;
  const promise = new Promise<A>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { promise, answer, fail };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const byId = (w: Week) => [...w.shifts].sort((a, b) => (a.id < b.id ? -1 : 1));

const CHANGES: [string, Change, (w: Week) => void][] = [
  [
    "a move",
    { kind: "update", shift: MONDAY, to: { workDate: "2026-11-19" } },
    (w) => expect(w.shifts.find((s) => s.id === MONDAY.id)?.workDate).toBe("2026-11-19"),
  ],
  [
    "an edit",
    {
      kind: "update",
      shift: MONDAY,
      to: { expectedStart: "09:30", expectedEnd: "17:00" },
    },
    (w) =>
      expect(w.shifts.find((s) => s.id === MONDAY.id)).toMatchObject({
        workDate: "2026-11-16",
        expectedStart: "09:30",
        expectedEnd: "17:00",
      }),
  ],
  [
    "a removal",
    { kind: "remove", shift: MONDAY },
    (w) => expect(w.shifts.map((s) => s.id)).toEqual([TUESDAY.id]),
  ],
];

describe("a schedule change shown at once", () => {
  for (const [name, change, shown] of CHANGES) {
    it(`${name}: drawn before the answer, and put back when the server refuses`, async () => {
      const before = week([MONDAY, TUESDAY]);
      const { cache, calls, now } = cached(before);
      const server = pending<{ result: string; code?: string }>();
      const result = attempt(cache, change, () => server.promise);
      await settled();
      // Shown, with nothing answered yet; a fetch in flight was held off first.
      expect(calls.hold).toBe(1);
      shown(now());
      expect(now()).not.toEqual(before);

      server.answer({ result: "rejected", code: "locked" });
      // The answer comes back for the screen to say why, from its own code.
      expect(await result).toEqual({
        outcome: "refused",
        answer: { result: "rejected", code: "locked" },
      });
      // The cache is restored: the week as it was, shift for shift.
      expect(now()).toEqual(before);
      expect(calls.refresh).toBe(1);
    });

    it(`${name}: put back when no answer comes`, async () => {
      const before = week([MONDAY, TUESDAY]);
      const { cache, now } = cached(before);
      const server = pending<{ result: string }>();
      const result = attempt(cache, change, () => server.promise);
      await settled();
      shown(now());
      const error = new Error("network");
      server.fail(error);
      // With what the call threw, for the screen to say why.
      expect(await result).toEqual({ outcome: "failed", error });
      expect(now()).toEqual(before);
    });

    it(`${name}: stays when the server takes it, and Undo is the opposite change`, async () => {
      const before = week([MONDAY, TUESDAY]);
      const { cache, calls, now } = cached(before);
      const taken = change.kind === "remove" ? "removed" : "updated";
      expect(
        await attempt(cache, change, () => Promise.resolve({ result: taken })),
      ).toEqual({
        outcome: "done",
        answer: { result: taken },
      });
      shown(now());
      expect(calls.refresh).toBe(1);

      const back = inverse(change);
      await attempt(cache, back, () => Promise.resolve({ result: "updated" }));
      expect(byId(now())).toEqual(byId(before));
      // And an Undo the server refuses leaves the change standing, as the server has it.
      const again = cached(applied(before, change));
      const standing = again.now();
      expect(
        await attempt(again.cache, back, () =>
          Promise.resolve({ result: "rejected", code: "stale" }),
        ),
      ).toMatchObject({ outcome: "refused" });
      expect(again.now()).toEqual(standing);
    });
  }

  it("puts back its own shift alone, where another was moved while its answer was awaited", async () => {
    for (const [, change] of CHANGES) {
      const { cache, now } = cached(week([MONDAY, TUESDAY]));
      const server = pending<{ result: string }>();
      const waiting = attempt(cache, change, () => server.promise);
      await settled();
      const to = { workDate: "2026-11-18" };
      await attempt(cache, { kind: "update", shift: TUESDAY, to }, () =>
        Promise.resolve({ result: "updated" }),
      );
      server.fail(new Error("given up"));
      expect(await waiting).toMatchObject({ outcome: "failed" });
      expect(byId(now())).toEqual([MONDAY, { ...TUESDAY, ...to }]);
    }
    // The Undo of a move to another week, given up: the shift is still not on this one.
    const away: Change = {
      kind: "update",
      shift: MONDAY,
      to: { workDate: "2026-11-24" },
    };
    const { cache, now } = cached(applied(week([MONDAY, TUESDAY]), away));
    await attempt(cache, inverse(away), () => Promise.reject(new Error("given up")));
    expect(now().shifts).toEqual([TUESDAY]);
  });

  it("brings a removed shift back as itself, and never twice", () => {
    const back = inverse({ kind: "remove", shift: MONDAY });
    expect(back).toEqual({ kind: "restore", shift: MONDAY });
    const restored = applied(week([TUESDAY]), back);
    expect(restored.shifts.map((s) => s.id)).toEqual([TUESDAY.id, MONDAY.id]);
    expect(applied(restored, back)).toBe(restored);
  });

  it("touches no other shift, and names what was done", () => {
    const [, move] = CHANGES[0]!;
    const [, edit] = CHANGES[1]!;
    const moved = applied(week([MONDAY, TUESDAY]), move);
    expect(moved.shifts.find((s) => s.id === TUESDAY.id)).toBe(TUESDAY);
    expect(said(move)).toBe("moved");
    expect(said(edit)).toBe("changed");
    expect(said({ kind: "remove", shift: MONDAY })).toBe("removed");
  });

  it("gives a shift to another person and job, and Undo gives it back", () => {
    const give: Change = {
      kind: "update",
      shift: MONDAY,
      to: { worker: PAT, job: PORCH },
    };
    const after = applied(week([MONDAY, TUESDAY]), give);
    expect(after.shifts[0]).toEqual({ ...MONDAY, worker: PAT, job: PORCH });
    expect(after.shifts[1]).toEqual(TUESDAY);
    const back = inverse(give);
    expect(back).toMatchObject({ to: { worker: MONDAY.worker, job: MONDAY.job } });
    expect(applied(after, back)).toEqual(week([MONDAY, TUESDAY]));
    // A move alone names nothing else, there and back.
    const [, move] = CHANGES[0]!;
    expect(inverse(move)).toHaveProperty("to", { workDate: MONDAY.workDate });
  });

  it("takes a shift moved to another week off this one, and its Undo puts it back", () => {
    const away: Change = {
      kind: "update",
      shift: MONDAY,
      to: { workDate: "2026-11-24", expectedEnd: "15:00" },
    };
    const left = applied(week([MONDAY, TUESDAY]), away);
    expect(left.shifts).toEqual([TUESDAY]);
    expect(said(away)).toBe("moved");
    const back = applied(left, inverse(away));
    expect(back.shifts).toHaveLength(2);
    expect(back.shifts).toContainEqual(MONDAY);
    // Seen from the week it goes to, it comes in, and its Undo takes it out.
    const there = { ...week([]), days: week([]).days.map((day) => addDays(day, 7)) };
    const arrived = applied(there, away);
    expect(arrived.shifts).toEqual([
      { ...MONDAY, workDate: "2026-11-24", expectedEnd: "15:00" },
    ]);
    expect(applied(arrived, inverse(away)).shifts).toEqual([]);
  });

  it("asks only for what its form changed, and for nothing when it was not touched", () => {
    expect(askedOf(MONDAY, { ...MONDAY })).toEqual({});
    expect(askedOf(MONDAY, { ...MONDAY, expectedEnd: "16:30" })).toEqual({
      expectedEnd: "16:30",
    });
    expect(askedOf(MONDAY, { ...TUESDAY, worker: PAT, job: PORCH })).toEqual({
      workDate: "2026-11-17",
      expectedEnd: "12:00",
      worker: PAT,
      job: PORCH,
    });
  });

  it("keeps what somebody else changed since its panel opened, field by field", () => {
    const theirs = { ...MONDAY, job: PORCH, expectedEnd: "15:00" };
    const mine: Change = {
      kind: "update",
      shift: MONDAY,
      to: { expectedStart: "09:00" },
    };
    const drawn = applied(week([theirs, TUESDAY]), mine);
    expect(drawn.shifts[0]).toEqual({ ...theirs, expectedStart: "09:00" });
    expect(applied(drawn, inverse(mine)).shifts[0]).toEqual(theirs);
  });

  it("says what it saw, and its Undo what it undoes", () => {
    const mine: Change = {
      kind: "update",
      shift: MONDAY,
      to: { worker: PAT, expectedEnd: "15:00" },
    };
    const day = { shiftId: MONDAY.id, workDate: "2026-11-16", expectedStart: "08:00" };
    expect(updateOf(mine)).toEqual({
      ...day,
      expectedEnd: "15:00",
      userId: PAT.id,
      jobId: undefined,
      seen: planOf(MONDAY),
    });
    const back = inverse(mine);
    if (back.kind !== "update") throw new Error("an edit is undone by an edit");
    expect(updateOf(back)).toEqual({
      ...day,
      expectedEnd: "16:00",
      userId: MONDAY.worker.id,
      jobId: undefined,
      seen: { ...planOf(MONDAY), userId: PAT.id, expectedEnd: "15:00" },
    });
    expect(removalOf(MONDAY)).toEqual({ shiftId: MONDAY.id, seen: planOf(MONDAY) });
  });

  it("comes back with what was chosen over the shift as it is stored, the fields in conflict named", () => {
    const give: Change = {
      kind: "update",
      shift: MONDAY,
      to: { worker: PAT, expectedEnd: "17:00" },
    };
    const stored = { ...MONDAY, expectedStart: "09:00", expectedEnd: "14:00" };
    const again = reopened(give, stored);
    expect(again).toEqual({
      shift: stored,
      form: { ...stored, worker: PAT, expectedEnd: "17:00" },
      conflicts: ["expectedEnd"],
    });
    // Saved again, it changes the same two fields, and over what it showed.
    const next = askedOf(again.shift, again.form);
    expect(next).toEqual(give.to);
    expect(updateOf({ kind: "update", shift: again.shift, to: next }).seen).toEqual(
      planOf(stored),
    );
    // An answer that says nothing of what is stored leaves the shift as it was seen.
    expect(reopened(give)).toEqual({
      shift: MONDAY,
      form: { ...MONDAY, worker: PAT, expectedEnd: "17:00" },
      conflicts: [],
    });
    // A removal chose nothing: its panel shows the shift.
    expect(reopened({ kind: "remove", shift: MONDAY }, stored)).toEqual({
      shift: stored,
      form: stored,
      conflicts: [],
    });
  });

  it("sends even when the week is not in the cache, and draws nothing", async () => {
    const client = new QueryClient();
    const cache: WeekCache = {
      read: () => client.getQueryData<Week>(KEY),
      write: (next) => client.setQueryData(KEY, next),
      hold: () => Promise.resolve(),
      refresh: () => Promise.resolve(),
    };
    const [, move] = CHANGES[0]!;
    expect(
      await attempt(cache, move, () =>
        Promise.resolve({ result: "rejected", code: "stale" }),
      ),
    ).toMatchObject({ outcome: "refused" });
    expect(client.getQueryData(KEY)).toBeUndefined();
  });
});

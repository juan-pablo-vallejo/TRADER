// The weekly schedule's writers: shift.create, update and remove — an admin
// schedules any active person of the company on any job of the company that is not
// archived, whatever their role; the day and the times kept as written; ids the browser's,
// a resend `duplicate`; an overlap refused, a day that would not resolve refused with its
// issues; a locked shift and what authorized its clock-in left alone; admin only, a job or a
// person of another company one FORBIDDEN. Every call runs in a rolled-back transaction
// (helpers, "Rolled-back calls"). The
// rules themselves are eligibility.test.ts's, the reads list.test.ts's, what a shift does
// not change about labor authority.test.ts's, and real commits against each other
// shift-commit.test.ts's.
import { shifts, users, entries } from "@trader/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { planOf } from "../../src/contract";
import type { Tx } from "../../src/core/context";
import {
  appCallerIn,
  becomeApp,
  boundIn,
  type WorkDay,
  workDayIn,
  eventIn,
  outcome,
  ownerDb,
  rolledBack,
  uuidv7,
} from "../helpers";

const owner = ownerDb();
afterAll(async () => {
  await owner.$client.end();
});

const WEEK = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
const HOURS = { expectedStart: "07:00", expectedEnd: "15:30" };

// A working day (workers w1 and w2; jobs J and K) with an admin, and a second
// company's day beside it. Fixtures are the owner's; from here the transaction is trader_app.
async function office(tx: Tx) {
  const day = await workDayIn(tx);
  const other = await workDayIn(tx);
  const admin = await boundIn(tx, day.companyId, "admin");
  const worker = await boundIn(tx, day.companyId, "worker");
  const gone = await boundIn(tx, day.companyId, "worker", { deactivated: true });
  await becomeApp(tx);
  const as = (who: unknown) => appCallerIn(tx, who).shift;
  return { day, other, admin, worker, gone, as, plan: as(admin.who) };
}

const plansOf = (tx: Tx, companyId: string) =>
  tx
    .select({
      id: shifts.id,
      userId: shifts.userId,
      jobId: shifts.jobId,
      workDate: shifts.workDate,
      expectedStart: shifts.expectedStart,
      expectedEnd: shifts.expectedEnd,
    })
    .from(shifts)
    .where(eq(shifts.companyId, companyId))
    .orderBy(asc(shifts.workDate), asc(shifts.id));

// What the browser sends for a set of days: an id of its own for each.
const on = (...dates: string[]) => dates.map((workDate) => ({ id: uuidv7(), workDate }));
const created = (days: { id: string; workDate: string }[]) => ({
  result: "planned",
  days: days.map((d) => ({ id: d.id, workDate: d.workDate, result: "created" })),
});

const MON = "2026-11-16";
const TUE = "2026-11-17";
const WED = "2026-11-18";

// One shift of w1 on J on Monday, and its id.
async function shift(
  plan: Awaited<ReturnType<typeof office>>["plan"],
  day: WorkDay,
  expectedStart: string,
  expectedEnd: string,
  over: { jobId?: string; workDate?: string } = {},
) {
  const id = uuidv7();
  const answer = await plan.create({
    userId: day.w1,
    jobId: over.jobId ?? day.J,
    expectedStart,
    expectedEnd,
    days: [{ id, workDate: over.workDate ?? MON }],
  });
  return { id, answer, day: answer.result === "planned" ? answer.days[0]! : undefined };
}

// A clock-in of w1 on `job` at `at` (an instant; New York is UTC-5 that week), and the shift
// locked by it — written as the owner, as push does where the schedule is enforced.
async function punched(tx: Tx, day: WorkDay, shiftId: string, at: string, job = day.J) {
  await tx.execute(sql`reset role`);
  const eventId = await eventIn(tx, day, {
    worker: day.w1,
    job,
    type: "started",
    client: at,
  });
  await tx.execute(sql`
    update shifts set locked_at = now(), locked_by_event_id = ${eventId}
    where id = ${shiftId}
  `);
  await becomeApp(tx);
}

describe("shift.create", () => {
  it("schedules a week for a worker in one call, the day and times as written", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const days = on(...WEEK);
      expect(await plan.create({ userId: day.w1, jobId: day.J, days, ...HOURS })).toEqual(
        created(days),
      );
      const rows = await plansOf(tx, day.companyId);
      expect(rows.map((r) => r.workDate)).toEqual(WEEK);
      expect(rows.map((r) => r.id).sort()).toEqual(days.map((d) => d.id).sort());
      for (const row of rows) {
        expect(row).toMatchObject({
          userId: day.w1,
          jobId: day.J,
          expectedStart: "07:00:00",
          expectedEnd: "15:30:00",
        });
      }
    });
  });

  it("schedules several workers on one job at once", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      for (const [userId, jobId] of [
        [day.w1, day.J],
        [day.w2, day.J],
        [day.userId, day.K],
      ] as const) {
        const days = on(MON);
        expect(await plan.create({ userId, jobId, days, ...HOURS })).toEqual(
          created(days),
        );
      }
      expect(await plansOf(tx, day.companyId)).toHaveLength(3);
    });
  });

  it("refuses a shift for an admin `user_admin`, the caller themself or another, and writes nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, admin, plan } = await office(tx);
      await tx.execute(sql`reset role`);
      const other = await boundIn(tx, day.companyId, "admin");
      await becomeApp(tx);
      for (const userId of [admin.id, other.id]) {
        expect(
          await plan.create({ userId, jobId: day.K, days: on(MON, TUE), ...HOURS }),
        ).toEqual({ result: "rejected", code: "user_admin" });
      }
      expect(await plansOf(tx, day.companyId)).toHaveLength(0);
    });
  });

  it("refuses changing or ending early a shift whose person is now an admin; removing it is allowed", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const [mon, tue] = on(MON, TUE);
      expect(
        await plan.create({ userId: day.w1, jobId: day.J, days: [mon!, tue!], ...HOURS }),
      ).toEqual(created([mon!, tue!]));
      // w1 made an admin past setRole, which would have removed them: a shift left from before.
      await tx.execute(sql`reset role`);
      await tx.update(users).set({ role: "admin" }).where(eq(users.id, day.w1));
      await becomeApp(tx);
      const admin = { result: "rejected", code: "user_admin" };
      expect(
        await plan.update({
          shiftId: mon!.id,
          workDate: MON,
          expectedStart: "08:00",
          expectedEnd: "15:30",
        }),
      ).toEqual(admin);
      expect(await plan.update({ shiftId: mon!.id, workDate: WED, ...HOURS })).toEqual(
        admin,
      );
      expect(await plan.endEarly({ shiftId: mon!.id, expectedEnd: "12:00" })).toEqual(
        admin,
      );
      expect(await plan.remove({ shiftId: tue!.id })).toEqual({ result: "removed" });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        {
          id: mon!.id,
          workDate: MON,
          expectedStart: "07:00:00",
          expectedEnd: "15:30:00",
        },
      ]);
    });
  });

  it("takes one job twice in a day, and shifts that touch", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      expect((await shift(plan, day, "07:00", "11:00")).day?.result).toBe("created");
      // Touching: the first ends as the second starts.
      expect((await shift(plan, day, "11:00", "15:00")).day?.result).toBe("created");
      expect(
        (await shift(plan, day, "16:00", "18:00", { jobId: day.K })).day?.result,
      ).toBe("created");
      expect(await plansOf(tx, day.companyId)).toHaveLength(3);
    });
  });

  it("answers a resend `duplicate`, and the same id with other contents `id_conflict`", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const days = on(...WEEK.slice(0, 3));
      const first = { userId: day.w1, jobId: day.J, days, ...HOURS };
      await plan.create(first);
      expect(await plan.create(first)).toEqual({
        result: "planned",
        days: days.map((d) => ({ ...d, result: "duplicate" })),
      });
      // The week sent again with two more days: three are the shifts they were.
      const more = [...days, ...on(...WEEK.slice(3))];
      const again = await plan.create({ ...first, days: more });
      expect(again.result === "planned" && again.days.map((d) => d.result)).toEqual([
        "duplicate",
        "duplicate",
        "duplicate",
        "created",
        "created",
      ]);
      // The id of Monday's shift, for other hours, another day, another job, another person.
      for (const other of [
        { ...first, expectedEnd: "16:00", days: [days[0]!] },
        { ...first, days: [{ id: days[0]!.id, workDate: "2026-11-30" }] },
        { ...first, jobId: day.K, days: [days[0]!] },
        { ...first, userId: day.w2, days: [days[0]!] },
      ]) {
        const answer = await plan.create(other);
        expect(answer).toMatchObject({
          result: "planned",
          days: [{ result: "rejected", code: "id_conflict" }],
        });
      }
      expect(await plansOf(tx, day.companyId)).toHaveLength(5);
    });
  });

  it("refuses the same shift twice under another id", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const first = await shift(plan, day, "07:00", "15:30");
      const again = await shift(plan, day, "07:00", "15:30");
      expect(again.day).toMatchObject({
        result: "rejected",
        code: "schedule",
        issues: [{ code: "duplicate_shift" }],
      });
      expect((await plansOf(tx, day.companyId)).map((r) => r.id)).toEqual([first.id]);
    });
  });

  it("refuses an overlap, naming both shifts and the shared time, and writes nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const morning = await shift(plan, day, "07:00", "15:30");
      // Another jobsite, the same jobsite, and a shift inside the first: one person is on one
      // job at a time.
      for (const [start, end, jobId, shared] of [
        ["12:00", "17:00", day.K, ["12:00", "15:30"]],
        ["12:00", "17:00", day.J, ["12:00", "15:30"]],
        ["09:00", "11:00", day.K, ["09:00", "11:00"]],
        ["06:00", "07:01", day.K, ["07:00", "07:01"]],
      ] as const) {
        const late = await shift(plan, day, start, end, { jobId });
        expect(late.day).toEqual({
          id: late.id,
          workDate: MON,
          result: "rejected",
          code: "schedule",
          issues: [
            {
              code: "overlap",
              shiftIds: [morning.id, late.id].sort(),
              start: shared[0],
              end: shared[1],
            },
          ],
        });
      }
      expect((await plansOf(tx, day.companyId)).map((r) => r.id)).toEqual([morning.id]);
    });
  });

  it("answers each day on its own: a refused day writes nothing and the others stand", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      await shift(plan, day, "07:00", "15:30", { workDate: "2026-11-17" });
      const days = on(MON, "2026-11-17", "2026-11-18");
      const answer = await plan.create({
        userId: day.w1,
        jobId: day.K,
        expectedStart: "12:00",
        expectedEnd: "17:00",
        days,
      });
      expect(answer.result === "planned" && answer.days.map((d) => d.result)).toEqual([
        "created",
        "rejected",
        "created",
      ]);
      expect((await plansOf(tx, day.companyId)).map((r) => r.workDate)).toEqual([
        MON,
        "2026-11-17",
        "2026-11-18",
      ]);
    });
  });

  it("refuses a deactivated person and an archived job, writing nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, gone, admin, plan } = await office(tx);
      expect(
        await plan.create({ userId: gone.id, jobId: day.J, days: on(...WEEK), ...HOURS }),
      ).toEqual({ result: "rejected", code: "user_inactive" });
      await appCallerIn(tx, admin.who).job.setStatus({
        jobId: day.K,
        status: "archived",
      });
      expect(
        await plan.create({ userId: day.w1, jobId: day.K, days: on(...WEEK), ...HOURS }),
      ).toEqual({ result: "rejected", code: "job_archived" });
      expect(await plansOf(tx, day.companyId)).toEqual([]);
    });
  });

  it("refuses a malformed shift as BAD_REQUEST", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const good = { userId: day.w1, jobId: day.J, days: on(MON), ...HOURS };
      const fifteen = on(
        ...Array.from(
          { length: 15 },
          (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`,
        ),
      );
      const id = uuidv7();
      for (const bad of [
        { ...good, expectedStart: "15:30", expectedEnd: "07:00" },
        { ...good, expectedStart: "07:00", expectedEnd: "07:00" },
        // Across midnight is not one shift.
        { ...good, expectedStart: "22:00", expectedEnd: "02:00" },
        { ...good, expectedEnd: "24:00" },
        { ...good, expectedStart: "7:5" },
        { ...good, expectedStart: "07:00:00" },
        { ...good, days: [] },
        { ...good, days: fifteen },
        { ...good, days: on(MON, MON) },
        {
          ...good,
          days: [
            { id, workDate: MON },
            { id, workDate: "2026-11-17" },
          ],
        },
        { ...good, days: [{ id: "not-an-id", workDate: MON }] },
        { ...good, days: on("2026-02-30") },
        { ...good, days: on("11/16/2026") },
        // A year Postgres has no date for, and one nobody schedules in.
        { ...good, days: on("0000-12-27") },
        { ...good, days: on("1999-12-31") },
        { ...good, days: on("2100-01-01") },
      ]) {
        expect([bad, await outcome(plan.create(bad as never))]).toEqual([
          bad,
          "BAD_REQUEST",
        ]);
      }
      expect(await plansOf(tx, day.companyId)).toEqual([]);
    });
  });
});

describe("shift.update", () => {
  it("moves a shift's day and times; the same values are `unchanged`", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      const moved = {
        shiftId: id,
        workDate: "2026-11-19",
        expectedStart: "08:00",
        expectedEnd: "12:15",
      };
      expect(await plan.update(moved)).toEqual({ result: "updated" });
      expect(await plan.update(moved)).toEqual({ result: "unchanged" });
      expect(await plansOf(tx, day.companyId)).toEqual([
        {
          id,
          userId: day.w1,
          jobId: day.J,
          workDate: "2026-11-19",
          expectedStart: "08:00:00",
          expectedEnd: "12:15:00",
        },
      ]);
    });
  });

  it("refuses a change into the same shift or into an overlap, on its own day or the day it moves to", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const monday = await shift(plan, day, "07:00", "15:30");
      const tuesday = await shift(plan, day, "07:00", "15:30", {
        workDate: "2026-11-17",
      });
      const late = await shift(plan, day, "16:00", "18:00");
      const before = await plansOf(tx, day.companyId);
      expect(
        await plan.update({ shiftId: tuesday.id, workDate: MON, ...HOURS }),
      ).toMatchObject({ code: "schedule", issues: [{ code: "duplicate_shift" }] });
      // Its own day: Monday's late shift pulled back over Monday's morning.
      expect(
        await plan.update({
          shiftId: late.id,
          workDate: MON,
          expectedStart: "09:00",
          expectedEnd: "18:00",
        }),
      ).toEqual({
        result: "rejected",
        code: "schedule",
        issues: [
          {
            code: "overlap",
            shiftIds: [monday.id, late.id].sort(),
            start: "09:00",
            end: "15:30",
          },
        ],
      });
      // Another day: Tuesday's shift moved to Monday is judged among Monday's shifts.
      expect(
        await plan.update({
          shiftId: tuesday.id,
          workDate: MON,
          expectedStart: "15:00",
          expectedEnd: "17:00",
        }),
      ).toEqual({
        result: "rejected",
        code: "schedule",
        issues: [
          {
            code: "overlap",
            shiftIds: [monday.id, tuesday.id].sort(),
            start: "15:00",
            end: "15:30",
          },
          {
            code: "overlap",
            shiftIds: [late.id, tuesday.id].sort(),
            start: "16:00",
            end: "17:00",
          },
        ],
      });
      // Each refusal left the transaction usable and every row as it was.
      expect(await plansOf(tx, day.companyId)).toEqual(before);
      // Touching both is no overlap, and the day it left no longer holds it.
      expect(
        await plan.update({
          shiftId: tuesday.id,
          workDate: MON,
          expectedStart: "15:30",
          expectedEnd: "16:00",
        }),
      ).toEqual({ result: "updated" });
    });
  });

  it("still edits a shift whose job was archived or whose person was deactivated since", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, admin, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      await appCallerIn(tx, admin.who).job.setStatus({
        jobId: day.J,
        status: "archived",
      });
      await tx.execute(sql`reset role`);
      await tx
        .update(users)
        .set({ deactivatedAt: new Date() })
        .where(eq(users.id, day.w1));
      await becomeApp(tx);
      expect(
        await plan.update({ shiftId: id, workDate: "2026-11-18", ...HOURS }),
      ).toEqual({ result: "updated" });
    });
  });
});

describe("shift.update: the person and the job", () => {
  const AT = { workDate: MON, ...HOURS };

  it("gives a shift to another person and another job, held to the add's rules; again is `unchanged`", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      const change = { shiftId: id, ...AT, userId: day.w2, jobId: day.K };
      expect(await plan.update(change)).toEqual({ result: "updated" });
      expect(await plan.update(change)).toEqual({ result: "unchanged" });
      expect(await plansOf(tx, day.companyId)).toEqual([
        {
          id,
          userId: day.w2,
          jobId: day.K,
          workDate: MON,
          expectedStart: "07:00:00",
          expectedEnd: "15:30:00",
        },
      ]);
      // One of the two alone, with the day and the times in the same call.
      expect(
        await plan.update({
          shiftId: id,
          workDate: TUE,
          expectedStart: "08:00",
          expectedEnd: "12:00",
          userId: day.w1,
        }),
      ).toEqual({ result: "updated" });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { userId: day.w1, jobId: day.K, workDate: TUE, expectedStart: "08:00:00" },
      ]);
    });
  });

  it("leaves the person and the job alone in a call that names neither", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      expect(
        await plan.update({
          shiftId: id,
          workDate: MON,
          expectedStart: "08:00",
          expectedEnd: "15:30",
        }),
      ).toEqual({ result: "updated" });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { userId: day.w1, jobId: day.J, expectedStart: "08:00:00" },
      ]);
    });
  });

  it("judges the new person's day: an overlap there is refused and nothing is written", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const mine = await shift(plan, day, "07:00", "15:30");
      const theirs = uuidv7();
      await plan.create({
        userId: day.w2,
        jobId: day.K,
        expectedStart: "12:00",
        expectedEnd: "17:00",
        days: [{ id: theirs, workDate: MON }],
      });
      const before = await plansOf(tx, day.companyId);
      expect(await plan.update({ shiftId: mine.id, ...AT, userId: day.w2 })).toEqual({
        result: "rejected",
        code: "schedule",
        issues: [
          {
            code: "overlap",
            shiftIds: [mine.id, theirs].sort(),
            start: "12:00",
            end: "15:30",
          },
        ],
      });
      expect(await plansOf(tx, day.companyId)).toEqual(before);
    });
  });

  it("refuses an admin, a deactivated person and an archived job as the add does, writing nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, admin, gone, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      await appCallerIn(tx, admin.who).job.setStatus({
        jobId: day.K,
        status: "archived",
      });
      const before = await plansOf(tx, day.companyId);
      expect(await plan.update({ shiftId: id, ...AT, userId: admin.id })).toEqual({
        result: "rejected",
        code: "user_admin",
      });
      expect(await plan.update({ shiftId: id, ...AT, userId: gone.id })).toEqual({
        result: "rejected",
        code: "user_inactive",
      });
      expect(await plan.update({ shiftId: id, ...AT, jobId: day.K })).toEqual({
        result: "rejected",
        code: "job_archived",
      });
      expect(await plansOf(tx, day.companyId)).toEqual(before);
    });
  });

  it("names the shift's own person and job freely, whatever has become of them since", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, admin, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      await appCallerIn(tx, admin.who).job.setStatus({
        jobId: day.J,
        status: "archived",
      });
      await tx.execute(sql`reset role`);
      await tx
        .update(users)
        .set({ deactivatedAt: new Date() })
        .where(eq(users.id, day.w1));
      await becomeApp(tx);
      expect(
        await plan.update({
          shiftId: id,
          workDate: WED,
          ...HOURS,
          userId: day.w1,
          jobId: day.J,
        }),
      ).toEqual({ result: "updated" });
    });
  });

  it("refuses a started shift `locked`, and another company's person or job FORBIDDEN", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, other, plan } = await office(tx);
      const free = await shift(plan, day, "07:00", "15:30", { workDate: TUE });
      for (const change of [{ userId: other.w1 }, { jobId: other.J }]) {
        expect(
          await outcome(
            plan.update({ shiftId: free.id, workDate: TUE, ...HOURS, ...change }),
          ),
        ).toBe("FORBIDDEN");
      }
      const { id } = await shift(plan, day, "07:00", "15:30");
      await punched(tx, day, id, "2026-11-16T12:05:00Z");
      for (const change of [{ userId: day.w2 }, { jobId: day.K }]) {
        expect(await plan.update({ shiftId: id, ...AT, ...change })).toEqual({
          result: "rejected",
          code: "locked",
        });
      }
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { id, userId: day.w1, jobId: day.J },
        { id: free.id, userId: day.w1, jobId: day.J },
      ]);
    });
  });
});

describe("shift.update and remove: a call that says what it saw", () => {
  // One shift, w1 on J on Monday 7:00 to 15:30, opened by two admins at once: `seen` is the
  // copy each of them holds, and `edit` one of them saving with it.
  async function opened(tx: Tx) {
    const at = await office(tx);
    const { id } = await shift(at.plan, at.day, "07:00", "15:30");
    const seen = { userId: at.day.w1, jobId: at.day.J, workDate: MON, ...HOURS };
    const edit = (to: Partial<typeof seen>, saw = seen) =>
      at.plan.update({
        shiftId: id,
        workDate: saw.workDate,
        expectedStart: saw.expectedStart,
        expectedEnd: saw.expectedEnd,
        ...to,
        seen: saw,
      });
    // Another admin's change, made on the shift as it stands.
    const theirs = (to: Partial<typeof seen>) =>
      at.plan.update({ shiftId: id, workDate: MON, ...HOURS, ...to });
    // The shift as the week lists it, which is how a `stale` answer says it.
    const listed = async () => {
      const { shifts: week } = await at.plan.week({ weekStart: MON });
      const { locked: _locked, copyId: _copyId, ...row } = week.find((x) => x.id === id)!;
      return row;
    };
    return { ...at, id, seen, edit, theirs, listed };
  }

  it("changes only what differs from it: two admins changing different fields both succeed", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, id, edit } = await opened(tx);
      expect(await edit({ userId: day.w2, workDate: TUE, expectedEnd: "14:00" })).toEqual(
        { result: "updated" },
      );
      const second = { jobId: day.K, expectedStart: "08:00" };
      expect(await edit(second)).toEqual({ result: "updated" });
      const both = [
        {
          id,
          userId: day.w2,
          jobId: day.K,
          workDate: TUE,
          expectedStart: "08:00:00",
          expectedEnd: "14:00:00",
        },
      ];
      expect(await plansOf(tx, day.companyId)).toEqual(both);
      // Its answer lost and the save pressed again; and a form opened and not touched.
      expect(await edit(second)).toEqual({ result: "unchanged" });
      expect(await edit({})).toEqual({ result: "unchanged" });
      expect(await plansOf(tx, day.companyId)).toEqual(both);
    });
  });

  it.each(["userId", "jobId", "workDate", "expectedStart", "expectedEnd"] as const)(
    "is `stale` where somebody else changed %s too: the shift as stored, nothing written, and saved once that is seen",
    async (field) => {
      await rolledBack(owner, async (tx) => {
        const { day, admin, worker, id, seen, edit, theirs, listed } = await opened(tx);
        const L = uuidv7();
        await appCallerIn(tx, admin.who).job.create({
          id: L,
          customerId: day.customerId,
          name: "L",
        });
        const other = {
          userId: day.w2,
          jobId: day.K,
          workDate: TUE,
          expectedStart: "08:00",
          expectedEnd: "14:00",
        };
        const mine = {
          userId: worker.id,
          jobId: L,
          workDate: WED,
          expectedStart: "09:00",
          expectedEnd: "12:00",
        };
        expect(await theirs({ [field]: other[field] })).toEqual({ result: "updated" });
        const now = { ...seen, [field]: other[field] };
        const before = await plansOf(tx, day.companyId);
        expect(planOf(await listed())).toEqual(now);
        expect(await edit({ [field]: mine[field] })).toEqual({
          result: "rejected",
          code: "stale",
          stored: await listed(),
        });
        expect(await plansOf(tx, day.companyId)).toEqual(before);
        // The second press says it saw what is stored, and goes through.
        expect(await edit({ [field]: mine[field] }, now)).toEqual({ result: "updated" });
        const [row] = await plansOf(tx, day.companyId);
        expect(row).toMatchObject({ id });
        expect(String(row![field]).startsWith(mine[field])).toBe(true);
      });
    },
  );

  it("has no conflict in a field both changed to the same", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, edit, theirs } = await opened(tx);
      await theirs({ expectedEnd: "14:00" });
      expect(await edit({ expectedStart: "08:00", expectedEnd: "14:00" })).toEqual({
        result: "updated",
      });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { expectedStart: "08:00:00", expectedEnd: "14:00:00" },
      ]);
    });
  });

  it("undoes only what it says it undoes: a later change of the same field stands, one of another field is kept", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, seen, edit, theirs } = await opened(tx);
      const did = { workDate: TUE, expectedStart: "08:00" };
      expect(await edit(did)).toEqual({ result: "updated" });
      const left = { ...seen, ...did };
      const undo = () => edit({ workDate: MON, expectedStart: "07:00" }, left);
      // Somebody ends it earlier meanwhile: what Undo takes back is another matter.
      await theirs({ ...did, expectedEnd: "14:00" });
      expect(await undo()).toEqual({ result: "updated" });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { workDate: MON, expectedStart: "07:00:00", expectedEnd: "14:00:00" },
      ]);
      // Somebody moves the very start it changed: that is theirs, and it stands.
      await theirs({ ...did, expectedStart: "09:00" });
      expect(await undo()).toMatchObject({ code: "stale" });
      expect(await plansOf(tx, day.companyId)).toMatchObject([
        { workDate: TUE, expectedStart: "09:00:00", expectedEnd: "15:30:00" },
      ]);
    });
  });

  it("is `stale` where two changes legal apart cannot stand together, and refused in its own words once seen", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, seen, edit, theirs, plan } = await opened(tx);
      // They end it at noon; this form still shows an end of 15:30 and starts it at 13:00.
      await theirs({ expectedEnd: "12:00" });
      expect(await edit({ expectedStart: "13:00" })).toMatchObject({
        code: "stale",
        stored: { expectedStart: "07:00", expectedEnd: "12:00" },
      });
      // They push it to the evening; this form moves its morning to a Tuesday whose evening
      // is taken.
      const evening = { expectedStart: "16:00", expectedEnd: "20:00" };
      await theirs(evening);
      const taken = await shift(plan, day, "17:00", "19:00", { workDate: TUE });
      const before = await plansOf(tx, day.companyId);
      expect(await edit({ workDate: TUE })).toMatchObject({
        code: "stale",
        stored: evening,
      });
      expect(await edit({ workDate: TUE }, { ...seen, ...evening })).toMatchObject({
        code: "schedule",
        issues: [{ code: "overlap", start: "17:00", end: "19:00" }],
      });
      expect(taken.day).toMatchObject({ result: "created" });
      expect(await plansOf(tx, day.companyId)).toEqual(before);
    });
  });

  it("removes only the shift that was seen; without it, whatever stands", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, id, seen, theirs, listed, plan } = await opened(tx);
      await theirs({ userId: day.w2, workDate: TUE });
      expect(await plan.remove({ shiftId: id, seen })).toEqual({
        result: "rejected",
        code: "stale",
        stored: await listed(),
      });
      expect(await plansOf(tx, day.companyId)).toHaveLength(1);
      const now = { ...seen, userId: day.w2, workDate: TUE };
      expect(await plan.remove({ shiftId: id, seen: now })).toEqual({
        result: "removed",
      });
      expect(await plan.remove({ shiftId: id, seen: now })).toEqual({
        result: "unchanged",
      });
      const again = await shift(plan, day, "07:00", "15:30");
      await plan.update({
        shiftId: again.id,
        workDate: WED,
        ...HOURS,
      });
      expect(await plan.remove({ shiftId: again.id })).toEqual({ result: "removed" });
    });
  });

  it("is `stale` with nothing stored where the shift was removed since; without it, FORBIDDEN", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, id, edit, theirs, plan } = await opened(tx);
      await plan.remove({ shiftId: id });
      expect(await edit({ expectedEnd: "14:00" })).toEqual({
        result: "rejected",
        code: "stale",
      });
      expect(await plansOf(tx, day.companyId)).toEqual([]);
      expect(await outcome(theirs({ expectedEnd: "14:00" }))).toBe("FORBIDDEN");
    });
  });

  it("leaves a started shift `locked`, whatever was seen", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, id, seen, edit, theirs, plan } = await opened(tx);
      await theirs({ expectedEnd: "14:00" });
      await punched(tx, day, id, "2026-11-16T12:05:00Z");
      expect(await edit({ expectedEnd: "12:00" })).toEqual({
        result: "rejected",
        code: "locked",
      });
      expect(await plan.remove({ shiftId: id, seen })).toEqual({
        result: "rejected",
        code: "locked",
      });
    });
  });
});

describe("shift.remove", () => {
  it("removes a shift once; again, or for one that never was, it is `unchanged`", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      await plan.create({ userId: day.w1, jobId: day.J, days: on(...WEEK), ...HOURS });
      const rows = await plansOf(tx, day.companyId);
      expect(await plan.remove({ shiftId: rows[0]!.id })).toEqual({
        result: "removed",
      });
      expect(await plan.remove({ shiftId: rows[0]!.id })).toEqual({
        result: "unchanged",
      });
      expect(await plan.remove({ shiftId: crypto.randomUUID() })).toEqual({
        result: "unchanged",
      });
      expect((await plansOf(tx, day.companyId)).map((r) => r.workDate)).toEqual(
        WEEK.slice(1),
      );
    });
  });
});

describe("a shift locked by a clock-in", () => {
  it("is neither changed nor removed", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      await punched(tx, day, id, "2026-11-16T12:05:00Z");
      for (const change of [
        { workDate: MON, expectedStart: "07:00", expectedEnd: "16:00" },
        { workDate: MON, expectedStart: "06:00", expectedEnd: "15:30" },
        { workDate: "2026-11-17", ...HOURS },
      ]) {
        expect(await plan.update({ shiftId: id, ...change })).toEqual({
          result: "rejected",
          code: "locked",
        });
      }
      expect(await plan.remove({ shiftId: id })).toEqual({
        result: "rejected",
        code: "locked",
      });
      // The same day and times again is still nothing to do.
      expect(await plan.update({ shiftId: id, workDate: MON, ...HOURS })).toEqual({
        result: "unchanged",
      });
      expect(await plansOf(tx, day.companyId)).toHaveLength(1);
    });
  });

  it("is free again once the office voids its clock-in: the lock Today reads as clocked in is gone", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan, admin } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      await tx.execute(sql`reset role`);
      const clockIn = await eventIn(tx, day, {
        worker: day.w1,
        job: day.J,
        type: "started",
        client: "2026-11-16T12:05:00Z",
      });
      await eventIn(tx, day, {
        worker: day.w1,
        job: day.J,
        type: "ended",
        client: "2026-11-16T20:00:00Z",
      });
      await tx.execute(sql`
        update shifts set locked_at = now(), locked_by_event_id = ${clockIn}
        where id = ${id}
      `);
      await becomeApp(tx);
      expect(await plan.remove({ shiftId: id })).toEqual({
        result: "rejected",
        code: "locked",
      });
      const voided = await appCallerIn(tx, admin.who).labor.correct({
        workerId: day.w1,
        operations: [{ kind: "void", id: uuidv7(), voidsEventId: clockIn }],
      });
      expect(voided.result).toBe("accepted");
      // The lock is gone: what Today reads as clocked in (overview/today.ts).
      const [row] = await tx
        .select({ lockedAt: shifts.lockedAt, by: shifts.lockedByEventId })
        .from(shifts)
        .where(eq(shifts.id, id));
      expect(row).toEqual({ lockedAt: null, by: null });
      // Edited, then removed, as any shift nobody has clocked in on.
      expect(
        await plan.update({
          shiftId: id,
          workDate: MON,
          expectedStart: "08:00",
          expectedEnd: "15:30",
        }),
      ).toEqual({ result: "updated" });
      expect(await plan.remove({ shiftId: id })).toEqual({ result: "removed" });
      // No entry was touched: the clock-in and its void stand.
      const recorded = await tx
        .select({ id: entries.id })
        .from(entries)
        .where(eq(entries.workerId, day.w1));
      expect(recorded).toHaveLength(3);
    });
  });

  it("passes a voided clock-in's lock to one that stands, never to a correction or another shift's, and holds on a resend", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan, admin } = await office(tx);
      // The same job twice on Monday: two shifts, each locked by its own clock-in.
      const morning = (await shift(plan, day, "07:00", "11:00")).id;
      const afternoon = (await shift(plan, day, "13:00", "17:00")).id;
      await tx.execute(sql`reset role`);
      const worked = async (from: string, to: string) => {
        const id = await eventIn(tx, day, {
          worker: day.w1,
          job: day.J,
          type: "started",
          client: from,
        });
        await eventIn(tx, day, { worker: day.w1, job: day.J, type: "ended", client: to });
        return id;
      };
      // 07:05 to 10:00 in New York, then 10:10 to 10:50, then 13:05 to 16:00.
      const a = await worked("2026-11-16T12:05:00Z", "2026-11-16T15:00:00Z");
      const later = await worked("2026-11-16T15:10:00Z", "2026-11-16T15:50:00Z");
      const b = await worked("2026-11-16T18:05:00Z", "2026-11-16T21:00:00Z");
      // A correction of the first clock-in's time: a `started` row naming it.
      await eventIn(tx, day, {
        worker: day.w1,
        job: day.J,
        type: "started",
        client: "2026-11-16T12:10:00Z",
        corrects: a,
        initiator: admin.id,
      });
      for (const [shiftId, by] of [
        [morning, a],
        [afternoon, b],
      ] as const) {
        await tx.execute(sql`
          update shifts set locked_at = now(), locked_by_event_id = ${by}
          where id = ${shiftId}
        `);
      }
      await becomeApp(tx);
      const lockOf = async (shiftId: string) =>
        (
          await tx
            .select({ by: shifts.lockedByEventId })
            .from(shifts)
            .where(eq(shifts.id, shiftId))
        )[0]?.by;
      const voidA = { kind: "void" as const, id: uuidv7(), voidsEventId: a };
      const correct = (operations: (typeof voidA)[]) =>
        appCallerIn(tx, admin.who).labor.correct({ workerId: day.w1, operations });
      expect((await correct([voidA])).result).toBe("accepted");
      // Not to A's correction, not to the clock-in that holds the afternoon: to 10:10.
      expect(await lockOf(morning)).toBe(later);
      expect(await lockOf(afternoon)).toBe(b);
      // The answer was lost and the office sends the same void again: nothing moves.
      expect((await correct([voidA])).result).toBe("duplicate");
      expect(await lockOf(morning)).toBe(later);
      // That one voided too, nothing of the morning stands: the shift is free.
      expect(
        (await correct([{ kind: "void", id: uuidv7(), voidsEventId: later }])).result,
      ).toBe("accepted");
      expect(await lockOf(morning)).toBeNull();
      expect(await lockOf(afternoon)).toBe(b);
      expect(await plan.remove({ shiftId: morning })).toEqual({ result: "removed" });
    });
  });

  it("frees two shifts voided in one correction, the one clock-in left taken by the shift it falls in", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan, admin } = await office(tx);
      const morning = (await shift(plan, day, "07:00", "11:00")).id;
      const afternoon = (await shift(plan, day, "13:00", "17:00")).id;
      await tx.execute(sql`reset role`);
      const worked = async (from: string, to: string) => {
        const id = await eventIn(tx, day, {
          worker: day.w1,
          job: day.J,
          type: "started",
          client: from,
        });
        await eventIn(tx, day, { worker: day.w1, job: day.J, type: "ended", client: to });
        return id;
      };
      const a = await worked("2026-11-16T12:05:00Z", "2026-11-16T15:00:00Z");
      const left = await worked("2026-11-16T15:10:00Z", "2026-11-16T15:50:00Z");
      const b = await worked("2026-11-16T18:05:00Z", "2026-11-16T21:00:00Z");
      for (const [shiftId, by] of [
        [morning, a],
        [afternoon, b],
      ] as const) {
        await tx.execute(sql`
          update shifts set locked_at = now(), locked_by_event_id = ${by}
          where id = ${shiftId}
        `);
      }
      await becomeApp(tx);
      const answer = await appCallerIn(tx, admin.who).labor.correct({
        workerId: day.w1,
        operations: [
          // The afternoon's first: the order of the set decides nothing.
          { kind: "void", id: uuidv7(), voidsEventId: b },
          { kind: "void", id: uuidv7(), voidsEventId: a },
        ],
      });
      expect(answer.result).toBe("accepted");
      const locks = await tx
        .select({ id: shifts.id, by: shifts.lockedByEventId })
        .from(shifts)
        .where(eq(shifts.userId, day.w1));
      const byShift = new Map(locks.map((l) => [l.id, l.by]));
      // 10:10 is in the morning's shift, and never held the afternoon's.
      expect(byShift.get(morning)).toBe(left);
      expect(byShift.get(afternoon)).toBeNull();
    });
  });

  it("frees a shift rather than lock it by a clock-in outside its hours", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan, admin } = await office(tx);
      const morning = (await shift(plan, day, "08:00", "12:00")).id;
      await tx.execute(sql`reset role`);
      const worked = async (from: string, to: string) => {
        const id = await eventIn(tx, day, {
          worker: day.w1,
          job: day.J,
          type: "started",
          client: from,
        });
        await eventIn(tx, day, { worker: day.w1, job: day.J, type: "ended", client: to });
        return id;
      };
      // 08:00 to 12:00 in New York, then hours nobody scheduled, 13:00 to 14:00.
      const a = await worked("2026-11-16T13:00:00Z", "2026-11-16T17:00:00Z");
      await worked("2026-11-16T18:00:00Z", "2026-11-16T19:00:00Z");
      await tx.execute(sql`
        update shifts set locked_at = now(), locked_by_event_id = ${a} where id = ${morning}
      `);
      await becomeApp(tx);
      expect(
        (
          await appCallerIn(tx, admin.who).labor.correct({
            workerId: day.w1,
            operations: [{ kind: "void", id: uuidv7(), voidsEventId: a }],
          })
        ).result,
      ).toBe("accepted");
      const [row] = await tx
        .select({ by: shifts.lockedByEventId })
        .from(shifts)
        .where(eq(shifts.id, morning));
      expect(row?.by).toBeNull();
      // The day is not frozen: another shift is taken.
      expect((await shift(plan, day, "14:00", "16:00")).day?.result).toBe("created");
    });
  });

  it("keeps an early clock-in's leave: nothing may become eligible before its shift", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const { id } = await shift(plan, day, "07:00", "15:30");
      // 06:50 in New York: ten minutes early, admitted on the 07:00 shift.
      await punched(tx, day, id, "2026-11-16T11:50:00Z");
      const before = await shift(plan, day, "06:00", "07:00", { jobId: day.K });
      expect(before.day).toEqual({
        id: before.id,
        workDate: MON,
        result: "rejected",
        code: "started",
        shiftId: id,
      });
      // Ending before that minute changes nothing about it.
      const earlier = await shift(plan, day, "05:00", "06:45", { jobId: day.K });
      expect(earlier.day?.result).toBe("created");
      // Stretched over that minute, the clock-in would have been on this shift instead.
      expect(
        await plan.update({
          shiftId: earlier.id,
          workDate: MON,
          expectedStart: "05:00",
          expectedEnd: "07:00",
        }),
      ).toEqual({ result: "rejected", code: "started", shiftId: id });
      expect(await plan.remove({ shiftId: earlier.id })).toEqual({
        result: "removed",
      });
    });
  });
});

describe("gates and targets", () => {
  it("is admin only: a worker schedules nobody, not even themselves", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, worker, as, plan } = await office(tx);
      const morning = await shift(plan, day, "07:00", "15:30");
      const before = await plansOf(tx, day.companyId);
      // Two workers: day.who is one more.
      for (const [who, self] of [
        [worker.who, worker.id],
        [day.who, day.userId],
      ] as const) {
        for (const call of [
          () =>
            as(who).create({
              userId: self,
              jobId: day.J,
              days: on("2026-11-17"),
              ...HOURS,
            }),
          () =>
            as(who).update({
              shiftId: morning.id,
              workDate: "2026-11-18",
              ...HOURS,
            }),
          () => as(who).remove({ shiftId: morning.id }),
          () => as(who).week({ weekStart: MON }),
        ]) {
          expect(await outcome(call())).toBe("FORBIDDEN");
        }
      }
      expect(await outcome(as(null).remove({ shiftId: morning.id }))).toBe(
        "UNAUTHORIZED",
      );
      await tx.execute(sql`select set_config('app.company_id', ${day.companyId}, true)`);
      expect(await plansOf(tx, day.companyId)).toEqual(before);
    });
  });

  it("answers FORBIDDEN for a job or a person that is missing or another company's", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, other, plan } = await office(tx);
      const good = { userId: day.w1, jobId: day.J, days: on(MON), ...HOURS };
      for (const over of [
        { jobId: other.J },
        { jobId: crypto.randomUUID() },
        { userId: other.w1 },
        { userId: crypto.randomUUID() },
        // Both of the other company: still nothing of ours to write under.
        { userId: other.w1, jobId: other.J },
      ]) {
        expect([over, await outcome(plan.create({ ...good, ...over }))]).toEqual([
          over,
          "FORBIDDEN",
        ]);
      }
      await tx.execute(sql`reset role`);
      const { rows } = await tx.execute(sql`select 1 from shifts
        where company_id in (${day.companyId}, ${other.companyId})`);
      expect(rows).toEqual([]);
    });
  });

  it("neither edits nor removes another company's shift, nor takes its id", async () => {
    await rolledBack(owner, async (tx) => {
      const day = await workDayIn(tx);
      const other = await workDayIn(tx);
      const admin = await boundIn(tx, day.companyId, "admin");
      const theirs = (expectedStart: string, expectedEnd: string) => ({
        companyId: other.companyId,
        userId: other.w1,
        jobId: other.J,
        workDate: MON,
        expectedStart,
        expectedEnd,
      });
      const [foreign, second] = await tx
        .insert(shifts)
        .values([theirs("07:00", "15:30"), theirs("12:00", "17:00")])
        .returning({ id: shifts.id });
      await becomeApp(tx);
      const plan = appCallerIn(tx, admin.who).shift;
      for (const shiftId of [foreign!.id, crypto.randomUUID()]) {
        expect(
          await outcome(plan.update({ shiftId, workDate: "2026-11-18", ...HOURS })),
        ).toBe("FORBIDDEN");
      }
      expect(await plan.remove({ shiftId: foreign!.id })).toEqual({
        result: "unchanged",
      });
      // Its id for a shift of ours: taken, though this tenant cannot see by what.
      expect(
        await plan.create({
          userId: day.w1,
          jobId: day.J,
          days: [{ id: foreign!.id, workDate: MON }],
          ...HOURS,
        }),
      ).toMatchObject({ days: [{ result: "rejected", code: "id_conflict" }] });
      await tx.execute(sql`reset role`);
      expect((await plansOf(tx, other.companyId)).map((r) => r.id).sort()).toEqual(
        [foreign!.id, second!.id].sort(),
      );
      expect(await plansOf(tx, day.companyId)).toEqual([]);
    });
  });
});

describe("what a shift leaves alone", () => {
  it("writes no labor event", async () => {
    await rolledBack(owner, async (tx) => {
      const { day, plan } = await office(tx);
      const counts = async () => ({
        events: await tx.$count(entries, eq(entries.companyId, day.companyId)),
      });
      // A first call, so the tenant is set for the counts that follow.
      await plan.remove({ shiftId: crypto.randomUUID() });
      const before = await counts();
      await plan.create({ userId: day.w1, jobId: day.K, days: on(...WEEK), ...HOURS });
      const [row] = await plansOf(tx, day.companyId);
      await plan.update({ shiftId: row!.id, workDate: "2026-11-23", ...HOURS });
      await plan.remove({ shiftId: row!.id });
      expect(await counts()).toEqual(before);
      expect(before).toEqual({ events: 0 });
    });
  });
});

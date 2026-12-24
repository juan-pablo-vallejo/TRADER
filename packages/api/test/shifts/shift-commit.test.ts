// The weekly schedule's writers: the writers against each other and against
// the office's other writers, on real commits. In a disposable database (helpers.ts): two
// connections must see the same rows, and the lock-wait probe reads every backend of its
// database. Each test holds a row from the owner's transaction, lets the calls queue on it,
// and releases them by committing.
import { shifts, users } from "@trader/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { localDirectory } from "../../src/core/identity";
import { createContext } from "../../src/core/context";
import type { VerifiedIdentity } from "../../src/core/identity";
import { createCallerFactory } from "../../src/core/trpc";
import { appRouter } from "../../src/router";
import {
  boundIn,
  identity,
  workDayIn,
  disposableDb,
  outcome,
  quietReporter,
  uuidv7,
  REQUEST_ID,
  waitForLockWait,
} from "../helpers";

let D: Awaited<ReturnType<typeof disposableDb>>;
let app: ReturnType<typeof D.app>;

beforeAll(async () => {
  D = await disposableDb();
  app = D.app({ max: 6 });
}, 60_000);
afterAll(async () => {
  await D.drop();
}, 60_000);

const call = (who: VerifiedIdentity) =>
  createCallerFactory(appRouter)(
    createContext({
      directory: localDirectory,
      db: app,
      identity: who,
      reporter: quietReporter,
      requestId: REQUEST_ID,
    }),
  );
const plan = (who: VerifiedIdentity) => call(who).shift;

const HOURS = { expectedStart: "07:00", expectedEnd: "15:30" };
const DAY = "2026-11-16";

// A committed working day with two bound admins.
async function world() {
  return D.owner.transaction(async (tx) => {
    const d = await workDayIn(tx);
    const admin = await boundIn(tx, d.companyId, "admin");
    const second = await boundIn(tx, d.companyId, "admin");
    return { ...d, admin, second };
  });
}

const plansOf = (companyId: string) =>
  D.owner
    .select({
      id: shifts.id,
      workDate: shifts.workDate,
      expectedStart: shifts.expectedStart,
      expectedEnd: shifts.expectedEnd,
    })
    .from(shifts)
    .where(eq(shifts.companyId, companyId));

async function planned(d: Awaited<ReturnType<typeof world>>) {
  await plan(d.admin.who).create({
    userId: d.w1,
    jobId: d.J,
    days: [{ id: uuidv7(), workDate: DAY }],
    ...HOURS,
  });
  return (await plansOf(d.companyId))[0]!.id;
}

describe("two admins at once", () => {
  it("scheduling the same shift leaves one: the day's lock makes the second see the first", async () => {
    const d = await world();
    // Two browsers, so two ids for the one shift.
    const input = () => ({
      userId: d.w1,
      jobId: d.J,
      days: [{ id: uuidv7(), workDate: DAY }],
      ...HOURS,
    });
    let calls!: Promise<Awaited<ReturnType<ReturnType<typeof plan>["create"]>>[]>;
    await D.owner.transaction(async (tx) => {
      // The worker's row held: both calls take the job FOR SHARE, then queue here together.
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      calls = Promise.all([
        plan(d.admin.who).create(input()),
        plan(d.second.who).create(input()),
      ]);
      await waitForLockWait(D.owner, '%from "users"%for share%', { n: 2 });
    });
    const answers = (await calls).map((a) => (a.result === "planned" ? a.days[0]! : a));
    expect(answers.map((a) => a.result).sort()).toEqual(["created", "rejected"]);
    expect(answers.find((a) => a.result === "rejected")).toMatchObject({
      code: "schedule",
      issues: [{ code: "duplicate_shift" }],
    });
    expect(await plansOf(d.companyId)).toHaveLength(1);
  });

  it("scheduling overlapping shifts on one person's day leaves one, the other refused", async () => {
    const d = await world();
    const at = (jobId: string, expectedStart: string, expectedEnd: string) => ({
      userId: d.w1,
      jobId,
      days: [{ id: uuidv7(), workDate: DAY }],
      expectedStart,
      expectedEnd,
    });
    let calls!: Promise<Awaited<ReturnType<ReturnType<typeof plan>["create"]>>[]>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      calls = Promise.all([
        plan(d.admin.who).create(at(d.J, "07:00", "15:30")),
        plan(d.second.who).create(at(d.K, "12:00", "17:00")),
      ]);
      await waitForLockWait(D.owner, '%from "users"%for share%', { n: 2 });
    });
    const answers = (await calls).map((a) => (a.result === "planned" ? a.days[0]! : a));
    expect(answers.map((a) => a.result).sort()).toEqual(["created", "rejected"]);
    expect(answers.find((a) => a.result === "rejected")).toMatchObject({
      code: "schedule",
      issues: [{ code: "overlap", start: "12:00", end: "15:30" }],
    });
    expect(await plansOf(d.companyId)).toHaveLength(1);
  });

  it("editing one plan is serialized by its row, and the later edit stands", async () => {
    const d = await world();
    const id = await planned(d);
    let later!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      // The earlier edit, not yet committed.
      await tx.execute(sql`update shifts set expected_end = '12:00' where id = ${id}`);
      later = plan(d.second.who).update({
        shiftId: id,
        workDate: "2026-11-18",
        expectedStart: "08:00",
        expectedEnd: "16:00",
      });
      await waitForLockWait(D.owner, '%from "shifts"%for no key update%');
    });
    expect(await later).toEqual({ result: "updated" });
    expect(await plansOf(d.companyId)).toEqual([
      { id, workDate: "2026-11-18", expectedStart: "08:00:00", expectedEnd: "16:00:00" },
    ]);
  });

  it("an edit that says what it saw, queued behind one of the same field, is `stale` and leaves the first", async () => {
    const d = await world();
    const id = await planned(d);
    const seen = { userId: d.w1, jobId: d.J, workDate: DAY, ...HOURS };
    let later!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`update shifts set expected_end = '12:00' where id = ${id}`);
      later = plan(d.second.who).update({
        shiftId: id,
        workDate: DAY,
        expectedStart: "07:00",
        expectedEnd: "16:00",
        seen,
      });
      await waitForLockWait(D.owner, '%from "shifts"%for no key update%');
    });
    expect(await later).toMatchObject({
      result: "rejected",
      code: "stale",
      stored: { workDate: DAY, expectedStart: "07:00", expectedEnd: "12:00" },
    });
    expect(await plansOf(d.companyId)).toEqual([
      { id, workDate: DAY, expectedStart: "07:00:00", expectedEnd: "12:00:00" },
    ]);
  });

  it("an edit that waited while the shift went to another day is `stale`, with the day it is on", async () => {
    const d = await world();
    const id = await planned(d);
    let later!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`update shifts set work_date = '2026-11-20' where id = ${id}`);
      later = plan(d.second.who).update({
        shiftId: id,
        workDate: DAY,
        expectedStart: "07:00",
        expectedEnd: "12:00",
      });
      await waitForLockWait(D.owner, '%from "shifts"%for no key update%');
    });
    expect(await later).toMatchObject({
      result: "rejected",
      code: "stale",
      stored: { workDate: "2026-11-20", expectedEnd: "15:30", worker: { id: d.w1 } },
    });
    expect(await plansOf(d.companyId)).toMatchObject([{ id, workDate: "2026-11-20" }]);
  });

  it("an edit that gives away a shift moved since it was seen waits for that person's day, where the shift is now", async () => {
    const d = await world();
    const id = await planned(d);
    const TUESDAY = "2026-11-17";
    await plan(d.admin.who).update({ shiftId: id, workDate: TUESDAY, ...HOURS });
    let given!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`shift-day:${d.w2}:${TUESDAY}`}, 0))`,
      );
      given = plan(d.second.who).update({
        shiftId: id,
        workDate: DAY,
        ...HOURS,
        userId: d.w2,
        seen: { userId: d.w1, jobId: d.J, workDate: DAY, ...HOURS },
      });
      await waitForLockWait(D.owner, "%pg_advisory_xact_lock%");
    });
    expect(await given).toEqual({ result: "updated" });
    expect(await plansOf(d.companyId)).toMatchObject([{ id, workDate: TUESDAY }]);
  });

  it("an edit queued behind a removal finds nothing and brings nothing back", async () => {
    const d = await world();
    const id = await planned(d);
    let edit!: Promise<string>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`delete from shifts where id = ${id}`);
      edit = outcome(
        plan(d.second.who).update({ shiftId: id, workDate: "2026-11-18", ...HOURS }),
      );
      await waitForLockWait(D.owner, '%from "shifts"%for no key update%');
    });
    expect(await edit).toBe("FORBIDDEN");
    expect(await plansOf(d.companyId)).toEqual([]);
  });
});

describe("shift.create against the office's other writers", () => {
  it("sees a deactivation committed while it waited on the person's row", async () => {
    const d = await world();
    let call!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      call = plan(d.admin.who).create({
        userId: d.w1,
        jobId: d.J,
        days: [{ id: uuidv7(), workDate: DAY }],
        ...HOURS,
      });
      await waitForLockWait(D.owner, '%from "users"%for share%');
      await tx.execute(sql`update users set deactivated_at = now() where id = ${d.w1}`);
    });
    expect(await call).toEqual({ result: "rejected", code: "user_inactive" });
    expect(await plansOf(d.companyId)).toEqual([]);
  });

  it("sees an archival committed while it waited on the job's row", async () => {
    const d = await world();
    let call!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from jobs where id = ${d.J} for update`);
      call = plan(d.admin.who).create({
        userId: d.w1,
        jobId: d.J,
        days: [{ id: uuidv7(), workDate: DAY }],
        ...HOURS,
      });
      await waitForLockWait(D.owner, '%from "jobs"%for share%');
      await tx.execute(sql`update jobs set status = 'archived' where id = ${d.J}`);
    });
    expect(await call).toEqual({ result: "rejected", code: "job_archived" });
    expect(await plansOf(d.companyId)).toEqual([]);
  });

  it("refuses a caller deactivated while it waited", async () => {
    const d = await world();
    let call!: Promise<string>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.admin.id} for update`);
      call = outcome(
        plan(d.admin.who).create({
          userId: d.w1,
          jobId: d.J,
          days: [{ id: uuidv7(), workDate: DAY }],
          ...HOURS,
        }),
      );
      await waitForLockWait(D.owner, '%from "users"%for share%');
      await tx.execute(
        sql`update users set deactivated_at = now() where id = ${d.admin.id}`,
      );
    });
    expect(await call).toBe("UNAUTHORIZED");
    expect(await plansOf(d.companyId)).toEqual([]);
  });

  it("names days in any order without two calls waiting on each other", async () => {
    const d = await world();
    const days = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
    const input = { userId: d.w1, jobId: d.J, ...HOURS };
    const each = (dates: string[]) =>
      dates.map((workDate) => ({ id: uuidv7(), workDate }));
    let calls!: Promise<Awaited<ReturnType<ReturnType<typeof plan>["create"]>>[]>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      calls = Promise.all([
        plan(d.admin.who).create({ ...input, days: each(days) }),
        plan(d.second.who).create({ ...input, days: each([...days].reverse()) }),
      ]);
      await waitForLockWait(D.owner, '%from "users"%for share%', { n: 2 });
    });
    // Day locks are taken in day order whatever order the days were named in: one call has
    // every day, the other finds each already there.
    const results = (await calls).map((a) =>
      a.result === "planned" ? [...new Set(a.days.map((x) => x.result))] : [a.result],
    );
    expect(results.sort()).toEqual([["created"], ["rejected"]]);
    expect(await plansOf(d.companyId)).toHaveLength(5);
  });
});

describe("shift.update and remove re-read the caller", () => {
  for (const change of ["deactivated_at = now()", "role = 'worker'"] as const) {
    const expected = change.startsWith("role") ? "FORBIDDEN" : "UNAUTHORIZED";
    it(`refuse an admin whose ${change} committed while they waited: ${expected}`, async () => {
      const d = await world();
      const id = await planned(d);
      for (const call of [
        () =>
          plan(d.second.who).update({
            shiftId: id,
            workDate: "2026-11-18",
            ...HOURS,
          }),
        () => plan(d.second.who).remove({ shiftId: id }),
      ]) {
        let answer!: Promise<string>;
        await D.owner.transaction(async (tx) => {
          await tx.execute(sql`select 1 from users where id = ${d.second.id} for update`);
          answer = outcome(call());
          await waitForLockWait(D.owner, '%from "users"%for share%');
          await tx.execute(
            sql`update users set ${sql.raw(change)} where id = ${d.second.id}`,
          );
        });
        expect(await answer).toBe(expected);
        // Put back for the second call.
        await D.owner.execute(
          sql`update users set deactivated_at = null, role = 'admin' where id = ${d.second.id}`,
        );
      }
      expect(await plansOf(d.companyId)).toEqual([
        { id, workDate: DAY, expectedStart: "07:00:00", expectedEnd: "15:30:00" },
      ]);
    });
  }
});

describe("Copy Last Week on real commits", () => {
  const LAST = ["2026-11-02", "2026-11-03", "2026-11-04"];
  const THIS = "2026-11-09";

  // Last week: w1 on J, Monday to Wednesday.
  async function lastWeek() {
    const d = await world();
    await plan(d.admin.who).create({
      userId: d.w1,
      jobId: d.J,
      days: LAST.map((workDate) => ({ id: uuidv7(), workDate })),
      ...HOURS,
    });
    return d;
  }

  const thisWeek = async (companyId: string) =>
    (await plansOf(companyId)).filter((r) => r.workDate >= THIS);

  it("two admins confirming the same preview leave one copy; the other is answered the plan as it now is", async () => {
    const d = await lastWeek();
    const preview = await plan(d.admin.who).copyPreview({ weekStart: THIS });
    expect(preview.create).toHaveLength(3);
    const confirm = () => ({
      copyId: uuidv7(),
      weekStart: THIS,
      fingerprint: preview.fingerprint,
    });
    let calls!: Promise<Awaited<ReturnType<ReturnType<typeof plan>["copyConfirm"]>>[]>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      calls = Promise.all([
        plan(d.admin.who).copyConfirm(confirm()),
        plan(d.second.who).copyConfirm(confirm()),
      ]);
      await waitForLockWait(D.owner, '%from "users"%for share%', { n: 2 });
    });
    const answers = await calls;
    expect(answers.map((a) => a.result).sort()).toEqual(["copied", "stale"]);
    const stale = answers.find((a) => a.result === "stale");
    expect(stale?.result === "stale" && stale.preview.create).toEqual([]);
    expect(
      stale?.result === "stale" && stale.preview.leftOut.map((o) => o.reason),
    ).toEqual(["duplicate", "duplicate", "duplicate"]);
    expect(await thisWeek(d.companyId)).toHaveLength(3);
  });

  it("an undo that waited while a copied shift was given to another person removes nothing", async () => {
    const d = await lastWeek();
    const preview = await plan(d.admin.who).copyPreview({ weekStart: THIS });
    const copyId = uuidv7();
    await plan(d.admin.who).copyConfirm({
      weekStart: THIS,
      copyId,
      fingerprint: preview.fingerprint,
    });
    const [copied] = await D.owner
      .select({ id: shifts.id, userId: shifts.userId })
      .from(shifts)
      .where(eq(shifts.copyId, copyId));
    const other = copied!.userId === d.w1 ? d.w2 : d.w1;
    let undo!: Promise<unknown>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(
        sql`update shifts set user_id = ${other} where id = ${copied!.id}`,
      );
      undo = plan(d.second.who).copyUndo({ copyId });
      await waitForLockWait(D.owner, '%from "shifts"%for no key update%');
    });
    expect(await undo).toEqual({
      result: "rejected",
      code: "stale",
      shiftId: copied!.id,
    });
  });

  it("the same confirmation sent twice at once leaves one copy: `copied` and `duplicate`", async () => {
    const d = await lastWeek();
    const preview = await plan(d.admin.who).copyPreview({ weekStart: THIS });
    const confirm = {
      copyId: uuidv7(),
      weekStart: THIS,
      fingerprint: preview.fingerprint,
    };
    let calls!: Promise<Awaited<ReturnType<ReturnType<typeof plan>["copyConfirm"]>>[]>;
    await D.owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${d.w1} for update`);
      calls = Promise.all([
        plan(d.admin.who).copyConfirm(confirm),
        plan(d.admin.who).copyConfirm(confirm),
      ]);
      await waitForLockWait(D.owner, '%from "users"%for share%', { n: 2 });
    });
    expect((await calls).map((a) => a.result).sort()).toEqual(["copied", "duplicate"]);
    expect(await thisWeek(d.companyId)).toHaveLength(3);
  });

  // A confirmation and people.setRole making the copied person an admin, both taking users
  // rows: the copy waits on the job's row, which the owner holds, while the promotion runs to
  // its end or waits on a row the copy holds. Whichever order the person's and the copying
  // admin's ids sort in, the two take users rows in one order, id order, and both answer: the
  // promotion `updated`, the copy either made or the plan as it now is.
  describe.each([
    ["before", "0", "f"],
    ["after", "f", "0"],
  ])("against a promotion, the person's id sorting %s the admin's", (_, low, high) => {
    it("both answer and neither waits on the other forever", async () => {
      const d = await world();
      const personId = low + uuidv7().slice(1);
      const adminTag = `admin-${uuidv7()}`;
      const adminId = high + uuidv7().slice(1);
      await D.owner.transaction(async (tx) => {
        await tx.insert(users).values([
          {
            id: personId,
            companyId: d.companyId,
            email: `p-${personId}@co.test`,
            name: "P",
          },
          {
            id: adminId,
            companyId: d.companyId,
            email: `${adminTag}@co.test`,
            name: adminTag,
            role: "admin",
            identitySubject: `sub-${adminTag}`,
          },
        ]);
        await tx.insert(shifts).values({
          companyId: d.companyId,
          userId: personId,
          jobId: d.J,
          workDate: LAST[0]!,
          ...HOURS,
        });
      });
      const copier = identity(`sub-${adminTag}`, `${adminTag}@co.test`);
      const preview = await plan(copier).copyPreview({ weekStart: THIS });
      expect(preview.create).toHaveLength(1);

      const settle = (p: Promise<unknown>) =>
        p.then(
          (v) => v,
          (e: { code?: string }) => e.code ?? "THROWN",
        );
      let copied!: Promise<unknown>;
      let promoted!: Promise<unknown>;
      await D.owner.transaction(async (tx) => {
        await tx.execute(sql`select 1 from jobs where id = ${d.J} for update`);
        copied = settle(
          plan(copier).copyConfirm({
            copyId: uuidv7(),
            weekStart: THIS,
            fingerprint: preview.fingerprint,
          }),
        );
        await waitForLockWait(D.owner, '%from "jobs"%for share%');
        promoted = settle(
          call(d.second.who).people.setRole({ userId: personId, role: "admin" }),
        );
        // The promotion is done, or waits on a users row the copy holds.
        let done = false;
        void promoted.then(() => (done = true));
        for (let i = 0; !done && i < 200; i++) {
          const { rows } = await D.owner.execute<{ n: number }>(sql`
            select count(*)::int as n from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'
              and query ilike '%from "users"%for no key update%'
          `);
          if ((rows[0]?.n ?? 0) > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      });
      const [copy, role] = await Promise.all([copied, promoted]);
      // The week copied is past, so the promotion removes none of it.
      expect(role).toMatchObject({ result: "updated", shiftsRemoved: 0 });
      // The copy first: its one shift made. The promotion first: the person left out.
      const legal = [
        { result: "copied", created: 1 },
        {
          result: "stale",
          preview: expect.objectContaining({
            create: [],
            leftOut: [expect.objectContaining({ reason: "user_admin" })],
          }),
        },
      ];
      expect(legal).toContainEqual(copy);
      expect(await thisWeek(d.companyId)).toHaveLength(
        (copy as { result: string }).result === "copied" ? 1 : 0,
      );
    });
  });

  it("a failure part-way writes nothing", async () => {
    const d = await lastWeek();
    const preview = await plan(d.admin.who).copyPreview({ weekStart: THIS });
    // The third row of the one statement fails, on a guard made for this test alone.
    await D.owner.execute(sql`
      create function fail_copy_test() returns trigger language plpgsql as $$
      begin
        if new.work_date = '2026-11-11' and new.copy_id is not null then
          raise exception 'made to fail';
        end if;
        return new;
      end $$
    `);
    await D.owner.execute(sql`
      create trigger fail_copy_test before insert on shifts
      for each row execute function fail_copy_test()
    `);
    try {
      expect(
        await outcome(
          plan(d.admin.who).copyConfirm({
            copyId: uuidv7(),
            weekStart: THIS,
            fingerprint: preview.fingerprint,
          }),
        ),
      ).toBe("INTERNAL_SERVER_ERROR");
    } finally {
      await D.owner.execute(sql`drop trigger fail_copy_test on shifts`);
      await D.owner.execute(sql`drop function fail_copy_test()`);
    }
    expect(await thisWeek(d.companyId)).toEqual([]);
  });
});

// people.setRole, people.deactivate, people.reactivate — judged under one locking
// statement; the last active admin is never demoted or deactivated, two admins racing to do it
// to each other included; a deactivated account is no user and a reactivated one is itself
// again; admin only, a missing or foreign target one FORBIDDEN.
import { entries, jobs, shifts } from "@trader/db/schema";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@trader/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { addDays } from "../../src/contract/calendar";
import { workDate } from "../../src/labor/work-date";
import {
  appCaller,
  disposableDb,
  member,
  outcome,
  userRow,
  uuidv7,
  waitForLockWait,
  world,
  type World,
} from "../helpers";

// A database of its own (helpers.ts, disposableDb). Each test's world stays until the database
// is dropped.
let D: Awaited<ReturnType<typeof disposableDb>>;
let owner: Db;
let app: Db;
let w: World;

beforeAll(async () => {
  D = await disposableDb();
  owner = D.owner;
  app = D.app({ max: 4 });
}, 60_000);
beforeEach(async () => {
  w = await world(owner);
});
afterAll(async () => {
  await D.drop();
});

const people = (who: unknown) => appCaller(app, who).people;
const me = (who: unknown) => appCaller(app, who).me.get();

describe("people.setLocationStamps", () => {
  it("sets a person's stamps on, off, or back to the company's, and says unchanged", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    expect(await userRow(owner, worker.id)).toMatchObject({ location_stamps: null });
    for (const locationStamps of [false, true, null]) {
      expect(
        await people(admin.who).setLocationStamps({ userId: worker.id, locationStamps }),
      ).toMatchObject({ result: "updated", user: { id: worker.id, locationStamps } });
      expect(await userRow(owner, worker.id)).toMatchObject({
        location_stamps: locationStamps,
      });
      expect(
        await people(admin.who).setLocationStamps({ userId: worker.id, locationStamps }),
      ).toMatchObject({ result: "unchanged", user: { locationStamps } });
    }
  });

  it("is the admin's alone, and never reaches another company's person", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const other = await member(owner, w, "b", "worker");
    const off = { locationStamps: false };
    expect(
      await outcome(people(worker.who).setLocationStamps({ userId: worker.id, ...off })),
    ).toBe("FORBIDDEN");
    expect(
      await outcome(people(null).setLocationStamps({ userId: worker.id, ...off })),
    ).toBe("UNAUTHORIZED");
    expect(
      await outcome(people(admin.who).setLocationStamps({ userId: other.id, ...off })),
    ).toBe("FORBIDDEN");
    expect(
      await outcome(
        people(admin.who).setLocationStamps({ userId: crypto.randomUUID(), ...off }),
      ),
    ).toBe("FORBIDDEN");
    expect(await userRow(owner, worker.id)).toMatchObject({ location_stamps: null });
    expect(await userRow(owner, other.id)).toMatchObject({ location_stamps: null });
  });
});

describe("people.setRole", () => {
  it("changes a role, answers unchanged for the same one, and shows the row", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "updated", user: { id: worker.id, role: "admin" } });
    expect(await userRow(owner, worker.id)).toMatchObject({ role: "admin" });
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "unchanged", user: { id: worker.id, role: "admin" } });
  });

  it("removes, making a person admin, their shifts not started from today on, and says how many", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const other = await member(owner, w, "a", "worker", { label: "other" });
    const [job] = await owner
      .insert(jobs)
      .values({ companyId: w.a.companyId, customerId: w.a.customerId, name: "J" })
      .returning({ id: jobs.id });
    const today = workDate(new Date(), "America/New_York");
    const put = async (userId: string, day: string, hours = ["07:00", "15:30"]) =>
      (
        await owner
          .insert(shifts)
          .values({
            companyId: w.a.companyId,
            userId,
            jobId: job!.id,
            workDate: day,
            expectedStart: hours[0]!,
            expectedEnd: hours[1]!,
          })
          .returning({ id: shifts.id })
      )[0]!.id;
    const past = await put(worker.id, addDays(today, -1));
    const started = await put(worker.id, today, ["00:00", "06:00"]);
    await put(worker.id, today);
    await put(worker.id, addDays(today, 7));
    const someoneElse = await put(other.id, addDays(today, 1));
    // The early shift today was clocked in on: locked, it stays.
    const eventId = uuidv7();
    await owner.insert(entries).values({
      id: eventId,
      companyId: w.a.companyId,
      workerId: worker.id,
      jobId: job!.id,
      type: "started",
      clientTimestamp: new Date(),
      serverTimestamp: new Date(),
      clockSkewed: false,
      clockSkewMs: 0,
      schemaVersion: 1,
      timeSetByUser: false,
      capturedOffline: false,
      initiatorUserId: worker.id,
    });
    await owner
      .update(shifts)
      .set({ lockedAt: new Date(), lockedByEventId: eventId })
      .where(eq(shifts.id, started));

    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "updated", shiftsRemoved: 2, user: { role: "admin" } });
    const left = await owner
      .select({ id: shifts.id })
      .from(shifts)
      .where(eq(shifts.companyId, w.a.companyId));
    expect(left.map((s) => s.id).sort()).toEqual([past, started, someoneElse].sort());
    // Back to a worker, and admin again: nothing left to remove.
    await people(admin.who).setRole({ userId: worker.id, role: "worker" });
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "updated", shiftsRemoved: 0 });
  });

  it("refuses to demote the last active admin, a deactivated admin not counting", async () => {
    const admin = await member(owner, w, "a", "admin");
    await member(owner, w, "a", "admin", { deactivated: true });
    expect(await people(admin.who).setRole({ userId: admin.id, role: "worker" })).toEqual(
      {
        result: "rejected",
        code: "last_admin",
      },
    );
    expect(await userRow(owner, admin.id)).toMatchObject({ role: "admin" });
  });

  it("demotes an admin while another remains, then refuses the last one", async () => {
    const one = await member(owner, w, "a", "admin", { label: "one" });
    const two = await member(owner, w, "a", "admin", { label: "two" });
    expect(
      await people(one.who).setRole({ userId: two.id, role: "worker" }),
    ).toMatchObject({
      result: "updated",
    });
    expect(await people(one.who).setRole({ userId: one.id, role: "worker" })).toEqual({
      result: "rejected",
      code: "last_admin",
    });
    // Promotion is always allowed; the demoted admin is a worker now, so it cannot call.
    expect(
      await outcome(people(two.who).setRole({ userId: two.id, role: "admin" })),
    ).toBe("FORBIDDEN");
    expect(
      await people(one.who).setRole({ userId: two.id, role: "admin" }),
    ).toMatchObject({
      result: "updated",
      user: { role: "admin" },
    });
  });
});

describe("people.deactivate and people.reactivate", () => {
  it("makes the account no user, then itself again with the same id and login", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    expect((await me(worker.who)).id).toBe(worker.id);
    const off = await people(admin.who).deactivate({ userId: worker.id });
    expect(off).toMatchObject({ result: "updated", user: { id: worker.id } });
    if (off.result !== "updated") throw new Error("unreachable");
    expect(off.user.deactivatedAt).toBeInstanceOf(Date);
    expect(await outcome(me(worker.who))).toBe("UNAUTHORIZED");
    expect(await people(admin.who).deactivate({ userId: worker.id })).toMatchObject({
      result: "unchanged",
    });
    expect(await people(admin.who).reactivate({ userId: worker.id })).toMatchObject({
      result: "updated",
      user: { id: worker.id, deactivatedAt: null },
    });
    expect((await me(worker.who)).id).toBe(worker.id);
    expect(await people(admin.who).reactivate({ userId: worker.id })).toMatchObject({
      result: "unchanged",
    });
  });

  it("keeps an unbound invitation an invitation across deactivation", async () => {
    const admin = await member(owner, w, "a", "admin");
    await people(admin.who).deactivate({ userId: w.a.inviteId });
    await people(admin.who).reactivate({ userId: w.a.inviteId });
    expect(await userRow(owner, w.a.inviteId)).toMatchObject({
      identity_subject: null,
      deactivated_at: null,
    });
  });

  it("refuses to deactivate the last active admin, and lets one go while another stays", async () => {
    const one = await member(owner, w, "a", "admin", { label: "one" });
    expect(await people(one.who).deactivate({ userId: one.id })).toEqual({
      result: "rejected",
      code: "last_admin",
    });
    const two = await member(owner, w, "a", "admin", { label: "two" });
    expect(await people(one.who).deactivate({ userId: one.id })).toMatchObject({
      result: "updated",
    });
    expect(await outcome(people(one.who).deactivate({ userId: two.id }))).toBe(
      "UNAUTHORIZED",
    );
    expect(await people(two.who).deactivate({ userId: two.id })).toEqual({
      result: "rejected",
      code: "last_admin",
    });
  });
});

describe("two admins racing to demote each other", () => {
  // As context.test.ts's race(): the owner holds the lower-id admin row FOR UPDATE until both
  // calls are blocked in their locking statement at that row, then releases. Whichever runs
  // first demotes the other; the other re-reads itself demoted and is FORBIDDEN, or finds no
  // other admin and is `last_admin`. Either way one admin remains.
  it("leaves exactly one active admin", async () => {
    const x = await member(owner, w, "a", "admin", { label: "x" });
    const y = await member(owner, w, "a", "admin", { label: "y" });
    const lower = [x.id, y.id].sort()[0]!;
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const holder = owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${lower} for update`);
      await released;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const answer = (call: Promise<unknown>) =>
      call.then(
        (v) => v,
        (e: { code?: string }) => e.code ?? "THROWN",
      );
    const results = [
      answer(people(x.who).setRole({ userId: y.id, role: "worker" })),
      answer(people(y.who).setRole({ userId: x.id, role: "worker" })),
    ];
    await waitForLockWait(owner, "select%for no key update%", { n: 2 });
    release();
    await holder;
    const settled = await Promise.all(results);
    const updated = settled.filter(
      (r) =>
        typeof r === "object" &&
        r !== null &&
        (r as { result: string }).result === "updated",
    );
    expect(updated).toHaveLength(1);
    const loser = settled.find((r) => r !== updated[0]);
    expect([{ result: "rejected", code: "last_admin" }, "FORBIDDEN"]).toContainEqual(
      loser,
    );
    const roles = [
      (await userRow(owner, x.id))!.role,
      (await userRow(owner, y.id))!.role,
    ];
    expect(roles.filter((r) => r === "admin")).toHaveLength(1);
  });
});

describe("gates and targets", () => {
  it("is admin only and answers FORBIDDEN for a missing or foreign target", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    for (const call of [
      () => people(worker.who).setRole({ userId: worker.id, role: "admin" }),
      () => people(worker.who).deactivate({ userId: admin.id }),
      () => people(worker.who).reactivate({ userId: admin.id }),
    ]) {
      expect(await outcome(call())).toBe("FORBIDDEN");
    }
    expect(await outcome(people(null).deactivate({ userId: worker.id }))).toBe(
      "UNAUTHORIZED",
    );
    for (const userId of [w.b.boundId, crypto.randomUUID()]) {
      expect(await outcome(people(admin.who).setRole({ userId, role: "worker" }))).toBe(
        "FORBIDDEN",
      );
      expect(await outcome(people(admin.who).deactivate({ userId }))).toBe("FORBIDDEN");
      expect(await outcome(people(admin.who).reactivate({ userId }))).toBe("FORBIDDEN");
    }
    expect(await userRow(owner, w.b.boundId)).toMatchObject({ deactivated_at: null });
  });
});

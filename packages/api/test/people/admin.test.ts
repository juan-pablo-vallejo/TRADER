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
}, 60_000);

const people = (who: unknown) => appCaller(app, who).people;
const me = (who: unknown) => appCaller(app, who).me.get();

async function jobIn(company: "a" | "b" = "a") {
  const [job] = await owner
    .insert(jobs)
    .values({
      companyId: w[company].companyId,
      customerId: w[company].customerId,
      name: "J",
    })
    .returning({ id: jobs.id });
  return job!.id;
}

// One labor event of the person's own, written by the owner, committed.
async function clocked(
  workerId: string,
  jobId: string,
  type: "started" | "paused" | "resumed" | "ended",
  at: Date,
) {
  await owner.insert(entries).values({
    id: uuidv7(),
    companyId: w.a.companyId,
    workerId,
    jobId,
    type,
    clientTimestamp: at,
    serverTimestamp: at,
    clockSkewed: false,
    clockSkewMs: 0,
    schemaVersion: 1,
    timeSetByUser: false,
    capturedOffline: false,
    initiatorUserId: workerId,
  });
}

// The person's own start, as their phone sends it: captured offline, so the schedule's
// setting never decides it.
const clockIn = (who: unknown, workerId: string, jobId: string) =>
  appCaller(app, who).sync.push({
    protocolVersion: 1,
    deviceNow: new Date(),
    records: [
      {
        id: uuidv7(),
        kind: "labor_event",
        schemaVersion: 1,
        payload: {
          workerId,
          jobId,
          type: "started",
          clientTimestamp: new Date(Date.now() - 1000),
          location: null,
          timeSetByUser: false,
          capturedOffline: true,
        },
      },
    ],
  });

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

  // The failure: a panel left open on "as the company" put that back over another admin's
  // Off, and said Saved.
  it("goes over no setting made since the one seen: it answers what is stored, and a second press goes through", async () => {
    const admin = await member(owner, w, "a", "admin");
    const second = await member(owner, w, "a", "admin", { label: "second" });
    const worker = await member(owner, w, "a", "worker");
    const set = (
      by: typeof admin,
      seen: boolean | null,
      locationStamps: boolean | null,
    ) =>
      people(by.who).setLocationStamps({
        userId: worker.id,
        locationStamps,
        seen: { locationStamps: seen },
      });
    expect(await set(second, null, false)).toMatchObject({ result: "updated" });
    expect(await set(admin, null, true)).toMatchObject({
      result: "rejected",
      code: "stale",
      user: { id: worker.id, locationStamps: false },
    });
    expect(await userRow(owner, worker.id)).toMatchObject({ location_stamps: false });
    // Another admin's, already what is asked for, is no conflict; nor is a resend.
    expect(await set(admin, null, false)).toMatchObject({ result: "unchanged" });
    expect(await set(admin, false, true)).toMatchObject({ result: "updated" });
    expect(await set(admin, false, true)).toMatchObject({ result: "unchanged" });
    expect(await userRow(owner, worker.id)).toMatchObject({ location_stamps: true });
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

describe("people.setArrival", () => {
  it("is off until an admin turns it on for a worker, and the same call twice writes once", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    expect(await userRow(owner, worker.id)).toMatchObject({ arrival_offer: false });
    for (const arrivalOffer of [true, false]) {
      expect(
        await people(admin.who).setArrival({ userId: worker.id, arrivalOffer }),
      ).toMatchObject({ result: "updated", user: { id: worker.id, arrivalOffer } });
      expect(await userRow(owner, worker.id)).toMatchObject({
        arrival_offer: arrivalOffer,
      });
      expect(
        await people(admin.who).setArrival({ userId: worker.id, arrivalOffer }),
      ).toMatchObject({ result: "unchanged", user: { arrivalOffer } });
    }
  });

  it("is never turned on for an admin, and making a worker an admin turns theirs off", async () => {
    const admin = await member(owner, w, "a", "admin");
    const second = await member(owner, w, "a", "admin", { label: "second" });
    const worker = await member(owner, w, "a", "worker");
    const on = { arrivalOffer: true };
    expect(await people(admin.who).setArrival({ userId: second.id, ...on })).toEqual({
      result: "rejected",
      code: "not_a_worker",
    });
    expect(await people(admin.who).setArrival({ userId: admin.id, ...on })).toEqual({
      result: "rejected",
      code: "not_a_worker",
    });
    expect(await userRow(owner, second.id)).toMatchObject({ arrival_offer: false });
    await people(admin.who).setArrival({ userId: worker.id, ...on });
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "updated", user: { arrivalOffer: false } });
    expect(await userRow(owner, worker.id)).toMatchObject({ arrival_offer: false });
    // Made a worker again, it is off until an admin turns it on again.
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "worker" }),
    ).toMatchObject({ result: "updated", user: { arrivalOffer: false } });
  });

  it("is the admin's alone, and never reaches another company's person", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const other = await member(owner, w, "b", "worker");
    const on = { arrivalOffer: true };
    expect(
      await outcome(people(worker.who).setArrival({ userId: worker.id, ...on })),
    ).toBe("FORBIDDEN");
    expect(await outcome(people(null).setArrival({ userId: worker.id, ...on }))).toBe(
      "UNAUTHORIZED",
    );
    expect(await outcome(people(admin.who).setArrival({ userId: other.id, ...on }))).toBe(
      "FORBIDDEN",
    );
    expect(
      await outcome(people(admin.who).setArrival({ userId: crypto.randomUUID(), ...on })),
    ).toBe("FORBIDDEN");
    expect(await userRow(owner, worker.id)).toMatchObject({ arrival_offer: false });
    expect(await userRow(owner, other.id)).toMatchObject({ arrival_offer: false });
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
    // And clocked out: a person on the clock is not made an admin.
    await clocked(worker.id, job!.id, "ended", new Date(Date.now() + 1000));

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

  it("refuses to make a person on the clock an admin, and makes them one once their time ends", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const job = await jobIn();
    const t = Date.now() - 3_600_000;
    await clocked(worker.id, job, "started", new Date(t));
    await clocked(worker.id, job, "paused", new Date(t + 60_000));
    const onTheClock = { result: "rejected", code: "on_the_clock" };
    expect(await people(admin.who).setRole({ userId: worker.id, role: "admin" })).toEqual(
      onTheClock,
    );
    await clocked(worker.id, job, "resumed", new Date(t + 120_000));
    expect(await people(admin.who).setRole({ userId: worker.id, role: "admin" })).toEqual(
      onTheClock,
    );
    expect(await userRow(owner, worker.id)).toMatchObject({ role: "worker" });
    await clocked(worker.id, job, "ended", new Date(t + 180_000));
    expect(
      await people(admin.who).setRole({ userId: worker.id, role: "admin" }),
    ).toMatchObject({ result: "updated", user: { role: "admin" } });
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
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const holder = owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${lower} for update`);
      held();
      await released;
    });
    // The holder has its lock before the calls start; if it failed, that is the failure.
    await Promise.race([holding, holder]);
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

describe("a promotion racing the person's own clock-in", () => {
  // The owner holds the worker's timeline lock (labor/timeline.ts) while both calls start, in
  // the order given; each waits where the other's locks put it, users rows before the
  // timeline lock in both. The one that reaches the users rows first wins: a clock-in first
  // leaves a worker on the clock and the promotion `on_the_clock`; a promotion first leaves
  // an admin and the clock-in `not_permitted`. Never an admin with a session open.
  const settle = (call: Promise<unknown>) =>
    call.then(
      (v) => v,
      (e: { code?: string }) => e.code ?? "THROWN",
    );

  async function race(first: "clockIn" | "setRole") {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const job = await jobIn();
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const holder = owner.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${worker.id}::uuid::text, 0))`,
      );
      held();
      await released;
    });
    await holding;
    const start = () => settle(clockIn(worker.who, worker.id, job));
    const promote = () =>
      settle(people(admin.who).setRole({ userId: worker.id, role: "admin" }));
    let pushed: Promise<unknown>;
    let promoted: Promise<unknown>;
    if (first === "clockIn") {
      pushed = start();
      await waitForLockWait(owner, "%pg_advisory_xact_lock%");
      promoted = promote();
      await waitForLockWait(owner, "select%for no key update%");
    } else {
      promoted = promote();
      await waitForLockWait(owner, "%pg_advisory_xact_lock%");
      pushed = start();
      await waitForLockWait(owner, '%from "users"%for share%');
    }
    release();
    await holder;
    const results = await Promise.all([pushed, promoted]);
    const role = (await userRow(owner, worker.id))!.role;
    const events = await owner
      .select({ type: entries.type })
      .from(entries)
      .where(eq(entries.workerId, worker.id));
    return { push: results[0], setRole: results[1], role, events };
  }

  it("a clock-in first: the worker stays a worker, on the clock", async () => {
    const r = await race("clockIn");
    expect(r.push).toMatchObject({ results: [{ result: "accepted" }] });
    expect(r.setRole).toEqual({ result: "rejected", code: "on_the_clock" });
    expect(r.role).toBe("worker");
    expect(r.events).toEqual([{ type: "started" }]);
  });

  it("a promotion first: an admin, and the clock-in refused", async () => {
    const r = await race("setRole");
    expect(r.setRole).toMatchObject({ result: "updated", user: { role: "admin" } });
    expect(r.push).toMatchObject({
      results: [{ result: "rejected", code: "not_permitted" }],
    });
    expect(r.role).toBe("admin");
    expect(r.events).toEqual([]);
  });
});

describe("a promotion racing the office's schedule", () => {
  // The owner holds the person's users row FOR UPDATE while both calls start, in the order
  // given, and wait on it: shift.create and shift.update take it FOR SHARE, setRole FOR NO KEY
  // UPDATE, each before any day lock. Whichever goes first, the person ends an admin with no
  // unstarted shift from today on.
  const settle = (call: Promise<unknown>) =>
    call.then(
      (v) => v,
      (e: { code?: string }) => e.code ?? "THROWN",
    );

  async function race(
    personId: string,
    calls: [() => Promise<unknown>, () => Promise<unknown>],
  ) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (held = resolve));
    const holder = owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from users where id = ${personId} for update`);
      held();
      await released;
    });
    await holding;
    const first = settle(calls[0]());
    await waitForLockWait(owner, '%from "users"%for %', { n: 1 });
    const second = settle(calls[1]());
    await waitForLockWait(owner, '%from "users"%for %', { n: 2 });
    release();
    await holder;
    return Promise.all([first, second]);
  }

  async function comingShifts(personId: string) {
    const today = workDate(new Date(), "America/New_York");
    const rows = await owner
      .select({ workDate: shifts.workDate, lockedAt: shifts.lockedAt })
      .from(shifts)
      .where(eq(shifts.userId, personId));
    return rows.filter((s) => s.workDate >= today && s.lockedAt === null);
  }

  for (const order of ["create first", "setRole first"] as const) {
    it(`setRole against shift.create, ${order}: user_admin, or the shift made then removed`, async () => {
      const admin = await member(owner, w, "a", "admin");
      const worker = await member(owner, w, "a", "worker");
      const job = await jobIn();
      const day = addDays(workDate(new Date(), "America/New_York"), 2);
      const create = () =>
        appCaller(app, admin.who).shift.create({
          userId: worker.id,
          jobId: job,
          expectedStart: "07:00",
          expectedEnd: "15:00",
          days: [{ id: uuidv7(), workDate: day }],
        });
      const promote = () =>
        people(admin.who).setRole({ userId: worker.id, role: "admin" });
      const [created, promoted] =
        order === "create first"
          ? await race(worker.id, [create, promote])
          : (await race(worker.id, [promote, create])).reverse();
      expect(promoted).toMatchObject({ result: "updated", user: { role: "admin" } });
      const said = created as {
        result: string;
        code?: string;
        days?: { result: string }[];
      };
      const legal = [
        ["user_admin", 0],
        ["created", 1],
      ];
      expect(legal).toContainEqual([
        said.code ?? said.days?.map((d) => d.result).join(),
        (promoted as { shiftsRemoved: number }).shiftsRemoved,
      ]);
      expect(await comingShifts(worker.id)).toEqual([]);
    });

    it(`setRole against shift.update moving the shift to another day, ${order === "create first" ? "update first" : "setRole first"}: the shift removed either way`, async () => {
      const admin = await member(owner, w, "a", "admin");
      const worker = await member(owner, w, "a", "worker");
      const job = await jobIn();
      const today = workDate(new Date(), "America/New_York");
      const id = uuidv7();
      await owner.insert(shifts).values({
        id,
        companyId: w.a.companyId,
        userId: worker.id,
        jobId: job,
        workDate: addDays(today, 1),
        expectedStart: "07:00",
        expectedEnd: "15:00",
      });
      const move = () =>
        appCaller(app, admin.who).shift.update({
          shiftId: id,
          workDate: addDays(today, 3),
          expectedStart: "07:00",
          expectedEnd: "15:00",
        });
      const promote = () =>
        people(admin.who).setRole({ userId: worker.id, role: "admin" });
      const [moved, promoted] =
        order === "create first"
          ? await race(worker.id, [move, promote])
          : (await race(worker.id, [promote, move])).reverse();
      expect(promoted).toMatchObject({
        result: "updated",
        user: { role: "admin" },
        shiftsRemoved: 1,
      });
      // Moved first and then removed, or gone by the time the move reads it again.
      expect([{ result: "updated" }, "FORBIDDEN"]).toContainEqual(moved);
      expect(await comingShifts(worker.id)).toEqual([]);
    });
  }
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

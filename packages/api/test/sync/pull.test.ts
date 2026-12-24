// sync.pull (sync/pull.ts) through the application's router, against Postgres,
// in rolled-back owner transactions as trader_app under the tenant. What it must never hold:
// another worker's labor, coordinates or contact details.
import { companies, shifts, jobs, users, entries } from "@trader/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import type { Tx } from "../../src/core/context";
import { workDate } from "../../src/labor/work-date";
import {
  appCallerIn,
  asTenant,
  boundIn,
  workDayIn,
  ownerDb,
  rejection,
  rolledBack,
  uuidv7,
} from "../helpers";

const owner = ownerDb();
afterAll(async () => {
  await owner.$client.end();
});

const NY = "America/New_York";
const DAY = 86_400_000;

// Noon in New York, `n` calendar days before today there (16:30 UTC is noon ± DST).
function noonDaysAgo(n: number): Date {
  const today = workDate(new Date(), NY);
  const d = new Date(`${today}T16:30:00Z`);
  return new Date(d.getTime() - n * DAY);
}

async function world(tx: Tx) {
  const d = await workDayIn(tx);
  const w = await boundIn(tx, d.companyId, "worker");
  return { ...d, w };
}

// One event as the owner writes it, initiated by `by`.
async function event(
  tx: Tx,
  d: { companyId: string },
  e: {
    worker: string;
    job: string;
    type: "started" | "ended";
    at: Date;
    by?: string;
    flags?: (typeof entries.$inferInsert)["flags"];
  },
) {
  const id = uuidv7(e.at.getTime());
  await tx.insert(entries).values({
    id,
    companyId: d.companyId,
    workerId: e.worker,
    jobId: e.job,
    type: e.type,
    clientTimestamp: e.at,
    serverTimestamp: e.at,
    clockSkewed: false,
    clockSkewMs: 0,
    locationLat: 41.8,
    locationLng: -71.4,
    schemaVersion: 1,
    timeSetByUser: false,
    capturedOffline: false,
    initiatorUserId: e.by ?? e.worker,
    flags: e.flags ?? [],
  });
  return id;
}

async function session(
  tx: Tx,
  d: { companyId: string },
  worker: string,
  job: string,
  start: Date,
  by?: string,
) {
  const s = await event(tx, d, { worker, job, type: "started", at: start, by });
  const e = await event(tx, d, {
    worker,
    job,
    type: "ended",
    at: new Date(start.getTime() + 3_600_000),
    by,
  });
  return [s, e];
}

const pull = (tx: Tx, who: unknown) =>
  appCallerIn(tx, who).sync.pull({ protocolVersion: 1 });

describe("sync.pull — who may call", () => {
  it("answers UNAUTHORIZED without an identity and to a deactivated account; refuses protocol 2", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      await asTenant(tx, d.companyId);
      expect(await rejection(pull(tx, null))).toMatchObject({ code: "UNAUTHORIZED" });
      expect(
        await rejection(
          appCallerIn(tx, d.w.who).sync.pull({ protocolVersion: 2 } as never),
        ),
      ).toMatchObject({ code: "BAD_REQUEST" });
      await tx.execute(sql`reset role`);
      await tx
        .update(users)
        .set({ deactivatedAt: new Date() })
        .where(eq(users.id, d.w.id));
      await asTenant(tx, d.companyId);
      expect(await rejection(pull(tx, d.w.who))).toMatchObject({ code: "UNAUTHORIZED" });
    });
  });
});

describe("sync.pull — own labor only", () => {
  it("holds the caller's own sessions and events, whoever recorded them, and no one else's", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const other = await workDayIn(tx);
      const mine = await session(tx, d, d.w.id, d.J, noonDaysAgo(1));
      const byAnother = await session(tx, d, d.w.id, d.J, noonDaysAgo(2), d.userId);
      await session(tx, d, d.w1, d.J, noonDaysAgo(1));
      await session(tx, d, d.w2, d.J, noonDaysAgo(1), d.userId);
      await session(tx, other, other.w1, other.J, noonDaysAgo(1));
      await asTenant(tx, d.companyId);
      const snap = await pull(tx, d.w.who);
      expect(snap.events.map((e) => e.id).sort()).toEqual([...mine, ...byAnother].sort());
      expect(snap.sessions.map((s) => s.rootEventId).sort()).toEqual(
        [mine[0], byAnother[0]].sort(),
      );
      expect(snap.sessions[0]).toMatchObject({
        state: "ended",
        workedMs: 3_600_000,
        voided: false,
      });
      // Initiating an event for somebody makes none of it the initiator's own.
      const initiatorSnap = await pull(tx, d.who);
      expect(initiatorSnap.events).toEqual([]);
      expect(Object.keys(snap.events[0]!).sort()).toEqual(
        [
          "clientTimestamp",
          "clockSkewed",
          "correctsEventId",
          "flags",
          "id",
          "jobId",
          "serverTimestamp",
          "type",
          "voidsEventId",
        ].sort(),
      );
    });
  });

  it("keeps the last 14 days in the company's zone, and an open session whatever its age", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const in13 = await session(tx, d, d.w.id, d.J, noonDaysAgo(13));
      await session(tx, d, d.w.id, d.J, noonDaysAgo(14));
      await session(tx, d, d.w.id, d.J, noonDaysAgo(30));
      // Another worker, clocked in 20 days ago and never out.
      const v = await boundIn(tx, d.companyId, "worker");
      await session(tx, d, v.id, d.J, noonDaysAgo(25));
      const open = await event(tx, d, {
        worker: v.id,
        job: d.J,
        type: "started",
        at: noonDaysAgo(20),
      });
      await asTenant(tx, d.companyId);
      expect((await pull(tx, d.w.who)).sessions.map((s) => s.rootEventId)).toEqual([
        in13[0],
      ]);
      const snap = await pull(tx, v.who);
      expect(snap.sessions.map((s) => s.rootEventId)).toEqual([open]);
      expect(snap.sessions[0]).toMatchObject({ state: "working", endedAt: null });
      expect(snap.events.map((e) => e.id)).toEqual([open]);
    });
  });

  it("tells each event's flags, as stored with it", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const a = await event(tx, d, {
        worker: d.w.id,
        job: d.J,
        type: "started",
        at: noonDaysAgo(1),
        flags: ["offline", "unscheduled"],
      });
      const b = await event(tx, d, {
        worker: d.w.id,
        job: d.J,
        type: "ended",
        at: new Date(noonDaysAgo(1).getTime() + 3_600_000),
      });
      await asTenant(tx, d.companyId);
      const snap = await pull(tx, d.w.who);
      const flags = new Map(snap.events.map((x) => [x.id, x.flags]));
      expect([a, b].map((id) => flags.get(id))).toEqual([["offline", "unscheduled"], []]);
      // Flagged, and counted all the same.
      expect(snap.sessions[0]).toMatchObject({ state: "ended", workedMs: 3_600_000 });
    });
  });
});

describe("sync.pull — reference data", () => {
  it("lists every job that is not archived, the same for a worker and an admin who worked on no other", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const [j3] = await tx
        .insert(jobs)
        .values({
          companyId: d.companyId,
          customerId: d.customerId,
          name: "J3",
          status: "archived",
        })
        .returning({ id: jobs.id });
      await tx
        .update(jobs)
        .set({ locationLat: 41.8, locationLng: -71.4, locationRadiusM: 200 })
        .where(eq(jobs.id, d.J));
      await tx.update(jobs).set({ status: "complete" }).where(eq(jobs.id, d.K));
      const admin = await boundIn(tx, d.companyId, "admin");
      const other = await workDayIn(tx);
      await asTenant(tx, d.companyId);
      const jobIds = async (who: unknown) =>
        (await pull(tx, who)).jobs.map((j) => j.id).sort();
      for (const who of [d.w.who, d.who, admin.who]) {
        expect(await jobIds(who)).toEqual([d.J, d.K].sort());
        expect(await jobIds(who)).not.toContain(j3!.id);
        expect(await jobIds(who)).not.toContain(other.J);
      }
      const [job] = (await pull(tx, d.w.who)).jobs;
      expect(Object.keys(job!).sort()).toEqual([
        "address",
        "id",
        "name",
        "notes",
        "place",
        "status",
      ]);
    });
  });

  // The failure: a job archived after somebody worked there left their own hours with a dash
  // for its name, and no job at all on Today for one still on the clock there.
  it("lists the jobs of the caller's own sessions it holds as well, archived ones by that status", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const archived = async (name: string) =>
        (
          await tx
            .insert(jobs)
            .values({
              companyId: d.companyId,
              customerId: d.customerId,
              name,
              status: "archived",
            })
            .returning({ id: jobs.id })
        )[0]!.id;
      const worked = await archived("worked on yesterday");
      const stillOn = await archived("still on the clock, from 20 days ago");
      const longAgo = await archived("worked on 20 days ago");
      const anothers = await archived("another worker's yesterday");
      await archived("nobody's");
      await session(tx, d, d.w.id, worked, noonDaysAgo(1));
      await session(tx, d, d.w.id, longAgo, noonDaysAgo(20));
      await session(tx, d, d.w1, anothers, noonDaysAgo(1));
      const v = await boundIn(tx, d.companyId, "worker");
      await event(tx, d, {
        worker: v.id,
        job: stillOn,
        type: "started",
        at: noonDaysAgo(20),
      });
      await asTenant(tx, d.companyId);
      const statuses = async (who: unknown) =>
        Object.fromEntries((await pull(tx, who)).jobs.map((j) => [j.id, j.status]));
      expect(await statuses(d.w.who)).toEqual({
        [d.J]: "open",
        [d.K]: "open",
        [worked]: "archived",
      });
      expect(await statuses(v.who)).toEqual({
        [d.J]: "open",
        [d.K]: "open",
        [stillOn]: "archived",
      });
      // Every session has its job beside it.
      for (const who of [d.w.who, v.who]) {
        const snap = await pull(tx, who);
        const named = new Set(snap.jobs.map((j) => j.id));
        expect(snap.sessions.length).toBeGreaterThan(0);
        expect(snap.sessions.filter((s) => !named.has(s.jobId))).toEqual([]);
      }
    });
  });

  it("says who the caller is, by id, role and name, and their company", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const admin = await boundIn(tx, d.companyId, "admin");
      await asTenant(tx, d.companyId);
      const snap = await pull(tx, d.who);
      expect(snap.me).toEqual({ id: d.userId, role: "worker", name: "Rolled" });
      expect(snap.company).toEqual({
        name: expect.stringMatching(/^Rolled Co /),
        timezone: NY,
        phone: null,
      });
      expect((await pull(tx, admin.who)).me).toMatchObject({
        id: admin.id,
        role: "admin",
      });
    });
  });

  it("tells the phone the office's number, each job's notes, and whether its own taps are stamped", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      await tx
        .update(companies)
        .set({ phone: "401-555-0100" })
        .where(eq(companies.id, d.companyId));
      await tx.update(jobs).set({ notes: "Gate code 4411." }).where(eq(jobs.id, d.J));
      await tx.insert(shifts).values({
        companyId: d.companyId,
        userId: d.w.id,
        jobId: d.J,
        workDate: workDate(new Date(), NY),
        expectedStart: "07:00",
        expectedEnd: "15:30",
      });
      const stamps = async (company: boolean, person: boolean | null) => {
        await tx.execute(sql`reset role`);
        await tx
          .update(companies)
          .set({ locationStamps: company })
          .where(eq(companies.id, d.companyId));
        await tx
          .update(users)
          .set({ locationStamps: person })
          .where(eq(users.id, d.w.id));
        await asTenant(tx, d.companyId);
        return (await pull(tx, d.w.who)).locationStamps;
      };
      // As the company, until the person has a setting of their own; then theirs.
      expect(await stamps(true, null)).toBe(true);
      expect(await stamps(false, null)).toBe(false);
      expect(await stamps(false, true)).toBe(true);
      expect(await stamps(true, false)).toBe(false);
      const snap = await pull(tx, d.w.who);
      expect(snap.company.phone).toBe("401-555-0100");
      expect(snap.jobs.find((j) => j.id === d.J)).toMatchObject({
        notes: "Gate code 4411.",
      });
      expect(snap.jobs.find((j) => j.id === d.K)).toMatchObject({ notes: null });
      expect(snap.shifts.map((s) => s.job)).toEqual([
        expect.objectContaining({ id: d.J, notes: "Gate code 4411." }),
      ]);
      // Another person's setting is their own.
      expect((await pull(tx, d.who)).locationStamps).toBe(true);
    });
  });
});

describe("sync.pull: the clock by notification", () => {
  it("is on only for a worker an admin turned it on for, whose taps are stamped", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const offered = async (set: {
        arrivalOffer: boolean;
        company: boolean;
        person: boolean | null;
        role?: "worker" | "admin";
      }) => {
        await tx.execute(sql`reset role`);
        await tx
          .update(companies)
          .set({ locationStamps: set.company })
          .where(eq(companies.id, d.companyId));
        await tx
          .update(users)
          .set({
            arrivalOffer: set.arrivalOffer,
            locationStamps: set.person,
            role: set.role ?? "worker",
          })
          .where(eq(users.id, d.w.id));
        await asTenant(tx, d.companyId);
        return (await pull(tx, d.w.who)).arrivalOffer;
      };
      // Off until an admin turns it on.
      expect(await offered({ arrivalOffer: false, company: true, person: null })).toBe(
        false,
      );
      expect(await offered({ arrivalOffer: true, company: true, person: null })).toBe(
        true,
      );
      // On for a person whose stamps are off, the company's switch or their own, it stays off.
      expect(await offered({ arrivalOffer: true, company: false, person: null })).toBe(
        false,
      );
      expect(await offered({ arrivalOffer: true, company: true, person: false })).toBe(
        false,
      );
      expect(await offered({ arrivalOffer: true, company: false, person: true })).toBe(
        true,
      );
      // An admin never clocks, whatever the column holds.
      expect(
        await offered({ arrivalOffer: true, company: true, person: null, role: "admin" }),
      ).toBe(false);
      // Another person's setting is their own.
      expect((await pull(tx, d.who)).arrivalOffer).toBe(false);
    });
  });
});

describe("sync.pull: places", () => {
  it("carries each job's place, on the job list and on a shift's job, or null", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      await tx
        .update(jobs)
        .set({
          locationLat: 41.8,
          locationLng: -71.4,
          locationRadiusM: 250,
          locationSource: "google",
          placeId: "ChIJ-pulled",
          locatedAt: new Date(),
        })
        .where(eq(jobs.id, d.J));
      await tx.insert(shifts).values({
        companyId: d.companyId,
        userId: d.w.id,
        jobId: d.J,
        workDate: workDate(new Date(), NY),
        expectedStart: "07:00",
        expectedEnd: "15:30",
      });
      await asTenant(tx, d.companyId);
      const snap = await pull(tx, d.w.who);
      const place = { lat: 41.8, lng: -71.4, radiusM: 250 };
      expect(snap.jobs.find((j) => j.id === d.J)?.place).toEqual(place);
      expect(snap.jobs.find((j) => j.id === d.K)?.place).toBeNull();
      expect(snap.shifts.map((s) => s.job.place)).toEqual([place]);
    });
  });

  it("omits a google place read more than 30 days ago, on the job list and on a shift's job; keeps a newer one, and a pasted or phone one of any age", async () => {
    await rolledBack(owner, async (tx) => {
      const d = await world(tx);
      const located = async (
        name: string,
        source: "google" | "pasted" | "phone",
        days: number,
      ) =>
        (
          await tx
            .insert(jobs)
            .values({
              companyId: d.companyId,
              customerId: d.customerId,
              name,
              locationLat: 41.8,
              locationLng: -71.4,
              locationRadiusM: 250,
              locationSource: source,
              placeId: source === "google" ? `ChIJ-${name}` : null,
              locatedAt: new Date(Date.now() - days * DAY),
            })
            .returning({ id: jobs.id })
        )[0]!.id;
      const aged = await located("aged", "google", 31);
      const kept = await located("kept", "google", 29);
      const pasted = await located("pasted", "pasted", 400);
      const phone = await located("phone", "phone", 400);
      await tx.insert(shifts).values({
        companyId: d.companyId,
        userId: d.w.id,
        jobId: aged,
        workDate: workDate(new Date(), NY),
        expectedStart: "07:00",
        expectedEnd: "15:30",
      });
      await asTenant(tx, d.companyId);
      const snap = await pull(tx, d.w.who);
      const place = { lat: 41.8, lng: -71.4, radiusM: 250 };
      const placeOf = (id: string) => snap.jobs.find((j) => j.id === id)?.place;
      expect(placeOf(aged)).toBeNull();
      expect(placeOf(kept)).toEqual(place);
      expect(placeOf(pasted)).toEqual(place);
      expect(placeOf(phone)).toEqual(place);
      expect(snap.shifts.map((s) => s.job.place)).toEqual([null]);
    });
  });
});

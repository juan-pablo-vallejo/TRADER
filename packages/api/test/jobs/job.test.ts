// job.list, create, update, setStatus — a job under an active customer, judged
// under FOR SHARE; its customer immutable once invoiced; an update that writes the facts it is
// given and stops where one changed since its form opened; any status writable, archived
// reversible, and leaving archived re-judging the customer so a deactivated one never regains
// a live job; admin only, a missing or foreign id one FORBIDDEN; a caller deactivated mid-call
// UNAUTHORIZED.
import { customers, invoices, jobs } from "@trader/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { appRouter } from "../../src/router";
import {
  appCaller,
  appDb,
  failure,
  http,
  member,
  outcome,
  ownerDb,
  waitForLockWait,
  world,
  type World,
  uuidv7,
} from "../helpers";

const owner = ownerDb();
const app = appDb({ max: 4 });
let w: World;

beforeEach(async () => {
  w = await world(owner);
});
afterEach(async () => {
  await w.cleanup();
});
afterAll(async () => {
  await app.$client.end();
  await owner.$client.end();
});

const job = (who: unknown) => appCaller(app, who).job;
// A create as the office sends it: with an id of its own.
const create = (who: unknown, input: Omit<CreateInput, "id">) =>
  appCaller(app, who).job.create({ id: uuidv7(), ...input });

type CreateInput = Parameters<ReturnType<typeof job>["create"]>[0];

async function jobIn(
  company: "a" | "b",
  o: {
    name?: string;
    status?: "open" | "complete" | "archived";
  } = {},
) {
  const [row] = await owner
    .insert(jobs)
    .values({
      companyId: w[company].companyId,
      customerId: w[company].customerId,
      name: o.name ?? "Job",
      status: o.status ?? "open",
    })
    .returning({ id: jobs.id });
  return row!.id;
}

const jobRow = async (id: string) =>
  (
    await owner
      .select({
        customerId: jobs.customerId,
        status: jobs.status,
        name: jobs.name,
        lat: jobs.locationLat,
      })
      .from(jobs)
      .where(eq(jobs.id, id))
  )[0];

const deactivateCustomer = (id: string) =>
  owner.update(customers).set({ deactivatedAt: new Date() }).where(eq(customers.id, id));

describe("job.list", () => {
  it("lists the company's jobs by status then name with customer and location", async () => {
    const admin = await member(owner, w, "a", "admin");
    const archived = await jobIn("a", { name: "Attic", status: "archived" });
    const open = await jobIn("a", { name: "zebra" });
    const complete = await jobIn("a", { name: "Barn", status: "complete" });
    await owner
      .update(jobs)
      .set({ locationLat: 41.8, locationLng: -71.4, locationRadiusM: 150 })
      .where(eq(jobs.id, open));
    await jobIn("b");
    const rows = await job(admin.who).list();
    expect(rows.map((r) => r.id)).toEqual([open, complete, archived]);
    expect(rows[0]).toStrictEqual({
      id: open,
      name: "zebra",
      address: null,
      notes: null,
      location: { lat: 41.8, lng: -71.4, radiusM: 150 },
      locationSource: null,
      status: "open",
      customer: { id: w.a.customerId, name: "Customer a" },
      hours: { week: 0, toDate: 0 },
    });
    expect(rows[1]).toMatchObject({ status: "complete", location: null });
  });

  it("reports a google place read more than 30 days ago as no location, in job.list and job.read; a newer one and a pasted one of any age as located", async () => {
    const admin = await member(owner, w, "a", "admin");
    const DAY = 24 * 60 * 60_000;
    const located = async (name: string, source: "google" | "pasted", days: number) => {
      const id = await jobIn("a", { name });
      await owner
        .update(jobs)
        .set({
          locationLat: 41.8,
          locationLng: -71.4,
          locationRadiusM: 150,
          locationSource: source,
          placeId: source === "google" ? `ChIJ-${name}` : null,
          locatedAt: new Date(Date.now() - days * DAY),
        })
        .where(eq(jobs.id, id));
      return id;
    };
    const aged = await located("aged", "google", 31);
    const kept = await located("kept", "google", 29);
    const pasted = await located("pasted", "pasted", 400);
    const place = { lat: 41.8, lng: -71.4, radiusM: 150 };
    const rows = await job(admin.who).list();
    const locationOf = (id: string) => rows.find((r) => r.id === id)?.location;
    expect(locationOf(aged)).toBeNull();
    expect(rows.find((r) => r.id === aged)?.locationSource).toBe("google");
    expect(locationOf(kept)).toEqual(place);
    expect(locationOf(pasted)).toEqual(place);
    expect((await job(admin.who).read({ jobId: aged })).job.location).toBeNull();
    expect((await job(admin.who).read({ jobId: kept })).job.location).toEqual(place);
  });

  it("answers 401, 403 and 200 over HTTP", async () => {
    const send = async (who: unknown) => {
      const r = await http(app, who, [{ path: "job.list" }], { router: appRouter });
      return { status: r.status, ...failure(r.results[0]) };
    };
    expect(await send(null)).toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    const worker = await member(owner, w, "a", "worker");
    expect(await send(worker.who)).toMatchObject({ status: 403, code: "FORBIDDEN" });
    const admin = await member(owner, w, "a", "admin");
    expect((await send(admin.who)).status).toBe(200);
  });
});

describe("job.create", () => {
  it("refuses an id that is not a version 7 UUID", async () => {
    const admin = await member(owner, w, "a", "admin");
    expect(
      await outcome(
        job(admin.who).create({
          id: "8f14e45f-ceea-467f-a5e0-6b3f6b1c1c11",
          customerId: w.a.customerId,
          name: "Version four",
        }),
      ),
    ).toBe("BAD_REQUEST");
  });

  it("answers a resend as its duplicate even after its customer is deactivated, and a changed location as a conflict", async () => {
    const admin = await member(owner, w, "a", "admin");
    const sent = {
      id: uuidv7(),
      customerId: w.a.customerId,
      name: "Located",
      location: { lat: 41.8, lng: -71.4, radiusM: 150 },
    };
    expect((await job(admin.who).create(sent)).result).toBe("created");
    expect(
      await job(admin.who).create({
        ...sent,
        location: { lat: 41.9, lng: -71.4, radiusM: 150 },
      }),
    ).toEqual({ result: "rejected", code: "id_conflict" });
    await job(admin.who).setStatus({ jobId: sent.id, status: "archived" });
    await appCaller(app, admin.who).customer.deactivate({ customerId: w.a.customerId });
    expect((await job(admin.who).create(sent)).result).toBe("duplicate");
  });

  it("answers a resend after a lost answer as its duplicate, and another use of its id as a conflict", async () => {
    const admin = await member(owner, w, "a", "admin");
    const sent = { id: uuidv7(), customerId: w.a.customerId, name: "Resent job" };
    expect((await job(admin.who).create(sent)).result).toBe("created");
    // The answer was dropped; the office sends the same thing again.
    expect(await job(admin.who).create(sent)).toMatchObject({
      result: "duplicate",
      job: { id: sent.id, name: "Resent job" },
    });
    expect(await job(admin.who).create({ ...sent, name: "Another job" })).toEqual({
      result: "rejected",
      code: "id_conflict",
    });
    const other = await member(owner, w, "b", "admin");
    expect(await job(other.who).create({ ...sent, customerId: w.b.customerId })).toEqual({
      result: "rejected",
      code: "id_conflict",
    });
  });

  it("creates under the customer, located or not, with blank address as NULL", async () => {
    const admin = await member(owner, w, "a", "admin");
    const plain = await create(admin.who, {
      customerId: w.a.customerId,
      name: " Kitchen ",
      address: "  ",
    });
    expect(plain).toMatchObject({
      result: "created",
      job: { name: "Kitchen", address: null, location: null, status: "open" },
    });
    const located = await create(admin.who, {
      customerId: w.a.customerId,
      name: "Deck",
      address: "1 Main St",
      location: { lat: 41.8, lng: -71.4, radiusM: 100 },
    });
    expect(located).toMatchObject({
      result: "created",
      job: {
        address: "1 Main St",
        location: { lat: 41.8, lng: -71.4, radiusM: 100 },
      },
    });
    if (located.result !== "created") throw new Error("unreachable");
    expect(await jobRow(located.job.id)).toMatchObject({
      customerId: w.a.customerId,
      lat: 41.8,
    });
  });

  it("refuses a deactivated customer, a partial location and an unknown field", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await owner.$count(jobs, eq(jobs.companyId, w.a.companyId));
    await deactivateCustomer(w.a.customerId);
    expect(await create(admin.who, { customerId: w.a.customerId, name: "X" })).toEqual({
      result: "rejected",
      code: "customer_inactive",
    });
    for (const input of [
      { customerId: w.a.customerId, name: "X", location: { lat: 41.8, lng: -71.4 } },
      { customerId: w.a.customerId, name: "X", status: "archived" },
      { customerId: w.a.customerId, name: " " },
    ]) {
      expect(await outcome(create(admin.who, input as CreateInput))).toBe("BAD_REQUEST");
    }
    expect(await owner.$count(jobs, eq(jobs.companyId, w.a.companyId))).toBe(before);
  });
});

describe("a job's notes", () => {
  it("are written by create and update, blank as NULL, and listed", async () => {
    const admin = await member(owner, w, "a", "admin");
    const created = await create(admin.who, {
      customerId: w.a.customerId,
      name: "Porch",
      notes: " Gate code 4411. Park on the street. ",
    });
    if (created.result !== "created") throw new Error("the job was not created");
    expect(created.job.notes).toBe("Gate code 4411. Park on the street.");
    expect(
      (await job(admin.who).list()).find((j) => j.id === created.job.id),
    ).toMatchObject({
      notes: "Gate code 4411. Park on the street.",
    });
    const facts = { jobId: created.job.id, customerId: w.a.customerId, name: "Porch" };
    expect(
      await job(admin.who).update({ ...facts, notes: "Dog in the yard." }),
    ).toMatchObject({ result: "updated", job: { notes: "Dog in the yard." } });
    // Left out, they stay; sent blank, they go.
    expect(await job(admin.who).update(facts)).toMatchObject({
      result: "updated",
      job: { notes: "Dog in the yard." },
    });
    expect(await job(admin.who).update({ ...facts, notes: "  " })).toMatchObject({
      result: "updated",
      job: { notes: null },
    });
    expect(
      await outcome(job(admin.who).update({ ...facts, notes: "x".repeat(2001) })),
    ).toBe("BAD_REQUEST");
  });
});

describe("job.update", () => {
  it("writes the facts it is given and moves the job to another active customer", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a", { name: "Old" });
    const [other] = await owner
      .insert(customers)
      .values({ companyId: w.a.companyId, name: "Other" })
      .returning({ id: customers.id });
    const answer = await job(admin.who).update({
      jobId: id,
      customerId: other!.id,
      name: "New",
      address: "2 Main St",
      location: { lat: 1, lng: 2, radiusM: 100 },
    });
    expect(answer).toMatchObject({
      result: "updated",
      job: {
        name: "New",
        address: "2 Main St",
        location: { lat: 1, lng: 2, radiusM: 100 },
        customer: { id: other!.id, name: "Other" },
      },
    });
    expect(await jobRow(id)).toMatchObject({ customerId: other!.id, lat: 1 });
  });

  it("leaves alone every fact it is not given, down to none at all", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a", { name: "Porch" });
    const facts = {
      address: "1 Main St",
      notes: "Gate code 4411",
      location: { lat: 41.8, lng: -71.4, radiusM: 150 },
    };
    await job(admin.who).update({ jobId: id, ...facts });
    const kept = { result: "updated", lookup: null, job: { name: "Porch", ...facts } };
    expect(await job(admin.who).update({ jobId: id })).toMatchObject(kept);
    expect(await job(admin.who).update({ jobId: id, name: "Deck" })).toMatchObject({
      ...kept,
      job: { ...kept.job, name: "Deck", customer: { id: w.a.customerId } },
    });
    expect(await outcome(job(admin.who).update({ jobId: id, name: " " }))).toBe(
      "BAD_REQUEST",
    );
  });

  it("refuses a deactivated customer, and a customer change once an invoice exists", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    const [other] = await owner
      .insert(customers)
      .values({ companyId: w.a.companyId, name: "Other", deactivatedAt: new Date() })
      .returning({ id: customers.id });
    const facts = { jobId: id, name: "Job", address: null, location: null };
    expect(await job(admin.who).update({ ...facts, customerId: other!.id })).toEqual({
      result: "rejected",
      code: "customer_inactive",
    });
    await owner
      .update(customers)
      .set({ deactivatedAt: null })
      .where(eq(customers.id, other!.id));
    const [invoice] = await owner
      .insert(invoices)
      .values({
        companyId: w.a.companyId,
        customerId: w.a.customerId,
        jobId: id,
        currency: "USD",
        taxCents: 0,
      })
      .returning({ id: invoices.id });
    try {
      expect(await job(admin.who).update({ ...facts, customerId: other!.id })).toEqual({
        result: "rejected",
        code: "has_invoices",
      });
      // The same customer is no change of customer: the facts still update.
      expect(
        await job(admin.who).update({
          ...facts,
          customerId: w.a.customerId,
          name: "Renamed",
        }),
      ).toMatchObject({ result: "updated", job: { name: "Renamed" } });
    } finally {
      await owner.delete(invoices).where(eq(invoices.id, invoice!.id));
    }
    expect(await jobRow(id)).toMatchObject({ customerId: w.a.customerId });
  });
});

// Two admins with one job open: `seen` is what a fact held when the form opened. The place has
// its own cases in places.test.ts.
describe("job.update, with what its form opened on", () => {
  const facts = async (id: string) =>
    (
      await owner
        .select({
          customerId: jobs.customerId,
          name: jobs.name,
          address: jobs.address,
          notes: jobs.notes,
        })
        .from(jobs)
        .where(eq(jobs.id, id))
    )[0]!;

  it("writes nothing where a fact changed meanwhile, and answers the job as it is stored", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    const id = await jobIn("a", { name: "Porch" });
    await job(other.who).update({ jobId: id, notes: "Dog", seen: { notes: null } });
    const sent = { jobId: id, name: "Deck", notes: "Gate code 4411" };
    expect(
      await job(admin.who).update({ ...sent, seen: { name: "Porch", notes: null } }),
    ).toEqual({
      result: "rejected",
      code: "stale",
      fields: ["notes"],
      job: {
        id,
        name: "Porch",
        address: null,
        notes: "Dog",
        location: null,
        locationSource: null,
        status: "open",
        customer: { id: w.a.customerId, name: "Customer a" },
      },
    });
    // Not the name either, which nobody else had changed.
    expect(await facts(id)).toMatchObject({ name: "Porch", notes: "Dog" });
    // What is stored is now what was seen: a second press goes through.
    expect(
      await job(admin.who).update({ ...sent, seen: { name: "Porch", notes: "Dog" } }),
    ).toMatchObject({
      result: "updated",
      job: { name: "Deck", notes: "Gate code 4411" },
    });
  });

  it("stops where the job was moved to another customer, and names that customer", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    const [theirs, mine] = await owner
      .insert(customers)
      .values([
        { companyId: w.a.companyId, name: "Theirs" },
        // Deactivated since the form opened: what changed is said first.
        { companyId: w.a.companyId, name: "Mine", deactivatedAt: new Date() },
      ])
      .returning({ id: customers.id });
    await job(admin.who).update({ jobId: id, customerId: theirs!.id });
    expect(
      await job(admin.who).update({
        jobId: id,
        customerId: mine!.id,
        seen: { customerId: w.a.customerId },
      }),
    ).toMatchObject({
      result: "rejected",
      code: "stale",
      fields: ["customerId"],
      job: { customer: { id: theirs!.id, name: "Theirs" } },
    });
    expect(await facts(id)).toMatchObject({ customerId: theirs!.id });
  });

  it("lets two admins change different facts, and both stand", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    const id = await jobIn("a", { name: "Porch" });
    const answers = await Promise.all([
      job(admin.who).update({ jobId: id, notes: "Dog", seen: { notes: null } }),
      job(other.who).update({ jobId: id, name: "Deck", seen: { name: "Porch" } }),
    ]);
    expect(answers.map((a) => a.result)).toEqual(["updated", "updated"]);
    expect(await facts(id)).toMatchObject({ name: "Deck", notes: "Dog" });
  });

  it("takes a resend after a lost answer, and judges nothing without `seen`", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    const sent = {
      jobId: id,
      notes: " Dog ",
      address: "",
      seen: { notes: null, address: null },
    };
    expect((await job(admin.who).update(sent)).result).toBe("updated");
    // The answer was dropped; the office sends the same thing again.
    expect(await job(admin.who).update(sent)).toMatchObject({
      result: "updated",
      job: { notes: "Dog", address: null },
    });
    expect(await job(admin.who).update({ jobId: id, notes: "No dog" })).toMatchObject({
      result: "updated",
      job: { notes: "No dog" },
    });
  });

  it("judges under the row's lock, and answers the job to nobody deactivated meanwhile", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    // The change it waits on commits first, so it is seen.
    const waiting = async (meanwhile: ReturnType<typeof sql> | null) => {
      let answer!: Promise<unknown>;
      await owner.transaction(async (tx) => {
        await tx.update(jobs).set({ notes: "Dog" }).where(eq(jobs.id, id));
        answer = job(admin.who)
          .update({ jobId: id, notes: "Gate code 4411", seen: { notes: null } })
          .catch((error: { code: string }) => error.code);
        await waitForLockWait(owner, '%from "jobs"%for update%');
        if (meanwhile !== null) await tx.execute(meanwhile);
      });
      return answer;
    };
    expect(await waiting(null)).toMatchObject({ code: "stale", job: { notes: "Dog" } });
    expect(
      await waiting(sql`update users set deactivated_at = now() where id = ${admin.id}`),
    ).toBe("UNAUTHORIZED");
  });
});

// The place alone, from the phone, where the admin stands.
describe("job.setLocation", () => {
  it("writes the location alone, leaving every fact the office wrote meanwhile", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a", { name: "Typed by the office" });
    await owner
      .update(jobs)
      .set({ notes: "Gate code 4411", address: "9 Elm St" })
      .where(eq(jobs.id, id));
    expect(
      await job(admin.who).setLocation({
        jobId: id,
        location: { lat: 41.8, lng: -71.4, radiusM: 150 },
      }),
    ).toMatchObject({
      result: "updated",
      job: {
        name: "Typed by the office",
        notes: "Gate code 4411",
        address: "9 Elm St",
        location: { lat: 41.8, lng: -71.4, radiusM: 150 },
      },
    });
  });

  it("is admin only, answers FORBIDDEN for another company's job, and takes no partial location", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const theirs = await jobIn("b");
    const mine = await jobIn("a");
    const place = { lat: 1, lng: 2, radiusM: 3 };
    expect(
      await outcome(job(worker.who).setLocation({ jobId: mine, location: place })),
    ).toBe("FORBIDDEN");
    expect(
      await outcome(job(admin.who).setLocation({ jobId: theirs, location: place })),
    ).toBe("FORBIDDEN");
    expect(
      await outcome(
        job(admin.who).setLocation({
          jobId: mine,
          location: { lat: 1, lng: 2 } as typeof place,
        }),
      ),
    ).toBe("BAD_REQUEST");
  });
});

describe("job.setStatus", () => {
  it("writes any status, archived included and back, and answers unchanged for the same", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    const set = (status: "open" | "complete" | "archived") =>
      job(admin.who).setStatus({ jobId: id, status });
    expect(await set("open")).toMatchObject({ result: "unchanged" });
    expect(await set("complete")).toMatchObject({
      result: "updated",
      job: { status: "complete" },
    });
    expect(await set("archived")).toMatchObject({
      result: "updated",
      job: { status: "archived" },
    });
    expect(await set("archived")).toMatchObject({ result: "unchanged" });
    expect(await set("open")).toMatchObject({
      result: "updated",
      job: { status: "open" },
    });
    expect(await jobRow(id)).toMatchObject({ status: "open" });
  });

  // The failure: a panel left open on Open put an archived job back on every phone.
  it("goes over no status set since the one seen, judged under the job's lock", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    type Status = "open" | "complete" | "archived";
    const set = (seen: Status, status: Status) =>
      job(admin.who).setStatus({ jobId: id, status, seen: { status: seen } });
    let late!: ReturnType<typeof set>;
    await owner.transaction(async (tx) => {
      await tx.execute(sql`update jobs set status = 'archived' where id = ${id}`);
      late = set("open", "complete");
      await waitForLockWait(owner, '%from "jobs"%for no key update%');
    });
    expect(await late).toMatchObject({
      result: "rejected",
      code: "stale",
      job: { id, status: "archived" },
    });
    expect(await jobRow(id)).toMatchObject({ status: "archived" });
    // Already what is asked for is no conflict, and a press that saw it goes through.
    expect(await set("open", "archived")).toMatchObject({ result: "unchanged" });
    expect(await set("archived", "complete")).toMatchObject({ result: "updated" });
    expect(await jobRow(id)).toMatchObject({ status: "complete" });
  });

  it("refuses to un-archive a job of a customer deactivated while it held only archived jobs", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a", { status: "archived" });
    expect(
      await appCaller(app, admin.who).customer.deactivate({ customerId: w.a.customerId }),
    ).toMatchObject({ result: "updated" });
    expect(await job(admin.who).setStatus({ jobId: id, status: "complete" })).toEqual({
      result: "rejected",
      code: "customer_inactive",
    });
    expect(await jobRow(id)).toMatchObject({ status: "archived" });
  });
});

describe("gates and targets", () => {
  it("is admin only and answers FORBIDDEN for a missing or foreign job or customer", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const id = await jobIn("a");
    const jobB = await jobIn("b");
    const facts = { customerId: w.a.customerId, name: "X" };
    for (const call of [
      () => create(worker.who, facts),
      () => job(worker.who).update({ jobId: id, ...facts }),
      () => job(worker.who).setStatus({ jobId: id, status: "complete" }),
    ]) {
      expect(await outcome(call())).toBe("FORBIDDEN");
    }
    expect(await outcome(create(null, facts))).toBe("UNAUTHORIZED");
    for (const jobId of [jobB, crypto.randomUUID()]) {
      expect(await outcome(job(admin.who).update({ jobId, ...facts }))).toBe("FORBIDDEN");
      expect(await outcome(job(admin.who).setStatus({ jobId, status: "complete" }))).toBe(
        "FORBIDDEN",
      );
    }
    for (const customerId of [w.b.customerId, crypto.randomUUID()]) {
      expect(await outcome(create(admin.who, { customerId, name: "X" }))).toBe(
        "FORBIDDEN",
      );
      expect(
        await outcome(job(admin.who).update({ jobId: id, customerId, name: "X" })),
      ).toBe("FORBIDDEN");
    }
    expect(await jobRow(jobB)).toMatchObject({ status: "open" });
    expect(await jobRow(id)).toMatchObject({ status: "open", name: "Job" });
  });

  it("re-reads the caller under lock: a deactivation committed while it waited refuses", async () => {
    const admin = await member(owner, w, "a", "admin");
    const id = await jobIn("a");
    let result!: Promise<string>;
    await owner.transaction(async (tx) => {
      await tx.execute(sql`select 1 from jobs where id = ${id} for update`);
      result = outcome(job(admin.who).setStatus({ jobId: id, status: "complete" }));
      await waitForLockWait(owner, '%from "jobs"%for no key update%');
      await tx.execute(
        sql`update users set deactivated_at = now() where id = ${admin.id}`,
      );
    });
    expect(await result).toBe("UNAUTHORIZED");
    expect(await jobRow(id)).toMatchObject({ status: "open" });
  });
});

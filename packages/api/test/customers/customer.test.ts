// customer.list, create, update, deactivate, reactivate — every customer of the
// caller's company with its unarchived-job count; blank optional text stored NULL; an update
// writes the fields it is given, and stops where one changed since its form opened; a customer
// with a job not yet archived is never deactivated, judged under its row lock; admin only, a
// missing or foreign id one FORBIDDEN; a caller deactivated mid-call UNAUTHORIZED.
import { customers, jobs } from "@trader/db/schema";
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

const customer = (who: unknown) => appCaller(app, who).customer;
// A create as the office sends it: with an id of its own.
const create = (who: unknown, input: Omit<CreateInput, "id">) =>
  appCaller(app, who).customer.create({ id: uuidv7(), ...input });

type CreateInput = Parameters<ReturnType<typeof customer>["create"]>[0];

async function job(
  companyId: string,
  customerId: string,
  status: "open" | "complete" | "archived",
) {
  const [row] = await owner
    .insert(jobs)
    .values({ companyId, customerId, name: `Job ${status}`, status })
    .returning({ id: jobs.id });
  return row!.id;
}

// A call that waits on `lock` (held by the owner) while the caller is deactivated and the lock
// released: the writer re-reads the caller under its own lock and refuses.
async function deactivatedMidCall(
  adminId: string,
  lock: ReturnType<typeof sql>,
  queued: string,
  call: () => Promise<unknown>,
) {
  let result!: Promise<string>;
  await owner.transaction(async (tx) => {
    await tx.execute(lock);
    result = outcome(call());
    await waitForLockWait(owner, queued);
    await tx.execute(sql`update users set deactivated_at = now() where id = ${adminId}`);
  });
  return result;
}

describe("customer.list", () => {
  it("lists the company's customers by name with unarchived-job counts, no other company's", async () => {
    const admin = await member(owner, w, "a", "admin");
    await job(w.a.companyId, w.a.customerId, "open");
    await job(w.a.companyId, w.a.customerId, "complete");
    await job(w.a.companyId, w.a.customerId, "archived");
    const [second] = await owner
      .insert(customers)
      .values({ companyId: w.a.companyId, name: "aardvark", deactivatedAt: new Date() })
      .returning({ id: customers.id });
    const rows = await customer(admin.who).list();
    expect(rows.map((r) => r.id)).toEqual([second!.id, w.a.customerId]);
    expect(rows[1]).toStrictEqual({
      id: w.a.customerId,
      name: "Customer a",
      address: null,
      phone: null,
      email: null,
      notes: null,
      deactivatedAt: null,
      unarchivedJobs: 2,
    });
    expect(rows[0]!.deactivatedAt).toBeInstanceOf(Date);
    expect(rows.map((r) => r.id)).not.toContain(w.b.customerId);
  });

  it("orders names with an accent beside their letter and case aside, as the apps do", async () => {
    const admin = await member(owner, w, "a", "admin");
    await owner.insert(customers).values(
      ["Zoe Works", "Ángel Painting", "ana co", "Bea Homes"].map((name) => ({
        companyId: w.a.companyId,
        name,
      })),
    );
    const names = (await customer(admin.who).list()).map((r) => r.name);
    const ours = names.filter((n) => n !== "Customer a");
    expect(ours).toEqual(["ana co", "Ángel Painting", "Bea Homes", "Zoe Works"]);
    expect(ours).toEqual([...ours].sort((x, y) => x.localeCompare(y)));
  });

  it("answers 401, 403 and 200 over HTTP", async () => {
    const send = async (who: unknown) => {
      const r = await http(app, who, [{ path: "customer.list" }], { router: appRouter });
      return { status: r.status, ...failure(r.results[0]) };
    };
    expect(await send(null)).toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    const worker = await member(owner, w, "a", "worker");
    expect(await send(worker.who)).toMatchObject({ status: 403, code: "FORBIDDEN" });
    const admin = await member(owner, w, "a", "admin");
    expect((await send(admin.who)).status).toBe(200);
  });
});

describe("customer.create and customer.update", () => {
  it("answers a resend after a lost answer as its duplicate, and another use of its id as a conflict", async () => {
    const admin = await member(owner, w, "a", "admin");
    const sent = { id: uuidv7(), name: "Resent Residence", notes: "side door" };
    const first = await customer(admin.who).create(sent);
    expect(first.result).toBe("created");
    // The answer was dropped; the office sends the same thing again.
    const again = await customer(admin.who).create(sent);
    expect(again).toMatchObject({ result: "duplicate", customer: { id: sent.id } });
    // The same id with other contents is not this customer.
    expect(await customer(admin.who).create({ ...sent, name: "Someone else" })).toEqual({
      result: "rejected",
      code: "id_conflict",
    });
    const named = (await customer(admin.who).list()).filter((c) => c.id === sent.id);
    expect(named).toHaveLength(1);
    // An id held in another company is a conflict too, and nothing is written.
    const other = await member(owner, w, "b", "admin");
    expect(await customer(other.who).create({ ...sent })).toEqual({
      result: "rejected",
      code: "id_conflict",
    });
  });

  it("creates with trimmed text, blank optional text as NULL, and lists it", async () => {
    const admin = await member(owner, w, "a", "admin");
    const answer = await create(admin.who, {
      name: "  Smith Residence ",
      address: "   ",
      phone: "",
      email: "",
      notes: " keys under the mat ",
    });
    expect(answer).toMatchObject({
      result: "created",
      customer: {
        name: "Smith Residence",
        address: null,
        phone: null,
        email: null,
        notes: "keys under the mat",
        deactivatedAt: null,
        unarchivedJobs: 0,
      },
    });
    if (answer.result !== "created") throw new Error("not created");
    const [row] = await owner
      .select({ companyId: customers.companyId })
      .from(customers)
      .where(eq(customers.id, answer.customer.id));
    expect(row).toEqual({ companyId: w.a.companyId });
    expect((await customer(admin.who).list()).map((c) => c.id)).toContain(
      answer.customer.id,
    );
  });

  it("refuses a blank name, a bad email or an unknown field with BAD_REQUEST", async () => {
    const admin = await member(owner, w, "a", "admin");
    for (const input of [
      { name: "  " },
      { name: "X", email: "not an email" },
      { name: "X", companyId: w.b.companyId },
    ]) {
      expect(await outcome(create(admin.who, input as CreateInput))).toBe("BAD_REQUEST");
    }
  });

  it("writes the fields it is given and leaves the rest, on a deactivated customer too", async () => {
    const admin = await member(owner, w, "a", "admin");
    await owner
      .update(customers)
      .set({ deactivatedAt: new Date(), address: "1 Main St", notes: "old" })
      .where(eq(customers.id, w.a.customerId));
    const answer = await customer(admin.who).update({
      customerId: w.a.customerId,
      email: "a@example.test",
      phone: " 401-555-0100 ",
      address: "  ",
    });
    expect(answer).toMatchObject({
      result: "updated",
      customer: {
        name: "Customer a",
        email: "a@example.test",
        phone: "401-555-0100",
        // Sent blank: cleared. The notes were not sent: they stay.
        address: null,
        notes: "old",
      },
    });
    if (answer.result !== "updated") throw new Error("unreachable");
    expect(answer.customer.deactivatedAt).toBeInstanceOf(Date);
    for (const input of [{}, { seen: { name: "Customer a" } }, { name: " " }]) {
      expect(
        await outcome(
          customer(admin.who).update({ customerId: w.a.customerId, ...input }),
        ),
        JSON.stringify(input),
      ).toBe("BAD_REQUEST");
    }
  });
});

// Two admins with one customer open: `seen` is what a field held when the form opened.
describe("customer.update, with what its form opened on", () => {
  const mine = () => ({ customerId: w.a.customerId });
  const row = async () =>
    (
      await owner
        .select({
          name: customers.name,
          address: customers.address,
          phone: customers.phone,
          email: customers.email,
          notes: customers.notes,
        })
        .from(customers)
        .where(eq(customers.id, w.a.customerId))
    )[0]!;

  it("writes nothing where a field changed meanwhile, and answers the record as it is stored", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    // Both open the form on empty notes and an empty phone; the other saves first.
    await customer(other.who).update({
      ...mine(),
      notes: "Call first",
      seen: { notes: null },
    });
    const before = await row();
    expect(
      await customer(admin.who).update({
        ...mine(),
        name: "Renamed",
        notes: "Side door",
        phone: "401-555-0100",
        seen: { name: "Customer a", notes: null, phone: null },
      }),
    ).toEqual({
      result: "rejected",
      code: "stale",
      fields: ["notes"],
      customer: {
        id: w.a.customerId,
        ...before,
        notes: "Call first",
        deactivatedAt: null,
        unarchivedJobs: 0,
      },
    });
    // Not the name or the phone either, which nobody else had changed.
    expect(await row()).toEqual(before);
    // What is stored is now what was seen: a second press goes through.
    expect(
      await customer(admin.who).update({
        ...mine(),
        name: "Renamed",
        notes: "Side door",
        phone: "401-555-0100",
        seen: { name: "Customer a", notes: "Call first", phone: null },
      }),
    ).toMatchObject({ result: "updated", customer: { notes: "Side door" } });
    expect(await row()).toMatchObject({ name: "Renamed", phone: "401-555-0100" });
  });

  it("names every field in conflict, one cleared meanwhile included", async () => {
    const admin = await member(owner, w, "a", "admin");
    await customer(admin.who).update({ ...mine(), address: "1 Main St", phone: "1" });
    await customer(admin.who).update({ ...mine(), address: "", phone: "2" });
    expect(
      await customer(admin.who).update({
        ...mine(),
        address: "9 Elm St",
        phone: "3",
        seen: { address: "1 Main St", phone: "1" },
      }),
    ).toMatchObject({
      code: "stale",
      fields: ["address", "phone"],
      customer: { address: null, phone: "2" },
    });
  });

  it("lets two admins change different fields, and both stand", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    const answers = await Promise.all([
      customer(admin.who).update({
        ...mine(),
        notes: "Side door",
        seen: { notes: null },
      }),
      customer(other.who).update({ ...mine(), phone: "5550100", seen: { phone: null } }),
    ]);
    expect(answers.map((a) => a.result)).toEqual(["updated", "updated"]);
    expect(await row()).toMatchObject({ notes: "Side door", phone: "5550100" });
  });

  it("takes a resend after a lost answer: what is stored is what it asks for", async () => {
    const admin = await member(owner, w, "a", "admin");
    const sent = {
      ...mine(),
      notes: " Side door ",
      email: "",
      seen: { notes: null, email: null },
    };
    expect((await customer(admin.who).update(sent)).result).toBe("updated");
    // The answer was dropped; the office sends the same thing again.
    expect(await customer(admin.who).update(sent)).toMatchObject({
      result: "updated",
      customer: { notes: "Side door", email: null },
    });
  });

  it("judges nothing it is not told: a call without `seen` writes as it asks", async () => {
    const admin = await member(owner, w, "a", "admin");
    await customer(admin.who).update({ ...mine(), notes: "Call first" });
    expect(
      await customer(admin.who).update({
        ...mine(),
        name: "Whole",
        address: null,
        phone: null,
        email: null,
        notes: "Side door",
      }),
    ).toMatchObject({
      result: "updated",
      customer: { name: "Whole", notes: "Side door" },
    });
  });

  it("judges under the row's lock: a change that commits while it waited stops it", async () => {
    const admin = await member(owner, w, "a", "admin");
    let answer!: Promise<unknown>;
    await owner.transaction(async (tx) => {
      await tx
        .update(customers)
        .set({ notes: "Call first" })
        .where(eq(customers.id, w.a.customerId));
      answer = customer(admin.who).update({
        ...mine(),
        notes: "Side door",
        seen: { notes: null },
      });
      await waitForLockWait(owner, '%from "customers"%for no key update%');
    });
    expect(await answer).toMatchObject({
      code: "stale",
      customer: { notes: "Call first" },
    });
    expect(await row()).toMatchObject({ notes: "Call first" });
  });

  it("answers the record to nobody deactivated while it waited", async () => {
    const admin = await member(owner, w, "a", "admin");
    await owner
      .update(customers)
      .set({ notes: "Call first" })
      .where(eq(customers.id, w.a.customerId));
    expect(
      await deactivatedMidCall(
        admin.id,
        sql`select 1 from customers where id = ${w.a.customerId} for update`,
        '%from "customers"%for no key update%',
        () =>
          customer(admin.who).update({
            ...mine(),
            notes: "Side door",
            seen: { notes: null },
          }),
      ),
    ).toBe("UNAUTHORIZED");
  });
});

describe("customer.deactivate and customer.reactivate", () => {
  it("refuses while any job is not archived, counting complete ones, then deactivates", async () => {
    const admin = await member(owner, w, "a", "admin");
    const open = await job(w.a.companyId, w.a.customerId, "open");
    const complete = await job(w.a.companyId, w.a.customerId, "complete");
    await job(w.a.companyId, w.a.customerId, "archived");
    const target = { customerId: w.a.customerId };
    expect(await customer(admin.who).deactivate(target)).toEqual({
      result: "rejected",
      code: "jobs_unarchived",
      unarchivedJobs: 2,
    });
    await owner.update(jobs).set({ status: "archived" }).where(eq(jobs.id, open));
    expect(await customer(admin.who).deactivate(target)).toMatchObject({
      result: "rejected",
      unarchivedJobs: 1,
    });
    await owner.update(jobs).set({ status: "archived" }).where(eq(jobs.id, complete));
    const off = await customer(admin.who).deactivate(target);
    expect(off).toMatchObject({ result: "updated", customer: { id: w.a.customerId } });
    if (off.result !== "updated") throw new Error("unreachable");
    expect(off.customer.deactivatedAt).toBeInstanceOf(Date);
    expect(await customer(admin.who).deactivate(target)).toMatchObject({
      result: "unchanged",
    });
    expect(await customer(admin.who).reactivate(target)).toMatchObject({
      result: "updated",
      customer: { deactivatedAt: null },
    });
    expect(await customer(admin.who).reactivate(target)).toMatchObject({
      result: "unchanged",
    });
  });

  it("is admin only and answers FORBIDDEN for a missing or foreign target", async () => {
    const admin = await member(owner, w, "a", "admin");
    const worker = await member(owner, w, "a", "worker");
    const fields = { name: "X" };
    for (const call of [
      () => create(worker.who, fields),
      () => customer(worker.who).update({ customerId: w.a.customerId, ...fields }),
      () => customer(worker.who).deactivate({ customerId: w.a.customerId }),
      () => customer(worker.who).reactivate({ customerId: w.a.customerId }),
    ]) {
      expect(await outcome(call())).toBe("FORBIDDEN");
    }
    expect(await outcome(create(null, fields))).toBe("UNAUTHORIZED");
    for (const customerId of [w.b.customerId, crypto.randomUUID()]) {
      expect(await outcome(customer(admin.who).update({ customerId, ...fields }))).toBe(
        "FORBIDDEN",
      );
      expect(await outcome(customer(admin.who).deactivate({ customerId }))).toBe(
        "FORBIDDEN",
      );
      expect(await outcome(customer(admin.who).reactivate({ customerId }))).toBe(
        "FORBIDDEN",
      );
    }
    const [b] = await owner
      .select({ name: customers.name, deactivatedAt: customers.deactivatedAt })
      .from(customers)
      .where(eq(customers.id, w.b.customerId));
    expect(b).toEqual({ name: "Customer b", deactivatedAt: null });
  });

  it("re-reads the caller under lock: a deactivation committed while it waited refuses", async () => {
    const admin = await member(owner, w, "a", "admin");
    // create's only lock is the caller's own row; the others queue on the customer first.
    expect(
      await deactivatedMidCall(
        admin.id,
        sql`select 1 from users where id = ${admin.id} for update`,
        '%from "users"%for share%',
        () => create(admin.who, { name: "Late" }),
      ),
    ).toBe("UNAUTHORIZED");
    expect(await owner.$count(customers, eq(customers.name, "Late"))).toBe(0);
    const again = await member(owner, w, "a", "admin", { label: "again" });
    expect(
      await deactivatedMidCall(
        again.id,
        sql`select 1 from customers where id = ${w.a.customerId} for update`,
        '%from "customers"%for no key update%',
        () => customer(again.who).deactivate({ customerId: w.a.customerId }),
      ),
    ).toBe("UNAUTHORIZED");
    const [row] = await owner
      .select({ deactivatedAt: customers.deactivatedAt })
      .from(customers)
      .where(eq(customers.id, w.a.customerId));
    expect(row).toEqual({ deactivatedAt: null });
  });
});

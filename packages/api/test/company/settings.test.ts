// company.get and company.update: the caller's own company, admin only; a key given is
// written and a key left out is left alone; one that changed since the caller's form opened
// stops the save; blank text is NULL; the zone is never written; another company's row is
// never touched; a caller deactivated or demoted mid-call is refused and writes nothing.
import { companies, users } from "@trader/db/schema";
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

const company = (who: unknown) => appCaller(app, who).company;
const row = async (id: string) =>
  (await owner.select().from(companies).where(eq(companies.id, id)))[0]!;

describe("company.get", () => {
  it("answers the caller's own company with its defaults", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await row(w.a.companyId);
    expect(await company(admin.who).get()).toStrictEqual({
      name: before.name,
      timezone: "America/New_York",
      address: null,
      phone: null,
      email: null,
      paymentInstructions: null,
      // Due on receipt, and stamped, until the office says otherwise.
      invoiceTermsDays: 0,
      scheduleEnforced: false,
      locationStamps: true,
    });
  });

  it("answers 401, 403 and 200 over HTTP", async () => {
    const send = async (who: unknown) => {
      const r = await http(app, who, [{ path: "company.get" }], { router: appRouter });
      return { status: r.status, ...failure(r.results[0]) };
    };
    expect(await send(null)).toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    const worker = await member(owner, w, "a", "worker");
    expect(await send(worker.who)).toMatchObject({ status: 403, code: "FORBIDDEN" });
    const admin = await member(owner, w, "a", "admin");
    expect((await send(admin.who)).status).toBe(200);
  });
});

describe("company.update", () => {
  it("writes the details an invoice prints, blank text as NULL", async () => {
    const admin = await member(owner, w, "a", "admin");
    const answer = await company(admin.who).update({
      name: " Bluebird Painting ",
      address: "1 Main St\nProvidence, RI",
      phone: " 401-555-0100 ",
      email: "office@bluebird.test",
      paymentInstructions: "Check payable to Bluebird Painting.\nZelle: 401-555-0100",
      invoiceTermsDays: 15,
    });
    expect(answer).toMatchObject({
      name: "Bluebird Painting",
      address: "1 Main St\nProvidence, RI",
      phone: "401-555-0100",
      email: "office@bluebird.test",
      paymentInstructions: "Check payable to Bluebird Painting.\nZelle: 401-555-0100",
      invoiceTermsDays: 15,
      scheduleEnforced: false,
      locationStamps: true,
    });
    expect(await row(w.a.companyId)).toMatchObject({
      name: "Bluebird Painting",
      phone: "401-555-0100",
      invoiceTermsDays: 15,
    });
    const blanked = await company(admin.who).update({
      address: "  ",
      phone: "",
      email: " ",
      paymentInstructions: null,
    });
    expect(blanked).toMatchObject({
      address: null,
      phone: null,
      email: null,
      paymentInstructions: null,
      // Left out, so left alone.
      name: "Bluebird Painting",
      invoiceTermsDays: 15,
    });
  });

  it("flips one switch and leaves everything else as it was", async () => {
    const admin = await member(owner, w, "a", "admin");
    await company(admin.who).update({ phone: "401-555-0100", invoiceTermsDays: 30 });
    const enforced = await company(admin.who).update({ scheduleEnforced: true });
    expect(enforced).toMatchObject({
      scheduleEnforced: true,
      locationStamps: true,
      phone: "401-555-0100",
      invoiceTermsDays: 30,
    });
    const unstamped = await company(admin.who).update({ locationStamps: false });
    expect(unstamped).toMatchObject({ scheduleEnforced: true, locationStamps: false });
    expect(await row(w.a.companyId)).toMatchObject({
      scheduleEnforced: true,
      locationStamps: false,
    });
    // The other company's row is its own.
    expect(await row(w.b.companyId)).toMatchObject({
      scheduleEnforced: false,
      locationStamps: true,
      phone: null,
    });
  });

  it("refuses the zone, an unknown key, nothing at all, and values out of range", async () => {
    const admin = await member(owner, w, "a", "admin");
    const before = await row(w.a.companyId);
    const bad: unknown[] = [
      {},
      { timezone: "America/Chicago" },
      { name: "X", id: w.b.companyId },
      { name: "  " },
      { invoiceTermsDays: -1 },
      { invoiceTermsDays: 366 },
      { invoiceTermsDays: 1.5 },
      { email: "not an address" },
      { scheduleEnforced: "yes" },
      { paymentInstructions: "x".repeat(2001) },
    ];
    for (const input of bad) {
      expect(
        await outcome(company(admin.who).update(input as never)),
        JSON.stringify(input),
      ).toBe("BAD_REQUEST");
    }
    expect(await row(w.a.companyId)).toStrictEqual(before);
  });

  it("is the admin's alone, and a caller deactivated or demoted is refused", async () => {
    const before = await row(w.a.companyId);
    const worker = await member(owner, w, "a", "worker");
    expect(await outcome(company(worker.who).update({ scheduleEnforced: true }))).toBe(
      "FORBIDDEN",
    );
    expect(await outcome(company(null).update({ scheduleEnforced: true }))).toBe(
      "UNAUTHORIZED",
    );
    const gone = await member(owner, w, "a", "admin", { deactivated: true });
    expect(await outcome(company(gone.who).update({ scheduleEnforced: true }))).toBe(
      "UNAUTHORIZED",
    );
    const admin = await member(owner, w, "a", "admin");
    await owner.update(users).set({ role: "worker" }).where(eq(users.id, admin.id));
    expect(await outcome(company(admin.who).update({ scheduleEnforced: true }))).toBe(
      "FORBIDDEN",
    );
    expect(await row(w.a.companyId)).toStrictEqual(before);
  });
});

// Two admins with Settings open: `seen` is what a detail held when the form opened.
describe("company.update, with what its form opened on", () => {
  it("writes nothing where a detail changed meanwhile, and answers the company as it is stored", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    await company(admin.who).update({ phone: "401-555-0100", address: "1 Main St" });
    const opened = await company(admin.who).get();
    // The other clears the phone and sets the terms; the address stays.
    await company(other.who).update({
      phone: "",
      invoiceTermsDays: 15,
      seen: { phone: opened.phone, invoiceTermsDays: opened.invoiceTermsDays },
    });
    const before = await row(w.a.companyId);
    const sent = { address: "9 Elm St", phone: "401-555-0199", invoiceTermsDays: 30 };
    const stopped = await company(admin.who).update({
      ...sent,
      seen: { address: "1 Main St", phone: "401-555-0100", invoiceTermsDays: 0 },
    });
    expect(stopped).toEqual({
      result: "rejected",
      code: "stale",
      fields: ["phone", "invoiceTermsDays"],
      company: { ...opened, phone: null, invoiceTermsDays: 15 },
    });
    // Not the address either, which nobody else had changed.
    expect(await row(w.a.companyId)).toStrictEqual(before);
    // What is stored is now what was seen: a second press goes through, and so does the
    // same press again when its answer was lost.
    const again = {
      ...sent,
      seen: { address: "1 Main St", phone: null, invoiceTermsDays: 15 },
    };
    for (const _press of [1, 2]) {
      expect(await company(admin.who).update(again)).toMatchObject(sent);
    }
  });

  it("lets two admins change different details, and both stand", async () => {
    const admin = await member(owner, w, "a", "admin");
    const other = await member(owner, w, "a", "admin", { label: "other" });
    await Promise.all([
      company(admin.who).update({ email: "a@bluebird.test", seen: { email: null } }),
      company(other.who).update({ invoiceTermsDays: 30, seen: { invoiceTermsDays: 0 } }),
    ]);
    expect(await row(w.a.companyId)).toMatchObject({
      email: "a@bluebird.test",
      invoiceTermsDays: 30,
    });
  });

  // A switch has two values, so what is stored is always the one seen or the one asked for.
  it("never stops a switch, whoever turned it meanwhile", async () => {
    const admin = await member(owner, w, "a", "admin");
    for (const stored of [true, false]) {
      for (const seen of [true, false]) {
        await company(admin.who).update({ scheduleEnforced: stored });
        expect(
          await company(admin.who).update({
            scheduleEnforced: !seen,
            seen: { scheduleEnforced: seen },
          }),
        ).toMatchObject({ scheduleEnforced: !seen });
      }
    }
  });

  it("judges under the row's lock, and answers the company to nobody deactivated meanwhile", async () => {
    const admin = await member(owner, w, "a", "admin");
    const waiting = async (meanwhile: ReturnType<typeof sql> | null) => {
      let answer!: Promise<unknown>;
      await owner.transaction(async (tx) => {
        await tx
          .update(companies)
          .set({ phone: "401-555-0100" })
          .where(eq(companies.id, w.a.companyId));
        answer = company(admin.who)
          .update({ phone: "401-555-0199", seen: { phone: null } })
          .catch((error: { code: string }) => error.code);
        await waitForLockWait(owner, '%from "companies"%for no key update%');
        if (meanwhile !== null) await tx.execute(meanwhile);
      });
      return answer;
    };
    expect(await waiting(null)).toMatchObject({
      code: "stale",
      company: { phone: "401-555-0100" },
    });
    expect(
      await waiting(sql`update users set deactivated_at = now() where id = ${admin.id}`),
    ).toBe("UNAUTHORIZED");
  });

  it("refuses `seen` with nothing to change, and with a key it never changes", async () => {
    const admin = await member(owner, w, "a", "admin");
    for (const input of [
      { seen: { phone: null } },
      { phone: "1", seen: { timezone: "America/New_York" } },
    ]) {
      expect(await outcome(company(admin.who).update(input as never))).toBe(
        "BAD_REQUEST",
      );
    }
  });
});

// Statement budgets: the exact number of statements each phone procedure and each hot office
// read sends (the meter, @trader/db meter.ts), and, for every read, the same number after
// the company has grown. A statement added to one of these turns this red; a budget raised
// on purpose says why in its commit. Time is not measured here: a count is exact on every
// machine.
//
// Counted inside a rolled-back owner transaction, as every rolled-back suite calls: the
// procedure's own transaction is a savepoint, so `savepoint` and `release` stand where a
// deployed call sends `begin` and `commit`, one for one. The role check runs once per pool
// in production; it is taken first here so that no budget carries it.
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  companies,
  customers,
  invoiceCounters,
  invoiceLineItems,
  invoices,
  shifts,
  jobs,
  users,
} from "@trader/db/schema";

import { PHONE_PROCEDURES } from "../../src/contract";
import { createContext, type Tx } from "../../src/core/context";
import type { DemoDoor } from "../../src/core/context";
import type { Mailer } from "../../src/core/mailer";
import { localDirectory } from "../../src/core/identity";
import type { CallLine } from "../../src/core/observe";
import { createCallerFactory, runtimeRoleChecked } from "../../src/core/trpc";
import { workDate } from "../../src/labor/work-date";
import { appRouter } from "../../src/router";
import {
  REQUEST_ID,
  asTenant,
  boundIn,
  eventIn,
  ownerDb,
  quietReporter,
  rolledBack,
  txAsDb,
  uuidv7,
  workDayIn,
  type WorkDay,
} from "../helpers";

const owner = ownerDb();
afterAll(async () => {
  await owner.$client.end();
});

const NY = "America/New_York";

// The budgets. Phone procedures first (contract/phone.ts), then the hot office reads.
const READS = {
  "me.get": 6,
  // After a sign-in by the phone's key: one more, the address changes since it was made.
  "me.get, by a key": 7,
  "overview.today": 14,
  "people.list": 9,
  "status.get": 0,
  "sync.pull": 13,
  "job.list": 10,
  "job.read": 14,
  "customer.list": 7,
  "invoice.list": 8,
  "invoice.totals": 9,
  // An issued invoice, read and drawn on the admin's phone as in the office.
  "invoice.read": 12,
  "invoice.pdf": 13,
  "labor.hours": 11,
  "labor.ledger": 11,
  "shift.week": 9,
  "company.get": 7,
} as const;
const WRITES = {
  "me.update": 7,
  "me.sendEmailCode": 9,
  "me.addEmail": 11,
  "job.update": 10,
  "job.setLocation": 10,
  "shift.create": 12,
  "shift.moveToday": 14,
  "shift.update": 15,
  "shift.endEarly": 12,
  "shift.remove": 12,
  "invoice.send": 23,
  "invoice.recordPayment": 12,
  "sync.push": 18,
  // A clock-in where the company enforces the schedule adds four (sync/schedule.ts): the
  // tap on the company's wall clock, the day's lock, the day's shifts, and the lock it puts
  // on the shift it is admitted on.
  "sync.push, on the schedule": 22,
  // Each further record adds 16: a push is one transaction per record, by design (sync/push.ts).
  "sync.push, two records": 34,
  "demo.signIn": 0,
  "demo.signIn, admitted": 4,
} as const;

const callerOf = createCallerFactory(appRouter);
type Api = ReturnType<typeof callerOf>;

function counter(
  tx: Tx,
  who: unknown,
  demo: DemoDoor | null = null,
  emailCode: string | null = null,
  mailer?: Mailer,
) {
  const lines: CallLine[] = [];
  const api: Api = callerOf(
    createContext({
      db: txAsDb(tx),
      identity: who,
      directory: localDirectory,
      reporter: quietReporter,
      requestId: REQUEST_ID,
      waits: "inherit",
      observe: (line) => lines.push(line),
      demo,
      emailCode,
      mailer,
    }),
  );
  // The statements of one call, which must succeed; `answer`, when given, is what it must
  // answer, so a budget never stands for a path the call did not take.
  return async (call: (api: Api) => Promise<unknown>, answer?: unknown) => {
    const value = await call(api);
    if (answer !== undefined) expect(value).toMatchObject(answer as object);
    const line = lines.at(-1)!;
    expect([line.path, line.ok]).toEqual([line.path, true]);
    return line.statements;
  };
}

type World = WorkDay & {
  admin: Awaited<ReturnType<typeof boundIn>>;
  worker: Awaited<ReturnType<typeof boundIn>>;
  today: string;
  // An invoice of 10.00, issued by `issued` once the caller is counted.
  invoice: string;
};

// A company with an admin, a worker on today's shift, two jobs, an invoice and a day of
// history, and the number series the invoice is issued in.
async function world(tx: Tx): Promise<World> {
  const d = await workDayIn(tx);
  const admin = await boundIn(tx, d.companyId, "admin");
  const worker = await boundIn(tx, d.companyId, "worker");
  const today = workDate(new Date(), NY);
  await shift(tx, d.companyId, worker.id, d.J, today);
  await history(tx, d, [worker.id, d.w1], 1);
  const invoice = await invoiceIn(tx, d.companyId, d.customerId, d.J, 1);
  await tx
    .insert(invoiceCounters)
    .values({ companyId: d.companyId, nextInvoiceNumber: 1 });
  return { ...d, admin, worker, today, invoice };
}

// The world's invoice issued, as the office issues it: what the phone reads, emails and
// records a payment against. Not counted.
const issued = (w: World, asAdmin: ReturnType<typeof counter>) =>
  asAdmin((api) => api.invoice.issue({ invoiceId: w.invoice }), { result: "issued" });

// A mail service that takes every message: invoice.send down the path that sends.
const taking: Mailer = { send: () => Promise.resolve({ ok: true, messageId: "msg_1" }) };

const shift = (tx: Tx, companyId: string, userId: string, jobId: string, day: string) =>
  tx.insert(shifts).values({
    id: uuidv7(),
    companyId,
    userId,
    jobId,
    workDate: day,
    expectedStart: "00:00",
    expectedEnd: "23:59",
  });

const daysAgo = (n: number) =>
  new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

// A finished day, `ago` days back, for each worker: what grows with time.
async function history(tx: Tx, d: WorkDay, workers: string[], ago: number) {
  const y = daysAgo(ago);
  for (const worker of workers) {
    await eventIn(tx, d, { worker, job: d.J, type: "started", client: `${y}T13:00:00Z` });
    await eventIn(tx, d, { worker, job: d.J, type: "ended", client: `${y}T21:00:00Z` });
  }
}

// A draft invoice for the job with `lines` lines.
async function invoiceIn(
  tx: Tx,
  companyId: string,
  customerId: string,
  jobId: string,
  lines: number,
) {
  const [row] = await tx
    .insert(invoices)
    .values({ companyId, customerId, jobId, currency: "USD", taxCents: 0 })
    .returning({ id: invoices.id });
  for (let position = 1; position <= lines; position++) {
    await tx.insert(invoiceLineItems).values({
      companyId,
      invoiceId: row!.id,
      currency: "USD",
      position,
      description: `Line ${position}`,
      quantity: "1",
      unitPriceCents: 1000,
      amountCents: 1000,
    });
  }
  return row!.id;
}

// More of everything each read walks: workers on today's shifts and their history, the
// worker's own earlier day, customers, jobs and invoices.
async function grow(tx: Tx, w: World) {
  await tx.execute(sql`reset role`);
  const more: string[] = [];
  for (let i = 0; i < 4; i++) more.push((await boundIn(tx, w.companyId, "worker")).id);
  for (const id of more) await shift(tx, w.companyId, id, w.K, w.today);
  await history(tx, w, [...more, w.w2], 1);
  await history(tx, w, [w.worker.id], 2);
  for (let i = 0; i < 3; i++) {
    const [c] = await tx
      .insert(customers)
      .values({ companyId: w.companyId, name: `Customer ${i}` })
      .returning({ id: customers.id });
    const [j] = await tx
      .insert(jobs)
      .values({ companyId: w.companyId, customerId: c!.id, name: `Job ${i}` })
      .returning({ id: jobs.id });
    await invoiceIn(tx, w.companyId, c!.id, j!.id, 2);
    await invoiceIn(tx, w.companyId, w.customerId, w.J, 2);
  }
  await asTenant(tx, w.companyId);
}

const reads = (w: World): Record<keyof typeof READS, (api: Api) => Promise<unknown>> => ({
  "me.get": (api) => api.me.get(),
  "me.get, by a key": (api) => api.me.get({ keyMadeAt: new Date() }),
  "overview.today": (api) => api.overview.today(),
  "people.list": (api) => api.people.list(),
  "status.get": (api) =>
    api.status.get({ protocolVersion: 1, platform: "ios", build: 1 }),
  "sync.pull": (api) => api.sync.pull({ protocolVersion: 1 }),
  "job.list": (api) => api.job.list(),
  "job.read": (api) => api.job.read({ jobId: w.J }),
  "customer.list": (api) => api.customer.list(),
  "invoice.list": (api) => api.invoice.list(),
  "invoice.totals": (api) => api.invoice.totals(),
  "invoice.read": (api) => api.invoice.read({ invoiceId: w.invoice }),
  "invoice.pdf": async (api) => {
    const page = await api.invoice.pdf({ invoiceId: w.invoice });
    expect(page.result).toBe("rendered");
    return page;
  },
  "labor.hours": (api) => api.labor.hours({ from: daysAgo(2), to: w.today }),
  "labor.ledger": (api) =>
    api.labor.ledger({ workerId: w.worker.id, from: daysAgo(2), to: w.today }),
  "shift.week": (api) => api.shift.week({ weekStart: mondayOf(w.today) }),
  "company.get": (api) => api.company.get(),
});

function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Who calls each: the phone's own reads as the worker, everything else as the admin.
const AS_WORKER = new Set(["me.get", "me.get, by a key", "sync.pull", "status.get"]);

describe("statement budgets", () => {
  it("has a budget for every phone procedure", () => {
    const budgeted = new Set([...Object.keys(READS), ...Object.keys(WRITES)]);
    expect(PHONE_PROCEDURES.filter((p) => !budgeted.has(p))).toEqual([]);
  });

  it("holds every read to its budget, at two sizes of company", async () => {
    await rolledBack(owner, async (tx) => {
      const w = await world(tx);
      await asTenant(tx, w.companyId);
      await runtimeRoleChecked(txAsDb(tx));
      const asWorker = counter(tx, w.worker.who);
      const asAdmin = counter(tx, w.admin.who);
      await issued(w, asAdmin);
      const measure = async () => {
        const out: Record<string, number> = {};
        for (const [path, call] of Object.entries(reads(w))) {
          out[path] = await (AS_WORKER.has(path) ? asWorker : asAdmin)(call);
        }
        return out;
      };
      const small = await measure();
      await grow(tx, w);
      const large = await measure();
      expect(small).toEqual(READS);
      expect(large).toEqual(READS);
    });
  });

  it("holds every phone write to its budget", async () => {
    await rolledBack(owner, async (tx) => {
      const w = await world(tx);
      await asTenant(tx, w.companyId);
      await runtimeRoleChecked(txAsDb(tx));
      const asWorker = counter(tx, w.worker.who);
      const asAdmin = counter(tx, w.admin.who);
      const out: Record<string, number> = {};
      // Invoices on the admin's phone: the issued invoice emailed, and a payment recorded
      // against it, each down the path that writes.
      await issued(w, asAdmin);
      out["invoice.send"] = await counter(
        tx,
        w.admin.who,
        null,
        null,
        taking,
      )(
        (api) =>
          api.invoice.send({
            id: uuidv7(),
            invoiceId: w.invoice,
            to: "billing@customer.test",
          }),
        { result: "sent" },
      );
      out["invoice.recordPayment"] = await asAdmin(
        (api) =>
          api.invoice.recordPayment({
            id: uuidv7(),
            invoiceId: w.invoice,
            amountCents: 500,
            paidOn: w.today,
            method: "check",
            note: null,
          }),
        { result: "recorded" },
      );
      // A worker's name is the office's: the admin's own.
      out["me.update"] = await asAdmin((api) =>
        api.me.update({ name: "Renamed", phone: null }),
      );
      out["job.update"] = await asAdmin((api) =>
        api.job.update({ jobId: w.K, customerId: w.customerId, name: "K renamed" }),
      );
      out["job.setLocation"] = await asAdmin((api) =>
        api.job.setLocation({
          jobId: w.K,
          location: { lat: 41.8, lng: -71.4, radiusM: 150 },
        }),
      );
      const planned = uuidv7();
      out["shift.create"] = await asAdmin((api) =>
        api.shift.create({
          userId: w.w1,
          jobId: w.K,
          expectedStart: "07:00",
          expectedEnd: "15:00",
          days: [{ id: planned, workDate: w.today }],
        }),
      );
      // Schedule on the admin's phone: the shift just planned, edited, ended early and
      // removed, each down the path that writes. The edit is the widest one: given to
      // another person and another job.
      out["shift.update"] = await asAdmin(
        (api) =>
          api.shift.update({
            shiftId: planned,
            workDate: w.today,
            expectedStart: "08:00",
            expectedEnd: "15:00",
            userId: w.w2,
            jobId: w.J,
          }),
        { result: "updated" },
      );
      out["shift.endEarly"] = await asAdmin(
        (api) => api.shift.endEarly({ shiftId: planned, expectedEnd: "14:00" }),
        { result: "updated" },
      );
      out["shift.remove"] = await asAdmin(
        (api) => api.shift.remove({ shiftId: planned }),
        { result: "removed" },
      );
      out["shift.moveToday"] = await asAdmin((api) =>
        api.shift.moveToday({
          id: uuidv7(),
          userId: w.worker.id,
          jobId: w.K,
          at: "12:00",
          expectedEnd: "16:00",
        }),
      );
      const event = (
        type: "started" | "paused" | "resumed",
        over: { workerId?: string; jobId?: string; clientTimestamp?: Date } = {},
      ) => ({
        id: uuidv7(),
        kind: "labor_event" as const,
        schemaVersion: 1,
        payload: {
          workerId: w.worker.id,
          jobId: w.K,
          type,
          clientTimestamp: new Date(),
          location: null,
          timeSetByUser: false,
          capturedOffline: false,
          ...over,
        },
      });
      const push = (records: ReturnType<typeof event>[]) => (api: Api) =>
        api.sync.push({ protocolVersion: 1, deviceNow: new Date(), records });
      const accepted = (n: number) => ({
        results: Array.from({ length: n }, () => ({ result: "accepted" })),
      });
      out["sync.push"] = await asWorker(push([event("started")]), accepted(1));
      // A second record's own cost: the difference is what each further record adds.
      out["sync.push, two records"] = await asWorker(
        push([event("paused"), event("resumed")]),
        accepted(2),
      );
      // A clock-in the schedule decides: enforced by the company, and admitted on the shift
      // of that day, which it locks. The tap is on the hour, so at no minute of the day does
      // it fall outside a shift that ends at 23:59.
      const hour = 3_600_000;
      const onTheHour = new Date(Math.floor(Date.now() / hour) * hour);
      await tx.execute(sql`reset role`);
      await tx
        .update(companies)
        .set({ scheduleEnforced: true })
        .where(eq(companies.id, w.companyId));
      const scheduled = await boundIn(tx, w.companyId, "worker");
      await shift(tx, w.companyId, scheduled.id, w.J, workDate(onTheHour, NY));
      await asTenant(tx, w.companyId);
      const tap = event("started", {
        workerId: scheduled.id,
        jobId: w.J,
        clientTimestamp: onTheHour,
      });
      out["sync.push, on the schedule"] = await counter(tx, scheduled.who)(
        push([tap]),
        accepted(1),
      );
      // Admitted, and not only stored: a start the schedule does not admit sends one less.
      expect(
        await tx
          .select({ lockedBy: shifts.lockedByEventId })
          .from(shifts)
          .where(eq(shifts.userId, scheduled.id)),
      ).toEqual([{ lockedBy: tap.id }]);
      // A worker invited by number adds an email: the code, then the check. The development
      // identity's one code, so no mail is sent and the path is the whole of it.
      await tx.execute(sql`reset role`);
      await tx
        .update(users)
        .set({ email: null, signInPhone: "+14015550188" })
        .where(eq(users.id, w.worker.id));
      await asTenant(tx, w.companyId);
      const adding = counter(tx, w.worker.who, null, "123456");
      out["me.sendEmailCode"] = await adding(
        (api) => api.me.sendEmailCode({ email: "added@crew.test", language: "en" }),
        { result: "sent" },
      );
      out["me.addEmail"] = await adding((api) => api.me.addEmail({ code: "123456" }), {
        result: "added",
      });
      // No Demo door on this host: refused as data, before any statement.
      out["demo.signIn"] = await counter(tx, null)(
        (api) => api.demo.signIn({ phone: "+14015550100", code: "000000" }),
        { result: "refused" },
      );
      // The door's whole path, up to the provider's ticket: a Demo person's number.
      await tx.execute(sql`reset role`);
      await tx
        .update(users)
        .set({ signInPhone: "+14015550100" })
        .where(eq(users.id, w.worker.id));
      await tx.update(companies).set({ demo: true }).where(eq(companies.id, w.companyId));
      await asTenant(tx, w.companyId);
      const door: DemoDoor = {
        code: "demo-code",
        companyId: w.companyId,
        ticket: async () => "ticket",
      };
      out["demo.signIn, admitted"] = await counter(
        tx,
        null,
        door,
      )((api) => api.demo.signIn({ phone: "+14015550100", code: "demo-code" }), {
        result: "ticket",
        ticket: "ticket",
      });
      expect(out).toEqual(WRITES);
    });
  });
});

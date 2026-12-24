// One morning followed across every hand-over, in a database of its own and, once the seed
// has made the company and its admin, through the real procedures alone: the office plans two
// people, each phone shows them their shift, they clock in on it, and the same hours come out
// in Hours, in the payroll file, on the job and on an invoice that is issued and paid. Every
// step has its own suite, on data of its own; this one fails when what a step leaves is not
// what the next one reads. An answer is held to its values, never to its whole shape, which
// may gain a field.
import { seed } from "@trader/db";
import { entries } from "@trader/db/schema";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { appCaller, disposableDb, identity, uuidv7 } from "../helpers";

// A Tuesday. New York is five hours behind UTC that week.
const DAY = "2026-11-24";
const at = (time: string, day = DAY) => new Date(`${day}T${time}:00-05:00`);

let D: Awaited<ReturnType<typeof disposableDb>>;
beforeAll(async () => {
  D = await disposableDb();
  // The server's clock is moved along the day below. The database keeps its own, which
  // stamps receipts, so a tap sent at once is flagged as from a wrong clock; it counts all
  // the same.
  vi.useFakeTimers({ toFake: ["Date"] });
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await D.drop();
}, 60_000);

it("carries a planned morning, counted once, to the payroll file and a paid invoice", async () => {
  // The evening before: the schedule decides who may clock in, and two people are on it.
  vi.setSystemTime(at("17:00", "2026-11-23"));
  await D.owner.transaction((tx) =>
    seed(tx, {
      companyId: uuidv7(),
      companyName: "Morning Painting",
      timezone: "America/New_York",
      adminEmail: "office@co.test",
      adminName: "Office",
    }),
  );
  const app = D.app();
  const office = appCaller(app, identity("sub-office", "office@co.test"));
  const [customerId, jobId] = [uuidv7(), uuidv7()];
  expect(await office.company.update({ scheduleEnforced: true })).toMatchObject({
    scheduleEnforced: true,
  });
  expect(
    await office.customer.create({ id: customerId, name: "Casey Lee" }),
  ).toMatchObject({ result: "created" });
  expect(
    await office.job.create({ id: jobId, customerId, name: "Elm St" }),
  ).toMatchObject({ result: "created" });
  const person = (name: string, email: string) => ({
    id: uuidv7(),
    shiftId: uuidv7(),
    name,
    email,
    phone: appCaller(app, identity(`sub-${email}`, email)),
  });
  const ana = { ...person("Ana Ruiz", "ana@co.test"), hundredths: 400, hours: "4.00" };
  const luis = { ...person("Luis Vega", "luis@co.test"), hundredths: 350, hours: "3.50" };
  const crew = [ana, luis];
  for (const p of crew) {
    expect(
      await office.people.invite({ id: p.id, name: p.name, email: p.email }),
    ).toMatchObject({ result: "invited" });
    expect(
      await office.shift.create({
        userId: p.id,
        jobId,
        expectedStart: "08:00",
        expectedEnd: "12:00",
        days: [{ id: p.shiftId, workDate: DAY }],
      }),
    ).toMatchObject({ result: "planned", days: [{ result: "created" }] });
  }

  // Before work, each phone shows its own shift and nobody else's.
  vi.setSystemTime(at("07:30"));
  const shift = { workDate: DAY, start: "08:00", end: "12:00", job: { id: jobId } };
  for (const p of crew) {
    expect(await p.phone.sync.pull({ protocolVersion: 1 }), p.name).toMatchObject({
      scheduleEnforced: true,
      shifts: [{ id: p.shiftId, ...shift, locked: false }],
      sessions: [],
    });
  }

  // Every push is sent twice, as by a phone that got no answer; the second counts nothing.
  const push = async (
    p: (typeof crew)[number],
    ...taps: { type: "started" | "ended"; time: string }[]
  ) => {
    const now = new Date();
    const records = taps.map(({ type, time }) => ({
      id: uuidv7(at(time).getTime()),
      kind: "labor_event",
      schemaVersion: 1,
      payload: {
        workerId: p.id,
        jobId,
        type,
        clientTimestamp: at(time),
        location: { lat: 41.82, lng: -71.41, accuracyM: 8 },
        timeSetByUser: false,
        capturedOffline: at(time) < now,
      },
    }));
    for (const result of ["accepted", "duplicate"]) {
      const answer = await p.phone.sync.push({
        protocolVersion: 1,
        deviceNow: now,
        records,
      });
      expect(answer.results, `${p.name}'s push, to be ${result}`).toMatchObject(
        records.map(({ id }) => ({ id, result })),
      );
    }
  };
  // Ana's phone sends each tap as she makes it; Luis's finds a signal after noon.
  vi.setSystemTime(at("08:00"));
  await push(ana, { type: "started", time: "08:00" });
  vi.setSystemTime(at("12:00"));
  await push(ana, { type: "ended", time: "12:00" });
  vi.setSystemTime(at("12:20"));
  await push(luis, { type: "started", time: "08:30" }, { type: "ended", time: "12:00" });
  expect(await D.owner.$count(entries), "a stored entry for each tap").toBe(4);
  // Each clocked in on the shift the office planned: it is locked by it.
  for (const p of crew) {
    expect(await p.phone.sync.pull({ protocolVersion: 1 }), p.name).toMatchObject({
      shifts: [{ id: p.shiftId, ...shift, locked: true }],
      sessions: [{ jobId, workDate: DAY, state: "ended" }],
    });
  }

  // The end of the day, at the office. Hours, and the payroll file with the same two rows.
  vi.setSystemTime(at("17:00"));
  const range = { from: DAY, to: DAY };
  expect(await office.labor.hours(range), "Hours").toMatchObject({
    workers: crew.map((p) => ({
      worker: { id: p.id },
      days: [{ workDate: DAY, hundredths: p.hundredths }],
    })),
    totals: { hundredths: 750, openSessions: 0 },
  });
  const file = await office.labor.export(range);
  const [columns, ...rows] = file.csv
    .trimEnd()
    .split("\r\n")
    .map((line) => line.split(","));
  expect(
    rows.map((row) =>
      ["employee_id", "work_date", "job_id", "hours"].map(
        (column) => row[columns!.indexOf(column)],
      ),
    ),
    "the payroll file",
  ).toEqual(crew.map((p) => [p.id, DAY, jobId, p.hours]));

  // The job's hours, and the same figure offered beside its invoice.
  const both = { week: 750, toDate: 750 };
  expect(await office.job.read({ jobId }), "the job's page").toMatchObject({
    hours: both,
  });
  expect(await office.job.list(), "the list of jobs").toMatchObject([
    { id: jobId, hours: both },
  ]);
  const invoiceId = uuidv7();
  expect(
    await office.invoice.create({ id: invoiceId, jobId, currency: "USD" }),
  ).toMatchObject({ result: "created" });
  const { labor } = await office.invoice.suggest({ invoiceId });
  expect(labor, "what the invoice offers").toMatchObject([
    { workDate: DAY, hundredths: 750, quantity: "7.50" },
  ]);

  // 7.50 hours at a typed 65.00 is 487.50: billed, paid, and nothing is owed.
  const line = {
    description: "Painting",
    quantity: labor[0]!.quantity,
    unit: "hours",
    unitPriceCents: 6_500,
  };
  const totalCents = 48_750;
  expect(
    await office.invoice.update({
      invoiceId,
      taxCents: 0,
      lines: [{ id: uuidv7(), ...line }],
    }),
  ).toMatchObject({ result: "saved" });
  expect(await office.invoice.issue({ invoiceId, totalCents })).toMatchObject({
    result: "issued",
  });
  expect(await office.invoice.totals(), "before the payment").toMatchObject({
    outstanding: [{ currency: "USD", cents: totalCents }],
  });
  expect(
    await office.invoice.recordPayment({
      id: uuidv7(),
      invoiceId,
      amountCents: totalCents,
      paidOn: DAY,
      method: "check",
      note: null,
    }),
  ).toMatchObject({ result: "recorded" });
  expect(await office.invoice.read({ invoiceId }), "the invoice").toMatchObject({
    status: "paid",
    lines: [{ quantity: "7.500", amountCents: totalCents }],
    totalCents,
    paidCents: totalCents,
    owedCents: 0,
  });
  expect(await office.invoice.totals(), "after the payment").toMatchObject({
    outstanding: [],
    paidThisMonth: [{ currency: "USD", cents: totalCents }],
  });
  expect(await office.job.read({ jobId }), "where the job stands").toMatchObject({
    steps: { scheduled: true, hoursRecorded: true, invoiced: true, paid: true },
  });
}, 30_000);

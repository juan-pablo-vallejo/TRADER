// Invoices: invoice.create, save, remove, issue, void, list, read and suggest. A
// draft's lines are snapshots priced by the admin alone; a save and an issue go over no draft
// stored since the one they name; an issue takes the next number of the company's series and
// freezes the invoice; a void is the one change after it; a retry answers what the first call
// did; another company's invoice is one FORBIDDEN on every procedure. Rolled-back
// transactions; fifty issues at once are invoice-commit.test.ts's, the database's own guards
// the db suite's (invoices/invoice-guards.test.ts).
import { invoiceCounters, invoiceLineItems, invoices } from "@trader/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { MAX_SEEN_DRAFTS } from "../../src/contract";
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
  workedDay,
} from "../helpers";

const owner = ownerDb();
afterAll(async () => {
  await owner.$client.end();
});

// A working day with a number series starting at 1042, an admin, and a second company
// beside it with an invoice of its own.
async function office(tx: Tx, counter = true) {
  const day = await workDayIn(tx);
  const other = await workDayIn(tx);
  const admin = await boundIn(tx, day.companyId, "admin");
  const worker = await boundIn(tx, day.companyId, "worker");
  if (counter) {
    await tx.insert(invoiceCounters).values({
      companyId: day.companyId,
      nextInvoiceNumber: 1042,
    });
  }
  const [foreign] = await tx
    .insert(invoices)
    .values({
      companyId: other.companyId,
      customerId: other.customerId,
      jobId: other.J,
      currency: "USD",
      taxCents: 0,
    })
    .returning({ id: invoices.id });
  await becomeApp(tx);
  const as = (who: unknown) => appCallerIn(tx, who).invoice;
  return { day, other, admin, worker, as, bill: as(admin.who), foreign: foreign!.id };
}

const line = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  description: "Interior repaint, two coats",
  quantity: "8",
  unit: "h" as string | null,
  unitPriceCents: 6500,
  ...over,
});

// A draft on J with one line, saved.
async function draft(
  o: Awaited<ReturnType<typeof office>>,
  lines = [line()],
  taxCents = 0,
) {
  const id = uuidv7();
  await o.bill.create({ id, jobId: o.day.J, currency: "USD" });
  await o.bill.update({ invoiceId: id, taxCents, lines });
  return id;
}

// A draft as a page holds it and names it again: what a save writes, and nothing else.
type Read = Awaited<ReturnType<Awaited<ReturnType<typeof office>>["bill"]["read"]>>;
type Held = ReturnType<typeof held>;
const held = ({ taxCents, dueOn, lines }: Read) => ({
  taxCents,
  dueOn,
  lines: lines.map(({ amountCents: _amount, ...l }) => l),
});

const rowsOf = async (tx: Tx, d: WorkDay) => {
  await tx.execute(sql`reset role`);
  const rows = await tx
    .select({ id: invoices.id, number: invoices.number })
    .from(invoices)
    .where(eq(invoices.companyId, d.companyId))
    .orderBy(asc(invoices.createdAt), asc(invoices.id));
  await becomeApp(tx);
  await tx.execute(sql`select set_config('app.company_id', ${d.companyId}, true)`);
  return rows;
};

describe("invoice.create", () => {
  it("makes a draft for the job's own customer; sent again it is `duplicate`", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = uuidv7();
      const made = { id, jobId: o.day.J, currency: "USD" };
      expect(await o.bill.create(made)).toEqual({ result: "created" });
      expect(await o.bill.create(made)).toEqual({ result: "duplicate" });
      // The same id for another job or currency.
      for (const other of [
        { ...made, jobId: o.day.K },
        { ...made, currency: "CAD" },
      ]) {
        expect(await o.bill.create(other)).toEqual({
          result: "rejected",
          code: "id_conflict",
        });
      }
      expect(await o.bill.read({ invoiceId: id })).toMatchObject({
        state: "draft",
        number: null,
        customer: { id: o.day.customerId },
        job: { id: o.day.J },
        currency: "USD",
        lines: [],
        subtotalCents: 0,
        taxCents: 0,
        totalCents: 0,
      });
      expect(await rowsOf(tx, o.day)).toHaveLength(1);
    });
  });

  it("refuses a job that is missing or another company's, and a malformed draft", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      for (const jobId of [o.other.J, uuidv7()]) {
        expect(
          await outcome(o.bill.create({ id: uuidv7(), jobId, currency: "USD" })),
        ).toBe("FORBIDDEN");
      }
      for (const currency of ["usd", "US", "DOLLARS", ""]) {
        expect(
          await outcome(o.bill.create({ id: uuidv7(), jobId: o.day.J, currency })),
        ).toBe("BAD_REQUEST");
      }
      // Another company's invoice id for a draft of ours: taken, and nothing said of by what.
      expect(
        await o.bill.create({ id: o.foreign, jobId: o.day.J, currency: "USD" }),
      ).toEqual({ result: "rejected", code: "id_conflict" });
      expect(await rowsOf(tx, o.day)).toEqual([]);
    });
  });
});

describe("invoice.update", () => {
  it("stores the lines as sent, in order, each amount its quantity times its price", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const lines = [
        line({
          quantity: "2.5",
          unitPriceCents: 4599,
          unit: "gal",
          description: "Primer",
        }),
        // Copied from a day's hours: it keeps which day. The others are typed, and have none.
        line({
          quantity: "0.335",
          unitPriceCents: 100,
          unit: null,
          workDate: "2026-10-05",
        }),
        line({ quantity: "12", unitPriceCents: 0, description: "Touch-up, no charge" }),
      ];
      const id = await draft(o, lines, 807);
      const read = await o.bill.read({ invoiceId: id });
      expect(read.lines).toEqual([
        { ...lines[0], quantity: "2.500", amountCents: 11498, workDate: null },
        { ...lines[1], quantity: "0.335", amountCents: 34 },
        { ...lines[2], quantity: "12.000", amountCents: 0, workDate: null },
      ]);
      expect(read).toMatchObject({
        subtotalCents: 11532,
        taxCents: 807,
        totalCents: 12339,
      });
      // The list answers the same totals.
      expect((await o.bill.list()).items.find((i) => i.id === id)).toMatchObject({
        state: "draft",
        subtotalCents: 11532,
        totalCents: 12339,
      });
      // Saved again with one line: the draft is what was last sent, whole.
      await o.bill.update({ invoiceId: id, taxCents: 0, lines: [lines[1]!] });
      expect((await o.bill.read({ invoiceId: id })).lines.map((l) => l.id)).toEqual([
        lines[1]!.id,
      ]);
    });
  });

  it("refuses what cannot be a line and an amount too large", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o, []);
      const saving = (lines: unknown[], taxCents = 0) =>
        o.bill.update({ invoiceId: id, taxCents, lines: lines as never });
      const twice = line();
      for (const bad of [
        [line({ description: "  " })],
        [line({ quantity: "0" })],
        [line({ quantity: "-1" })],
        [line({ quantity: "1.2345" })],
        [line({ unitPriceCents: -1 })],
        [line({ unitPriceCents: 10.5 })],
        [line({ unit: " " })],
        [line({ workDate: "2026-02-30" })],
        [line({ workDate: "" })],
        [line({ workDate: "0000-01-01" })],
        [twice, twice],
        Array.from({ length: 101 }, () => line()),
      ]) {
        expect(await outcome(saving(bad))).toBe("BAD_REQUEST");
      }
      expect(await outcome(saving([], -1))).toBe("BAD_REQUEST");
      expect(
        await saving([line({ quantity: "999999999", unitPriceCents: 1000 })]),
      ).toEqual({ result: "rejected", code: "too_large" });
      expect(
        await saving([line({ quantity: "1", unitPriceCents: 2_147_483_000 })], 1000),
      ).toEqual({ result: "rejected", code: "too_large" });
      expect(await saving([line()])).toEqual({ result: "saved" });
      expect((await o.bill.read({ invoiceId: id })).lines).toHaveLength(1);
    });
  });

  it("writes nothing over a draft stored again since it was opened, and answers that one", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      const save = (draft: Held, seen: Held[]) =>
        o.bill.update({ invoiceId: id, ...draft, seen });
      // Two screens open it. One adds a line; the other changes a word.
      const opened = held(await o.bill.read({ invoiceId: id }));
      const trim = line({ description: "Trim", unitPriceCents: 40000, workDate: null });
      const theirs = { ...opened, lines: [...opened.lines, trim as Held["lines"][0]] };
      const mine = {
        ...opened,
        lines: [{ ...opened.lines[0]!, description: "My own words" }],
      };
      expect(await save(theirs, [opened])).toEqual({ result: "saved" });
      const stored = await o.bill.read({ invoiceId: id });
      expect(stored.lines.map((l) => l.description)).toEqual([
        opened.lines[0]!.description,
        "Trim",
      ]);
      // Refused each time it is pressed: a save never goes over the stored draft.
      for (const _press of [1, 2]) {
        expect(await save(mine, [opened])).toEqual({
          result: "rejected",
          code: "stale",
          stored,
        });
      }
      expect(await o.bill.read({ invoiceId: id })).toEqual(stored);
      // The one it answered, opened in its turn, is saved.
      expect(await save(mine, [held(stored)])).toEqual({ result: "saved" });
      expect((await o.bill.read({ invoiceId: id })).lines).toMatchObject(mine.lines);
    });
  });

  it("knows a draft stored again by any part of it, whatever it comes to", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o, [line(), line({ description: "Primer" })], 807);
      const opened = held(await o.bill.read({ invoiceId: id }));
      const [first, second] = opened.lines as [Held["lines"][0], Held["lines"][0]];
      const typed = { ...opened, dueOn: "2027-01-15", seen: [opened] };
      for (const since of [
        { taxCents: 0 },
        { dueOn: "2026-12-01" },
        { lines: [second, first] },
        { lines: [first] },
        { lines: [] },
        ...[
          { id: uuidv7() },
          { description: "Interior repaint" },
          { unit: null },
          { workDate: "2026-10-05" },
          // The same amount, so the same total.
          { quantity: "16", unitPriceCents: 3250 },
        ].map((change) => ({ lines: [{ ...first, ...change }, second] })),
      ]) {
        await o.bill.update({ invoiceId: id, ...opened, ...since });
        expect([since, await o.bill.update({ invoiceId: id, ...typed })]).toEqual([
          since,
          { result: "rejected", code: "stale", stored: expect.anything() },
        ]);
      }
      // Stored again as it was opened: nothing to go over.
      await o.bill.update({ invoiceId: id, ...opened });
      expect(await o.bill.update({ invoiceId: id, ...typed })).toEqual({
        result: "saved",
      });
    });
  });

  it("never stops a page's own saves: in a row, the same again, or after an answer that never came", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o, []);
      const opened = held(await o.bill.read({ invoiceId: id }));
      const lineId = uuidv7();
      const typed = (description: string): Held => ({
        ...opened,
        // As it is typed; it is stored as 2.500.
        lines: [
          {
            id: lineId,
            description,
            quantity: "2.5",
            unit: "h",
            unitPriceCents: 6500,
            workDate: null,
          },
        ],
      });
      const save = (words: string, seen: Held[]) =>
        o.bill.update({ invoiceId: id, ...typed(words), seen });
      const saved = { result: "saved" };
      expect(await save("One", [opened])).toEqual(saved);
      expect(await save("Two", [typed("One")])).toEqual(saved);
      // Sent again: what is stored is what it asks for.
      expect(await save("Two", [typed("One")])).toEqual(saved);
      // "Three" is stored and its answer lost, so the page names it beside the one before.
      expect(await save("Three", [typed("Two")])).toEqual(saved);
      expect(await save("Four", [typed("Two"), typed("Three")])).toEqual(saved);
      // "Five" is lost on its way there; the page cannot tell the two apart.
      expect(await save("Six", [typed("Four"), typed("Five")])).toEqual(saved);
      // "Five" arrives after all, and goes over nothing.
      expect(await save("Five", [typed("Four")])).toMatchObject({ code: "stale" });
      expect((await o.bill.read({ invoiceId: id })).lines).toMatchObject([
        { description: "Six" },
      ]);
    });
  });

  it("takes as seen no fewer than one draft, and no more than a page keeps", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o, []);
      const opened = held(await o.bill.read({ invoiceId: id }));
      const naming = (n: number) =>
        outcome(
          o.bill.update({
            invoiceId: id,
            ...opened,
            seen: Array.from({ length: n }, () => opened),
          }),
        );
      expect(await naming(0)).toBe("BAD_REQUEST");
      expect(await naming(1)).toBe("OK");
      expect(await naming(MAX_SEEN_DRAFTS)).toBe("OK");
      expect(await naming(MAX_SEEN_DRAFTS + 1)).toBe("BAD_REQUEST");
    });
  });
});

describe("invoice.suggest", () => {
  it("offers the job's hours a day, with no price", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      // w1 4 h and w2 8 h on J on the worked day.
      await workedDay(tx, o.day);
      await becomeApp(tx);
      const id = await draft(o, []);
      const offered = await o.bill.suggest({ invoiceId: id });
      expect(offered).toEqual({
        timezone: "America/New_York",
        labor: [
          {
            workDate: "2026-10-05",
            hundredths: 1200,
            quantity: "12.00",
            onTheClock: 0,
            otherDrafts: 0,
            invoices: [],
          },
        ],
      });
      // No price, rate or cost anywhere in what is offered.
      expect(JSON.stringify(offered)).not.toMatch(/cents|rate|cost/i);
    });
  });

  it("leaves a draft's lines as they were when the labor behind them changes", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      await workedDay(tx, o.day);
      await becomeApp(tx);
      const id = await draft(o, []);
      const offered = await o.bill.suggest({ invoiceId: id });
      const lines = [
        line({ description: "Labor, Oct 5", quantity: offered.labor[0]!.quantity }),
      ];
      await o.bill.update({ invoiceId: id, taxCents: 0, lines });
      const before = await o.bill.read({ invoiceId: id });
      // Later: more hours that day.
      await tx.execute(sql`reset role`);
      await eventIn(tx, o.day, {
        worker: o.day.userId,
        job: o.day.J,
        type: "started",
        client: "2026-10-05T12:00:00Z",
      });
      await eventIn(tx, o.day, {
        worker: o.day.userId,
        job: o.day.J,
        type: "ended",
        client: "2026-10-05T14:00:00Z",
      });
      await becomeApp(tx);
      expect((await o.bill.suggest({ invoiceId: id })).labor[0]!.quantity).toBe("14.00");
      expect(await o.bill.read({ invoiceId: id })).toEqual(before);
    });
  });

  it("says where else a day already is, each place once, and a void invoice is none", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      await workedDay(tx, o.day);
      await becomeApp(tx);
      const oct5 = () => line({ description: "Labor, Oct 5", workDate: "2026-10-05" });
      const placesOf = async (invoiceId: string) => {
        const [day, ...rest] = (await o.bill.suggest({ invoiceId })).labor;
        expect(rest).toEqual([]);
        return [day!.workDate, day!.otherDrafts, day!.invoices];
      };
      const held = (number: number, quantity: string) => ({ number, quantity });
      const asked = await draft(o, []);
      expect(await placesOf(asked)).toEqual(["2026-10-05", 0, []]);

      // On another draft, twice on it: one place. The draft asked about is not named: what
      // it holds is on its own page, saved or not.
      const first = await draft(o, [oct5(), oct5()]);
      expect(await placesOf(asked)).toEqual(["2026-10-05", 1, []]);
      expect(await placesOf(first)).toEqual(["2026-10-05", 0, []]);

      // Issued, it is that invoice, by its number, with both its lines' hours; and a day in
      // several places says each.
      await o.bill.issue({ invoiceId: first });
      expect(await placesOf(asked)).toEqual(["2026-10-05", 0, [held(1042, "16.00")]]);
      const second = await draft(o, [oct5()]);
      await o.bill.issue({ invoiceId: second });
      const third = await draft(o, [oct5()]);
      const fourth = await draft(o, [oct5()]);
      expect(await placesOf(asked)).toEqual([
        "2026-10-05",
        2,
        [held(1042, "16.00"), held(1043, "8.00")],
      ]);

      // Voided, it holds the day no more; deleted, a draft neither.
      await o.bill.void({ invoiceId: first });
      await o.bill.remove({ invoiceId: third });
      expect(await placesOf(asked)).toEqual(["2026-10-05", 1, [held(1043, "8.00")]]);
      await o.bill.void({ invoiceId: second });
      await o.bill.remove({ invoiceId: fourth });
      expect(await placesOf(asked)).toEqual(["2026-10-05", 0, []]);
    });
  });

  // The failure: a day billed with someone still on the clock grew by their hours once they
  // clocked out, and read as billed whole.
  it("says how much of a day each invoice holds, for a day can grow after it was billed", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const third = async (type: "started" | "ended", client: string) => {
        await tx.execute(sql`reset role`);
        await eventIn(tx, o.day, { worker: o.day.userId, job: o.day.J, type, client });
        await becomeApp(tx);
      };
      await tx.execute(sql`reset role`);
      await workedDay(tx, o.day);
      await third("started", "2026-10-05T12:00:00Z");
      const asked = await draft(o, []);
      const day = async () => (await o.bill.suggest({ invoiceId: asked })).labor[0]!;
      const oct5 = (over: Record<string, unknown> = {}) =>
        line({ workDate: "2026-10-05", ...over });
      const issued = async (lines: ReturnType<typeof line>[]) =>
        o.bill.issue({ invoiceId: await draft(o, lines) });

      await issued([oct5({ quantity: (await day()).quantity })]);
      await third("ended", "2026-10-05T20:00:00Z");
      expect(await day()).toMatchObject({
        quantity: "20.00",
        onTheClock: 0,
        invoices: [{ number: 1042, quantity: "12.00" }],
      });

      // The rest at two prices, on an invoice of its own: each holds its own.
      await issued([
        oct5({ quantity: "4.5" }),
        oct5({ quantity: "3.5", unitPriceCents: 9000 }),
      ]);
      // A line of the day no longer in hours, whatever became of its unit: how many the
      // invoice holds is not known, so none is said, not the other line's alone.
      await issued([oct5(), oct5({ quantity: "1", unit: "day" })]);
      await issued([oct5(), oct5({ quantity: "1", unit: null })]);
      expect((await day()).invoices).toEqual([
        { number: 1042, quantity: "12.00" },
        { number: 1043, quantity: "8.00" },
        { number: 1044, quantity: null },
        { number: 1045, quantity: null },
      ]);
    });
  });

  it("marks by the day a line was copied from, never by its words or another job's day", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      await workedDay(tx, o.day);
      await becomeApp(tx);
      const asked = await draft(o, []);
      const day = async () => (await o.bill.suggest({ invoiceId: asked })).labor[0];
      // Typed by hand, whatever it says: no day behind it.
      await draft(o, [line({ description: "Labor, Mon, Oct 5" })]);
      // The same day on another job of the company, issued.
      const elsewhere = uuidv7();
      await o.bill.create({ id: elsewhere, jobId: o.day.K, currency: "USD" });
      await o.bill.update({
        invoiceId: elsewhere,
        taxCents: 0,
        lines: [line({ workDate: "2026-10-05" })],
      });
      await o.bill.issue({ invoiceId: elsewhere });
      expect(await day()).toMatchObject({ otherDrafts: 0, invoices: [] });
      // Reworded, repriced and with other hours, a copied line is still that day's.
      const copied = line({ description: "Labor, Mon, Oct 5", workDate: "2026-10-05" });
      const other = await draft(o, [copied]);
      await o.bill.update({
        invoiceId: other,
        taxCents: 0,
        lines: [{ ...copied, description: "Prep and prime", quantity: "3", unit: null }],
      });
      expect(await day()).toMatchObject({ otherDrafts: 1, invoices: [] });
    });
  });

  it("offers no day that a line cannot keep, a phone's wrong clock included", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      // Two hours by a phone whose clock had gone back to its first day.
      for (const [type, client] of [
        ["started", "1970-01-01T14:00:00Z"],
        ["ended", "1970-01-01T16:00:00Z"],
      ] as const) {
        await eventIn(tx, o.day, { worker: o.day.w1, job: o.day.J, type, client });
      }
      await becomeApp(tx);
      const id = await draft(o, []);
      const [day] = (await o.bill.suggest({ invoiceId: id })).labor;
      expect(day).toMatchObject({ workDate: "1970-01-01", quantity: "2.00" });
      const copied = line({ quantity: day!.quantity, workDate: day!.workDate });
      expect(
        await o.bill.update({ invoiceId: id, taxCents: 0, lines: [copied] }),
      ).toEqual({ result: "saved" });
      expect((await o.bill.read({ invoiceId: id })).lines[0]!.workDate).toBe(
        "1970-01-01",
      );
    });
  });

  it("counts who is still on the clock beside a day's hours, and lists a day of only them", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      // Oct 5: w1 4 h and w2 8 h, and the day's own worker still on the clock.
      await workedDay(tx, o.day);
      const start = (worker: string, client: string, job = o.day.J) =>
        eventIn(tx, o.day, { worker, job, type: "started", client });
      await start(o.day.userId, "2026-10-05T12:00:00Z");
      // Oct 6: two people, neither with a clock-out. Oct 7: a third, on another job.
      await start(o.day.w1, "2026-10-06T12:00:00Z");
      await start(o.day.w2, "2026-10-06T12:30:00Z");
      await start(o.admin.id, "2026-10-07T12:00:00Z", o.day.K);
      // Oct 8: a clock-in taken back, so nobody was there.
      await eventIn(tx, o.day, {
        worker: o.worker.id,
        job: o.day.J,
        type: "voided",
        client: "2026-10-08T12:05:00Z",
        voids: await start(o.worker.id, "2026-10-08T12:00:00Z"),
      });
      await becomeApp(tx);
      const id = await draft(o, []);
      const nowhere = { otherDrafts: 0, invoices: [] };
      expect((await o.bill.suggest({ invoiceId: id })).labor).toEqual([
        {
          workDate: "2026-10-05",
          hundredths: 1200,
          quantity: "12.00",
          onTheClock: 1,
          ...nowhere,
        },
        {
          workDate: "2026-10-06",
          hundredths: 0,
          quantity: "0.00",
          onTheClock: 2,
          ...nowhere,
        },
      ]);
    });
  });
});

describe("invoice.issue", () => {
  it("takes the next number of the series, once; a retry answers the same number", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const first = await draft(o);
      const second = await draft(o);
      expect(await o.bill.issue({ invoiceId: first })).toEqual({
        result: "issued",
        number: 1042,
      });
      expect(await o.bill.issue({ invoiceId: first })).toEqual({
        result: "duplicate",
        number: 1042,
      });
      expect(await o.bill.issue({ invoiceId: second })).toEqual({
        result: "issued",
        number: 1043,
      });
      expect(await o.bill.read({ invoiceId: first })).toMatchObject({
        state: "issued",
        number: 1042,
        issuedBy: expect.stringContaining("admin"),
        issuedAt: expect.any(Date),
        voidedAt: null,
      });
      // Newest number first in the list.
      expect((await o.bill.list()).items.map((i) => i.number)).toEqual([1043, 1042]);
    });
  });

  it("refuses a draft with no line, and a company with no number series, spending nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx, false);
      const empty = await draft(o, []);
      expect(await o.bill.issue({ invoiceId: empty })).toEqual({
        result: "rejected",
        code: "no_lines",
      });
      const full = await draft(o);
      expect(await o.bill.issue({ invoiceId: full })).toEqual({
        result: "rejected",
        code: "no_number_series",
      });
      // The refusal left the transaction usable and the draft a draft.
      expect(await o.bill.read({ invoiceId: full })).toMatchObject({
        state: "draft",
        number: null,
      });
    });
  });

  it("issues the amount the person was asked about, or nothing", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      const { totalCents } = await o.bill.read({ invoiceId: id });
      // Another admin saved the draft after this one read it.
      expect(await o.bill.issue({ invoiceId: id, totalCents: totalCents - 1 })).toEqual({
        result: "rejected",
        code: "changed",
      });
      expect(await o.bill.read({ invoiceId: id })).toMatchObject({ state: "draft" });
      expect(await o.bill.issue({ invoiceId: id, totalCents })).toMatchObject({
        result: "issued",
      });
      // Sent again, it is the same issue, whatever it named.
      expect(await o.bill.issue({ invoiceId: id, totalCents: 1 })).toMatchObject({
        result: "duplicate",
      });
    });
  });

  it("issues the draft as the person saw it, or nothing, though the total is the same", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      const shown = await o.bill.read({ invoiceId: id });
      const { totalCents } = shown;
      // Another admin changed its words after this one read it.
      const words = { ...held(shown).lines[0]!, description: "Exterior repaint" };
      await o.bill.update({ invoiceId: id, ...held(shown), lines: [words] });
      expect(
        await o.bill.issue({ invoiceId: id, totalCents, seen: [held(shown)] }),
      ).toEqual({ result: "rejected", code: "changed" });
      const now = await o.bill.read({ invoiceId: id });
      expect(now).toMatchObject({ state: "draft", totalCents });
      // Its number was not spent.
      expect(
        await o.bill.issue({ invoiceId: id, totalCents, seen: [held(now)] }),
      ).toEqual({ result: "issued", number: 1042 });
    });
  });

  it("freezes the invoice: no save, no removal, and its lines as issued", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      await o.bill.issue({ invoiceId: id });
      const issued = await o.bill.read({ invoiceId: id });
      // Named as it stands, as it never was, or not at all: issued is what it is.
      for (const seen of [
        undefined,
        [held(issued)],
        [{ ...held(issued), taxCents: 1 }],
      ]) {
        expect(
          await o.bill.update({ invoiceId: id, taxCents: 100, lines: [line()], seen }),
        ).toEqual({
          result: "rejected",
          code: "issued",
        });
      }
      expect(await o.bill.remove({ invoiceId: id })).toEqual({
        result: "rejected",
        code: "issued",
      });
      expect(await o.bill.read({ invoiceId: id })).toEqual(issued);
      // The database holds it as well: a line rewritten behind the API is refused.
      await tx.execute(sql`reset role`);
      await expect(
        tx.transaction((sp) =>
          sp
            .update(invoiceLineItems)
            .set({ unitPriceCents: 1, amountCents: 8 })
            .where(eq(invoiceLineItems.invoiceId, id)),
        ),
      ).rejects.toThrow();
    });
  });
});

describe("invoice.void", () => {
  it("voids an issued invoice once, keeping its number and its lines", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      expect(await o.bill.void({ invoiceId: id })).toEqual({
        result: "rejected",
        code: "not_issued",
      });
      await o.bill.issue({ invoiceId: id });
      const issued = await o.bill.read({ invoiceId: id });
      expect(await o.bill.void({ invoiceId: id })).toEqual({ result: "voided" });
      expect(await o.bill.void({ invoiceId: id })).toEqual({ result: "duplicate" });
      const voided = await o.bill.read({ invoiceId: id });
      expect(voided).toMatchObject({
        state: "void",
        number: 1042,
        voidedBy: expect.stringContaining("admin"),
        voidedAt: expect.any(Date),
      });
      expect(voided.lines).toEqual(issued.lines);
      // The next issue takes the next number: a void gives none back.
      const next = await draft(o);
      expect(await o.bill.issue({ invoiceId: next })).toMatchObject({ number: 1043 });
    });
  });
});

describe("invoice.pdf", () => {
  it("renders an issued invoice, the same bytes each time; a draft has none", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const invoiceId = await draft(o, [line(), line({ description: "Primer" })], 1234);
      expect(await o.bill.pdf({ invoiceId })).toEqual({
        result: "rejected",
        reason: "not_issued",
      });
      await o.bill.issue({ invoiceId });
      const first = await o.bill.pdf({ invoiceId });
      if (first.result !== "rendered") throw new Error("not rendered");
      expect(first.filename).toBe("invoice-1042.pdf");
      const bytes = Buffer.from(first.pdf, "base64");
      expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(await o.bill.pdf({ invoiceId })).toEqual(first);
      // A void invoice still has its page.
      await o.bill.void({ invoiceId });
      const voided = await o.bill.pdf({ invoiceId });
      expect(voided.result).toBe("rendered");
      expect(voided).not.toEqual(first);
    });
  });
});

describe("invoice.remove", () => {
  it("removes a draft and its lines; again, or for one that never was, it is `unchanged`", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      expect(await o.bill.remove({ invoiceId: id })).toEqual({ result: "removed" });
      expect(await o.bill.remove({ invoiceId: id })).toEqual({ result: "unchanged" });
      expect(await o.bill.remove({ invoiceId: uuidv7() })).toEqual({
        result: "unchanged",
      });
      expect(await rowsOf(tx, o.day)).toEqual([]);
    });
  });
});

describe("another company's invoice", () => {
  it("is FORBIDDEN or not there on every procedure, and is left as it was", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const invoiceId = o.foreign;
      for (const call of [
        () => o.bill.read({ invoiceId }),
        () => o.bill.suggest({ invoiceId }),
        () => o.bill.pdf({ invoiceId }),
        () => o.bill.update({ invoiceId, taxCents: 0, lines: [line()] }),
        // Nor is it shown as the draft stored meanwhile.
        () =>
          o.bill.update({
            invoiceId,
            taxCents: 0,
            lines: [],
            seen: [{ taxCents: 1, dueOn: null, lines: [] }],
          }),
        () => o.bill.issue({ invoiceId }),
        () => o.bill.void({ invoiceId }),
      ]) {
        expect(await outcome(call())).toBe("FORBIDDEN");
      }
      expect(await o.bill.remove({ invoiceId })).toEqual({ result: "unchanged" });
      expect(await o.bill.list()).toEqual({ items: [], truncated: false });
      await tx.execute(sql`reset role`);
      const [row] = await tx
        .select({ number: invoices.number, taxCents: invoices.taxCents })
        .from(invoices)
        .where(eq(invoices.id, invoiceId));
      expect(row).toEqual({ number: null, taxCents: 0 });
    });
  });

  it("is never named beside a day, though it holds the same one", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      await tx.execute(sql`reset role`);
      await workedDay(tx, o.day);
      await workedDay(tx, o.other);
      const theirs = o.as((await boundIn(tx, o.other.companyId, "admin")).who);
      await tx
        .insert(invoiceCounters)
        .values({ companyId: o.other.companyId, nextInvoiceNumber: 7 });
      await becomeApp(tx);
      const oct5 = () => line({ workDate: "2026-10-05" });
      await theirs.update({ invoiceId: o.foreign, taxCents: 0, lines: [oct5()] });
      await theirs.issue({ invoiceId: o.foreign });
      const next = uuidv7();
      await theirs.create({ id: next, jobId: o.other.J, currency: "USD" });
      expect((await theirs.suggest({ invoiceId: next })).labor).toMatchObject([
        {
          workDate: "2026-10-05",
          otherDrafts: 0,
          invoices: [{ number: 7, quantity: "8.00" }],
        },
      ]);
      await theirs.update({ invoiceId: next, taxCents: 0, lines: [oct5()] });

      const ours = await draft(o, []);
      const offered = await o.bill.suggest({ invoiceId: ours });
      expect(offered.labor).toMatchObject([
        { workDate: "2026-10-05", otherDrafts: 0, invoices: [] },
      ]);
      // Read as the runtime role, which sees no line of theirs, asked for by its day.
      const { rows } = await tx.execute(sql`select current_user`);
      expect(rows).toEqual([{ current_user: "trader_app" }]);
      expect(
        await tx
          .select({ id: invoiceLineItems.id })
          .from(invoiceLineItems)
          .where(eq(invoiceLineItems.workDate, "2026-10-05")),
      ).toEqual([]);
    });
  });

  it("and a worker reaches none of them", async () => {
    await rolledBack(owner, async (tx) => {
      const o = await office(tx);
      const id = await draft(o);
      for (const who of [o.worker.who, o.day.who]) {
        for (const call of [
          () => o.as(who).list(),
          () => o.as(who).read({ invoiceId: id }),
          () => o.as(who).create({ id: uuidv7(), jobId: o.day.J, currency: "USD" }),
          () => o.as(who).issue({ invoiceId: id }),
        ]) {
          expect(await outcome(call())).toBe("FORBIDDEN");
        }
      }
    });
  });
});

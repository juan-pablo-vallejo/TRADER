// The invoice list's Not sent mark, where Record a payment's form starts and the days it
// takes, and a draft as its page holds it. Pure: the list's status and the time of its last
// send are the server's (`invoice.list`).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { dayIn, MAX_SEEN_DRAFTS } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import {
  behind,
  billedOn,
  daysShown,
  draftMain,
  draftOf,
  lostWords,
  maybeStored,
  newWrite,
  nothingTaken,
  notSent,
  paidAhead,
  paymentOpened,
  payingFrom,
  daysInAll,
  readSince,
  recordedOn,
  reopened,
  sameAddress,
  samePayment,
  seenOf,
  sending,
  settled,
  stepsOf,
  taken,
  takesStored,
  unanswered,
} from "../src/app/(office)/invoices/invoices-view";
import { NO_CONNECTION } from "../src/app/error-code";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";

const SENT = new Date("2026-12-10T15:00:00Z");

describe("the list's Not sent", () => {
  it("marks an invoice something is owed on that no email has gone for", () => {
    for (const status of ["issued", "partly_paid", "overdue"] as const) {
      expect([status, notSent({ status, lastSentAt: null })]).toEqual([status, true]);
      expect([status, notSent({ status, lastSentAt: SENT })]).toEqual([status, false]);
    }
  });

  it("never marks a draft, a paid invoice or a void one", () => {
    for (const status of ["draft", "paid", "void"] as const) {
      expect([status, notSent({ status, lastSentAt: null })]).toEqual([status, false]);
    }
  });
});

describe("where an invoice stands", () => {
  const sent = { outcome: "sent" } as const;
  const failed = { outcome: "failed" } as const;

  it("has one step that comes next at the most: sending it, then recording what is paid", () => {
    for (const status of ["issued", "partly_paid", "overdue"] as const) {
      expect(stepsOf({ status, sends: [] })).toEqual({
        next: "send",
        sent: "next",
        paid: "later",
      });
      expect(stepsOf({ status, sends: [failed] })).toEqual({
        next: "send",
        sent: "refused",
        paid: "later",
      });
      // One that went counts, whatever became of the others.
      for (const sends of [[sent], [failed, sent], [sent, failed]])
        expect(stepsOf({ status, sends })).toEqual({
          next: "record",
          sent: "done",
          paid: "next",
        });
    }
  });

  it("asks nothing more of a paid one, sent or never sent", () => {
    const status = "paid" as const;
    expect(stepsOf({ status, sends: [sent] })).toEqual({
      next: null,
      sent: "done",
      paid: "done",
    });
    expect(stepsOf({ status, sends: [] })).toEqual({
      next: null,
      sent: "later",
      paid: "done",
    });
  });

  it("promises nothing of a void one", () => {
    const status = "void" as const;
    expect(stepsOf({ status, sends: [] })).toEqual({
      next: null,
      sent: "over",
      paid: "over",
    });
    expect(stepsOf({ status, sends: [sent] })).toEqual({
      next: null,
      sent: "done",
      paid: "over",
    });
  });
});

describe("the days of a job's hours on its draft", () => {
  const day = (workDate: string, hundredths = 800, onTheClock = 0) => ({
    workDate,
    hundredths,
    onTheClock,
  });
  const labor = ["07", "08", "09", "10", "11"].map((d) => day(`2026-12-${d}`));
  const dates = (days: readonly { workDate: string }[]) =>
    days.map((d) => d.workDate.slice(8));

  it("are the last three, newest first, until all are asked for", () => {
    expect(dates(daysShown(labor, false))).toEqual(["11", "10", "09"]);
    expect(dates(daysShown(labor, true))).toEqual(["11", "10", "09", "08", "07"]);
    expect(dates(daysShown([], false))).toEqual([]);
  });

  it("never leave out one that somebody is still on the clock for", () => {
    const open = labor.map((d, i) => (i === 0 ? { ...d, onTheClock: 1 } : d));
    expect(dates(daysShown(open, false))).toEqual(["11", "10", "09", "07"]);
  });

  it("add up to the hours of the days that have any", () => {
    expect(recordedOn([...labor, day("2026-12-12", 0, 1)])).toEqual({
      hundredths: 4000,
      days: 5,
      from: "2026-12-07",
      to: "2026-12-11",
    });
    expect(recordedOn([day("2026-12-12", 0, 1)])).toBeNull();
    expect(recordedOn([])).toBeNull();
  });

  it("are named by their number only where that is the number the hours are of", () => {
    expect(daysInAll(labor)).toBe(5);
    expect(daysInAll([...labor, day("2026-12-12", 0, 1)])).toBeNull();
    expect([en, es].map((t) => t.invoices.showDays(null))).toEqual([
      "Show all days",
      "Ver todos los días",
    ]);
  });
});

describe("Record a payment's amount", () => {
  it("starts at what is owed, written as the field reads it", () => {
    expect(payingFrom(125050)).toBe("1250.50");
    expect(payingFrom(7)).toBe("0.07");
  });

  it("starts empty when nothing is owed", () => {
    expect(payingFrom(0)).toBe("");
  });
});

describe("Record a payment's Paid on", () => {
  // Companies on either side of wherever this runs: the one's day is never ahead of this
  // process's, the other's never behind it.
  const BEHIND = "Pacific/Pago_Pago";
  const AHEAD = "Pacific/Kiritimati";

  it("starts on the browser's own day at the moment the form opens", () => {
    // Built on this process's own clock, as the browser's is: the evening stays its day,
    // where the company is on the next one too.
    expect(paymentOpened(125050, new Date(2026, 11, 13, 20, 30), AHEAD)).toEqual({
      paid: "1250.50",
      paidOn: "2026-12-13",
    });
    expect(paymentOpened(0, new Date(2026, 11, 14, 0, 5), AHEAD).paidOn).toBe(
      "2026-12-14",
    );
  });

  it("starts on the company's day while that is still the one before", () => {
    const now = new Date(2026, 11, 14, 0, 5);
    const { paidOn } = paymentOpened(0, now, BEHIND);
    expect(paidOn).toBe(dayIn(now, BEHIND));
    // As it opens, the form is never one its own rule refuses.
    expect(paidAhead(paidOn, dayIn(now, BEHIND))).toBe(false);
  });

  it("takes the company's today and any day before it, and none after", () => {
    const today = "2026-12-13";
    for (const day of ["2026-12-13", "2026-12-12", "2025-12-31"])
      expect([day, paidAhead(day, today)]).toEqual([day, false]);
    // The last has a digit too many in its year, which the field takes.
    for (const day of ["2026-12-14", "2027-01-01", "12026-12-13"])
      expect([day, paidAhead(day, today)]).toEqual([day, true]);
    // Not filled in is the field's own refusal, never this one.
    expect(paidAhead("", today)).toBe(false);
  });

  it("is set when the form opens, never kept from when the page was drawn", () => {
    // The served day is the company's and the page may sit open overnight: the date is
    // taken from the browser's clock as the button opens the form.
    const source = readFileSync(
      fileURLToPath(
        new URL("../src/app/(office)/invoices/[invoiceId]/panels.tsx", import.meta.url),
      ),
      "utf8",
    );
    expect(source).not.toMatch(/useInstant/);
    expect(source).toMatch(/paymentOpened\(invoice\.owedCents, new Date\(\), zone\)/);
    // And judged by the company's day as it is sent, not as the form opened.
    expect(source).toMatch(/const today = dayIn\(new Date\(\), zone\);/);
  });
});

describe("a payment or an email whose answer was lost", () => {
  const typed = { paid: "100.00" };

  it("keeps its id, and what was typed, until the server answers", () => {
    const lost = unanswered(sending(newWrite("a"), typed));
    expect(reopened(lost, [], () => "b")).toEqual({
      ...newWrite("a"),
      sent: typed,
      lost: true,
    });
    // Closed while it is on its way: the same.
    expect(reopened(sending(newWrite("a"), typed), [], () => "b").id).toBe("a");
  });

  it("sends a changed form under the same id, so one act is never two", () => {
    const again = sending(unanswered(sending(newWrite("a"), typed)), { paid: "90.00" });
    expect(again).toEqual({ ...newWrite("a"), sent: { paid: "90.00" }, lost: true });
  });

  it("says that the invoice was read again only where that read came", () => {
    const lost = unanswered(sending(newWrite("a"), typed));
    expect(lostWords(en, lost)).toBe(en.requestFailed);
    expect(lostWords(en, readSince(lost))).toBe(en.invoices.unknownOutcome);
    // Pressed again, and lost again.
    const twice = unanswered(sending(readSince(lost), typed));
    expect(lostWords(es, twice)).toBe(es.requestFailed);
  });

  it("starts another once the invoice lists it", () => {
    const lost = unanswered(sending(newWrite("a"), typed));
    expect(reopened(lost, ["a"], () => "b")).toEqual(newWrite("b"));
  });

  it("opens afresh after a refusal, which kept nothing", () => {
    const refused = settled(sending(newWrite("a"), typed));
    expect(reopened(refused, [], () => "b")).toEqual(newWrite("a"));
  });

  // The failure: the page left while the answer was awaited, and opened again on the invoice
  // as it was before. It offered what the payment had just paid, and one was two.
  it("holds the next one back, once it went, until the invoice lists it", () => {
    const went = taken(sending(newWrite("a"), typed));
    expect(behind(went, [])).toBe(true);
    expect(behind(went, ["a"])).toBe(false);
    expect(reopened(went, ["a"], () => "b")).toEqual(newWrite("b"));
    // On its way, lost or refused, it is opened again as itself.
    for (const write of [newWrite("a"), sending(newWrite("a"), typed), settled(went)])
      expect(behind(write, [])).toBe(false);
    expect(behind(unanswered(sending(newWrite("a"), typed)), [])).toBe(false);
  });

  it("is refused outright only by an answer that names the refusal, or if it was never sent", () => {
    for (const code of ["BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", NO_CONNECTION]) {
      expect(nothingTaken(code)).toBe(true);
    }
    // No answer, or the server's own failure.
    expect(nothingTaken(undefined)).toBe(false);
    expect(nothingTaken("INTERNAL_SERVER_ERROR")).toBe(false);
  });
});

describe("a draft on screen", () => {
  const stored = {
    lines: [
      {
        id: "l1",
        description: "Walls",
        quantity: "10.500",
        unit: null,
        unitPriceCents: 5000,
        workDate: null,
      },
      {
        id: "l2",
        description: "Labor, Mon, Oct 5",
        quantity: "20.000",
        unit: "h",
        unitPriceCents: 5,
        workDate: "2026-10-05",
      },
    ],
    taxCents: 0,
    dueOn: null,
  };

  it("holds what is stored, as its fields write it, each copied line its day", () => {
    expect(draftOf(stored)).toEqual({
      lines: [
        {
          id: "l1",
          description: "Walls",
          quantity: "10.5",
          unit: "",
          price: "50.00",
          workDate: null,
        },
        {
          id: "l2",
          description: "Labor, Mon, Oct 5",
          quantity: "20",
          unit: "h",
          price: "0.05",
          workDate: "2026-10-05",
        },
      ],
      tax: "0.00",
      dueOn: "",
    });
  });

  it("takes what was stored elsewhere, and never over an edit not saved", () => {
    const was = JSON.stringify(draftOf(stored));
    const now = JSON.stringify(draftOf({ ...stored, taxCents: 100 }));
    expect(takesStored(was, was, false)).toBe(false);
    expect(takesStored(was, now, false)).toBe(true);
    expect(takesStored(was, now, true)).toBe(false);
  });

  it("is named to a save by what a save writes, and nothing the server works out", () => {
    const read = {
      ...stored,
      id: "i1",
      totalCents: 52600,
      lines: stored.lines.map((l) => ({ ...l, amountCents: 100 })),
    };
    expect(seenOf(read)).toEqual(stored);
  });

  it("is named beside each one sent since without an answer: any of them may be stored", () => {
    const sent = (taxCents: number) => ({ ...stored, taxCents });
    const lost = maybeStored(maybeStored([stored], sent(1)), sent(2));
    expect(lost).toEqual([stored, sent(1), sent(2)]);
    // Sent again as it stands and lost again: still those three, so the first is kept
    // however often Save is pressed with no signal.
    expect(maybeStored(maybeStored(lost, sent(2)), sent(2))).toEqual(lost);
    // Never more than the server takes. With no signal at all it is the first that is
    // stored, and with one that comes and goes it is one of the latest.
    const many = Array.from({ length: 30 }, (_, i) => sent(i + 1)).reduce(maybeStored, [
      stored,
    ]);
    expect(many).toHaveLength(MAX_SEEN_DRAFTS);
    expect(many.slice(0, 2)).toEqual([stored, sent(22)]);
    expect(many.at(-1)).toEqual(sent(30));
  });

  it("has Issue as its main button once it is saved and has a line, and Save until then", () => {
    expect(draftMain({ dirty: false, storedLines: 1 })).toBe("issue");
    expect(draftMain({ dirty: true, storedLines: 1 })).toBe("save");
    expect(draftMain({ dirty: false, storedLines: 0 })).toBe("save");
  });
});

describe("where a day of the job's hours is billed already", () => {
  const nowhere = { workDate: "2026-10-05", otherDrafts: 0, invoices: [] };
  const line = (workDate: string | null) => ({
    id: "l1",
    description: "Labor, Mon, Oct 5",
    quantity: "8",
    unit: "h",
    price: "",
    workDate,
  });

  it("is nowhere, whatever a line on screen says, until one is copied from it", () => {
    expect(billedOn(nowhere, [], en.invoices)).toEqual([]);
    // Typed by hand with the day's own words, and copied from the day after.
    expect(billedOn(nowhere, [line(null), line("2026-10-06")], en.invoices)).toEqual([]);
  });

  it("is each place once, the lines on screen first, an invoice with the hours it holds", () => {
    const copied = [line("2026-10-05"), line("2026-10-05")];
    const everywhere = {
      ...nowhere,
      otherDrafts: 2,
      // How many the second holds is not known: its lines are no longer in hours.
      invoices: [
        { number: 7, quantity: "12.00" },
        { number: 12, quantity: null },
      ],
    };
    expect(billedOn(nowhere, copied, en.invoices)).toEqual(["On this draft"]);
    expect(billedOn({ ...nowhere, otherDrafts: 1 }, [], en.invoices)).toEqual([
      "On another draft",
    ]);
    expect(billedOn(everywhere, copied, en.invoices)).toEqual([
      "On this draft",
      "On 2 other drafts",
      "On invoice 7: 12.00\u00a0h",
      "On invoice 12",
    ]);
    expect(billedOn(everywhere, copied, es.invoices)).toEqual([
      "En este borrador",
      "En otros 2 borradores",
      "En la factura 7: 12.00\u00a0h",
      "En la factura 12",
    ]);
  });
});

describe("what stands against what was last sent", () => {
  const typed = {
    paid: "1250.00",
    paidOn: "2026-12-10",
    method: "check",
    memo: " no. 7 ",
  } as const;
  const held = {
    amountCents: 125_000,
    paidOn: "2026-12-10",
    method: "check",
    note: "no. 7",
  };

  it("is the same payment however it was typed, and another once any part differs", () => {
    expect(samePayment(typed, held)).toBe(true);
    expect(samePayment({ ...typed, memo: "  " }, { ...held, note: null })).toBe(true);
    for (const other of [
      { paid: "1200.00" },
      { paidOn: "2026-12-11" },
      { method: "cash" as const },
      { memo: "" },
    ]) {
      expect(samePayment({ ...typed, ...other }, held)).toBe(false);
    }
  });

  it("is the same address in any case and with spaces around it", () => {
    expect(sameAddress(" Office@Demo.invalid ", "office@demo.invalid")).toBe(true);
    expect(sameAddress("ofice@demo.invalid", "office@demo.invalid")).toBe(false);
  });
});

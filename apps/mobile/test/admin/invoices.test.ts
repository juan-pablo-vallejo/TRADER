// Invoices on the admin's phone: each status's tone, Not sent, what an invoice offers, the
// amount a payment is typed as, the day it was paid, and each answer of the office's two
// writes named as a sentence's key.
import type { InvoiceStatus } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import {
  amountText,
  canBegin,
  canEmail,
  canPay,
  centsOf,
  createWrites,
  isOver,
  looksLikeEmail,
  nextStep,
  notSent,
  paidDay,
  paidOnStep,
  paymentProblem,
  refusedAs,
  rowFigure,
  rowLine,
  sendVerdict,
  STATUS_TONES,
} from "../../src/admin/invoices";
import { changedBy, createKept, READS } from "../../src/admin/kept";
import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";

const SENT = new Date("2026-12-10T15:00:00Z");

describe("an invoice's status", () => {
  it("wears the office's tone", () => {
    expect(STATUS_TONES).toEqual({
      draft: "attention",
      issued: "active",
      partly_paid: "active",
      paid: "done",
      overdue: "problem",
      void: "neutral",
    });
  });
});

describe("Not sent", () => {
  it("marks an invoice something is owed on that no email has gone for", () => {
    for (const status of ["issued", "partly_paid", "overdue"] as const) {
      expect([status, notSent({ status, lastSentAt: null })]).toEqual([status, true]);
      expect([status, notSent({ status, lastSentAt: SENT })]).toEqual([status, false]);
    }
  });

  it("never marks a draft, a paid invoice or a void one", () => {
    for (const status of ["draft", "paid", "void"] as const)
      expect([status, notSent({ status, lastSentAt: null })]).toEqual([status, false]);
  });
});

describe("an invoice's row", () => {
  const row = (status: InvoiceStatus, owedCents: number) =>
    rowFigure({ status, owedCents, totalCents: 55640 });

  it("says owed under what is open, total under a draft, and no sum where none is owed", () => {
    for (const status of ["issued", "partly_paid", "overdue"] as const)
      expect([status, row(status, 45640)]).toEqual([
        status,
        { cents: 45640, unit: "owed" },
      ]);
    expect(row("draft", 0)).toEqual({ cents: 55640, unit: "total" });
    expect(row("paid", 0)).toBeNull();
    expect(row("void", 0)).toBeNull();
    expect([en, es].map((t) => [t.invoices.outstanding, t.invoices.draftTotal])).toEqual([
      ["owed", "total"],
      ["por cobrar", "total"],
    ]);
  });

  it("names the invoice and the day it is due; a draft, its day alone or nothing", () => {
    const line = (number: number | null, dueOn: string | null) =>
      [
        rowLine({ number, dueOn }, "en", en.invoices),
        rowLine({ number, dueOn }, "es", es.invoices),
      ].map((words) => words?.replace(/\u00a0/g, " ") ?? null);
    // Paid or not: the day stands.
    expect(line(1, "2026-12-24")).toEqual([
      "Invoice 1 · due Thu, Dec 24",
      "Factura 1 · vence el jue, 24 dic",
    ]);
    expect(line(1, null)).toEqual(["Invoice 1", "Factura 1"]);
    expect(line(null, "2026-12-24")).toEqual(["due Thu, Dec 24", "vence el jue, 24 dic"]);
    expect(line(null, null)).toEqual([null, null]);
  });
});

describe("what an invoice offers", () => {
  it("emails an issued invoice, paid or not, and never a draft or a void one", () => {
    expect(canEmail({ state: "issued" })).toBe(true);
    expect(canEmail({ state: "draft" })).toBe(false);
    expect(canEmail({ state: "void" })).toBe(false);
  });

  it("records a payment only while an issued invoice is owed something", () => {
    expect(canPay({ state: "issued", owedCents: 1 })).toBe(true);
    expect(canPay({ state: "issued", owedCents: 0 })).toBe(false);
    expect(canPay({ state: "draft", owedCents: 0 })).toBe(false);
    expect(canPay({ state: "void", owedCents: 0 })).toBe(false);
  });
});

describe("a payment's amount", () => {
  it("is written as the field reads it, in whole cents", () => {
    expect(amountText(125050)).toBe("1250.50");
    expect(amountText(7)).toBe("0.07");
  });

  it("is read back in whole cents, with a point or a comma before the cents", () => {
    expect(centsOf("1250.50")).toBe(125050);
    expect(centsOf(" $1250.5 ")).toBe(125050);
    expect(centsOf("1250,50")).toBe(125050);
    expect(centsOf("80")).toBe(8000);
  });

  it("is nothing when it is not an amount: a thousands comma is never read as cents", () => {
    for (const typed of ["", "abc", "1,250", "1.234", "-5", "1,250.50"])
      expect([typed, centsOf(typed)]).toEqual([typed, null]);
  });
});

describe("an amount over what is owed", () => {
  it("is known as it is typed; what is no amount is not called too much", () => {
    expect(isOver("600", 55640)).toBe(true);
    expect(isOver("556.40", 55640)).toBe(false);
    expect(isOver("", 55640)).toBe(false);
    expect(isOver("1,000", 55640)).toBe(false);
  });
});

describe("the day paid", () => {
  it("names today, and any other day by its date", () => {
    const shown = (day: string) =>
      [
        paidDay(day, "2026-12-24", "en", en.schedule.today),
        paidDay(day, "2026-12-24", "es", es.schedule.today),
      ].map((words) => words.replace(/\u00a0/g, " "));
    expect(shown("2026-12-24")).toEqual(["Today · Thu, Dec 24", "Hoy · jue, 24 dic"]);
    expect(shown("2026-12-23")).toEqual(["Wed, Dec 23", "mié, 23 dic"]);
    expect(shown("2026-11-30")).toEqual(["Mon, Nov 30", "lun, 30 nov"]);
  });

  it("steps a day at a time, never past the company's today", () => {
    expect(paidOnStep("2026-12-14", -1, "2026-12-14")).toBe("2026-12-13");
    expect(paidOnStep("2026-12-13", 1, "2026-12-14")).toBe("2026-12-14");
    expect(paidOnStep("2026-12-14", 1, "2026-12-14")).toBe("2026-12-14");
    expect(paidOnStep("2026-12-01", -1, "2026-12-14")).toBe("2026-11-30");
  });
});

describe("a payment's answer", () => {
  it("is nothing to say once recorded, as it is when it was recorded before", () => {
    expect(paymentProblem({ result: "recorded" })).toBeNull();
    expect(paymentProblem({ result: "duplicate" })).toBeNull();
  });

  it("names each refusal, and no answer as a failure", () => {
    for (const code of ["not_issued", "void", "overpaid", "id_conflict"] as const)
      expect(paymentProblem({ result: "rejected", code })).toBe(code);
    expect(paymentProblem(undefined)).toBe("failed");
  });
});

describe("the address an invoice is emailed to", () => {
  it("is one address, said wrong before anything is sent; the server judges the rest", () => {
    expect(looksLikeEmail(" billing@customer.test ")).toBe(true);
    for (const typed of ["", "billing", "billing@", "@customer.test", "a b@c.d", "a@b"])
      expect([typed, looksLikeEmail(typed)]).toEqual([typed, false]);
  });
});

// The two sheets' writes, against the server's own rule for each: what an id first brought
// stands, the same again is a duplicate, and anything else under it is refused
// (packages/api, invoices/payments.ts and send.ts). A form is one word here, the amount or
// the address. "refused" is one the server takes nothing of; "no mail" is an address the
// mail service would not take, a send on record as failed.
type Answer = { result: string; code?: string; outcome?: string; failure?: string };
const KINDS = {
  "a payment": {
    first: { result: "recorded" },
    again: { result: "duplicate" },
    refusal: { result: "rejected", code: "overpaid" },
  },
  "an email": {
    first: { result: "sent" },
    again: { result: "duplicate", outcome: "sent" },
    refusal: { result: "rejected", code: "void" },
  },
} as const;
const CONFLICT = { result: "rejected", code: "id_conflict" };
const FAILED = { result: "failed", failure: "provider_unreachable" };

// The office's server, the line to it and the phone. A try reaches the server when `arrive`
// says so, in any order, and its answer reaches the phone, or is lost, when the test says.
function weakSignal(kind: keyof typeof KINDS) {
  const rows: { id: string; form: string }[] = [];
  const judge = (id: string, form: string): Answer => {
    const there = rows.find((r) => r.id === id);
    if (there !== undefined) return there.form === form ? KINDS[kind].again : CONFLICT;
    if (form === "refused") return KINDS[kind].refusal;
    rows.push({ id, form });
    return form === "no mail" ? FAILED : KINDS[kind].first;
  };
  type Try = { arrive: () => void; answered: () => void; lost: () => void };
  const tries: Try[] = [];
  const ask = (id: string, form: string) =>
    new Promise<Answer>((resolve, reject) => {
      let answer: Answer | null = null;
      const arrive = () => {
        answer ??= judge(id, form);
      };
      tries.push({
        arrive,
        answered: () => {
          arrive();
          resolve(answer!);
        },
        lost: () => reject(new Error("no answer")),
      });
    });
  let n = 0;
  const writes = createWrites<string>(() => `id-${++n}`);
  // What the phone last read of the invoice.
  let listed: string[] = [];
  return {
    tries,
    // What the server holds, and what of it the phone has read.
    held: () => rows.map((r) => r.form),
    read: () => {
      listed = rows.map((r) => r.id);
    },
    // The invoice opened and its sheet with it: the form it shows, null where the invoice's
    // own is offered, and its button.
    sheet: () => {
      const write = writes.open("invoice", listed);
      let act = write.id;
      return {
        shows: write.form,
        press: async (form: string) => {
          const came = await writes.send("invoice", { id: act, form }, (id) =>
            ask(id, form),
          );
          act = came.next;
          return came;
        },
      };
    },
  };
}

describe.each(["a payment", "an email"] as const)("%s, sent and sent again", (kind) => {
  const { first, again, refusal } = KINDS[kind];

  // The failure: pressed on a weak signal, the invoice left while the button still said
  // Recording, opened again and pressed again: two payments, or two emails to the customer.
  it("opens again as it was sent while its answer is awaited, and happens once", async () => {
    const { sheet, tries, held } = weakSignal(kind);
    const one = sheet().press("200");
    const back = sheet();
    expect(back.shows).toBe("200");
    const two = back.press("200");
    tries[0]!.answered();
    tries[1]!.answered();
    expect((await one).answer).toEqual(first);
    expect((await two).answer).toEqual(again);
    expect(held()).toEqual(["200"]);
  });

  it("happens once when the answer comes after the screen was left, with its sheet open again", async () => {
    const { sheet, tries, held } = weakSignal(kind);
    const one = sheet().press("200");
    const back = sheet();
    // The first screen's answer comes to nobody: this sheet still says Record.
    tries[0]!.answered();
    await one;
    const two = back.press("200");
    tries[1]!.answered();
    expect((await two).answer).toEqual(again);
    expect(held()).toEqual(["200"]);
  });

  it("is the same one after its answer was lost, until the invoice lists it", async () => {
    const { sheet, tries, held, read } = weakSignal(kind);
    const one = sheet().press("200");
    tries[0]!.arrive();
    tries[0]!.lost();
    expect((await one).answer).toBeUndefined();
    const back = sheet();
    expect(back.shows).toBe("200");
    const two = back.press("200");
    tries[1]!.arrive();
    tries[1]!.lost();
    await two;
    expect(held()).toEqual(["200"]);
    // Read again, the invoice lists it: what is asked for now is another one, the same
    // amount or address included.
    read();
    const next = sheet();
    expect(next.shows).toBeNull();
    const three = next.press("200");
    tries[2]!.answered();
    expect((await three).answer).toEqual(first);
    expect(held()).toEqual(["200", "200"]);
  });

  it("changed after a first try, happens once, whichever of the two arrives first", async () => {
    for (const [order, stands] of [
      [[0, 1], "200"],
      [[1, 0], "250"],
    ] as const) {
      const { sheet, tries, held } = weakSignal(kind);
      const one = sheet().press("200");
      const back = sheet();
      const two = back.press("250");
      for (const i of order) tries[i]!.arrive();
      tries[0]!.answered();
      tries[1]!.answered();
      // The one that came second is told that the other stands.
      expect((await one).answer).toEqual(stands === "200" ? first : CONFLICT);
      expect((await two).answer).toEqual(stands === "250" ? first : CONFLICT);
      expect(held()).toEqual([stands]);
    }
  });

  it("refused, is let go of, and what is sent next happens once with the first try still out", async () => {
    const { sheet, tries, held } = weakSignal(kind);
    const one = sheet().press("200");
    const back = sheet();
    const two = back.press("refused");
    tries[1]!.answered();
    expect((await two).answer).toEqual(refusal);
    // Nothing is held: the sheet starts from the invoice again.
    const anew = sheet();
    expect(anew.shows).toBeNull();
    const three = anew.press("250");
    tries[2]!.answered();
    expect((await three).answer).toEqual(first);
    // The first arrives last of all.
    tries[0]!.answered();
    expect((await one).answer).toEqual(CONFLICT);
    expect(held()).toEqual(["250"]);
  });

  it("keeps the last form sent when an earlier try is lost or refused after it", async () => {
    const { sheet, tries } = weakSignal(kind);
    const one = sheet().press("refused");
    void sheet().press("250");
    tries[0]!.answered();
    await one;
    expect(sheet().shows).toBe("250");
  });

  it("says so of an answer to one that another answer had ended", async () => {
    const { sheet, tries } = weakSignal(kind);
    const one = sheet().press("200");
    const two = sheet().press("250");
    tries[1]!.answered();
    expect(await two).toMatchObject({ answer: first, late: false });
    tries[0]!.answered();
    expect(await one).toMatchObject({ answer: CONFLICT, late: true });
  });

  // The failure: the invoice left while the answer was awaited, and opened again as it came.
  // It still showed what was owed before, its button began a new one, and one was two.
  it("once it went, begins another only from the invoice read since", async () => {
    const { sheet, tries, held, read } = weakSignal(kind);
    const kept = createKept(() => 0);
    const key = READS.invoice("invoice");
    const reads: { answered: () => void; lost: () => void }[] = [];
    const opened = kept.read(
      key,
      () =>
        new Promise<void>((resolve, reject) => {
          reads.push({
            answered: () => {
              read();
              resolve();
            },
            lost: () => reject(new Error("no answer")),
          });
        }),
    );
    reads[0]!.answered();
    await opened;
    expect(canBegin(kept.get(key))).toBe(true);

    const one = sheet().press("200");
    tries[0]!.answered();
    await one;
    // What the screen that was left does with the answer (its `wrote`).
    const wrote = changedBy(kind === "a payment" ? "pay" : "send");
    const again = kept.invalidate(wrote);
    expect(canBegin(kept.get(key))).toBe(false);
    reads[1]!.lost();
    await again;
    expect(canBegin(kept.get(key))).toBe(false);
    const third = kept.invalidate(wrote);
    reads[2]!.answered();
    await third;
    expect(canBegin(kept.get(key))).toBe(true);
    // The invoice lists it now, and what is begun is another one, meant as one.
    const next = sheet();
    expect(next.shows).toBeNull();
    const two = next.press("200");
    tries[1]!.answered();
    expect((await two).answer).toEqual(first);
    expect(held()).toEqual(["200", "200"]);
  });
});

describe("an email the mail service did not take", () => {
  it("is on record under its id, so the next press is a new send", async () => {
    const { sheet, tries, held } = weakSignal("an email");
    const open = sheet();
    const one = open.press("no mail");
    tries[0]!.answered();
    expect((await one).answer).toEqual(FAILED);
    const two = open.press("no mail");
    tries[1]!.answered();
    expect((await two).answer).toEqual(FAILED);
    const three = open.press("billing");
    tries[2]!.answered();
    expect((await three).answer).toEqual({ result: "sent" });
    expect(held()).toEqual(["no mail", "no mail", "billing"]);
  });
});

describe("a request the server would not read", () => {
  // The API's own error, as its client gives it.
  const error = (code: string) => Object.assign(new Error(code), { data: { code } });

  // The failure: an address the phone lets through and the server does not was answered
  // with "check this phone's connection", however often it was sent.
  it("is a refusal of the field the phone checks more roughly, never a lost answer", async () => {
    const writes = createWrites<string>(() => "id");
    const { answer, next } = await writes.send(
      "invoice",
      { id: "id", form: "a@b.c" },
      () => Promise.reject(error("BAD_REQUEST")).catch(refusedAs("bad_address")),
    );
    expect(sendVerdict(answer)).toBe("bad_address");
    expect(paymentProblem(refusedAs("bad_amount")(error("BAD_REQUEST")))).toBe(
      "bad_amount",
    );
    // Nothing was taken: the form is let go, and the id is the next try's.
    expect(writes.open("invoice", [])).toEqual({ id: next, form: null });
  });

  it("is not what any other failure is: whether it was taken is not known", async () => {
    for (const [lost, said] of [
      [error("INTERNAL_SERVER_ERROR"), "failed"],
      [new TypeError("Network request failed"), "failed"],
      [undefined, "failed"],
    ] as const) {
      const writes = createWrites<string>(() => "id");
      const came = await writes.send("invoice", { id: "id", form: "a@b.co" }, () =>
        Promise.reject(lost).catch(refusedAs("bad_address")),
      );
      expect(came.answer).toBeUndefined();
      expect(sendVerdict(undefined, came.error)).toBe(said);
      expect(paymentProblem(undefined, came.error)).toBe(said);
      expect(writes.open("invoice", [])).toEqual({ id: "id", form: "a@b.co" });
      expect(writes.unanswered("invoice", "id")).toBe(true);
    }
  });
});

// The server's word that it wrote nothing: "No answer came back" was said of it.
describe("a try whose sign-in the server refuses", () => {
  const ended = Object.assign(new Error("ended"), { data: { code: "UNAUTHORIZED" } });
  const invoice = "dana invoice-17";
  const acts = () => {
    let n = 0;
    return createWrites<string>(() => `id-${++n}`);
  };

  it("is answered: the same id is there for the next, and nothing may be on record", async () => {
    const writes = acts();
    const { id } = writes.open(invoice, []);
    const came = await writes.send(invoice, { id, form: "75" }, () =>
      Promise.reject(ended),
    );
    expect(came).toMatchObject({ answer: undefined, next: id, late: false });
    expect(sendVerdict(undefined, came.error)).toBe("sign_in");
    expect(paymentProblem(undefined, came.error)).toBe("sign_in");
    expect(writes.unanswered(invoice, id)).toBe(false);
    expect(writes.open(invoice, [])).toEqual({ id, form: null });
  });

  it("tells nothing of a try before it that got no answer: that one may be on record", async () => {
    const writes = acts();
    const { id } = writes.open(invoice, []);
    await writes.send(invoice, { id, form: "75" }, () =>
      Promise.reject(new Error("lost")),
    );
    await writes.send(invoice, { id, form: "80" }, () => Promise.reject(ended));
    expect(writes.unanswered(invoice, id)).toBe(true);
    expect(writes.open(invoice, [])).toEqual({ id, form: "75" });
  });

  it("is its admin's, and gives whoever else signs in nothing", async () => {
    const writes = acts();
    const { id } = writes.open(invoice, []);
    await writes.send(invoice, { id, form: "75" }, () =>
      Promise.reject(new Error("lost")),
    );
    const other = writes.open("marcus invoice-17", []);
    expect(other.form).toBeNull();
    expect(other.id).not.toBe(id);
    expect(writes.unanswered("marcus invoice-17", id)).toBe(false);
  });
});

describe("an email's answer", () => {
  it("is sent when it went, now or the first time it was asked", () => {
    expect(sendVerdict({ result: "sent" })).toBe("sent");
    expect(sendVerdict({ result: "duplicate", outcome: "sent" })).toBe("sent");
  });

  it("names the mail service's failure, each refusal, and no answer as a failure", () => {
    expect(sendVerdict({ result: "failed", failure: "provider_unreachable" })).toBe(
      "provider_unreachable",
    );
    for (const code of ["not_issued", "void", "id_conflict"] as const)
      expect(sendVerdict({ result: "rejected", code })).toBe(code);
    expect(sendVerdict(undefined)).toBe("failed");
  });

  // The failure: "That did not go through" said of an email nobody could tell about.
  it("says it did not go only of a send on record as failed, never of one with no answer", () => {
    expect(sendVerdict({ result: "duplicate", outcome: "failed" })).toBe("not_sent");
    for (const { invoices } of [en, es]) {
      const { not_sent, failed } = invoices.sendProblem;
      expect(failed).not.toContain(not_sent.split(".")[0]);
      // As a payment's is: what to do, and that doing it again is one email.
      expect(failed.split(":")[0]).toBe(invoices.payProblem.failed.split(":")[0]);
    }
    expect(en.invoices.sendProblem.failed).toContain("never sent twice");
    expect(es.invoices.sendProblem.failed).toContain("nunca se envía dos veces");
  });
});

describe("an invoice's main button", () => {
  const sends = (...outcomes: ("sent" | "failed")[]) =>
    outcomes.map((outcome) => ({ outcome }));

  it("is the email until one has gone, then the payment, as the office has it", () => {
    expect(nextStep({ status: "issued", sends: [] })).toBe("send");
    // A send that failed is not one that went.
    expect(nextStep({ status: "overdue", sends: sends("failed") })).toBe("send");
    expect(nextStep({ status: "partly_paid", sends: sends("failed", "sent") })).toBe(
      "record",
    );
  });

  it("is none on a paid or a void invoice, and a draft's is the office's to press", () => {
    expect(nextStep({ status: "paid", sends: sends("sent") })).toBeNull();
    expect(nextStep({ status: "void", sends: [] })).toBeNull();
    expect(nextStep({ status: "draft", sends: [] })).toBe("issue");
  });
});

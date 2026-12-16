// Invoices on the admin's phone: each status's tone, Not sent, what an invoice offers, the
// amount a payment is typed as, the day it was paid, and each answer of the office's two
// writes named as a sentence's key.
import { describe, expect, it } from "vitest";

import {
  afterSend,
  amountText,
  canEmail,
  canPay,
  centsOf,
  looksLikeEmail,
  nextStep,
  notSent,
  paidOnStep,
  paymentProblem,
  reopenWrite,
  sendVerdict,
  STATUS_TONES,
  trySend,
} from "../../src/admin/invoices";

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

describe("the day paid", () => {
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

describe("a payment or an email, sent again", () => {
  type Pay = { paid: string; memo: string };
  const ids = () => {
    let n = 0;
    return () => `id-${++n}`;
  };
  const OFFERED: Pay = { paid: "500.00", memo: "" };

  it("is the same request after an answer was lost and the sheet opened again", () => {
    const mint = ids();
    const first = reopenWrite<Pay>(undefined, OFFERED, mint);
    const typed: Pay = { paid: "120.00", memo: "deposit" };
    const sent = trySend(first.write, ["12000", "deposit"], mint);
    if (!("send" in sent)) throw new Error("not sent");
    // No answer: closed, then opened again on the old figure owed.
    const lost = afterSend(sent.send, typed, "none", mint);
    const again = reopenWrite(lost, OFFERED, mint);
    // Shown as it was sent, not as offered now.
    expect(again.form).toEqual(typed);
    const retry = trySend(again.write, ["12000", "deposit"], mint);
    expect(retry).toEqual({ send: sent.send });
    expect("send" in retry && retry.send.id).toBe(sent.send.id);
  });

  it("is a new write once an answer came: recorded, duplicate or refused", () => {
    const mint = ids();
    const first = reopenWrite<Pay>(undefined, OFFERED, mint);
    const sent = trySend(first.write, ["50000", ""], mint);
    if (!("send" in sent)) throw new Error("not sent");
    const done = afterSend(sent.send, OFFERED, "answered", mint);
    const again = reopenWrite(done, OFFERED, mint);
    expect(again.form).toEqual(OFFERED);
    const next = trySend(again.write, ["50000", ""], mint);
    if (!("send" in next)) throw new Error("not sent");
    expect(next.send.id).not.toBe(sent.send.id);
  });

  it("reads the invoice again first when the payment is changed after a lost answer", () => {
    const mint = ids();
    const first = reopenWrite<Pay>(undefined, OFFERED, mint);
    const sent = trySend(first.write, ["50000", ""], mint);
    if (!("send" in sent)) throw new Error("not sent");
    const lost = afterSend(sent.send, OFFERED, "none", mint);
    const again = reopenWrite(lost, OFFERED, mint);
    expect(trySend(again.write, ["40000", ""], mint)).toEqual({ reread: true });
    // After the read, a new write under a new id.
    const fresh = reopenWrite<Pay>(undefined, { paid: "100.00", memo: "" }, mint);
    const next = trySend(fresh.write, ["40000", ""], mint);
    if (!("send" in next)) throw new Error("not sent");
    expect(next.send.id).not.toBe(sent.send.id);
  });

  it("keeps a changed form before anything was sent under its first id", () => {
    const mint = ids();
    const first = reopenWrite<Pay>(undefined, OFFERED, mint);
    const sent = trySend(first.write, ["100", ""], mint);
    expect("send" in sent && sent.send.id).toBe(first.write.held.id);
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
    expect(sendVerdict({ result: "duplicate", outcome: "failed" })).toBe("failed");
    for (const code of ["not_issued", "void", "id_conflict"] as const)
      expect(sendVerdict({ result: "rejected", code })).toBe(code);
    expect(sendVerdict(undefined)).toBe("failed");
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

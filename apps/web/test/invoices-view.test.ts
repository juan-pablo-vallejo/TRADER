// The invoice list's Not sent mark and where Record a payment's amount starts. Pure: the
// list's status and the time of its last send are the server's (`invoice.list`).
import { describe, expect, it } from "vitest";

import { notSent, payingFrom } from "../src/app/(office)/invoices/invoices-view";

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

describe("Record a payment's amount", () => {
  it("starts at what is owed, written as the field reads it", () => {
    expect(payingFrom(125050)).toBe("1250.50");
    expect(payingFrom(7)).toBe("0.07");
  });

  it("starts empty when nothing is owed", () => {
    expect(payingFrom(0)).toBe("");
  });
});

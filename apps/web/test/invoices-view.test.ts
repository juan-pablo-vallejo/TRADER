// The invoice list's Not sent mark and where Record a payment's amount starts. Pure: the
// list's status and the time of its last send are the server's (`invoice.list`).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  notSent,
  paymentOpened,
  payingFrom,
} from "../src/app/(office)/invoices/invoices-view";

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

describe("Record a payment's Paid on", () => {
  it("starts on the browser's own day at the moment the form opens", () => {
    // Built on this process's own clock, as the browser's is: the evening stays its day.
    expect(paymentOpened(125050, new Date(2026, 11, 13, 20, 30))).toEqual({
      paid: "1250.50",
      paidOn: "2026-12-13",
    });
    expect(paymentOpened(0, new Date(2026, 11, 14, 0, 5)).paidOn).toBe("2026-12-14");
  });

  it("is set when the form opens, never kept from when the page was drawn", () => {
    // The served day is the company's and the page may sit open overnight: the date is
    // taken from the browser's clock as the button opens the form.
    const source = readFileSync(
      fileURLToPath(
        new URL(
          "../src/app/(office)/invoices/[invoiceId]/invoice-screen.tsx",
          import.meta.url,
        ),
      ),
      "utf8",
    );
    expect(source).not.toMatch(/useInstant/);
    expect(source).toMatch(/paymentOpened\(invoice\.owedCents, new Date\(\)\)/);
  });
});

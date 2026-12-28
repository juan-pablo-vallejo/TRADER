// A form whose sign-in ended while it was open (admin/left-form.ts): what was chosen in it
// waits for its own admin, and is sent as the same shift, payment or email.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  createLeft,
  type LeftAdd,
  type LeftEmail,
  type LeftPay,
  standsStill,
} from "../../src/admin/left-form";
import { heldWrite, nextSend, noVerdict } from "../../src/sync/crew";

const DANA = "dana";
const MARCUS = "marcus";

let n = 0;
const mint = () => `id-${(n += 1)}`;
const sentOf = ({ fields, day }: Pick<LeftAdd, "fields" | "day">) => [
  fields.personId!,
  fields.jobId!,
  fields.start,
  fields.end,
  day,
];
// Ana on Elm St, chosen by hand, pressed once: the server may have taken it.
const chosen = (): LeftAdd => {
  const what = {
    day: "2026-12-24",
    fields: { personId: "ana", jobId: "elm", start: "10:00", end: "15:30" },
  };
  return {
    form: "add",
    ...what,
    person: null,
    given: { personId: null, jobId: null, start: "07:00", end: "15:30" },
    byLast: false,
    touched: { job: true, hours: true },
    held: nextSend(heldWrite(mint()), sentOf(what), "09:48", mint),
  };
};

// 75 typed on invoice 17, and the day put back after the server had refused the sign-in.
const PAGE = "/invoices/invoice-17";
const typed: LeftPay = {
  form: "pay",
  act: "act-1",
  fields: { paid: "75", paidOn: "2026-12-26", method: "check", byLast: true, memo: "" },
  given: { paid: "556.40", paidOn: "2026-12-27", method: "check", memo: "" },
};
const email: LeftEmail = {
  form: "email",
  act: "act-2",
  fields: { to: "office@harborview.invalid" },
  given: { to: "manager@harborview.invalid" },
};

describe("a form whose sign-in ended", () => {
  it("is there again for its admin as it was, and sends the same shift id", () => {
    const left = createLeft();
    const was = chosen();
    // What the refused save said: the sign-in, never that the choices are wrong.
    expect(
      noVerdict({ data: { code: "UNAUTHORIZED", httpStatus: 401 } }, "unknown"),
    ).toBe("sign_in");
    left.keep(DANA, "/schedule", was);

    expect(left.tab(DANA)).toBe("/schedule");
    const back = left.take(DANA, "/schedule");
    expect(back).toEqual(was);
    const again = nextSend(
      (back as LeftAdd).held,
      sentOf(back as LeftAdd),
      "09:52",
      mint,
    );
    expect(again.id).toBe(was.held.id);
  });

  it("opens on the tab it stood on, and once", () => {
    const left = createLeft();
    left.keep(DANA, "/crew", chosen());
    expect(left.take(DANA, "/today")).toBeNull();
    expect(left.take(DANA, "/crew")).not.toBeNull();
    expect(left.take(DANA, "/crew")).toBeNull();
    expect(left.tab(DANA)).toBeNull();
  });

  it("is there again on its own invoice as it stood, under the same id", () => {
    for (const was of [typed, email]) {
      const left = createLeft();
      left.keep(DANA, PAGE, was);
      // Where the app goes once she is signed in.
      expect(left.tab(DANA)).toBe(PAGE);
      expect(left.take(DANA, "/invoices/invoice-18")).toBeNull();
      expect(left.take(DANA, PAGE)).toEqual(was);
      expect(left.take(DANA, PAGE)).toBeNull();

      const others = createLeft();
      others.keep(DANA, PAGE, was);
      expect(others.tab(MARCUS)).toBeNull();
      expect(others.take(MARCUS, PAGE)).toBeNull();
      expect(others.take(DANA, PAGE)).toBeNull();
    }
  });

  // Without it Back leads to Today, and the Invoices tab opens on that invoice alone.
  it("has the list of invoices under its page, for Back to go to", () => {
    const source = (path: string) =>
      readFileSync(
        fileURLToPath(new URL(`../../src/${path}`, import.meta.url).href),
        "utf8",
      );
    expect(source("ui/admin-today.tsx")).toContain(
      "router.navigate(tab, { withAnchor: true })",
    );
    expect(source("app/(tabs)/invoices/_layout.tsx")).toContain(
      'export const unstable_settings = { anchor: "index" };',
    );
  });

  it("opens there only while its act is still to be done", () => {
    const invoice = {
      state: "issued",
      owedCents: 55_640,
      payments: [],
      sends: [],
    } as const;
    expect(standsStill(typed, invoice)).toBe(true);
    expect(standsStill(email, invoice)).toBe(true);
    // On record after all: the invoice lists it.
    expect(standsStill(typed, { ...invoice, payments: [{ id: "act-1" }] })).toBe(false);
    expect(standsStill(email, { ...invoice, sends: [{ id: "act-2" }] })).toBe(false);
    // Paid meanwhile, which can still be emailed, or void, which cannot.
    const paid = { ...invoice, owedCents: 0 };
    expect([standsStill(typed, paid), standsStill(email, paid)]).toEqual([false, true]);
    const gone = { ...invoice, state: "void" } as const;
    expect([standsStill(typed, gone), standsStill(email, gone)]).toEqual([false, false]);
    expect(standsStill(chosen(), invoice)).toBe(false);
  });

  it("is nobody else's, and is let go once a form is asked for in somebody else's name", () => {
    const left = createLeft();
    left.keep(DANA, "/schedule", chosen());
    expect(left.tab(MARCUS)).toBeNull();
    expect(left.take(DANA, "/schedule")).toBeNull();
  });
});

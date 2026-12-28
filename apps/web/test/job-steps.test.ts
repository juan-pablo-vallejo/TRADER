// Where a job stands (jobs/steps.ts): the next step for every combination of the four, on an
// open job and on a closed one, what there is to do about it, and what is owed.
import { describe, expect, it } from "vitest";

import { standingOf, type Step, STEPS } from "../src/app/(office)/jobs/steps";

const invoice = (over: object = {}) => ({
  id: "i1",
  number: 1,
  state: "issued" as "draft" | "issued" | "void",
  totalCents: 50000,
  owedCents: 50000,
  currency: "USD",
  ...over,
});
const draft = (over: object = {}) =>
  invoice({ id: "d1", number: null, state: "draft", owedCents: 0, ...over });
// The steps reached, by their first letters: "shi" is shifts ahead, hours recorded, invoiced.
const reached = (said: string) =>
  Object.fromEntries(STEPS.map((step) => [step, said.includes(step[0]!)])) as Record<
    Step,
    boolean
  >;
const nextOf = (status: "open" | "complete" | "archived", said: string) =>
  standingOf({ status, steps: reached(said), invoices: [] }).steps.find(
    (step) => step.is === "next",
  )?.step ?? null;

describe("the next step", () => {
  it("is the first open one after the last one reached, on an open job", () => {
    const said: Record<string, Step | null> = {
      "": "scheduled",
      s: "hoursRecorded",
      h: "invoiced",
      sh: "invoiced",
      i: "paid",
      si: "paid",
      hi: "paid",
      shi: "paid",
      p: null,
      sp: null,
      hp: null,
      shp: null,
      ip: null,
      sip: null,
      hip: null,
      ship: null,
    };
    for (const [steps, next] of Object.entries(said))
      expect([steps, nextOf("open", steps)]).toEqual([steps, next]);
  });

  it("is never a shift on a closed job, and none at all where nothing was recorded", () => {
    const said: Record<string, Step | null> = {
      "": null,
      s: null,
      h: "invoiced",
      sh: "invoiced",
      i: "paid",
      si: "paid",
      hi: "paid",
      shi: "paid",
      p: null,
      sp: null,
      hp: null,
      shp: null,
      ip: null,
      sip: null,
      hip: null,
      ship: null,
    };
    for (const status of ["complete", "archived"] as const)
      for (const [steps, next] of Object.entries(said)) {
        expect([status, steps, nextOf(status, steps)]).toEqual([status, steps, next]);
        const standing = standingOf({ status, steps: reached(steps), invoices: [] });
        expect(standing.steps.map((step) => step.step)).not.toContain("scheduled");
      }
  });

  it("leaves a step that was jumped over open, and says so of it", () => {
    const { steps } = standingOf({
      status: "open",
      steps: reached("si"),
      invoices: [invoice()],
    });
    expect(steps).toEqual([
      { step: "scheduled", is: "done", passed: false },
      { step: "hoursRecorded", is: "later", passed: true },
      { step: "invoiced", is: "done", passed: false },
      { step: "paid", is: "next", passed: false },
    ]);
  });
});

describe("what there is to do", () => {
  const act = (
    status: "open" | "complete" | "archived",
    steps: string,
    invoices: ReturnType<typeof invoice>[] = [],
  ) => {
    const standing = standingOf({ status, steps: reached(steps), invoices });
    return [standing.act, standing.beside];
  };

  it("stands at the end of the steps, and the invoice's act never in two places", () => {
    expect(act("open", "")).toEqual(["schedule", "create"]);
    expect(act("open", "", [draft()])).toEqual(["schedule", "draft"]);
    expect(act("open", "s")).toEqual(["wait", "create"]);
    expect(act("open", "sh")).toEqual(["create", null]);
    expect(act("open", "sh", [draft()])).toEqual(["draft", null]);
    expect(act("open", "shi", [invoice()])).toEqual(["owed", "create"]);
    expect(act("open", "shi", [invoice(), draft()])).toEqual(["owed", "draft"]);
    expect(act("complete", "hip", [invoice({ owedCents: 0 })])).toEqual([null, "create"]);
  });

  it("is a sentence on a closed job nobody recorded hours on, and what is owed where it was invoiced all the same", () => {
    expect(act("complete", "")).toEqual(["over", "create"]);
    expect(act("archived", "i", [invoice()])).toEqual(["owed", "create"]);
  });
});

describe("what is owed", () => {
  const owed = (...invoices: ReturnType<typeof invoice>[]) => {
    const { on, total } = standingOf({
      status: "open",
      steps: reached("shi"),
      invoices,
    }).owed;
    return [on.length, total];
  };

  it("is the sum of what was issued and is not paid, a currency by itself", () => {
    expect(owed()).toEqual([0, []]);
    expect(owed(invoice())).toEqual([1, [{ currency: "USD", cents: 50000 }]]);
    expect(owed(invoice(), invoice({ owedCents: 5640 }))).toEqual([
      2,
      [{ currency: "USD", cents: 55640 }],
    ]);
    expect(owed(invoice(), invoice({ currency: "EUR", owedCents: 100 }))).toEqual([
      2,
      [
        { currency: "USD", cents: 50000 },
        { currency: "EUR", cents: 100 },
      ],
    ]);
  });

  it("leaves out a draft, a void invoice and one that is paid", () => {
    expect(
      owed(
        draft({ owedCents: 100 }),
        invoice({ state: "void" }),
        invoice({ owedCents: 0 }),
      ),
    ).toEqual([0, []]);
  });
});

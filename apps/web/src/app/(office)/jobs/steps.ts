// Where a job stands, from the four steps the server derives (job.read) and its invoices:
// which are done, which one is next, what the office can do about it, and what is owed. Pure.
//
// The next step is the first open one after the last one reached: a step jumped over (an
// invoice made with no hours recorded) stays open and is not what comes next.
export const STEPS = ["scheduled", "hoursRecorded", "invoiced", "paid"] as const;
export type Step = (typeof STEPS)[number];

type Invoice = {
  id: string;
  number: number | null;
  state: "draft" | "issued" | "void";
  totalCents: number;
  owedCents: number;
  currency: string;
};

type Sum = { currency: string; cents: number };

// One amount a currency: no currency is ever added to another.
function sumsOf(rows: readonly Sum[]): Sum[] {
  const sums = new Map<string, number>();
  for (const { currency, cents } of rows)
    sums.set(currency, (sums.get(currency) ?? 0) + cents);
  return [...sums].map(([currency, cents]) => ({ currency, cents }));
}

export function standingOf<I extends Invoice>(job: {
  status: "open" | "complete" | "archived";
  steps: Record<Step, boolean>;
  invoices: readonly I[];
}) {
  // A job that is no longer open takes no more shifts: its steps start at its hours.
  const steps = job.status === "open" ? STEPS : STEPS.slice(1);
  const last = steps.map((step) => job.steps[step]).lastIndexOf(true);
  // Closed with nothing reached, it has nothing to wait for.
  const over = job.status !== "open" && last === -1;
  const next = over ? null : (steps[last + 1] ?? null);
  const drafts = job.invoices.filter((i) => i.state === "draft");
  const owing = job.invoices.filter((i) => i.state === "issued" && i.owedCents > 0);
  // A job has one draft at a time from here: its own, opened, not another made.
  const billing = drafts[0] === undefined ? "create" : "draft";
  const act =
    next === "scheduled"
      ? "schedule"
      : next === "hoursRecorded"
        ? "wait"
        : next === "invoiced"
          ? billing
          : next === "paid" && owing.length > 0
            ? "owed"
            : over
              ? "over"
              : null;
  return {
    steps: steps.map((step, at) => ({
      step,
      is: job.steps[step]
        ? ("done" as const)
        : step === next
          ? ("next" as const)
          : ("later" as const),
      // Open, with a later one reached.
      passed: !job.steps[step] && at < last,
    })),
    // The one thing to do, or to say, at the end of the steps.
    act,
    // What stands beside the invoices: the same act is never in both places.
    beside: act === billing ? null : billing,
    drafts: {
      all: drafts,
      total: sumsOf(drafts.map((i) => ({ currency: i.currency, cents: i.totalCents }))),
    },
    owed: {
      on: owing,
      total: sumsOf(owing.map((i) => ({ currency: i.currency, cents: i.owedCents }))),
    },
  } as const;
}

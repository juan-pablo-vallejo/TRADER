// A shift form whose sign-in ended while it was open (admin/left-form.ts): what was chosen in
// it waits for its own admin, and is sent as the same shift.
import { describe, expect, it } from "vitest";

import { createLeft, type LeftAdd } from "../../src/admin/left-form";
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

  it("is nobody else's, and is let go once somebody else signed in", () => {
    const left = createLeft();
    left.keep(DANA, "/schedule", chosen());
    expect(left.tab(MARCUS)).toBeNull();
    expect(left.take(DANA, "/schedule")).toBeNull();
  });
});

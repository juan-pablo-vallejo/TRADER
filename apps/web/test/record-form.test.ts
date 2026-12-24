// A form over a stored record (record-form.ts): what it shows, what a save sends, and what
// it holds after the answer, with another screen writing the same record meanwhile.
import { describe, expect, it } from "vitest";

import { answered, changedIn, holding, pick, type Held } from "../src/app/record-form";

type Stored = { name: string; notes: string | null; phone: string | null };
const textOf = (r: Stored) => ({
  name: r.name,
  notes: r.notes ?? "",
  phone: r.phone ?? "",
});
type Fields = ReturnType<typeof textOf>;

const OPENED: Stored = { name: "Ana", notes: null, phone: "555" };
const typedOver = (record: Stored, patch: Partial<Fields>): Held<Stored, Fields> => {
  const held = holding<Stored, Fields>(null, record, textOf);
  return { ...held, typed: { ...held.typed, ...patch } };
};
// Save is pressed: what it sends is remembered.
const pressed = (held: Held<Stored, Fields>) => ({ ...held, sent: held.typed });
const toSend = (held: Held<Stored, Fields>) => changedIn(textOf(held.opened), held.typed);

describe("what a save sends", () => {
  it("is each field whose text changed, a cleared one included, and never a space alone", () => {
    expect(toSend(typedOver(OPENED, {}))).toEqual([]);
    expect(toSend(typedOver(OPENED, { name: " Ana ", notes: "  " }))).toEqual([]);
    expect(toSend(typedOver(OPENED, { notes: "Dog", phone: "" }))).toEqual([
      "notes",
      "phone",
    ]);
  });

  it("is told with what those fields held, as they were stored", () => {
    expect(pick(OPENED, ["notes", "phone"])).toEqual({ notes: null, phone: "555" });
    expect(pick(OPENED, [])).toEqual({});
  });
});

describe("what the form shows", () => {
  const newer: Stored = { ...OPENED, notes: "Dog" };

  it("is the record its screen last read, until something is typed", () => {
    const untouched = typedOver(OPENED, {});
    expect(holding(untouched, OPENED, textOf)).toBe(untouched);
    expect(holding(untouched, newer, textOf)).toMatchObject({
      opened: newer,
      typed: { notes: "Dog" },
    });
  });

  it("is what was typed, over the record it was typed over, whatever is read meanwhile", () => {
    const typed = typedOver(OPENED, { name: "Eva" });
    expect(holding(typed, newer, textOf)).toBe(typed);
    // Typed back as it was, it is no change: the newest shows.
    const undone = typedOver(OPENED, { name: "Ana" });
    expect(holding(undone, newer, textOf).opened).toBe(newer);
  });
});

describe("a save that went through", () => {
  // Another screen's phone is in the answer beside this one's notes.
  const saved: Stored = { name: "Ana", notes: "Dog", phone: null };

  it("shows the record as it is stored, then whatever is read after it", () => {
    const held = answered(
      pressed(typedOver(OPENED, { notes: " Dog " })),
      OPENED,
      saved,
      [],
      textOf,
    );
    expect(held.typed).toEqual(textOf(saved));
    expect(toSend(held)).toEqual([]);
    // The list still holds the record from before: it does not come back meanwhile.
    expect(holding(held, OPENED, textOf)).toBe(held);
    const read = { ...saved };
    expect(holding(held, read, textOf).opened).toBe(read);
  });

  it("keeps what was typed while it was on its way", () => {
    const held = pressed(typedOver(OPENED, { notes: "Dog" }));
    const since = { ...held, typed: { ...held.typed, notes: "", name: "Eva" } };
    const after = answered(since, OPENED, saved, [], textOf);
    expect(after.typed).toEqual({ name: "Eva", notes: "", phone: "" });
    expect(toSend(after)).toEqual(["name", "notes"]);
  });
});

describe("a save that stopped", () => {
  // Another screen wrote the notes and the phone.
  const stored: Stored = { name: "Ana", notes: "Gate code", phone: null };
  const stop = (typed: Partial<Fields>) =>
    answered(pressed(typedOver(OPENED, typed)), OPENED, stored, ["notes"], textOf);

  it("keeps everything typed, and shows the stored text where nothing was", () => {
    const held = stop({ notes: "Dog", name: "Eva" });
    expect(held.typed).toEqual({ name: "Eva", notes: "Dog", phone: "" });
    expect(held.stale).toEqual(["notes"]);
    // A second press sends the same fields, over what is stored now, and not the phone.
    expect(toSend(held)).toEqual(["name", "notes"]);
    expect(pick(held.opened, toSend(held))).toEqual({ name: "Ana", notes: "Gate code" });
  });

  it("stands until the next save, whatever is read or typed meanwhile", () => {
    const held = stop({ notes: "Dog" });
    const agreed = { ...held, typed: { ...held.typed, notes: "Gate code" } };
    expect(holding(agreed, { ...stored }, textOf)).toBe(agreed);
  });

  it("never brings an old text back in a field put back while it was on its way", () => {
    const held = pressed(typedOver(OPENED, { notes: "Dog", phone: "556" }));
    const back = { ...held, typed: { ...held.typed, phone: "555" } };
    const after = answered(back, OPENED, stored, ["notes"], textOf);
    expect(after.typed.phone).toBe("");
    expect(toSend(after)).toEqual(["notes"]);
  });
});

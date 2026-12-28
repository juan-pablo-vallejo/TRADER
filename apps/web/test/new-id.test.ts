// The id of what a form adds (src/app/new-id.ts): the same for the same words until it is
// answered, in a form opened anew too, so a second try after a lost answer adds nothing twice.
import { describe, expect, it } from "vitest";

import { answered, idFor } from "../src/app/new-id";

const alder = { name: "Alder House", phone: null };

describe("the id of what a form adds", () => {
  it("stays while the form holds the same, and is another's once it does not", () => {
    const id = idFor("customer", alder);
    expect(idFor("customer", { ...alder })).toBe(id);
    expect(idFor("customer", { ...alder, phone: "(401) 555-0190" })).not.toBe(id);
  });

  it("is still theirs once another was added in between", () => {
    const id = idFor("customer", alder);
    answered("customer", idFor("customer", { ...alder, name: "Maple Court" }));
    expect(idFor("customer", alder)).toBe(id);
  });

  it("is let go once it was answered, and by nothing else", () => {
    const id = idFor("draft", "a job");
    idFor("job", alder);
    answered("draft", idFor("job", alder));
    answered("job", id);
    expect(idFor("draft", "a job")).toBe(id);
    answered("draft", id);
    expect(idFor("draft", "a job")).not.toBe(id);
  });
});

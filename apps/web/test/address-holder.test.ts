// Who on the People list already holds an address the server refused as taken
// (people/address-holder.ts): the invite form and the person's panel both name them.
import { describe, expect, it } from "vitest";

import { holderOf } from "../src/app/(office)/people/address-holder";

const people = [
  { id: "1", name: "Ana Ruiz", email: "Ana@Example.com", signInPhone: "+14015550104" },
  { id: "2", name: "Luis Herrera", email: null, signInPhone: null },
];

describe("who holds an address", () => {
  it("finds an email whatever its case", () => {
    expect(holderOf(people, "email", " ana@example.COM ")).toBe("Ana Ruiz");
  });

  it("finds a number by its last ten digits, however it is written", () => {
    expect(holderOf(people, "phone", "(401) 555-0104")).toBe("Ana Ruiz");
    expect(holderOf(people, "phone", "+1 401 555 0104")).toBe("Ana Ruiz");
  });

  it("finds nobody for an address nobody on the list holds, or for nothing typed", () => {
    expect(holderOf(people, "email", "luis@example.com")).toBeUndefined();
    expect(holderOf(people, "phone", "")).toBeUndefined();
    expect(holderOf(people, "email", "")).toBeUndefined();
    // No digits is no number: never the person who has none.
    expect(holderOf(people, "phone", "abc")).toBeUndefined();
  });

  it("never names the person whose own address it is", () => {
    expect(holderOf(people, "email", "ana@example.com", "1")).toBeUndefined();
  });
});

// Who on the People list already holds an address the server refused as taken
// (people/address-holder.ts): the invite form and the person's panel both name them. And
// whether what was typed is the address the person already has.
import { describe, expect, it } from "vitest";

import { holderOf, sameAddress } from "../src/app/(office)/people/address-holder";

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

describe("whether an address is the one already there", () => {
  it("reads a number however it is written", () => {
    for (const typed of ["(401) 555-0104", "+1 401 555 0104", "1-401-555-0104"]) {
      expect(sameAddress("phone", typed, "+14015550104")).toBe(true);
    }
    expect(sameAddress("phone", "(401) 555-0105", "+14015550104")).toBe(false);
    expect(sameAddress("phone", "(401) 555-0104", null)).toBe(false);
  });

  it("takes an email written in another case for a change, as the server does", () => {
    expect(sameAddress("email", "Ana@Example.com", "Ana@Example.com")).toBe(true);
    expect(sameAddress("email", "ana@example.com", "Ana@Example.com")).toBe(false);
    expect(sameAddress("email", "ana@example.com", null)).toBe(false);
  });

  it("takes nothing typed for the same only where there is nothing", () => {
    for (const kind of ["email", "phone"] as const) {
      expect(sameAddress(kind, null, null)).toBe(true);
    }
    expect(sameAddress("email", null, "Ana@Example.com")).toBe(false);
    expect(sameAddress("phone", null, "+14015550104")).toBe(false);
  });
});

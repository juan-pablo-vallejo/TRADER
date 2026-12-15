// Whose office is drawn (role.ts): what a call does with what is known of the role, so a
// worker's page asks the API for nothing it would refuse and an admin's opens as before.
import { describe, expect, it } from "vitest";

import { openToEveryone, roleFrom, verdict } from "../src/app/role";

describe("a role read from a cookie", () => {
  it("is one of the two roles, or nothing", () => {
    expect(roleFrom("admin")).toBe("admin");
    expect(roleFrom("worker")).toBe("worker");
    for (const other of ["", "owner", "ADMIN", undefined, null])
      expect(roleFrom(other)).toBeNull();
  });
});

describe("what a call does", () => {
  it("always sends what every role may ask", () => {
    // A worker's office reads their own snapshot, as their phone does.
    for (const path of ["me.get", "me.update", "sync.pull", "status.get"]) {
      expect(openToEveryone(path)).toBe(true);
      expect(verdict(path, "worker", "worker")).toBe("send");
      expect(verdict(path, undefined, null)).toBe("send");
    }
    for (const path of [
      "people.list",
      "company.get",
      "sync.push",
      "status.other",
      "meet.get",
    ])
      expect(openToEveryone(path)).toBe(false);
  });

  it("never sends a worker's call for an admin's data", () => {
    expect(verdict("people.list", "worker", "worker")).toBe("refuse");
    // The answer wins over a hint left by an admin, or by an earlier role.
    expect(verdict("people.list", "worker", "admin")).toBe("refuse");
  });

  it("sends an admin's, and a signed-out caller's, which the API then answers itself", () => {
    expect(verdict("people.list", "admin", "worker")).toBe("send");
    expect(verdict("people.list", null, null)).toBe("send");
  });

  it("before the answer, sends on an admin's hint and waits on any other", () => {
    expect(verdict("people.list", undefined, "admin")).toBe("send");
    expect(verdict("people.list", undefined, "worker")).toBe("wait");
    expect(verdict("people.list", undefined, null)).toBe("wait");
  });
});

// Which screens each role's office has, and where an address that is not one of them lands
// (destinations.ts): the one list the menu, the command menu and the server's pages read.
import { describe, expect, it } from "vitest";

import {
  ADMIN_DESTINATIONS,
  destinationsOf,
  landingFor,
  WORKER_DESTINATIONS,
} from "../src/app/destinations";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";
import { WORKER_HOME } from "../src/app/role";

describe("the screens of each office", () => {
  it("gives an admin six, Today first, then as a week is worked", () => {
    expect(ADMIN_DESTINATIONS.map((d) => d.href)).toEqual([
      "/today",
      "/schedule",
      "/hours",
      "/jobs",
      "/invoices",
      "/people",
    ]);
    expect(ADMIN_DESTINATIONS.find((d) => d.href === "/jobs")?.also).toEqual([
      "/customers",
    ]);
  });

  it("gives a worker three, read only: Today, Week and Me", () => {
    expect(
      WORKER_DESTINATIONS.map((d) => [d.href, en.nav[d.label], es.nav[d.label]]),
    ).toEqual([
      ["/today", "Today", "Hoy"],
      ["/week", "Week", "Semana"],
      ["/settings", "Me", "Yo"],
    ]);
    expect(WORKER_HOME).toBe("/today");
  });

  it("draws an admin's for anyone not known to be a worker", () => {
    expect(destinationsOf("worker")).toBe(WORKER_DESTINATIONS);
    expect(destinationsOf("admin")).toBe(ADMIN_DESTINATIONS);
    expect(destinationsOf(null)).toBe(ADMIN_DESTINATIONS);
  });
});

describe("where an address lands", () => {
  it("takes a worker from any admin's address to their Today, never to a refusal", () => {
    for (const path of [
      "/schedule",
      "/hours",
      "/jobs",
      "/jobs/abc",
      "/customers",
      "/invoices",
      "/invoices/x",
      "/people",
      "/profile",
    ]) {
      expect([path, landingFor("worker", path)]).toEqual([path, "/today"]);
    }
    for (const path of ["/today", "/week", "/settings"]) {
      expect([path, landingFor("worker", path)]).toEqual([path, null]);
    }
  });

  it("takes an admin from a worker's Week to the crew's, Schedule", () => {
    expect(landingFor("admin", "/week")).toBe("/schedule");
    for (const path of ["/today", "/schedule", "/settings", "/jobs/abc"]) {
      expect([path, landingFor("admin", path)]).toEqual([path, null]);
    }
  });

  it("moves nobody whose role is not known: the API answers them itself", () => {
    expect(landingFor(null, "/schedule")).toBeNull();
    expect(landingFor(null, "/week")).toBeNull();
  });
});

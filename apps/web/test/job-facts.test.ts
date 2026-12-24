// A job's facts as its form holds them (jobs/facts.ts): each field's text, what the server
// held there, and how it is said when another screen changed it.
import { JOBSITE_RADIUS_M } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { factsOf, factsSaid, factsSeen } from "../src/app/(office)/jobs/facts";

const JOB = {
  customer: { id: "c1", name: "Harbor View Condos" },
  name: "Lobby",
  address: "1 Main St",
  notes: null,
  location: { lat: 41.824, lng: -71.4128, radiusM: 150 },
};

describe("a job's facts", () => {
  it("are its text in the form, and what is stored beside them", () => {
    expect(factsOf(JOB)).toEqual({
      customerId: "c1",
      name: "Lobby",
      address: "1 Main St",
      notes: "",
      location: "41.824, -71.4128",
      radiusM: "150",
    });
    expect(factsSeen(JOB)).toEqual({
      customerId: "c1",
      name: "Lobby",
      address: "1 Main St",
      notes: null,
      location: { lat: 41.824, lng: -71.4128 },
      radiusM: 150,
    });
  });

  it("have no circle without a location, though the field starts at one", () => {
    const nowhere = { ...JOB, location: null };
    expect(factsOf(nowhere)).toMatchObject({
      location: "",
      radiusM: String(JOBSITE_RADIUS_M),
    });
    expect(factsSeen(nowhere)).toMatchObject({ location: null, radiusM: null });
    expect(factsSaid(nowhere)).toMatchObject({ location: "", radiusM: "" });
  });

  it("are said by name where they are a choice", () => {
    expect(factsSaid(JOB)).toEqual({
      ...factsOf(JOB),
      customerId: "Harbor View Condos",
    });
  });
});

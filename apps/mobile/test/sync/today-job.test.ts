// Which job Today's button names (src/sync/today.ts, jobOffered and oneTapSwitch), of those a
// start may name (jobsToStart): under the schedule a switch with one place to go is one tap;
// with no schedule to choose by, a clock-in offers the shift's job, else the jobsite the
// phone stands in, else as before.
import type { PullOutput } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { jobOffered, jobsToStart, oneTapSwitch } from "../../src/sync/today";

// The job alone, as Today's button names it.
const jobToStart = (input: Parameters<typeof jobOffered>[0]) =>
  jobOffered(input)?.jobId ?? null;

const J = "01900000-0000-7000-8000-00000000000a";
const K = "01900000-0000-7000-8000-00000000000b";
const L = "01900000-0000-7000-8000-00000000000c";
type Job = PullOutput["jobs"][number];
const job = (id: string, place: Job["place"]): Job => ({
  id,
  name: id.slice(-1),
  address: null,
  notes: null,
  place,
  status: "open",
});
const shift = (
  jobId: string,
  start: string,
  end: string,
): PullOutput["shifts"][number] => ({
  id: `01900000-0000-7000-8000-0000000001${jobId.slice(-2)}`,
  workDate: "2026-12-14",
  start,
  end,
  job: { id: jobId, name: jobId.slice(-1), address: null, notes: null, place: null },
  locked: false,
});
const JOBS = [
  job(J, { lat: 40.7, lng: -74.0, radiusM: 250 }),
  job(K, { lat: 40.71, lng: -74.0, radiusM: 250 }),
  job(L, null),
];
const base = {
  choices: JOBS,
  shifts: [] as PullOutput["shifts"],
  day: "2026-12-14",
  minute: "08:00",
  picked: null as string | null,
  reading: null as { lat: number; lng: number } | null,
  clockOff: true,
};

describe("the job a clock-in offers with no schedule to choose by", () => {
  it("is the shift's, when one is open now", () => {
    expect(jobToStart({ ...base, shifts: [shift(K, "07:00", "15:00")] })).toBe(K);
  });

  it("else the jobsite whose place the last reading stands in, the nearest of several", () => {
    expect(jobToStart({ ...base, reading: { lat: 40.7001, lng: -74.0 } })).toBe(J);
    const both = [
      job(J, { lat: 40.7, lng: -74.0, radiusM: 2000 }),
      job(K, { lat: 40.71, lng: -74.0, radiusM: 2000 }),
    ];
    expect(
      jobToStart({ ...base, choices: both, reading: { lat: 40.709, lng: -74.0 } }),
    ).toBe(K);
  });

  it("else nothing chosen among several, or the only one", () => {
    expect(jobToStart({ ...base, reading: { lat: 41.5, lng: -74.0 } })).toBe(null);
    expect(jobToStart({ ...base, choices: [JOBS[2]!] })).toBe(L);
  });

  it("is always the person's own pick when they made one", () => {
    expect(
      jobToStart({
        ...base,
        picked: L,
        shifts: [shift(K, "07:00", "15:00")],
        reading: { lat: 40.7, lng: -74.0 },
      }),
    ).toBe(L);
  });
});

// The pull carries the archived jobs of the person's own hours, for their names.
describe("an archived job in the pull", () => {
  const here = { lat: 40.7, lng: -74.0 };
  const archived: Job = {
    ...job(J, { ...here, radiusM: 250 }),
    name: "Ash Ln",
    status: "archived",
  };
  const pulled = (...jobs: Job[]) => jobsToStart({ jobs } as PullOutput);

  it("is never a job to start on or to switch to, wherever the phone stands", () => {
    const choices = pulled(job(L, null), archived, job(K, null));
    expect(choices.map((j) => j.id)).toEqual([K, L]);
    // Not by standing in it, by a pick made before it was archived, nor by a shift on it.
    expect(jobOffered({ ...base, choices, reading: here })).toBeNull();
    expect(jobOffered({ ...base, choices, picked: J })).toBeNull();
    expect(
      jobOffered({ ...base, choices, shifts: [shift(J, "07:00", "15:00")] }),
    ).toBeNull();
    // Nor by being the only one, or the one beside the only other.
    expect(jobOffered({ ...base, choices: pulled(archived) })).toBeNull();
    expect(jobOffered({ ...base, choices: pulled(archived, job(K, null)) })).toEqual({
      jobId: K,
      by: "only",
    });
  });
});

describe("Switch job", () => {
  it("is one tap, naming the job, when the schedule leaves exactly one", () => {
    expect(oneTapSwitch([K], true)).toBe(K);
  });

  it("asks which job otherwise", () => {
    expect(oneTapSwitch([K, L], true)).toBe(null);
    expect(oneTapSwitch([K], false)).toBe(null);
    expect(oneTapSwitch([], true)).toBe(null);
  });
});

describe("why a job is the one offered", () => {
  it("names the reason with the job: the pick, the shift, the place, the only one", () => {
    expect(jobOffered({ ...base, picked: L })).toEqual({ jobId: L, by: "picked" });
    expect(jobOffered({ ...base, shifts: [shift(K, "07:00", "15:00")] })).toEqual({
      jobId: K,
      by: "shift",
    });
    expect(jobOffered({ ...base, reading: { lat: 40.7001, lng: -74.0 } })).toEqual({
      jobId: J,
      by: "place",
    });
    expect(jobOffered({ ...base, choices: [JOBS[2]!] })).toEqual({
      jobId: L,
      by: "only",
    });
    expect(jobOffered({ ...base, reading: { lat: 41.5, lng: -74.0 } })).toBeNull();
  });

  it("is the place only while neither a pick nor an open shift chose first", () => {
    const here = { lat: 40.7001, lng: -74.0 };
    expect(
      jobOffered({ ...base, reading: here, shifts: [shift(K, "07:00", "15:00")] })?.by,
    ).toBe("shift");
    expect(jobOffered({ ...base, reading: here, picked: K })?.by).toBe("picked");
  });
});

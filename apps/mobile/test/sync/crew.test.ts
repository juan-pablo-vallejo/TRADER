// The Crew tab's own arithmetic: the times a new shift is offered, the shift a minute
// falls in, the crew by job, and a refusal as one of the tab's sentences.
import { crewStatus } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import {
  byJob,
  clockSince,
  coveringShift,
  heldWrite,
  lateFirst,
  lateShifts,
  moveFrom,
  personLine,
  answered,
  nextSend,
  offeredEnd,
  quarterAfter,
  noVerdict,
  refusalOf,
  schedulable,
  stepTime,
  type Crew,
  type CrewPerson,
} from "../../src/sync/crew";

describe("the times a new shift is offered", () => {
  it("starts at the quarter hour at or after now, inside the day", () => {
    expect(quarterAfter("07:00")).toBe("07:00");
    expect(quarterAfter("07:01")).toBe("07:15");
    expect(quarterAfter("07:59")).toBe("08:00");
    expect(quarterAfter("23:46")).toBe("23:45");
  });

  it("ends at the usual end, or two hours on, and always after the start", () => {
    expect(offeredEnd("07:15")).toBe("15:30");
    expect(offeredEnd("15:30")).toBe("17:30");
    expect(offeredEnd("22:30")).toBe("23:59");
    expect(offeredEnd("23:45")).toBe("23:59");
    for (const start of ["00:00", "15:15", "15:30", "23:45"]) {
      expect(offeredEnd(start) > start).toBe(true);
    }
  });

  it("steps by quarter hours and never leaves the day", () => {
    expect(stepTime("07:15", 1)).toBe("07:30");
    expect(stepTime("07:15", -1)).toBe("07:00");
    expect(stepTime("00:00", -1)).toBe("00:00");
    expect(stepTime("23:45", 1)).toBe("23:59");
    expect(stepTime("23:59", 1)).toBe("23:59");
    expect(stepTime("23:59", -1)).toBe("23:45");
    // A time off the grid, as a shift made in the office may have, lands on it.
    expect(stepTime("07:20", 1)).toBe("07:30");
  });
});

const J = "00000000-0000-7000-8000-00000000000a";
const K = "00000000-0000-7000-8000-00000000000b";
const job = (id: string, name: string): Crew["jobs"][number] => ({
  id,
  name,
  address: null,
  notes: null,
  location: null,
  locationSource: null,
  status: "open",
  customer: { id: "00000000-0000-7000-8000-0000000000c1", name: "C" },
});
let n = 0;
const person = (
  name: string,
  shifts: [string, string, string][],
  clock: CrewPerson["clock"] = { status: "off" },
): CrewPerson => ({
  person: {
    id: `00000000-0000-7000-8000-0000000001${String(n++).padStart(2, "0")}`,
    name,
    phone: null,
  },
  shifts: shifts.map(([jobId, start, end], i) => ({
    id: `00000000-0000-7000-8000-00000000020${i}`,
    jobId,
    start,
    end,
    clockedIn: false,
  })),
  clock,
  workedMs: 0,
  workedJobIds: [],
});
const NO_MONEY: Crew["money"] = {
  owed: [],
  overdue: [],
  drafts: 0,
  completeJobsNotInvoiced: 0,
};
const on = (jobId: string): CrewPerson["clock"] => ({
  status: "working",
  jobId,
  since: new Date("2026-11-16T12:00:00Z"),
  sinceDay: "2026-11-16",
});

describe("the shift a minute falls in", () => {
  const p = person("A", [
    [J, "07:00", "11:00"],
    [K, "11:00", "15:30"],
  ]);
  it("includes its start and excludes its end", () => {
    expect(coveringShift(p, "06:59")).toBeNull();
    expect(coveringShift(p, "07:00")?.jobId).toBe(J);
    expect(coveringShift(p, "10:59")?.jobId).toBe(J);
    expect(coveringShift(p, "11:00")?.jobId).toBe(K);
    expect(coveringShift(p, "15:30")).toBeNull();
  });
});

describe("a person on a break, as an admin reads it", () => {
  const clock = { ...on(J), since: new Date("2026-11-16T13:00:00Z") } as Exclude<
    CrewPerson["clock"],
    { status: "off" }
  >;
  // Intl writes a no-break space before "PM".
  const since = (status: "working" | "paused", language: "en" | "es") =>
    clockSince(
      { ...clock, status },
      "America/New_York",
      language,
      language === "en" ? en : es,
    ).replace(/[\u00a0\u202f]/g, " ");

  // The failure: beside "On a break", the clock-in's time read as the break's.
  it("has the clock-in's time said to be the clock's, on Crew and on Today", () => {
    expect(since("paused", "en")).toBe("On the clock since 8:00 AM");
    expect(since("paused", "es")).toBe("Trabajando desde las 8:00 a. m.");
  });

  it("while working has the time alone: the status already says on the clock", () => {
    expect(since("working", "en")).toBe("since 8:00 AM");
    expect(since("working", "es")).toBe("desde las 8:00 a. m.");
  });
});

describe("a person's row, on Today and on Crew", () => {
  const crewed = (p: CrewPerson, language: "en" | "es" = "en") => {
    const t = language === "en" ? en : es;
    const line = personLine(p, "America/New_York", language, t);
    return [
      t.crew.status[crewStatus(p, "09:00")],
      line === null
        ? null
        : { ...line, hours: line.hours.replace(/[\u00a0\u202f]/g, " ") },
    ];
  };
  const morning: [string, string, string] = [J, "07:00", "15:30"];
  const evening: [string, string, string] = [K, "16:00", "20:00"];

  it("has the shift's hours for who is late and who is expected, never a sentence", () => {
    expect(crewed(person("Late", [morning]))).toEqual([
      "Late",
      { jobId: J, hours: "7:00 AM – 3:30 PM" },
    ]);
    // Of two shifts, the one they are late for.
    expect(crewed(person("Late", [morning, evening]))).toEqual([
      "Late",
      { jobId: J, hours: "7:00 AM – 3:30 PM" },
    ]);
    expect(crewed(person("Expected", [evening]))).toEqual([
      "Expected",
      { jobId: K, hours: "4:00 PM – 8:00 PM" },
    ]);
    expect(crewed(person("Late", [morning]), "es")).toEqual([
      "Tarde",
      { jobId: J, hours: "De 7:00 a. m. a 3:30 p. m." },
    ]);
  });

  it("has since when for who is on the clock, on the job the clock is on", () => {
    // Their shift is at J; their clock is at K.
    expect(crewed(person("Working", [morning], on(K)))).toEqual([
      "On the clock",
      { jobId: K, hours: "since 7:00 AM" },
    ]);
    const paused = { ...on(K), status: "paused" } as CrewPerson["clock"];
    expect(crewed(person("Break", [morning], paused))).toEqual([
      "On a break",
      { jobId: K, hours: "On the clock since 7:00 AM" },
    ]);
    expect(crewed(person("Break", [morning], paused), "es")).toEqual([
      "En descanso",
      { jobId: K, hours: "Trabajando desde las 7:00 a. m." },
    ]);
  });

  it("has the day's last shift for who is done, and neither for one with none", () => {
    const met = person("Done", [morning, evening]);
    const done = { ...met, shifts: met.shifts.map((s) => ({ ...s, clockedIn: true })) };
    expect(crewed(done)).toEqual(["Done", { jobId: K, hours: "4:00 PM – 8:00 PM" }]);
    expect(crewed({ ...person("Drop-in", []), workedJobIds: [K] })).toEqual([
      "Done",
      null,
    ]);
  });
});

describe("a shift somebody is late for, on Schedule", () => {
  const late = (p: CrewPerson, minute: string, today = "2026-12-14") => [
    ...lateShifts({ people: [p], today }, { day: "2026-12-14", minute }),
  ];
  const planned = person("Ana", [[J, "07:00", "11:30"]]);
  const [shift] = planned.shifts;

  it("is late from 15 minutes past its start, as the person is on Today and Crew", () => {
    for (const [minute, is] of [
      ["07:14", false],
      ["07:15", true],
      ["07:16", true],
    ] as const) {
      expect([minute, late(planned, minute)]).toEqual([minute, is ? [shift!.id] : []]);
      expect(crewStatus(planned, minute) === "late").toBe(is);
    }
  });

  it("is not once it was clocked into, nor while the person is on the clock", () => {
    const met = { ...planned, shifts: [{ ...shift!, clockedIn: true }] };
    expect(late(met, "09:00")).toEqual([]);
    expect(late({ ...planned, clock: on(K) }, "09:00")).toEqual([]);
  });

  it("is not by an answer of the day before, nor by none", () => {
    expect(late(planned, "09:00", "2026-12-13")).toEqual([]);
    expect(lateShifts(null, { day: "2026-12-14", minute: "09:00" }).size).toBe(0);
  });

  it("is one of a person's two: the one whose start is past", () => {
    const two = person("Ana", [
      [J, "07:00", "11:30"],
      [K, "12:30", "15:30"],
    ]);
    expect(late(two, "09:00")).toEqual([two.shifts[0]!.id]);
    expect(late(two, "13:00")).toEqual(two.shifts.map((s) => s.id));
  });
});

describe("Crew's order", () => {
  it("is late, on the clock, on a break, expected, done, by name inside each", () => {
    const rows = (
      [
        ["Zoe", "done"],
        ["Ana", "expected"],
        ["Tom", "break"],
        ["Omar", "late"],
        ["Sam", "working"],
        ["Bo", "expected"],
        ["Élena", "late"],
        ["Luis", "working"],
      ] as const
    ).map(([name, status]) => ({ person: person(name, []), status }));
    expect(lateFirst(rows).map((r) => r.person.person.name)).toEqual([
      "Élena",
      "Omar",
      "Luis",
      "Sam",
      "Tom",
      "Ana",
      "Bo",
      "Zoe",
    ]);
  });
});

describe("moving a person to another job", () => {
  const jobs = [
    { id: J, name: "J" },
    { id: K, name: "K" },
  ];

  it("names the job of the shift they are on, and does not offer it", () => {
    const covered = person("Late", [[J, "07:00", "15:30"]]);
    expect(moveFrom(covered, jobs, "09:00")).toEqual({ jobId: J, to: [jobs[1]] });
    // On the clock at K still, their shift now at J: the server goes by the shift.
    const moved = person("Moved", [[J, "07:00", "15:30"]], on(K));
    expect(moveFrom(moved, jobs, "09:00")).toEqual({ jobId: J, to: [jobs[1]] });
  });

  it("goes by the clock with no shift now, and offers every open job off the clock", () => {
    expect(moveFrom(person("Drop-in", [], on(K)), jobs, "09:00")).toEqual({
      jobId: K,
      to: [jobs[0]],
    });
    expect(moveFrom(person("Off", []), jobs, "09:00")).toEqual({ jobId: null, to: jobs });
  });

  it("offers none where the job they are on is the only one open", () => {
    const covered = person("Late", [[J, "07:00", "15:30"]]);
    expect(moveFrom(covered, [jobs[0]!], "09:00")).toEqual({ jobId: J, to: [] });
  });
});

describe("the crew by job", () => {
  it("puts a person where their clock is, and otherwise where their shift is", () => {
    const working = person("Working", [[J, "07:00", "15:30"]], on(J));
    const moved = person("Moved", [[J, "07:00", "15:30"]], on(K));
    const late = person("Late", [[J, "07:00", "15:30"]]);
    // Worked at K this morning with no shift, and is off the clock now.
    const dropIn = { ...person("Drop-in", []), workedJobIds: [K] };
    const crew: Crew = {
      timezone: "America/New_York",
      today: "2026-11-16",
      asOf: new Date("2026-11-16T14:00:00Z"),
      people: [dropIn, late, moved, working],
      earlier: [],
      jobs: [job(J, "J"), job(K, "K")],
      money: NO_MONEY,
      unlocated: [],
    };
    const groups = byJob(crew, "09:00");
    expect(
      groups.map((g) => [
        g.job.name,
        g.here.map((x) => `${x.person.person.name}:${x.status}`),
        g.scheduled.map((x) => `${x.person.person.name}:${x.status}`),
      ]),
    ).toEqual([
      ["J", ["Working:working"], ["Late:late", "Moved:working"]],
      ["K", ["Moved:working"], ["Drop-in:done"]],
    ]);
  });

  it("leaves out a job nobody is at or scheduled on", () => {
    const crew: Crew = {
      timezone: "America/New_York",
      today: "2026-11-16",
      asOf: new Date("2026-11-16T14:00:00Z"),
      people: [],
      earlier: [],
      jobs: [job(J, "J")],
      money: NO_MONEY,
      unlocated: [],
    };
    expect(byJob(crew, "09:00")).toEqual([]);
  });
});

describe("a refusal, as one of the tab's sentences", () => {
  it("tells a refused sign-in from no answer, in the words of an admin's card", () => {
    const refused = { data: { code: "UNAUTHORIZED" } };
    expect(noVerdict(refused, "unknown")).toBe("sign_in");
    expect(noVerdict(new Error("Network request failed"), "unknown")).toBe("unknown");
    for (const t of [en, es])
      expect(t.crew.refusal.sign_in).toBe(t.today.nothingLoaded.signIn);
  });

  // The failure: "That did not go through", of a name or an email the server had taken.
  it("says of a write no answer came to that nobody could tell, on Me as on the crew's tabs", () => {
    for (const t of [en, es]) {
      expect(t.me.saveFailed).toBe(t.crew.refusal.unknown);
      expect(t.addEmail.refused.failed).toBe(t.crew.refusal.unknown);
    }
  });

  it("names what the server answered, and anything unknown as a failure", () => {
    expect(refusalOf({ result: "created" })).toBeNull();
    expect(refusalOf({ result: "moved" })).toBeNull();
    expect(refusalOf({ result: "duplicate" })).toBeNull();
    expect(
      refusalOf({ result: "rejected", code: "schedule", issues: [{ code: "overlap" }] }),
    ).toBe("schedule");
    expect(refusalOf({ result: "rejected", code: "user_inactive" })).toBe(
      "user_inactive",
    );
    expect(refusalOf({ result: "rejected", code: "job_archived" })).toBe("job_archived");
    expect(refusalOf({ result: "rejected", code: "same_job" })).toBe("same_job");
    expect(refusalOf({ result: "rejected", code: "started" })).toBe("started");
    expect(refusalOf({ result: "rejected", code: "end_required" })).toBe("failed");
    expect(refusalOf({ result: "rejected", code: "id_conflict" })).toBe("failed");
    expect(refusalOf(undefined)).toBe("failed");
  });

  it("names a person who is an admin as such", () => {
    expect(refusalOf({ result: "rejected", code: "user_admin" })).toBe("user_admin");
  });
});

describe("who may be given a shift", () => {
  it("offers active workers alone, by name: an admin is never scheduled", () => {
    const at = new Date("2026-11-16T09:00:00-05:00");
    expect(
      schedulable([
        { id: "w2", name: "Zoe", role: "worker", deactivatedAt: null },
        { id: "a1", name: "Dana", role: "admin", deactivatedAt: null },
        { id: "w1", name: "Ana", role: "worker", deactivatedAt: null },
        { id: "w3", name: "Bo", role: "worker", deactivatedAt: at },
      ]),
    ).toEqual([
      { id: "w1", name: "Ana" },
      { id: "w2", name: "Zoe" },
    ]);
  });
});

// A stand-in for the two writes, as the server keeps them (packages/api shifts/write.ts and
// move.ts): an id it has is `duplicate` when the contents match and `id_conflict` when they
// do not; a new id is judged against what is already written.
function office() {
  const byId = new Map<string, string>();
  // The job each person is on now, once moved; the shifts added, by person.
  const on = new Map<string, string>();
  const added = new Map<string, string[]>();
  return {
    create(id: string, contents: string[], person: string) {
      const key = contents.join(" ");
      const had = byId.get(id);
      if (had !== undefined) {
        return had === key
          ? { result: "duplicate" }
          : { result: "rejected", code: "id_conflict" };
      }
      // The same hours again under a new id overlap the shift the first send wrote.
      if ((added.get(person) ?? []).includes(contents.slice(1).join(" "))) {
        return { result: "rejected", code: "schedule", issues: [{ code: "overlap" }] };
      }
      byId.set(id, key);
      added.set(person, [...(added.get(person) ?? []), contents.slice(1).join(" ")]);
      return { result: "created" };
    },
    move(id: string, person: string, job: string, at: string) {
      // The end is not compared: the first send took it from the shift it ended.
      const key = [person, job, at].join(" ");
      const had = byId.get(id);
      if (had !== undefined) {
        return had === key
          ? { result: "duplicate" }
          : { result: "rejected", code: "id_conflict" };
      }
      if (on.get(person) === job) return { result: "rejected", code: "same_job" };
      byId.set(id, key);
      on.set(person, job);
      return { result: "moved" };
    },
  };
}

describe("a write from Crew's sheets, tried again", () => {
  let n = 0;
  const mint = () => `01900000-0000-7000-8000-${String((n += 1)).padStart(12, "0")}`;

  it("reads a move whose answer was lost, tried again a minute later, as done", () => {
    const server = office();
    // The id is minted when the sheet opens.
    const held = heldWrite(mint());
    const first = nextSend(held, ["ana", "elm", "15:30"], "09:02", mint);
    // The server writes it; the answer never arrives.
    server.move(first.id, "ana", "elm", first.at);
    const again = nextSend(first, ["ana", "elm", "15:30"], "09:03", mint);
    expect(again).toMatchObject({ id: first.id, at: "09:02" });
    expect(refusalOf(server.move(again.id, "ana", "elm", again.at))).toBeNull();
  });

  it("reads an added shift whose answer was lost, tried again, as done", () => {
    const server = office();
    const form = ["ana", "elm", "07:00", "15:30"];
    const first = nextSend(heldWrite(mint()), form, "06:40", mint);
    server.create(first.id, form, "ana");
    const again = nextSend(first, form, "06:41", mint);
    expect(again.id).toBe(first.id);
    expect(refusalOf(server.create(again.id, form, "ana"))).toBeNull();
  });

  it("is a new write, with a new id and the minute of its own send, once the form changed", () => {
    const first = nextSend(heldWrite(mint()), ["ana", "elm", "15:30"], "09:02", mint);
    const changed = nextSend(first, ["ana", "oak", "15:30"], "09:05", mint);
    expect(changed.id).not.toBe(first.id);
    expect(changed.at).toBe("09:05");
    // The sheet opened again for a fresh write holds a fresh id.
    expect(heldWrite(mint()).id).not.toBe(first.id);
  });
});

describe("a write the server refused", () => {
  it("is tried again as a new write, at its own minute; a lost answer keeps the held one", () => {
    let n = 0;
    const mint = () => `id-${++n}`;
    const form = ["person", "job", "16:00"];
    const first = nextSend(heldWrite(mint()), form, "09:00", mint);
    // Answered with a refusal: the next try is a new write, read at its own minute.
    const fresh = nextSend(answered(first, true, mint), form, "09:05", mint);
    expect(fresh.id).not.toBe(first.id);
    expect(fresh.at).toBe("09:05");
    // No answer came: the same write, its id and its first minute.
    const again = nextSend(answered(first, false, mint), form, "09:05", mint);
    expect(again).toEqual(first);
  });
});

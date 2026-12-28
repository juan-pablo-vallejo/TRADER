// The Weekly Schedule screen's own arithmetic: the week a day is in, the rows by employee and by jobsite, the overlaps a
// change would make, and a refusal in words. The rules are the server's and are tested there
// (api eligibility.test.ts); here only what the screen does with them.
import { addDays, mondayOf } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { formatters } from "../src/app/format";
import { en } from "../src/app/i18n/en";
import {
  byEmployee,
  byJobsite,
  copiesIn,
  copyGroups,
  correctHref,
  daysText,
  dayText,
  hoursOf,
  inDay,
  issueText,
  nowIn,
  offeredShift,
  offeredTimes,
  overlapsWith,
  peopleOn,
  personWeek,
  refusalText,
  SCHEDULE_FILTERS,
  scheduleOf,
  undoOfAdd,
  unlocatedIn,
  weekFilter,
  type Refusal,
  type WeekShift,
} from "../src/app/(office)/schedule/schedule-view";

// The English words: what the sentences below are held to.
const S = en.schedule;
const F = formatters("en", en);
const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ana = { id: id(1), name: "Ana", active: true, role: "worker" as const };
const tom = { id: id(2), name: "Tom", active: true, role: "worker" as const };
const kitchen = { id: id(11), name: "Kitchen", status: "open" as const, located: true };
const porch = { id: id(12), name: "Porch", status: "open" as const, located: true };

const shift = (
  n: number,
  worker: WeekShift["worker"],
  job: WeekShift["job"],
  workDate: string,
  expectedStart: string,
  expectedEnd: string,
  over: Partial<WeekShift> = {},
): WeekShift => ({
  id: id(100 + n),
  workDate,
  expectedStart,
  expectedEnd,
  worker,
  job,
  mayClockIn: true,
  blockedBy: null,
  locked: false,
  copyId: null,
  ...over,
});

const MON = "2026-11-09";
const label = (shiftId: string) => `shift ${shiftId.slice(-3)}`;

describe("mondayOf", () => {
  it("answers the Monday of the week a day is in, Sunday included", () => {
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(mondayOf("2026-11-12")).toBe("2026-11-09");
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    // Across a month and a year.
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
});

describe("the week's rows", () => {
  const shifts = [
    shift(1, tom, kitchen, MON, "12:00", "17:00"),
    shift(2, ana, porch, MON, "13:00", "17:00"),
    shift(3, ana, kitchen, MON, "07:00", "12:00"),
    shift(4, ana, kitchen, "2026-11-10", "07:00", "15:30"),
  ];

  it("by employee: in name order, a day's shifts by start, and the unscheduled beneath", () => {
    const gone = { id: id(3), name: "Bea", active: false, role: "worker" as const };
    const idle = { id: id(4), name: "Cal", active: true, role: "worker" as const };
    const rows = byEmployee(shifts, [tom, ana, gone, idle]);
    // A deactivated person with no shift is not offered a row.
    expect(rows.map((r) => r.name)).toEqual(["Ana", "Cal", "Tom"]);
    expect(rows[0]!.days.get(MON)!.map((s) => s.expectedStart)).toEqual([
      "07:00",
      "13:00",
    ]);
    expect(rows[1]!.days.size).toBe(0);
  });

  it("by employee: an admin is offered no row, and one with a shift left from before none to add to", () => {
    const dana = { id: id(5), name: "Dana", active: true, role: "admin" as const };
    const eli = { id: id(6), name: "Eli", active: true, role: "admin" as const };
    const rows = byEmployee(
      [...shifts, shift(9, eli, kitchen, MON, "07:00", "11:00")],
      [tom, ana, dana, eli],
    );
    expect(rows.map((r) => [r.name, r.active])).toEqual([
      ["Ana", true],
      ["Eli", false],
      ["Tom", true],
    ]);
  });

  it("by employee: a deactivated person's row is offered no new shift", () => {
    const gone = { id: id(3), name: "Bea", active: false, role: "worker" as const };
    const rows = byEmployee(
      [...shifts, shift(9, gone, kitchen, MON, "07:00", "11:00")],
      [tom, ana, gone],
    );
    expect(rows.map((r) => [r.name, r.active])).toEqual([
      ["Ana", true],
      ["Bea", false],
      ["Tom", true],
    ]);
  });

  it("name each job with no location once, by name, and mark its row", () => {
    const attic = { ...porch, id: id(13), name: "Attic", located: false };
    const bare = [
      ...shifts,
      shift(7, tom, { ...kitchen, located: false }, MON, "07:00", "11:00"),
      shift(8, ana, attic, MON, "12:00", "15:00"),
      shift(9, tom, attic, MON, "12:00", "15:00"),
    ];
    expect(unlocatedIn(bare).map((job) => job.name)).toEqual(["Attic", "Kitchen"]);
    expect(byJobsite(bare).map((r) => [r.name, r.located])).toEqual([
      ["Attic", false],
      ["Kitchen", false],
      ["Porch", true],
    ]);
    expect(unlocatedIn(shifts)).toEqual([]);
  });

  it("by jobsite: each with its shifts and the people it has each day", () => {
    const rows = byJobsite(shifts);
    expect(rows.map((r) => r.name)).toEqual(["Kitchen", "Porch"]);
    expect(peopleOn(rows[0]!, MON)).toBe(2);
    expect(peopleOn(rows[0]!, "2026-11-10")).toBe(1);
    expect(peopleOn(rows[1]!, "2026-11-11")).toBe(0);
    // One person twice on a jobsite in a day is one person.
    const twice = byJobsite([
      shift(5, ana, kitchen, MON, "07:00", "11:00"),
      shift(6, ana, kitchen, MON, "12:00", "15:00"),
    ]);
    expect(peopleOn(twice[0]!, MON)).toBe(1);
  });

  it("of one day: who has a shift, then who has none, each still by name", () => {
    const eve = { id: id(3), name: "Eve", active: true, role: "worker" as const };
    const rows = byEmployee(
      [shift(7, tom, porch, MON, "07:00", "15:30")],
      [ana, eve, tom],
    );
    const names = (day: string) => {
      const { on, off } = inDay(rows, day);
      return [on.map((r) => r.name), off.map((r) => r.name)];
    };
    expect(names(MON)).toEqual([["Tom"], ["Ana", "Eve"]]);
    expect(names("2026-11-10")).toEqual([[], ["Ana", "Eve", "Tom"]]);
  });
});

describe("overlapsWith", () => {
  const morning = shift(1, ana, kitchen, MON, "07:00", "12:00");
  const late = shift(2, ana, porch, MON, "13:00", "17:00");

  it("names each shift a change would overlap and the time they would share", () => {
    const moved = { id: late.id, start: "10:00", end: "14:00" };
    expect(overlapsWith(moved, [morning, late])).toEqual([
      { other: morning, start: "10:00", end: "12:00" },
    ]);
  });

  it("does not count shifts that only touch, nor the shift itself", () => {
    expect(
      overlapsWith({ id: id(999), start: "12:00", end: "13:00" }, [morning, late]),
    ).toEqual([]);
    expect(
      overlapsWith({ id: morning.id, start: "07:00", end: "12:00" }, [morning]),
    ).toEqual([]);
  });
});

describe("a refusal in words", () => {
  it("names the shifts and the hours of each issue", () => {
    expect(
      issueText(
        S,
        {
          code: "overlap",
          shiftIds: [id(101), id(102)],
          start: "12:00",
          end: "15:30",
        },
        label,
        F,
      ),
    ).toBe("shift 101 and shift 102 overlap during 12:00–\u20603:30\u00a0PM.");
    expect(
      issueText(S, { code: "duplicate_shift", shiftIds: [id(101), id(102)] }, label, F),
    ).toBe("That shift already exists.");
  });

  it("names the shift being saved first, whichever of the two the server names first", () => {
    const named = (own: number) => (shiftId: string) =>
      shiftId === id(own) ? S.thisShift : S.anotherShift;
    const overlap = {
      code: "overlap",
      shiftIds: [id(101), id(102)],
      start: "12:00",
      end: "15:30",
    } as const;
    const said = "This shift and another shift overlap during 12:00–\u20603:30\u00a0PM.";
    expect(
      issueText(S, { ...overlap, shiftIds: [id(101), id(102)] }, named(101), F),
    ).toBe(said);
    expect(
      issueText(S, { ...overlap, shiftIds: [id(101), id(102)] }, named(102), F),
    ).toBe(said);
  });

  it("says what came of taking back an add: done, the server's own reason, or that it could not be told", () => {
    const gone = { status: "fulfilled", value: { result: "removed" } } as const;
    const refused = {
      status: "fulfilled",
      value: { result: "rejected", code: "started", shiftId: id(101) },
    } as const;
    const lost = { status: "rejected", reason: new Error("dropped") } as const;
    const came = (answers: Parameters<typeof undoOfAdd>[0]) =>
      undoOfAdd(answers, en, label, F);
    const done = { outcome: "done", text: "Undone: nothing was added." };
    expect(came([gone, gone])).toEqual(done);
    // The shift already gone is what was asked.
    expect(came([{ status: "fulfilled", value: { result: "unchanged" } }, gone])).toEqual(
      done,
    );
    for (const answers of [
      [gone, refused],
      [lost, refused],
    ]) {
      const { outcome, text } = came(answers);
      expect(outcome).toBe("refused");
      expect(text).toContain("It could not be undone. Someone has already clocked in");
    }
    expect(came([gone, lost])).toEqual({ outcome: "failed", text: S.unknownOutcome });
  });

  it("says each refusal a write can answer", () => {
    expect(refusalText(S, { code: "locked" }, label, F)).toContain(
      "Correct its hours in Hours",
    );
    expect(refusalText(S, { code: "started", shiftId: id(101) }, label, F)).toContain(
      "already clocked in on shift 101",
    );
    expect(refusalText(S, { code: "user_inactive" }, label, F)).toBe(
      "That person is deactivated.",
    );
    expect(refusalText(S, { code: "job_archived" }, label, F)).toBe(
      "That job is archived.",
    );
    expect(refusalText(S, { code: "user_admin" }, label, F)).toBe(
      "That person is an admin, and an admin has no shifts.",
    );
    // Changed since, with what is stored now; or no longer there, with nothing.
    const stored = shift(1, ana, kitchen, "2026-11-16", "07:00", "15:30");
    expect(refusalText(S, { code: "stale", stored }, label, F)).toBe(
      "This shift was changed on another screen.",
    );
    expect(refusalText(S, { code: "stale" }, label, F)).toBe(
      "This shift was removed on another screen.",
    );
    expect(
      refusalText(
        S,
        {
          code: "schedule",
          issues: [
            { code: "duplicate_shift", shiftIds: [id(101), id(102)] },
            {
              code: "overlap",
              shiftIds: [id(101), id(102)],
              start: "12:00",
              end: "15:30",
            },
          ],
        },
        label,
        F,
      ),
    ).toBe(
      "That shift already exists. shift 101 and shift 102 overlap during 12:00–\u20603:30\u00a0PM.",
    );
  });

  // The failure: the note over the form kept hours whole, and the message after a refused
  // Undo broke them after the dash.
  it("keeps all the hours it says whole, a shift's own and those two of them share", () => {
    const early = shift(1, ana, kitchen, MON, "07:00", "11:30");
    const late = shift(2, ana, porch, MON, "10:00", "15:30");
    const named = (shiftId: string) => {
      const of = shiftId === early.id ? early : late;
      return `${of.job.name} ${hoursOf(of, F)}`;
    };
    const refused = {
      code: "schedule",
      issues: [
        {
          code: "overlap",
          shiftIds: [early.id, late.id],
          start: "10:00",
          end: "11:30",
        },
      ],
    } satisfies Refusal;
    const said =
      "Kitchen 7:00–\u206011:30\u00a0AM and Porch 10:00\u00a0AM–\u20603:30\u00a0PM overlap during 10:00–\u206011:30\u00a0AM.";
    expect(refusalText(S, refused, named, F)).toBe(said);
    expect(
      undoOfAdd(
        [{ status: "fulfilled", value: { result: "rejected", ...refused } }],
        en,
        named,
        F,
      ).text,
    ).toBe(S.notUndone(said));
    expect(refusalText(S, { code: "started", shiftId: late.id }, named, F)).toContain(
      "Porch 10:00\u00a0AM–\u20603:30\u00a0PM",
    );
  });
});

describe("a day as a note says it", () => {
  const week = (from: string) => ({
    days: Array.from({ length: 7 }, (_, i) => addDays(from, i)),
  });
  // A day's spaces are ones a line does not break at; read here as plain spaces.
  const said = (day: string, from: string) =>
    dayText(day, week(from), F).replace(/\s/g, " ");

  it("has its weekday, and its year where no day on screen is of that year", () => {
    expect(said("2026-12-22", "2026-12-21")).toBe("Tue, Dec 22");
    expect(said("2026-12-29", "2026-12-21")).toBe("Tue, Dec 29");
    expect(said("2027-01-05", "2026-12-21")).toBe("Jan 5, 2027");
    // A slip in the year shows.
    expect(said("2062-12-29", "2026-12-21")).toBe("Dec 29, 2062");
    // The week the year turns in shows days of both.
    expect(said("2027-01-01", "2026-12-28")).toBe("Fri, Jan 1");
  });
});

describe("Correct in Hours, on a started shift", () => {
  it("opens the shift's own week, on its person's day", () => {
    const started = shift(1, ana, kitchen, "2026-11-15", "07:00", "15:30", {
      locked: true,
    });
    expect(correctHref(started)).toBe(
      `/hours?range=dates&from=2026-11-09&to=2026-11-15&who=${ana.id}&day=2026-11-15`,
    );
  });
});

describe("a copy, as its panel lists it", () => {
  const offer = (
    n: number,
    worker: typeof ana,
    job: typeof kitchen,
    workDate: string,
    expectedStart: string,
    expectedEnd: string,
  ) => ({
    sourceId: id(500 + n),
    worker: { id: worker.id, name: worker.name },
    job: { id: job.id, name: job.name },
    workDate,
    expectedStart,
    expectedEnd,
  });
  const [mon, tue, wed] = [0, 1, 2].map((n) => addDays(MON, n)) as [
    string,
    string,
    string,
  ];

  it("has each person once, by name, and a job once for all its days at the same hours", () => {
    const groups = copyGroups([
      offer(1, tom, porch, tue, "07:00", "15:30"),
      offer(2, ana, kitchen, tue, "07:00", "15:30"),
      offer(3, ana, kitchen, mon, "07:00", "15:30"),
      offer(4, ana, porch, wed, "07:00", "15:30"),
    ]);
    expect(groups.map(({ person, jobs }) => [person.name, jobs.length])).toEqual([
      ["Ana", 2],
      ["Tom", 1],
    ]);
    expect(groups[0]!.jobs.map(({ name, days }) => [name, days])).toEqual([
      ["Kitchen", [mon, tue]],
      ["Porch", [wed]],
    ]);
  });

  it("keeps two hours of one person on one job apart, and every shift counted", () => {
    const offers = [
      offer(1, ana, kitchen, mon, "13:00", "17:00"),
      offer(2, ana, kitchen, mon, "07:00", "11:30"),
      offer(3, ana, kitchen, tue, "07:00", "11:30"),
    ];
    const [group] = copyGroups(offers);
    expect(group!.jobs.map((job) => [job.expectedStart, job.days])).toEqual([
      ["07:00", [mon, tue]],
      ["13:00", [mon]],
    ]);
    expect(group!.jobs.flatMap((job) => job.days)).toHaveLength(offers.length);
  });

  it("keeps shifts left out for different reasons apart", () => {
    const [group] = copyGroups([
      { ...offer(1, ana, kitchen, mon, "07:00", "11:30"), reason: "duplicate" },
      { ...offer(2, ana, kitchen, tue, "07:00", "11:30"), reason: "overlap" },
    ]);
    expect(group!.jobs.map((job) => [job.reason, job.days])).toEqual([
      ["duplicate", [mon]],
      ["overlap", [tue]],
    ]);
  });

  it("names its days: three or fewer one by one, a longer run by its ends", () => {
    const said = (...days: number[]) =>
      daysText(
        days.map((n) => addDays(MON, n)),
        F,
      );
    expect(said(0)).toBe("Mon");
    expect(said(0, 1, 2)).toBe("Mon, Tue, Wed");
    expect(said(0, 1, 2, 3, 4)).toBe("Mon\u00a0– Fri");
    expect(said(0, 1, 2, 4)).toBe("Mon\u00a0– Wed, Fri");
    expect(said(0, 1, 3, 4)).toBe("Mon, Tue, Thu, Fri");
  });
});

describe("copiesIn", () => {
  it("counts each copy's shifts in the week and whether a clock-in locked any", () => {
    const a = id(900);
    const b = id(901);
    expect(
      copiesIn([
        shift(1, ana, kitchen, MON, "07:00", "12:00", { copyId: a }),
        shift(2, ana, kitchen, "2026-11-10", "07:00", "12:00", {
          copyId: a,
          locked: true,
        }),
        shift(3, tom, porch, MON, "07:00", "12:00", { copyId: b }),
        shift(4, tom, porch, "2026-11-11", "07:00", "12:00"),
      ]),
    ).toEqual([
      { copyId: a, count: 2, locked: true },
      { copyId: b, count: 1, locked: false },
    ]);
  });
});

describe("the time now on the company's clock", () => {
  it("is the zone's day and minute, whatever zone the browser is in", () => {
    const at = new Date("2026-11-17T04:30:00Z");
    // 23:30 on the 16th in New York, already the 17th in UTC.
    expect(nowIn("America/New_York", at)).toEqual({ day: "2026-11-16", minute: "23:30" });
    expect(nowIn("UTC", at)).toEqual({ day: "2026-11-17", minute: "04:30" });
  });
});

describe("the hours a new shift opens with", () => {
  const now = (minute: string) => ({ day: "2026-11-16", minute });

  it("is the usual day for any other day, and for today before the usual start", () => {
    expect(offeredTimes("2026-11-17", now("10:20"))).toEqual({
      start: "07:00",
      end: "15:30",
    });
    expect(offeredTimes("", now("10:20"))).toEqual({ start: "07:00", end: "15:30" });
    expect(offeredTimes("2026-11-16", now("06:10"))).toEqual({
      start: "07:00",
      end: "15:30",
    });
  });

  it("starts today's from the next quarter hour, to the usual end or two hours on", () => {
    expect(offeredTimes("2026-11-16", now("10:20"))).toEqual({
      start: "10:30",
      end: "15:30",
    });
    expect(offeredTimes("2026-11-16", now("10:30"))).toEqual({
      start: "10:30",
      end: "15:30",
    });
    expect(offeredTimes("2026-11-16", now("15:40"))).toEqual({
      start: "15:45",
      end: "17:45",
    });
    // Never past the day, and the end always after the start.
    expect(offeredTimes("2026-11-16", now("22:50"))).toEqual({
      start: "23:00",
      end: "23:59",
    });
    expect(offeredTimes("2026-11-16", now("23:58"))).toEqual({
      start: "23:45",
      end: "23:59",
    });
  });
});

describe("a person's week, beside the form", () => {
  it("is their shifts alone, day by day, each day in time order", () => {
    const days = Array.from({ length: 7 }, (_, n) =>
      new Date(Date.parse(`${MON}T00:00:00Z`) + n * 86_400_000)
        .toISOString()
        .slice(0, 10),
    );
    const week = {
      weekStart: MON,
      timezone: "America/New_York",
      days,
      shifts: [
        shift(1, ana, porch, MON, "12:00", "15:30"),
        shift(2, tom, kitchen, MON, "07:00", "15:30"),
        shift(3, ana, kitchen, MON, "07:00", "11:30"),
        shift(4, ana, kitchen, "2026-11-11", "07:00", "15:30", { locked: true }),
      ],
    };
    const theirs = personWeek(week, ana.id);
    expect(theirs.map((d) => d.day)).toEqual(days);
    expect(
      theirs
        .filter((d) => d.shifts.length > 0)
        .map((d) => [d.day, d.shifts.map((x) => `${x.job.name} ${x.expectedStart}`)]),
    ).toEqual([
      [MON, ["Kitchen 07:00", "Porch 12:00"]],
      ["2026-11-11", ["Kitchen 07:00"]],
    ]);
    expect(personWeek(week, id(99)).every((d) => d.shifts.length === 0)).toBe(true);
  });
});

describe("the schedule's place in the address", () => {
  const today = "2026-11-25"; // a Wednesday

  it("opens on this week, by employee, today chosen, when the address says nothing", () => {
    expect(scheduleOf(SCHEDULE_FILTERS, today)).toEqual({
      weekStart: "2026-11-23",
      selected: "2026-11-25",
      view: "employee",
      only: "",
    });
  });

  it("keeps the week, the day, the view and the person it names", () => {
    const filters = {
      ...SCHEDULE_FILTERS,
      week: "2026-11-30",
      day: "2026-12-02",
      view: "jobsite",
      who: "p1",
    };
    expect(scheduleOf(filters, today)).toEqual({
      weekStart: "2026-11-30",
      selected: "2026-12-02",
      view: "jobsite",
      only: "p1",
    });
  });

  it("chooses another week's Monday when it names no day in it", () => {
    const filters = { ...SCHEDULE_FILTERS, week: "2026-11-30" };
    expect(scheduleOf(filters, today).selected).toBe("2026-11-30");
  });

  it("reads a week that is no Monday, or no date, as this week", () => {
    for (const week of ["2026-12-01", "next", "2026-13-40"]) {
      expect(scheduleOf({ ...SCHEDULE_FILTERS, week }, today).weekStart).toBe(
        "2026-11-23",
      );
    }
  });

  it("reads a day outside the week as the week's own default", () => {
    const filters = { ...SCHEDULE_FILTERS, day: "2026-12-09" };
    expect(scheduleOf(filters, today).selected).toBe("2026-11-25");
  });

  it("writes this week as nothing, so the plain address is the plain screen", () => {
    expect(weekFilter("2026-11-23", today)).toBe("");
    expect(weekFilter("2026-11-30", today)).toBe("2026-11-30");
  });
});

describe("what a new shift opens with", () => {
  const now = (minute: string) => ({ day: "2026-11-16", minute });
  const week = {
    shifts: [
      shift(1, ana, kitchen, "2026-11-16", "06:00", "14:00"),
      shift(2, ana, porch, "2026-11-17", "08:00", "16:30"),
      shift(3, tom, kitchen, "2026-11-18", "07:00", "15:30"),
    ],
  };
  const jobs = [kitchen, porch];

  it("is the person's last job and hours, from the weeks loaded", () => {
    expect(offeredShift([week], ana.id, jobs, "2026-11-19", now("10:20"))).toEqual({
      jobId: porch.id,
      start: "08:00",
      end: "16:30",
      filled: true,
    });
  });

  it("today, once that start has passed, starts from now and keeps their usual end", () => {
    expect(offeredShift([week], ana.id, jobs, "2026-11-16", now("10:20"))).toEqual({
      jobId: porch.id,
      start: "10:30",
      end: "16:30",
      filled: true,
    });
  });

  it("offers no job that can no longer be chosen, and still their hours", () => {
    expect(offeredShift([week], ana.id, [kitchen], "2026-11-19", now("10:20"))).toEqual({
      jobId: null,
      start: "08:00",
      end: "16:30",
      filled: true,
    });
  });

  it("is the usual day and no job for a person with no shift loaded, and for nobody chosen", () => {
    const usual = { jobId: null, start: "07:00", end: "15:30", filled: false };
    expect(offeredShift([], ana.id, jobs, "2026-11-19", now("10:20"))).toEqual(usual);
    expect(offeredShift([week], "", jobs, "2026-11-19", now("10:20"))).toEqual(usual);
  });
});

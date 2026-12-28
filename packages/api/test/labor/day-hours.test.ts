// Hours aggregation: labor.hours, the office's read of the hours
// that count per worker, job and work date, through the application's router under the
// runtime role in rolled-back transactions. Fixtures are written by the owner; the replayed
// pushes go through the push's own writer.
import { companies, entries, users } from "@trader/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Db } from "@trader/db";

import type { Tx } from "../../src/core/context";
import { pushLaborEvent, type LaborRecord } from "../../src/sync/labor";
import { measureSkew } from "../../src/sync/flags";
import {
  appCallerIn,
  asTenant,
  becomeApp,
  boundIn,
  workDayIn,
  eventIn,
  outcome,
  ownerDb,
  rolledBack,
  uuidv7,
  type WorkDay,
} from "../helpers";

let owner: Db;
beforeAll(() => {
  owner = ownerDb();
});
afterAll(async () => {
  await owner.$client.end();
});

const DAY = "2026-10-05";
// 5 October in New York is UTC−4: 12:00Z is 08:00 there.
const T = (hhmm: string, day = DAY) => `${day}T${hhmm}:00.000Z`;
const WEEK = { from: "2026-10-05", to: "2026-10-11" };

type Filter = {
  from?: string;
  to?: string;
  workerId?: string;
  jobId?: string;
  flagged?: boolean;
};
const hours = (tx: Tx, who: unknown, filter: Filter = {}) =>
  appCallerIn(tx, who).labor.hours({ ...WEEK, ...filter });

async function office(tx: Tx) {
  const d = await workDayIn(tx);
  const admin = await boundIn(tx, d.companyId, "admin");
  return { d, admin };
}

async function shift(
  tx: Tx,
  d: WorkDay,
  worker: string,
  start: string,
  end: string,
  job = d.J,
) {
  const started = await eventIn(tx, d, { worker, job, type: "started", client: start });
  const ended = await eventIn(tx, d, { worker, job, type: "ended", client: end });
  return { started, ended };
}

// Back to the owner for fixtures and reads past RLS.
async function asOwner<T>(tx: Tx, body: () => Promise<T>) {
  await tx.execute(sql`reset role`);
  await tx.execute(sql`select set_config('app.company_id', '', true)`);
  const result = await body();
  await becomeApp(tx);
  return result;
}

const figures = (answer: Awaited<ReturnType<typeof hours>>) =>
  answer.cells.map((c) => [c.worker.id, c.job.id, c.workDate, c.hundredths]);

describe("labor.hours", () => {
  it("is the office's alone, and of the caller's company alone", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      const other = await workDayIn(tx);
      await shift(tx, d, d.w1, T("12:00"), T("16:00"));
      await shift(tx, other, other.w1, T("12:00"), T("20:00"));
      const worker = await boundIn(tx, d.companyId, "worker");
      await becomeApp(tx);

      for (const who of [worker.who, d.who]) {
        expect(await outcome(hours(tx, who))).toBe("FORBIDDEN");
      }
      expect(await outcome(hours(tx, null))).toBe("UNAUTHORIZED");
      // Another company's person or job, and nobody's at all, are the same answer.
      for (const workerId of [other.w1, crypto.randomUUID()]) {
        expect(await outcome(hours(tx, admin.who, { workerId }))).toBe("FORBIDDEN");
      }
      for (const jobId of [other.J, crypto.randomUUID()]) {
        expect(await outcome(hours(tx, admin.who, { jobId }))).toBe("FORBIDDEN");
      }
      const mine = await hours(tx, admin.who);
      expect(figures(mine)).toEqual([[d.w1, d.J, DAY, 400]]);
      expect(JSON.stringify(mine)).not.toContain(other.w1);
      expect(mine.timezone).toBe("America/New_York");
    });
  });

  it("rounds three sessions of 20 min 10 s once, on their sum, and names who and where", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      for (const hhmm of ["12:00", "13:00", "14:00"]) {
        const start = new Date(T(hhmm));
        const end = new Date(start.getTime() + 20 * 60_000 + 10_000);
        await shift(tx, d, d.w1, start.toISOString(), end.toISOString());
      }
      await becomeApp(tx);
      expect((await hours(tx, admin.who)).cells).toEqual([
        {
          worker: { id: d.w1, name: "w1" },
          job: { id: d.J, name: "J" },
          workDate: DAY,
          hundredths: 101,
          openSessions: 0,
          flaggedEntries: 0,
          askingEntries: 0,
          flags: [],
        },
      ]);
    });
  });

  it("keeps the work dates in the range, both ends included, and refuses a long or backward one", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      for (const day of ["2026-10-04", "2026-10-05", "2026-10-11", "2026-10-12"]) {
        await shift(tx, d, d.w1, T("12:00", day), T("13:00", day));
      }
      await becomeApp(tx);
      expect(figures(await hours(tx, admin.who)).map((f) => f[2])).toEqual([
        "2026-10-05",
        "2026-10-11",
      ]);
      expect(
        figures(await hours(tx, admin.who, { from: "2026-10-04", to: "2026-11-03" })),
      ).toHaveLength(4);
      expect(
        await outcome(hours(tx, admin.who, { from: "2026-10-04", to: "2026-11-04" })),
      ).toBe("BAD_REQUEST");
      expect(
        await outcome(hours(tx, admin.who, { from: "2026-10-06", to: "2026-10-05" })),
      ).toBe("BAD_REQUEST");
    });
  });

  it("gives a session to the day it started in the company's zone", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      // 22:00 on the 5th to 02:00 on the 6th in New York; 11:00 to 15:00 on the 6th in Tokyo.
      await shift(tx, d, d.w1, T("02:00", "2026-10-06"), T("06:00", "2026-10-06"));
      // 16:00 on the 4th in New York; 05:00 on the 5th in Tokyo.
      await shift(tx, d, d.w2, T("20:00", "2026-10-04"), T("21:00", "2026-10-04"));
      await becomeApp(tx);
      expect(figures(await hours(tx, admin.who))).toEqual([
        [d.w1, d.J, "2026-10-05", 400],
      ]);
      // A one-day range still finds a session recorded on the next day, UTC.
      expect(figures(await hours(tx, admin.who, { from: DAY, to: DAY }))).toEqual([
        [d.w1, d.J, "2026-10-05", 400],
      ]);
      expect(
        figures(await hours(tx, admin.who, { from: "2026-10-06", to: "2026-10-06" })),
      ).toEqual([]);

      await asOwner(tx, () =>
        tx
          .update(companies)
          .set({ timezone: "Asia/Tokyo" })
          .where(eq(companies.id, d.companyId)),
      );
      const tokyo = await hours(tx, admin.who, { from: "2026-10-06", to: "2026-10-06" });
      expect(tokyo.timezone).toBe("Asia/Tokyo");
      expect(figures(tokyo)).toEqual([[d.w1, d.J, "2026-10-06", 400]]);
      // And one recorded on the day before, UTC.
      expect(figures(await hours(tx, admin.who, { from: DAY, to: DAY }))).toEqual([
        [d.w2, d.J, "2026-10-05", 100],
      ]);
    });
  });

  it("answers one cell per worker, job and day, narrowed by person or job", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      await shift(tx, d, d.w1, T("12:00"), T("14:00"));
      await shift(tx, d, d.w1, T("14:30"), T("18:00"), d.K);
      await shift(tx, d, d.w2, T("12:00"), T("20:00"));
      await shift(tx, d, d.w2, T("12:00", "2026-10-06"), T("13:15", "2026-10-06"));
      await becomeApp(tx);

      // Within a day, by worker id, then job id.
      const byIds = (a: (string | number)[], b: (string | number)[]) =>
        (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0) || (a[1]! < b[1]! ? -1 : 1);
      const on5th = [
        [d.w1, d.J, DAY, 200],
        [d.w1, d.K, DAY, 350],
        [d.w2, d.J, DAY, 800],
      ].sort(byIds);
      expect(figures(await hours(tx, admin.who))).toEqual([
        ...on5th,
        [d.w2, d.J, "2026-10-06", 125],
      ]);

      expect(figures(await hours(tx, admin.who, { workerId: d.w1 }))).toEqual(
        on5th.filter((f) => f[0] === d.w1),
      );
      expect(figures(await hours(tx, admin.who, { jobId: d.K }))).toEqual([
        [d.w1, d.K, DAY, 350],
      ]);
      expect(figures(await hours(tx, admin.who, { workerId: d.w2, jobId: d.K }))).toEqual(
        [],
      );
    });
  });

  it("sums the cells per worker and for the whole answer, and rounds nothing again", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      // w1: 2.00 h on J and 3.50 h on K on the 5th. w2: 8.00 h on the 5th and 1.25 h on the
      // 6th, then a flagged session of 2.00 h that counts like any, and one still open.
      await shift(tx, d, d.w1, T("12:00"), T("14:00"));
      await shift(tx, d, d.w1, T("14:30"), T("18:00"), d.K);
      await shift(tx, d, d.w2, T("12:00"), T("20:00"));
      await shift(tx, d, d.w2, T("12:00", "2026-10-06"), T("13:15", "2026-10-06"));
      for (const [type, client] of [
        ["started", T("14:00", "2026-10-06")],
        ["ended", T("16:00", "2026-10-06")],
      ] as const) {
        await eventIn(tx, d, {
          worker: d.w2,
          job: d.J,
          type,
          client,
          flags: ["offline"],
        });
      }
      await eventIn(tx, d, {
        worker: d.w2,
        job: d.J,
        type: "started",
        client: T("12:00", "2026-10-08"),
      });
      await becomeApp(tx);

      const all = await hours(tx, admin.who);
      const w1 = {
        hundredths: 550,
        openSessions: 0,
        flaggedEntries: 0,
        askingEntries: 0,
      };
      // The two entries captured offline on the 6th are the flagged ones; neither asks for a
      // look.
      const w2 = {
        hundredths: 1125,
        openSessions: 1,
        flaggedEntries: 2,
        askingEntries: 0,
      };
      // By name: w1 before w2.
      expect(all.workers.map(({ days: _, ...w }) => w)).toEqual([
        { worker: { id: d.w1, name: "w1" }, ...w1 },
        { worker: { id: d.w2, name: "w2" }, ...w2 },
      ]);
      expect(all.totals).toEqual({
        hundredths: 1675,
        openSessions: 1,
        flaggedEntries: 2,
        askingEntries: 0,
      });
      // A person's days: each the sum of that day's cells over every job, with the flags
      // any of them holds. The 6th is 1.25 h and 2.00 h on one job; the 8th is still open.
      expect(all.workers[1]!.days).toEqual([
        {
          workDate: DAY,
          hundredths: 800,
          openSessions: 0,
          flaggedEntries: 0,
          askingEntries: 0,
          flags: [],
        },
        {
          workDate: "2026-10-06",
          hundredths: 325,
          openSessions: 0,
          flaggedEntries: 2,
          askingEntries: 0,
          flags: ["offline"],
        },
        {
          workDate: "2026-10-08",
          hundredths: 0,
          openSessions: 1,
          flaggedEntries: 0,
          askingEntries: 0,
          flags: [],
        },
      ]);
      expect(all.cells.map((c) => [c.workDate, c.hundredths, c.flags])).toContainEqual([
        "2026-10-06",
        325,
        ["offline"],
      ]);
      // Every sum is the sum of the cells answered with it, figure by figure.
      const keys = Object.keys(w1) as (keyof typeof w1)[];
      for (const answer of [
        all,
        await hours(tx, admin.who, { workerId: d.w2 }),
        await hours(tx, admin.who, { jobId: d.K }),
        await hours(tx, admin.who, { from: "2026-10-06", to: "2026-10-06" }),
      ]) {
        for (const key of keys) {
          const of = (cells: typeof answer.cells) =>
            cells.reduce((sum, c) => sum + c[key], 0);
          expect(answer.totals[key]).toBe(of(answer.cells));
          for (const w of answer.workers) {
            const theirs = answer.cells.filter((c) => c.worker.id === w.worker.id);
            expect(w[key]).toBe(of(theirs));
            // A person's row: one figure per day, and the row adds up to the person.
            for (const day of w.days) {
              expect(day[key]).toBe(
                of(theirs.filter((c) => c.workDate === day.workDate)),
              );
            }
            expect(w.days.reduce((sum, day) => sum + day[key], 0)).toBe(w[key]);
          }
          // The closing row: one figure per day, and it adds up to the whole.
          for (const day of answer.days) {
            expect(day[key]).toBe(
              of(answer.cells.filter((c) => c.workDate === day.workDate)),
            );
          }
          expect(answer.days.reduce((sum, day) => sum + day[key], 0)).toBe(
            answer.totals[key],
          );
        }
        expect(answer.days.map((day) => day.workDate)).toEqual(
          [...new Set(answer.cells.map((c) => c.workDate))].sort(),
        );
        expect(answer.workers.map((w) => w.worker.id).sort()).toEqual(
          [...new Set(answer.cells.map((c) => c.worker.id))].sort(),
        );
      }
      // Narrowed with the cells: one person, one job.
      expect((await hours(tx, admin.who, { workerId: d.w2 })).totals).toEqual(w2);
      expect(
        (await hours(tx, admin.who, { jobId: d.K })).workers.map(
          ({ days: _, ...w }) => w,
        ),
      ).toEqual([{ worker: { id: d.w1, name: "w1" }, ...w1, hundredths: 350 }]);
      // Flagged only: the one cell an entry of which carries a flag, though it was only sent
      // later, and sums of it alone.
      const flaggedOnly = await hours(tx, admin.who, { flagged: true });
      expect(flaggedOnly.cells.map((c) => [c.workDate, c.hundredths])).toEqual([
        ["2026-10-06", 325],
      ]);
      expect(flaggedOnly.totals).toEqual({
        hundredths: 325,
        openSessions: 0,
        flaggedEntries: 2,
        askingEntries: 0,
      });
      expect(flaggedOnly.workers.map((w) => w.worker.id)).toEqual([d.w2]);
    });
  });

  it("names every active worker, with or without hours, and anyone else who has some", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      const other = await workDayIn(tx);
      const person = async (
        name: string,
        role: "worker" | "admin",
        deactivated = false,
      ) => {
        const { id } = await boundIn(tx, d.companyId, role, { deactivated });
        await tx.update(users).set({ name }).where(eq(users.id, id));
        return { id, name };
      };
      // By name as people read one: the accented beside the plain.
      const angel = await person("\u00c1ngel", "worker");
      const zoe = await person("Zoe", "worker");
      const left = await person("Bo, who left", "worker", true);
      const gone = await person("Cy, who left before", "worker", true);
      const boss = await person("Di, an admin", "admin");
      const away = await person("Ed, an admin with none", "admin");
      const rolled = { id: d.userId, name: "Rolled" };
      const [w1, w2] = [
        { id: d.w1, name: "w1" },
        { id: d.w2, name: "w2" },
      ];
      await shift(tx, d, d.w1, T("12:00"), T("16:00"));
      await shift(tx, d, left.id, T("12:00", "2026-10-06"), T("16:00", "2026-10-06"));
      await eventIn(tx, d, {
        worker: boss.id,
        job: d.J,
        type: "started",
        client: T("12:00", "2026-10-07"),
        flags: ["offline"],
      });
      await shift(tx, other, other.w1, T("12:00"), T("20:00"));
      await becomeApp(tx);

      const week = await hours(tx, admin.who);
      expect(week.people).toEqual([angel, left, boss, rolled, w1, w2, zoe]);
      // The sums are still of those who have a cell alone.
      expect(week.workers.map((w) => w.worker)).toEqual([left, boss, w1]);
      expect(JSON.stringify(week)).not.toContain(gone.id);
      expect(JSON.stringify(week)).not.toContain(away.id);
      expect(JSON.stringify(week)).not.toContain(other.w1);

      // A week nobody worked still names who could have, and nobody else.
      const blank = await hours(tx, admin.who, { from: "2026-09-07", to: "2026-09-13" });
      expect(blank.people).toEqual([angel, rolled, w1, w2, zoe]);
      expect(blank.cells).toEqual([]);

      // Narrowed to one person, that person alone: with nothing recorded, or no longer active.
      for (const one of [zoe, gone, away]) {
        const theirs = await hours(tx, admin.who, { workerId: one.id });
        expect([theirs.people, theirs.workers]).toEqual([[one], []]);
      }
      // The flagged cells alone: the same people, and the sums of who has one.
      const flagged = await hours(tx, admin.who, { flagged: true });
      expect(flagged.people).toEqual([angel, boss, rolled, w1, w2, zoe]);
      expect(flagged.workers.map((w) => w.worker)).toEqual([boss]);
    });
  });

  it("totals a rounded cell as it stands, and answers zeros for a range with nothing in it", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      // Two days of 20 min 10 s: 0.34 h each (0.336…), 0.68 h together — where the two
      // days' milliseconds, summed and rounded once more, would be 0.67 h.
      for (const day of [DAY, "2026-10-06"]) {
        const start = new Date(T("12:00", day));
        const end = new Date(start.getTime() + 20 * 60_000 + 10_000);
        await shift(tx, d, d.w1, start.toISOString(), end.toISOString());
      }
      await becomeApp(tx);
      const answer = await hours(tx, admin.who);
      expect(answer.cells.map((c) => c.hundredths)).toEqual([34, 34]);
      expect(answer.totals.hundredths).toBe(68);
      expect(answer.workers[0]?.hundredths).toBe(68);

      expect(
        await hours(tx, admin.who, { from: "2026-09-01", to: "2026-09-07" }),
      ).toEqual({
        timezone: "America/New_York",
        people: [
          { id: d.userId, name: "Rolled" },
          { id: d.w1, name: "w1" },
          { id: d.w2, name: "w2" },
        ],
        cells: [],
        workers: [],
        days: [],
        totals: {
          hundredths: 0,
          openSessions: 0,
          flaggedEntries: 0,
          askingEntries: 0,
        },
      });
    });
  });

  it("counts an admin's own hours like anyone's, and nothing of an open session", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      await shift(tx, d, admin.id, T("12:00"), T("15:00"));
      await eventIn(tx, d, {
        worker: d.w1,
        job: d.J,
        type: "started",
        client: T("12:00"),
      });
      await eventIn(tx, d, {
        worker: d.w1,
        job: d.J,
        type: "paused",
        client: T("14:00"),
      });
      await becomeApp(tx);
      const cells = (await hours(tx, admin.who)).cells;
      expect(cells.find((c) => c.worker.id === admin.id)).toMatchObject({
        hundredths: 300,
        openSessions: 0,
      });
      expect(cells.find((c) => c.worker.id === d.w1)).toMatchObject({
        hundredths: 0,
        openSessions: 1,
      });
    });
  });

  it("marks a clock-out on a break and a stretch past twelve hours, among the flagged and in no figure", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      const entry = (type: "started" | "paused" | "ended", client: string) =>
        eventIn(tx, d, { worker: d.w1, job: d.J, type, client });
      // w1: on a break from noon that nobody ended, out at 15:30.
      await entry("started", T("12:00"));
      await entry("paused", T("16:00"));
      await entry("ended", T("19:30"));
      // w2: twelve hours to the minute, and the day after a minute more.
      await shift(tx, d, d.w2, T("12:00"), T("00:00", "2026-10-06"));
      await shift(tx, d, d.w2, T("12:00", "2026-10-06"), T("00:01", "2026-10-07"));
      await becomeApp(tx);

      const all = await hours(tx, admin.who);
      const marked = all.cells.map((c) => [
        c.worker.id,
        c.workDate,
        c.hundredths,
        c.flags,
      ]);
      const w1Day = [d.w1, DAY, 400, ["ended_on_break"]];
      const w2Next = [d.w2, "2026-10-06", 1202, ["long_stretch"]];
      expect(marked).toHaveLength(3);
      expect(marked).toEqual(
        expect.arrayContaining([w1Day, [d.w2, DAY, 1200, []], w2Next]),
      );
      expect(all.totals).toEqual({
        hundredths: 400 + 1200 + 1202,
        openSessions: 0,
        flaggedEntries: 2,
        askingEntries: 2,
      });
      expect(all.workers.find((w) => w.worker.id === d.w2)!.days).toMatchObject([
        { workDate: DAY, flaggedEntries: 0, flags: [] },
        { workDate: "2026-10-06", flaggedEntries: 1, flags: ["long_stretch"] },
      ]);

      // Flagged only keeps the marked days, and leaves out the twelve hours.
      const flagged = await hours(tx, admin.who, { flagged: true });
      expect(
        flagged.cells.map((c) => [c.worker.id, c.workDate, c.hundredths, c.flags]),
      ).toEqual([w1Day, w2Next]);

      // The office adds the break's end at 12:30: the mark goes with what it was about, and
      // what is left is the added entry's own flags.
      const fixed = await appCallerIn(tx, admin.who).labor.correct({
        workerId: d.w1,
        operations: [
          {
            kind: "append",
            id: uuidv7(),
            type: "resumed",
            jobId: d.J,
            clientTimestamp: new Date(T("16:30")),
          },
        ],
      });
      expect(fixed.result).toBe("accepted");
      const after = await hours(tx, admin.who, { workerId: d.w1 });
      expect(after.cells.map((c) => [c.hundredths, c.flags])).toEqual([
        [700, ["corrected", "user_timed"]],
      ]);
    });
  });

  // The push's own writer, as w1's phone sends a day it captured with no connection.
  function offlineDay(tx: Tx, d: WorkDay) {
    const now = new Date();
    const skew = measureSkew(now, now);
    const pusher = {
      id: d.w1,
      companyId: d.companyId,
      role: "worker" as const,
      name: "w1",
      email: "w1@co.test",
      phone: null,
      signInPhone: null,
    };
    const record = (type: "started" | "ended", client: string): LaborRecord => ({
      id: uuidv7(),
      schemaVersion: 1,
      payload: {
        workerId: d.w1,
        jobId: d.J,
        type,
        clientTimestamp: new Date(client),
        location: { lat: 41.824, lng: -71.4128, accuracyM: 8 },
        timeSetByUser: false,
        capturedOffline: true,
      },
    });
    const records = [record("started", T("12:00")), record("ended", T("16:15"))];
    return async () => {
      await asTenant(tx, d.companyId);
      const results = [];
      for (const r of records) {
        results.push(await tx.transaction((sp) => pushLaborEvent(sp, pusher, r, skew)));
      }
      return results;
    };
  }

  it("counts a session captured offline as soon as it is pushed, and flags its cell", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      const acks = await offlineDay(tx, d)();
      expect(acks).toMatchObject([
        { result: "accepted", ack: { flags: ["offline"] } },
        { result: "accepted", ack: { flags: ["offline"] } },
      ]);
      // Nobody decided anything: 4 h 15 min is in the day's figure at once.
      const answer = await hours(tx, admin.who);
      expect(answer.cells).toEqual([
        {
          worker: { id: d.w1, name: "w1" },
          job: { id: d.J, name: "J" },
          workDate: DAY,
          hundredths: 425,
          openSessions: 0,
          flaggedEntries: 2,
          askingEntries: 0,
          flags: ["offline"],
        },
      ]);
      expect(answer.totals).toEqual({
        hundredths: 425,
        openSessions: 0,
        flaggedEntries: 2,
        askingEntries: 0,
      });
    });
  });

  it("answers the same after a push is replayed", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      const push = offlineDay(tx, d);
      const results = async () => (await push()).map((r) => r.result);

      expect(await results()).toEqual(["accepted", "accepted"]);
      const first = await hours(tx, admin.who);
      expect(first.cells).toMatchObject([
        { hundredths: 425, openSessions: 0, flags: ["offline"] },
      ]);
      expect(await results()).toEqual(["duplicate", "duplicate"]);
      expect(await hours(tx, admin.who)).toEqual(first);
    });
  });

  it("writes nothing and leaves every ledger row as it was", async () => {
    await rolledBack(owner, async (tx) => {
      const { d, admin } = await office(tx);
      await eventIn(tx, d, {
        worker: d.w1,
        job: d.J,
        type: "started",
        client: T("11:00"),
        flags: ["offline"],
      });
      await eventIn(tx, d, { worker: d.w1, job: d.J, type: "ended", client: T("11:20") });
      await shift(tx, d, d.w2, T("12:00"), T("12:20"));
      const state = () =>
        tx
          .select()
          .from(entries)
          .where(eq(entries.companyId, d.companyId))
          .orderBy(asc(entries.id));
      const before = await state();
      await becomeApp(tx);
      await hours(tx, admin.who);
      const after = await asOwner(tx, state);
      expect(after).toEqual(before);
      expect(before.map((e) => e.flags.length)).toEqual([1, 0, 0, 0]);
    });
  });
});

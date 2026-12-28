// How the office's Today lays out `overview.today`'s answer. Pure, and no rule of its own:
// a person's status is the shared function's (`@trader/api/contract`, crewStatus), the same
// one the phone's Crew tab names it with. This module only sorts people into the screen's
// bands and its attention rows.
import type { AppRouter } from "@trader/api";
import {
  addDays,
  attention as sharedAttention,
  compareNames,
  crewStatus,
  dayIn,
  minuteIn,
  mondayOf,
  type Attention,
} from "@trader/api/contract";
import type { inferRouterOutputs } from "@trpc/server";

export type Today = inferRouterOutputs<AppRouter>["overview"]["today"];
export type Person = Today["people"][number];

// The most rows the attention band shows before it says how many more there are.
export const ATTENTION_ROWS = 10;

// Minutes since midnight of an HH:MM wall-clock time: HH:MM text order is time order too.
const minutes = (wall: string) =>
  Number(wall.slice(0, 2)) * 60 + Number(wall.slice(3, 5));

// The minute the page is read by: now, while the company's day is still the answer's, so a
// person turns late on the minute; past midnight the answer's own, so its day, its time and
// its figures change together, with the next answer.
export function minuteOf(today: Today, now: number): string {
  const at = new Date(now);
  const zone = today.timezone;
  return minuteIn(dayIn(at, zone) === today.today ? at : today.asOf, zone);
}

// What needs attention: the shared rule (contract/crew.ts), the phone's admin Today's too.
export const attention = (today: Today, minute: string) => sharedAttention(today, minute);

// "Unit 2" before "Unit 10".
const byNumbers = new Intl.Collator("und", { numeric: true });

// The card as shown: the rows that need a person first, then the jobsites on this week's
// schedule with no location (the clock cannot find them), ten in all; how many more, and
// where they are: Hours for an open session, Jobs for a place, else the schedule.
export function attentionShown(today: Today, minute: string) {
  const all = attention(today, minute);
  const rows = all.slice(0, ATTENTION_ROWS);
  const places = [...today.unlocated]
    .sort((a, b) => byNumbers.compare(a.name, b.name))
    .slice(0, ATTENTION_ROWS - rows.length);
  const hiddenRows = all.slice(rows.length);
  const more = all.length + today.unlocated.length - rows.length - places.length;
  const moreHref = hiddenRows.some((r) => r.kind === "open")
    ? "/hours"
    : hiddenRows.length > 0
      ? "/schedule"
      : "/jobs";
  return { rows, places, more, moreHref };
}

// Someone whose clock runs: since today, or left open on the day it names.
type OnTheClock = {
  person: Person["person"];
  jobId: string;
  since: Date;
  sinceDay: string;
  paused: boolean;
};

type Bands = {
  // On the clock or on a break, by name. A clock left open on an earlier day still runs, so
  // it is one of them, whether its person has a shift today or not.
  working: OnTheClock[];
  expected: Person[];
  done: Person[];
};

// Everyone of today under the heading their status puts them. The late are under Needs
// attention and under no heading here.
export function bands(today: Today, minute: string): Bands {
  const of = (status: ReturnType<typeof crewStatus>) =>
    today.people.filter((p) => crewStatus(p, minute) === status);
  const working = new Map<string, OnTheClock>();
  for (const { person, jobId, since, sinceDay, state } of today.earlier) {
    working.set(person.id, {
      person,
      jobId,
      since,
      sinceDay,
      paused: state === "paused",
    });
  }
  for (const { person, clock } of today.people) {
    if (clock.status === "off") continue;
    const { jobId, since, sinceDay, status } = clock;
    working.set(person.id, {
      person,
      jobId,
      since,
      sinceDay,
      paused: status === "paused",
    });
  }
  return {
    working: [...working.values()].sort((a, b) =>
      compareNames(a.person.name, b.person.name),
    ),
    expected: of("expected"),
    done: of("done"),
  };
}

// The title row's four figures: how many are on the clock (a break and a clock left open on
// an earlier day included, as the list under it has them), expected and late, and what customers owe, one amount per currency and none when nothing is.
export function todayFigures(today: Today, minute: string) {
  const { working, expected } = bands(today, minute);
  return {
    working: working.length,
    expected: expected.length,
    late: attention(today, minute).filter((r) => r.kind === "late").length,
    owed: today.money.owed.map(({ currency, cents }) => ({ currency, cents })),
  };
}

// The count beside each list's title: everything that needs attention, past the ten shown
// included; and everyone of today under Who and where (the late are under attention).
export function cardCounts(today: Today, minute: string) {
  const { working, expected, done } = bands(today, minute);
  return {
    attention: attention(today, minute).length + today.unlocated.length,
    people: working.length + expected.length + done.length,
  };
}

// The shift an expected person is expected on: the earliest nobody clocked in on.
export function nextShift(person: Person): Person["shifts"][number] | null {
  return (
    person.shifts
      .filter((s) => !s.clockedIn)
      .sort((a, b) => minutes(a.start) - minutes(b.start))[0] ?? null
  );
}

// Hours on a range of days, that day alone unless told, with the person's day panel open.
export const dayInHours = (who: string, day: string, from = day, to = day): string =>
  `/hours?range=dates&from=${from}&to=${to}&who=${who}&day=${day}`;

// Where Correct goes: Hours on the week of the day the session was left open, that day and the
// open visit's form with it (hours-view.ts, FORM_FILTER).
export const correctHref = (
  row: Extract<Attention<Person["person"]>, { kind: "open" }>,
): string => {
  const monday = mondayOf(row.sinceDay);
  return `${dayInHours(row.person.id, row.sinceDay, monday, addDays(monday, 6))}&open=1`;
};

// How the office's Today lays out `overview.today`'s answer. Pure, and no rule of its own:
// a person's status is the shared function's (`@trader/api/contract`, crewStatus), the same
// one the phone's Crew tab names it with. This module only sorts people into the screen's
// bands and its attention rows.
import type { AppRouter } from "@trader/api";
import {
  addDays,
  attention as sharedAttention,
  crewStatus,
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

// What needs attention: the shared rule (contract/crew.ts), the phone's admin Today's too.
export const attention = (today: Today, minute: string) => sharedAttention(today, minute);

// The band as shown: the rows that need a person first, then the jobsites on this week's
// schedule with no location (the clock cannot find them), ten in all; how many more, and
// where they are: Hours for an open session, Jobs for a place, else the schedule.
export function attentionShown(today: Today, minute: string) {
  const all = attention(today, minute);
  const rows = all.slice(0, ATTENTION_ROWS);
  const places = today.unlocated.slice(0, ATTENTION_ROWS - rows.length);
  const hiddenRows = all.slice(rows.length);
  const more = all.length + today.unlocated.length - rows.length - places.length;
  const moreHref = hiddenRows.some((r) => r.kind === "open")
    ? "/hours"
    : hiddenRows.length > 0
      ? "/schedule"
      : "/jobs";
  return { rows, places, more, moreHref };
}

type Bands = {
  // On the clock or on a break, in the server's order (by name).
  working: Person[];
  expected: Person[];
  done: Person[];
};

// Everyone of today under the heading their status puts them. The late are in the
// attention band above and in no band here.
export function bands(today: Today, minute: string): Bands {
  const of = (...statuses: ReturnType<typeof crewStatus>[]) =>
    today.people.filter((p) => statuses.includes(crewStatus(p, minute)));
  return { working: of("working", "break"), expected: of("expected"), done: of("done") };
}

// The title row's four figures: how many are on the clock (a break included), expected
// and late, and what customers owe, one amount per currency and none when nothing is.
export function todayFigures(today: Today, minute: string) {
  const { working, expected } = bands(today, minute);
  return {
    working: working.length,
    expected: expected.length,
    late: attention(today, minute).filter((r) => r.kind === "late").length,
    owed: today.money.owed.map(({ currency, cents }) => ({ currency, cents })),
  };
}

// The count beside each card's title: everything that needs attention, past the ten shown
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

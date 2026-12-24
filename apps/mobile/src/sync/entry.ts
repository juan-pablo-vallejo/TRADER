// How an entry still on this phone is written, in the sheet the chip opens and on Today:
// what was tapped and when, and what is said of it. Pure, so a test holds every refusal to
// words in both languages.
import { wallClock } from "@trader/api/contract";

import { dayName, timeOfDay } from "../format";
import type { Catalog } from "../i18n/catalog";
import { type ClockState, takes } from "./clock";
import type { OutboxRecord } from "./types";

// "Clock in", "Mon, Nov 16", "7:10 AM": on the company's calendar and clock.
export function entryWhen(
  record: OutboxRecord,
  zone: string,
  language: string,
  t: Catalog["entry"],
): string[] {
  const at = record.payload.clientTimestamp;
  return [
    t.types[record.payload.type],
    dayName(wallClock(at, zone).day, language),
    timeOfDay(at, zone, language),
  ];
}

// Why the server refused it, and what to do: the same tap again on a clock set right, unless
// the person's own clock no longer takes it (they have clocked in since). A code this build
// has no words for (a newer server's) is given as it is, for the office.
export function whyRefused(
  record: OutboxRecord,
  clock: ClockState,
  t: Catalog["entry"],
): string {
  const { time_in_future, other, ...said } = t.refusals;
  const code = record.code ?? "";
  if (code === "time_in_future") {
    const { type } = record.payload;
    return time_in_future[takes(clock, type) ? type : "since"];
  }
  return Object.hasOwn(said, code) ? said[code as keyof typeof said] : other(code);
}

// What an entry still on this phone needs said about it, or nothing when it simply counts.
export function entryNote(
  record: OutboxRecord,
  held: boolean,
  clock: ClockState,
  t: Catalog["entry"],
): string | null {
  if (record.standing === "rejected") {
    return `${t.refused} ${whyRefused(record, clock, t)}`;
  }
  // Sent and accepted: it counts, and goes from this list with the next pull.
  if (record.standing === "settled") return null;
  return held ? t.unsentHeld : t.unsent;
}

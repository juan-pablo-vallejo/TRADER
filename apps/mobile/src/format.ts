// How the phone app writes a time, a length of time and an age. Times are the company's wall
// clock, whatever zone the phone is in: it is the clock the schedule is written on.
import { dayIn } from "@trader/api/contract";

import type { Catalog } from "./i18n/catalog";

// A space no line breaks at; alone, it holds an empty line open.
export const NBSP = String.fromCharCode(0xa0);
// Between two facts on one line. Where the line wraps, the dot stays with the first.
export const DOT = `${NBSP}· `;
// Such a line as a Text's own props. At the largest text the dot would only end the first
// fact's line: each stands on one of its own, and a screen reader says the one sentence.
export const parted = (line: string, huge: boolean) =>
  huge && line.includes(DOT)
    ? { children: line.replaceAll(DOT, "\n"), accessibilityLabel: line }
    : { children: line };

// A time of day on a 12-hour clock in both languages, as the office writes it: "2:30 PM",
// "2:30 p. m.".
export function timeOfDay(instant: Date, timeZone: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(instant);
}

// A schedule's `HH:MM`, written as that language writes a time of day.
export function wallTime(wall: string, language: string): string {
  const at = new Date(
    Date.UTC(2000, 0, 1, Number(wall.slice(0, 2)), Number(wall.slice(3, 5))),
  );
  return timeOfDay(at, "UTC", language);
}

// A date never parts at a line's end, its weekday from its day no more than that from its month.
const held = (date: string) => date.replaceAll(" ", NBSP);

// A calendar day worked or planned, `YYYY-MM-DD`, as the office writes one: "Mon, Nov 16".
export function dayName(day: string, language: string): string {
  return held(
    new Intl.DateTimeFormat(language, {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date(`${day}T12:00:00Z`)),
  );
}

// An email address with one place to break, after its @ (a zero-width space, unseen and not
// spoken): "luis.herrera@" and "demo.invalid", never "luis.herrera@de" and "mo.invalid".
const ZWSP = String.fromCharCode(0x200b);
export const breakable = (address: string): string => address.replace("@", `@${ZWSP}`);

// A number as people read it, "(401) 555-0108", never parted at its space or its hyphen.
export const wholePhone = (shown: string): string =>
  shown.replace(" ", NBSP).replace("-", "\u2011");

// A quantity on an invoice's line as it is said, "8" or "2.5": the server writes three decimals.
export const plainQuantity = (quantity: string): string =>
  quantity.includes(".") ? quantity.replace(/\.?0+$/, "") : quantity;

// The days from one to another, as short as each language writes them, the month once where
// they share it: "Dec 14 – 20", "14–20 dic", "Nov 30 – Dec 6". One day alone is that day.
// Written out here: the phone's own formatter has no span.
export function daySpan(from: string, to: string, language: string): string {
  const named = (day: string) =>
    held(
      new Intl.DateTimeFormat(language, {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
      })
        .format(new Date(`${day}T12:00:00Z`))
        .replace(/\.$/, ""),
    );
  const date = (day: string) => String(Number(day.slice(8)));
  if (from === to) return named(from);
  if (from.slice(0, 7) !== to.slice(0, 7)) return `${named(from)} – ${named(to)}`;
  return language === "es"
    ? `${date(from)}–${named(to)}`
    : `${named(from)} – ${date(to)}`;
}

// A day as the week's strip writes it, in two parts: "Mon" over "14", "lun" over "14".
export function dayParts(
  day: string,
  language: string,
): { weekday: string; date: string } {
  const at = new Date(`${day}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat(language, { timeZone: "UTC", weekday: "short" })
      .format(at)
      .replace(/\.$/, ""),
    date: String(at.getUTCDate()),
  };
}

// Hours and minutes, rounded down to the minute: `7 h 05 min`.
export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000));
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")} min`;
}

export function age(ms: number, t: Catalog["age"]): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return t.justNow;
  if (minutes < 60) return t.minutes(minutes);
  if (minutes < 48 * 60) return t.hours(Math.floor(minutes / 60));
  return t.days(Math.floor(minutes / (24 * 60)));
}

// How old an answer kept on this phone is, as a sentence: the time it arrived, with its day
// where that is not today's, on the company's calendar and clock.
export function asItStood(
  at: number,
  now: number,
  timeZone: string,
  language: string,
  t: Pick<Catalog["kept"], "stood" | "stoodOn">,
): string {
  const time = timeOfDay(new Date(at), timeZone, language);
  const day = dayIn(new Date(at), timeZone);
  return day === dayIn(new Date(now), timeZone)
    ? t.stood(time)
    : t.stoodOn(dayName(day, language), time);
}

// What money is written with, "$", to stand before an amount that is typed.
export const moneySign = (currency: string, language: string): string =>
  money(0, currency, language).replace(/[\d.,\s]/g, "");

// Money as the office writes it, in the person's language: "$1,250.50".
export function money(cents: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

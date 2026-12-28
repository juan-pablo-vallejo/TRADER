// Display formatting for the office: money from integer cents through
// the locale formatter; dates as calendar days. A work date is a YYYY-MM-DD string and is
// rendered from its parts: `new Date(iso)` would read it as UTC midnight, which is the day
// before in Eastern. An instant is shown in the company's zone (use-company-zone.ts), never
// the browser's. Dates and money follow the person's language: `formatters` binds them to
// it, and a screen reads them from `useStrings().f`. What does not depend on a language
// (digits to cents, hundredths to hours, a phone number) is a plain function here.
import { dayIn, minuteIn, shownSignInPhone } from "@trader/api/contract";

import type { Catalog } from "./i18n/en";
import { localeOf, type Language } from "./i18n/language";

// A sign-in number as it is said aloud: the contract's rule, which the phone shows too.
export const signInPhone = shownSignInPhone;

// The same in a sentence, where no line ends inside it: its space and its hyphen hold on to
// what follows them.
export const heldPhone = (shown: string): string =>
  shown.replaceAll(" ", "\u00a0").replaceAll("-", "-\u2060");

// Hours in a sentence the same way, start and end: no line is broken after a word joiner.
export const heldHours = (said: string): string => said.replaceAll("–", "–\u2060");

// A number as typed (a customer's), written as a sign-in number is when it is a US one of
// ten digits, or eleven starting with 1: "401-555-0120" reads "(401) 555-0120". Anything
// else is shown as it was typed.
export function shownPhone(typed: string): string {
  if (!looksLikeSignInPhone(typed) || /[^\d\s().+-]/.test(typed)) return typed;
  return shownSignInPhone(`+1${typed.replace(/\D/g, "").slice(-10)}`);
}

// A time zone as people say it, "Eastern Time", with its id for anyone who needs the exact
// one: "Eastern Time (America/New_York)". The id alone where the browser has no name for it.
export function zoneName(zone: string, language: Language): string {
  const named = new Intl.DateTimeFormat(localeOf(language), {
    timeZone: zone,
    timeZoneName: "longGeneric",
  })
    .formatToParts(new Date(0))
    .find((p) => p.type === "timeZoneName")?.value;
  if (named === undefined || named === zone) return zone;
  return `${named.charAt(0).toUpperCase()}${named.slice(1)} (${zone})`;
}

// A job as a list of jobs offers it: its name, and in brackets its state when it is no
// longer open and, where the picker says so, that it has no location (the clock cannot
// find it): "Harbor View (Complete, No location)". The same in every picker.
export function jobOption(
  name: string,
  status: "open" | "complete" | "archived" | undefined,
  t: Catalog,
  located = true,
): string {
  const said = [
    ...(status === undefined || status === "open" ? [] : [t.jobStatus[status]]),
    ...(located ? [] : [t.noLocation]),
  ];
  return said.length === 0 ? name : `${name} (${said.join(", ")})`;
}

// A person's first name: the first word of the name they gave, where the header has room
// for no more (account.tsx).
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

// Whether what was typed can be a sign-in number, so the form can say so before it asks:
// ten digits, or eleven starting with 1, however spaced. The server decides (people.invite).
export function looksLikeSignInPhone(typed: string): boolean {
  if (typed.trim().startsWith("+") && !typed.trim().startsWith("+1")) return false;
  return /^1?[2-9]\d{9}$/.test(typed.replace(/\D/g, ""));
}

export function formatters(language: Language, t: Catalog) {
  const locale = localeOf(language);
  // Days and times are written in plain `es`, the vocabulary's Spanish ("lun, 16 nov",
  // "2:30 p. m."), which es-US does not write; money keeps es-US. A time of day reads on a
  // 12-hour clock in both languages. A day and a time are read whole: their parts are kept
  // on one line.
  const timeLocale = language === "es" ? "es" : locale;
  const timeOfDay = { hour: "numeric", minute: "2-digit", hourCycle: "h12" } as const;
  const whole = (said: string) => said.replace(/ /g, "\u00a0");
  // Anything but a whole `HH:MM` (a field still being typed) is shown as it is.
  const wall = (hhmm: string): string =>
    !/^\d{2}:\d{2}$/.test(hhmm)
      ? hhmm
      : whole(
          new Intl.DateTimeFormat(timeLocale, { ...timeOfDay, timeZone: "UTC" }).format(
            new Date(
              Date.UTC(2000, 0, 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))),
            ),
          ),
        );
  const said = {
    money(cents: number, currency: string): string {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        minimumFractionDigits: 2,
      }).format(cents / 100);
    },

    day(iso: string): string {
      const [y, m, d] = iso.split("-").map(Number);
      if (y === undefined || m === undefined || d === undefined) return iso;
      return whole(
        new Intl.DateTimeFormat(timeLocale, {
          year: "numeric",
          month: "short",
          day: "numeric",
        }).format(new Date(y, m - 1, d)),
      );
    },

    // The calendar day of an instant, in a named zone: the day an invoice was issued.
    dayOf(at: Date, timeZone: string): string {
      return whole(
        new Intl.DateTimeFormat(timeLocale, {
          year: "numeric",
          month: "short",
          day: "numeric",
          timeZone,
        }).format(at),
      );
    },

    // Two days as one stretch of dates: "Dec 14 – 20, 2026", "14–20 dic 2026". What the two
    // share is written once, and the year not at all where the page says it already.
    range(from: string, to: string, year = true): string {
      const [y, m] = from.split("-");
      const [toY, toM, d] = to.split("-");
      const short = (iso: string) => {
        const [a, b, c] = iso.split("-").map(Number);
        return whole(
          new Intl.DateTimeFormat(timeLocale, { month: "short", day: "numeric" }).format(
            new Date(a!, b! - 1, c),
          ),
        );
      };
      const last = year ? said.day(to) : short(to);
      if (from === to) return last;
      if (y !== toY) return `${year ? said.day(from) : short(from)}\u00a0– ${last}`;
      if (m !== toM) return `${short(from)}\u00a0– ${last}`;
      return language === "es"
        ? `${Number(from.slice(8))}–${last}`
        : last.replace(short(to), whole(`${short(from)} – ${Number(d)}`));
    },

    // A work date with its weekday, as a plan is read: "Mon, Nov 16". From its parts.
    weekDay(iso: string): string {
      const [y, m, d] = iso.split("-").map(Number);
      if (y === undefined || m === undefined || d === undefined) return iso;
      return whole(
        new Intl.DateTimeFormat(timeLocale, {
          weekday: "short",
          month: "short",
          day: "numeric",
        }).format(new Date(y, m - 1, d)),
      );
    },

    // A day of this season, where the year goes without saying: "Dec 24". From its parts.
    monthDay(iso: string): string {
      const [y, m, d] = iso.split("-").map(Number);
      if (y === undefined || m === undefined || d === undefined) return iso;
      return whole(
        new Intl.DateTimeFormat(timeLocale, { month: "short", day: "numeric" }).format(
          new Date(y, m - 1, d),
        ),
      );
    },

    // From one day to a later one: "Dec 7–18", "7–18 dic", the month said once where both
    // are in it, and the years where they differ. Joined here: a browser's own range is
    // spaced otherwise than the server's.
    days(from: string, to: string): string {
      if (from === to) return said.monthDay(from);
      if (from.slice(0, 4) !== to.slice(0, 4)) return `${said.day(from)}–${said.day(to)}`;
      if (from.slice(0, 7) !== to.slice(0, 7))
        return `${said.monthDay(from)}–${said.monthDay(to)}`;
      return language === "es"
        ? `${Number(from.slice(8))}–${said.monthDay(to)}`
        : `${said.monthDay(from)}–${Number(to.slice(8))}`;
    },

    // A work date as a column of a week is headed: "Mon 16". From its parts.
    weekColumn(iso: string): string {
      const [y, m, d] = iso.split("-").map(Number);
      if (y === undefined || m === undefined || d === undefined) return iso;
      const weekday = new Intl.DateTimeFormat(timeLocale, { weekday: "short" }).format(
        new Date(y, m - 1, d),
      );
      return whole(`${weekday.replace(/\.$/, "")} ${d}`);
    },

    // An instant with its day, in a named zone: an entry is often received or corrected
    // on a later day than the one it is about.
    // The day and the time are written apart and joined here: asked for together, Safari
    // writes "Dec 15 at 8:56 AM" where the server writes "Dec 15, 8:56 AM", and a page
    // that arrives with its rows then fails to take over.
    stamp(at: Date, timeZone: string): string {
      const day = new Intl.DateTimeFormat(timeLocale, {
        month: "short",
        day: "numeric",
        timeZone,
      }).format(at);
      const time = new Intl.DateTimeFormat(timeLocale, { ...timeOfDay, timeZone }).format(
        at,
      );
      return whole(`${day}, ${time}`);
    },

    // The time of day alone, in a named zone, where the day is already said beside it.
    clock(at: Date, timeZone: string): string {
      return whole(
        new Intl.DateTimeFormat(timeLocale, { ...timeOfDay, timeZone }).format(at),
      );
    },

    // A schedule's wall-clock `HH:MM`, a shift's start or end, as a time of day.
    wall,

    // A shift's hours, start to end: "7:00 AM–3:30 PM". The half of the day is written once
    // where both ends share it: "7:00–11:30 AM".
    span(start: string, end: string): string {
      const half = /[^\d:]+$/;
      const [from, to] = [wall(start), wall(end)];
      const shared = half.exec(from)?.[0] === half.exec(to)?.[0];
      return `${shared ? from.replace(half, "") : from}–${to}`;
    },

    // A stretch of work, clock-in to clock-out in a named zone, written as a shift's hours
    // are. An end on another day than the start says its date.
    stretch(start: Date, end: Date, timeZone: string): string {
      return dayIn(start, timeZone) === dayIn(end, timeZone)
        ? said.span(minuteIn(start, timeZone), minuteIn(end, timeZone))
        : `${said.clock(start, timeZone)}–${said.stamp(end, timeZone)}`;
    },

    // Whole minutes from integer milliseconds, rounded down: a display, not the hours
    // figure pay is built from.
    duration(ms: number): string {
      const minutes = Math.floor(ms / 60_000);
      return t.duration(Math.floor(minutes / 60), minutes % 60);
    },
  };
  return said;
}

export type Formatters = ReturnType<typeof formatters>;

// "25", "25.5" or "25.50" to cents, by digits, never through a float; null when malformed.
export function cents(amount: string): number | null {
  const match = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/.exec(amount);
  if (match === null) return null;
  const whole = match[1]!;
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const value = Number(whole) * 100 + Number(fraction);
  return Number.isSafeInteger(value) && value <= 2147483647 ? value : null;
}

// An address as a table's row holds it: its street, the words before the first comma. A
// row is one line; the whole address is in the row's panel and on the record's page.
export const streetOf = (address: string): string => address.split(",")[0]!.trim();

// Cents as the amount an office types back: "89.99". By integer arithmetic, never a float.
export function amount(value: number): string {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

// Hours from the server's integer hundredths, as they are read and compared: "8.00",
// "0.05". By integer arithmetic, never a float; the figure is the server's and is not
// rounded here (labor/hours.ts rounds, once).
export function hours(hundredths: number): string {
  const abs = Math.abs(hundredths);
  return `${hundredths < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

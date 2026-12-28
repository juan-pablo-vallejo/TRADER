// How the phone writes a time of day and a day: as the office does, in both languages.
import { describe, expect, it } from "vitest";

import {
  breakable,
  dayName,
  dayParts,
  daySpan,
  moneySign,
  timeOfDay,
  wallTime,
  weekSpan,
} from "../src/format";
import { es } from "../src/i18n/es";

// Intl writes a no-break space before "PM" and inside "p. m."; compared as plain spaces.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

describe("a time of day and a day on the phone", () => {
  const at = new Date(Date.UTC(2026, 10, 16, 19, 30));

  it("reads a time of day on a 12-hour clock in both languages", () => {
    expect(plain(timeOfDay(at, "America/New_York", "en"))).toBe("2:30 PM");
    expect(plain(timeOfDay(at, "America/New_York", "es"))).toBe("2:30 p. m.");
    expect(plain(wallTime("07:00", "es"))).toBe("7:00 a. m.");
  });

  it("reads a day worked as the office does", () => {
    expect(dayName("2026-11-16", "en")).toBe("Mon, Nov 16");
  });

  it("splits a day into its weekday and its date, for the week's strip", () => {
    expect(dayParts("2026-12-14", "en")).toEqual({ weekday: "Mon", date: "14" });
    expect(dayParts("2026-12-20", "es")).toEqual({ weekday: "dom", date: "20" });
  });
});

describe("an email address that must wrap", () => {
  it("breaks after its @ and nowhere else, and reads the same", () => {
    const shown = breakable("luis.herrera@demo.invalid");
    expect(shown.split("\u200b")).toEqual(["luis.herrera@", "demo.invalid"]);
    // A number has no such place.
    expect(breakable("(401) 555-0101")).toBe("(401) 555-0101");
  });
});

describe("a week by its first and last days", () => {
  it("writes the month once where both share it, and one day alone as that day", () => {
    expect(plain(daySpan("2026-12-14", "2026-12-20", "en"))).toBe("Dec 14 – 20");
    expect(plain(daySpan("2026-12-14", "2026-12-20", "es"))).toBe("14–20 dic");
    expect(plain(daySpan("2026-11-30", "2026-12-06", "en"))).toBe("Nov 30 – Dec 6");
    expect(plain(daySpan("2026-11-30", "2026-12-06", "es"))).toBe("30 nov – 6 dic");
    expect(plain(daySpan("2026-12-28", "2027-01-03", "en"))).toBe("Dec 28 – Jan 3");
    expect(plain(daySpan("2026-11-08", "2026-11-08", "en"))).toBe("Nov 8");
  });
});

describe("the sign before an amount that is typed", () => {
  it("is the money's own, with nothing of a figure in it", () => {
    expect(moneySign("USD", "en")).toBe("$");
    expect(moneySign("USD", "es")).toBe("$");
  });
});

describe("a week by its first and last days", () => {
  it("names its month once, in both languages", () => {
    expect(weekSpan("2026-12-21", "en")).toBe("Dec 21 – 27");
    expect(weekSpan("2026-12-21", "es")).toBe("21–27 dic");
  });

  it("names both months across a month's end and a year's", () => {
    expect(weekSpan("2026-11-30", "en")).toBe("Nov 30 – Dec 6");
    expect(weekSpan("2026-11-30", "es")).toBe("30 nov – 6 dic");
    expect(weekSpan("2026-12-28", "en")).toBe("Dec 28 – Jan 3");
    expect(weekSpan("2026-12-28", "es")).toBe("28 dic – 3 ene");
  });
});

describe("a Spanish sentence on the phone that names a time", () => {
  // The failure: "cambió a De 7:00 a. m.", a capital in the middle of the sentence.
  it("has a shift's hours inside it with no capital", () => {
    const hours = es.today.shiftHours("7:00 a. m.", "3:30 p. m.");
    expect(plain(hours)).toBe("De 7:00 a. m. a 3:30 p. m.");
    expect(plain(es.schedule.did.changed("Ana Ruiz", hours))).toBe(
      "El turno de Ana Ruiz cambió: de 7:00 a. m. a 3:30 p. m.",
    );
  });

  it("takes one period after a. m. or p. m., and the article the hour asks for", () => {
    expect(es.today.shiftLater("Obra", "2:30 p. m.")).toBe(
      "Tu próximo turno es en Obra a las 2:30 p. m. Puedes marcar entrada 15 minutos antes.",
    );
    expect(es.today.since("1:15 p. m.")).toBe("Desde la 1:15 p. m.");
    expect(es.today.since("2:30 p. m.")).toBe("Desde las 2:30 p. m.");
    expect(es.reminders.startBody("1:00 p. m.")).toBe(
      "Empieza a la 1:00 p. m. Marca entrada cuando llegues.",
    );
  });
});

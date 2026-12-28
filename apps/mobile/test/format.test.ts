// How the phone writes a time of day and a day: as the office does, in both languages.
import { describe, expect, it } from "vitest";

import {
  asItStood,
  breakable,
  dayName,
  dayParts,
  daySpan,
  DOT,
  moneySign,
  NBSP,
  parted,
  plainQuantity,
  timeOfDay,
  wallTime,
  wholePhone,
} from "../src/format";
import { en } from "../src/i18n/en";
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
    expect(plain(dayName("2026-11-16", "en"))).toBe("Mon, Nov 16");
    expect(plain(dayName("2026-11-16", "es"))).toBe("lun, 16 nov");
  });

  it("keeps a date whole on one line", () => {
    expect(dayName("2026-11-16", "en")).toBe(`Mon,${NBSP}Nov${NBSP}16`);
    expect(dayName("2026-11-16", "es")).toBe(`lun,${NBSP}16${NBSP}nov`);
    expect(daySpan("2026-11-30", "2026-12-06", "en")).toBe(`Nov${NBSP}30 – Dec${NBSP}6`);
    expect(daySpan("2026-12-14", "2026-12-20", "es")).toBe(`14–20${NBSP}dic`);
  });

  it("splits a day into its weekday and its date, for the week's strip", () => {
    expect(dayParts("2026-12-14", "en")).toEqual({ weekday: "Mon", date: "14" });
    expect(dayParts("2026-12-20", "es")).toEqual({ weekday: "dom", date: "20" });
  });
});

describe("two facts joined by the dot", () => {
  const line = ["Harbor View Condos", "$556.40 owed"].join(DOT);

  it("stand on one line with it, but at the largest text", () => {
    expect(parted(line, false)).toEqual({ children: line });
  });

  it("stand there on a line each without it, and are heard as one sentence", () => {
    expect(parted(line, true)).toEqual({
      children: "Harbor View Condos\n$556.40 owed",
      accessibilityLabel: line,
    });
    expect(parted("Harbor View Condos", true)).toEqual({
      children: "Harbor View Condos",
    });
    // The catalogs join theirs the same way.
    for (const { invoices, today } of [en, es]) {
      for (const [joined, lines] of [
        [invoices.paymentLine("$100.00", "Dec 26", "Cash"), 3],
        [today.tomorrow("Dec 27"), 2],
      ] as const) {
        const { children } = parted(joined, true);
        expect(children).not.toContain("·");
        expect(children.split("\n")).toHaveLength(lines);
      }
    }
  });
});

describe("how old a kept answer is", () => {
  const now = Date.UTC(2026, 11, 14, 20, 0);
  const said = (at: number) =>
    plain(asItStood(at, now, "America/New_York", "en", en.kept));

  it("is its time when it arrived today, in the company's zone", () => {
    expect(said(Date.UTC(2026, 11, 14, 14, 50))).toBe("This is how it stood at 9:50 AM.");
  });

  it("has its day when it arrived on another", () => {
    // 03:00 UTC on the 14th is the evening of the 13th in New York.
    expect(said(Date.UTC(2026, 11, 14, 3, 0))).toBe(
      "This is how it stood on Sun, Dec 13 at 10:00 PM.",
    );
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

describe("a telephone number that must wrap", () => {
  it("has no place to break, and reads the same", () => {
    const whole = wholePhone("(401) 555-0108");
    expect(whole).toBe("(401)\u00a0555\u20110108");
    expect(whole).not.toMatch(/[ -]/);
  });
});

describe("a quantity on an invoice's line", () => {
  it("ends with its last figure that counts", () => {
    expect(["8.000", "2.500", "0.125", "10", "100"].map(plainQuantity)).toEqual([
      "8",
      "2.5",
      "0.125",
      "10",
      "100",
    ]);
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
    expect(plain(daySpan("2026-12-21", "2026-12-27", "en"))).toBe("Dec 21 – 27");
    expect(plain(daySpan("2026-12-21", "2026-12-27", "es"))).toBe("21–27 dic");
  });

  it("names both months across a month's end and a year's", () => {
    expect(plain(daySpan("2026-11-30", "2026-12-06", "en"))).toBe("Nov 30 – Dec 6");
    expect(plain(daySpan("2026-11-30", "2026-12-06", "es"))).toBe("30 nov – 6 dic");
    expect(plain(daySpan("2026-12-28", "2027-01-03", "en"))).toBe("Dec 28 – Jan 3");
    expect(plain(daySpan("2026-12-28", "2027-01-03", "es"))).toBe("28 dic – 3 ene");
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

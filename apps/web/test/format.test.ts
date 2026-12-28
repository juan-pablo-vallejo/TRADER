// Hours as the office reads them: the server's integer hundredths, printed by digits. The
// figure is never rounded or divided as a float on the way to the screen.
import { describe, expect, it } from "vitest";

import {
  firstName,
  formatters,
  hours,
  looksLikeSignInPhone,
  shownPhone,
  signInPhone,
} from "../src/app/format";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";

describe("a sign-in number", () => {
  it("is shown as it is said, and anything else as it is", () => {
    expect(signInPhone("+14015550100")).toBe("(401) 555-0100");
    expect(signInPhone("+441632960100")).toBe("+441632960100");
    expect(signInPhone("401-555-0100")).toBe("401-555-0100");
  });

  it("is accepted as typed when it is ten digits, or eleven starting with 1", () => {
    for (const typed of [
      "4015550100",
      "(401) 555-0100",
      "401.555.0100",
      "1 401 555 0100",
      " +1 (401) 555-0100 ",
    ]) {
      expect(looksLikeSignInPhone(typed), typed).toBe(true);
    }
    for (const typed of [
      "555-0100",
      "(101) 555-0100",
      "2 401 555 0100",
      "+44 1632 960100",
      "+40 1234 5678",
      "401-555-01000",
      "",
    ]) {
      expect(looksLikeSignInPhone(typed), typed).toBe(false);
    }
  });

  it("is how a customer's number is written when it is one, and theirs as typed if not", () => {
    for (const typed of [
      "401-555-0120",
      "4015550120",
      "+1 401 555 0120",
      "(401) 555-0120",
    ]) {
      expect(shownPhone(typed), typed).toBe("(401) 555-0120");
    }
    for (const typed of ["555-0120", "+40 1234 5678", "401-555-0120 ext 4", ""]) {
      expect(shownPhone(typed), typed).toBe(typed);
    }
  });
});

describe("a person's first name", () => {
  it("is the name's first word, and the whole name when it has one", () => {
    expect(firstName("Ana Ruiz")).toBe("Ana");
    expect(firstName("  María José  Pérez ")).toBe("María");
    expect(firstName("Cher")).toBe("Cher");
  });
});

describe("hours from hundredths", () => {
  it("prints two decimals by integer arithmetic", () => {
    expect([0, 5, 50, 100, 650, 7200, 123456].map(hours)).toEqual([
      "0.00",
      "0.05",
      "0.50",
      "1.00",
      "6.50",
      "72.00",
      "1234.56",
    ]);
  });

  it("keeps the sign of a figure below zero", () => {
    expect([-5, -850].map(hours)).toEqual(["-0.05", "-8.50"]);
  });
});

// Intl writes a no-break space before "PM" and inside "p. m."; compared as plain spaces.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

describe("a time of day and a day", () => {
  const english = formatters("en", en);
  const spanish = formatters("es", es);
  const at = new Date(Date.UTC(2026, 10, 16, 19, 30));

  it("reads a time of day on a 12-hour clock in both languages", () => {
    expect([
      plain(english.wall("14:30")),
      plain(english.wall("07:00")),
      plain(english.wall("00:15")),
    ]).toEqual(["2:30 PM", "7:00 AM", "12:15 AM"]);
    expect([plain(spanish.wall("14:30")), plain(spanish.wall("07:00"))]).toEqual([
      "2:30 p. m.",
      "7:00 a. m.",
    ]);
    expect(plain(english.clock(at, "America/New_York"))).toBe("2:30 PM");
    expect(plain(spanish.clock(at, "America/New_York"))).toBe("2:30 p. m.");
  });

  it("writes the half of the day once in a span whose two ends share it, in both languages", () => {
    const spans = [
      ["07:00", "11:30"],
      ["13:00", "17:15"],
      ["07:00", "15:30"],
      // Noon is the afternoon's first minute, midnight the morning's.
      ["11:00", "12:00"],
      ["12:00", "15:30"],
      ["00:00", "07:00"],
      ["22:00", "00:00"],
    ] as const;
    expect(spans.map(([start, end]) => plain(english.span(start, end)))).toEqual([
      "7:00–11:30 AM",
      "1:00–5:15 PM",
      "7:00 AM–3:30 PM",
      "11:00 AM–12:00 PM",
      "12:00–3:30 PM",
      "12:00–7:00 AM",
      "10:00 PM–12:00 AM",
    ]);
    expect(spans.map(([start, end]) => plain(spanish.span(start, end)))).toEqual([
      "7:00–11:30 a. m.",
      "1:00–5:15 p. m.",
      "7:00 a. m.–3:30 p. m.",
      "11:00 a. m.–12:00 p. m.",
      "12:00–3:30 p. m.",
      "12:00–7:00 a. m.",
      "10:00 p. m.–12:00 a. m.",
    ]);
    // An end still being typed is shown as it is.
    expect(plain(english.span("07:00", "1"))).toBe("7:00 AM–1");
  });

  it("says the date of a clock-out on another day than its clock-in, in the company's zone", () => {
    const eastern = "America/New_York";
    const [morning, noon, late, next] = [
      "2026-11-16T12:00:00Z",
      "2026-11-16T16:30:00Z",
      // Past midnight in London, still the evening of the 16th in the company's zone.
      "2026-11-17T02:00:00Z",
      "2026-11-17T14:00:00Z",
    ].map((iso) => new Date(iso)) as [Date, Date, Date, Date];
    const said = (f: typeof english, start: Date, end: Date) =>
      plain(f.stretch(start, end, eastern));
    expect(said(english, morning, noon)).toBe("7:00–11:30 AM");
    expect(said(english, noon, late)).toBe("11:30 AM–9:00 PM");
    expect(said(english, noon, next)).toBe("11:30 AM–Nov 17, 9:00 AM");
    expect(said(spanish, noon, next)).toBe("11:30 a. m.–17 nov, 9:00 a. m.");
  });

  it("reads a day by kind: worked, due, a column", () => {
    expect(plain(english.weekDay("2026-11-16"))).toBe("Mon, Nov 16");
    expect(plain(english.day("2026-11-16"))).toBe("Nov 16, 2026");
    expect(plain(english.weekColumn("2026-11-16"))).toBe("Mon 16");
  });

  it("writes once what two dates share, and leaves the year out where it is asked to", () => {
    const said = (from: string, to: string, year?: boolean) => [
      plain(english.range(from, to, year)),
      plain(spanish.range(from, to, year)),
    ];
    expect(said("2026-12-14", "2026-12-20")).toEqual([
      "Dec 14 – 20, 2026",
      "14–20 dic 2026",
    ]);
    expect(said("2026-12-14", "2026-12-20", false)).toEqual(["Dec 14 – 20", "14–20 dic"]);
    expect(said("2026-11-30", "2026-12-06")).toEqual([
      "Nov 30 – Dec 6, 2026",
      "30 nov – 6 dic 2026",
    ]);
    expect(said("2026-11-30", "2026-12-06", false)).toEqual([
      "Nov 30 – Dec 6",
      "30 nov – 6 dic",
    ]);
    // Two years: each day with its own.
    expect(said("2026-12-28", "2027-01-03")).toEqual([
      "Dec 28, 2026 – Jan 3, 2027",
      "28 dic 2026 – 3 ene 2027",
    ]);
    expect(said("2026-12-28", "2027-01-03", false)).toEqual([
      "Dec 28 – Jan 3",
      "28 dic – 3 ene",
    ]);
    // One day is that day.
    expect(said("2026-12-14", "2026-12-14")).toEqual(["Dec 14, 2026", "14 dic 2026"]);
  });

  it("has no space a line can break at, whatever it says, in both languages", () => {
    for (const f of [english, spanish]) {
      for (const said of [
        f.day("2026-11-16"),
        f.dayOf(at, "America/New_York"),
        f.weekDay("2026-11-16"),
        f.weekColumn("2026-11-16"),
        f.stamp(at, "America/New_York"),
        f.clock(at, "America/New_York"),
        f.wall("14:30"),
        f.span("07:00", "15:30"),
        f.range("2026-11-16", "2026-11-22"),
        f.range("2026-11-16", "2026-11-22", false),
      ]) {
        expect(said).not.toContain(" ");
      }
    }
    for (const t of [en, es]) {
      expect(t.hoursValue("40.00")).not.toContain(" ");
    }
  });
});

describe("days of one season", () => {
  const plain = (text: string) => text.replace(/\u00a0/g, " ");
  const english = formatters("en", en);
  const spanish = formatters("es", es);

  it("are said without their year, a run of them by its two ends", () => {
    expect(plain(english.monthDay("2026-12-24"))).toBe("Dec 24");
    expect(plain(spanish.monthDay("2026-12-24"))).toBe("24 dic");
    for (const [from, to, inEnglish, inSpanish] of [
      ["2026-12-07", "2026-12-07", "Dec 7", "7 dic"],
      ["2026-12-07", "2026-12-18", "Dec 7–18", "7–18 dic"],
      ["2026-11-28", "2026-12-04", "Nov 28–Dec 4", "28 nov–4 dic"],
      ["2026-12-28", "2027-01-08", "Dec 28, 2026–Jan 8, 2027", "28 dic 2026–8 ene 2027"],
    ] as const) {
      expect(plain(english.days(from, to))).toBe(inEnglish);
      expect(plain(spanish.days(from, to))).toBe(inSpanish);
    }
  });
});

describe("a Spanish sentence that names a time", () => {
  it("takes one period after a. m. or p. m., and the article the hour asks for", () => {
    expect(es.todayScreen.shiftFrom("Obra", "7:00 a. m.")).toBe(
      "Obra, turno desde las 7:00 a. m.",
    );
    expect(es.todayScreen.since("1:15 p. m.")).toBe("desde la 1:15 p. m.");
    expect(es.todayScreen.asOf("1:15 p. m.")).toBe("A la 1:15 p. m.");
    expect(es.todayScreen.asOf("2:30 p. m.")).toBe("A las 2:30 p. m.");
    expect(
      es.schedule.endEarlyEffect("Ana", "Obra", "3:30 p. m.", "1:00 p. m."),
    ).toContain("no a las 3:30 p. m. Las horas");
    expect(
      es.schedule.moveEffect("Ana", "Obra", "Casa", "9:00 a. m.", "3:30 p. m."),
    ).toContain("termina a las 9:00 a. m. Cambia de obra");
    expect(es.schedule.did.changed("Ana", "7:00 a. m.–4:15 p. m.")).toBe(
      "El turno de Ana cambió a 7:00 a. m.–4:15 p. m.",
    );
  });
});

describe("the day of an instant", () => {
  it("is the day in the zone named, whichever zone this machine is in", () => {
    // 8:30 in the evening of the 13th in New York, already the 14th in UTC.
    const at = new Date(Date.UTC(2026, 11, 14, 1, 30));
    const english = formatters("en", en);
    expect(plain(english.dayOf(at, "America/New_York"))).toBe("Dec 13, 2026");
    expect(plain(english.dayOf(at, "UTC"))).toBe("Dec 14, 2026");
  });
});

describe("an instant with its day", () => {
  it("is the day, a comma and the time, whatever joins the two in a browser's own format", () => {
    const at = new Date(Date.UTC(2026, 11, 15, 13, 56));
    const zone = "America/New_York";
    // Its spaces are ones a line does not break at; read here as plain spaces.
    const plain = (text: string) => text.replace(/\s/g, " ");
    expect(plain(formatters("en", en).stamp(at, zone))).toBe("Dec 15, 8:56 AM");
    expect(plain(formatters("es", es).stamp(at, zone))).toBe("15 dic, 8:56 a. m.");
  });
});

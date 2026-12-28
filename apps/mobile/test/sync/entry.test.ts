// What is said of an entry still on this phone (src/sync/entry.ts): why the server refused
// it, for every code a phone's own entry can get.
import { LABOR_REJECTION_CODES, type LaborRejectionCode } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import type { ClockState } from "../../src/sync/clock";
import type { EntryState } from "../../src/sync/day-entries";
import { entryNote, entryWhen, whyRefused } from "../../src/sync/entry";
import type { OutboxRecord, Standing } from "../../src/sync/types";

const ME = "01900000-0000-7000-8000-000000000001";
const JOB = "01900000-0000-7000-8000-00000000000a";
// 7:10 AM of Monday, November 16 in New York.
const AT = Date.UTC(2026, 10, 16, 12, 10, 0);

type Type = OutboxRecord["payload"]["type"];
const TYPES: readonly Type[] = ["started", "paused", "resumed", "ended"];
const entry = (
  standing: Standing,
  code: string | null = null,
  type: Type = "started",
): OutboxRecord => ({
  id: "01900000-0000-7000-8000-000000000005",
  ownerId: ME,
  kind: "labor_event",
  schemaVersion: 1,
  payload: {
    workerId: ME,
    jobId: JOB,
    type,
    clientTimestamp: new Date(AT),
    location: null,
    timeSetByUser: false,
    capturedOffline: false,
  },
  standing,
  syncingSince: null,
  code,
  refusedAt: null,
  flags: [],
});

// The clock as it stands now, long after the entry.
const OFF: ClockState = { status: "off" };
const clockOn = (status: "working" | "paused"): ClockState => ({
  status,
  jobId: JOB,
  since: new Date(AT),
});
const CLOCKS = [OFF, clockOn("working"), clockOn("paused")];

// The codes only the office's own corrections can get (packages/api, labor/correct.ts): a
// phone sends no correction and no void.
const OFFICE_ONLY: ReadonlySet<LaborRejectionCode> = new Set<LaborRejectionCode>([
  "target_missing",
  "target_is_correction",
  "correction_of_void",
  "correction_type_mismatch",
  "correction_job_mismatch",
  "void_target_not_started",
  "already_voided",
  "correction_superseded",
  "correction_moves_session",
]);
// Every other one, so a code added to the contract needs words here or a place above; and the
// one a record that cannot be read gets (packages/api, sync/push.ts).
const CODES: readonly string[] = [
  ...LABOR_REJECTION_CODES.filter((code) => !OFFICE_ONLY.has(code)),
  "invalid_record",
];

// What was tapped, and when: a refused entry stays for days, so its day is part of it.
describe("which entry it is", () => {
  const when = (zone: string, language: "en" | "es") =>
    entryWhen(entry("rejected"), zone, language, (language === "en" ? en : es).entry).map(
      (part) => part.replace(/[\u00a0\u202f]/g, " "),
    );

  it("is said by its tap, its day and its time, in both languages", () => {
    expect(when("America/New_York", "en")).toEqual([
      "Clock in",
      "Mon, Nov 16",
      "7:10 AM",
    ]);
    expect(when("America/New_York", "es")).toEqual([
      "Entrada",
      "lun, 16 nov",
      "7:10 a. m.",
    ]);
  });

  it("is on the company's calendar and clock, not the phone's", () => {
    expect(when("Pacific/Auckland", "en")).toEqual([
      "Clock in",
      "Tue, Nov 17",
      "1:10 AM",
    ]);
    expect(when("Pacific/Honolulu", "en")).toEqual([
      "Clock in",
      "Mon, Nov 16",
      "2:10 AM",
    ]);
  });
});

describe("why an entry was refused", () => {
  it("is said in plain words for every code a phone's own entry can get, in both languages", () => {
    const bare: string[] = [];
    for (const [language, t] of [
      ["en", en.entry],
      ["es", es.entry],
    ] as const) {
      for (const code of CODES) {
        for (const type of TYPES) {
          for (const clock of CLOCKS) {
            const said = whyRefused(entry("rejected", code, type), clock, t);
            if (said.includes(code) || said === "") {
              bare.push(`${language} ${code}`);
            }
          }
        }
      }
    }
    expect([...new Set(bare)]).toEqual([]);
  });

  // The WhatsApp button under every refusal is the logo alone: the words over it say what
  // it does.
  it("ends with the way to the office, which its button opens", () => {
    const without: string[] = [];
    for (const [language, t] of [
      ["en", en.entry],
      ["es", es.entry],
    ] as const) {
      for (const code of [...CODES, "a_code_of_a_newer_server"]) {
        for (const type of TYPES) {
          for (const clock of CLOCKS) {
            const said = whyRefused(entry("rejected", code, type), clock, t);
            if (!said.includes("WhatsApp")) without.push(`${language} ${code}`);
          }
        }
      }
    }
    expect([...new Set(without)]).toEqual([]);
  });

  it("says what to do again on a wrong clock, by what was tapped", () => {
    // The clock as the refusal leaves it: where it stood before the tap.
    const before: Record<Type, ClockState> = {
      started: OFF,
      paused: clockOn("working"),
      resumed: clockOn("paused"),
      ended: clockOn("working"),
    };
    const said = (type: Type, t: typeof en.entry) =>
      whyRefused(entry("rejected", "time_in_future", type), before[type], t);
    expect(said("started", en.entry)).toContain(
      "Set the time automatically, then clock in again.",
    );
    expect(said("ended", en.entry)).toContain(
      "Set the time automatically, then clock out again.",
    );
    expect(said("started", es.entry)).toContain(
      "Pon la hora en automático y vuelve a marcar entrada.",
    );
    expect(said("ended", es.entry)).toContain(
      "Pon la hora en automático y vuelve a marcar salida.",
    );
    // Each tap has its own words.
    expect(new Set(TYPES.map((type) => said(type, en.entry))).size).toBe(TYPES.length);
    expect(new Set(TYPES.map((type) => said(type, es.entry))).size).toBe(TYPES.length);
  });

  // The failure: clocked in again as told, the worker was told for days more to clock in
  // again, with no such button on Today.
  it("asks for no tap the clock would not take now", () => {
    const again = (type: Type, clock: ClockState, t: typeof en.entry) =>
      whyRefused(entry("rejected", "time_in_future", type), clock, t);
    for (const [type, clock] of [
      ["started", clockOn("working")],
      ["started", clockOn("paused")],
      ["paused", OFF],
      ["paused", clockOn("paused")],
      ["resumed", OFF],
      ["resumed", clockOn("working")],
      ["ended", OFF],
    ] as const) {
      expect([type, clock.status, again(type, clock, en.entry)]).toEqual([
        type,
        clock.status,
        "This phone's clock was ahead. Set the time automatically. Message the office on WhatsApp to check your hours.",
      ]);
      expect([type, clock.status, again(type, clock, es.entry)]).toEqual([
        type,
        clock.status,
        "El reloj de este teléfono estaba adelantado. Pon la hora en automático. Escribe a la oficina por WhatsApp para que revise tus horas.",
      ]);
    }
    // On a break the clock takes a clock-out too, and Today offers one.
    expect(again("ended", clockOn("paused"), en.entry)).toContain("then clock out again");
  });

  it("gives a code this build has no words for as it is, for the office", () => {
    const said = (code: string) => whyRefused(entry("rejected", code), OFF, en.entry);
    expect(said("a_code_of_a_newer_server")).toContain(
      "Tell them: a_code_of_a_newer_server.",
    );
    // The catalog's own key for that sentence is not a code.
    expect(said("other")).toContain("Tell them: other.");
  });
});

describe("what is said under an entry, beside where it stands", () => {
  const note = (record: OutboxRecord, state: EntryState, held = false) =>
    entryNote(record, state, held, OFF, en.entry);

  it("is why it was refused, whatever holds the others", () => {
    const refused = entry("rejected", "not_scheduled");
    for (const held of [false, true])
      expect(note(refused, "refused", held)).toBe(whyRefused(refused, OFF, en.entry));
  });

  it("is when it will be sent, while only a connection is missing", () => {
    expect(note(entry("pending"), "saved")).toBe(en.entry.unsent);
    expect(note(entry("pending"), "saved", true)).toBeNull();
    expect(note(entry("syncing"), "sending")).toBeNull();
    expect(note(entry("settled"), "sent")).toBeNull();
  });
});

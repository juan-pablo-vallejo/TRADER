// What is said of an entry still on this phone (src/sync/entry.ts): why the server refused
// it, for every code a phone's own entry can get.
import { LABOR_REJECTION_CODES, type LaborRejectionCode } from "@trader/api/contract";
import { describe, expect, it } from "vitest";

import { en } from "../../src/i18n/en";
import { es } from "../../src/i18n/es";
import type { ClockState } from "../../src/sync/clock";
import type { EntryState } from "../../src/sync/day-entries";
import { entryNote, whyRefused } from "../../src/sync/entry";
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
            const said = whyRefused(entry("rejected", code, type), clock, true, t);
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
            const said = whyRefused(entry("rejected", code, type), clock, true, t);
            if (!said.includes("WhatsApp")) without.push(`${language} ${code}`);
          }
        }
      }
    }
    expect([...new Set(without)]).toEqual([]);
  });

  // The failure: "Message the office on WhatsApp", with no button to do it and no number.
  it("asks for the same without WhatsApp where the office has set no number", () => {
    for (const [t, add, check] of [
      [
        en.entry,
        "Ask the office to add your hours.",
        "Ask the office to check your hours.",
      ],
      [
        es.entry,
        "Pídele a la oficina que agregue tus horas.",
        "Pídele a la oficina que revise tus horas.",
      ],
    ] as const) {
      for (const code of [...CODES, "a_code_of_a_newer_server"]) {
        for (const type of TYPES) {
          for (const clock of CLOCKS) {
            const record = entry("rejected", code, type);
            // Why, and what to do on the phone, are the same words either way.
            const other = whyRefused(record, clock, true, t)
              .replace(t.askAdd, add)
              .replace(t.askCheck, check);
            const said = whyRefused(record, clock, false, t);
            expect(said).toBe(other);
            expect(said).not.toContain("WhatsApp");
          }
        }
      }
    }
  });

  it("asks the office to add the hours it does not have, and to check those it has", () => {
    const said = (code: string, t: typeof en.entry) =>
      [true, false].map((chat) => whyRefused(entry("rejected", code), OFF, chat, t));
    expect(said("not_scheduled", en.entry)).toEqual([
      "You had no shift on that job then. Message the office on WhatsApp to add your hours.",
      "You had no shift on that job then. Ask the office to add your hours.",
    ]);
    expect(said("not_scheduled", es.entry)).toEqual([
      "No tenías turno en esa obra a esa hora. Escribe a la oficina por WhatsApp para que agregue tus horas.",
      "No tenías turno en esa obra a esa hora. Pídele a la oficina que agregue tus horas.",
    ]);
    expect(said("breaks_following_event", en.entry)).toEqual([
      "The office already had a later entry. Message the office on WhatsApp to check your hours.",
      "The office already had a later entry. Ask the office to check your hours.",
    ]);
    const adds = CODES.filter((code) => said(code, en.entry)[1]!.includes("add your"));
    expect(adds.sort()).toEqual(["invalid_record", "not_permitted", "not_scheduled"]);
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
      whyRefused(entry("rejected", "time_in_future", type), before[type], true, t);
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
      whyRefused(entry("rejected", "time_in_future", type), clock, true, t);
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
    const said = (code: string) =>
      whyRefused(entry("rejected", code), OFF, true, en.entry);
    expect(said("a_code_of_a_newer_server")).toBe(
      "Message the office on WhatsApp to add your hours. Tell them: a_code_of_a_newer_server.",
    );
    // The catalog's own key for that sentence is not a code.
    expect(said("other")).toContain("Tell them: other.");
  });
});

describe("what is said under an entry, beside where it stands", () => {
  const note = (record: OutboxRecord, state: EntryState, held = false, chat = true) =>
    entryNote(record, state, held, OFF, chat, en.entry);

  it("is why it was refused, whatever holds the others", () => {
    const refused = entry("rejected", "not_scheduled");
    for (const held of [false, true])
      for (const chat of [false, true])
        expect(note(refused, "refused", held, chat)).toBe(
          whyRefused(refused, OFF, chat, en.entry),
        );
  });

  it("is when it will be sent, while only a connection is missing", () => {
    expect(note(entry("pending"), "saved")).toBe(en.entry.unsent);
    expect(note(entry("pending"), "saved", true)).toBeNull();
    expect(note(entry("syncing"), "sending")).toBeNull();
    expect(note(entry("settled"), "sent")).toBeNull();
  });
});

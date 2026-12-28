// What is said of an entry still on this phone, in the sheet the chip opens and on Today,
// under its row (ui/day-entries.tsx). Pure, so a test holds every refusal to words in both
// languages.
import type { Catalog } from "../i18n/catalog";
import { type ClockState, takes } from "./clock";
import type { EntryState } from "./day-entries";
import type { OutboxRecord } from "./types";

// The refusals that leave the office without the hours: it is asked to add them, and after any
// other to check those it has.
const TO_ADD: ReadonlySet<string> = new Set([
  "not_scheduled",
  "not_permitted",
  "invalid_record",
]);

// Why the server refused it, and what to do: the same tap again on a clock set right, unless
// the person's own clock no longer takes it (they have clocked in since); then what to ask of
// the office, on WhatsApp where it has a number (`chat`). A code this build has no words for (a
// newer server's) is given as it is, for the office.
export function whyRefused(
  record: OutboxRecord,
  clock: ClockState,
  chat: boolean,
  t: Catalog["entry"],
): string {
  const { time_in_future, other, ...said } = t.refusals;
  const code = record.code ?? "";
  const add = chat ? t.askAdd : t.askAddNoChat;
  const check = chat ? t.askCheck : t.askCheckNoChat;
  if (code === "time_in_future") {
    const { type } = record.payload;
    return `${time_in_future[takes(clock, type) ? type : "since"]} ${check}`;
  }
  return Object.hasOwn(said, code)
    ? `${said[code as keyof typeof said]} ${TO_ADD.has(code) ? add : check}`
    : `${add} ${other(code)}`;
}

// What is said under an entry on this phone, beside where it stands: why it was refused; or,
// of one saved here, when it will be sent. Nothing of one on its way, nor while something
// more than the connection holds them all: the sheet says that once, over them.
export function entryNote(
  record: OutboxRecord,
  state: EntryState,
  held: boolean,
  clock: ClockState,
  chat: boolean,
  t: Catalog["entry"],
): string | null {
  if (state === "refused") return whyRefused(record, clock, chat, t);
  return state === "saved" && !held ? t.unsent : null;
}

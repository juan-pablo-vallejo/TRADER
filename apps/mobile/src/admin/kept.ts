// The admin's kept reads: each of an admin's server reads (READS, below) held once for the
// whole app with the time its answer arrived, so Today and Crew share one answer and a tab
// change never shows a blank frame. Pure: the screens reach it through
// admin/kept-provider.tsx.
//
// An answer is fresh for 30 seconds, and a screen that comes forward inside them reads
// nothing. Older, it is shown at once and read again behind it. Two screens asking at once
// make one call. A read that fails keeps the last answer and its time, marked failed, so the
// screen shows how things stood and says when. A write marks the reads it
// changed stale and reads them again at once (`invalidate`). An answer that lands after a
// newer one is dropped; one that lands after `clear` (sign-out, another person) is someone
// else's and dropped too.
import type { CrewStatus } from "@trader/api/contract";

import { asItStood } from "../format";
import type { Catalog, Language } from "../i18n/catalog";

export const FRESH_MS = 30_000;

// The reads kept, by name. A week is kept per Monday, an invoice per id.
export const READS = {
  today: "overview.today",
  people: "people.list",
  week: (weekStart: string) => `shift.week:${weekStart}`,
  invoices: "invoice.list",
  totals: "invoice.totals",
  invoice: (invoiceId: string) => `invoice.read:${invoiceId}`,
  // The admin's own name, contact phone and sign-in addresses, as Me shows them.
  me: "me.get",
} as const;
export const isWeek = (key: string) => key.startsWith("shift.week:");
const isInvoice = (key: string) => key.startsWith("invoice.read:");

export type Kept<T> = {
  value: T | null;
  // When the answer shown arrived; null before the first.
  at: number | null;
  reading: boolean;
  // The last read failed: the answer shown, if any, is as of `at`.
  failed: boolean;
  // A write changed what it answered, and it has not been read since.
  stale: boolean;
};

// The writes an admin makes on the phone, and the reads each one changes.
export type Write =
  "add" | "edit" | "remove" | "endEarly" | "move" | "locate" | "pay" | "send" | "profile";
export function changedBy(write: Write): (key: string) => boolean {
  // Me's own Save: nothing else shows what it changed.
  if (write === "profile") return (key) => key === READS.me;
  // A jobsite's location is in today's answer; no week shows it.
  if (write === "locate") return (key) => key === READS.today;
  // A payment changes what is owed: the list, its figures, the invoice and Today's money.
  if (write === "pay") {
    return (key) =>
      key === READS.invoices ||
      key === READS.totals ||
      key === READS.today ||
      isInvoice(key);
  }
  // An email ends Not sent, on the list and on the invoice; no figure counts it.
  if (write === "send") return (key) => key === READS.invoices || isInvoice(key);
  return (key) => key === READS.today || isWeek(key);
}

// Whose answers the store holds: the session, and the person the last pull named. The
// first pull naming a person is not another person (the screens' first reads, made as it
// lands, are theirs); a pull naming someone else, or another session, is, and the store is
// emptied (kept-provider.tsx).
export type Signed = { signedIn: string; person: string | null };
export function signedAs(
  before: Signed,
  signedIn: string,
  person: string | null,
): { other: boolean; now: Signed } {
  const sameSession = before.signedIn === signedIn;
  const other =
    !sameSession ||
    (person !== null && before.person !== null && before.person !== person);
  return {
    other,
    now: { signedIn, person: person ?? (sameSession ? before.person : null) },
  };
}

// A kept read as a screen is given it (kept-provider.tsx). While the server refuses the
// sign-in every read counts as failed, whichever call heard it first: the card stands over
// the screen at once, and no write is offered under it.
export const underSignIn = <T>(view: Kept<T>, refused: boolean): Kept<T> =>
  refused ? { ...view, failed: true } : view;

// What the card over a screen that could not be read says (ui/kept-offline.tsx): why, and as
// of when the answer kept under it is. Why stands first, apart: that the phone has no
// connection, only where the phone itself says so; else that the office's system did not
// answer, which is all that is known before the phone has said either. A sign-in the server
// refused is neither. With no answer kept: the same, and that nothing is shown until there is
// one, on a phone without a connection in the screen's own sentence; or the one Today says of a
// refused sign-in with nothing loaded.
export function cardWords(
  card: {
    // The server would not take this sign-in, and whether the phone has a connection, null
    // while it has not said (sync/provider.tsx).
    refused: boolean;
    online: boolean | null;
    at: number | null;
    now: number;
    timeZone: string;
    language: Language;
    nothing: string;
  },
  t: Pick<Catalog, "kept" | "sheet" | "sync" | "today">,
): { first: string | null; rest: string } {
  const { refused, at } = card;
  if (at === null) {
    if (refused) return { first: null, rest: t.today.nothingLoaded.signIn };
    return card.online === false
      ? { first: null, rest: card.nothing }
      : { first: t.kept.noAnswer, rest: t.kept.nothing };
  }
  const stood = asItStood(at, card.now, card.timeZone, card.language, t.kept);
  if (refused) return { first: null, rest: `${t.sheet.signInEnded} ${stood}` };
  return card.online === false
    ? { first: t.sync.offline, rest: `${stood} ${t.kept.readsAgain}` }
    : { first: t.kept.noAnswer, rest: stood };
}

// Why a button that changes something is greyed under such a card: what follows from the
// card's own reason.
export const greyedWhy = (
  { refused, online }: { refused: boolean; online: boolean | null },
  t: Pick<Catalog, "kept" | "today">,
): string =>
  refused
    ? t.today.nothingLoaded.signIn
    : online === false
      ? t.kept.needsConnection
      : t.kept.needsAnswer;

type Entry = {
  value: unknown;
  at: number | null;
  failed: boolean;
  stale: boolean;
  // Raised by each write that changes it: a read asked for before is not called fresh.
  version: number;
  // Reads are numbered as asked; the newest answered is the one kept.
  asked: number;
  applied: number;
  flight: { promise: Promise<void>; version: number } | null;
  // The last way it was read: a write reads it again the same way.
  fetch: (() => Promise<unknown>) | null;
  view: Kept<unknown>;
};

const EMPTY: Kept<never> = {
  value: null,
  at: null,
  reading: false,
  failed: false,
  stale: false,
};

export const fresh = (entry: Kept<unknown>, now: number): boolean =>
  entry.at !== null && !entry.stale && now - entry.at < FRESH_MS;

export function createKept(now: () => number) {
  let entries = new Map<string, Entry>();
  // Raised by clear: an answer asked for before it belongs to whoever was signed in then.
  let epoch = 0;
  const listeners = new Set<() => void>();

  const changed = (entry: Entry) => {
    entry.view = {
      value: entry.value,
      at: entry.at,
      reading: entry.flight !== null,
      failed: entry.failed,
      stale: entry.stale,
    };
    for (const listener of listeners) listener();
  };

  const entryOf = (key: string): Entry => {
    let entry = entries.get(key);
    if (entry === undefined) {
      entry = {
        value: null,
        at: null,
        failed: false,
        stale: false,
        version: 0,
        asked: 0,
        applied: 0,
        flight: null,
        fetch: null,
        view: EMPTY,
      };
      entries.set(key, entry);
    }
    return entry;
  };

  function read<T>(
    key: string,
    fetch: () => Promise<T>,
    { force = false }: { force?: boolean } = {},
  ): Promise<void> {
    const entry = entryOf(key);
    entry.fetch = fetch;
    if (!force && fresh(entry.view, now())) return Promise.resolve();
    // One already in the air since the last write: the same answer, joined.
    if (entry.flight !== null && entry.flight.version === entry.version) {
      return entry.flight.promise;
    }
    const mine = (entry.asked += 1);
    const version = entry.version;
    const since = epoch;
    const promise = fetch().then(
      (value) => {
        if (since !== epoch || mine < entry.applied) return;
        entry.applied = mine;
        entry.value = value;
        entry.at = now();
        entry.failed = false;
        entry.stale = entry.version !== version;
      },
      () => {
        if (since !== epoch || mine < entry.applied) return;
        entry.failed = true;
      },
    );
    const flight = {
      version,
      promise: promise.finally(() => {
        if (entry.flight === flight) entry.flight = null;
        if (since === epoch) changed(entry);
      }),
    };
    entry.flight = flight;
    changed(entry);
    return flight.promise;
  }

  return {
    get<T>(key: string): Kept<T> {
      return (entries.get(key)?.view ?? EMPTY) as Kept<T>;
    },
    read,
    // Every answer kept for the reads a match names (the weeks, for a person's last job).
    all<T>(match: (key: string) => boolean): T[] {
      return [...entries]
        .filter(([key, entry]) => match(key) && entry.at !== null)
        .map(([, entry]) => entry.value as T);
    },
    // Marks every read the match names stale, and reads again each one a screen has made.
    invalidate(match: (key: string) => boolean): Promise<void> {
      const again: Promise<void>[] = [];
      for (const [key, entry] of entries) {
        if (!match(key)) continue;
        entry.stale = true;
        entry.version += 1;
        changed(entry);
        if (entry.fetch !== null) again.push(read(key, entry.fetch));
      }
      return Promise.all(again).then(() => undefined);
    },
    clear(): void {
      epoch += 1;
      entries = new Map();
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type KeptStore = ReturnType<typeof createKept>;

// The day's counts as an admin's band carries them, each a figure and Crew's own word: who
// is on the clock (a break among them, as the office's Today counts it), who is late, who is
// expected and, once anybody is, who is done. Null before the day's answer has come.
export function bandCounts(
  counts: Record<CrewStatus, number> | null,
  words: Record<Exclude<CrewStatus, "break">, string>,
): { id: CrewStatus; value: string; word: string }[] | null {
  if (counts === null) return null;
  const { working, late, expected, done } = counts;
  return [
    { id: "working", value: String(working + counts.break), word: words.working },
    { id: "late", value: String(late), word: words.late },
    { id: "expected", value: String(expected), word: words.expected },
    ...(done > 0 ? [{ id: "done" as const, value: String(done), word: words.done }] : []),
  ];
}

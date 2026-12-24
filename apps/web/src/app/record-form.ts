// A form over a record that is already stored: a customer, a job, the company. It keeps the
// record as it was when the person began to type, sends only the fields they changed, and
// with them what those held then (`seen`). Where one was changed on another screen meanwhile
// the server writes nothing and answers the record as it is stored (packages/api,
// core/seen.ts): what was typed stays, and what is stored is what it is measured against
// from then on, so a second press of Save goes through.
//
// Pure, over each field's text: no React (use-record-form.ts).

// Each field as its text, blank meaning none.
export type Texts = Record<string, string>;
export type Key<F> = keyof F & string;

export type Held<R, F> = {
  // The record the screen had in hand when this was set: another one is newer.
  from: R;
  // The record the text is measured against.
  opened: R;
  typed: F;
  // The text as Save last sent it.
  sent: F;
  // The fields that stopped the last save.
  stale: readonly Key<F>[];
};

export const pick = <T extends object, K extends keyof T>(
  from: T,
  keys: readonly K[],
): Partial<Pick<T, K>> =>
  Object.fromEntries(keys.map((k) => [k, from[k]])) as Partial<Pick<T, K>>;

// The fields whose text is another. Space at its ends is no change: the server trims it.
export const changedIn = <F extends Texts>(was: F, now: F): Key<F>[] =>
  (Object.keys(was) as Key<F>[]).filter((k) => was[k]?.trim() !== now[k]?.trim());

// What the form shows: the record in hand, unless something is typed over the one before it
// or a refusal still stands.
export function holding<R, F extends Texts>(
  held: Held<R, F> | null,
  record: R,
  textOf: (record: R) => F,
): Held<R, F> {
  const kept =
    held !== null &&
    (held.from === record ||
      held.stale.length > 0 ||
      changedIn(textOf(held.opened), held.typed).length > 0);
  if (kept) return held;
  const typed = textOf(record);
  return { from: record, opened: record, typed, sent: typed, stale: [] };
}

// After an answer: `stored` is the record as it stands, and `stale` the fields that stopped
// the save, none where it went through. Every field shows what is stored but those the
// person has still to save: typed in since the press, and, where nothing was saved, typed in
// at all.
export function answered<R, F extends Texts>(
  held: Held<R, F>,
  record: R,
  stored: R,
  stale: readonly Key<F>[],
  textOf: (record: R) => F,
): Held<R, F> {
  const before = stale.length === 0 ? held.sent : textOf(held.opened);
  const unsaved = pick(held.typed, changedIn(before, held.typed));
  const typed = { ...textOf(stored), ...unsaved };
  return { from: record, opened: stored, typed, sent: typed, stale };
}

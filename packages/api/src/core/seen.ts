// A save that stops instead of writing over somebody else's change (customer.update,
// job.update, job.setStatus, company.update, people.setLocationStamps). The office sends the
// fields a person changed and, as `seen`, what each of those held when their form opened. The
// writer compares under the row's lock: a field whose stored value is neither the one seen
// nor the one asked for was changed meanwhile, and then nothing at all is written and the
// answer is `stale`, with the fields in conflict where there can be several, and the record as
// it is stored. Two people changing different fields both succeed, and a resend after a lost
// answer finds its own values stored, which is no conflict. A field sent with nothing seen is
// not compared: a caller that sends no `seen` writes as it asks.
type Values<K extends string> = { [F in K]?: unknown };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// The fields of `change` that somebody else changed since they were seen, `stored` being the
// row as its lock holds it, in the values the record is served in.
export function staleFields<K extends string>(
  fields: readonly K[],
  change: Values<K>,
  seen: Values<K> | undefined,
  stored: { [F in K]: unknown },
): K[] {
  if (seen === undefined) return [];
  return fields.filter(
    (f) =>
      change[f] !== undefined &&
      seen[f] !== undefined &&
      !same(stored[f], seen[f]) &&
      !same(stored[f], change[f]),
  );
}

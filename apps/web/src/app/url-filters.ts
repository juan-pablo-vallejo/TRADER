// A screen's filters as its address holds them (use-url-filters.ts): read in the browser,
// and on the server for the page's first read (server/first-read.tsx), so both ask for the
// same thing. Each filter is a string with a default; a filter at its default is left out
// of the address. Pure: no React.
import { dayIn } from "@trader/api/contract";

export function readFilters<K extends string>(
  defaults: Record<K, string>,
  params: { get(name: string): string | null },
): Record<K, string> {
  const out = { ...defaults };
  for (const key of Object.keys(defaults) as K[]) {
    const value = params.get(key);
    if (value !== null) out[key] = value;
  }
  return out;
}

// The query string with some filters changed: what `held` has is kept, this screen's or
// another's, and a filter at its default is left out.
export function writeFilters<K extends string>(
  defaults: Record<K, string>,
  change: Partial<Record<K, string>>,
  held = "",
): string {
  const params = new URLSearchParams(held);
  for (const key of Object.keys(defaults) as K[]) {
    const value = change[key];
    if (value === undefined) continue;
    if (value === defaults[key]) params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query === "" ? "" : `?${query}`;
}

// A page's search parameters as Next hands them to a server page, read as the browser's
// address is: the first value of a name given twice.
export const paramsOf = (
  searchParams: Record<string, string | string[] | undefined>,
): { get(name: string): string | null } => ({
  get(name) {
    const value = searchParams[name];
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
  },
});

// Today as the browser's calendar day, YYYY-MM-DD, built from parts: `toISOString` is
// UTC, which is tomorrow in the evening in Eastern. The day the office shows once the page
// is the browser's (now.tsx). Never on the server: its machine's zone is nobody's.
export function localDay(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// The calendar day a page is served on (server/first-read.tsx): the company's, in its own
// zone, which is the browser's day wherever the office is at the company. No zone known,
// no day: the browser finds its own before anything is drawn by it.
export function servedDay(at: number, timeZone: string | null): string | null {
  return timeZone === null ? null : dayIn(new Date(at), timeZone);
}

// What opens again after a session that ended, in the words of the page it ended on: the
// page's own name, as its tab has it, with the week its address names (Hours, Schedule) or
// the filter (Invoices, Jobs). One record's page, and any address that is no tab of the
// office, is the page the person was on. Pure: the address in, a sentence out.
import { ADMIN_DESTINATIONS, WORKER_DESTINATIONS } from "../../destinations";
import type { Catalog } from "../../i18n/en";

const BY_WEEK = new Set(["/hours", "/schedule"]);
// The filter each list keeps in its address (invoices-screen.tsx, jobs-screen.tsx).
const FILTER: Readonly<Record<string, string>> = {
  "/invoices": "show",
  "/jobs": "status",
};

export function reopens(returnTo: string, t: Catalog): string {
  // The origin is only what an address needs to be read; it goes nowhere.
  const { pathname, searchParams } = new URL(returnTo, "http://office.invalid");
  // Settings is Me to a worker, and nobody is known here to say which: the last sentence.
  const page = [...ADMIN_DESTINATIONS, ...WORKER_DESTINATIONS].find(
    (d) => d.href === pathname && d.label !== "me",
  );
  const name = pathname === "/customers" ? t.nav.customers : page && t.nav[page.label];
  if (name === undefined) return t.signedOut.opensPage;
  if (BY_WEEK.has(pathname)) return t.signedOut.opensWeek(name);
  const filter = FILTER[pathname];
  return filter !== undefined && searchParams.has(filter)
    ? t.signedOut.opensFilter(name)
    : t.signedOut.opens(name);
}

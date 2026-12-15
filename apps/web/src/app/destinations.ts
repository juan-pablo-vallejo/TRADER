// The screens each role's office has, in the menu's order, and where an address that is not
// one of them lands. One list for every shell that draws a menu (nav.tsx), the command menu
// (command-items.ts), and the pages on the server (server/first-read.tsx). No React and no
// server code. The API decides what each role may do (packages/api); this only keeps the
// office from drawing a screen the API would refuse.
import type { Catalog } from "./i18n/en";
import { WORKER_HOME, type Role } from "./role";

export type Destination = {
  href: string;
  // The destination's name in the catalog (`nav`).
  label: keyof Catalog["nav"];
  // Other addresses that are part of this destination: Customers, the tab beside Jobs.
  also?: readonly string[];
};

// Today first, then Schedule, Hours, Jobs, Invoices, People, in the order a week is worked.
// Settings is behind the person's name in the header.
export const ADMIN_DESTINATIONS: readonly Destination[] = [
  { href: "/today", label: "today" },
  { href: "/schedule", label: "schedule" },
  { href: "/hours", label: "hours" },
  { href: "/jobs", label: "jobs", also: ["/customers"] },
  { href: "/invoices", label: "invoices" },
  { href: "/people", label: "people" },
];

// A worker's office, read only: their own day, their own week, and Me (Settings, which
// shows them nothing of the company's). They clock on the phone.
export const WORKER_DESTINATIONS: readonly Destination[] = [
  { href: WORKER_HOME, label: "today" },
  { href: "/week", label: "week" },
  { href: "/settings", label: "me" },
];

// Anyone not known to be a worker is drawn an admin's office, and answered by the API.
export const destinationsOf = (role: Role | null): readonly Destination[] =>
  role === "worker" ? WORKER_DESTINATIONS : ADMIN_DESTINATIONS;

const WORKER_PATHS = new Set(WORKER_DESTINATIONS.map((d) => d.href));

// Where a person asking for `path` is taken instead, or null to stay. A worker who types an
// admin's address lands on their own Today, not on a refusal; an admin who types a worker's
// Week lands on the crew's, Schedule.
export function landingFor(role: Role | null, path: string): string | null {
  if (role === "worker") return WORKER_PATHS.has(path) ? null : WORKER_HOME;
  if (role === "admin" && path === "/week") return "/schedule";
  return null;
}

// Whose office is drawn: an admin's, or a worker's (destinations.ts). The API decides what
// each may do (packages/api); this module only keeps the office from asking it for what it
// would refuse, and from drawing a menu of screens that would each say so. No React and no
// server code: the layout, the providers and the menu all read it.
export const ROLES = ["admin", "worker"] as const;
export type Role = (typeof ROLES)[number];

export const roleFrom = (value: string | null | undefined): Role | null =>
  ROLES.includes(value as Role) ? (value as Role) : null;

// The role `me.get` last answered in this browser, kept so the next page's first paint and
// first calls are already right. A hint and nothing more: not a session and not a secret,
// and a wrong one costs a call the API refuses. It is the last person's who signed in
// here, so the first page after another person signs in may still follow it.
export const ROLE_COOKIE = "trader_role";
export const ROLE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

// Where a worker's office opens: their own Today.
export const WORKER_HOME = "/today";

// What every role may ask: its own row, its own snapshot (what a worker's office reads, as
// their phone does), and the deployment's status.
export const openToEveryone = (path: string) =>
  path.startsWith("me.") || path === "sync.pull" || path === "status.get";

// What a call does, from what is known when it is made. `answered` is what `me.get` said
// on this page (null: nobody is signed in; undefined: not yet); `hint` is the cookie's.
// A worker's call for an admin's data is refused here and never sent. With no answer yet
// an admin's hint sends at once, so an admin's page waits on nothing; anything else waits
// for the answer, so a worker's page asks the API for nothing it would refuse.
export type Verdict = "send" | "wait" | "refuse";
export function verdict(
  path: string,
  answered: Role | null | undefined,
  hint: Role | null,
): Verdict {
  if (openToEveryone(path)) return "send";
  if (answered === "worker") return "refuse";
  if (answered !== undefined) return "send";
  return hint === "admin" ? "send" : "wait";
}

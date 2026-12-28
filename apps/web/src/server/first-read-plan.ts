// What a screen's first read decides (first-read.tsx): whether this request is read for,
// whose office it is, the day it is served on, which reads are made and which are sent.
// No Next and no tRPC here: the reads are whatever query options the caller names.
import {
  dehydrate,
  hashKey,
  type DehydratedState,
  type FetchQueryOptions,
  type QueryClient,
} from "@tanstack/react-query";

import { landingFor } from "../app/destinations";
import type { Role } from "../app/role";
import { servedDay } from "../app/url-filters";

// A read, as a screen's `useQuery` names it: query options for one procedure and input.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Read = FetchQueryOptions<any, any, any, any>;

// A page the browser loads as a document says so (Fetch Metadata); Next's request for a
// screen's payload on a move within the browser is a fetch, `empty`, and is read nothing
// for. A browser that sends neither is read for, as a document.
export function requestFor<T>(dest: string | null, make: () => T): T | null {
  return dest !== null && dest !== "document" ? null : make();
}

export type Asker = {
  queryClient: QueryClient;
  // A read's answer, or undefined when it was refused or failed, which the browser then
  // asks for itself. Each read is asked once in a request: the layout and the page both
  // need who is signed in, and a refusal is not asked again.
  made(read: Read): Promise<unknown>;
};

export function askerFor(
  queryClient: QueryClient,
  report: (error: unknown, read: Read) => void,
): Asker {
  const asked = new Map<string, Promise<unknown>>();
  return {
    queryClient,
    made(read) {
      const hash = hashKey(read.queryKey);
      let answer = asked.get(hash);
      if (answer === undefined) {
        answer = queryClient.fetchQuery(read).catch((error: unknown) => {
          report(error, read);
          return undefined;
        });
        asked.set(hash, answer);
      }
      return answer;
    },
  };
}

// The shell's own reads: who is signed in, and the company (its name for the header, its
// zone for the day): an admin's `company.get`, a worker's pull.
export type Catalog = { me: Read; company: (role: Role) => Read };

const shellOf = (catalog: Catalog, role: Role): Read[] => [
  catalog.me,
  catalog.company(role),
];

// The signed-in person's role, as `me.get` answers it; undefined when it was not answered
// (nobody signed in, a person the API refuses, a failure).
export async function roleOf(asker: Asker, catalog: Catalog): Promise<Role | undefined> {
  const me = (await asker.made(catalog.me)) as { role: Role } | undefined;
  return me?.role;
}

// Who asks, for the page that tells a refusal from a failure ((auth)/signed-out/page.tsx): their
// role; nobody, where the API refuses them; unread, where it gave no answer.
export async function whoOf(
  asker: Asker,
  catalog: Catalog,
): Promise<Role | "nobody" | "unread"> {
  const role = await roleOf(asker, catalog);
  if (role !== undefined) return role;
  // The API's own refusal, as a call on the server throws it.
  const error: unknown = asker.queryClient.getQueryState(catalog.me.queryKey)?.error;
  return (error as { code?: string } | null | undefined)?.code === "UNAUTHORIZED"
    ? "nobody"
    : "unread";
}

// The company's zone, from the shell's company read; null when it was not answered.
async function zoneOf(
  asker: Asker,
  catalog: Catalog,
  role: Role,
): Promise<string | null> {
  const company = (await asker.made(catalog.company(role))) as
    { timezone?: string; company?: { timezone?: string } } | undefined;
  return (role === "worker" ? company?.company?.timezone : company?.timezone) ?? null;
}

type Plan =
  // Nothing read: a move within the browser, or nobody the API answers for.
  | { kind: "none"; day: null }
  // A person whose office has no such screen, taken to the one theirs has.
  | { kind: "away"; to: string }
  // The answered reads this boundary asked for, and the day the page is served on.
  | { kind: "sent"; day: string | null; state: DehydratedState };

export async function planFirstRead(
  // This request's reads, or null when it is read nothing for (`requestFor`).
  request: { asker: Asker; catalog: Catalog } | null,
  {
    at,
    path,
    shell = false,
    reads,
  }: {
    at: number;
    path?: string;
    shell?: boolean;
    reads?: (role: Role, day: string | null) => Read[];
  },
): Promise<Plan> {
  if (request === null) return { kind: "none", day: null };
  const { asker, catalog } = request;
  const role = await roleOf(asker, catalog);
  if (role === undefined) return { kind: "none", day: null };
  // Before any read of the office's: a worker on an admin's address reads nothing of it.
  if (path !== undefined) {
    const away = landingFor(role, path);
    if (away !== null) return { kind: "away", to: away };
  }
  const day = servedDay(at, await zoneOf(asker, catalog, role));
  const wanted = [
    ...(shell ? shellOf(catalog, role) : []),
    ...(reads?.(role, day) ?? []),
  ];
  await Promise.all(wanted.map((read) => asker.made(read)));
  // Only this boundary's own reads, and only those answered.
  const hashes = new Set(wanted.map((read) => hashKey(read.queryKey)));
  const state = dehydrate(asker.queryClient, {
    shouldDehydrateQuery: (query) =>
      query.state.status === "success" && hashes.has(query.queryHash),
  });
  return { kind: "sent", day, state };
}

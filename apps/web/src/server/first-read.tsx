// A screen's first read, made on the server and sent with the page, so a page opened in
// the browser arrives with its rows instead of drawing placeholders and asking again.
//
// Each page and the office's layout name the reads their screen opens on; they are made
// here through the API's own procedures, by tRPC's caller for the signed-in identity, into
// a query client of this request alone, and handed to the browser's query client under
// the same keys the screens' `useQuery` reads (`dehydrate`, `HydrationBoundary`). So the
// screens, their refreshes and their optimistic writes are the same code as before.
//
// - Who asks: the context is built from this request's own headers exactly as the API's
//   route builds it (handler.ts, callerContext): the identity only as the adapter verifies
//   the session, the company and role only as each call's transaction resolves them. No
//   cookie, address or parameter names a person or a company here.
// - Nothing is shared: the query client, the context and the request id are made once per
//   request (React's `cache`, which lives for one server render) and never at module
//   scope; every office page is dynamic (layout.tsx) and reads this request's headers,
//   and nothing here is put in a cache of Next's. One person's answer cannot reach
//   another's page.
// - A refusal or a failure is not sent: only answered reads are dehydrated, so the screen
//   asks again from the browser and shows its own refusal or failure state. A failure is
//   reported as the route reports one; each call writes its `trader_call` line.
// - A move within the browser (Next's fetch of a screen's payload, not a document) reads
//   nothing here: the screen opens on the browser's cache, or on placeholder rows while it
//   asks, as it did, instead of waiting for the server's read before it moves.
import { randomUUID } from "node:crypto";

import { appRouter, reportingOnError, type AppRouter } from "@trader/api";
import {
  dehydrate,
  hashKey,
  HydrationBoundary,
  QueryClient,
  type FetchQueryOptions,
} from "@tanstack/react-query";
import {
  createTRPCOptionsProxy,
  type TRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache, type ReactNode } from "react";

import { landingFor } from "../app/destinations";
import { NowProvider } from "../app/now";
import type { Instant } from "../app/now-view";
import { PULL_INPUT } from "../app/pull-input";
import type { Role } from "../app/role";
import { localDay } from "../app/url-filters";
import { apiDependencies } from "./api-dependencies";
import { callerContext } from "./handler";

export type Trpc = TRPCOptionsProxy<AppRouter>;
// A read, as a screen's `useQuery` names it: tRPC's options for one procedure and input.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Read = FetchQueryOptions<any, any, any, any>;

type Reads = { trpc: Trpc; queryClient: QueryClient; requestId: string };

// This request's caller and query client, or null for a move within the browser.
const requestReads = cache(async (): Promise<Reads | null> => {
  const asked = await headers();
  // A page the browser loads as a document says so (Fetch Metadata); Next's request for a
  // screen's payload on a move within the browser is a fetch, `empty`. Next keeps its own
  // `rsc` header from a page, so this is what a page can tell them apart by. A browser
  // that sends neither is read for, as a document.
  const dest = asked.get("sec-fetch-dest");
  if (dest !== null && dest !== "document") return null;
  const requestId = randomUUID();
  // Fresh for as long as the browser's own (providers.tsx), so the browser does not ask
  // again for what it was just sent.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
  // Made once, at the first read, and shared by every read of the request.
  let context: ReturnType<typeof callerContext> | undefined;
  const trpc = createTRPCOptionsProxy<AppRouter>({
    router: appRouter,
    queryClient,
    ctx: () =>
      (context ??= callerContext(
        apiDependencies,
        new Headers(asked),
        requestId,
        apiDependencies.logCall,
      )),
  });
  return { trpc, queryClient, requestId };
});

// The instant this request is answered at, and its calendar day: what the page's server
// render reads the time by, what the week a screen opens on is chosen by, and what is
// sent with the page so the browser's first render reads the same (now.tsx). Once per
// request, as the reads are.
export const requestInstant = cache((): Instant => {
  const at = Date.now();
  return { at, day: localDay(new Date(at)) };
});

// One read: its answer, or undefined when it was refused or failed, which the browser then
// asks for itself. An internal failure is reported, as the route's `onError` does.
async function made(reads: Reads, read: Read): Promise<unknown> {
  try {
    return await reads.queryClient.fetchQuery(read);
  } catch (error) {
    const key = read.queryKey[0];
    reportingOnError(
      apiDependencies.reporter,
      reads.requestId,
    )({
      error,
      path: Array.isArray(key) ? key.join(".") : undefined,
      type: "query",
    });
    return undefined;
  }
}

// The signed-in person's role, as `me.get` answers it for this request; undefined when it
// was not read (a move within the browser) or not answered (nobody signed in, a failure).
export async function signedInRole(): Promise<Role | undefined> {
  const reads = await requestReads();
  if (reads === null) return undefined;
  const me = (await made(reads, reads.trpc.me.get.queryOptions())) as
    { role: Role } | undefined;
  return me?.role;
}

// The shell's own reads: who is signed in, and the company's name for the header (an
// admin's from `company.get`, a worker's from their pull).
const SHELL = (trpc: Trpc, role: Role): Read[] => [
  trpc.me.get.queryOptions(),
  role === "worker"
    ? trpc.sync.pull.queryOptions(PULL_INPUT)
    : trpc.company.get.queryOptions(),
];

// The screen at `path`, with its first reads sent along. A person whose office has no such
// screen is taken to the one theirs has (destinations.ts) before anything is drawn or read.
export async function FirstRead({
  path,
  reads,
  shell = false,
  children,
}: {
  path?: string;
  // What the screen opens on, for the signed-in role. Never what only a click needs.
  reads?: (trpc: Trpc, role: Role) => Read[];
  // The office's layout: the shell's reads.
  shell?: boolean;
  children: ReactNode;
}) {
  // Always the same element around the screen, with or without reads: a move within the
  // browser (a filter in the address, a click on the menu) renders the page again with no
  // reads, and a different element here would mount the whole screen anew, its open panel
  // and what is typed in it with it.
  const instant = requestInstant();
  const none = (
    <NowProvider {...instant}>
      <HydrationBoundary state={{ mutations: [], queries: [] }}>
        {children}
      </HydrationBoundary>
    </NowProvider>
  );
  const request = await requestReads();
  if (request === null) return none;
  const role = await signedInRole();
  if (role === undefined) return none;
  if (path !== undefined) {
    const away = landingFor(role, path);
    if (away !== null) redirect(away);
  }
  const wanted = [
    ...(shell ? SHELL(request.trpc, role) : []),
    ...(reads?.(request.trpc, role) ?? []),
  ];
  await Promise.all(wanted.map((read) => made(request, read)));
  // Only this boundary's own reads, and only those answered.
  const hashes = new Set(wanted.map((read) => hashKey(read.queryKey)));
  const state = dehydrate(request.queryClient, {
    shouldDehydrateQuery: (query) =>
      query.state.status === "success" && hashes.has(query.queryHash),
  });
  return (
    <NowProvider {...instant}>
      <HydrationBoundary state={state}>{children}</HydrationBoundary>
    </NowProvider>
  );
}

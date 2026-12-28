// A screen's first read, made on the server and sent with the page, so a page opened in
// the browser arrives with its rows instead of drawing placeholders and asking again.
//
// The reads are made through the API's own procedures, by tRPC's caller for the signed-in
// identity, and handed to the browser under the keys the screens' `useQuery` reads
// (`dehydrate`, `HydrationBoundary`), so a screen's refreshes and optimistic writes need
// no code of their own. What is read, for whom and on which day: first-read-plan.ts.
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
//   reported as the route reports one; each call writes its `trader_call` line. Each read
//   is asked once in a request, a refusal included.
// - A move within the browser (Next's fetch of a screen's payload, not a document) reads
//   nothing here: the screen opens on the browser's cache, or on placeholder rows while it
//   asks, instead of waiting for the server's read before it moves.
// - The day: the company's, in its zone (`company.get`, a worker's pull), never this
//   machine's, which is UTC where it is deployed. No zone read, no day served (now.tsx).
import { randomUUID } from "node:crypto";

import { appRouter, reportingOnError, type AppRouter } from "@trader/api";
import { HydrationBoundary, QueryClient } from "@tanstack/react-query";
import {
  createTRPCOptionsProxy,
  type TRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache, type ReactNode } from "react";

import { NowProvider } from "../app/now";
import { PULL_INPUT } from "../app/pull-input";
import type { Role } from "../app/role";
import { apiDependencies } from "./api-dependencies";
import {
  askerFor,
  planFirstRead,
  requestFor,
  roleOf,
  whoOf,
  type Asker,
  type Catalog,
  type Read,
} from "./first-read-plan";
import { callerContext } from "./handler";

type Trpc = TRPCOptionsProxy<AppRouter>;
export type { Read };

type Reads = { trpc: Trpc; asker: Asker; catalog: Catalog };

// This request's caller and query client, or null for a move within the browser.
const requestReads = cache(async (): Promise<Reads | null> => {
  const asked = await headers();
  return requestFor(asked.get("sec-fetch-dest"), () => {
    const requestId = randomUUID();
    // Fresh for as long as the browser's own (query-client.ts), so the browser does not ask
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
    // An internal failure is reported, as the route's `onError` does.
    const asker = askerFor(queryClient, (error, read) => {
      const key = read.queryKey[0];
      reportingOnError(
        apiDependencies.reporter,
        requestId,
      )({
        error,
        path: Array.isArray(key) ? key.join(".") : undefined,
        type: "query",
      });
    });
    const catalog: Catalog = {
      me: trpc.me.get.queryOptions(),
      company: (role) =>
        role === "worker"
          ? trpc.sync.pull.queryOptions(PULL_INPUT)
          : trpc.company.get.queryOptions(),
    };
    return { trpc, asker, catalog };
  });
});

// The instant this request is answered at: what the page's server render reads the time
// by, and what is sent with the page so the browser's first render reads the same
// (now.tsx). Once per request, as the reads are.
const requestAt = cache((): number => Date.now());

// The signed-in person's role, as `me.get` answers it for this request; undefined when it
// was not read (a move within the browser) or not answered (nobody signed in, a failure).
export async function signedInRole(): Promise<Role | undefined> {
  const reads = await requestReads();
  return reads === null ? undefined : roleOf(reads.asker, reads.catalog);
}

// The same, with why there is none. A move within the browser is made on the API's own refusal
// (session-gate.tsx).
export async function whoAsks(): Promise<Role | "nobody" | "unread"> {
  const reads = await requestReads();
  return reads === null ? "nobody" : whoOf(reads.asker, reads.catalog);
}

// The screen at `path`, with its first reads sent along. A person whose office has no such
// screen is taken to the one theirs has (destinations.ts) before anything is drawn or read.
export async function FirstRead({
  path,
  reads,
  shell = false,
  children,
}: {
  path?: string;
  // What the screen opens on, for the signed-in role and the day the page is served on
  // (null: not known on the server). Never what only a click needs.
  reads?: (trpc: Trpc, role: Role, day: string | null) => Read[];
  // The office's layout: the shell's reads.
  shell?: boolean;
  children: ReactNode;
}) {
  const at = requestAt();
  const request = await requestReads();
  const plan = await planFirstRead(request, {
    at,
    ...(path !== undefined && { path }),
    shell,
    ...(reads !== undefined &&
      request !== null && { reads: (role, day) => reads(request.trpc, role, day) }),
  });
  if (plan.kind === "away") redirect(plan.to);
  // Always the same elements around the screen, with or without reads: a move within the
  // browser (a filter in the address, a click on the menu) renders the page again with no
  // reads, and a different element here would mount the whole screen anew, its open panel
  // and what is typed in it with it.
  return (
    <NowProvider at={at} day={plan.day}>
      <HydrationBoundary
        state={plan.kind === "sent" ? plan.state : { mutations: [], queries: [] }}
      >
        {children}
      </HydrationBoundary>
    </NowProvider>
  );
}

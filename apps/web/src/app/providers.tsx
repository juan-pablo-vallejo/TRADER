"use client";

// The query client and the tRPC client for the office. The
// transformer must match the server's: api core/trpc.ts is the home of that fact (JSON turns Dates
// into strings; superjson keeps them). A mismatch does not throw — it hands every screen a
// string where a Date was sent — so if one side changes, change both. The browser calls the
// same route handler the phone does, with its cookie. A page's first read is made on the
// server and handed to this client under the same keys (server/first-read.tsx); the data
// crosses as React's own payload, which keeps a Date a Date.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createTRPCClient,
  httpBatchLink,
  TRPCClientError,
  type TRPCLink,
} from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import superjson from "superjson";

import { ClerkSessionReset } from "./clerk-session";
import { AppleKeys } from "./mod-key";
import type { Room } from "./name-room";
import { ROLE_COOKIE, ROLE_COOKIE_MAX_AGE, roleFrom, verdict, type Role } from "./role";
import { TRPCProvider } from "./trpc";

import type { AppRouter } from "@trader/api";
import { MAX_BATCH_CALLS } from "@trader/api/contract";

// One client per browser, never at module scope on the server (it would be shared across
// requests) and not thrown away if React suspends during the first render (the vendor's note).
let browserQueryClient: QueryClient | undefined;

function makeQueryClient() {
  // An answer of UNAUTHORIZED or FORBIDDEN is a state the screen shows, not a transient.
  // `networkMode: "always"`: the office is online-only. The library's default
  // pauses a request while the browser reports offline and sends it on reconnect, so a write
  // pressed with no signal would land minutes later, unannounced. Here it fails at once and
  // the screen says so; nothing is queued.
  //
  // The cache, for every screen at once. A list stays fresh for 30 s: going back to a
  // screen within that asks the server nothing. A list is kept for half an hour after its
  // screen is left, so a screen visited before opens on what it last showed, refreshed
  // behind it, and never says "Loading…" again; only a first load has nothing to show,
  // and draws placeholder rows (loading-rows.tsx).
  //
  // Keeping the old rows on screen while a new range loads is each range list's own
  // choice (the schedule's week, the hours' dates: `placeholderData: keepPreviousData`),
  // never a default here: a page about one thing, an invoice or a person's entries, must
  // not show another one's while its own is on the way.
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        networkMode: "always",
        staleTime: 30_000,
        gcTime: 30 * 60_000,
      },
      mutations: { networkMode: "always" },
    },
  });
}

function getQueryClient() {
  if (typeof window === "undefined") return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

// Whether Clerk's provider is around the office (layout.tsx): Clerk's hooks throw outside
// it, so the components that use them (clerk-session.tsx) are drawn only when this is true.
const ClerkOn = createContext(false);
export const useClerkOn = () => useContext(ClerkOn);

// The role this browser last had, as the server read it from its cookie for this page
// (session-frame.tsx): what the menu draws before `me.get` answers (use-role.tsx).
const RoleHint = createContext<Role | null>(null);
export const useRoleHint = () => useContext(RoleHint);

// The hint for the next page. Not a session and not a secret (role.ts).
function keepRole(role: Role | null) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const age = role === null ? 0 : ROLE_COOKIE_MAX_AGE;
  document.cookie = `${ROLE_COOKIE}=${role ?? ""}; Path=/; Max-Age=${age}; SameSite=Lax${secure}`;
}

// How long a call waits for `me.get` before it is sent anyway: nothing here leaves a
// screen on its placeholder rows for good.
const ROLE_WAIT_MS = 5_000;

// In front of the wire: a worker's call for an admin's data is answered here as the API
// would answer it, FORBIDDEN, and never sent; a call made before the role is known waits
// for `me.get`, which the header always asks (role.ts's `verdict`).
// `known` is what the server's own `me.get` answered for this page (first-read.tsx), whose
// answer the browser is handed rather than asks for: from the first call, it is the answer.
function roleLink(hint: Role | null, known: Role | undefined): TRPCLink<AppRouter> {
  let answered: Role | null | undefined = known;
  const waiting = new Set<() => void>();
  const settle = (role: Role | null) => {
    answered = role;
    keepRole(role);
    for (const go of [...waiting]) go();
  };
  return () =>
    ({ op, next }) =>
      observable((observer) => {
        let sent: { unsubscribe: () => void } | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let left = false;
        const go = () => {
          waiting.delete(go);
          clearTimeout(timer);
          if (left) return;
          if (verdict(op.path, answered, hint) === "refuse") {
            observer.error(
              TRPCClientError.from({
                error: {
                  message: "FORBIDDEN",
                  code: -32003,
                  data: { code: "FORBIDDEN", httpStatus: 403, path: op.path },
                },
              }),
            );
            return;
          }
          sent = next(op).subscribe(
            op.path !== "me.get"
              ? observer
              : {
                  next(value) {
                    const data = (value.result as { data?: { role?: string } }).data;
                    settle(roleFrom(data?.role));
                    observer.next(value);
                  },
                  error(error) {
                    // A first answer that is a refusal or a failure: nobody is known to
                    // be signed in, and each call gets the API's own answer.
                    if (answered === undefined) settle(null);
                    observer.error(error);
                  },
                  complete() {
                    observer.complete();
                  },
                },
          );
        };
        if (verdict(op.path, answered, hint) === "wait") {
          waiting.add(go);
          timer = setTimeout(go, ROLE_WAIT_MS);
        } else go();
        return () => {
          left = true;
          waiting.delete(go);
          clearTimeout(timer);
          sent?.unsubscribe();
        };
      });
}

// The room the person's name last took in the header, as the server read it from its
// cookie for this page (name-room.ts): held by the header until the name comes.
const NameRoom = createContext<Room | null>(null);
export const useNameRoom = () => useContext(NameRoom);

export function Providers({
  children,
  clerk,
  role,
  known,
  room,
  apple,
}: {
  children: ReactNode;
  clerk: boolean;
  role: Role | null;
  // The role the server read for this page, when it read one (first-read.tsx).
  known?: Role;
  room: Room | null;
  // Whether the request came from an Apple keyboard's browser (mod-key.ts).
  apple: boolean;
}) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      // `maxItems` is the server's batch cap (the contract's MAX_BATCH_CALLS): a larger set
      // of calls is split into several requests instead of being refused.
      links: [
        roleLink(role, known),
        httpBatchLink({
          url: "/api/trpc",
          transformer: superjson,
          maxItems: MAX_BATCH_CALLS,
        }),
      ],
    }),
  );
  // The server's answer is kept as the next page's hint, as a browser's own answer is.
  useEffect(() => {
    if (known !== undefined) keepRole(known);
  }, [known]);
  return (
    <ClerkOn value={clerk}>
      <RoleHint value={known ?? role}>
        <NameRoom value={room}>
          <AppleKeys value={apple}>
            <QueryClientProvider client={queryClient}>
              <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
                {clerk && <ClerkSessionReset />}
                {children}
              </TRPCProvider>
            </QueryClientProvider>
          </AppleKeys>
        </NameRoom>
      </RoleHint>
    </ClerkOn>
  );
}

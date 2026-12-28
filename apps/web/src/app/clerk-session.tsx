"use client";

// What the office does with a Clerk session: Sign out, what follows when the API refuses its
// person, and emptying what the browser holds when the person changes. Rendered only inside
// Clerk's provider (session-frame.tsx), so only where Clerk is this server's identity;
// account.tsx and session-gate.tsx choose by `useClerkOn`.
import { useAuth, useClerk } from "@clerk/nextjs";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { SIGN_IN_PATH } from "../server/sign-in-paths";
import { signOutOfOffice } from "./clerk-sign-out";
import { codeOf } from "./error-code";
import { useStrings } from "./i18n";
import { useTRPC } from "./trpc";

export function ClerkSignOut({ className }: { className: string | undefined }) {
  const { t } = useStrings();
  const clerk = useClerk();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      className={className}
      onClick={() => void signOutOfOffice(clerk, queryClient, SIGN_IN_PATH)}
    >
      {t.signOut}
    </button>
  );
}

// A call was refused for want of a user (session-gate.tsx). Nobody signed in at Clerk: the
// office leaves. Somebody is: the browser may have sent a session token a moment too old, as
// a laptop that slept does, so a fresh one is asked for and `me.get` with it. Answered, the
// refused reads are asked again and the person's screen stays, a refused write's with what was
// typed; refused again, no company has added them, or the office took their access away, and
// the page they go to says so.
export function ClerkRefusal({ leave, stay }: { leave: () => void; stay: () => void }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const asked = useRef(false);
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      leave();
      return;
    }
    if (asked.current) return;
    asked.current = true;
    void (async () => {
      await getToken({ skipCache: true }).catch(() => null);
      const refused = await queryClient
        .fetchQuery({ ...trpc.me.get.queryOptions(), staleTime: 0 })
        .then(
          () => false,
          (error: unknown) => codeOf(error) === "UNAUTHORIZED",
        );
      if (refused) leave();
      else {
        void queryClient.refetchQueries({
          predicate: (query) => codeOf(query.state.error) === "UNAUTHORIZED",
        });
        stay();
      }
    })();
  }, [isLoaded, isSignedIn, getToken, leave, stay, queryClient, trpc]);
  return null;
}

// Everything the browser holds was answered for one person. When Clerk's user changes while
// the office is on screen, in either direction (signed out in another tab, or everywhere),
// every query is emptied and asked again as whoever is there now: or the last person's name
// would stay in the header, and their rows behind a refusal. The office's own Sign out is
// not seen here: the office has left the page before Clerk says nobody is signed in, so the
// button empties what the browser holds itself (clerk-sign-out.ts). Drawn once, by
// providers.tsx, inside the query client.
export function ClerkSessionReset() {
  const { isLoaded, userId } = useAuth();
  const queryClient = useQueryClient();
  // `undefined` until Clerk has loaded: the first user seen is not a change.
  const last = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isLoaded) return;
    const current = userId ?? null;
    if (last.current !== undefined && last.current !== current) {
      void queryClient.resetQueries();
    }
    last.current = current;
  }, [isLoaded, userId, queryClient]);
  return null;
}

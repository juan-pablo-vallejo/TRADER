"use client";

// What the office shows of a Clerk session: Sign out, and what a person sees when the API
// refuses them. Rendered only inside Clerk's provider (session-frame.tsx), so only where
// Clerk is this server's identity; account.tsx and failure.tsx choose by
// `useClerkOn`. A person can hold a Clerk session and still be nobody here — their number is
// added by no company, or the office deactivated them: the API answers 401 either way, and the
// screen says so and offers the one useful step, signing out, instead of a sign-in link that
// would only return them here.
import { useAuth, useClerk } from "@clerk/nextjs";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { SIGN_IN_PATH, signInFrom } from "../server/sign-in-paths";
import { signOutOfOffice } from "./clerk-sign-out";
import controls from "./controls.module.css";
import { EmptyState } from "./empty-state";
import { useStrings } from "./i18n";

export function ClerkSignOut() {
  const { t } = useStrings();
  const clerk = useClerk();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      className={controls.textAction}
      onClick={() => void signOutOfOffice(clerk, queryClient, SIGN_IN_PATH)}
    >
      {t.signOut}
    </button>
  );
}

// The way in for a person found signed out here: sign-in, told where they were, so
// the sign-in page returns them to this screen with its filters as the address holds them.
function useSignInHref(): string {
  const path = usePathname();
  const query = useSearchParams().toString();
  return signInFrom(query === "" ? path : `${path}?${query}`);
}

// The header's place for the person, when `me.get` was refused.
export function ClerkHeaderRefused({ className }: { className: string | undefined }) {
  const { t } = useStrings();
  const { isLoaded, isSignedIn } = useAuth();
  const signIn = useSignInHref();
  if (!isLoaded) return null;
  if (isSignedIn) return <ClerkSignOut />;
  return (
    <a className={className} href={signIn}>
      {t.signIn}
    </a>
  );
}

// A screen's empty state, when its query was refused for want of a user.
export function ClerkRefused() {
  const { t } = useStrings();
  const { isLoaded, isSignedIn } = useAuth();
  const signIn = useSignInHref();
  if (!isLoaded) return null;
  if (isSignedIn) {
    return <EmptyState text={t.signInNotAdded} action={<ClerkSignOut />} />;
  }
  return (
    <EmptyState text={t.signInToContinue} action={<a href={signIn}>{t.signIn}</a>} />
  );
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

// Signing out in the office, the one way out of it (clerk-session.tsx, clerk-passkeys.tsx).
// Everything the browser holds was answered for the person signing out, and Back would draw
// their last screen from it, before the server is asked anything. So it is emptied, and only
// once Clerk has signed them out: by then the office has left the page, and no screen of it
// asks again. The pages Next keeps for Back carry the same answers; Clerk has the router drop
// them before its sign-out ends (@clerk/nextjs 7.9.25, onAfterSetActive, read 2026-12-23). A
// sign-out that failed empties nothing: they are still signed in.
//
// Clerk loads after the page is drawn, and a sign-out asked for sooner it answers at once and
// does later (@clerk/react 6.18.6, premountMethodCalls, read 2026-12-24): emptied then, the
// screens would ask for everything again as the person leaving. So it is waited for first.
//
// Something typed and not saved goes with the session, so before any of it the page's question
// is asked (leave-guard.ts), and a no signs nobody out. A panel asks in the page: the sign-out
// goes on from its answer.
import type { QueryClient } from "@tanstack/react-query";

import { mayLeave } from "./leave-guard";

// Whether the person pressed Sign out on this page of the browser's: Back then leads to plain
// sign-in, which promises to open nothing again (session-gate.tsx). A sign-in ends in a fresh
// page, and the answer with it.
let onPurpose = false;
export const signedOutOnPurpose = (): boolean => onPurpose;

export async function signOutOfOffice(
  clerk: {
    loaded: boolean;
    on: (event: "status", told: () => void, options: { notify: boolean }) => void;
    signOut: (options: { redirectUrl: string }) => Promise<void>;
  },
  kept: QueryClient,
  redirectUrl: string,
): Promise<void> {
  const end = async () => {
    if (!clerk.loaded) {
      await new Promise<void>((done) => {
        const told = () => {
          if (clerk.loaded) done();
        };
        clerk.on("status", told, { notify: true });
      });
    }
    onPurpose = true;
    try {
      await clerk.signOut({ redirectUrl });
    } catch (error) {
      onPurpose = false;
      throw error;
    }
    kept.clear();
  };
  if (mayLeave(redirectUrl, window.location.href, () => void end())) await end();
}

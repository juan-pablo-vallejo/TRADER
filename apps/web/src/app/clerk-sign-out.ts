// Signing out in the office, the one way out of it (clerk-session.tsx, clerk-passkeys.tsx).
// Everything the browser holds was answered for the person signing out, and Back would draw
// their last screen from it, before the server is asked anything. So it is emptied, and only
// once Clerk has signed them out: by then the office has left the page, and no screen of it
// asks again. The pages Next keeps for Back carry the same answers; Clerk has the router drop
// them before its sign-out ends (@clerk/nextjs 7.9.25, onAfterSetActive, read 2026-12-23). A
// sign-out that failed empties nothing: they are still signed in.
import type { QueryClient } from "@tanstack/react-query";

export async function signOutOfOffice(
  clerk: { signOut: (options: { redirectUrl: string }) => Promise<void> },
  kept: QueryClient,
  redirectUrl: string,
): Promise<void> {
  await clerk.signOut({ redirectUrl });
  kept.clear();
}

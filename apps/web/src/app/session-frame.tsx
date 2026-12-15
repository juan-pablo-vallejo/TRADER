// `@clerk/localizations` is pinned to the release built on the same `@clerk/shared` that
// `@clerk/nextjs` uses: move the two together.
import { esMX } from "@clerk/localizations";
import { ClerkProvider } from "@clerk/nextjs";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import { clerkEnv } from "../server/clerk-env";
import { NONCE_HEADER } from "../server/csp";
import { identityMode } from "../server/identity-mode";
import { OFFICE_HOME, SIGN_IN_PATH } from "../server/sign-in-paths";
import { requestLanguage } from "./i18n/server";
import { ROOM_COOKIE, roomFrom } from "./name-room";
import { Providers } from "./providers";
import { ROLE_COOKIE, roleFrom, type Role } from "./role";

// What the office and the sign-in page share and the public pages never load: the query
// client, and Clerk's provider where Clerk is this server's identity and its keys are
// present (server/identity-mode.ts, clerk-env.ts). Under the development identity, and in
// a build with no keys, nothing of Clerk is rendered or loaded. The publishable key is
// handed over as a prop, read on the server per request, so it never depends on what a
// build inlined.
export async function SessionFrame({
  children,
  known,
}: {
  children: ReactNode;
  // The role the server read for this page, when it read one (first-read.tsx).
  known?: Role;
}) {
  // The request's nonce (proxy.ts), for the script Clerk's provider adds; absent on a
  // development server, which sets no policy.
  const asked = await headers();
  const nonce = asked.get(NONCE_HEADER) ?? undefined;
  // Whose keyboard: which key the office's hints name (mod-key.ts).
  const apple = /Mac|iPhone|iPad/.test(asked.get("user-agent") ?? "");
  const env = identityMode(process.env) === "clerk" ? clerkEnv(process.env) : null;
  // The role this browser last had, for the first paint and the first calls (role.ts).
  const jar = await cookies();
  const role = roleFrom(jar.get(ROLE_COOKIE)?.value);
  // The room the person's name last took in the header (name-room.ts).
  const room = roomFrom(jar.get(ROOM_COOKIE)?.value);
  const inside = (
    <Providers
      clerk={env !== null}
      role={role}
      {...(known !== undefined && { known })}
      room={room}
      apple={apple}
    >
      {children}
    </Providers>
  );
  if (env === null) return inside;
  // What Clerk draws itself, in the person's language: the sign-in form is the office's
  // own, so that is only what Clerk shows over the office when it must ask again. English
  // is Clerk's default; its Spanish is the Latin American one, as the crew's is.
  const language = await requestLanguage();
  return (
    <ClerkProvider
      publishableKey={env.publishableKey}
      nonce={nonce}
      // Clerk's SDK reports usage to a host of its own from a development instance;
      // the policy admits no such host, and nothing here needs it sent.
      telemetry={false}
      localization={language === "es" ? esMX : undefined}
      signInUrl={SIGN_IN_PATH}
      signInFallbackRedirectUrl={OFFICE_HOME}
      afterSignOutUrl={SIGN_IN_PATH}
    >
      {inside}
    </ClerkProvider>
  );
}

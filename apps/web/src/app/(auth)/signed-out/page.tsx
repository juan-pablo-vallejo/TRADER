import { auth } from "@clerk/nextjs/server";
import { whatsAppLink } from "@trader/api/contract";
import type { Viewport } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { clerkEnv } from "../../../server/clerk-env";
import { whoAsks } from "../../../server/first-read";
import { DEV_EMAIL_COOKIE } from "../../../server/identity";
import { identityMode } from "../../../server/identity-mode";
import { devSignInFrom, returnPath, UNSAVED } from "../../../server/sign-in-paths";
import { HOME } from "../../(public)/home-content";
import { AskOffice } from "../../ask-office";
import { FocusedHeading } from "../../focused-heading";
import { requestStrings, titled } from "../../i18n/server";
import { BRAND_NAVY } from "../../theme";
import styles from "../auth.module.css";
import { SignInFrame } from "../sign-in-frame";
import { SignInForm } from "../sign-in/sign-in-form";
import { NotAddedSignOut } from "./not-added-sign-out";
import { reopens } from "./reopens";

// Where the office sends a browser it found nobody in (session-gate.tsx), in sign-in's
// frame. Which of two it is is asked here, on the server:
//
// - nobody is signed in: "You are signed out", what opens again, that something typed is
//   lost when it is, and sign-in's own form, which goes back to exactly that address;
// - somebody is, and no company has added them, or the office took their access away: the API
//   answers 401 either way. The page says so, with the office's WhatsApp and Sign out, and no
//   form, which would only bring them back here.
//
// Where somebody is and who they are could not be read, neither is known: the page says that it
// failed, with the way to try again.
//
// Somebody the API does answer, signed in again on another tab, goes on to the address. It
// exists under either identity (identity-mode.ts): the development one has its own way in.
export const dynamic = "force-dynamic";

// The browser's own bar takes the navy, as on sign-in.
export const viewport: Viewport = { themeColor: BRAND_NAVY };

// Whether this request carries somebody's sign-in, whoever they are to the API.
const holdsSignIn = cache(async (): Promise<boolean> => {
  if (identityMode(process.env) === "dev") return (await cookies()).has(DEV_EMAIL_COOKIE);
  return clerkEnv(process.env) !== null && (await auth()).userId !== null;
});

export async function generateMetadata() {
  if (!(await holdsSignIn())) return titled((t) => t.signedOut.title);
  const unread = (await whoAsks()) === "unread";
  return titled((t) => (unread ? t.pageError : t.notAdded.title));
}

export default async function SignedOutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t } = await requestStrings();
  const asked = await searchParams;
  const returnTo = returnPath(asked.redirect_url);
  const who = await whoAsks();
  if (who !== "nobody" && who !== "unread") redirect(returnTo);
  const askHref = whatsAppLink(HOME.phone);
  if (await holdsSignIn()) {
    if (who === "unread") {
      return (
        <SignInFrame help={false}>
          <FocusedHeading className={styles.heading}>{t.pageError}</FocusedHeading>
          <p className={styles.said}>{t.loadFailedHelp}</p>
          <a className={styles.send} href={returnTo}>
            {t.tryAgain}
          </a>
          <NotAddedSignOut />
        </SignInFrame>
      );
    }
    return (
      <SignInFrame help={false}>
        <FocusedHeading className={styles.heading}>{t.notAdded.title}</FocusedHeading>
        <p className={styles.said}>{t.notAdded.ask}</p>
        {askHref !== null && (
          <AskOffice href={askHref} label={t.get.askOnWhatsApp} className={styles.ask} />
        )}
        <NotAddedSignOut />
      </SignInFrame>
    );
  }
  const title = t.signedOut.title;
  const says = [
    reopens(returnTo, t),
    ...(asked[UNSAVED] === "1" ? [t.signedOut.notSaved] : []),
  ];
  if (identityMode(process.env) === "clerk" && clerkEnv(process.env) !== null) {
    return (
      <SignInFrame>
        <SignInForm
          returnTo={returnTo}
          askHref={askHref}
          googleBack={null}
          ended={{ title, says }}
        />
      </SignInFrame>
    );
  }
  return (
    <SignInFrame>
      <div className={styles.fields}>
        <FocusedHeading className={styles.heading}>{title}</FocusedHeading>
        {says.map((line) => (
          <p key={line} className={styles.helper}>
            {line}
          </p>
        ))}
        {identityMode(process.env) === "dev" ? (
          <a className={styles.send} href={devSignInFrom(returnTo)}>
            {t.signIn}
          </a>
        ) : (
          <p className={styles.helper}>{t.signInNotSetUp}</p>
        )}
      </div>
    </SignInFrame>
  );
}

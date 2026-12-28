import type { ReactNode } from "react";

import { FirstRead, signedInRole } from "../../server/first-read";
import { FootPlace } from "../foot-bar";
import { Header } from "../header";
import { requestStrings } from "../i18n/server";
import { MAIN_ID } from "../main-id";
import { KeyboardRows } from "../keyboard-rows";
import { SessionFrame } from "../session-frame";
import { SessionGate } from "../session-gate";
import styles from "../shell.module.css";
import { RoleHome } from "../use-role";
// The band's title is in their display face (page-header.tsx).
import "../brand-fonts.css";

// The office: the header with the role's screens as tabs, and one screen under it, whose
// title row completes the navy block (page-header.tsx). Every page is dynamic, so the
// identity mode and the keys are read per request (session-frame.tsx), and so is every
// first read made on the server (first-read.tsx): no page is rendered once and served to
// another.
export const dynamic = "force-dynamic";

// The skip link is the page's first stop: the header and its tabs are passed in one press,
// to the screen itself. The shell's own reads (who is signed in, the company's name) come
// with the page, and the role the server read is the tabs' from the first paint. All of it
// stands inside the gate, which draws no office for nobody (session-gate.tsx).
export default async function OfficeLayout({ children }: { children: ReactNode }) {
  const { t } = await requestStrings();
  const role = await signedInRole();
  return (
    <SessionFrame {...(role !== undefined && { known: role })}>
      <FirstRead shell>
        <SessionGate>
          <a className={styles.skip} href={`#${MAIN_ID}`}>
            {t.skipToContent}
          </a>
          <Header />
          <div className={styles.shell}>
            <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
              <RoleHome>{children}</RoleHome>
              <FootPlace />
            </main>
          </div>
          <KeyboardRows />
        </SessionGate>
      </FirstRead>
    </SessionFrame>
  );
}

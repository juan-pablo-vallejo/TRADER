import type { Metadata } from "next";
import { headers } from "next/headers";

import { whatsAppLink } from "@trader/api/contract";

import { appLinks, deviceOf, otherStore } from "../../../server/app-links";
import controls from "../../controls.module.css";
import { requestStrings } from "../../i18n/server";
import styles from "../../shell.module.css";
import { HOME } from "../home-content";
import { PublicBand } from "../public-band";
import { homeHref } from "../../../server/sign-in-paths";

// `/get`: where an invitation's message points. In the phone's language, one button for
// this phone: the TestFlight link on an iPhone, the Play testing link on Android, and both
// on anything else. A phone shown its own store alone also gets a quiet link to the other's. The two links are public variables (server/app-links.ts); with one
// unset the page says to ask the office instead of drawing a button that goes nowhere.
// A public page: nothing of Clerk, and nothing loaded from another host.
export const dynamic = "force-dynamic";

// The title names TRADER already, so the layout's "· TRADER" is not added after it.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestStrings();
  return { title: { absolute: t.get.title } };
}

export default async function GetTheApp() {
  const { t } = await requestStrings();
  const device = deviceOf((await headers()).get("user-agent"));
  const links = appLinks(process.env);
  const shown = (["ios", "android"] as const).filter(
    (kind) => device === "other" || device === kind,
  );
  const missing = shown.some((kind) => links[kind] === null);
  const other = otherStore(device);
  const otherHref = other === null ? null : links[other];
  const ask = whatsAppLink(HOME.phone);
  return (
    <>
      <PublicBand title={t.get.title} />
      <main className={styles.column}>
        <div className={styles.home}>
          <p className={`body ${styles.about}`}>{t.get.explain}</p>
          {/* A store's button where its link is set; where it is not, a line at the
              page's measure saying to ask the office. */}
          {shown.some((kind) => links[kind] !== null) && (
            <div className={styles.ways}>
              {shown.map((kind) => {
                const href = links[kind];
                return href === null ? null : (
                  <a key={kind} className={controls.primary} href={href} rel="noreferrer">
                    {kind === "ios" ? t.get.iphone : t.get.android}
                  </a>
                );
              })}
            </div>
          )}
          {shown.map((kind) =>
            links[kind] === null ? (
              <p key={kind} className={`body ${styles.about}`}>
                <strong>{kind === "ios" ? t.get.iphone : t.get.android}.</strong>{" "}
                {t.get.askOffice}
              </p>
            ) : null,
          )}
          {/* Under a missing link, the way to ask: the office's WhatsApp, once, where it
              has a number (home-content.ts); with none, the line above says it all. */}
          {missing && ask !== null && (
            <a
              className={controls.linkTarget}
              href={ask}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.get.askOnWhatsApp}
            </a>
          )}
          {other !== null && otherHref !== null && (
            <a className={controls.linkTarget} href={otherHref} rel="noreferrer">
              {other === "android" ? t.get.otherAndroid : t.get.otherIphone}
            </a>
          )}
          {shown.includes("android") && (
            <p className={`secondary ${styles.about}`}>{t.get.androidNote}</p>
          )}
          <p className={`secondary ${styles.about}`}>{t.get.thenSignIn}</p>
          <a className={controls.linkTarget} href={homeHref(process.env)}>
            {t.get.home}
          </a>
        </div>
      </main>
    </>
  );
}

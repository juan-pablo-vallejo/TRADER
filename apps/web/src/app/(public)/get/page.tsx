import type { Metadata } from "next";
import { headers } from "next/headers";

import { whatsAppLink } from "@trader/api/contract";

import { appLinks, deviceOf, otherStore } from "../../../server/app-links";
import { homeHref } from "../../../server/sign-in-paths";
import { AskOffice } from "../../ask-office";
import controls from "../../controls.module.css";
import { requestStrings } from "../../i18n/server";
import shell from "../../shell.module.css";
import { HOME } from "../home-content";
import { PublicBand } from "../public-band";
import styles from "./get.module.css";

// `/get`: where an invitation's message points. In the phone's language, one button for
// this phone, the page's main one: the TestFlight link on an iPhone, the Play testing link
// on Android, with a quiet link under it to the other's. Anything else is shown both, a
// line for each: the phone, its button, and beside Android's the note its link needs. The
// two links are public variables (server/app-links.ts); with one unset the page says so in
// the button's place and to ask the office, never a button that goes nowhere.
// A public page: nothing of Clerk, and nothing loaded from another host.
export const dynamic = "force-dynamic";

// The title names TRADER already, so the layout's "· TRADER" is not added after it.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await requestStrings();
  return { title: { absolute: t.get.title } };
}

// The two phones by the names their makers give them, the same in every language.
const PHONES = { ios: "iPhone", android: "Android" } as const;
type Phone = keyof typeof PHONES;

export default async function GetTheApp() {
  const { t } = await requestStrings();
  const s = t.get;
  const device = deviceOf((await headers()).get("user-agent"));
  const links = appLinks(process.env);
  const store = (phone: Phone) => (phone === "ios" ? s.iphone : s.android);
  const ask = whatsAppLink(HOME.phone);
  const askIt = ask !== null && (
    <AskOffice
      href={ask}
      label={s.askOnWhatsApp}
      className={`${controls.secondary} ${styles.ask}`}
    />
  );
  const other = otherStore(device);
  const otherHref = other === null ? null : links[other];
  return (
    <>
      <PublicBand title={s.title} />
      <main className={shell.column}>
        <div className={styles.get}>
          <p>{s.explain}</p>
          {device === "other" ? (
            <>
              <ul className={styles.phones}>
                {(Object.keys(PHONES) as Phone[]).map((phone) => {
                  const href = links[phone];
                  return (
                    <li key={phone}>
                      <h2 className="body-strong">{PHONES[phone]}</h2>
                      {href === null ? (
                        <p className={styles.missing}>{s.linkMissing}</p>
                      ) : (
                        <a
                          className={`${controls.secondary} ${styles.store}`}
                          href={href}
                          rel="noreferrer"
                        >
                          {store(phone)}
                        </a>
                      )}
                      {phone === "android" && (
                        <p className={styles.note}>{s.androidNote}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {(links.ios === null || links.android === null) && (
                <div className={styles.asking}>
                  <p>{s.askOffice}</p>
                  {askIt}
                </div>
              )}
            </>
          ) : links[device] === null ? (
            <div className={styles.none}>
              <p>
                <strong>{store(device)}.</strong> {s.linkMissing} {s.askOffice}
              </p>
              {askIt}
            </div>
          ) : (
            <a
              className={`${controls.primary} ${styles.own}`}
              href={links[device]}
              rel="noreferrer"
            >
              {store(device)}
            </a>
          )}
          {device === "android" && <p className={styles.note}>{s.androidNote}</p>}
          <p>{s.thenSignIn}</p>
          <div className={styles.elsewhere}>
            {otherHref !== null && (
              <a className={controls.linkTarget} href={otherHref} rel="noreferrer">
                {other === "android" ? s.otherAndroid : s.otherIphone}
              </a>
            )}
            <a className={controls.linkTarget} href={homeHref(process.env)}>
              {s.home}
            </a>
          </div>
        </div>
      </main>
    </>
  );
}

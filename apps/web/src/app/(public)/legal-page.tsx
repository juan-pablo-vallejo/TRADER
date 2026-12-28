import { formatters } from "../format";
import { requestStrings } from "../i18n/server";
import { ToneIcon } from "../status-badge";
import { PublicBand } from "./public-band";
import {
  APPROVED,
  LAST_CHANGED,
  OPERATOR,
  PRIVACY_CONTACT,
  type Document,
} from "./legal-content";
import type { Language } from "../i18n/language";
import { homeHref } from "../../server/sign-in-paths";
import { LegalContents } from "./legal-contents";
import styles from "./legal.module.css";

// The privacy policy and the terms are one page drawn twice: a title, the day the words
// last changed, the sections, who operates TRADER and how to reach them, and the way to
// the other document, the homepage and the other language. Its parts are listed once more,
// each a link to its heading (legal-contents.tsx): beside the text where the window has
// the room, folded over it where it has not. Until the owner has approved the words the
// page says it is a draft, and names what is still to come.
export async function LegalPage({
  document,
  other,
}: {
  document: Record<Language, Document>;
  other: {
    href: string;
    label: (t: Awaited<ReturnType<typeof requestStrings>>["t"]) => string;
  };
}) {
  const { t, language } = await requestStrings();
  const doc = document[language];
  const f = formatters(language, t);
  const parts = [
    ...doc.sections.map(({ id, heading }) => ({ id, heading })),
    { id: "operator", heading: t.legal.operator },
  ];
  return (
    <>
      <PublicBand title={doc.title} />
      <main className={styles.page}>
        <LegalContents title={t.legal.onThisPage} parts={parts} />
        <article className={styles.legal}>
          <p className="secondary">{t.legal.lastChanged(f.day(LAST_CHANGED))}</p>
          {!APPROVED && (
            <p className={styles.draft} role="note">
              <ToneIcon tone="attention" size={16} />
              {t.legal.draft}
            </p>
          )}
          <LegalContents title={t.legal.onThisPage} parts={parts} folded />
          <p className="body">{doc.intro}</p>
          {doc.sections.map((section) => (
            <section key={section.id}>
              <h2 id={section.id} className="heading">
                {section.heading}
              </h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="body">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
          <section>
            <h2 id="operator" className="heading">
              {t.legal.operator}
            </h2>
            <p className="body">
              {OPERATOR ?? t.legal.operatorToCome}
              {PRIVACY_CONTACT !== null && (
                <>
                  {" · "}
                  <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>
                </>
              )}
            </p>
            {PRIVACY_CONTACT === null && <p className="body">{t.legal.contactToCome}</p>}
          </section>
          <p className={styles.legalLinks}>
            <a href={other.href}>{other.label(t)}</a>
            <a href={homeHref(process.env)}>{t.get.home}</a>
          </p>
        </article>
      </main>
    </>
  );
}

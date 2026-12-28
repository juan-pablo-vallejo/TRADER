"use client";

// What a visitor sees in place of a page that could not be shown: a wrong address
// (public-not-found.tsx) or a page that threw (error.tsx). One title, which the focus starts
// at, one sentence, one main way on, a second one outlined, and under a line the reference
// for support: the address asked for, or the error's code. Under the public pages' band the
// band has the title, and none is drawn here. The office's own is (office)/no-page.tsx.
import Link from "next/link";
import { usePathname } from "next/navigation";

import controls from "./controls.module.css";
import { FocusedHeading } from "./focused-heading";
import { useStrings } from "./i18n";
import styles from "./status-screen.module.css";

type Action =
  | { label: string; href: string; primary?: boolean }
  | { label: string; onClick: () => void; primary?: boolean };

export function StatusScreen({
  code,
  title,
  body,
  actions,
  reference,
  banded = false,
}: {
  code?: string;
  title: string;
  body: string;
  actions: Action[];
  // Said after the label "Reference"; the address shown when not given.
  reference?: string;
  // The title stands on the band over this.
  banded?: boolean;
}) {
  const { t } = useStrings();
  const path = usePathname();
  return (
    <main className={styles.screen}>
      <title>{`${title} · TRADER`}</title>
      {!banded && <FocusedHeading className={styles.title}>{title}</FocusedHeading>}
      <p className={styles.body}>{body}</p>
      <div className={styles.actions}>
        {actions.map((action) => {
          const className = action.primary ? controls.primary : controls.secondary;
          return "href" in action ? (
            <Link key={action.label} className={className} href={action.href}>
              {action.label}
            </Link>
          ) : (
            <button
              key={action.label}
              type="button"
              className={className}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          );
        })}
      </div>
      <p className={styles.reference}>
        {code !== undefined && `${code} · `}
        {t.fallback.reference}: <code>{reference ?? path}</code>
      </p>
    </main>
  );
}

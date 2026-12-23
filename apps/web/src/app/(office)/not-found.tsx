"use client";

// A wrong address for a person of the office, under its own header and menu and under the
// band, as every office screen opens (a page of the office that is not there, and any other
// address a signed-in person asks for: ../[...missing]/not-found.tsx): what happened on the
// band, then on the page's left edge the way on (back where the person was, or to Today)
// and the address asked for.
import Link from "next/link";
import { usePathname } from "next/navigation";

import controls from "../controls.module.css";
import { useStrings } from "../i18n";
import { PageHeader } from "../page-header";

export default function OfficeNotFound() {
  const { t } = useStrings();
  const path = usePathname();
  return (
    <>
      {/* The tab's name and the focus say the page changed, as the screen it replaces did. */}
      <title>{`${t.fallback.notFoundTitle} · TRADER`}</title>
      <PageHeader
        title={t.fallback.notFoundTitle}
        lead={t.fallback.notFoundCode}
        focusTitle
      />
      <p className="body">{t.fallback.notFoundBody}</p>
      <div className={controls.actions}>
        <Link className={controls.primary} href="/today">
          {t.fallback.goToToday}
        </Link>
        <button
          type="button"
          className={controls.secondary}
          onClick={() => window.history.back()}
        >
          {t.fallback.goBack}
        </button>
      </div>
      {/* The address on its own, for whoever is asked about it, in the page's own face. */}
      <p className="secondary">
        {t.fallback.reference}: <span>{path}</span>
      </p>
    </>
  );
}

"use client";

// A wrong address for a person of the office (a page of the office that is not there, and any
// other address a signed-in person asks for: ../[...missing]/not-found.tsx): the way to Today,
// back where the person was, and the address asked for.
import Link from "next/link";
import { usePathname } from "next/navigation";

import controls from "../controls.module.css";
import { useStrings } from "../i18n";
import { NoPage } from "./no-page";

export default function OfficeNotFound() {
  const { t } = useStrings();
  const path = usePathname();
  return (
    <NoPage
      title={t.fallback.notFoundTitle}
      body={t.fallback.notFoundBody}
      reference={
        <>
          {t.fallback.notFoundCode} · {t.fallback.reference}: <span>{path}</span>
        </>
      }
    >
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
    </NoPage>
  );
}

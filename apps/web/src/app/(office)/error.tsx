"use client";

// A screen of the office that threw: inside the office's layout, so its header and tabs stay
// and the person can go elsewhere. `retry` asks for the route again and renders it; a write
// that failed answered through its own result note. The reference is the error's digest, the
// id the server's log carries, or the address where there is none.
import Link from "next/link";
import { usePathname } from "next/navigation";

import controls from "../controls.module.css";
import { useStrings } from "../i18n";
import { NoPage } from "./no-page";

export default function OfficeError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useStrings();
  const path = usePathname();
  return (
    <NoPage
      title={t.pageError}
      body={t.pageErrorHelp}
      reference={
        <>
          {t.fallback.reference}: <span>{error.digest ?? path}</span>
        </>
      }
    >
      <button type="button" className={controls.primary} onClick={retry}>
        {t.fallback.tryAgain}
      </button>
      <Link className={controls.secondary} href="/today">
        {t.fallback.goToToday}
      </Link>
    </NoPage>
  );
}

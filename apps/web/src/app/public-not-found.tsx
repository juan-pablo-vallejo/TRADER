"use client";

// A wrong address, as a visitor sees it: nothing of the office, and the way on is the
// homepage, then Team sign-in for someone who works here.
import { useStrings } from "./i18n";
import { StatusScreen } from "./status-screen";

export function PublicNotFound({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  return (
    <StatusScreen
      code={t.fallback.notFoundCode}
      title={t.fallback.notFoundTitle}
      body={t.fallback.notFoundBody}
      actions={[
        { label: t.fallback.goHome, href: "/", primary: true },
        { label: t.teamSignIn, href: signInHref },
      ]}
    />
  );
}

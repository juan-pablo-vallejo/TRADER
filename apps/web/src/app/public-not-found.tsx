"use client";

// A wrong address, as a visitor sees it: nothing of the office, and the way on is the
// homepage, then Team sign-in for someone who works here. `banded`: under the public pages'
// band, which has the title ([...missing]/not-found.tsx).
import { useStrings } from "./i18n";
import { StatusScreen } from "./status-screen";

export function PublicNotFound({
  signInHref,
  banded = false,
}: {
  signInHref: string;
  banded?: boolean;
}) {
  const { t } = useStrings();
  return (
    <StatusScreen
      code={t.fallback.notFoundCode}
      title={t.fallback.notFoundTitle}
      body={t.fallback.notFoundBody}
      banded={banded}
      actions={[
        { label: t.fallback.goHome, href: "/", primary: true },
        { label: t.teamSignIn, href: signInHref },
      ]}
    />
  );
}

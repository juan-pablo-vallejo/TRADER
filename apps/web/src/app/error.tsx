"use client";

// A page that threw, the public pages', sign-in's, or a layout: the visitor's own failure
// page, with nothing of the office and no way to it, since whoever reads it may be nobody
// yet. The office's screens have their own, under its header ((office)/error.tsx). What
// happened, that nothing was changed, and the two ways on. `retry` asks for the route again
// and renders it. The reference is the error's digest, the id the server's log carries, when
// there is one.
import { useStrings } from "./i18n";
import { StatusScreen } from "./status-screen";

export default function RouteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useStrings();
  return (
    <StatusScreen
      title={t.pageError}
      body={t.fallback.publicErrorBody}
      actions={[
        { label: t.fallback.tryAgain, onClick: retry, primary: true },
        { label: t.fallback.goHome, href: "/" },
      ]}
      {...(error.digest !== undefined && { reference: error.digest })}
    />
  );
}

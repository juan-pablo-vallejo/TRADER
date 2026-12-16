"use client";

// A public page that threw: the visitor's own failure page, with nothing of the office. No
// label over it; what happened, that nothing was changed, and the two ways on. The
// reference is the error's digest, the id the server's log carries, when there is one.
import { useStrings } from "../i18n";
import { StatusScreen } from "../status-screen";

export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useStrings();
  return (
    <StatusScreen
      title={t.pageError}
      body={t.fallback.publicErrorBody}
      actions={[
        { label: t.fallback.tryAgain, onClick: reset, primary: true },
        { label: t.fallback.goHome, href: "/" },
      ]}
      {...(error.digest !== undefined && { reference: error.digest })}
    />
  );
}

"use client";

// The route's error boundary: what a screen shows when rendering it throws. The office
// places it inside its own layout ((office)/error.tsx), so the header and menu stay. `retry`
// asks for the route again and renders it; a write that failed answered through its own
// result note. The reference is the error's digest, the id the server's log carries, when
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
      body={t.pageErrorHelp}
      actions={[
        { label: t.fallback.tryAgain, onClick: retry, primary: true },
        { label: t.fallback.goToToday, href: "/today" },
      ]}
      {...(error.digest !== undefined && { reference: error.digest })}
    />
  );
}

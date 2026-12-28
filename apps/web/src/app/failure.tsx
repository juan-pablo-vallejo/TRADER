// What a screen shows when its query fails. UNAUTHORIZED is nobody's screen: the office is
// leaving it for the signed-out page (session-gate.tsx), and nothing is drawn meanwhile.
// FORBIDDEN is a state, said with the way to the person's own screen; anything else is the
// attention banner.
import { ToneIcon } from "./status-badge";
import controls from "./controls.module.css";
import { EmptyState } from "./empty-state";
import { codeOf } from "./error-code";
import { useStrings } from "./i18n";
import { WORKER_HOME } from "./role";
import says from "./says-no.module.css";
import { useCompanyZone } from "./use-company-zone";

export { codeOf, EmptyState };

// `onRetry` refetches the query that failed: a failed read changed nothing, so the screen says
// so and offers the one useful step. `title`: what did not load, where it is not the page.
export function Failure({
  title,
  error,
  onRetry,
  said,
}: {
  title?: string;
  error: unknown;
  // Handed on by every screen, and read by none of this: the way in is the signed-out page's.
  signInHref: string;
  onRetry?: () => void;
  // What could not be done, and the step, in one sentence each, where it is not the page that
  // did not load (Hours' export file).
  said?: string;
}) {
  const { t } = useStrings();
  const code = codeOf(error);
  if (code === "UNAUTHORIZED") return null;
  // What it is, and where the person's own screen is: a worker's office opens on their
  // own Today (role.ts).
  if (code === "FORBIDDEN") {
    return (
      <>
        <p className={`body ${says.body}`}>{t.adminsOnly}</p>
        <div className={says.ways}>
          <a className={controls.primary} href={WORKER_HOME}>
            {t.fallback.goToToday}
          </a>
        </div>
      </>
    );
  }
  return (
    <div className={controls.banner} role="alert">
      <p className={`body-strong ${controls.bannerHead}`}>
        <ToneIcon tone="problem" size={16} />
        {said ?? title ?? t.loadFailed}
      </p>
      {said === undefined && <p className="secondary">{t.loadFailedHelp}</p>}
      {onRetry !== undefined && (
        <button type="button" className={controls.secondary} onClick={onRetry}>
          {t.tryAgain}
        </button>
      )}
    </div>
  );
}

// A read as the screens hold it (TanStack Query's result): a refresh that fails keeps the
// rows the read last had.
type Read = {
  isError: boolean;
  data: unknown;
  error: unknown;
  dataUpdatedAt: number;
  refetch: () => unknown;
};
export const refused = (read: Read) =>
  ["UNAUTHORIZED", "FORBIDDEN"].includes(codeOf(read.error) ?? "");

// The read that leaves the screen nothing to show: one that failed before it ever had
// rows, or one the server refused (a session gone is not a stale list). The whole-screen
// Failure is for this one alone.
export function blocking<R extends Read>(reads: R[]): R | undefined {
  return reads.find((read) => read.isError && (read.data === undefined || refused(read)));
}

// A refresh that failed while the screen still holds rows: the rows stay, under one line
// that says they could not be refreshed and as of when they are, with Try again.
export function RefreshFailed({ reads }: { reads: Read[] }) {
  const { t, f } = useStrings();
  const failed = reads.find(
    (read) => read.isError && read.data !== undefined && !refused(read),
  );
  const zone = useCompanyZone();
  // The status region is on the page from the start and takes its words when a refresh
  // fails: a region inserted already holding them may not be announced.
  return (
    <div role="status" data-refresh-status>
      {failed !== undefined && (
        <p className={`secondary ${controls.note} ${controls.error}`} data-refresh-failed>
          <ToneIcon tone="problem" />
          {t.refreshFailed(f.clock(new Date(failed.dataUpdatedAt), zone))}{" "}
          <button
            type="button"
            className={controls.textAction}
            onClick={() =>
              reads.filter((read) => read.isError).forEach((read) => void read.refetch())
            }
          >
            {t.tryAgain}
          </button>
        </p>
      )}
    </div>
  );
}

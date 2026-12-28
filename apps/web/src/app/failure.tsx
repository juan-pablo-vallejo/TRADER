// What a screen shows when its query fails. UNAUTHORIZED is nobody's screen: the office is
// leaving it for the signed-out page (session-gate.tsx), and nothing is drawn meanwhile.
// FORBIDDEN is a state, said with the way to the person's own screen; anything else is said
// as what it is, a page that did not load and changed nothing, with Try again. A list says it
// where its rows would be (data-table.tsx), every other screen on a card.
import { useLayoutEffect, useRef, useState } from "react";

import { ToneIcon } from "./status-badge";
import controls from "./controls.module.css";
import { EmptyState } from "./empty-state";
import { codeOf } from "./error-code";
import { useStrings } from "./i18n";
import { WORKER_HOME } from "./role";
import says from "./says-no.module.css";
import { toHeading } from "./toast";
import { useCompanyZone } from "./use-company-zone";
import { WriteButton } from "./write-button";

export { codeOf, EmptyState };

// `onRetry` refetches the query that failed: a failed read changed nothing, so the screen says
// so and offers the one useful step. `title`: what did not load, where it is not the page.
// `error`: null while it is asked for again (useBlocking): the button keeps its place, and the
// focus, and takes no second press.
export function Failure({
  title,
  error,
  onRetry,
  said,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
  // What could not be done, and the step, in one sentence each, where it is not the page that
  // did not load (Hours' export file).
  said?: string;
}) {
  const { t } = useStrings();
  // Once the read has answered this goes, and its button with it: what had the focus there
  // leaves it to the page's heading. A panel sees to its own.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const at = box.current;
    return () => {
      if (at === null || at.closest("dialog") !== null) return;
      if (!at.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) toHeading();
      });
    };
  }, []);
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
  const again = error === null;
  return (
    <div
      ref={box}
      className={controls.failed}
      role="alert"
      aria-busy={again || undefined}
    >
      {again ? (
        <p className="body">{t.loading}</p>
      ) : (
        <p className="body-strong">
          <ToneIcon tone="problem" size={16} />
          {said ?? title ?? t.loadFailed}
        </p>
      )}
      {said === undefined && <p className="secondary">{t.loadFailedHelp}</p>}
      {onRetry !== undefined && (
        <WriteButton
          type="button"
          className={controls.secondary}
          pending={again}
          onClick={onRetry}
        >
          {t.tryAgain}
        </WriteButton>
      )}
    </div>
  );
}

// A read as the screens hold it (TanStack Query's result): a refresh that fails keeps the
// rows the read last had.
type Read = {
  isPending: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
  errorUpdateCount: number;
  dataUpdatedAt: number;
  refetch: () => unknown;
};
const refused = (read: Read) =>
  ["UNAUTHORIZED", "FORBIDDEN"].includes(codeOf(read.error) ?? "");
// Every read that failed, not only the one that kept the page from being drawn: a lost
// connection takes them all.
export const askAgain = (reads: Read[]) =>
  reads.filter((read) => read.isError).forEach((read) => void read.refetch());

// The read that leaves the screen nothing to show: one that failed before it ever had
// rows, or one the server refused (a session gone is not a stale list). The whole-screen
// Failure is for this one alone.
export function blocking<R extends Read>(reads: R[]): R | undefined {
  return reads.find((read) => read.isError && (read.data === undefined || refused(read)));
}

// The same for a list, which keeps its card and its names round what says so. A read that is
// asked for again after it failed here is still the one that failed, until it answers.
// `refused`: it is no list of theirs, and nothing of one is drawn. `beside`: reads the list
// can be drawn without, asked for again with it.
export function useBlocking(
  reads: Read[],
  beside: Read[] = [],
): { error: unknown; refused: boolean; again: () => void } | undefined {
  const [was, setWas] = useState(false);
  const failed = blocking(reads);
  const asked = was && reads.some((read) => read.isPending && read.errorUpdateCount > 0);
  const now = failed !== undefined || asked;
  if (now !== was) setWas(now);
  return now
    ? {
        error: failed?.error ?? null,
        refused: failed !== undefined && refused(failed),
        again: () => askAgain([...reads, ...beside]),
      }
    : undefined;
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
    <div role="status">
      {failed !== undefined && (
        <p className={`secondary ${controls.note} ${controls.error}`} data-refresh-failed>
          <ToneIcon tone="problem" />
          <span>
            {t.refreshFailed(f.clock(new Date(failed.dataUpdatedAt), zone))}{" "}
            <button
              type="button"
              className={`${controls.textAction} ${controls.ending}`}
              onClick={() => askAgain(reads)}
            >
              {t.tryAgain}
            </button>
          </span>
        </p>
      )}
    </div>
  );
}

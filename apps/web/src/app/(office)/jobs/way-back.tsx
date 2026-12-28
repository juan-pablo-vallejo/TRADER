"use client";

// A job's page leads back to Jobs as it was left. The list keeps its address here, its filter
// in it; and where it is the page just before in the browser's history, the link is a Back,
// which returns its scroll too. The job that was read is told to the list, whose row takes the
// focus where nothing else has it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import controls from "../../controls.module.css";
import { useStrings } from "../../i18n";
import { browserNavigation } from "../../leave-guard";

let list = "/jobs";
let seen: string | null = null;

export function keepList(address: string): void {
  list = address;
}

// The list is drawn: the focus to the row of the job last read, once. Two frames later, when
// the router has done with the page it leaves.
export function takeSeen(): void {
  const id = seen;
  seen = null;
  if (id === null) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`tr[data-row="${id}"] a[href]`)?.focus();
    }),
  );
}

const isList = (url: string | null | undefined): boolean =>
  typeof url === "string" && new URL(url).pathname === "/jobs";

export function BackToJobs({ jobId }: { jobId: string }) {
  const { t } = useStrings();
  const router = useRouter();
  useEffect(() => {
    seen = jobId;
  }, [jobId]);
  return (
    <Link
      className={controls.backLink}
      href={list}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const navigation = browserNavigation();
        const at = navigation?.currentEntry?.index ?? 0;
        if (!isList(navigation?.entries?.()[at - 1]?.url)) return;
        e.preventDefault();
        router.back();
      }}
    >
      <svg width={8} height={12} viewBox="0 0 8 12" aria-hidden="true" focusable="false">
        <path
          d="M6.5 1.5 2 6l4.5 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
      </svg>
      {t.nav.jobs}
    </Link>
  );
}

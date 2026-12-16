// An admin's band: the title and, under it, the day's counts (admin/kept.ts, bandCounts),
// from the answer Today and Crew share. No entries chip: an admin never clocks, so no
// entry of theirs waits on this phone.
import { crewCounts, wallClock } from "@trader/api/contract";
import type { ReactNode } from "react";

import { bandCounts, READS } from "../admin/kept";
import { useKept } from "../admin/kept-provider";
import { useStrings } from "../i18n";
import { useSync } from "../sync/provider";
import { Band } from "./band";

export function AdminBand({ title, children }: { title: string; children?: ReactNode }) {
  const { t } = useStrings();
  const { snapshot } = useSync();
  const today = useKept(READS.today, (api) => api.overview.today.query()).value;
  const zone = today?.timezone ?? snapshot?.data.company.timezone ?? "UTC";
  const counts =
    today === null ? null : crewCounts(today.people, wallClock(new Date(), zone).minute);
  return (
    <Band title={title} fact={bandCounts(counts, t.crew.status)}>
      {children}
    </Band>
  );
}

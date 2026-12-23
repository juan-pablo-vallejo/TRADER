"use client";

// The company's timezone, which every instant in the office is written in: the server's
// first render and the browser's then write the same words, and a day is the company's
// wherever the browser sits. Read where the header reads the company's name
// (company-name.tsx), so it is in the cache before a screen is drawn and is not asked for
// again. The browser's own zone stands in only while the company could not be read, which
// the server never draws a screen for (now.tsx).
import { useQuery } from "@tanstack/react-query";

import { PULL_INPUT } from "./pull-input";
import { useTRPC } from "./trpc";
import { useRole } from "./use-role";

export function useCompanyZone(): string {
  const trpc = useTRPC();
  const worker = useRole() === "worker";
  const company = useQuery(
    trpc.company.get.queryOptions(undefined, {
      enabled: !worker,
      refetchOnMount: false,
    }),
  );
  const pull = useQuery(
    trpc.sync.pull.queryOptions(PULL_INPUT, { enabled: worker, refetchOnMount: false }),
  );
  return (
    (worker ? pull.data?.company.timezone : company.data?.timezone) ??
    Intl.DateTimeFormat().resolvedOptions().timeZone
  );
}

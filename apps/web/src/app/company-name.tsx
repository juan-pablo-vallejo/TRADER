"use client";

// The company's name in the header: for an admin from `company.get`, the name they keep in
// Settings and the one an invoice prints; for a worker from their own pull (`sync.pull`),
// since `company.get` is an admin's. Absent while it loads and for anyone the API refuses,
// so nothing is ever shown that the server did not say.
import { useQuery } from "@tanstack/react-query";

import { PULL_INPUT } from "./pull-input";
import { useTRPC } from "./trpc";
import { useRole } from "./use-role";

export function CompanyName({ className }: { className: string }) {
  const trpc = useTRPC();
  const worker = useRole() === "worker";
  const company = useQuery(
    trpc.company.get.queryOptions(undefined, { enabled: !worker }),
  );
  const pull = useQuery(trpc.sync.pull.queryOptions(PULL_INPUT, { enabled: worker }));
  // Kept through a refresh that failed: the name the read last had.
  const name = worker ? pull.data?.company.name : company.data?.name;
  if (name === undefined) return null;
  return <span className={className}>{name}</span>;
}

"use client";

// The signed-in person's role as the office draws by it: what `me.get` answered, and until
// it answers, what this browser last had (role.ts). Null where nobody is known to be
// signed in, which is drawn as an admin's office and answered by the API itself.
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { useRoleHint } from "./providers";
import { WORKER_HOME, type Role } from "./role";
import { useTRPC } from "./trpc";

export function useRole(): Role | null {
  const hint = useRoleHint();
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  if (me.data !== undefined) return me.data.role;
  return me.isPending ? hint : null;
}

// A worker's office is Me alone: anywhere else, they are taken there, and the screen they
// asked for is not drawn on the way.
export function WorkerHome({ children }: { children: ReactNode }) {
  const role = useRole();
  const path = usePathname();
  const router = useRouter();
  const away = role === "worker" && path !== WORKER_HOME;
  useEffect(() => {
    if (away) router.replace(WORKER_HOME);
  }, [away, router]);
  return away ? null : children;
}

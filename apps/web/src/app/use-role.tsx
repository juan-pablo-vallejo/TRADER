"use client";

// The signed-in person's role as the office draws by it: what `me.get` answered, and until
// it has ended once, what this browser last had (role.ts). Null where nobody is known to be
// signed in, which is drawn as an admin's office and answered by the API itself: also while a
// read that failed is asked for again, or a page sent away by the last role would come back,
// ask, and be sent away without end.
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { landingFor } from "./destinations";
import { useRoleHint } from "./providers";
import type { Role } from "./role";
import { useTRPC } from "./trpc";

export function useRole(): Role | null {
  const hint = useRoleHint();
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  if (me.data !== undefined) return me.data.role;
  return me.isFetched ? null : hint;
}

// Each role's office is its own screens (destinations.ts): a worker who reaches an admin's
// screen is taken to their Today, an admin who reaches a worker's Week to Schedule, and the
// screen asked for is not drawn on the way. A page read on the server has already sent
// them there (server/first-read.tsx); this is for a move within the browser, and for a role
// the server could not read.
export function RoleHome({ children }: { children: ReactNode }) {
  const role = useRole();
  const path = usePathname();
  const router = useRouter();
  const away = landingFor(role, path);
  useEffect(() => {
    if (away !== null) router.replace(away);
  }, [away, router]);
  return away !== null ? null : children;
}

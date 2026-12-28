// The office's query client: what every screen's cache does.
import { MutationCache, QueryClient } from "@tanstack/react-query";

export function makeQueryClient(): QueryClient {
  // An answer of UNAUTHORIZED or FORBIDDEN is a state the screen shows, not a transient.
  // `networkMode: "always"`: the office is online-only. The library's default
  // pauses a request while the browser reports offline and sends it on reconnect, so a write
  // pressed with no signal would land minutes later, unannounced. Here it fails at once and
  // the screen says so; nothing is queued.
  //
  // The cache, for every screen at once. A list stays fresh for 30 s: going back to a
  // screen within that asks the server nothing. A list is kept for half an hour after its
  // screen is left, so a screen visited before opens on what it last showed, refreshed
  // behind it, and never says "Loading…" again; only a first load has nothing to show,
  // and draws placeholder rows (data-table.tsx, loading-rows.tsx).
  //
  // Keeping the answer before while another is on its way is each range list's own choice
  // (the schedule's week, the hours' dates: `placeholderData`): its names keep their rows, and
  // its figures stay only under a filter of the same dates. Never a default here: a page about
  // one thing, an invoice or a person's entries, must not show another one's while its own is
  // on the way.
  //
  // A write leaves every list stale: a job's hours, an invoice's figures and the day's
  // bands are read on more screens than the one that wrote. They are marked, not read, so
  // the write waits for nothing and each screen reads again when it is next opened; what is
  // on screen is read again by the screen that wrote. An answer that was lost marks them
  // too, since the write may have gone.
  const stale = () => void client.invalidateQueries({ refetchType: "none" });
  const client = new QueryClient({
    mutationCache: new MutationCache({ onSuccess: stale, onError: stale }),
    defaultOptions: {
      queries: {
        retry: false,
        networkMode: "always",
        staleTime: 30_000,
        gcTime: 30 * 60_000,
      },
      mutations: { networkMode: "always" },
    },
  });
  return client;
}

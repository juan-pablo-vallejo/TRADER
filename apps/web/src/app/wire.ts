// The office's calls on the wire: to the same route handler the phone calls, several in one
// request, each request given up at the contract's deadline as the phone's are. A connection
// that went quiet without closing then ends as one that failed does: a list offers Try
// again, and a write says that it may not have gone through. Whether the server took a write
// given up here is not known: no sentence says that it did not, and what is sent again keeps
// its id. Where the browser itself says that it has no connection as a write is pressed, the
// write is not sent, and the words say that of it alone: one sent before it, by the same press
// or an earlier one, may have been saved.
//
// The transformer must match the server's: api core/trpc.ts is the home of that fact (JSON
// turns Dates into strings; superjson keeps them). A mismatch does not throw — it hands
// every screen a string where a Date was sent — so if one side changes, change both.
import type { AppRouter } from "@trader/api";
import { CALL_DEADLINE_MS, MAX_BATCH_CALLS } from "@trader/api/contract";
import { httpBatchLink, splitLink, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable, tap } from "@trpc/server/observable";
import superjson from "superjson";

import { NO_CONNECTION } from "./error-code";

// The files the office saves, waited for as long as they take. They go in a request of their
// own: one shared with a list would be given up with it.
const FILES = new Set(["invoice.pdf", "labor.export"]);

// A fetch that ends at the deadline, or sooner when its caller leaves: a controller and a
// timer, as the phone's is (apps/mobile api.ts). The timer runs on once the answer has
// begun, so one that stops half way is given up too; read whole, there is nothing left to end.
const timedFetch: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const end = () => controller.abort();
  setTimeout(end, CALL_DEADLINE_MS);
  if (init?.signal?.aborted) end();
  init?.signal?.addEventListener("abort", end);
  return fetch(input, { ...init, signal: controller.signal });
};

// What a write is about: its procedure with each id it names, or alone where it names none.
const aboutOf = (op: { path: string; input: unknown }): string[] =>
  (
    JSON.stringify(op.input ?? null).match(
      /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,
    ) ?? [""]
  ).map((id) => `${op.path} ${id}`);

// In front of every other link, so a write is judged as it is pressed (refusal.ts has its
// words). A read is asked for all the same.
export function connectionLink(): TRPCLink<AppRouter> {
  // What the writes are about that went out and have no answer yet. The server may have taken
  // them, so one about the same goes the way of every other, and fails as one of which nobody
  // can tell.
  const unanswered = new Set<string>();
  return () =>
    ({ op, next }) => {
      if (op.type !== "mutation") return next(op);
      const about = aboutOf(op);
      if (navigator.onLine !== false || about.some((id) => unanswered.has(id))) {
        for (const id of about) unanswered.add(id);
        const answered = () => about.forEach((id) => unanswered.delete(id));
        return next(op).pipe(tap({ next: answered }));
      }
      return observable((observer) => {
        observer.error(
          TRPCClientError.from({
            error: {
              message: NO_CONNECTION,
              code: 0,
              data: { code: NO_CONNECTION, httpStatus: 0, path: op.path },
            },
          }),
        );
      });
    };
}

export function wireLink(): TRPCLink<AppRouter> {
  // `maxItems` is the server's batch cap: a larger set of calls is split into several
  // requests instead of being refused.
  const wire = {
    url: "/api/trpc",
    transformer: superjson,
    maxItems: MAX_BATCH_CALLS,
  };
  return splitLink({
    condition: (op) => FILES.has(op.path),
    true: httpBatchLink(wire),
    false: httpBatchLink({ ...wire, fetch: timedFetch }),
  });
}

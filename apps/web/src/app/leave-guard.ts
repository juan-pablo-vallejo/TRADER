// What asks before something not saved is left: a page's form (a draft invoice, Settings), or
// a side panel's (side-panel.tsx). A link, the closing of the tab, and a move the office makes
// in code, as the command menu does, all come here. More than one may stand at a time: the
// last put in place is asked first, and each only where the move leaves what it holds.
type Guard = {
  // Whether going from `here` to `to` leaves what this holds.
  leaves: (to: string, here: string) => boolean;
  // True: go. False: stay; one that asks in the page itself then makes the move when the
  // person agrees, by `go`, or to `href` where the caller gave none.
  ask: (href: string, go?: () => void) => boolean;
  // Whether there is anything to lose now; left out by one that stands only while there is.
  holds?: () => boolean;
  // Says its question again where it stands on the page now, and tells whether it does: a Back
  // or Forward is no answer to it.
  again?: () => boolean;
  // The question in words, for two parts of a page that ask the same: it is asked once.
  question?: string;
};
const guards: Guard[] = [];

// An address on the same page leaves nothing of the page behind.
export const otherPage = (to: string, here: string): boolean =>
  new URL(to, here).pathname !== new URL(here).pathname;

// A panel is left with its page, and by an address that opens another record in its place, or
// none: one of the names it stands under in the address changes.
export const otherPanel =
  (keys: readonly string[]) =>
  (to: string, here: string): boolean => {
    const [next, now] = [new URL(to, here), new URL(here)];
    return (
      next.pathname !== now.pathname ||
      keys.some((key) => next.searchParams.get(key) !== now.searchParams.get(key))
    );
  };

// Puts a question in place; what it returns lifts it, and lifts only that one.
export function guardLeaving(
  ask: Guard["ask"],
  { leaves = otherPage, ...rest }: Partial<Omit<Guard, "ask">> = {},
): () => void {
  const guard: Guard = { ask, leaves, ...rest };
  guards.push(guard);
  return () => {
    const at = guards.indexOf(guard);
    if (at !== -1) guards.splice(at, 1);
  };
}

// Whether going to `href` may go ahead: true when nothing it leaves is held, or when the
// person agrees to leave. `go` makes the move, for a question answered later.
export function mayLeave(href: string, here: string, go?: () => void): boolean {
  const agreed = new Set<string>();
  // Agreed to later, the move is asked about again: what stands under the first question may
  // hold something too.
  const onward =
    go === undefined
      ? undefined
      : () => {
          if (mayLeave(href, here, go)) go();
        };
  for (const guard of [...guards].reverse()) {
    if (!guard.leaves(href, here)) continue;
    if (guard.question !== undefined && agreed.has(guard.question)) continue;
    if (!guard.ask(href, onward)) return false;
    if (guard.question !== undefined) agreed.add(guard.question);
  }
  return true;
}

// Everything is let go of: the person has agreed, and the browser does not ask a second time
// as the page unloads.
export const letAllGo = (): void => void guards.splice(0);

// Whether going from `here` to `to` leaves something that is held, a page's or a panel's. A
// Back or Forward the browser has already made is then put back, to be asked about
// (panel-step.ts).
export const asks = (to: string, here: string): boolean =>
  guards.some((guard) => (guard.holds?.() ?? true) && guard.leaves(to, here));

// Whether a question that stands on the page now was said again.
export const askedAgain = (): boolean => guards.some((guard) => guard.again?.() === true);

// A link a plain press follows inside the office. One that opens elsewhere (a new tab, a
// download) leaves what is held where it is.
export function linkOf(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0) return null;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = (e.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement)) return null;
  if (link.target === "_blank" || link.hasAttribute("download")) return null;
  return new URL(link.href).origin === window.location.origin ? link : null;
}

// The browser asks for itself when the tab is closed or reloaded. A link inside the office
// unloads nothing, so the question is asked here, before it is followed. One pair of
// listeners, for as long as anything on the page may ask.
const unloads = (e: BeforeUnloadEvent) => {
  if (guards.some((guard) => guard.holds?.() ?? true)) e.preventDefault();
};
const follows = (e: MouseEvent) => {
  const link = linkOf(e);
  if (link === null) return;
  if (mayLeave(link.href, window.location.href, () => link.click())) return;
  e.preventDefault();
  e.stopPropagation();
};
let listeners = 0;
export function askOnLinks(): () => void {
  listeners += 1;
  if (listeners === 1) {
    window.addEventListener("beforeunload", unloads);
    document.addEventListener("click", follows, true);
  }
  return () => {
    listeners -= 1;
    if (listeners > 0) return;
    window.removeEventListener("beforeunload", unloads);
    document.removeEventListener("click", follows, true);
  };
}

// The part of the browser's Navigation API the office reads, which TypeScript's own DOM
// types do not have. It stops no Back with it: Safari's engine then loses its place in the
// list, and the next move loads the page again or goes one page too far.
type Navigation = {
  currentEntry?: { index: number } | null;
  entries?: () => { url: string | null }[];
};

export const browserNavigation = (): Navigation | undefined =>
  (window as { navigation?: Navigation }).navigation;

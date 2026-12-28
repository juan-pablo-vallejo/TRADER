// What asks before something not saved is left: a page's form (a draft invoice, Settings), or
// a side panel's (side-panel.tsx). A link, the closing of the tab, and a move the office makes
// in code, as the command menu does, all come here. More than one may stand at a time: the
// last put in place is asked first, and each only where the move leaves what it holds.
export type Guard = {
  // Whether going from `here` to `to` leaves what this holds.
  leaves: (to: string, here: string) => boolean;
  // True: go. False: stay; one that asks in the page itself then makes the move when the
  // person agrees, by `go`, or to `href` where the caller gave none.
  ask: (href: string, go?: () => void) => boolean;
  // Whether there is anything to lose now; left out by one that stands only while there is.
  holds?: () => boolean;
  // Whether its question stands on the page now: a Back is then the answer, and goes.
  asking?: () => boolean;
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

// Whether going from `here` to `to` leaves something that is held, a page's or a panel's.
export const asks = (to: string, here: string): boolean =>
  guards.some((guard) => (guard.holds?.() ?? true) && guard.leaves(to, here));

// Whether a Back the browser has already made is put back to be asked about: only a panel's,
// which says what it `holds` (panel-step.ts). A page's is stopped before it (guardTraversal).
export const holding = (to: string, here: string): boolean =>
  guards.some(
    (guard) =>
      guard.holds?.() === true && guard.asking?.() !== true && guard.leaves(to, here),
  );

// A link a plain press follows inside the office. One that opens elsewhere (a new tab, a
// download) leaves what is held where it is.
function linkOf(e: MouseEvent): HTMLAnchorElement | null {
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

// The part of the browser's Navigation API the guard uses, which TypeScript's own DOM
// types do not have.
export type Traversal = {
  navigationType: string;
  cancelable: boolean;
  destination: { url: string; key: string };
  preventDefault: () => void;
};
type Navigation = {
  currentEntry?: { index: number } | null;
  entries?: () => { url: string | null }[];
  addEventListener: (type: "navigate", listener: (e: Traversal) => void) => void;
  removeEventListener: (type: "navigate", listener: (e: Traversal) => void) => void;
  traverseTo: (key: string) => {
    committed: Promise<unknown>;
    finished: Promise<unknown>;
  };
};

export const browserNavigation = (): Navigation | undefined =>
  (window as { navigation?: Navigation }).navigation;

// Back and Forward inside the office unload nothing and follow no link. The traversal is
// stopped, the page's question is asked, and a yes makes the same traversal again: no
// history entry is added or lost. The browser lets a page stop Back once, then not again
// until the person uses the page, so nobody is kept on it. A browser without the API goes
// back unasked.
export function guardTraversal(
  navigation: Navigation | undefined,
  here: () => string,
): () => void {
  if (navigation === undefined) return () => undefined;
  let asking = false;
  let agreed = false;
  const hold = (e: Traversal) => {
    if (e.navigationType !== "traverse" || !e.cancelable || agreed) return;
    const { url, key } = e.destination;
    if (!otherPage(url, here())) return;
    e.preventDefault();
    if (asking) return;
    asking = true;
    // Asked after the event, which is over before a dialog may open.
    setTimeout(() => {
      asking = false;
      if (!mayLeave(url, here())) return;
      agreed = true;
      const going = navigation.traverseTo(key);
      const stayed = () => {
        agreed = false;
      };
      going.committed.catch(stayed);
      going.finished.catch(stayed);
    });
  };
  navigation.addEventListener("navigate", hold);
  return () => navigation.removeEventListener("navigate", hold);
}

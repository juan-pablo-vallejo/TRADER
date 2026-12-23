// What asks before the office leaves a page by its own hand, as the command menu does: a
// link and the browser ask through the page's own listeners (invoice-screen.tsx), and a
// navigation the office makes in code asks here, the same question. One page at a time
// holds the guard: a draft invoice with changes not saved. An address on the same page
// leaves nothing behind, so it asks nothing.
let ask: (() => boolean) | null = null;

// Puts the question in place; what it returns lifts it, and lifts only that one.
export function guardLeaving(question: () => boolean): () => void {
  ask = question;
  return () => {
    if (ask === question) ask = null;
  };
}

const samePage = (href: string, here: string): boolean =>
  new URL(href, here).pathname === new URL(here).pathname;

// Whether going to `href` may go ahead: true when nothing guards the page, when `href` is
// this same page, or when the person agrees to leave.
export function mayLeave(href: string, here: string): boolean {
  if (ask === null) return true;
  if (samePage(href, here)) return true;
  return ask();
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
// stopped, the guard's question is asked, and a yes makes the same traversal again: no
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
    if (samePage(url, here())) return;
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

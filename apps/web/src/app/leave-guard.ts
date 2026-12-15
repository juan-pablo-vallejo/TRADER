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

// Whether going to `href` may go ahead: true when nothing guards the page, when `href` is
// this same page, or when the person agrees to leave.
export function mayLeave(href: string, here: string): boolean {
  if (ask === null) return true;
  if (new URL(href, here).pathname === new URL(here).pathname) return true;
  return ask();
}

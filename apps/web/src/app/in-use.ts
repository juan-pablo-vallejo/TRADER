// What an answer that comes late may do to a page somebody is using by then: a person who is
// in a field stays in it, in view. No note is scrolled to from there but one that answers that
// field's own form or fact (note.tsx), and no focus is taken out of it.
import { isField } from "./row-keys";

export const fieldInUse = (): Element | null =>
  isField(document.activeElement) ? document.activeElement : null;

// The focus to what took a pressed button's place (Reactivate, once somebody is deactivated), a
// frame after the answer, when that is drawn.
export function focusNext(selector: string): void {
  requestAnimationFrame(() => {
    if (fieldInUse() === null) document.querySelector<HTMLElement>(selector)?.focus();
  });
}

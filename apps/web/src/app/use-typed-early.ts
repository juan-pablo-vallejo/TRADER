"use client";

// What was typed in a page's own fields before the page took them over: the server drew them,
// and they take what is typed from the first moment. React holds each field's value from then
// on, and it is the stored one: what was typed stood on the screen and was in nothing that was
// sent, or was put back. So the form is told it, once, as if it had been typed a moment later.
// A side panel's form needs none of this: the server draws every panel closed.
import { useLayoutEffect, useRef, useState } from "react";

type Texts<K extends string> = Partial<Record<K, string>>;

// What a field's markup came with; none for one the page drew itself.
const drawnWith = (field: Element | null): string | undefined =>
  field instanceof HTMLSelectElement
    ? [...field.options].find((option) => option.defaultSelected)?.value
    : field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
      ? field.defaultValue
      : undefined;

// Each field that holds another value by now, by the form's name for it.
function changed<K extends string>(ids: Record<K, string>): Texts<K> {
  const texts: Texts<K> = {};
  if (typeof document === "undefined") return texts;
  for (const name in ids) {
    const field = document.getElementById(ids[name]) as HTMLInputElement | null;
    const was = drawnWith(field);
    if (was !== undefined && field?.value !== was) texts[name] = field?.value;
  }
  return texts;
}

// `ids`: each field's id, by the form's name for it.
export function useTypedEarly<K extends string>(
  ids: Record<K, string>,
  take: (typed: Texts<K>) => void,
): void {
  // Read as the page is drawn over the markup, since React puts a box of text back as it takes
  // it over, and again once it has.
  const [before] = useState(() => changed(ids));
  const told = useRef(false);
  useLayoutEffect(() => {
    if (told.current) return;
    told.current = true;
    const typed = { ...before, ...changed(ids) };
    if (Object.keys(typed).length > 0) take(typed);
  });
}

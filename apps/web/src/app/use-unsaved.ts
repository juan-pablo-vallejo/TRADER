"use client";

// Asks, in the browser's own window, before a page with a changed form is left: a draft
// invoice, Settings and Me. A link, the command menu, Back and Forward and the closing of the
// tab all ask it, and two forms of one page that ask the same ask it once (leave-guard.ts).
import { useEffect } from "react";

import {
  askOnLinks,
  browserNavigation,
  guardLeaving,
  guardTraversal,
} from "./leave-guard";

export function useUnsaved(dirty: boolean, question: string): void {
  useEffect(() => {
    if (!dirty) return;
    const lifts = [
      guardLeaving(() => window.confirm(question), { question }),
      askOnLinks(),
      backs(),
    ];
    return () => lifts.forEach((lift) => lift());
  }, [dirty, question]);
}

// One listener for Back and Forward, for as long as any form of the page is changed.
let forms = 0;
let lift: () => void = () => undefined;
function backs(): () => void {
  forms += 1;
  if (forms === 1) lift = guardTraversal(browserNavigation(), () => window.location.href);
  return () => {
    forms -= 1;
    if (forms === 0) lift();
  };
}

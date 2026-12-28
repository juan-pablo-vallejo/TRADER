"use client";

// Asks, in the browser's own window, before a page with a changed form is left: a draft
// invoice, Settings and Me. A link, the command menu, Back and Forward and the closing of the
// tab all ask it, and two forms of one page that ask the same ask it once (leave-guard.ts).
import { useEffect } from "react";

import { askOnLinks, guardLeaving } from "./leave-guard";

export function useUnsaved(dirty: boolean, question: string): void {
  useEffect(() => {
    if (!dirty) return;
    const lifts = [
      guardLeaving(() => window.confirm(question), { question }),
      askOnLinks(),
    ];
    return () => lifts.forEach((lift) => lift());
  }, [dirty, question]);
}

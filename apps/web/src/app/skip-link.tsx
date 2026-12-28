"use client";

// The page's first stop: past the header and its tabs, to the screen itself (main-id.ts). A
// press moves the focus and leaves no step in the history: the router would not know the step,
// and going back over it, as a panel does when it closes (panel-step.ts), would load the page
// anew. The address is what it does until the page is awake.
import type { ReactNode } from "react";

import { MAIN_ID } from "./main-id";

export function SkipLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      className={className}
      href={`#${MAIN_ID}`}
      onClick={(e) => {
        const main = document.getElementById(MAIN_ID);
        if (main === null || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        main.scrollIntoView();
        main.focus({ preventScroll: true });
      }}
    >
      {children}
    </a>
  );
}

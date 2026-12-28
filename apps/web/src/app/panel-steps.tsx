"use client";

// The history's listener (panel-step.ts) for the whole office, put on by its shell before any
// screen is drawn, over Today and Settings too, which keep nothing in the address. A browser
// calls a window's listeners in the order they were added, and the router adds its own once the
// page stands: put on by the first screen that has filters, this one came after it, and a Back
// over something typed had already left the page when it was asked about.
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { remember } from "./panel-step";

export function PanelSteps() {
  // Drawn again at each move, so the entry of every page is known.
  usePathname();
  useEffect(remember);
  return null;
}

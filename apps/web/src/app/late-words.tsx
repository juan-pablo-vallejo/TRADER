"use client";

// What a write came to when it is no yes: a refusal, no answer, no connection. While the panel,
// the form or the fact that sent it stands, it is said there. Once that is gone, by its cross,
// Escape, Cancel, Back or a link to another page, it is said on the page instead, whichever
// that is by then: a line that names the record or the act and gives the same reason, and stays
// until it is closed. A yes is not said there: the lists hold what it changed.
import { useSyncExternalStore } from "react";

import { Toast } from "./toast";
import { useOnScreen } from "./use-on-screen";

const NONE: readonly string[] = [];
let lines = NONE;
const told = new Set<() => void>();
const hear = (tell: () => void) => {
  told.add(tell);
  return () => {
    told.delete(tell);
  };
};
function put(next: readonly string[]): void {
  lines = next;
  for (const tell of told) tell();
}

// `name`: whose the write is, the record's name, or the act's own words where something is
// being added. `here` says the reason in the piece that asked, while it stands.
export type SayNo = (name: string, why: string, here: (why: string) => void) => void;
export function useSayNo(): SayNo {
  const onScreen = useOnScreen();
  return (name, why, here) => {
    if (onScreen()) return here(why);
    const line = `${name}: ${why}`;
    if (!lines.includes(line)) put([...lines, line]);
  };
}

// Drawn once, by the office's layout.
export function LateWords() {
  const said = useSyncExternalStore(
    hear,
    () => lines,
    () => NONE,
  );
  if (said.length === 0) return null;
  return <Toast late stays text={said.join("\n")} onDone={() => put(NONE)} />;
}

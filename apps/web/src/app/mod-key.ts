"use client";

// The key a person holds with K or Z, by the name on their own keyboard: Command on a Mac,
// Control elsewhere. Both are read on every machine (command-menu.tsx, toast.tsx); this is
// only which one a hint names. The server reads it from the request's User-Agent
// (session-frame.tsx), so the first paint already names the right key and the header's
// button does not change its width once the page wakes.
import { createContext, useContext } from "react";

export const AppleKeys = createContext(false);

// "Ctrl K" or "⌘K": a chord as its cap reads.
export function useChord(): (key: string) => string {
  const apple = useContext(AppleKeys);
  return (key) => (apple ? `⌘${key}` : `Ctrl ${key}`);
}

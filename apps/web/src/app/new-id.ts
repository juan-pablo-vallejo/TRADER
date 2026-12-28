// The id a form gives what it adds (uuidv7.ts): made for what the form holds and kept with
// those words, left and opened again too, whatever was added in between. So a second try after a
// lost answer is the same customer, job, draft or invitation, and "Trying again is safe" is true
// wherever it is said. What was answered is done with, and so is a draft that has been opened
// since: the next one takes a new id.
import { uuidv7 } from "./uuidv7";

type Kind = "customer" | "job" | "draft" | "person";
// An id by what the form held, for each kind.
const kept: Record<Kind, Map<string, string>> = {
  customer: new Map(),
  job: new Map(),
  draft: new Map(),
  person: new Map(),
};

export function idFor(kind: Kind, contents: unknown): string {
  const holds = JSON.stringify(contents);
  const id = kept[kind].get(holds) ?? uuidv7();
  kept[kind].set(holds, id);
  return id;
}

export function answered(kind: Kind, id: string): void {
  for (const [holds, held] of kept[kind]) if (held === id) kept[kind].delete(holds);
}

// The API's own name for a refusal (`UNAUTHORIZED`, `FORBIDDEN`, `CONFLICT`), read from what a
// call threw; undefined for anything the API did not answer. Its own file, so what decides who
// is here (session-gate.tsx, clerk-session.tsx) imports none of what a screen draws.
export const codeOf = (error: unknown): string | undefined =>
  (error as { data?: { code?: string } } | null)?.data?.code;

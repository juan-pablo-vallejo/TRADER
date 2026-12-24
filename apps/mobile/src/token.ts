// The header a call carries for the identity provider's session, decided apart from the
// provider's own module so it is tested with nothing native beneath it (session.tsx is the
// consumer). Four cases the server must never be left to tell apart by a 401:
//   - the provider has not finished loading (every launch, for a moment): wait for it;
//   - its start failed or never ends (the app opened with no signal): nothing of its own
//     starts it again, so the call does, and is not made if that does not go through;
//   - it has a session and cannot mint a token now (no network): the call is not made;
//   - it has loaded and holds no session, or hears as it asks for the token that the one it
//     holds was ended: nobody is signed in there, and the call goes with no header, so the
//     server's 401 is the true answer and the app asks for a sign-in.
// Sending no header in the first three makes the server answer 401 to a signed-in person,
// and the app says "sign in again" on a relaunch.
export type TokenSource = {
  loaded: boolean;
  // Its start is over and did not go through.
  failed: boolean;
  session: { getToken: () => Promise<string | null> } | null | undefined;
};

export class TokenUnavailable extends Error {
  override name = "TokenUnavailable";
}

// A call made for a session that ends meanwhile is not made: the token in hand by then may
// be the next person's.
export async function whileSignedIn(
  ended: AbortSignal,
  headers: () => Promise<Record<string, string>>,
): Promise<Record<string, string>> {
  const made = await headers();
  if (ended.aborted) throw new TokenUnavailable("the session has ended");
  return made;
}

// What was waited for, or a throw at the deadline. The work itself goes on.
export function settledWithin<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`not over in ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const LOAD_WAIT_MS = 100;
const LOAD_TRIES = 50;

// How long a call waits for its header in all, the provider's start and its token together:
// under the call's own deadline, so a phone with no signal says so by then. The provider
// gives one try at a token 10 s and goes on trying for close to three minutes
// (@clerk/clerk-js 6.43.1, read 2026-12-23); a token it brings later is there for the next
// call.
export const BEARER_LIMIT_MS = 15_000;
// How long one start holds back the next.
export const START_LIMIT_MS = 10_000;

// The provider's start, one at a time whoever asks. An ask made while one runs is answered
// by it when it goes through; when it does not, it may have begun before the signal came
// back, so the ask gets the next one. One that never ends is given up, and goes on alone: on
// a dead connection the provider sets itself no limit.
export function oneStart(
  start: () => Promise<void>,
  ms: number = START_LIMIT_MS,
): () => Promise<void> {
  let running: Promise<void> | null = null;
  const begin = (): Promise<void> => {
    const mine = settledWithin(start(), ms).finally(() => {
      if (running === mine) running = null;
    });
    running = mine;
    return mine;
  };
  return async () => {
    if (running === null) return begin();
    const through = await running.then(
      () => true,
      () => false,
    );
    return through ? undefined : (running ?? begin());
  };
}

// The provider loaded: its own start waited for and, where that failed or does not end,
// made again. A throw is "cannot tell", never "signed out".
export async function startedFrom(
  source: () => TokenSource,
  start: () => Promise<void>,
  pause: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  let now = source();
  for (let i = 0; i < LOAD_TRIES && !now.loaded && !now.failed; i++) {
    await pause(LOAD_WAIT_MS);
    now = source();
  }
  if (now.loaded) return;
  await start().catch(() => undefined);
  if (!source().loaded) {
    throw new TokenUnavailable("the identity provider has not loaded");
  }
}

async function headerFrom(
  source: () => TokenSource,
  start: () => Promise<void>,
  pause?: (ms: number) => Promise<void>,
): Promise<Record<string, string>> {
  await startedFrom(source, start, pause);
  const held = () => source().session ?? null;
  const session = held();
  if (session === null) return {};
  let token: string | null = null;
  try {
    token = await session.getToken();
  } catch (error) {
    // The provider answers that there is no such session, and keeps it: asked again, it
    // would answer the same at every call.
    if ((error as { status?: unknown } | null)?.status === 404) return {};
  }
  if (typeof token === "string" && token !== "") {
    return { Authorization: `Bearer ${token}` };
  }
  // It was ended there, and the provider lets go of one as it hears so: this call says it,
  // not the next.
  if (source().loaded && held() === null) return {};
  throw new TokenUnavailable("no token could be made");
}

export async function bearerFrom(
  source: () => TokenSource,
  start: () => Promise<void>,
  pause?: (ms: number) => Promise<void>,
): Promise<Record<string, string>> {
  try {
    return await settledWithin(headerFrom(source, start, pause), BEARER_LIMIT_MS);
  } catch (error) {
    if (error instanceof TokenUnavailable) throw error;
    throw new TokenUnavailable("no token could be made");
  }
}

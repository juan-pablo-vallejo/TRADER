// The header a call carries for the identity provider's session, decided apart from the
// provider's own module so it is tested with nothing native beneath it (session.tsx is the
// consumer). Three cases the server must never be left to tell apart by a 401:
//   - the provider has not finished loading (every launch, for a moment): wait for it;
//   - it has a session and cannot mint a token now (no network): the call is not made;
//   - it has loaded and holds no session: nobody is signed in there, and the call goes with
//     no header, so the server's 401 is the true answer and the app asks for a sign-in.
// Sending no header in the first two makes the server answer 401 to a signed-in person, and
// the app says "sign in again" on a relaunch.
export type TokenSource = {
  loaded: boolean;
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

export async function bearerFrom(
  source: () => TokenSource,
  pause: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<Record<string, string>> {
  for (let i = 0; i < LOAD_TRIES && !source().loaded; i++) await pause(LOAD_WAIT_MS);
  const { loaded, session } = source();
  if (!loaded) throw new TokenUnavailable("the identity provider has not loaded");
  if (session === null || session === undefined) return {};
  let token: string | null;
  try {
    token = await session.getToken();
  } catch {
    throw new TokenUnavailable("no token could be made");
  }
  if (typeof token !== "string" || token === "") {
    throw new TokenUnavailable("no token could be made");
  }
  return { Authorization: `Bearer ${token}` };
}

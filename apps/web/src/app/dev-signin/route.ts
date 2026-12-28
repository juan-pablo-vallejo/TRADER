// Development sign-in: names an email and sets the cookie the identity seam bridges. It
// asserts an identity rather than proving one, which is why it exists only where the
// development adapter is on: switched off, it answers 404, never 403, and a
// built app (NODE_ENV=production) is always off. Plain Responses, so the module is callable
// in tests as Next calls it. Signed in, the person goes where the address says they were
// (sign-in-paths.ts, returnPath); signed out, back here, as Clerk's sign-out goes to sign-in.
import { devIdentityEnabled, signInEmailSchema } from "@trader/api";

import { DEV_EMAIL_COOKIE } from "../../server/identity";
import { DEV_SIGN_IN_PATH, returnPath } from "../../server/sign-in-paths";
// English alone: this page exists only where the development identity is on, which no
// deployment is.
import { en as strings } from "../i18n/en";

export const dynamic = "force-dynamic";

const MAX_AGE = 30 * 24 * 60 * 60;

const notFound = () => new Response("Not found", { status: 404 });

const cookie = (value: string, maxAge: number) =>
  `${DEV_EMAIL_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

const redirectTo = (req: Request, path: string, setCookie: string) =>
  new Response(null, {
    status: 303,
    headers: {
      location: new URL(path, req.url).toString(),
      "set-cookie": setCookie,
    },
  });

export async function GET(): Promise<Response> {
  if (!devIdentityEnabled(process.env)) return notFound();
  return new Response(FORM, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function POST(req: Request): Promise<Response> {
  if (!devIdentityEnabled(process.env)) return notFound();
  const form = await req.formData();
  if (form.get("intent") === "signout") {
    return redirectTo(req, DEV_SIGN_IN_PATH, cookie("", 0));
  }
  const email = signInEmailSchema.safeParse(form.get("email"));
  if (!email.success) return new Response(strings.devSignInBadEmail, { status: 400 });
  const asked = new URL(req.url).searchParams.get("redirect_url") ?? undefined;
  return redirectTo(req, returnPath(asked), cookie(email.data, MAX_AGE));
}

const FORM = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${strings.devSignIn}</title>
</head>
<body>
<main>
<h1>${strings.devSignIn}</h1>
<form method="post">
<label for="email">${strings.email}</label>
<input id="email" name="email" type="email" autocomplete="email" required>
<button type="submit">${strings.signIn}</button>
</form>
<form method="post">
<input type="hidden" name="intent" value="signout">
<button type="submit">${strings.signOut}</button>
</form>
</main>
</body>
</html>
`;

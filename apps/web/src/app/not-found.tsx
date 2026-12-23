// The visitor's 404, for a `notFound()` outside the office's own layout (sign-in where
// there is no Clerk). Next renders this file with every page it serves, found or not, so it
// reads no session and asks the API nothing: an address with no page, which may be a
// signed-in person's, is `[...missing]/not-found.tsx`.
import { signInPath } from "../server/identity-mode";
import { PublicNotFound } from "./public-not-found";

export default function NotFound() {
  return <PublicNotFound signInHref={signInPath(process.env)} />;
}

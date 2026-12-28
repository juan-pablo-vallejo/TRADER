// An address with no page. Whose page it is is chosen on the server, from the request
// alone. A signed-in person gets the office's (its header and menu stay, and the way on is
// Today). A visitor gets the public one (visitor-not-found.tsx): the homepage, then Team
// sign-in. A move within
// the browser comes only from the office's own links, since the public pages link to
// nothing that is missing, and nobody's role is read for one (server/first-read.tsx): it
// is the office's.
//
// It lives here and not at the root (../not-found.tsx): Next renders the root's not-found
// with every page it serves, and this one reads the session.
import { headers } from "next/headers";

import { NONCE_HEADER } from "../../server/csp";
import { signedInRole } from "../../server/first-read";
import { requestFor } from "../../server/first-read-plan";
import OfficeLayout from "../(office)/layout";
import OfficeNotFound from "../(office)/not-found";
import { VisitorNotFound } from "./visitor-not-found";

export default async function MissingNotFound() {
  const asked = await headers();
  // The proxy skips an address that names a file (`/backup.zip`: proxy.ts, its matcher), and
  // without it no session was verified, so there is none to ask Clerk for: a visitor. A
  // built app's proxy leaves its nonce on every request it saw; a development server's
  // leaves none, and reads as it always did.
  if (process.env.NODE_ENV === "production" && !asked.has(NONCE_HEADER)) {
    return <VisitorNotFound />;
  }
  const document = requestFor(asked.get("sec-fetch-dest"), () => true);
  const office = document === null || (await signedInRole()) !== undefined;
  return office ? (
    <OfficeLayout>
      <OfficeNotFound />
    </OfficeLayout>
  ) : (
    <VisitorNotFound />
  );
}

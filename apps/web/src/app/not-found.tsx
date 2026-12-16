// An address with no page, wherever it was asked for: `[...missing]` and every `notFound()`
// outside the office's own layout end here, with the 404 the route already answered. Whose
// page it is is chosen on the server, from the request alone. A signed-in person gets the
// office's (its header and menu stay, and the way on is Today). A visitor gets the public
// one: the homepage, then Team sign-in. A move within the browser comes only from the
// office's own links, since the public pages link to nothing that is missing, and nobody's
// role is read for one (server/first-read.tsx): it is the office's.
import { headers } from "next/headers";

import { signedInRole } from "../server/first-read";
import { requestFor } from "../server/first-read-plan";
import { signInPath } from "../server/identity-mode";
import OfficeLayout from "./(office)/layout";
import OfficeNotFound from "./(office)/not-found";
import { PublicNotFound } from "./public-not-found";

export default async function NotFound() {
  const document = requestFor((await headers()).get("sec-fetch-dest"), () => true);
  const office = document === null || (await signedInRole()) !== undefined;
  return office ? (
    <OfficeLayout>
      <OfficeNotFound />
    </OfficeLayout>
  ) : (
    <PublicNotFound signInHref={signInPath(process.env)} />
  );
}

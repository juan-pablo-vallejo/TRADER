import { FirstRead } from "../../../server/first-read";
import { PeopleScreen } from "./people-screen";
import { signInPath } from "../../../server/identity-mode";
import { titled } from "../../i18n/server";

// People: one client component, which calls the API through the route handler like the
// phone does. Its first read is made on the server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.people);

export default function PeoplePage() {
  return (
    <FirstRead path="/people" reads={(trpc) => [trpc.people.list.queryOptions()]}>
      <PeopleScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

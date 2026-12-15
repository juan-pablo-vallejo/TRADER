import { FirstRead } from "../../../server/first-read";
import { JobsScreen } from "./jobs-screen";
import { signInPath } from "../../../server/identity-mode";
import { titled } from "../../i18n/server";

// Jobs: one client component, which calls the API through the route handler like the
// phone does. Its first read, the jobs and the customers they belong to, is made on the
// server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.jobs);

export default function JobsPage() {
  return (
    <FirstRead
      path="/jobs"
      reads={(trpc) => [trpc.job.list.queryOptions(), trpc.customer.list.queryOptions()]}
    >
      <JobsScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

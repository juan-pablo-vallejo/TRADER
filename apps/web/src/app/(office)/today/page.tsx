import { FirstRead } from "../../../server/first-read";
import { signInPath } from "../../../server/identity-mode";
import { PULL_INPUT } from "../../pull-input";
import { TodayByRole } from "./today-by-role";
import { titled } from "../../i18n/server";

// Today, where the office opens, for either role: an admin's is what needs attention, who
// is on the clock, and the money (`overview.today`); a worker's is their own day, from
// their pull. One address, the screen chosen by the role, so a link to Today is right for
// whoever follows it. Its first read is made on the server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.today);

export default function TodayPage() {
  return (
    <FirstRead
      path="/today"
      reads={(trpc, role) =>
        role === "worker"
          ? [trpc.sync.pull.queryOptions(PULL_INPUT)]
          : [trpc.overview.today.queryOptions()]
      }
    >
      <TodayByRole signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

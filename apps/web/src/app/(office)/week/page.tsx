import { FirstRead } from "../../../server/first-read";
import { signInPath } from "../../../server/identity-mode";
import { PULL_INPUT } from "../../pull-input";
import { WeekScreen } from "./week-screen";
import { titled } from "../../i18n/server";

// A worker's Week: their shifts and their hours, read only, from their pull. An admin who
// asks for it is taken to the crew's week, Schedule (destinations.ts).
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.week);

export default function WeekPage() {
  return (
    <FirstRead path="/week" reads={(trpc) => [trpc.sync.pull.queryOptions(PULL_INPUT)]}>
      <WeekScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

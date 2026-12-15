import { FirstRead, requestInstant } from "../../../server/first-read";
import { signInPath } from "../../../server/identity-mode";
import { paramsOf, readFilters } from "../../url-filters";
import { ScheduleScreen } from "./schedule-screen";
import { SCHEDULE_FILTERS, scheduleOf } from "./schedule-view";
import { titled } from "../../i18n/server";

// The Weekly Schedule: one client component, which calls the API through the route handler
// like the phone does. Its first read, the company's people and jobs and the week the
// address names, is made on the server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.schedule);

export default async function SchedulePage(props: PageProps<"/schedule">) {
  const filters = readFilters(SCHEDULE_FILTERS, paramsOf(await props.searchParams));
  // The day the browser's first render opens on too (first-read.tsx, now.tsx).
  const { weekStart } = scheduleOf(filters, requestInstant().day);
  return (
    <FirstRead
      path="/schedule"
      reads={(trpc) => [
        trpc.people.list.queryOptions(),
        trpc.job.list.queryOptions(),
        trpc.shift.week.queryOptions({ weekStart }),
      ]}
    >
      <ScheduleScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

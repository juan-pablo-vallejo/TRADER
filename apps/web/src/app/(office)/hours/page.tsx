import { FirstRead } from "../../../server/first-read";
import { paramsOf, readFilters } from "../../url-filters";
import { HoursScreen } from "./hours-screen";
import { HOURS_FILTERS, rangeOf } from "./hours-view";
import { titled } from "../../i18n/server";

// Hours: a week of every person's hours, and a person's day in a side panel, with the
// correcting-entry editor inside it. Client components, which call the API through the
// route handler; the hours for the range the address names are read on the server first
// and come with the page. A day's panel reads its own when it is opened.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.hours);

export default async function HoursPage(props: PageProps<"/hours">) {
  const filters = readFilters(HOURS_FILTERS, paramsOf(await props.searchParams));
  // As the screen asks (hours-screen.tsx): flagged entries alone, and then the same dates
  // whole for their sums; one person alone.
  const person = /^[0-9a-f-]{36}$/.test(filters.person) ? filters.person : null;
  return (
    <FirstRead
      path="/hours"
      // The range by the company's day, the day the browser's first render opens on too
      // (first-read.tsx, now.tsx). No day served, no range: the browser reads its own.
      reads={(trpc, _role, day) => {
        const range = day === null ? null : rangeOf(filters, day);
        return range === null
          ? []
          : [...(filters.flagged === "1" ? [{ flagged: true }] : []), {}].map((alone) =>
              trpc.labor.hours.queryOptions({
                ...range,
                ...alone,
                ...(person !== null && { workerId: person }),
              }),
            );
      }}
    >
      <HoursScreen />
    </FirstRead>
  );
}

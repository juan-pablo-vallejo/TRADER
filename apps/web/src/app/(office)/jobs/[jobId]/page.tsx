import { notFound } from "next/navigation";

import { FirstRead } from "../../../../server/first-read";
import { signInPath } from "../../../../server/identity-mode";
import { JobScreen } from "./job-screen";
import { titled } from "../../../i18n/server";

// One job: where it stands. An address that names no id at all is the not-found screen;
// whether the id is a job the caller may read is the API's answer. Its first read, the job
// and the customers its panel offers, is made on the server and comes with the page.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const generateMetadata = () => titled((t) => t.nav.jobs);

export default async function JobPage(props: PageProps<"/jobs/[jobId]">) {
  const { jobId } = await props.params;
  if (!UUID.test(jobId)) notFound();
  return (
    <FirstRead
      path={`/jobs/${jobId}`}
      reads={(trpc) => [
        trpc.job.read.queryOptions({ jobId }),
        trpc.customer.list.queryOptions(),
      ]}
    >
      <JobScreen jobId={jobId} signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

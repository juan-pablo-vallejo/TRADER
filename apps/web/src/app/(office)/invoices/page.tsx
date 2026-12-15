import { FirstRead } from "../../../server/first-read";
import { signInPath } from "../../../server/identity-mode";
import { InvoicesScreen } from "./invoices-screen";
import { titled } from "../../i18n/server";

// Invoices: one client component. Its first read, the list, the money owed and the jobs a
// new draft may name, is made on the server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.invoices);

export default function InvoicesPage() {
  return (
    <FirstRead
      path="/invoices"
      reads={(trpc) => [
        trpc.invoice.list.queryOptions(),
        trpc.invoice.totals.queryOptions(),
        trpc.job.list.queryOptions(),
      ]}
    >
      <InvoicesScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

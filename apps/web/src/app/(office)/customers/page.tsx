import { FirstRead } from "../../../server/first-read";
import { CustomersScreen } from "./customers-screen";
import { signInPath } from "../../../server/identity-mode";
import { titled } from "../../i18n/server";

// Customers: one client component, which calls the API through the route handler like the
// phone does. Its first read is made on the server and comes with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.nav.customers);

export default function CustomersPage() {
  return (
    <FirstRead
      path="/customers"
      reads={(trpc) => [trpc.customer.list.queryOptions(), trpc.job.list.queryOptions()]}
    >
      <CustomersScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

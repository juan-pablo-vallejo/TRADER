import { notFound } from "next/navigation";

import { FirstRead } from "../../../../server/first-read";
import { signInPath } from "../../../../server/identity-mode";
import { InvoiceScreen } from "./invoice-screen";
import { titled } from "../../../i18n/server";

// One invoice. An address that names no id at all is the not-found screen;
// whether the id is an invoice the caller may read is the API's answer. Its first read is
// made on the server and comes with the page, and with it the company and its customers: a
// draft says who it is from and who it is to. Its job's hours are read by the page, its PDF
// at a click.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const generateMetadata = () => titled((t) => t.nav.invoices);

export default async function InvoicePage(props: PageProps<"/invoices/[invoiceId]">) {
  const { invoiceId } = await props.params;
  if (!UUID.test(invoiceId)) notFound();
  return (
    <FirstRead
      path={`/invoices/${invoiceId}`}
      reads={(trpc) => [
        trpc.invoice.read.queryOptions({ invoiceId }),
        trpc.company.get.queryOptions(),
        trpc.customer.list.queryOptions(),
      ]}
    >
      <InvoiceScreen invoiceId={invoiceId} signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

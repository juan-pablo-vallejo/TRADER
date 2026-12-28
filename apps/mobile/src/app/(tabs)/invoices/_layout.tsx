// The Invoices tab's own stack: the list, and one invoice pushed over it, inside the tab so
// the admin's kept reads and the sync layer above the tabs are the invoice's too. Both draw
// their own navy band and the system's header is hidden; an invoice's band has its Back
// (ui/back-band.tsx). The swipe on iOS and Android's Back stay the platform's own.
import { Stack } from "expo-router";

export default function InvoicesStack() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

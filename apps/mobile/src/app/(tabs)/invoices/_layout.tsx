// The Invoices tab's own stack: the list, and one invoice pushed over it with the platform's
// own back (its swipe on iOS, the back button on Android), inside the tab so the admin's
// kept reads and the sync layer above the tabs are the invoice's too. The list draws its
// own navy band; an invoice's header is the platform's, in their navy, its title the
// invoice's number (app/(tabs)/invoices/[id].tsx).
import { Stack } from "expo-router";

import { fontFile } from "../../../fonts";
import { useStrings } from "../../../i18n";
import { color } from "../../../theme";

export default function InvoicesStack() {
  const { t } = useStrings();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        headerStyle: { backgroundColor: color.brandNavy },
        headerTintColor: color.onAction,
        headerTitleStyle: { fontFamily: fontFile("600"), color: color.onAction },
        headerBackTitle: t.invoices.back,
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="[id]" options={{ headerShown: true, title: "" }} />
    </Stack>
  );
}

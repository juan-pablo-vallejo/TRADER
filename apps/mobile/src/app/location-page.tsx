// Page 1, "Location at the clock": shown once, before the phone first asks for location,
// to a worker whose taps are stamped (arrival.tsx opens it after the first pull). Its button
// marks it seen and brings the phone's prompt at once; "Not now" or closing it marks it seen
// and asks nothing, and the clock works with entries marked as having no location
// (location-rules.ts).
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";

import { useStrings } from "../i18n";
import { askLocation } from "../location";
import { LOCATION_PAGE_SEEN } from "../location-rules";
import { deviceStore } from "../store/device";
import { Disclosure } from "../ui/disclosure";

export default function LocationPage() {
  const { t } = useStrings();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Shown is seen: the page comes once, whatever ends it.
  useEffect(() => {
    void deviceStore.write(LOCATION_PAGE_SEEN, "yes");
  }, []);
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/today"));
  return (
    <Disclosure
      testID="location-page"
      title={t.locationPage.title}
      body={t.locationPage.body}
      busy={busy}
      action={{
        label: t.locationPage.continue,
        onPress: () => {
          setBusy(true);
          void askLocation().finally(leave);
        },
      }}
      other={{ label: t.biometric.notNow, onPress: leave }}
      refused={null}
    />
  );
}

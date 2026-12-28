// One screen, after a sign-in by code on a phone that can hold a key (biometric-rules.ts,
// offersBiometric): sign in next time with Face ID or fingerprint, the passcode standing in.
// Turned on, the key is made for this person and replaces any other's; "Not now" is kept for
// this person on this phone, and Me turns it on later. Either way, then Today. It is drawn
// as the pages that ask for a permission are (ui/disclosure.tsx, AskPage), its words few and
// its band the taller for it. A failure is felt and said (feedback.ts).
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { DECLINED_BY, KEY_FOR, KEY_MADE_AT, useBiometrics } from "../biometrics";
import { announce, felt } from "../feedback";
import { useStrings } from "../i18n";
import { useSession } from "../session";
import { deviceStore } from "../store/device";
import { size } from "../theme";
import { text } from "../ui/controls";
import { AskPage } from "../ui/disclosure";
import { Notice } from "../ui/notice";
import { Text } from "../ui/text";

export default function BiometricOffer() {
  const { t } = useStrings();
  const b = t.biometric;
  const { who } = useLocalSearchParams<{ who: string }>();
  const { session } = useSession();
  const biometrics = useBiometrics();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = b.names[biometrics.name];

  const turnOn = async () => {
    if (session === null || session === undefined) return;
    setBusy(true);
    setFailed(false);
    const made = await biometrics.enroll(session, b.prompt);
    setBusy(false);
    if (!made) {
      setFailed(true);
      felt("error");
      announce(b.failed);
      return;
    }
    await deviceStore.write(KEY_FOR, who);
    await deviceStore.write(KEY_MADE_AT, new Date().toISOString());
    router.replace("/today");
  };
  const notNow = async () => {
    await deviceStore.write(DECLINED_BY, who);
    router.replace("/today");
  };

  return (
    <AskPage
      testID="biometric-offer"
      title={b.offerTitle}
      sign={biometrics.name === "faceId" ? "face" : "finger"}
      tall={size.bandTallest}
      no={{
        testID: "biometric-not-now",
        label: b.notNow,
        disabled: busy,
        onPress: () => void notNow(),
      }}
      yes={{
        testID: "biometric-on",
        label: busy ? b.turningOn : b.turnOn(name),
        disabled: busy,
        onPress: () => void turnOn(),
      }}
    >
      <Text style={text.body}>{b.offerBody(name)}</Text>
      {failed && (
        <Notice testID="biometric-failed" accessibilityRole="alert">
          {b.failed}
        </Notice>
      )}
    </AskPage>
  );
}

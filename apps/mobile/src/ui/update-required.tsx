// The screen that stands over the tabs while the server asks for a newer build
// (sync/today.ts, updateScreen), for a worker and an admin. It says what this version can
// no longer do, how many entries wait on this phone, and opens Get the app on the address
// the phone already talks to (the office's `/get`, which sends a phone to its own store). A
// worker may go on clocking on this build: their entries are saved here and go out once it
// is updated. An admin has nothing to carry on with here, so theirs has Sign out in its
// place: the way off this phone, which Me would otherwise be. Its two buttons stand at the
// foot of the screen, the update in red, last; at the largest text that one alone, and the
// other after the words.
import { Linking } from "react-native";

import { apiUrl } from "../config";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useSession } from "../session";
import { Band } from "./band";
import { Button, Page, Screen, text } from "./controls";
import { Text } from "./text";

export function UpdateRequired({
  update,
  onKeep,
}: {
  update: { for: "worker" | "admin"; waiting: number; keep: boolean };
  onKeep: () => void;
}) {
  const { t } = useStrings();
  const { signOut } = useSession();
  const s = t.update;
  const huge = useLayout().text === "huge";
  const other = (
    <>
      {update.keep && (
        <Button testID="update-keep" kind="secondary" label={s.keep} onPress={onKeep} />
      )}
      {update.for === "admin" && (
        <Button
          testID="update-sign-out"
          kind="secondary"
          label={t.me.signOut}
          onPress={() => void signOut()}
        />
      )}
    </>
  );
  return (
    <Screen
      testID="update-required"
      band={<Band title={s.title} />}
      alone
      foot={
        <>
          {!huge && other}
          {apiUrl !== null && (
            <Button
              testID="update-get"
              label={s.get}
              onPress={() => void Linking.openURL(`${apiUrl}/get`).catch(() => undefined)}
            />
          )}
        </>
      }
    >
      <Page>
        <Text testID="update-why" style={text.body}>
          {update.for === "admin" ? s.admin : s.worker}
        </Text>
        {update.waiting > 0 && (
          <Text testID="update-waiting" style={text.bodyStrong}>
            {s.waiting(update.waiting)}
          </Text>
        )}
        {huge && other}
      </Page>
    </Screen>
  );
}

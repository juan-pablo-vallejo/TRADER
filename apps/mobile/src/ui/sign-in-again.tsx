// The way back from a sign-in the server refuses, wherever the app says it was: the chip's
// sheet, Today with nothing loaded, Me and an admin's card. It is Me's own sign-out: the
// entries stay on this phone under their person and go when they sign in again, and the
// sign-in screen follows. Until it is tapped the person stays where they are, and the clock
// saves. Greyed on a phone with no connection, and said why (sync/today.ts, signInHeld).
import { useStrings } from "../i18n";
import { useSession } from "../session";
import { useSync } from "../sync/provider";
import { signInHeld } from "../sync/today";
import { Button, text } from "./controls";
import { Text } from "./text";

export function SignInAgain({ testID }: { testID: string }) {
  const { t } = useStrings();
  const { signOut } = useSession();
  const { online } = useSync();
  const held = signInHeld(online);
  return (
    <>
      <Button
        testID={testID}
        label={t.sync.signIn}
        disabled={held}
        // The tabs' layout goes to the sign-in screen as the session ends.
        onPress={() => void signOut()}
      />
      {held && (
        <Text testID={`${testID}-why`} style={text.secondary}>
          {t.sync.signInNeeds}
        </Text>
      )}
    </>
  );
}

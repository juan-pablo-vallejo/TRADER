// An admin's screen that could not be read from the office (admin/kept.ts): a card with a
// mark in calm ink, never the error's red. With an answer kept it says how things stood and
// when, and the screen keeps that answer under it. With none: the screen's own sentence that
// it needs a connection. Where the server answered, and refused the sign-in, the card says
// that in place of the connection, with the button that signs in again.
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { cardWords } from "../admin/kept";
import { useStrings } from "../i18n";
import { useSync } from "../sync/provider";
import { border, color, icon, size, space } from "../theme";
import { text } from "./controls";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";

export function KeptOffline({
  testID,
  at,
  timeZone,
  nothing,
}: {
  testID: string;
  // When the answer shown arrived; null when there is none.
  at: number | null;
  timeZone: string;
  nothing: string;
}) {
  const { t, language } = useStrings();
  const { refused } = useSync();
  return (
    <View testID={testID} style={styles.card}>
      <Ionicons
        name={refused ? "log-in-outline" : "cloud-offline-outline"}
        size={icon.large}
        color={color.inkSecondary}
      />
      <Text testID={`${testID}-words`} style={text.body} accessibilityRole="alert">
        {cardWords({ refused, at, now: Date.now(), timeZone, language, nothing }, t)}
      </Text>
      {refused && <SignInAgain testID={`${testID}-sign-in-again`} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
});

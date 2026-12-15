// An admin's screen that could not reach the office (admin/kept.ts): a card with the cloud
// mark in calm ink, never the error's red. With an answer kept it says how things stood and
// when, and the screen keeps that answer under it; with none, the screen's own sentence
// that it needs a connection.
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { keptDay } from "../admin/kept";
import { dayName, timeOfDay } from "../format";
import { useStrings } from "../i18n";
import { border, color, icon, size, space } from "../theme";
import { text } from "./controls";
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
  let words = nothing;
  if (at !== null) {
    const time = timeOfDay(new Date(at), timeZone, language);
    const day = keptDay(at, Date.now(), timeZone);
    words =
      day === null ? t.kept.asOf(time) : t.kept.asOfDay(dayName(day, language), time);
  }
  return (
    <View testID={testID} style={styles.card}>
      <Ionicons
        name="cloud-offline-outline"
        size={icon.large}
        color={color.inkSecondary}
      />
      <Text testID={`${testID}-words`} style={text.body} accessibilityRole="alert">
        {words}
      </Text>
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

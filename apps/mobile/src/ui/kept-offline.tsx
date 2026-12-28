// An admin's screen that could not be read from the office (admin/kept.ts): a card with a
// calm mark, never the error's red. With an answer kept it says how things stood and when,
// and the screen keeps that answer under it. With none: the screen's own sentence that it
// needs a connection. Either way Check now stands in it, in place of the one beside the
// title; Me has a button of its own. Where the server answered, and refused the sign-in,
// the card says that beside the amber flag, and the button below it signs in again: asking
// again would help nothing.
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { cardWords } from "../admin/kept";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useSync } from "../sync/provider";
import { color, grows, icon, size, space } from "../theme";
import { CheckNow } from "./age-line";
import { text } from "./controls";
import { Press } from "./press";
import { Card, Row } from "./rows";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";

export function KeptOffline({
  name,
  at,
  reading = false,
  onRefresh,
  timeZone,
  nothing,
}: {
  // The screen's, as its ids begin: `crew-offline`, `crew-age`, `crew-refresh`.
  name: string;
  // When the answer shown arrived; null when there is none.
  at: number | null;
  reading?: boolean;
  onRefresh?: () => void;
  timeZone: string;
  nothing: string;
}) {
  const { t, language } = useStrings();
  const { refused } = useSync();
  // At the largest text the words take the card's whole width, under the mark.
  const huge = useLayout().text === "huge";
  const { first, rest } = cardWords(
    { refused, at, now: Date.now(), timeZone, language, nothing },
    t,
  );
  return (
    <>
      <Card testID={`${name}-offline`}>
        <Row style={huge ? styles.stack : styles.row}>
          <Ionicons
            name={refused ? "flag" : "cloud-offline-outline"}
            size={icon.row}
            color={refused ? color.attentionInk : color.inkSecondary}
            allowFontScaling
            maxFontSizeMultiplier={grows.mark}
          />
          <View testID={`${name}-age`} style={!huge && styles.words}>
            <Text
              testID={`${name}-offline-words`}
              style={text.body}
              accessibilityRole="alert"
            >
              {first !== null && <Text style={text.bodyStrong}>{`${first} `}</Text>}
              {rest}
            </Text>
            {!refused && onRefresh !== undefined && (
              <Press
                testID={`${name}-refresh`}
                accessibilityRole="button"
                disabled={reading}
                onPress={onRefresh}
                style={styles.press}
              >
                <CheckNow asking={reading} />
              </Press>
            )}
          </View>
        </Row>
      </Card>
      {refused && <SignInAgain testID={`${name}-offline-sign-in-again`} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "flex-start", gap: space[3] },
  words: { flex: 1 },
  stack: { flexDirection: "column", alignItems: "stretch" },
  // Under the words, its room taken out of the card's own margin.
  press: {
    alignSelf: "flex-start",
    justifyContent: "center",
    marginBottom: -space[2],
    borderRadius: size.radiusCard,
  },
});

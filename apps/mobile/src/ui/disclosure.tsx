// A page that asks before one of the phone's own prompts: signing in with Face ID or a
// fingerprint (app/biometric-offer.tsx), location (app/location-page.tsx) and the clock by
// notification (app/arrival-page.tsx). Its navy band is tall, with a sign of what it asks for
// and the title at its foot; then the page's words; and at the foot of the screen its two
// answers, Not now first and the one that leads to the prompt, in red, last. At the phone's
// largest text the words need the room: the band is its title alone and the answers follow
// the words, so neither is reached before what it answers has been read.
//
// `Disclosure` is the two whose words are fixed (i18n/catalog.ts): with what the phone will
// ask for where the page leads to more than one prompt; and after a refusal, what the phone
// did not allow, first, and the way to its settings.
import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { color, grows, icon, size, space } from "../theme";
import { Band, type Sign } from "./band";
import { Button, Labelled, Page, Screen, text } from "./controls";
import { useFootRoom } from "./foot";
import { Card, Row } from "./rows";
import { Text } from "./text";

export type Answer = {
  testID: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
};

export function AskPage({
  testID,
  title,
  sign,
  tall = size.bandTall,
  no,
  between,
  yes,
  children,
}: {
  testID: string;
  title: string;
  sign: Sign;
  tall?: number;
  // Not now, first; the act last and in red; and one more way where there is one.
  no: Answer;
  between?: Answer | null;
  yes: Answer;
  children: ReactNode;
}) {
  const huge = useLayout().text === "huge";
  const room = useFootRoom();
  const answers = (
    <>
      <Button kind="secondary" {...no} />
      {between != null && <Button kind="secondary" {...between} />}
      <Button {...yes} />
    </>
  );
  return (
    <Screen
      testID={testID}
      band={<Band title={title} sign={huge ? undefined : sign} />}
      tall={huge ? undefined : tall}
      foot={huge ? undefined : answers}
    >
      <Page>
        {children}
        {huge && <View style={[styles.answers, { paddingBottom: room }]}>{answers}</View>}
      </Page>
    </Screen>
  );
}

// One thing the phone is asked for; `allowed` once a refusal has been answered.
export type Ask = { key: string; label: string; allowed: boolean };

export function Disclosure({
  testID,
  title,
  sign,
  body,
  action,
  busy,
  onNotNow,
  asks = [],
  refused = null,
}: {
  testID: string;
  title: string;
  sign: Sign;
  // Its paragraphs stand apart at an empty line.
  body: string;
  action: { label: string; onPress: () => void };
  busy: boolean;
  onNotNow: () => void;
  // What the phone will ask for, in order; after a refusal, what it allows.
  asks?: readonly Ask[];
  // The phone did not allow what the page asked for: said first, with the way to its
  // settings, where it is allowed; `again` while the phone may still ask.
  refused?: { why: string; onSettings: () => void; again: boolean } | null;
}) {
  const { t } = useStrings();
  const go: Answer = {
    testID: `${testID}-continue`,
    label: action.label,
    disabled: busy,
    onPress: action.onPress,
  };
  return (
    <AskPage
      testID={testID}
      title={title}
      sign={sign}
      no={{
        testID: `${testID}-not-now`,
        label: t.biometric.notNow,
        disabled: busy,
        onPress: onNotNow,
      }}
      between={refused?.again === true ? go : null}
      yes={
        refused === null
          ? go
          : {
              testID: `${testID}-settings`,
              label: t.arrival.openSettings,
              disabled: busy,
              onPress: refused.onSettings,
            }
      }
    >
      {refused !== null && (
        <View style={styles.refused}>
          <Ionicons
            name="flag"
            size={icon.line}
            color={color.attentionInk}
            allowFontScaling
            maxFontSizeMultiplier={grows.mark}
          />
          <Text
            testID={`${testID}-refused`}
            style={[text.body, styles.why]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {refused.why}
          </Text>
        </View>
      )}
      {refused !== null && asks.length > 0 && <Asks testID={testID} asks={asks} stands />}
      <View testID={`${testID}-body`} style={styles.words}>
        {body.split("\n\n").map((paragraph) => (
          <Text key={paragraph} style={text.body}>
            {paragraph}
          </Text>
        ))}
      </View>
      {refused === null && asks.length > 0 && <Asks testID={testID} asks={asks} />}
    </AskPage>
  );
}

// What the phone will ask for, numbered in its order where it is more than one thing; or,
// after a refusal (`stands`), where each of them stands, by a mark and a word.
function Asks({
  testID,
  asks,
  stands = false,
}: {
  testID: string;
  asks: readonly Ask[];
  stands?: boolean;
}) {
  const { t } = useStrings();
  const a = t.arrival.asks;
  const rows = asks.map(({ key, label, allowed }, i) => {
    const id = `${testID}-ask-${key}`;
    if (!stands) {
      return (
        <Text key={key} testID={id} style={text.body}>
          {asks.length > 1 ? `${String(i + 1)}. ${label}` : label}
        </Text>
      );
    }
    const word = allowed ? a.allowed : a.notAllowed;
    const ink = allowed ? color.doneInk : color.attentionInk;
    return (
      <Row
        key={key}
        testID={id}
        accessible
        accessibilityLabel={`${label}, ${word}`}
        style={styles.stand}
      >
        <Text style={[text.body, styles.asked]}>{label}</Text>
        <View style={styles.mark}>
          <Ionicons
            name={allowed ? "checkmark" : "flag"}
            size={icon.small}
            color={ink}
            allowFontScaling
            maxFontSizeMultiplier={grows.mark}
          />
          <Text style={[text.secondary, { color: ink }]}>{word}</Text>
        </View>
      </Row>
    );
  });
  return (
    <View testID={`${testID}-asks`}>
      <Labelled label={stands ? a.allows : a.heading}>
        {stands ? <Card>{rows}</Card> : rows}
      </Labelled>
    </View>
  );
}

const styles = StyleSheet.create({
  answers: { gap: space[2] },
  words: { gap: space[3] },
  refused: {
    flexDirection: "row",
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.attentionTint,
  },
  why: { flex: 1, color: color.attentionInk },
  // A row wraps at a large text size: the word that says where it stands goes under.
  stand: { flexWrap: "wrap" },
  asked: { flexGrow: 1, flexShrink: 1 },
  mark: { flexDirection: "row", alignItems: "center", gap: space[1] },
});

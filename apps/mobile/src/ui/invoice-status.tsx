// An invoice's marks: its status in the office's tone (admin/invoices.ts, STATUS_TONES),
// and Not sent beside it, neutral, where something is owed and no email has gone. Each an
// icon and a word, never colour alone; on the list and on one invoice alike.
import type { Ionicons } from "@expo/vector-icons";
import type { InvoiceStatus } from "@trader/api/contract";
import { StyleSheet, View } from "react-native";

import { STATUS_TONES, type Tone } from "../admin/invoices";
import { useStrings } from "../i18n";
import { color, space } from "../theme";
import { Pill } from "./choice";

const TONE: Record<
  Tone,
  { ink: string; tint: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  neutral: { ink: color.neutralInk, tint: color.neutralTint, icon: "ellipse-outline" },
  active: { ink: color.activeInk, tint: color.activeTint, icon: "time-outline" },
  done: { ink: color.doneInk, tint: color.doneTint, icon: "checkmark-circle-outline" },
  attention: { ink: color.attentionInk, tint: color.attentionTint, icon: "flag-outline" },
  problem: {
    ink: color.problemInk,
    tint: color.problemTint,
    icon: "alert-circle-outline",
  },
};

export function InvoiceMarks({
  status,
  notSent,
  testID,
}: {
  status: InvoiceStatus;
  notSent: boolean;
  testID: string;
}) {
  const { t } = useStrings();
  const tone = TONE[STATUS_TONES[status]];
  const neutral = TONE.neutral;
  return (
    <View style={styles.marks}>
      <Pill
        testID={`${testID}-status`}
        ink={tone.ink}
        tint={tone.tint}
        name={tone.icon}
        label={t.invoices.status[status]}
      />
      {notSent && (
        <Pill
          testID={`${testID}-not-sent`}
          ink={neutral.ink}
          tint={neutral.tint}
          name="mail-unread-outline"
          label={t.invoices.notSent}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  marks: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
});

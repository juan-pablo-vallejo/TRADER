// A toast: one line that says what was just done, under the screen's page, with at most one
// action (Undo), gone by itself after a few seconds, as the office's is (apps/web's
// toast.tsx, 7 s). Undo, once pressed, keeps it up and busy until the screen gives the
// outcome, which it then says in the same place. A refusal stays until closed, and so does
// every toast while a screen reader is on: nobody loses the action while reaching for it.
// What it says is announced by the screen that raised it (feedback.ts).
import { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { border, color, lift, size, space } from "../theme";
import { Button, text } from "./controls";
import { Text } from "./text";

const TOAST_MS = 7000;

export type ToastState = {
  id: number;
  text: string;
  undo?: () => void;
  busy?: boolean;
  // A refusal: it stays until closed.
  stays?: boolean;
};

export function Toast({
  toast,
  onClose,
}: {
  toast: ToastState | null;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const huge = useLayout().text === "huge";
  const [reader, setReader] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live) setReader(on);
    });
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setReader);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  const id = toast?.id;
  const held = toast === null || toast.busy === true || toast.stays === true || reader;
  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(onClose, TOAST_MS);
    return () => clearTimeout(timer);
  }, [id, held, onClose]);
  if (toast === null) return null;
  const closable = toast.stays === true || reader;
  return (
    <View
      testID="toast"
      style={[styles.toast, huge && styles.stack]}
      accessibilityLiveRegion="polite"
    >
      <Text testID="toast-text" style={[text.body, !huge && styles.fill]}>
        {toast.text}
      </Text>
      {toast.undo !== undefined && (
        <Button
          testID="toast-undo"
          kind="secondary"
          label={toast.busy === true ? t.schedule.undoing : t.schedule.undo}
          disabled={toast.busy === true}
          onPress={toast.undo}
        />
      )}
      {closable && toast.busy !== true && (
        <Button
          testID="toast-close"
          kind="secondary"
          label={t.schedule.close}
          onPress={onClose}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  toast: {
    ...lift,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    margin: space[4],
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  // At the largest text its action goes under its words.
  stack: { flexDirection: "column", alignItems: "stretch" },
});

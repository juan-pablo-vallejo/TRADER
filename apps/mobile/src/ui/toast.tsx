// A toast: one line that says what was just done, under the screen's page, with at most one
// action (Undo), gone by itself after a few seconds (theme.ts, time), as the office's is. It
// fades in place, and takes no press as it goes. Undo, once pressed, keeps it up and busy
// until the screen gives the outcome, which it then says in the same place. A refusal stays
// until closed, and so does every toast while a screen reader is on: nobody loses the action
// while reaching for it. What it says is announced by the screen that raised it (feedback.ts).
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";

import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useFade } from "../motion";
import { border, color, lift, size, space, time } from "../theme";
import { Button, text } from "./controls";
import { Text } from "./text";

export type ToastState = {
  id: number;
  text: string;
  undo?: () => void;
  busy?: boolean;
  // A refusal: it stays until closed.
  stays?: boolean;
};

export function Toast({
  toast: wanted,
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
  const id = wanted?.id;
  const held = wanted === null || wanted.busy === true || wanted.stays === true || reader;
  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(onClose, time.toast);
    return () => clearTimeout(timer);
  }, [id, held, onClose]);
  const { is, opacity } = useFade(wanted !== null);
  // What it last said goes with it.
  const last = useRef(wanted);
  if (wanted !== null) last.current = wanted;
  const toast = last.current;
  if (toast === null || is === "closed") return null;
  const closable = toast.stays === true || reader;
  return (
    <Animated.View
      testID="toast"
      style={[styles.toast, huge && styles.stack, { opacity }]}
      pointerEvents={is === "closing" ? "none" : "auto"}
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
          label={t.sheet.close}
          onPress={onClose}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Over the fade of the page's foot, which it stands above (ui/foot.tsx).
  toast: {
    ...lift,
    zIndex: 1,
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

// A toast: one line that says what was just done, under the screen's page, with at most one
// action (Undo), gone by itself after a few seconds (theme.ts, time), as the office's is. It
// fades in place, and takes no press as it goes. Undo, once pressed, keeps it up and busy
// until the screen gives the outcome, which it then says in the same place. A refusal has its
// mark and stays until closed, and so does every toast while a screen reader is on: nobody
// loses the action while reaching for it. With an action and a Close its words stand over the
// two. What it says is announced by the screen that raised it (feedback.ts).
import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { useScreenReader } from "../feedback";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useFade } from "../motion";
import { border, color, lift, size, space, time } from "../theme";
import { Button, text } from "./controls";
import { NoticeMark } from "./notice";
import { Text } from "./text";

export type ToastState = {
  id: number;
  text: string;
  undo?: () => void;
  busy?: boolean;
  // A refusal: it stays until closed. `flag`: no answer came, and nothing is known to have
  // failed (ui/notice.tsx).
  stays?: boolean;
  flag?: boolean;
};

export function Toast({
  toast: wanted,
  onClose,
}: {
  toast: ToastState | null;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const layout = useLayout();
  const beside = layout.roomy && layout.text !== "huge";
  const reader = useScreenReader();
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
  const both = closable && toast.undo !== undefined;
  const level = beside && !both;
  return (
    <Animated.View
      testID="toast"
      style={[styles.toast, !level && styles.stack, { opacity }]}
      pointerEvents={is === "closing" ? "none" : "auto"}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.said, level && styles.fill]}>
        {toast.stays === true && <NoticeMark flag={toast.flag} />}
        <Text testID="toast-text" style={[text.body, styles.fill]}>
          {toast.text}
        </Text>
      </View>
      {(closable || toast.undo !== undefined) && (
        <View style={[styles.acts, beside && styles.abreast]}>
          {toast.undo !== undefined && (
            <View style={beside && both && styles.fill}>
              <Button
                testID="toast-undo"
                kind="secondary"
                label={t.schedule.undo}
                spoken={toast.busy === true ? t.schedule.undoing : undefined}
                busy={toast.busy === true}
                disabled={toast.busy === true}
                onPress={toast.undo}
              />
            </View>
          )}
          {/* Its answer awaited, there is nothing to close yet. */}
          {closable && (
            <View style={beside && both && styles.close}>
              <Button
                testID="toast-close"
                kind="secondary"
                label={t.sheet.close}
                disabled={toast.busy === true}
                onPress={onClose}
              />
            </View>
          )}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  said: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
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
  // Where a button has no room beside words (layout.ts, roomy) its action goes under them.
  stack: { flexDirection: "column", alignItems: "stretch" },
  acts: { gap: space[2] },
  abreast: { flexDirection: "row" },
  close: { minWidth: size.cancel },
});

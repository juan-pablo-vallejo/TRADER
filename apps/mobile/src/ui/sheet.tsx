// A sheet from the bottom of the screen: one question, or one thing's details, over the
// screen that asked. The system's own modal, so the Android back button and a screen
// reader's escape close it; a tap on the dimmed screen behind it closes it too. The sheet
// stands on the keyboard, and the field being typed in is scrolled into view. An Android
// window drawn edge to edge does not shrink for the keyboard, so it is done here on both;
// where a window does shrink, there is nothing left to add.
import { type ComponentRef, type ReactNode, useRef } from "react";
import {
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useReduceMotion } from "../motion";
import { color, scrim, size, space } from "../theme";
import { text } from "./controls";
import { Text } from "./text";

export function Sheet({
  visible,
  onClose,
  title,
  testID,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  testID: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // Under Reduce Motion the sheet holds still: it is there, with nothing sliding in.
  const still = useReduceMotion();
  // A long sheet has less room over the keyboard, and the field may be past it. The scroll
  // view's own keyboard insets do not serve here: they scroll inside the sheet and never
  // lift it, and a short sheet is all under the keyboard.
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const fieldIntoView = ({ nativeEvent }: LayoutChangeEvent) => {
    const room = nativeEvent.layout.height;
    const inner = page.current?.getInnerViewRef();
    const field = TextInput.State.currentlyFocusedInput();
    if (inner == null || field == null) return;
    field.measureLayout(inner, (_x, y, _width, height) => {
      page.current?.scrollTo({ y: Math.max(0, y + height + space[3] - room) });
    });
  };
  return (
    <Modal
      visible={visible}
      transparent
      animationType={still ? "none" : "slide"}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <Pressable
          style={styles.behind}
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={[styles.panel, { paddingBottom: Math.max(insets.bottom, space[4]) }]}
        >
          <ScrollView
            ref={page}
            onLayout={fieldIntoView}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <Text style={text.heading} accessibilityRole="header">
              {title}
            </Text>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "flex-end" },
  behind: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: scrim,
  },
  panel: {
    maxHeight: "85%",
    backgroundColor: color.surface,
    borderTopLeftRadius: size.radiusPrimary,
    borderTopRightRadius: size.radiusPrimary,
    paddingTop: space[4],
  },
  // Its margins scroll with it: outside them a focus ring (ui/press.tsx) would be cut.
  content: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[2] },
});

// The app's one icon. It stands beside its word, or in a control that has a name of its own, and
// says nothing by itself: to a phone it is a letter of a font, which a screen reader would read
// out as a text, alone or among the words of what holds it. So each is drawn here, hidden from
// both phones' readers (a test holds it, test/styles.test.ts).
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";

import { grows } from "../theme";

type Props = ComponentProps<typeof Ionicons>;
export type IconName = Props["name"];

export function Icon({
  most = grows.mark,
  ...props
}: Pick<Props, "name" | "size" | "color" | "style"> & {
  // How many times it may grow with the phone's text size; null where its size is set by what
  // is round it, and it does not grow at all.
  most?: number | null;
}) {
  return (
    <Ionicons
      {...props}
      allowFontScaling={most !== null}
      maxFontSizeMultiplier={most ?? undefined}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

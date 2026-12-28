// D'Sierra's mark, on sign-in: their roller and brush, the app's own icon, from its one
// home in assets/brand. Decoration: a screen reader is told the screen's title, not this.
import { Image } from "react-native";

import { size } from "../theme";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native's way to name a bundled image
const icon = require("../../../../assets/brand/icon.png") as number;

export function Mark({ side }: { side: number }) {
  return (
    <Image
      source={icon}
      style={{
        width: side,
        height: side,
        borderRadius: side === size.mark ? size.radiusMark : size.radiusMarkSmall,
      }}
      // There with the page: Android fades in an image read from a file, over 300 ms, unless
      // told not to.
      fadeDuration={0}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

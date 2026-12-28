// What a list or a record stands in, one look for the whole app: a white card with a
// hairline edge and the app's lift, and in it rows, a hairline between them. The card's
// corners clip its rows, so a pressed row's tint never runs past them.
import { Ionicons } from "@expo/vector-icons";
import { Children, type ComponentProps, Fragment, isValidElement } from "react";
import { StyleSheet, View } from "react-native";

import { border, color, icon, lift, size, space } from "../theme";
import { Press } from "./press";

type ViewProps = ComponentProps<typeof View>;

// `flat`: on a sheet, which is white itself and lifted already.
export function Card({
  children,
  flat = false,
  ...props
}: Omit<ViewProps, "style"> & { flat?: boolean }) {
  return (
    // The lift is the outer view's: the clip inside it would cut the shadow on an iPhone.
    <View {...props} style={[styles.card, !flat && lift]}>
      <View style={styles.clip}>
        {Children.toArray(children).map((row, i) => (
          <Fragment key={isValidElement(row) ? row.key : i}>
            {i > 0 && <View style={styles.between} />}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

// One row, its parts side by side. What opens something or is chosen is pressed whole.
export function Row({ onPress, style, ...props }: ViewProps & { onPress?: () => void }) {
  return onPress === undefined ? (
    <View {...props} style={[styles.row, style]} />
  ) : (
    <Press {...props} onPress={onPress} ring="inside" style={[styles.row, style]} />
  );
}

// At the end of a row that opens something.
export function Chevron() {
  return (
    <Ionicons
      name="chevron-forward"
      size={icon.line}
      color={color.inkSecondary}
      style={styles.chevron}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  clip: { overflow: "hidden", borderRadius: size.radiusCard - border.hairline },
  between: { height: border.hairline, backgroundColor: color.border },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.row,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  },
  // The glyph has room of its own around it: moved out, its tip ends nearer the row's margin.
  chevron: { marginRight: -space[1] },
});

// A card that stands where an answer will, while a screen awaits its first one: grey bars of a
// person's row, still, and only once the wait is long enough to be noticed (theme.ts, time).
// Its heading is known and stands from the start. No screen reader stops here: the line
// that says how old the answer is says that it is being read.
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { useFade } from "../motion";
import { color, space, time, type } from "../theme";
import { Card, Row } from "./rows";

export function StillCard() {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), time.wait);
    return () => clearTimeout(timer);
  }, []);
  const { opacity } = useFade(waited);
  return (
    <Animated.View
      style={{ opacity }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Card>
        <Row style={styles.row}>
          <View style={[styles.line, { height: type.body.lineHeight }]}>
            <View style={[styles.bar, styles.name]} />
          </View>
          <View style={[styles.line, { height: type.secondary.lineHeight + space[2] }]}>
            <View style={[styles.bar, styles.job]} />
          </View>
        </Row>
      </Card>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "column", alignItems: "stretch", gap: 0 },
  line: { justifyContent: "center" },
  bar: { height: space[3], borderRadius: space[1], backgroundColor: color.border },
  name: { width: "45%" },
  job: { width: "65%" },
});

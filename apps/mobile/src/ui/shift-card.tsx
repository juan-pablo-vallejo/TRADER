// One shift to come, whole: its day, the job, the hours and the address. A press opens the
// job (ui/job-sheet.tsx); there is no clock on it. Tomorrow's stands so on Today, and the next
// one on Week.
import type { PullOutput } from "@trader/api/contract";
import { StyleSheet, View } from "react-native";

import { parted, wallTime } from "../format";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { space } from "../theme";
import { text } from "./controls";
import { Card, Chevron, Row } from "./rows";
import { Text } from "./text";

export function ShiftCard({
  testID,
  day,
  shift,
  onPress,
}: {
  testID: string;
  // Its day, as it is written over the job.
  day: string;
  shift: PullOutput["shifts"][number];
  onPress: () => void;
}) {
  const { t, language } = useStrings();
  const huge = useLayout().text === "huge";
  const { name, address } = shift.job;
  const hours = t.today.shiftHours(
    wallTime(shift.start, language),
    wallTime(shift.end, language),
  );
  return (
    <Card>
      <Row
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={[day, name, hours, address]
          .filter((part) => part !== null)
          .join(", ")}
        onPress={onPress}
      >
        <View style={styles.words}>
          <Text style={text.label} {...parted(day, huge)} />
          <View>
            <Text style={text.bodyStrong}>{name}</Text>
            <Text style={[text.body, styles.figures]}>{hours}</Text>
          </View>
          {address !== null && <Text style={text.secondary}>{address}</Text>}
        </View>
        <Chevron />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, gap: space[1] },
  figures: { fontVariant: ["tabular-nums"] },
});

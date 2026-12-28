// The day's entries (sync/day-entries.ts) as a person reads them: what was pressed, when, and
// where it stands, a sign and the chip's own word. Today lists them under the job, the newest
// first; the sheet the chip opens writes its rows the same way (ui/sync-chip.tsx).
import { type ReactNode, useEffect, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";

import { dayName, DOT, parted, timeOfDay } from "../format";
import { useSpeech, useStrings } from "../i18n";
import { underEdge, useLayout } from "../layout";
import type { DayEntry, EntryState } from "../sync/day-entries";
import { border, color, icon, space } from "../theme";
import { useBandFrame } from "./band-frame";
import { text } from "./controls";
import { Icon, type IconName } from "./icon";
import { Card, Row } from "./rows";
import { Text } from "./text";

const SIGNS: Record<EntryState, { icon: IconName; ink: string }> = {
  sent: { icon: "checkmark", ink: color.inkSecondary },
  saved: { icon: "phone-portrait-outline", ink: color.neutralInk },
  sending: { icon: "arrow-up-circle-outline", ink: color.activeInk },
  refused: { icon: "alert-circle", ink: color.problemInk },
};

// The two ends of an entry's line: what was pressed, and when; with its day, where given.
export function useEnds(
  zone: string,
): (entry: Pick<DayEntry, "type" | "at">, day?: string) => [string, string] {
  const { t, language } = useStrings();
  return ({ type, at }, day) => {
    const time = timeOfDay(at, zone, language);
    return [
      t.entry.types[type],
      day === undefined ? time : `${dayName(day, language)}, ${time}`,
    ];
  };
}

export function EntryRow({
  testID,
  entry,
  zone,
  under = false,
  day,
  job,
  note = null,
  children,
  onLayout,
}: {
  testID: string;
  entry: Pick<DayEntry, "type" | "at" | "day" | "state">;
  // The company's.
  zone: string;
  // The time under what was pressed, as in every row of its list (layout.ts, beside).
  under?: boolean;
  // Where the entry's day is written: beside its time, beside its job, or nowhere, for one of
  // today's.
  day?: "time" | "job";
  // The job's name, where it is said.
  job?: string;
  // What is said of it: why it was refused, or when it will be sent.
  note?: string | null;
  // What can be done about it.
  children?: ReactNode;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { t, language } = useStrings();
  const speech = useSpeech();
  const huge = useLayout().text === "huge";
  const sign = SIGNS[entry.state];
  const word = t.sync.chip[entry.state];
  const [pressed, when] = useEnds(zone)(entry, day === "time" ? entry.day : undefined);
  const about = [day === "job" ? dayName(entry.day, language) : undefined, job].filter(
    (part) => part !== undefined,
  );
  // Read whole in one stop, but where it holds something to press.
  const whole = !children;
  return (
    <Row
      testID={testID}
      onLayout={onLayout}
      accessible={whole}
      accessibilityLanguage={speech}
      accessibilityLabel={
        whole
          ? [pressed, when, ...about, word, note]
              .filter((part) => part !== null)
              .join(", ")
          : undefined
      }
      style={[styles.row, entry.state === "refused" && styles.refused]}
    >
      <View style={!under && styles.first}>
        <Text style={text.bodyStrong}>{pressed}</Text>
        <Text style={[text.body, styles.figures]}>{when}</Text>
      </View>
      {about.length > 0 && (
        <Text style={text.secondary} {...parted(about.join(DOT), huge)} />
      )}
      <View style={styles.state}>
        <Icon name={sign.icon} size={icon.small} color={sign.ink} />
        <Text style={[text.secondary, styles.word, { color: sign.ink }]}>{word}</Text>
      </View>
      {note !== null && (
        <Text
          style={[entry.state === "refused" ? text.said : text.secondary, styles.note]}
        >
          {note}
        </Text>
      )}
      {!whole && <View style={styles.act}>{children}</View>}
    </Row>
  );
}

type Place = { y: number; height: number };
const placeOf = ({ nativeEvent: { layout } }: LayoutChangeEvent): Place => ({
  y: layout.y,
  height: layout.height,
});
const same = (a: Place | undefined, b: Place) =>
  a !== undefined && a.y === b.y && a.height === b.height;

// Today's list, a part of the page's own (ui/controls.tsx, Page). At the largest text its
// first row is never cut through at the page's edge (layout.ts, underEdge).
export function DayEntries({
  entries,
  zone,
  today,
  jobName,
  end,
  about,
  onAbout,
}: {
  entries: readonly DayEntry[];
  zone: string;
  // The company's present day.
  today: string;
  jobName: (jobId: string) => string;
  // At the heading's right end: the day's hours, or for a moment that a tap was saved.
  end?: ReactNode;
  // The entry the clock's line is about, and whether it stands whole in the page as it opens.
  about: string | null;
  onAbout: (whole: boolean) => void;
}) {
  const { t } = useStrings();
  const layout = useLayout();
  const huge = layout.text === "huge";
  const ends = useEnds(zone);
  const dayOf = (entry: DayEntry) => (entry.day === today ? undefined : entry.day);
  const under = !layout.beside(entries.map((entry) => ends(entry, dayOf(entry))));
  const { view } = useBandFrame();
  const [list, setList] = useState<Place>();
  const [head, setHead] = useState<Place>();
  const [card, setCard] = useState<Place>();
  const [rows, setRows] = useState<Record<string, Place>>({});

  const top = (card?.y ?? 0) + border.hairline;
  const first = rows[entries[0]?.id ?? ""];
  const room =
    huge && list !== undefined && head !== undefined && first !== undefined
      ? underEdge(
          {
            y: list.y,
            first: head.height + space[2] + border.hairline + first.height,
          },
          view,
        )
      : 0;

  const row = about === null ? undefined : rows[about];
  // Not known before all of it has been laid out.
  const whole =
    list === undefined || card === undefined || row === undefined || view === 0
      ? undefined
      : list.y + top + row.y + row.height <= view;
  useEffect(() => {
    if (whole !== undefined) onAbout(whole);
  }, [whole, onAbout]);

  const jobs = new Set(entries.map((entry) => entry.jobId));
  return (
    <View
      testID="today-entries"
      onLayout={(event) => {
        const at = placeOf(event);
        setList((was) => (same(was, at) ? was : at));
      }}
      style={[styles.list, { paddingTop: room }]}
    >
      <View
        onLayout={(event) => {
          const at = placeOf(event);
          setHead((was) => (same(was, at) ? was : at));
        }}
        style={styles.head}
      >
        <Text style={text.label} accessibilityRole="header">
          {t.sync.waitingTitle}
        </Text>
        {end}
      </View>
      <Card
        onLayout={(event) => {
          const at = placeOf(event);
          setCard((was) => (same(was, at) ? was : at));
        }}
      >
        {entries.map((entry, i) => (
          <EntryRow
            key={entry.id}
            testID={`today-entry-${i}`}
            entry={entry}
            zone={zone}
            under={under}
            day={dayOf(entry) === undefined ? undefined : "time"}
            job={jobs.size > 1 ? jobName(entry.jobId) : undefined}
            onLayout={(event) => {
              const at = placeOf(event);
              setRows((was) =>
                same(was[entry.id], at) ? was : { ...was, [entry.id]: at },
              );
            }}
          />
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: 0,
    paddingVertical: space[2],
  },
  refused: { backgroundColor: color.problemTint },
  // The time goes under what was pressed where the two do not fit on a line.
  first: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space[2],
  },
  figures: { fontVariant: ["tabular-nums"] },
  state: { flexDirection: "row", alignItems: "center", gap: space[1] },
  word: { flexShrink: 1 },
  note: { paddingTop: space[1] },
  act: { paddingTop: space[3], paddingBottom: space[1] },
  list: { gap: space[2] },
  head: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space[2],
    // What stands at its end is in line with the times under it.
    paddingRight: space[4],
    minHeight: icon.line,
  },
});

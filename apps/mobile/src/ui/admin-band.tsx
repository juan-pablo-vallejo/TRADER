// What stands over an admin's list, on every page of theirs. The band: the title, at its
// right end how old the answer is and Check now (ui/age-line.tsx), and under it the page's
// figures or, on Schedule, the day chosen, which take the age's place while the band is shut
// (ui/band-frame.tsx). No entries chip: an admin never clocks, so no entry of theirs waits on
// this phone. Then, first on the page (AdminHead), what the band has no room for at a large
// text, and over an answer that could not be read again the card that says why and how things
// stood: it holds Check now itself, and the band then says no age.
import type { ReactNode } from "react";
import { StyleSheet, type TextStyle, View } from "react-native";

import type { Kept } from "../admin/kept";
import { NBSP } from "../format";
import { useLayout } from "../layout";
import { color, size, space, type } from "../theme";
import { AgeLine } from "./age-line";
import { Band, Fact } from "./band";
import { useBandFrame } from "./band-frame";
import { KeptOffline } from "./kept-offline";
import { Press } from "./press";
import { Text } from "./text";

type Head = {
  // The page's name, as its ids begin: `crew-refresh`, `crew-age`, `crew-offline`.
  name: string;
  kept: Pick<Kept<unknown>, "at" | "reading" | "failed">;
  onRefresh: () => void;
};

export function AdminBand({
  name,
  kept,
  onRefresh,
  title,
  children,
}: Head & { title: string; children: ReactNode }) {
  const { ageLines } = useLayout();
  const { shut } = useBandFrame();
  return (
    <Band
      title={title}
      beside={
        !shut &&
        ageLines > 0 &&
        !kept.failed && (
          <AgeLine
            band
            name={name}
            at={kept.at}
            reading={kept.reading}
            onRefresh={onRefresh}
          />
        )
      }
    >
      {children}
    </Band>
  );
}

export function AdminHead({
  name,
  kept,
  onRefresh,
  timeZone,
  nothing,
  restBelow = false,
  children,
}: Head & {
  timeZone: string;
  // The page's own sentence that it needs a connection, where no answer is kept.
  nothing: string;
  // The page draws `KeptRest` under its list (ui/kept-offline.tsx).
  restBelow?: boolean;
  // The band's figures, which it drops at the largest text.
  children?: ReactNode;
}) {
  const layout = useLayout();
  // Never read, and not to be read now: the figures have nothing to say, nor a line to hold.
  const none = kept.at === null && kept.failed;
  return (
    <>
      {layout.text === "huge" && !none && children}
      {kept.failed ? (
        <KeptOffline
          name={name}
          at={kept.at}
          reading={kept.reading}
          onRefresh={onRefresh}
          timeZone={timeZone}
          nothing={nothing}
          restBelow={restBelow}
        />
      ) : (
        layout.ageLines === 0 && (
          <AgeLine
            name={name}
            at={kept.at}
            reading={kept.reading}
            onRefresh={onRefresh}
          />
        )
      )}
    </>
  );
}

// Each figure with its word, whole: a line too long for the phone wraps between two. On the
// band the figure stands out; on the page, at the largest text, and in a shut band both are
// the words' size. A shut band shows as many as fit beside the title, the first ones first,
// and a sum that stands alone without its word where the two do not fit.
// Null: not known yet, and the line is held (ui/band.tsx).
export function Figures({
  name,
  figures,
  none = "",
  under,
  onUnder,
}: {
  name: string;
  figures: { id: string; value: string; word: string }[] | null;
  // The sentence in their place where there is nothing to count.
  none?: string;
  // A line under them, as what of the sum owed is late; a button where it can be shown,
  // given how much of the page the open band covers.
  under?: string;
  onUnder?: (over: number) => void;
}) {
  const page = useLayout().text === "huge";
  const { shut, over } = useBandFrame();
  if (figures === null) return <AdminFact>{null}</AdminFact>;
  const each = figures.map(({ id, value, word }) => (
    <Text
      key={id}
      testID={`${name}-count-${id}`}
      style={page ? styles.wordPage : shut ? styles.under : styles.word}
    >
      <Text style={page ? styles.valuePage : shut ? styles.valueShut : styles.value}>
        {value + NBSP}
      </Text>
      {word}
    </Text>
  ));
  if (shut) {
    const [sum] = figures.length === 1 ? figures : [];
    return (
      <View testID={`${name}-figures`} style={styles.shut}>
        {/* As high as the band's one line: what does not fit wraps out of sight below it. */}
        <View style={styles.line} />
        {sum !== undefined ? (
          <>
            <Text
              testID={`${name}-count-${sum.id}`}
              accessibilityLabel={`${sum.value} ${sum.word}`}
              style={[styles.under, styles.valueShut]}
            >
              {sum.value}
            </Text>
            <Text aria-hidden style={[styles.under, styles.wordShut]}>
              {sum.word}
            </Text>
          </>
        ) : each.length === 0 ? (
          <Text style={styles.under}>{none}</Text>
        ) : (
          each
        )}
      </View>
    );
  }
  return (
    <View testID={`${name}-figures`}>
      {each.length === 0 ? (
        <Text style={page ? styles.nonePage : styles.fact}>{none}</Text>
      ) : (
        <View style={[styles.figures, each.length > 3 && styles.close]}>{each}</View>
      )}
      {under !== undefined &&
        (onUnder === undefined ? (
          <Text style={page ? styles.wordPage : styles.under}>{under}</Text>
        ) : (
          <Press
            testID={`${name}-under`}
            accessibilityRole="button"
            accessibilityLabel={under}
            ring={page ? "navy" : "white"}
            onPress={() => onUnder(over)}
            style={({ pressed }) => [
              styles.press,
              pressed && (page ? styles.pressedPage : styles.pressed),
            ]}
          >
            <Text style={[page ? styles.linkPage : styles.linkBand, styles.link]}>
              {under}
            </Text>
          </Press>
        ))}
    </View>
  );
}

// The band's line in words, as high as the figures are, so an admin's bands are one height.
export function AdminFact({
  children,
  testID,
}: {
  children: string | null;
  testID?: string;
}) {
  return (
    <Fact testID={testID} style={styles.fact}>
      {children}
    </Fact>
  );
}

const lineHeight = type.title.lineHeight;
const styles = StyleSheet.create({
  figures: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: space[4],
    rowGap: space[1],
  },
  close: { columnGap: space[3] },
  value: {
    ...(type.title as TextStyle),
    color: color.onAction,
    fontVariant: ["tabular-nums"],
  },
  word: { ...(type.secondary as TextStyle), lineHeight, color: color.onBrandNavySoft },
  under: { ...(type.secondary as TextStyle), color: color.onBrandNavySoft },
  // A target's height in the room of its line, the rest of it out of the band's margin.
  press: {
    alignSelf: "flex-start",
    justifyContent: "center",
    marginTop: -space[2],
    marginBottom: -space[4],
    marginHorizontal: -space[2],
    paddingHorizontal: space[2],
    borderRadius: size.radiusCard,
  },
  pressed: { backgroundColor: color.actionPressed },
  pressedPage: { backgroundColor: color.actionTint },
  link: { textDecorationLine: "underline" },
  linkBand: { ...(type.secondary as TextStyle), color: color.onAction },
  linkPage: { ...(type.secondary as TextStyle), color: color.action },
  shut: {
    flex: 1,
    height: size.target,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    columnGap: space[3],
    // Clipped, and each thing in it measured at its full width: none is broken to fit.
    overflow: "scroll",
  },
  line: { height: size.target, marginRight: -space[3] },
  valueShut: {
    fontWeight: "600",
    color: color.onAction,
    fontVariant: ["tabular-nums"],
  },
  // A space after its sum, not the gap between two figures.
  wordShut: { marginLeft: -space[2] },
  fact: { ...(type.body as TextStyle), lineHeight, color: color.onAction },
  valuePage: { fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] },
  wordPage: { ...(type.secondary as TextStyle), color: color.inkSecondary },
  nonePage: { ...(type.body as TextStyle), color: color.ink },
});

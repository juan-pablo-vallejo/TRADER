// What stands over an admin's list, on every page of theirs. The band: the title, at its
// right end how old the answer is and Check now (ui/age-line.tsx), and under it the page's
// figures or, on Schedule, the day chosen, which take the age's place while the band is shut
// (ui/band-frame.tsx). No entries chip: an admin never clocks, so no entry of theirs waits on
// this phone. Then, first on the page (AdminHead), what the band has no room for at a large
// text, and over an answer that could not be read again the card that says why and how things
// stood: it holds Check now itself, and the band then says no age.
import { type ReactNode, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";

import type { Kept } from "../admin/kept";
import { NBSP } from "../format";
import { shutCounts, shutDay, useLayout } from "../layout";
import { color, size, space, type } from "../theme";
import { AgeLine } from "./age-line";
import { Band, Fact } from "./band";
import { useBandFrame } from "./band-frame";
import { KeptOffline } from "./kept-offline";
import { Press } from "./press";
import { StillFigures } from "./still";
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

// The end of a shut band's one line, beside the title: of its parts, each whole or not there at
// all, the ones `stand` finds the room for (layout.ts). The phone measures them (`onLayout`):
// until it has, each lies at its full width, and what has no room wraps out of sight below the
// line; what is `aside` is measured unseen, out of the line. What stands is remembered by the
// words, the phone's width and its text size: a band that shuts again has it at once.
const standing = new Map<string, readonly number[]>();
function ShutLine({
  testID,
  parts,
  stand,
}: {
  testID?: string;
  parts: readonly {
    words: string;
    aside?: boolean;
    draw: (onLayout?: (event: LayoutChangeEvent) => void) => ReactNode;
  }[];
  stand: (widths: readonly number[], room: number) => readonly number[];
}) {
  const { width, fontScale } = useWindowDimensions();
  const about = [testID, width, fontScale, ...parts.map(({ words }) => words)].join("\n");
  const laid = useRef<{ about: string; room?: number; widths: number[] }>({
    about,
    widths: [],
  });
  const [, redraw] = useState(0);
  // The room, or the part at `place`, laid out.
  const measured =
    (place: number | "room") =>
    ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
      if (laid.current.about !== about) laid.current = { about, widths: [] };
      if (place === "room") laid.current.room = layout.width;
      else laid.current.widths[place] = layout.width;
      const { room, widths } = laid.current;
      if (room === undefined || parts.some((_, i) => widths[i] === undefined)) return;
      standing.set(about, stand(widths, room));
      redraw((n) => n + 1);
    };
  const stands = standing.get(about);
  if (stands !== undefined) {
    return (
      <View key={about} testID={testID} style={styles.shut}>
        {parts.filter((_, i) => stands.includes(i)).map(({ draw }) => draw())}
      </View>
    );
  }
  return (
    <View
      key={about}
      testID={testID}
      onLayout={measured("room")}
      style={[styles.shut, styles.laying]}
    >
      <View style={styles.line} />
      {parts.map(({ words, aside = false, draw }, i) =>
        aside ? (
          <View key={words} aria-hidden style={styles.aside}>
            {draw(measured(i))}
          </View>
        ) : (
          draw(measured(i))
        ),
      )}
    </View>
  );
}

// Each figure with its word, whole: a line too long for the phone wraps between two. On the
// band the figure stands out; on the page, at the largest text, and in a shut band both are
// the words' size. A shut band shows them all beside the title, or as many as fit there, the
// first ones first, and "…" after them; a sum that stands alone, without its word where the
// two do not fit.
// Null: not known yet, and the line is held (ui/band.tsx), with bars over it while they are read.
export function Figures({
  name,
  figures,
  still = 0,
  none = "",
  under,
  onUnder,
}: {
  name: string;
  figures: { id: string; value: string; word: string }[] | null;
  // How many stand still in their place while their first answer is awaited (ui/still.tsx).
  still?: number;
  // The sentence in their place where there is nothing to count.
  none?: string;
  // A line under them, as what of the sum owed is late; a button where it can be shown,
  // given how much of the page the open band covers.
  under?: string;
  onUnder?: (over: number) => void;
}) {
  const page = useLayout().text === "huge";
  const { shut, over } = useBandFrame();
  if (figures === null) {
    const line = <AdminFact>{null}</AdminFact>;
    if (page || shut || still === 0) return line;
    return (
      <View>
        {line}
        <StillFigures count={still} />
      </View>
    );
  }
  const draw =
    ({ id, value, word }: (typeof figures)[number]) =>
    (onLayout?: (event: LayoutChangeEvent) => void) => (
      <Text
        key={id}
        testID={`${name}-count-${id}`}
        style={page ? styles.wordPage : shut ? styles.under : styles.word}
        onLayout={onLayout}
      >
        <Text style={page ? styles.valuePage : shut ? styles.valueShut : styles.value}>
          {value + NBSP}
        </Text>
        {word}
      </Text>
    );
  if (shut && figures.length > 1) {
    const more = (onLayout?: (event: LayoutChangeEvent) => void) => (
      <Text
        key="more"
        testID={`${name}-count-more`}
        style={[styles.under, styles.more]}
        onLayout={onLayout}
      >
        …
      </Text>
    );
    return (
      <ShutLine
        testID={`${name}-figures`}
        parts={[
          ...figures.map((one) => ({
            words: `${one.value} ${one.word}`,
            draw: draw(one),
          })),
          { words: "…", aside: true, draw: more },
        ]}
        stand={shutCounts}
      />
    );
  }
  if (shut) {
    const [sum] = figures;
    return (
      <View testID={`${name}-figures`} style={[styles.shut, styles.laying]}>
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
        ) : (
          <Text style={styles.under}>{none}</Text>
        )}
      </View>
    );
  }
  return (
    <View testID={`${name}-figures`}>
      {figures.length === 0 ? (
        <Text style={page ? styles.nonePage : styles.fact}>{none}</Text>
      ) : (
        <View style={[styles.figures, figures.length > 3 && styles.close]}>
          {figures.map((one) => draw(one)())}
        </View>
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

// The band's line in words, as high as the figures are, so an admin's bands are one height. In a
// shut band without the room for the whole it is the first of `shorter` that has it, the
// longest first; a screen reader says the whole.
export function AdminFact({
  children,
  testID,
  shorter,
}: {
  children: string | null;
  testID?: string;
  shorter?: readonly string[];
}) {
  const { shut } = useBandFrame();
  if (shut && children !== null && shorter !== undefined) {
    return (
      <ShutLine
        parts={[children, ...shorter].map((words, i) => ({
          words,
          aside: i > 0,
          draw: (onLayout) => (
            <Text
              key={words}
              testID={testID}
              accessibilityLabel={children}
              style={styles.factShut}
              onLayout={onLayout}
            >
              {words}
            </Text>
          ),
        }))}
        stand={shutDay}
      />
    );
  }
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
    alignItems: "center",
    justifyContent: "flex-end",
    columnGap: space[3],
  },
  // Clipped, and each thing in it measured at its full width: none is broken to fit.
  laying: { flexWrap: "wrap", overflow: "scroll" },
  aside: { position: "absolute", opacity: 0 },
  line: { height: size.target, marginRight: -space[3] },
  // A space after the last count, not the gap between two.
  more: { marginLeft: space[1] - space[3] },
  valueShut: {
    fontWeight: "600",
    color: color.onAction,
    fontVariant: ["tabular-nums"],
  },
  // A space after its sum, not the gap between two figures.
  wordShut: { marginLeft: -space[2] },
  fact: { ...(type.body as TextStyle), lineHeight, color: color.onAction },
  factShut: { ...(type.body as TextStyle), color: color.onBrandNavySoft },
  valuePage: { fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] },
  wordPage: { ...(type.secondary as TextStyle), color: color.inkSecondary },
  nonePage: { ...(type.body as TextStyle), color: color.ink },
});

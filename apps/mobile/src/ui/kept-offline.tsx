// An admin's screen that could not be read from the office (admin/kept.ts): the amber box
// of what asks for a look, never the error's red. With an answer kept it says whether the phone has no
// connection or the office's system did not answer, how things stood and when, and the
// screen keeps that answer under it. With none: the screen's own sentence that it
// needs a connection. Either way Check now stands in it, in place of the one beside the
// title; Me has a button of its own. Where the server answered, and refused the sign-in,
// the box says that beside the flag, and the button below it signs in again: asking again
// would help nothing.
//
// At the largest text the first words stand beside the mark, and the sentence under both;
// on the smallest phone the whole box would then fill the window. A page that
// draws `KeptRest` under its list has there the first words and Check now over it, and the
// rest of the sentence after it, so the list itself is in view.
import { StyleSheet } from "react-native";

import { cardWords, type Kept } from "../admin/kept";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useSync } from "../sync/provider";
import { size, space } from "../theme";
import { CheckNow } from "./age-line";
import { text } from "./controls";
import { NoticeBox, noticeText } from "./notice";
import { Press } from "./press";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";

// Whether the box is parted so: one over a refused sign-in has no first words.
function useParted(at: number | null): boolean {
  const layout = useLayout();
  const { refused } = useSync();
  return layout.width === "compact" && layout.text === "huge" && at !== null && !refused;
}

export function KeptRest({
  name,
  kept,
  timeZone,
}: {
  name: string;
  kept: Pick<Kept<unknown>, "at" | "failed">;
  timeZone: string;
}) {
  const { t, language } = useStrings();
  const { refused, online } = useSync();
  if (!useParted(kept.at) || !kept.failed) return null;
  const { rest } = cardWords(
    { refused, online, at: kept.at, now: Date.now(), timeZone, language, nothing: "" },
    t,
  );
  return (
    <Text testID={`${name}-offline-rest`} style={text.body}>
      {rest}
    </Text>
  );
}

export function KeptOffline({
  name,
  at,
  reading = false,
  onRefresh,
  timeZone,
  nothing,
  restBelow = false,
}: {
  // The screen's, as its ids begin: `crew-offline`, `crew-age`, `crew-refresh`.
  name: string;
  // When the answer shown arrived; null when there is none.
  at: number | null;
  reading?: boolean;
  onRefresh?: () => void;
  timeZone: string;
  nothing: string;
  restBelow?: boolean;
}) {
  const { t, language } = useStrings();
  const { refused, online } = useSync();
  const huge = useLayout().text === "huge";
  const parted = useParted(at) && restBelow;
  const { first, rest } = cardWords(
    { refused, online, at, now: Date.now(), timeZone, language, nothing },
    t,
  );
  // The first words alone beside the mark, the rest under both.
  const apart = huge && first !== null;
  const again = !refused && onRefresh !== undefined && (
    <Press
      testID={`${name}-refresh`}
      accessibilityRole="button"
      disabled={reading}
      onPress={onRefresh}
      style={styles.press}
    >
      <CheckNow asking={reading} />
    </Press>
  );
  return (
    <>
      <NoticeBox
        testID={`${name}-offline`}
        mark={!refused && online === false ? "cloud-offline-outline" : "flag"}
        under={
          apart && (
            <>
              {!parted && <Text style={noticeText.words}>{rest}</Text>}
              {again}
            </>
          )
        }
      >
        <Text
          testID={`${name}-offline-words`}
          style={noticeText.words}
          accessibilityRole="alert"
        >
          {first !== null && (
            <Text style={noticeText.strong}>{apart ? first : `${first} `}</Text>
          )}
          {!apart && rest}
        </Text>
        {!apart && again}
      </NoticeBox>
      {refused && <SignInAgain testID={`${name}-offline-sign-in-again`} />}
    </>
  );
}

const styles = StyleSheet.create({
  // Under the words, its room taken out of the box's own margin.
  press: {
    alignSelf: "flex-start",
    justifyContent: "center",
    marginBottom: -space[2],
    borderRadius: size.radiusCard,
  },
});

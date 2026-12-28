// A sheet from the bottom of the screen: one question, or one thing's details, over the
// screen that asked. The system's own modal, so the Android back button closes it; so do a
// screen reader's escape and a tap on the dimmed screen behind it (ui/shade.tsx, which stays
// in place while the sheet slides). The sheet stands on the keyboard. An Android window drawn
// edge to edge does not shrink for the keyboard, so it is done here on both; where a window
// does shrink, there is nothing left to add.
//
// `Sheet` is the modal, one a screen, whose content changes: two modals trading places do not
// both show. Its content is a `SheetPage`: a head that stays, with what the sheet is and its X;
// what scrolls; and a foot that stays, a form's Cancel and act or the buttons it is given. A
// hairline says where something is left under either. Left with something changed in it, a
// form asks in its own foot whether to discard it (sheet-rules.ts, wayOut).
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { announce } from "../feedback";
import { parted } from "../format";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useReduceMotion } from "../motion";
import { settled, wayOut } from "../sheet-rules";
import { border, color, icon, sheetShare, size, space, type } from "../theme";
import { Button, text } from "./controls";
import { Foot, useFootRoom } from "./foot";
import { Icon } from "./icon";
import { Press } from "./press";
import { Row } from "./rows";
import { useClearField, useEdges, useKeyboardUp } from "./scrolled";
import { useShade } from "./shade";
import { Text } from "./text";

type Held = {
  close: () => void;
  // How the page in the sheet is left; the sheet's Back and the press behind it ask it.
  leave: RefObject<(() => void) | null>;
};
const HeldContext = createContext<Held>({ close: () => {}, leave: { current: null } });

export function Sheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  // A `SheetPage`, or a form that draws one (ui/add-shift.tsx).
  children: ReactNode;
}) {
  // Under Reduce Motion the sheet holds still: it is there, with nothing sliding in.
  const still = useReduceMotion();
  useShade(visible);
  const leave = useRef<(() => void) | null>(null);
  // What it last showed goes with it: a screen lets go of its content as it closes the sheet,
  // which would slide away empty. Opened again it starts anew, also while it still leaves.
  const shown = useRef<{ opening: number; open: boolean; page: ReactNode }>({
    opening: 0,
    open: false,
    page: null,
  });
  if (visible) {
    if (!shown.current.open) shown.current.opening += 1;
    shown.current.page = children;
  }
  shown.current.open = visible;
  const out = () => (leave.current ?? onClose)();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={still ? "none" : "slide"}
      onRequestClose={out}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior="padding"
        // On its way out it takes no press.
        pointerEvents={visible ? "auto" : "none"}
      >
        <Pressable
          style={styles.behind}
          onPress={out}
          accessible={false}
          importantForAccessibility="no"
        />
        <HeldContext.Provider
          key={shown.current.opening}
          value={{ close: onClose, leave }}
        >
          {shown.current.page}
        </HeldContext.Provider>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// What stands in a sheet's foot takes no press until it has stood for half a second
// (sheet-rules.ts, settled): since the sheet opened, since the question it answers, or since it
// took another's place, as Sign in again does Save's when the sign-in ends; and since a reason
// came to stand over it (`stopped`), which the second of two quick presses would answer unread.
// `which` is its id, and a button by another id is another button: one that takes the place of
// the one just let go does not come in wearing its press.
function useSettled(
  act: () => void,
  which: string | undefined,
  stopped = false,
): () => void {
  const since = useRef<number | null>(null);
  useEffect(() => {
    since.current = Date.now();
  }, [which]);
  useEffect(() => {
    if (stopped) since.current = Date.now();
  }, [stopped]);
  return () => {
    if (settled(since.current, Date.now())) act();
  };
}
export function SheetAct({
  onPress,
  stopped,
  ...props
}: ComponentProps<typeof Button> & { stopped?: boolean }) {
  const press = useSettled(onPress, props.testID, stopped);
  return <Button key={props.testID} {...props} onPress={press} />;
}
// The same as a row of a list, where the press on one is the answer.
export function SheetRow({
  onPress,
  ...props
}: ComponentProps<typeof Row> & { onPress: () => void }) {
  return <Row {...props} onPress={useSettled(onPress, props.testID)} />;
}

export type SheetForm = {
  // Cancel, or its own word where there is nothing to cancel.
  cancel: { testID: string; label?: string };
  act: Pick<ComponentProps<typeof Button>, "testID" | "label" | "disabled" | "onPress">;
  // What will be saved, where the form has more than one choice, or which is still to make.
  says?: string | null;
  // The most it may say, whose room it has from the start: a choice then moves nothing.
  room?: string;
  // Why it was not saved (ui/notice.tsx), in the place of what will be.
  problem?: ReactNode;
  // The save is on its way: the sheet stays until its answer.
  busy: boolean;
  // Something in it was changed by hand (sheet-rules.ts, changed): leaving asks first.
  changed: boolean;
  // A try got no answer: it may have been saved, and that is what leaving asks about.
  unknown?: boolean;
};

export function SheetPage({
  testID,
  title,
  about,
  closeID,
  foot,
  form,
  tall = false,
  children,
}: {
  testID: string;
  title: string;
  // What the sheet is about, under the title.
  about?: string;
  // The X's id. A question has none: its two answers are the ways out.
  closeID?: string;
  // The buttons of a sheet that is no form.
  foot?: ReactNode;
  form?: SheetForm;
  // As tall as a sheet gets from the start, so a list opened in it moves nothing.
  tall?: boolean;
  children?: ReactNode;
}) {
  const { t } = useStrings();
  const { close, leave } = useContext(HeldContext);
  const { top } = useSafeAreaInsets();
  const layout = useLayout();
  const huge = layout.text === "huge";
  const still = useReduceMotion();
  const { above, below, handlers, at } = useEdges();
  const { scroller, clear } = useClearField(at);
  const room = useFootRoom();
  const typing = useKeyboardUp();

  const busy = form?.busy === true;
  const unknown = form?.unknown === true;
  const ask = unknown ? t.sheet.askUnknown : t.sheet.ask;
  const [asked, setAsked] = useState<number | null>(null);
  const goOut = () => {
    const now = Date.now();
    const does = wayOut({ busy, changed: form?.changed === true, asked, now });
    if (does === "close") close();
    if (does === "back") setAsked(null);
    if (does === "ask") {
      // The question needs the room, and an answer is no typing.
      Keyboard.dismiss();
      setAsked(now);
      announce(ask);
    }
  };
  useEffect(() => {
    leave.current = goOut;
    return () => {
      leave.current = null;
    };
  });

  // At the largest text a reason would take the foot for itself: it stands at the end of what
  // scrolls, over the button all the same, and is scrolled to.
  const stopped = Boolean(form?.problem);
  const toEnd = useRef(false);
  useEffect(() => {
    toEnd.current = huge && stopped;
    if (toEnd.current) scroller.current?.scrollToEnd({ animated: !still });
  }, [huge, stopped, still, scroller]);
  const said =
    form === undefined ? null : stopped ? (
      form.problem
    ) : form.says ? (
      <Text testID="sheet-says" style={styles.says} {...parted(form.says, huge)} />
    ) : null;
  const over =
    form?.room === undefined ? (
      said
    ) : (
      <View style={styles.room}>
        <Text
          style={[styles.says, styles.whole, styles.unseen]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          {...parted(form.room, huge)}
        />
        <View style={[styles.whole, styles.onIt]}>{said}</View>
      </View>
    );

  // Under the title, or at the largest text the first thing that scrolls: with the title it would
  // leave a small phone room for one choice at a time.
  const lead = about !== undefined && (
    <Text style={text.secondary} {...parted(about, huge)} />
  );

  // Side by side, or on the smallest phone and at the largest text one over the other.
  const stacked = huge || layout.width === "compact";
  const question = (
    <>
      <Text testID="sheet-ask" style={[text.body, styles.ask]}>
        {ask}
      </Text>
      <View style={!stacked && styles.row}>
        <View style={stacked ? styles.above : styles.wide}>
          <SheetAct
            testID="sheet-keep"
            kind="secondary"
            tall
            label={t.sheet.keep}
            onPress={() => setAsked(null)}
          />
        </View>
        <View style={!stacked && styles.cancel}>
          <SheetAct
            testID="sheet-discard"
            kind="secondary"
            tall
            label={unknown ? t.sheet.leave : t.sheet.discard}
            onPress={close}
          />
        </View>
      </View>
    </>
  );
  const stands =
    form === undefined ? (
      foot
    ) : asked !== null ? (
      question
    ) : (
      <>
        {!huge && over}
        <View style={styles.row}>
          {/* At the largest text the two do not fit side by side, and the X is the way out. */}
          {!huge && (
            <View style={layout.width !== "compact" && styles.cancel}>
              <SheetAct
                testID={form.cancel.testID}
                kind="secondary"
                tall
                label={form.cancel.label ?? t.sheet.cancel}
                disabled={busy}
                onPress={goOut}
              />
            </View>
          )}
          <View style={styles.wide}>
            <SheetAct {...form.act} stopped={stopped && !busy} />
          </View>
        </View>
      </>
    );

  return (
    <View
      testID={testID}
      accessibilityViewIsModal
      onAccessibilityEscape={goOut}
      style={[
        styles.panel,
        { marginTop: top },
        !typing && (tall ? styles.tall : styles.most),
      ]}
    >
      {/* `sheet-head`: the sweep knows it stays put while the rest scrolls under it. */}
      <View testID="sheet-head" style={[styles.head, above && styles.line]}>
        <View style={[styles.wide, closeID !== undefined && styles.beside]}>
          <Text style={text.heading} accessibilityRole="header">
            {title}
          </Text>
          {!huge && lead}
        </View>
        {closeID !== undefined && (
          <Press
            testID={closeID}
            accessibilityRole="button"
            accessibilityLabel={t.sheet.close}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={goOut}
            style={styles.close}
          >
            <Icon
              name="close"
              size={icon.control}
              color={busy ? color.muted : color.action}
            />
          </Press>
        )}
      </View>
      <ScrollView
        ref={scroller}
        {...handlers}
        // The keyboard came, or the foot took another line.
        onLayout={(event) => {
          handlers.onLayout(event);
          clear();
        }}
        onContentSizeChange={(width, height) => {
          handlers.onContentSizeChange(width, height);
          if (toEnd.current) scroller.current?.scrollToEnd({ animated: !still });
          toEnd.current = false;
        }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={!stands && { paddingBottom: room }}
      >
        <View onFocus={clear} style={styles.content}>
          {huge && lead}
          {children}
          {huge && over}
        </View>
      </ScrollView>
      {stands && (
        <Foot on="sheet" below={below} room={room}>
          {stands}
        </Foot>
      )}
      <View style={styles.under} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "flex-end" },
  behind: StyleSheet.absoluteFill,
  // Over the keyboard it takes what is left under the clock.
  panel: {
    flexShrink: 1,
    backgroundColor: color.surface,
    borderTopLeftRadius: size.radiusSheet,
    borderTopRightRadius: size.radiusSheet,
  },
  // Its ground goes on under the keyboard, which an iPhone draws as glass with round corners.
  under: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    height: "200%",
    backgroundColor: color.surface,
  },
  most: { maxHeight: sheetShare },
  tall: { height: sheetShare },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingTop: space[4],
    paddingBottom: space[2],
    paddingHorizontal: space[4],
    borderBottomWidth: border.hairline,
    borderBottomColor: color.surface,
  },
  line: { borderBottomColor: color.border },
  wide: { flex: 1, gap: space[1] },
  // The title's first line stands in the X's middle.
  beside: { paddingTop: (size.target - type.heading.lineHeight) / 2 },
  close: {
    alignItems: "center",
    justifyContent: "center",
    marginRight: -space[3],
    borderRadius: size.radiusCard,
  },
  // Its margins scroll with it: outside them a focus ring (ui/press.tsx) would be cut.
  content: {
    gap: space[4],
    paddingTop: space[1],
    paddingHorizontal: space[4],
    paddingBottom: space[2],
  },
  row: { flexDirection: "row", gap: space[2] },
  cancel: { minWidth: size.cancel },
  ask: { paddingBottom: space[1] },
  above: { paddingBottom: space[2] },
  says: { ...text.secondary, fontWeight: "600", color: color.ink },
  // Two on one line, each as wide as it, the second laid over the first: as high as the higher.
  room: { flexDirection: "row", alignItems: "flex-end" },
  whole: { width: "100%" },
  unseen: { opacity: 0 },
  onIt: { marginLeft: "-100%" },
});

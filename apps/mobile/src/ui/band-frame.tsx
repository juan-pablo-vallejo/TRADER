// The frame of a screen with a navy head: its band (ui/band.tsx), and the page under it. Once
// the page's first row has left the view the band shuts to one line, and it opens when the page
// is back at its top (layout.ts, bandShut): in one step, with no movement.
//
// The list never jumps under a finger, because nothing of the page depends on whether the band
// is shut: the band lies over it. The page's view begins where the shut band ends, and what is
// in it begins as much lower as the open band covers (`over`), which is where it stands with no
// overlap at all; so the open band is laid out first, and then the page reaches up behind it.
// The other way, to give the band's height to the page and take it back out of the scroll
// position, needs both in the same frame while a finger drags, and neither system promises it.
//
// At the largest text the band is its title alone, and the page stays below it.
//
// What stands still at the foot of the page (ui/foot.tsx) comes after it, over the tabs, so
// the page ends where the foot begins and nothing of it is ever behind a button.
//
// A page that asks for a permission has a tall band, which takes the height its words leave
// up to a measure, and never shuts; its foot stands at the bottom of the screen, where there
// are no tabs.
import { createContext, type ReactNode, useContext, useState } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { bandShut, useLayout } from "../layout";
import { color, size } from "../theme";
import { Foot, useFootRoom } from "./foot";
import { type EdgeHandlers, useEdges } from "./scrolled";

type Frame = {
  shut: boolean;
  // The page's first row has left the view.
  scrolled: boolean;
  // How much of the page's view the open band covers.
  over: number;
  // How high the page's view is, what the open band covers included; 0 before it is laid out.
  view: number;
  // Under a tall band: the page is as high as its words, the band taking the rest.
  low: boolean;
  // Over the tabs, one of which it is.
  tab: boolean;
  handlers?: EdgeHandlers;
};
const FrameContext = createContext<Frame>({
  shut: false,
  scrolled: false,
  over: 0,
  view: 0,
  low: false,
  tab: false,
});
export const useBandFrame = (): Frame => useContext(FrameContext);

export function BandFrame({
  testID,
  band,
  foot,
  alone,
  tall,
  children,
}: {
  testID: string;
  band: ReactNode;
  // What stands still under the page: nothing, where a screen has none just then.
  foot?: ReactNode;
  // No tabs under it: its foot ends clear of the home bar.
  alone?: boolean;
  // The tall band's greatest height.
  tall?: number;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const { below, handlers } = useEdges();
  const room = useFootRoom();
  const huge = useLayout().text === "huge";
  // The open band's height, once it has been laid out.
  const [open, setOpen] = useState(0);
  const [view, setView] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const shut = scrolled && !huge;
  const over = huge ? 0 : Math.max(0, open - top - size.target);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { nativeEvent: at } = event;
    const range = at.contentSize.height - at.layoutMeasurement.height;
    setScrolled((was) => bandShut(at.contentOffset.y, { range, over }, was));
    handlers.onScroll(event);
  };
  const onLayout = (event: LayoutChangeEvent) => {
    setView(event.nativeEvent.layout.height);
    handlers.onLayout(event);
  };
  const stands = foot !== undefined && foot !== null && foot !== false;
  if (tall !== undefined) {
    return (
      <FrameContext.Provider
        value={{
          shut: false,
          scrolled: false,
          over: 0,
          view,
          low: true,
          tab: false,
          handlers,
        }}
      >
        <View testID={testID} style={styles.screen}>
          <View style={[styles.tall, { maxHeight: tall }]}>{band}</View>
          {children}
          {stands && (
            <View style={styles.bottom}>
              <Foot below={below} room={room}>
                {foot}
              </Foot>
            </View>
          )}
        </View>
      </FrameContext.Provider>
    );
  }
  return (
    <FrameContext.Provider
      value={{
        shut,
        scrolled,
        over,
        view,
        low: false,
        tab: alone !== true,
        handlers: { ...handlers, onScroll, onLayout },
      }}
    >
      <View testID={testID} style={styles.screen}>
        {/* Shut, it keeps the open band's place, and a touch below the band reaches the list. */}
        <View
          pointerEvents="box-none"
          style={[styles.band, shut && { height: open }]}
          onLayout={({ nativeEvent: { layout } }) => {
            if (!shut) setOpen(layout.height);
          }}
        >
          {band}
        </View>
        <SafeAreaView
          style={[styles.under, { marginTop: -over }]}
          edges={["left", "right"]}
        >
          {children}
          {stands && (
            <Foot below={below} room={alone === true ? room : undefined}>
              {foot}
            </Foot>
          )}
        </SafeAreaView>
      </View>
    </FrameContext.Provider>
  );
}

const styles = StyleSheet.create({
  // The page is their navy's palest tint, as one with no band is (ui/controls.tsx).
  screen: { flex: 1, backgroundColor: color.brandNavyTint },
  band: { zIndex: 1 },
  under: { flex: 1 },
  tall: { flexGrow: 1 },
  bottom: { marginTop: "auto" },
});

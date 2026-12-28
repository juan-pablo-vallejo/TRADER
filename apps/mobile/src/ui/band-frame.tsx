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
import { createContext, type ReactNode, useContext, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { bandShut, useLayout } from "../layout";
import { color, size } from "../theme";

type Frame = {
  shut: boolean;
  // How much of the page's view the open band covers.
  over: number;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
};
const FrameContext = createContext<Frame>({ shut: false, over: 0 });
export const useBandFrame = (): Frame => useContext(FrameContext);

export function BandFrame({
  testID,
  band,
  children,
}: {
  testID: string;
  band: ReactNode;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const huge = useLayout().text === "huge";
  // The open band's height, once it has been laid out.
  const [open, setOpen] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const shut = scrolled && !huge;
  const over = huge ? 0 : Math.max(0, open - top - size.target);
  const onScroll: Frame["onScroll"] = ({ nativeEvent: at }) => {
    const range = at.contentSize.height - at.layoutMeasurement.height;
    setScrolled((was) => bandShut(at.contentOffset.y, { range, over }, was));
  };
  return (
    <FrameContext.Provider value={{ shut, over, onScroll }}>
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
});

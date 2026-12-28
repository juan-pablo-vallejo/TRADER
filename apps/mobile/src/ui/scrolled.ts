// What a scrolling view must know of itself to stand between a head and a foot that do not
// move (ui/band-frame.tsx, ui/sheet.tsx, ui/phone-sign-in.tsx): whether something is hidden
// over it or under it, and where the field being typed in, or a row asked for, stands. The
// rules are layout.ts's.
import {
  type ComponentRef,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Keyboard,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollView,
  TextInput,
  type View,
} from "react-native";

import { clearOffset, hasRoom, scrollEdges } from "../layout";
import { useReduceMotion } from "../motion";
import { space } from "../theme";

type Edges = ReturnType<typeof scrollEdges>;
type At = Parameters<typeof scrollEdges>[0];
export type EdgeHandlers = {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  onContentSizeChange: (width: number, height: number) => void;
};

// Whether something is left to scroll over the view and under it, the handlers the view is
// read with, and where it stands.
export function useEdges(): Edges & { handlers: EdgeHandlers; at: RefObject<At> } {
  const at = useRef<At>({ offset: 0, content: 0, view: 0 });
  const [edges, setEdges] = useState<Edges>({ above: false, below: false });
  const read = (next: Partial<At>) => {
    at.current = { ...at.current, ...next };
    const found = scrollEdges(at.current);
    setEdges((was) =>
      was.above === found.above && was.below === found.below ? was : found,
    );
  };
  return {
    ...edges,
    at,
    handlers: {
      onScroll: ({ nativeEvent: e }) =>
        read({
          offset: e.contentOffset.y,
          content: e.contentSize.height,
          view: e.layoutMeasurement.height,
        }),
      onLayout: ({ nativeEvent: e }) => read({ view: e.layout.height }),
      onContentSizeChange: (_width, content) => read({ content }),
    },
  };
}

// The field being typed in, scrolled clear of what stands over and under the view: asked for
// as the view gets another height (the keyboard comes, a reason takes a line of the foot) and
// as another field takes the focus. `group`: what must be in view with it, from its label to
// the button under it. `whole`: what should be too, where all of it has room.
// `toTop`: the view is at its top at once, for another page in it, which `clear` counts from
// there before the phone has said that it moved.
type Box = RefObject<ComponentRef<typeof View> | null>;
export function useClearField(
  at: RefObject<At>,
  group?: Box,
  whole?: Box,
): {
  scroller: RefObject<ComponentRef<typeof ScrollView> | null>;
  clear: () => void;
  toTop: () => void;
} {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const still = useReduceMotion();
  const clear = useCallback(() => {
    const inner = scroller.current?.getInnerViewRef();
    const field = TextInput.State.currentlyFocusedInput();
    if (inner == null || field == null) return;
    const least = group?.current ?? field;
    const bring = (box: typeof least) =>
      box.measureLayout(inner, (_x, y, _width, height) => {
        if (box !== least && !hasRoom(height, at.current.view)) {
          bring(least);
          return;
        }
        const to = clearOffset({ y, height }, at.current);
        if (to !== null) scroller.current?.scrollTo({ y: to, animated: !still });
      });
    bring(whole?.current ?? least);
  }, [at, group, whole, still]);
  const toTop = useCallback(() => {
    at.current = { ...at.current, offset: 0 };
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [at]);
  // An iPhone's page gets smaller in the keyboard's own movement, and drops a scroll asked for
  // before that is over: asked again once the keyboard stands.
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", clear);
    return () => shown.remove();
  }, [clear]);
  return { scroller, clear, toTop };
}

// One row of a page brought into view from a button over it: just under the open band, which
// may still cover `over` of the page, and a screen reader goes on from it.
export function useBring(): {
  scroller: RefObject<ComponentRef<typeof ScrollView> | null>;
  row: RefObject<ComponentRef<typeof View> | null>;
  bring: (over: number) => void;
} {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const row = useRef<ComponentRef<typeof View>>(null);
  const still = useReduceMotion();
  const bring = (over: number) => {
    const inner = scroller.current?.getInnerViewRef();
    const to = row.current;
    if (inner == null || to === null) return;
    to.measureLayout(inner, (_x, y) => {
      scroller.current?.scrollTo({
        y: Math.max(0, y - over - space[3]),
        animated: !still,
      });
      AccessibilityInfo.sendAccessibilityEvent(to, "focus");
    });
  };
  return { scroller, row, bring };
}

// Whether the keyboard is up. The iPhone says it before it moves, Android once it has.
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () =>
      setUp(true),
    );
    const gone = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setUp(false),
    );
    return () => {
      shown.remove();
      gone.remove();
    };
  }, []);
  return up;
}

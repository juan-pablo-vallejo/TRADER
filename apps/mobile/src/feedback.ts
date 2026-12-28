// A verdict felt and heard: the one haptic and the one spoken announcement every screen
// uses once a verdict is true (saved, not saved, refused). The announcement is spoken by
// VoiceOver and TalkBack alike; a phone with no haptics, or none switched on, stays quiet,
// and neither ever throws into the screen that asked.
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

export function felt(verdict: "success" | "error"): void {
  void Haptics.notificationAsync(
    verdict === "success"
      ? Haptics.NotificationFeedbackType.Success
      : Haptics.NotificationFeedbackType.Error,
  ).catch(() => undefined);
}

export function announce(message: string): void {
  AccessibilityInfo.announceForAccessibility(message);
}

// Whether VoiceOver or TalkBack reads the screen, followed as it changes. Both read a screen
// from its top down, whatever the order it is written in: a page with a long list draws the
// buttons of its foot over that list for them (app/(tabs)/today.tsx).
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((now) => {
      if (live) setOn(now);
    });
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return on;
}

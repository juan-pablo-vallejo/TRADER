// What a sheet does with a press (ui/sheet.tsx). Pure, so a test holds each rule.
import { time } from "./theme";

// Whether a sheet that has stood since `since` takes a press in its foot. The page's own
// button stood under the finger a moment before, and the second of two quick taps must not
// answer the question the first one opened: Clock out would pass "Clock out?" unread, and
// Keep working would take it away unread. Both times are the phone's clock: one set back
// meanwhile holds nothing, so no button stays dead. The X, a press outside and Back wait for
// nothing. Sign-in's steps hold theirs by the same rule (sign-in-steps.ts, takesPress).
export const settled = (
  since: number | null,
  now: number,
  wait: number = time.settle,
): boolean => since !== null && (now < since || now - since >= wait);

// Whether a form holds something its person changed: `given` is what it opened with, the
// app's own choices included (a person's last job, what is owed), and `now` what stands in it.
// A value changed and put back is no change.
export const changed = <T extends object>(given: T, now: T): boolean =>
  (Object.keys(given) as (keyof T)[]).some((field) => given[field] !== now[field]);

// What leaving a sheet does: its X, Cancel, Android's Back, a press outside and a screen
// reader's escape are all one. Nothing leaves while a save is on its way: its answer is for
// this sheet. A form with a change in it asks first. While that question stands, another way
// out goes back to the form, so none ever discards; but not the second of two quick taps,
// which would take the question away unread.
export function wayOut(sheet: {
  busy: boolean;
  changed: boolean;
  // Since when the question stands; null while it does not.
  asked: number | null;
  now: number;
}): "stay" | "ask" | "back" | "close" {
  if (sheet.busy) return "stay";
  if (!sheet.changed) return "close";
  if (sheet.asked === null) return "ask";
  return settled(sheet.asked, sheet.now) ? "back" : "stay";
}

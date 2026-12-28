// The arrow of a button that goes one step back or one step on: to another week, or to
// another flagged day. The button says which (`aria-label`).
export const Arrow = ({ to }: { to: "before" | "after" }) => (
  <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path
      d={to === "before" ? "m8.5 1-5 5 5 5" : "m3.5 1 5 5-5 5"}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    />
  </svg>
);

// The mark before the name of the list a page or a whole-window panel goes back to
// (way-back.tsx, side-panel.tsx).
export const BackMark = () => (
  <svg width={8} height={12} viewBox="0 0 8 12" aria-hidden="true" focusable="false">
    <path d="M6.5 1.5 2 6l4.5 4.5" fill="none" stroke="currentColor" strokeWidth={2} />
  </svg>
);

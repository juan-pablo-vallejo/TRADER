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

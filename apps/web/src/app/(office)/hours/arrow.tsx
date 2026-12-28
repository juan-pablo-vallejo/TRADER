// The arrow of a button that goes one step back or one step on: to another week, or to
// another flagged day. The button says which (`aria-label`).
export const Arrow = ({ to }: { to: "before" | "after" }) => (
  <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path
      d={to === "before" ? "M8 1.5 3.5 6 8 10.5" : "M4 1.5 8.5 6 4 10.5"}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    />
  </svg>
);

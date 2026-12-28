// The empty state: one sentence, and the way on: one action, or two side by side, the
// first the main one. Its own file so failure.tsx and clerk-session.tsx can both draw it
// without importing each other.
import controls from "./controls.module.css";
import { leavesFocus } from "./toast";

export function EmptyState({
  text,
  action,
  second,
}: {
  text: string;
  action?: React.ReactNode;
  // A second way on, beside the first.
  second?: React.ReactNode;
}) {
  return (
    <div ref={leavesFocus} className={controls.empty}>
      <p className="body">{text}</p>
      {second === undefined ? (
        action
      ) : (
        <div className={controls.actions}>
          {action}
          {second}
        </div>
      )}
    </div>
  );
}

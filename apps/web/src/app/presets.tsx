// A list's filters, one of them chosen (Jobs, Invoices), each with how many rows it leaves.
// The count is the filter's own test over the whole list, so it says what a press shows.
import controls from "./controls.module.css";
import { useStrings } from "./i18n";

export function Presets<K extends string>({
  choices,
  chosen,
  onChoose,
}: {
  // `count`: null while the list is on its way, its room kept; left out where the list is
  // not whole, so no wrong count is said.
  choices: readonly { key: K; label: string; count?: number | null }[];
  chosen: K;
  onChoose: (key: K) => void;
}) {
  const { t } = useStrings();
  const half = Math.ceil(choices.length / 2);
  return (
    <div className={controls.presets} role="group" aria-label={t.show}>
      {/* In two halves, each of which goes to the next line whole: a narrow window has them
          all on one line, or half on each, never one alone. */}
      {[choices.slice(0, half), choices.slice(half)].map((some, i) => (
        <span key={i} className={controls.half}>
          {some.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              className={controls.secondary}
              aria-label={typeof count === "number" ? `${label}, ${count}` : undefined}
              aria-pressed={chosen === key}
              onClick={() => onChoose(key)}
            >
              <span data-word={label}>{label}</span>
              {count !== undefined && (
                <span className={controls.count} data-count={count ?? "\u2007"} />
              )}
            </button>
          ))}
        </span>
      ))}
    </div>
  );
}

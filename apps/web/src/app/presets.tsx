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
  return (
    <div className={controls.presets} role="group" aria-label={t.show}>
      {choices.map(({ key, label, count }) => (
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
    </div>
  );
}

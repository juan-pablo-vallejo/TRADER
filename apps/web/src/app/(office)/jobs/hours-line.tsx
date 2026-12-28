// The hours on a job, or a person's on it, as one line of a narrow row: "0.00 h this week",
// then "0.00 h to date". Too long for the row, each stands whole on a line of its own, and
// nothing is left where they parted (jobs.module.css, .hours).
import { hours } from "../../format";
import { useStrings } from "../../i18n";
import styles from "./jobs.module.css";

export function HoursLine({ of }: { of: { week: number; toDate: number } }) {
  const { t } = useStrings();
  return (
    <span className={styles.hours}>
      <span>
        <span>{t.jobForm.weekSoFar(t.hoursValue(hours(of.week)))}</span>{" "}
        <span>{t.jobForm.toDateSoFar(t.hoursValue(hours(of.toDate)))}</span>
      </span>
    </span>
  );
}

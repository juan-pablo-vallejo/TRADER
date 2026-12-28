"use client";

// A worker's Me: their name, number and email as facts, since the office changes them, said
// in one sentence, and the language, the one thing they change here. `me.get` fills it.
import { useQuery } from "@tanstack/react-query";

import controls from "../../controls.module.css";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { signInPhone } from "../../format";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { useTRPC } from "../../trpc";
import styles from "../week/worker.module.css";
import { LanguageField } from "./language-field";

export function WorkerMe({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const s = t.worker;
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  return (
    <section aria-labelledby="settings-me" className={styles.part}>
      <h2 id="settings-me" className="heading">
        {s.howYouSignIn}
      </h2>
      <RefreshFailed reads={[me]} />
      {me.isPending ? (
        <LoadingRows rows={3} />
      ) : blocking([me]) !== undefined || me.data === undefined ? (
        <Failure
          error={me.error}
          signInHref={signInHref}
          onRetry={() => void me.refetch()}
        />
      ) : (
        <>
          <dl className={`${styles.list} ${styles.own}`}>
            <div>
              <dt className="secondary">{t.name}</dt>
              <dd className="body">{me.data.name}</dd>
            </div>
            {me.data.signInPhone !== null && (
              <div>
                <dt className="secondary">{t.signInNumber}</dt>
                <dd className={`body ${styles.figures}`}>
                  {signInPhone(me.data.signInPhone)}
                </dd>
                <dd className={`secondary ${styles.quiet}`}>{s.codeSentHere}</dd>
              </div>
            )}
            {me.data.email !== null && (
              <div>
                <dt className="secondary">{t.email}</dt>
                <dd className="body">{me.data.email}</dd>
              </div>
            )}
          </dl>
          <p className={`secondary ${styles.office}`}>
            {me.data.email === null ? s.officeChangesNoEmail : s.officeChanges}
          </p>
        </>
      )}
      <div className={controls.card}>
        <LanguageField className={styles.field} />
      </div>
    </section>
  );
}

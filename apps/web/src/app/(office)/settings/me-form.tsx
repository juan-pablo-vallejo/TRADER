"use client";

// Settings' third group, an admin's Me: the name, with its Save beside it, the sign-in
// addresses, the passkeys where Clerk signs people in (clerk-passkeys.tsx), and the language. A
// worker's is a piece of its own (worker-me.tsx). No role, company or identity field. `me.get`
// fills it, `me.update` saves it and `me.get` is read again behind it. The language is kept on
// this browser and changes at once.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";

import { PasskeySection } from "../../clerk-passkeys";
import controls from "../../controls.module.css";
import { Email } from "../../email";
import { useStored } from "../../fact";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { useSayNo } from "../../late-words";
import { LoadingRows } from "../../loading-rows";
import { Field } from "../../field";
import { signInPhone } from "../../format";
import { Note } from "../../note";
import { useStrings } from "../../i18n";
import { useClerkOn } from "../../providers";
import { writeFailed } from "../../refusal";
import { useTRPC } from "../../trpc";
import { LanguageField } from "./language-field";
import { useTypedEarly } from "../../use-typed-early";
import { useUnsaved } from "../../use-unsaved";
import { Group } from "./group";
import styles from "./settings.module.css";
import { WriteButton } from "../../write-button";

export function MeForm() {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const clerkOn = useClerkOn();
  const me = useQuery(trpc.me.get.queryOptions());
  // What the person has typed, or null: then the field shows the record as it is stored. The
  // contact phone is not edited here; what the server holds goes back as it is.
  const [draft, setDraft] = useState<{ name: string; phone: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [stored, setStored] = useStored(me.data);
  const type = (name: string) => setDraft({ name, phone: stored?.phone ?? "" });
  useTypedEarly({ name: "profile-name" }, (early) => {
    if (early.name !== undefined) type(early.name);
  });
  useUnsaved(
    draft !== null && stored !== undefined && draft.name.trim() !== stored.name,
    `${t.unsaved.said} ${t.unsaved.ask}`,
  );
  const sayNo = useSayNo();
  const save = useMutation(
    trpc.me.update.mutationOptions({
      onSuccess: (answer, sent) => {
        setStored(answer);
        // What was typed while it was on its way stays.
        setDraft((typed) => (typed?.name === sent.name ? null : typed));
        setNote(t.saved);
        void queryClient.invalidateQueries(trpc.me.get.queryFilter());
      },
      onError: (error) =>
        sayNo(stored?.name ?? t.settings.me, writeFailed(t, error), setNote),
    }),
  );
  const submit = (record: { name: string; phone: string | null }) => (e: FormEvent) => {
    e.preventDefault();
    const { name, phone } = draft ?? { name: record.name, phone: record.phone ?? "" };
    setNote(null);
    save.mutate({ name, phone: phone === "" ? null : phone });
  };
  return (
    <Group id="settings-me" name={t.settings.me}>
      <RefreshFailed reads={[me]} />
      {me.isPending ? (
        <LoadingRows rows={3} />
      ) : blocking([me]) !== undefined || stored === undefined ? (
        <Failure error={me.error} onRetry={() => void me.refetch()} />
      ) : (
        <div className={styles.card}>
          <form className={`${styles.row} ${styles.name}`} onSubmit={submit(stored)}>
            <Field id="profile-name" label={t.name}>
              <input
                id="profile-name"
                className={controls.input}
                type="text"
                autoComplete="name"
                required
                maxLength={120}
                value={draft?.name ?? stored.name}
                onChange={(e) => {
                  setNote(null);
                  type(e.target.value);
                }}
              />
            </Field>
            {/* Secondary: Settings' one main button is the company's Save. */}
            <WriteButton
              type="submit"
              className={controls.secondary}
              pending={save.isPending}
            >
              {t.save}
            </WriteButton>
            <Note text={note} />
          </form>
          {stored.signInPhone !== null && (
            <Said
              label={t.signInNumber}
              value={signInPhone(stored.signInPhone)}
              hint={t.signInNumberCaption}
            />
          )}
          {stored.email !== null && (
            <Said
              label={t.email}
              value={<Email address={stored.email} />}
              hint={t.adminAddressesCaption}
            />
          )}
          {clerkOn && <PasskeySection className={styles.row} />}
          <div className={`${styles.row} ${styles.language}`}>
            <LanguageField />
          </div>
        </div>
      )}
    </Group>
  );
}

// What is said of the person and not changed here.
function Said({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <p className={`label ${styles.of}`}>{label}</p>
      <p className={`body ${styles.value}`}>{value}</p>
      <p className={`secondary ${styles.hint}`}>{hint}</p>
    </div>
  );
}

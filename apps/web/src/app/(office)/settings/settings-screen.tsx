"use client";

// Settings, behind the person's name: Company, Time clock and Me. The company's timezone
// is shown and never edited here: hours already recorded are placed on their days by it.
// A Time clock switch says what changing it will do before it changes it: it reaches
// every phone at its next sync, and one of them can stop a person clocking in. Me is the
// person's own name, sign-in addresses and language (me-form.tsx; a worker's, worker-me.tsx),
// and, where Clerk signs people in, their passkeys (clerk-passkeys.tsx). Company and Time clock are an admin's
// alone (`company.get`, `company.update`, which writes the keys it is given and no others,
// so a switch is saved without resending the details); anyone else sees Me. The details
// stop where another screen changed one of them too (use-record-form.ts); a switch has two
// values, so it never has to: whoever turned it, it is as it was asked to be.
import { whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import worker from "../week/worker.module.css";
import { PasskeySection } from "../../clerk-passkeys";
import controls from "../../controls.module.css";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field, focusFirstRefused } from "../../field";
import { shownPhone, zoneName } from "../../format";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { useClerkOn } from "../../providers";
import { changedIn, pick } from "../../record-form";
import { DestructiveAction } from "../../row-editor";
import { StatusBadge } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useRecordForm } from "../../use-record-form";
import { useUnsaved } from "../../use-unsaved";
import { useRole } from "../../use-role";
import { MeForm } from "./me-form";
import styles from "./settings.module.css";
import { WorkerMe } from "./worker-me";
import { WriteButton } from "../../write-button";

export function SettingsScreen({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  const clerkOn = useClerkOn();
  const passkeys = clerkOn && (
    <PasskeySection className={`${styles.part} ${controls.card}`} />
  );
  // A worker's Settings is Me alone, and is called that (role.ts).
  if (useRole() === "worker") {
    return (
      <>
        <PageHeader title={t.settings.me} />
        <div className={worker.column}>
          <WorkerMe signInHref={signInHref} />
          {passkeys}
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title={t.settings.title} />
      {me.isPending ? (
        // Who is signed in is not known yet; most who open Settings are admins.
        <CompanyPlaceholder />
      ) : (
        me.data?.role === "admin" && <CompanyParts signInHref={signInHref} />
      )}
      <MeForm signInHref={signInHref} />
      {passkeys}
    </>
  );
}

type Company = NonNullable<ReturnType<typeof useCompany>["data"]>;

function useCompany() {
  const trpc = useTRPC();
  return useQuery(trpc.company.get.queryOptions());
}

// Company and Time clock while they load: placeholder rows under their headings, about
// as tall as the two parts drawn (22 rows for the details' card, 8 for the two switches;
// measured at 390 and 1280 wide), so Me below does not move when they arrive.
function CompanyPlaceholder() {
  const { t } = useStrings();
  return (
    <>
      <section aria-labelledby="settings-company" className={styles.part}>
        <h2 id="settings-company" className="heading">
          {t.settings.company}
        </h2>
        <LoadingRows rows={22} />
      </section>
      <section aria-labelledby="settings-clock" className={styles.part}>
        <h2 id="settings-clock" className="heading">
          {t.settings.clock}
        </h2>
        <LoadingRows rows={8} />
      </section>
    </>
  );
}

function CompanyParts({ signInHref }: { signInHref: string }) {
  const company = useCompany();
  if (company.isPending) return <CompanyPlaceholder />;
  if (blocking([company]) !== undefined || company.data === undefined) {
    return (
      <Failure
        error={company.error}
        signInHref={signInHref}
        onRetry={() => void company.refetch()}
      />
    );
  }
  return (
    <>
      <RefreshFailed reads={[company]} />
      <Details company={company.data} />
      <Clock company={company.data} />
    </>
  );
}

type Draft = {
  name: string;
  address: string;
  phone: string;
  email: string;
  paymentInstructions: string;
  invoiceTermsDays: string;
};

const draftOf = (c: Company): Draft => ({
  name: c.name,
  address: c.address ?? "",
  // Read back in the one format the office shows a number in (format.ts), however it was
  // typed: "4015550100" reads "(401) 555-0100", as it does on People and Customers.
  phone: shownPhone(c.phone ?? ""),
  email: c.email ?? "",
  paymentInstructions: c.paymentInstructions ?? "",
  invoiceTermsDays: String(c.invoiceTermsDays),
});

function Details({ company }: { company: Company }) {
  const { t, language } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const form = useRecordForm(company, draftOf);
  const { typed: fields, errors } = form;
  const [note, setNote] = useState<string | null>(null);
  const [badTerms, setBadTerms] = useState(false);
  const [badPhone, setBadPhone] = useState(false);
  useUnsaved(
    changedIn(draftOf(form.opened), fields).length > 0,
    `${t.unsaved.said} ${t.unsaved.ask}`,
  );
  const change = (patch: Partial<Draft>) => {
    setNote(null);
    setBadTerms(false);
    setBadPhone(false);
    form.type({ ...fields, ...patch });
  };
  const save = useMutation(
    trpc.company.update.mutationOptions({
      onSuccess: async (answer) => {
        if ("result" in answer) form.answer(answer.company, answer.fields);
        else {
          form.answer(answer);
          setNote(t.saved);
        }
        // The header shows the company's name too.
        await queryClient.invalidateQueries(trpc.company.pathFilter());
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    const terms = fields.invoiceTermsDays.trim();
    const days = /^\d{1,3}$/.test(terms) ? Number(terms) : NaN;
    // Every refused field on one press, each under its field, the first with the focus:
    // the browser's own (an empty name) beside these two. The crew's WhatsApp button is
    // built from the phone, so one it cannot open is refused here. Blank is no phone.
    const element = e.currentTarget as HTMLFormElement;
    const phoneRefused =
      fields.phone.trim() !== "" && whatsAppLink(fields.phone) === null;
    const termsRefused = !(days >= 0 && days <= 365);
    setBadPhone(phoneRefused);
    setBadTerms(termsRefused);
    if (!element.checkValidity() || phoneRefused || termsRefused) {
      focusFirstRefused(element);
      return;
    }
    const changed = form.press(element);
    // Nothing to save: nothing is asked.
    if (changed.length === 0) return setNote(t.unchanged);
    save.mutate({
      ...pick({ ...fields, invoiceTermsDays: days }, changed),
      seen: pick(form.opened, changed),
    });
  };
  return (
    <section aria-labelledby="settings-company" className={styles.part}>
      <h2 id="settings-company" className="heading">
        {t.settings.company}
      </h2>
      <p className={`secondary ${styles.explain}`}>{t.settings.companyExplain}</p>
      <form className={`${controls.card} ${styles.card}`} noValidate onSubmit={submit}>
        <Field id="company-name" label={t.settings.companyName} error={errors.name}>
          <input
            id="company-name"
            className={controls.input}
            type="text"
            required
            maxLength={200}
            autoComplete="organization"
            value={fields.name}
            onChange={(e) => change({ name: e.target.value })}
          />
        </Field>
        <Field id="company-address" label={t.address} error={errors.address}>
          <textarea
            id="company-address"
            className={controls.input}
            rows={2}
            maxLength={500}
            autoComplete="street-address"
            value={fields.address}
            onChange={(e) => change({ address: e.target.value })}
          />
        </Field>
        <Field
          id="company-phone"
          label={t.phone}
          error={badPhone ? t.settings.badPhone : errors.phone}
          hint={t.companyPhoneHelp}
        >
          <input
            id="company-phone"
            className={controls.input}
            type="tel"
            maxLength={32}
            autoComplete="tel"
            value={fields.phone}
            onChange={(e) => change({ phone: e.target.value })}
          />
        </Field>
        <Field id="company-email" label={t.settings.companyEmail} error={errors.email}>
          <input
            id="company-email"
            className={controls.input}
            type="email"
            maxLength={254}
            autoComplete="email"
            value={fields.email}
            onChange={(e) => change({ email: e.target.value })}
          />
        </Field>
        <Field
          id="company-pay"
          label={t.settings.howToPay}
          error={errors.paymentInstructions}
          hint={t.settings.howToPayHint}
        >
          <textarea
            id="company-pay"
            className={controls.input}
            rows={4}
            maxLength={2000}
            value={fields.paymentInstructions}
            onChange={(e) => change({ paymentInstructions: e.target.value })}
          />
        </Field>
        <Field
          id="company-terms"
          label={t.settings.terms}
          error={badTerms ? t.settings.badTerms : errors.invoiceTermsDays}
          hint={t.settings.termsHint}
        >
          <input
            id="company-terms"
            className={controls.input}
            type="text"
            inputMode="numeric"
            maxLength={3}
            value={fields.invoiceTermsDays}
            onChange={(e) => change({ invoiceTermsDays: e.target.value })}
          />
        </Field>
        <Field id="company-zone" label={t.settings.timezone}>
          <input
            id="company-zone"
            className={controls.input}
            type="text"
            readOnly
            aria-describedby="company-zone-hint"
            value={zoneName(company.timezone, language)}
          />
          <p id="company-zone-hint" className={`secondary ${controls.caption}`}>
            {t.settings.timezoneHint}
          </p>
        </Field>
        <div className={controls.act}>
          <WriteButton
            type="submit"
            className={controls.primary}
            pending={save.isPending}
          >
            {t.settings.saveCompany}
          </WriteButton>
          <Note text={form.stopped ?? note} />
        </div>
      </form>
    </section>
  );
}

// One switch of the time clock: what it does as it stands, and a button that says what
// turning it the other way will do, then asks again before it does it.
function Switch({
  name,
  on,
  is,
  turn,
  effect,
  busy,
  note,
  onFlip,
}: {
  name: string;
  on: boolean;
  is: { on: string; off: string };
  turn: { on: string; off: string };
  effect: { on: string; off: string };
  busy: boolean;
  note: string | null;
  onFlip: () => void;
}) {
  const { t } = useStrings();
  return (
    <div className={`${controls.card} ${styles.card} ${styles.switch}`}>
      <h3 className="body-strong">
        {name}{" "}
        <StatusBadge
          tone={on ? "done" : "neutral"}
          label={on ? t.settings.on : t.settings.off}
        />
      </h3>
      <p className="body">{on ? is.on : is.off}</p>
      <div className={controls.act}>
        <DestructiveAction
          plain
          label={on ? turn.off : turn.on}
          effect={on ? effect.off : effect.on}
          disabled={busy}
          onConfirm={onFlip}
        />
        <Note text={note} />
      </div>
    </div>
  );
}

function Clock({ company }: { company: Company }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [note, setNote] = useState<{ on: "enforcement" | "stamps"; text: string } | null>(
    null,
  );
  const save = useMutation(trpc.company.update.mutationOptions());
  const flip = (which: "enforcement" | "stamps") => {
    setNote(null);
    save.mutate(
      which === "enforcement"
        ? { scheduleEnforced: !company.scheduleEnforced }
        : { locationStamps: !company.locationStamps },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries(trpc.company.pathFilter());
          setNote({ on: which, text: t.saved });
        },
        onError: () => setNote({ on: which, text: t.requestFailed }),
      },
    );
  };
  return (
    <section aria-labelledby="settings-clock" className={styles.part}>
      <h2 id="settings-clock" className="heading">
        {t.settings.clock}
      </h2>
      <Switch
        name={t.settings.enforcement}
        on={company.scheduleEnforced}
        is={t.settings.enforcementIs}
        turn={{ on: t.settings.enforcementTurnOn, off: t.settings.enforcementTurnOff }}
        effect={t.settings.enforcementEffect}
        busy={save.isPending}
        note={note?.on === "enforcement" ? note.text : null}
        onFlip={() => flip("enforcement")}
      />
      <Switch
        name={t.settings.stamps}
        on={company.locationStamps}
        is={t.settings.stampsIs}
        turn={{ on: t.settings.stampsTurnOn, off: t.settings.stampsTurnOff }}
        effect={t.settings.stampsEffect}
        busy={save.isPending}
        note={note?.on === "stamps" ? note.text : null}
        onFlip={() => flip("stamps")}
      />
    </section>
  );
}

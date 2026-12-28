"use client";

// The People screen: the admin's people, on the shared table. The list is one query; every
// mutation invalidates it, so the table refetches and nothing is edited in the cache by
// hand. Which person's side panel is open (person-panel.tsx) is in the address. Once somebody
// is invited, that panel takes the form's place with the message to send them. A `rejected`
// answer reads beneath the control it came from.
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import controls from "../../controls.module.css";
import { Failure, RefreshFailed, useBlocking } from "../../failure";
import { looksLikeSignInPhone, signInPhone } from "../../format";
import { Field, focusFirstRefused } from "../../field";
import { Note } from "../../note";
import { DataTable, type Column } from "../../data-table";
import { Email } from "../../email";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { useStrings } from "../../i18n";
import { SidePanel } from "../../side-panel";
import table from "../../table.module.css";
import { useTRPC } from "../../trpc";
import { useAsked, usePanel } from "../../use-url-filters";
import { useWide } from "../../use-wide";
import { uuidv7 } from "../../uuidv7";
import { holderOf } from "./address-holder";
import styles from "./people.module.css";
import {
  PersonPanel,
  ROLES,
  Standing,
  usePeople,
  useRefresh,
  type Roles,
  type Row,
  type Rows,
} from "./person-panel";
import { WriteButton } from "../../write-button";

// The person whose panel is open, in the address: a panel can be linked and reloaded.
const PERSON_PANEL = { person: "" };

export function PeopleScreen() {
  const { t } = useStrings();
  const list = usePeople();
  // The invite form: its button's, and the command menu's Invite a person.
  const asked = useAsked("invite");
  const panel = usePanel(PERSON_PANEL);
  const opened = list.data?.find((row) => row.id === panel.values.person);
  const wide = useWide();
  const failed = useBlocking([list]);
  const unread = failed && <Failure error={failed.error} onRetry={failed.again} />;
  return (
    <>
      <PageHeader
        title={t.people}
        // The band's fact: how many people the office has now, those deactivated left out.
        factPending={list.isPending}
        factOnTitle
        fact={
          list.data === undefined
            ? undefined
            : {
                label: t.peopleActive,
                value: String(list.data.filter((p) => p.deactivatedAt === null).length),
              }
        }
        // On a page that is not theirs there is no button, and no room kept for one.
        action={
          failed?.refused === true
            ? undefined
            : {
                label: t.addPerson,
                opens: "invite",
                held: failed !== undefined,
                onOpen: () => asked.show(),
              }
        }
      />
      <RefreshFailed reads={[list]} />
      {failed?.refused === true ? (
        unread
      ) : (
        <>
          {asked.open && list.data !== undefined && (
            <SidePanel
              title={t.addPerson}
              sub={t.inviteAddressHint}
              opensFrom="invite"
              keys={asked.keys}
              onClose={asked.close}
            >
              <InviteForm
                people={list.data}
                // The next thing to do is tell them where to get the app: their own panel
                // takes the form's place, with the message to send.
                onDone={(userId) => asked.goOn(`/people?person=${userId}`)}
              />
            </SidePanel>
          )}
          <PeopleTable
            loading={list.isPending}
            failed={unread}
            rows={list.data ?? []}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ person: id })}
            empty={t.emptyPeople}
          />
          {opened !== undefined && list.data !== undefined && (
            <PersonPanel
              read={opened}
              people={list.data}
              keys={panel.keys}
              onClose={panel.close}
            />
          )}
        </>
      )}
    </>
  );
}

function InviteForm({
  people,
  onDone,
}: {
  // The list on screen: a refusal for an address someone has names them.
  people: Rows;
  onDone: (userId: string) => void;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Roles>("worker");
  // A refusal reads under the field it is about.
  const [note, setNote] = useState<{ under: "phone" | "email"; text: string } | null>(
    null,
  );
  // Invited, and the list is on its way with them in it.
  const [opening, setOpening] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  // The invitation's id: the same invitation sent again keeps it, so a send whose
  // answer was lost is answered "invited" and not "taken"; anything changed is a new one.
  const minted = useRef<{ key: string; id: string } | null>(null);
  const invite = useMutation(trpc.people.invite.mutationOptions());
  // A refusal is said under its field, and the first refused field takes the focus.
  useEffect(() => {
    if (note !== null) focusFirstRefused(formRef.current);
  }, [note]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // An empty field is an address not given, never an empty address. One of the two is
    // needed, and a number the server would refuse is said here, with no request made.
    // Every refused field is marked on this one press: these beside the browser's own
    // (an empty name, an email that is not one).
    const typedPhone = phone.trim();
    const typedEmail = email.trim();
    const refused =
      typedPhone === "" && typedEmail === ""
        ? t.addressNeeded
        : typedPhone !== "" && !looksLikeSignInPhone(typedPhone)
          ? t.mobileNumberInvalid
          : null;
    setNote(refused === null ? null : { under: "phone", text: refused });
    if (!formRef.current?.checkValidity() || refused !== null) {
      focusFirstRefused(formRef.current);
      return;
    }
    const invitation = {
      ...(typedPhone !== "" && { phone: typedPhone }),
      ...(typedEmail !== "" && { email: typedEmail }),
      name,
      role,
    };
    // Who on the list already has each address, should the server refuse it as taken: the
    // refusal then names them.
    const holder = {
      phone: holderOf(people, "phone", typedPhone),
      email: holderOf(people, "email", typedEmail),
    };
    const key = JSON.stringify(invitation);
    if (minted.current?.key !== key) minted.current = { key, id: uuidv7() };
    invite.mutate(
      { id: minted.current.id, ...invitation },
      {
        onSuccess: (answer) => {
          if (answer.result === "rejected") {
            // The id is held elsewhere: nothing was written, and the next send takes a new one.
            if (answer.code === "id_conflict") {
              minted.current = null;
              setNote({ under: "phone", text: t.requestFailed });
              return;
            }
            setNote(
              answer.code === "company_closed"
                ? { under: "phone", text: t.companyClosed }
                : answer.code === "phone_taken"
                  ? {
                      under: "phone",
                      text:
                        holder.phone === undefined
                          ? t.phoneTaken
                          : t.phoneTakenBy(holder.phone),
                    }
                  : {
                      under: "email",
                      text:
                        holder.email === undefined
                          ? t.emailTaken
                          : t.emailTakenBy(holder.email),
                    },
            );
            return;
          }
          setNote(null);
          minted.current = null;
          // Their panel is their row's: it opens once the list has them.
          setOpening(true);
          void refresh().then(() => onDone(answer.user.id));
        },
      },
    );
  };
  return (
    <form id={formId} aria-label={t.addPerson} ref={formRef} noValidate onSubmit={submit}>
      <p className={`body ${styles.how}`}>{t.inviteCodeHint}</p>
      <div className={controls.fields}>
        <Field
          id="invite-phone"
          label={t.mobileNumber}
          error={note?.under === "phone" ? note.text : null}
        >
          <input
            id="invite-phone"
            className={controls.input}
            type="tel"
            autoComplete="off"
            maxLength={32}
            value={phone}
            onChange={(e) => {
              if (note?.under === "phone") setNote(null);
              setPhone(e.target.value);
            }}
          />
        </Field>
        <Field
          id="invite-email"
          label={t.email}
          error={note?.under === "email" ? note.text : null}
        >
          <input
            id="invite-email"
            className={controls.input}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              // One of the two is needed: typing either answers that refusal.
              if (note !== null) setNote(null);
              setEmail(e.target.value);
            }}
          />
        </Field>
        <Field id="invite-name" label={t.name} className={controls.across}>
          <input
            id="invite-name"
            className={controls.input}
            type="text"
            autoComplete="off"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field id="invite-role" label={t.role} className={controls.across}>
          <select
            id="invite-role"
            className={controls.select}
            value={role}
            onChange={(e) => setRole(e.target.value as Roles)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <PanelFoot note={<Note text={invite.isError ? t.requestFailed : null} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          // Still on its way until the list has them.
          pending={invite.isPending || opening}
        >
          {t.invite}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

function PeopleTable({
  loading,
  failed,
  rows,
  current,
  onOpen,
  empty,
}: {
  loading: boolean;
  // What says that they could not be read.
  failed: React.ReactNode;
  rows: Rows;
  // The person open beside the list.
  current: string | undefined;
  onOpen: (userId: string) => void;
  empty: string;
}) {
  const { t } = useStrings();
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: t.name,
      cell: (row) => row.name,
      open: (row) => ({
        label: t.personPanel.open(row.name),
        onOpen: () => onOpen(row.id),
      }),
    },
    {
      // The two addresses a person signs in with, each in its own column where the window has
      // the room.
      key: "phone",
      header: t.mobileNumber,
      cell: (row) =>
        row.signInPhone === null ? (
          ""
        ) : (
          <span className={table.whole}>{signInPhone(row.signInPhone)}</span>
        ),
      // What they are here and the number they sign in with, on one line.
      narrow: {
        cell: (row) => (
          <span className={styles.roleLine}>
            {t.roles[row.role]}
            {row.signInPhone !== null && (
              <>
                {" · "}
                <span className={table.whole}>{signInPhone(row.signInPhone)}</span>
              </>
            )}
          </span>
        ),
      },
    },
    {
      key: "email",
      header: t.email,
      under: { column: "name", named: t.both.nameEmail },
      empty: (row) => row.email === null,
      cell: (row) => <Email address={row.email ?? ""} />,
    },
    {
      key: "role",
      header: t.role,
      cell: (row) => t.roles[row.role],
      narrow: { at: "none" },
    },
    {
      key: "status",
      header: t.status,
      cell: (row) => <Standing row={row} />,
    },
  ];
  return (
    <DataTable
      caption={t.people}
      columns={columns}
      loading={loading}
      failed={failed}
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={empty}
    />
  );
}

"use client";

// Copy Last Week: a preview first — the shifts left out with why, then how many will be
// created, each person's jobs with their days — and one primary button that states the count.
// All are created or none: the confirmation names the preview by its fingerprint, and the
// server writes nothing unless that is still the plan (api shifts/copy.ts). The copy's id is
// minted once and kept, so a confirmation sent again creates nothing twice. The copies that
// have shifts in this week are undone from its foot, or on a phone under the plan, each whole or, once someone has clocked
// in on one of its shifts, not at all.
import { addDays } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { uuidv7 } from "../../uuidv7";
import controls from "../../controls.module.css";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { heldHours } from "../../format";
import { useSayNo } from "../../late-words";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PanelFoot } from "../../panel-foot";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { useStrings } from "../../i18n";
import { ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useOnScreen } from "../../use-on-screen";
import { useNarrow } from "../../use-wide";
import { SidePanel } from "../../side-panel";
import styles from "./schedule.module.css";
import {
  copiesIn,
  copyGroups,
  type CopyPreview,
  daysText,
  hoursOf,
  leftOutText,
  type Week,
} from "./schedule-view";
import type { Close } from "./shift-dialog";
import { WriteButton } from "../../write-button";

// The shifts of a copy: a person, and each of their jobs with its days and hours.
function Listed({ shifts }: { shifts: Parameters<typeof copyGroups>[0] }) {
  const { t, f } = useStrings();
  return (
    <ul className={styles.copied}>
      {copyGroups(shifts).map(({ person, jobs }) => (
        <li key={person.id}>
          <p className="body-strong">{person.name}</p>
          <ul>
            {jobs.map((job) => (
              <li key={job.key}>
                <p className="body">{job.name}</p>
                <p className={`secondary ${styles.hours}`}>
                  {daysText(job.days, f)} · {heldHours(hoursOf(job, f))}
                  {job.reason !== undefined &&
                    ` · ${leftOutText(t.schedule, job.reason)}`}
                </p>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function CopyWeek({
  week,
  keys,
  onClose,
}: {
  week: Week;
  keys: readonly string[];
  onClose: Close;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries(trpc.shift.pathFilter());
  const [copyId] = useState(() => uuidv7());
  const asked = useQuery(
    trpc.shift.copyPreview.queryOptions(
      { weekStart: week.weekStart },
      // Always the plan as it is now: a preview is never shown from an earlier look.
      { staleTime: 0, gcTime: 0 },
    ),
  );
  // The plan the server answered a stale confirmation with takes the preview's place.
  const [newer, setNewer] = useState<CopyPreview | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const preview = newer ?? asked.data;

  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const confirm = useMutation(
    trpc.shift.copyConfirm.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "stale") {
          sayNo(s.copyTitle, t.changedElsewhere.late, () => {
            setNewer(answer.preview);
            setNote(s.copyStale);
          });
          return;
        }
        await refresh();
        if (answer.result === "nothing") sayNo(s.copyTitle, s.copyNothing, onClose);
        else onClose(s.copyDone(answer.created), !onScreen());
      },
      // The same copy again: its id is kept, so nothing can be created twice.
      onError: (error) =>
        sayNo(s.copyTitle, writeFailed(t, error, s.copyFailed), setNote),
    }),
  );
  const undo = useMutation(
    trpc.shift.copyUndo.mutationOptions({
      onSuccess: async (answer, { copyId }) => {
        const count = copies.find((copy) => copy.copyId === copyId)?.count ?? 0;
        await refresh();
        if (answer.result === "rejected") {
          // Of the copy, which goes whole or not at all.
          sayNo(
            s.copyTitle,
            answer.code === "locked" ? s.undoLocked(count) : s.issue.changed,
            setNote,
          );
          return;
        }
        onClose(
          answer.result === "undone" ? s.undone(answer.removed) : t.unchanged,
          !onScreen(),
        );
      },
      onError: (error) => sayNo(s.copyTitle, writeFailed(t, error), setNote),
    }),
  );
  const copies = copiesIn(week.shifts);
  const undoable = copies.filter((copy) => !copy.locked);
  const unread = !asked.isPending && (blocking([asked]) !== undefined || !asked.data);
  const creates =
    !asked.isPending && !unread && preview !== undefined && preview.create.length > 0;
  const said = <Note text={note} tone={note === s.copyStale ? "info" : undefined} over />;
  const narrow = useNarrow();
  const undoes = undoable.map((copy) => (
    <DestructiveAction
      key={copy.copyId}
      label={s.undoCopy(copy.count)}
      effect={s.undoEffect(copy.count)}
      disabled={undo.isPending}
      quiet
      onConfirm={() => {
        setNote(null);
        undo.mutate({ copyId: copy.copyId });
      }}
    />
  ));
  const hasFoot = creates || (!narrow && undoable.length > 0);
  return (
    <SidePanel
      title={s.copyTitle}
      sub={s.copyExplain(
        f.weekDay(addDays(week.weekStart, -7)),
        f.weekDay(week.weekStart),
      )}
      opensFrom="copy"
      keys={keys}
      onClose={() => onClose(null)}
    >
      <RefreshFailed reads={[asked]} />
      {asked.isPending ? (
        <LoadingRows rows={3} />
      ) : unread ? (
        <Failure error={asked.error} onRetry={() => void asked.refetch()} />
      ) : (
        preview !== undefined && (
          <div className={styles.plan}>
            {/* First: the list under it can be longer than the panel. */}
            {preview.leftOut.length > 0 && (
              <section>
                <h3 className={`body-strong ${styles.leftOut}`}>
                  <ToneIcon tone="attention" size={16} />
                  {s.copyLeftOut(preview.leftOut.length)}
                </h3>
                <Listed shifts={preview.leftOut} />
              </section>
            )}
            {preview.create.length > 0 ? (
              <section>
                <h3 className="body-strong">{s.copyWillCreate(preview.create.length)}</h3>
                <Listed shifts={preview.create} />
              </section>
            ) : (
              // With shifts left out, the list above says why; with none at all, this does.
              <p className="body">
                {preview.leftOut.length === 0 ? s.copyNoSource : s.copyNothing}
              </p>
            )}
          </div>
        )
      )}
      {copies
        .filter((copy) => copy.locked && s.undoLocked(copy.count) !== note)
        .map((copy) => (
          <p key={copy.copyId} className={`secondary ${styles.lockedCopy}`}>
            {s.undoLocked(copy.count)}
          </p>
        ))}
      {narrow && undoable.length > 0 && <div className={styles.last}>{undoes}</div>}
      {hasFoot ? (
        <PanelFoot
          onCancel={creates ? undefined : null}
          note={said}
          end={narrow ? undefined : undoes}
        >
          {creates && (
            <WriteButton
              type="button"
              className={controls.primary}
              pending={confirm.isPending}
              onClick={() => {
                setNote(null);
                confirm.mutate({
                  copyId,
                  weekStart: week.weekStart,
                  fingerprint: preview.fingerprint,
                });
              }}
            >
              {s.copyCreate(preview.create.length)}
            </WriteButton>
          )}
        </PanelFoot>
      ) : (
        said
      )}
    </SidePanel>
  );
}

"use client";

// Copy Last Week: a preview first — how many shifts will be created
// and each one left out with why — then one primary button that states the count. All are
// created or none: the confirmation names the preview by its fingerprint, and the server
// writes nothing unless that is still the plan (api shifts/copy.ts). The copy's id is
// minted once and kept, so a confirmation sent again creates nothing twice. Beneath: the
// copies that have shifts in this week, each undone whole or, once someone has clocked in on
// one of its shifts, not at all.
import { addDays } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { uuidv7 } from "../../uuidv7";
import controls from "../../controls.module.css";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PanelFoot } from "../../panel-foot";
import { DestructiveAction } from "../../row-editor";
import type { Formatters } from "../../format";
import { useStrings } from "../../i18n";
import { useTRPC } from "../../trpc";
import { Drawer } from "./drawer";
import styles from "./schedule.module.css";
import { copiesIn, type CopyPreview, leftOutText, type Week } from "./schedule-view";
import { WriteButton } from "../../write-button";

const line = (f: Formatters, o: CopyPreview["create"][number]) =>
  `${o.worker.name} · ${o.job.name} · ${f.weekDay(o.workDate)} · ${f.span(o.expectedStart, o.expectedEnd)}`;

export function CopyWeek({
  week,
  signInHref,
  keys,
  onClose,
}: {
  week: Week;
  signInHref: string;
  keys: readonly string[];
  onClose: (note: string | null) => void;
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
  const [undoNote, setUndoNote] = useState<string | null>(null);
  const preview = newer ?? asked.data;

  const confirm = useMutation(
    trpc.shift.copyConfirm.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "stale") {
          setNewer(answer.preview);
          setNote(s.copyStale);
          return;
        }
        await refresh();
        onClose(answer.result === "nothing" ? s.copyNothing : s.copyDone(answer.created));
      },
      // The same copy again: its id is kept, so nothing can be created twice.
      onError: () => setNote(s.copyFailed),
    }),
  );
  const undo = useMutation(
    trpc.shift.copyUndo.mutationOptions({
      onSuccess: async (answer) => {
        await refresh();
        if (answer.result === "rejected") {
          setUndoNote(answer.code === "locked" ? s.refused.locked : s.refused.stale);
          return;
        }
        onClose(answer.result === "undone" ? s.undone(answer.removed) : t.unchanged);
      },
      onError: () => setUndoNote(t.requestFailed),
    }),
  );
  const copies = copiesIn(week.shifts);
  return (
    <Drawer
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
      ) : blocking([asked]) !== undefined || asked.data === undefined ? (
        <Failure
          error={asked.error}
          signInHref={signInHref}
          onRetry={() => void asked.refetch()}
        />
      ) : (
        preview !== undefined && (
          <>
            {preview.create.length > 0 && (
              <>
                <h3 className="body-strong">{s.copyWillCreate(preview.create.length)}</h3>
                <ul className={styles.copyList}>
                  {preview.create.map((o) => (
                    <li key={o.sourceId} className="secondary">
                      {line(f, o)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {preview.leftOut.length > 0 && (
              <>
                <h3 className="body-strong">{s.copyLeftOut(preview.leftOut.length)}</h3>
                <ul className={styles.copyList}>
                  {preview.leftOut.map((o) => (
                    <li key={o.sourceId} className="secondary">
                      {line(f, o)} — {leftOutText(s, o.reason)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {preview.create.length === 0 ? (
              <>
                {/* With shifts left out, the list above says why; with none at all, this does. */}
                <p className="body">
                  {preview.leftOut.length === 0 ? s.copyNoSource : s.copyNothing}
                </p>
                <Note text={note} tone={note === s.copyStale ? "info" : undefined} />
              </>
            ) : (
              <PanelFoot
                note={
                  <Note text={note} tone={note === s.copyStale ? "info" : undefined} />
                }
              >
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
              </PanelFoot>
            )}
          </>
        )
      )}
      {copies.length > 0 && (
        <div className={styles.remove}>
          {copies.map((copy) =>
            copy.locked ? (
              <p key={copy.copyId} className="secondary">
                {s.undoLocked(copy.count)}
              </p>
            ) : (
              <DestructiveAction
                key={copy.copyId}
                label={s.undoCopy(copy.count)}
                effect={s.undoEffect(copy.count)}
                disabled={undo.isPending}
                onConfirm={() => {
                  setUndoNote(null);
                  undo.mutate({ copyId: copy.copyId });
                }}
              />
            ),
          )}
          <Note text={undoNote} />
        </div>
      )}
    </Drawer>
  );
}

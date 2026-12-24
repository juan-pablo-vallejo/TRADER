"use client";

// The one form over a stored record (record-form.ts), for a customer, a job, the company and
// a setting saved by itself: what its fields hold, what a press of Save sends, and, where
// another screen changed a field meanwhile, what that field and the line under Save say.
import { useEffect, useRef, useState } from "react";

import { focusFirstRefused } from "./field";
import { useStrings } from "./i18n";
import {
  answered,
  changedIn,
  holding,
  type Held,
  type Key,
  type Texts,
} from "./record-form";

export function useRecordForm<R, F extends Texts>(
  // The record as the screen last read it.
  record: R,
  textOf: (record: R) => F,
  // Each field as it is said: a choice by its name.
  saidOf: (record: R) => F = textOf,
) {
  const { t } = useStrings();
  const [state, setState] = useState<Held<R, F> | null>(null);
  const held = holding(state, record, textOf);
  const { opened, typed, stale } = held;
  // The form, or the section, as it was last sent. The first field that stopped it takes the
  // focus, as on any form that is refused.
  const sent = useRef<HTMLElement>(null);
  useEffect(() => {
    if (stale.length > 0) focusFirstRefused(sent.current);
  }, [stale]);
  const said = saidOf(opened);
  const now = (value: string) =>
    value === "" ? t.changedElsewhere.cleared : t.changedElsewhere.now(value);
  return {
    // The record that what is typed is measured against: what a save says it saw.
    opened,
    typed,
    type: (next: F) => setState({ ...held, typed: next }),
    // As Save is pressed: the fields to send. What was refused before is no longer said.
    press: (form: HTMLElement | null): Key<F>[] => {
      sent.current = form;
      setState({ ...held, sent: typed, stale: [] });
      return changedIn(textOf(opened), typed);
    },
    // As the server answers: the record as it is stored now, and the fields that stopped the
    // save, none where it went through.
    answer: (stored: R, fields: readonly string[] = []) =>
      setState((last) => {
        const before = holding(last, record, textOf);
        const stopped = fields.filter((f): f is Key<F> => f in before.typed);
        return answered(before, record, stored, stopped, textOf);
      }),
    // Under each field that stopped the save: what is stored there now.
    errors: Object.fromEntries(stale.map((f) => [f, now(said[f] ?? "")])) as Partial<F>,
    // Under Save, for as long as they stand.
    stopped: stale.length > 0 ? t.changedElsewhere.nothingSaved : null,
  };
}

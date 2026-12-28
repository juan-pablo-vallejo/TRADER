"use client";

// A page of the office that says no, under its header and tabs and laid out as every screen
// is: the title on the band, where the focus starts, one sentence, the ways on, the first one
// the main button, and the reference small beneath, for whoever is asked about it. A wrong
// address (not-found.tsx) and a screen that threw (error.tsx). It reads nothing: what threw
// may be a read.
import type { ReactNode } from "react";

import says from "../says-no.module.css";
import { PageHeader } from "../page-header";

export function NoPage({
  title,
  body,
  reference,
  children,
}: {
  title: string;
  body: string;
  reference: ReactNode;
  // The ways on.
  children: ReactNode;
}) {
  return (
    <>
      {/* The tab's name and the focus say the page changed, as the screen it replaces did. */}
      <title>{`${title} · TRADER`}</title>
      <PageHeader title={title} focusTitle />
      <p className={`body ${says.body}`}>{body}</p>
      <div className={says.ways}>{children}</div>
      <p className={`secondary ${says.reference}`}>{reference}</p>
    </>
  );
}

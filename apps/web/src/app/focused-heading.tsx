"use client";

// The title of a page that took another's place, a page that says no or the end of a
// session: the focus starts at it, so a screen reader begins with what the page now says.
// The page put it there and no key did, so the sheet that draws it shows no ring.
import { useEffect, useRef, type ReactNode } from "react";

export function FocusedHeading({
  className,
  children,
}: {
  className: string | undefined;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1 ref={heading} tabIndex={-1} className={className}>
      {children}
    </h1>
  );
}

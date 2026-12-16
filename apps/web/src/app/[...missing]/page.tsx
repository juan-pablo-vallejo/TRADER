import { notFound } from "next/navigation";

// Any address that is not a page. Outside every layout but the root's, so the answer is the
// root's not-found (../not-found.tsx), which chooses on the server whose page it is: the
// office's, under its header and menu, for a signed-in person, and the public one for a
// visitor. The response is a 404 either way.
export default function Missing() {
  notFound();
}

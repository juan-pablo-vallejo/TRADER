// A wrong address, as a visitor sees it, as Get the app and the policy open: the public
// pages' ground and their band, with the title on it, and under it the page the root draws
// (public-not-found.tsx). Here and not at the root, whose not-found Next sends with every
// page: the homepage would be sent the band's sheet and its font with it.
import { signInPath } from "../../server/identity-mode";
import PublicLayout from "../(public)/layout";
import { PublicBand } from "../(public)/public-band";
import { requestStrings } from "../i18n/server";
import { PublicNotFound } from "../public-not-found";

export async function VisitorNotFound() {
  const { t } = await requestStrings();
  return (
    <PublicLayout>
      <PublicBand title={t.fallback.notFoundTitle} focusTitle />
      <PublicNotFound signInHref={signInPath(process.env)} banded />
    </PublicLayout>
  );
}

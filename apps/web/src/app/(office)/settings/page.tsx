import { FirstRead } from "../../../server/first-read";
import { signInPath } from "../../../server/identity-mode";
import { SettingsScreen } from "./settings-screen";
import { titled } from "../../i18n/server";

// Settings, behind the person's name: the company's details, the time clock's two
// switches, and the person's own record; for a worker, Me alone. One client component,
// which reads and writes through the route handler; its first read (the person's record,
// and an admin's company) is the shell's, made on the server and sent with the page.
export const dynamic = "force-dynamic";

export const generateMetadata = () => titled((t) => t.settings.title);

export default function SettingsPage() {
  return (
    <FirstRead path="/settings">
      <SettingsScreen signInHref={signInPath(process.env)} />
    </FirstRead>
  );
}

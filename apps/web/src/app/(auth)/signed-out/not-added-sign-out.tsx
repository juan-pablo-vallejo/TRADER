"use client";

// Sign out for somebody no company has added, the one step that helps: they may have another
// number or email. Clerk's where Clerk is around the page (clerk-session.tsx), else the
// development route's form, as the person's menu has it (account.tsx).
import { DEV_SIGN_IN_PATH } from "../../../server/sign-in-paths";
import { ClerkSignOut } from "../../clerk-session";
import { useStrings } from "../../i18n";
import { useClerkOn } from "../../providers";
import styles from "../auth.module.css";

export function NotAddedSignOut() {
  const { t } = useStrings();
  if (useClerkOn()) return <ClerkSignOut className={styles.out} />;
  return (
    <form method="post" action={DEV_SIGN_IN_PATH}>
      <input type="hidden" name="intent" value="signout" />
      <button type="submit" className={styles.out}>
        {t.signOut}
      </button>
    </form>
  );
}

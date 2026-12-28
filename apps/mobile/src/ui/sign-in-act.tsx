// The foot of an admin's form once the server refuses the sign-in: why it cannot be saved,
// that what was chosen stays, and Sign in again in the place of its act. The form is kept
// while its admin is at the sign-in screen, and is there again after it (admin/left-form.ts).
// Greyed on a phone with no connection, and said why, as everywhere (ui/sign-in-again.tsx).
import { type FormTab, leftForm, type LeftForm } from "../admin/left-form";
import { useStrings } from "../i18n";
import { useSession } from "../session";
import { useSync } from "../sync/provider";
import { signInHeld } from "../sync/today";
import { Notice } from "./notice";
import type { SheetForm } from "./sheet";

export function useSignInAct(
  tab: FormTab,
  // What the form holds, read as its button is pressed.
  what: () => LeftForm | null,
): Pick<SheetForm, "act" | "problem"> | null {
  const { t } = useStrings();
  const { signOut } = useSession();
  const { snapshot, online, refused } = useSync();
  if (!refused) return null;
  const held = signInHeld(online);
  return {
    act: {
      testID: "form-sign-in-again",
      label: t.sync.signIn,
      disabled: held,
      onPress: () => {
        const by = snapshot?.data.me.id;
        const form = what();
        if (by !== undefined && form !== null) leftForm.keep(by, tab, form);
        void signOut();
      },
    },
    problem: (
      <Notice testID="form-sign-in-ended" accessibilityRole="alert">
        {[t.sheet.signInEnded, t.sheet.kept, ...(held ? [t.sync.signInNeeds] : [])].join(
          " ",
        )}
      </Notice>
    ),
  };
}

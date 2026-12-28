// The way to the office: a WhatsApp chat with the number it has set, drawn as every such
// button is (ui/whatsapp-button.tsx). Where it has set none, nothing stands here.
import { whatsAppLink } from "@trader/api/contract";
import { Linking } from "react-native";

import { useStrings } from "../i18n";
import { useSync } from "../sync/provider";
import { WhatsAppButton } from "./whatsapp-button";

export function AskOffice({
  testID,
  label = false,
}: {
  testID: string;
  // Under a sentence that names WhatsApp the logo stands alone; else its words are drawn too.
  label?: boolean;
}) {
  const { t } = useStrings();
  const { snapshot } = useSync();
  const chat = whatsAppLink(snapshot?.data.company.phone ?? null);
  if (chat === null) return null;
  return (
    <WhatsAppButton
      testID={testID}
      label={label}
      spoken={t.today.whatsAppSpoken}
      onPress={() => void Linking.openURL(chat).catch(() => undefined)}
    />
  );
}

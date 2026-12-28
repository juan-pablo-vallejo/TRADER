// The invoice read again after an act whose answer never came: whether it went is the
// server's to say. Only a read that came is spoken of.
import { useQueryClient } from "@tanstack/react-query";

import { useStrings } from "../../../i18n";
import { writeFailed } from "../../../refusal";
import { useTRPC } from "../../../trpc";

// The invoice as the server has it, with every list drawn from it marked to be read too;
// undefined where that read failed as well, and what is on screen may be out of date.
export function useReadAgain(invoiceId: string) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries(trpc.invoice.pathFilter());
    return queryClient
      .fetchQuery(trpc.invoice.read.queryOptions({ invoiceId }, { staleTime: 0 }))
      .catch(() => undefined);
  };
}

// What an act says that got no answer, once that is known.
export function useLostAct(invoiceId: string) {
  const { t } = useStrings();
  const readAgain = useReadAgain(invoiceId);
  return async (error: unknown): Promise<string> => {
    const now = await readAgain();
    return writeFailed(
      t,
      error,
      now === undefined ? t.requestFailed : t.invoices.unknownOutcome,
    );
  };
}

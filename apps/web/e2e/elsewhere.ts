// A write made on another screen, or from a phone, while this page stays as it is: the same
// session, by a call of its own. Refused, it throws.
import type { Page } from "@playwright/test";

export async function elsewhere(
  page: Page,
  procedure: string,
  input: Record<string, unknown>,
): Promise<void> {
  const answer = await page.evaluate(
    async ([path, json]) => {
      const response = await fetch(`/api/trpc/${path}?batch=1`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ 0: { json } }),
      });
      return { status: response.status, body: await response.text() };
    },
    [procedure, input] as const,
  );
  if (answer.status !== 200 || answer.body.includes('"result":"rejected"'))
    throw new Error(`${procedure}: ${answer.status} ${answer.body}`);
}

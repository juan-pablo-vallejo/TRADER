// To an address, past `next dev`'s own reload, for the harness (reach.ts) and the
// catalogue's own steps (screens.ts): the development server reloads a page whose route it
// has just compiled, and a move made in that moment is "interrupted by another navigation",
// as WebKit says it, or aborted, as Chromium does. The reload is let finish and the move
// made again; one that is still refused then is thrown.
import type { Page } from "@playwright/test";

export async function go(page: Page, path: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(path);
      return;
    } catch (error) {
      const interrupted = /interrupted by another navigation|net::ERR_ABORTED/.test(
        (error as Error).message,
      );
      if (!interrupted || attempt === 3) throw error;
      await page.waitForLoadState("load").catch(() => undefined);
    }
  }
}

// The window back at the page's head: a picture of the whole page draws what is fixed to the
// window, a panel or a toast, where the window stands.
export const toHead = (page: Page): Promise<void> =>
  page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));

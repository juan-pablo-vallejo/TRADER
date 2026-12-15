// To an address, past `next dev`'s own reload, for the harness (reach.ts) and the
// catalogue's own steps (screens.ts): in WebKit the development server reloads a page whose
// route it has just compiled, and a move made in that moment is "interrupted by another
// navigation". The reload is let finish and the move made again.
import type { Page } from "@playwright/test";

export async function go(page: Page, path: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(path);
      return;
    } catch (error) {
      const interrupted = /interrupted by another navigation/.test(
        (error as Error).message,
      );
      if (!interrupted || attempt === 3) throw error;
      await page.waitForLoadState("load").catch(() => undefined);
    }
  }
}

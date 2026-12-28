// What app.config.ts changes in Android's generated theme, held here because no screen says it:
// without it a text can lose its last word (the file's own comment, 3).
import { describe, expect, it } from "vitest";

import appConfig from "../app.config";

type Style = { $: { name: string; parent?: string }; item?: { $: object; _: string }[] };
type Styles = { resources: { style: Style[] } };

describe("Android's theme", () => {
  it("breaks a text where React Native measured it", async () => {
    const config = appConfig({ config: { name: "TRADER", slug: "trader" } } as never);
    const { mods } = config as unknown as {
      mods: { android: { styles: (c: object) => Promise<{ modResults: Styles }> } };
    };
    const theme = { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" };
    const { modResults } = await mods.android.styles({
      ...config,
      modRequest: {},
      modResults: { resources: { style: [{ $: theme, item: [] }] } },
    });
    expect(modResults.resources.style).toEqual([
      {
        $: theme,
        item: [{ $: { name: "android:textViewStyle" }, _: "@style/AppText" }],
      },
      {
        $: { name: "AppText", parent: "Widget.AppCompat.TextView" },
        item: [
          {
            $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" },
            _: "false",
          },
        ],
      },
    ]);
  });
});

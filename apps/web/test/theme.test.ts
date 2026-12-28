// The two themes are one: the office's custom properties (app/theme.css) and the phone's
// tokens (apps/mobile/src/theme.ts) hold the same colors under the same names, and each of
// the five status tones is readable on its tint. Read from the files themselves, so the
// test cannot drift from what ships.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { WAIT_MS } from "../src/app/use-wait";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

const css = read("../src/app/theme.css");
const ts = read("../../mobile/src/theme.ts");

// `--ink-secondary: #4b5563;` at the top level of :root. An alias (`var(--done-ink)`) is
// followed to the color it names.
function webColors(): Map<string, string> {
  const root = css.slice(
    css.indexOf(":root {"),
    css.indexOf("}", css.indexOf(":root {")),
  );
  const raw = new Map<string, string>();
  for (const m of root.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g))
    raw.set(m[1]!, m[2]!.trim());
  const colors = new Map<string, string>();
  for (const [name, value] of raw) {
    const alias = /^var\(--([a-z0-9-]+)\)$/.exec(value);
    const resolved = alias ? raw.get(alias[1]!) : value;
    if (resolved !== undefined && /^#[0-9a-f]{6}$/i.test(resolved)) {
      colors.set(
        name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()),
        resolved.toUpperCase(),
      );
    }
  }
  return colors;
}

// `inkSecondary: "#4B5563",` inside `export const color = { … }`.
function phoneColors(): Map<string, string> {
  const start = ts.indexOf("export const color = {");
  const body = ts.slice(start, ts.indexOf("} as const", start));
  const colors = new Map<string, string>();
  for (const m of body.matchAll(/^\s*([A-Za-z]+):\s*"(#[0-9A-Fa-f]{6})",/gm)) {
    colors.set(m[1]!, m[2]!.toUpperCase());
  }
  return colors;
}

// WCAG 2 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("the theme", () => {
  const web = webColors();
  const phone = phoneColors();

  it("holds the same colors under the same names in the office and on the phone", () => {
    expect(web.size).toBeGreaterThan(20);
    expect(Object.fromEntries([...phone].sort())).toEqual(
      Object.fromEntries([...web].sort()),
    );
  });

  it("puts the actions on D'Sierra's red and navy, each readable", () => {
    expect(phone.get("primary")).toBe(web.get("brand"));
    expect(phone.get("action")).toBe(web.get("brandNavy"));
    for (const [ink, ground] of [
      ["onPrimary", "primary"],
      ["onPrimary", "primaryPressed"],
      ["onAction", "action"],
      ["onAction", "actionPressed"],
      ["action", "surface"],
      ["action", "canvas"],
      ["action", "actionTint"],
      ["ink", "actionTint"],
    ] as const) {
      expect([ink, ground, contrast(phone.get(ink)!, phone.get(ground)!) >= 4.5]).toEqual(
        [ink, ground, true],
      );
    }
  });

  it("is the owner's palette", () => {
    expect(Object.fromEntries(web)).toMatchObject({
      ink: "#111827",
      inkSecondary: "#4B5563",
      canvas: "#F5F6F8",
      surface: "#FFFFFF",
      border: "#D9DCE3",
      controlBorder: "#140064",
      primary: "#BC0C0C",
      action: "#140064",
      brand: "#BC0C0C",
      brandNavy: "#140064",
    });
  });

  it("keeps each status tone's ink at 4.5:1 or better on its tint", () => {
    for (const tone of ["neutral", "active", "done", "attention", "problem"]) {
      const ink = web.get(`${tone}Ink`);
      const tint = web.get(`${tone}Tint`);
      expect([tone, ink, tint]).not.toContain(undefined);
      expect([tone, contrast(ink!, tint!) >= 4.5]).toEqual([tone, true]);
    }
  });

  // A finished state's mark and a line of flags have no tint: their ink stands on the row, at
  // rest and under the pointer. A finished state's word takes the second ink, and on the navy
  // of its record's page both are white.
  it("keeps a tone's ink at 4.5:1 or better where it stands with no tint", () => {
    for (const ink of ["neutral", "active", "done", "attention", "problem"]) {
      for (const ground of ["surface", "brandNavyTint"]) {
        expect([
          ink,
          ground,
          contrast(web.get(`${ink}Ink`)!, web.get(ground)!) >= 4.5,
        ]).toEqual([ink, ground, true]);
      }
    }
    const badge = read("../src/app/badge.module.css");
    expect(badge).toMatch(
      /\.plain \{\s*padding: 0;\s*background: none;\s*color: var\(--ink-secondary\);/,
    );
    expect(badge).toMatch(/\.plain\.done > svg \{\s*color: var\(--done-ink\);\s*\}/);
    expect(badge).toMatch(
      /\[data-navy\] \.plain,\s*\[data-navy\] \.plain > svg \{\s*color: var\(--on-action\);\s*\}/,
    );
    expect(read("../src/app/page-header.tsx")).toContain(
      "className={controls.band} data-navy",
    );
    expect(contrast(web.get("onAction")!, web.get("brandNavy")!)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("gives a control an edge of 3:1 on the surface, and text 4.5:1 on canvas and surface", () => {
    expect(
      contrast(web.get("controlBorder")!, web.get("surface")!),
    ).toBeGreaterThanOrEqual(3);
    // A field's edge is their navy, and shows on the canvas a page sits on as well.
    expect(web.get("controlBorder")).toBe(web.get("brandNavy"));
    expect(
      contrast(web.get("controlBorder")!, web.get("canvas")!),
    ).toBeGreaterThanOrEqual(3);
    for (const ground of ["surface", "canvas"]) {
      for (const ink of ["ink", "inkSecondary", "action", "primary"]) {
        expect([ink, ground, contrast(web.get(ink)!, web.get(ground)!) >= 4.5]).toEqual([
          ink,
          ground,
          true,
        ]);
      }
    }
    expect(contrast(web.get("onPrimary")!, web.get("primary")!)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("shows a press in its first frame, eases it off in 90 ms, and keeps its words readable", () => {
    const sheet = read("../src/app/theme.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(sheet).toMatch(/--move: 90ms;/);
    expect(sheet).toMatch(/:active,[^{}]*\{\s*transition-duration: 0s;\s*\}/);
    // The words of the quiet buttons, those that remove among them, on the ground they share.
    for (const ink of ["ink", "action"]) {
      expect([ink, contrast(web.get(ink)!, web.get("border")!) >= 4.5]).toEqual([
        ink,
        true,
      ]);
    }
    const controls = read("../src/app/controls.module.css");
    for (const [state, ground] of [
      ["hover", "canvas"],
      ["active", "border"],
    ]) {
      expect([state, controls]).toEqual([
        state,
        expect.stringMatching(
          new RegExp(
            `\\.secondary:${state}[^{}]*\\.destructive:${state}[^{}]*\\{\\s*background: var\\(--${ground}\\);`,
          ),
        ),
      ]);
    }
  });

  // What opens something without being a button answers too: a row, a cell, a shift's card, a
  // checkbox's line, on the grey the quiet buttons take; a tab on the navy, a step past the
  // chosen filter's wash.
  it("keeps every word at 4.5:1 or better on every pressed ground", () => {
    for (const ink of ["ink", "inkSecondary", "action"]) {
      expect([ink, contrast(web.get(ink)!, web.get("border")!) >= 4.5]).toEqual([
        ink,
        true,
      ]);
    }
    // A row's status with no tint stands on the row's ground.
    for (const tone of ["neutral", "active", "done", "attention", "problem"]) {
      expect([tone, contrast(web.get(`${tone}Ink`)!, web.get("border")!) >= 4.5]).toEqual(
        [tone, true],
      );
    }
    const [, share] =
      /--on-navy-press: color-mix\(in srgb, var\(--on-action\) (\d+)%, transparent\);/.exec(
        css,
      ) ?? [];
    const part = Number(share) / 100;
    expect(part).toBeGreaterThan(0);
    const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
    const ground = `#${[1, 3, 5]
      .map((i) =>
        Math.round(
          channel(web.get("onAction")!, i) * part +
            channel(web.get("brandNavy")!, i) * (1 - part),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
    for (const ink of ["onAction", "onBrandNavySoft"]) {
      expect([ink, contrast(web.get(ink)!, ground) >= 4.5]).toEqual([ink, true]);
    }

    // Each is painted, and is there in the first frame.
    const sheet = (file: string) =>
      read(`../src/app/${file}`).replace(/\/\*[\s\S]*?\*\//g, "");
    const controls = sheet("controls.module.css");
    expect(controls).toMatch(
      /\.press:active:not\([^{}]*\.check:active:not\([^{}]*\{\s*background: var\(--border\);\s*\}/,
    );
    expect(controls).toMatch(/\.check:active \{\s*transition-duration: 0s;\s*\}/);
    expect(controls).toMatch(
      /\.titles > a:active \{\s*background: var\(--on-navy-press\);\s*\}/,
    );
    const pressed = [
      ...sheet("table.module.css").matchAll(/[^{}]*:active[^{}]*\{([^{}]*)\}/g),
    ].map((m) => m[1]!.trim().replace(/\s+/g, " "));
    // A cell, a row of a table, a row stacked as a card.
    expect(pressed).toEqual(
      Array(3).fill("background: var(--border); transition-duration: 0s;"),
    );
  });

  // The script that chooses how an answer comes in counts the same wait the bars are drawn by.
  it("lets no bar show for the first 300 ms of a wait, in the styles and in the script", () => {
    expect(css).toMatch(new RegExp(`--wait: ${WAIT_MS}ms;`));
    expect(css).toMatch(
      /\[data-bar\] \{[^}]*animation: appears var\(--bars\) ease-in var\(--wait\) both;/,
    );
  });

  // Opened, a panel or a message is read; closed, it is in the way.
  it("takes a panel and a message away in less time than they come in", () => {
    const ms = (name: string) =>
      Number(new RegExp(`^  --${name}: (\\d+)ms;`, "m").exec(css)?.[1]);
    expect(ms("leave")).toBeLessThan(ms("open"));
    expect(ms("toast-leave")).toBeLessThan(ms("open"));
    // Its words go first, in a part of that time.
    expect(ms("leave-text")).toBeLessThan(ms("leave"));
    const panel = read("../src/app/side-panel.module.css");
    expect(panel).toMatch(
      /\.panel\[data-enter="open"\] > \.body,[^{}]*\{\s*animation: written var\(--open\)/,
    );
    expect(panel).toMatch(
      /\n\.panel\[data-leaving\] \{[^}]*animation: emptied calc\(var\(--leave\) - var\(--leave-text\)\) ease-out var\(--leave-text\)\s+both;/,
    );
    expect(panel).toMatch(
      /\n\.panel\[data-leaving\] > \.body,[^{}]*\{\s*animation: unwritten var\(--leave-text\) /,
    );
    const toast = read("../src/app/toast.module.css");
    expect(toast).toMatch(/animation: rises var\(--open\) /);
    expect(toast).toMatch(/animation: fades var\(--toast-leave\) /);
  });

  // What removes is in the action's navy, and a refusal's sentence in ink: the problem's
  // dark red is left for the mark of what is overdue or refused, a refused field's edge, and
  // what did not load.
  it("leaves the problem's ink to its badge, a refusal's mark and edge, a failed load, and an invoice late or not sent", () => {
    const app = fileURLToPath(new URL("../src/app/", import.meta.url));
    const uses = readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".module.css") && !/\((auth|public)\)/.test(file))
      .flatMap((file) =>
        [
          ...readFileSync(app + file, "utf8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .matchAll(/([^{}]+)\{[^{}]*var\(--problem-ink\)[^{}]*\}/g),
        ].map((m) => [file, m[1]!.trim().replace(/\s+/g, " ")]),
      );
    expect(uses.sort()).toEqual([
      [
        "(office)/invoices/[invoiceId]/invoice.module.css",
        ".owed .late, .owed .late > :first-child",
      ],
      [
        "(office)/invoices/[invoiceId]/invoice.module.css",
        '.steps > li[data-is="refused"] > svg',
      ],
      // A refused day of a new shift, a checkbox drawn as a field.
      ["(office)/schedule/schedule.module.css", '.chip:has([aria-invalid="true"])'],
      ["badge.module.css", ".problem"],
      ["controls.module.css", ".error svg"],
      ["controls.module.css", ".failed svg"],
      [
        "controls.module.css",
        '.input[aria-invalid="true"], .select[aria-invalid="true"]',
      ],
    ]);
    // The edge is found on the field's own white and on the page it may stand on.
    for (const ground of ["surface", "canvas"]) {
      expect([ground, contrast(web.get("problemInk")!, web.get(ground)!) >= 3]).toEqual([
        ground,
        true,
      ]);
    }
  });

  // Bodoni Moda has a drawing for each size, and Inter has too. The browser picks one by
  // itself; what is set in Bodoni (a page's title, the homepage's headline, headings and
  // figures, sign-in's heading, the company's name) fixes the small one, whose thin strokes
  // show, and as the setting is inherited it stands on those alone.
  it("draws what is set in Bodoni in its small-size drawing, and nothing else", () => {
    const app = fileURLToPath(new URL("../src/app/", import.meta.url));
    const fixed = readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".css"))
      .flatMap((file) =>
        [
          ...readFileSync(app + file, "utf8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .matchAll(
              /([^{}]+)\{[^{}]*font-(?:optical-sizing|variation-settings)[^{}]*\}/g,
            ),
        ].map((m) => [file, m[1]!.trim().replace(/\s+/g, " ")]),
      );
    expect(fixed.sort()).toEqual([
      ["(auth)/auth.module.css", ".brand, .heading, .line"],
      [
        "(public)/home.module.css",
        ".h1, .h2, .figure, .brandName, .heroName, .footerName",
      ],
      ["(public)/public-band.module.css", ".brand"],
      ["(public)/public-band.module.css", ".title"],
      ["controls.module.css", ".bandTitle"],
      ["side-panel.module.css", ".head h2"],
    ]);
    for (const [file, rule] of fixed) {
      const sheet = read(`../src/app/${file}`).replace(/\s+/g, " ");
      expect(sheet.split(`${rule} {`)[1]).toMatch(/^[^}]*font-optical-sizing: none;/);
    }
    // And no rule sets a face's family without it.
    for (const file of new Set(fixed.map(([name]) => name!))) {
      const rules = read(`../src/app/${file}`).matchAll(/\{([^{}]*)\}/g);
      for (const [, body] of rules) {
        if (!body!.includes("font-family: var(--font-display)")) continue;
        expect([file, body]).toEqual([
          file,
          expect.stringContaining("font-optical-sizing: none"),
        ]);
      }
    }
  });

  // Their red is the one main button's (controls.module.css, `.primary`): no other rule
  // of the office names it, so it never lands on a status or on the navy. Their navy is
  // the office's header and each screen's band, as the phone's, and may be named.
  it("puts the red on the primary button alone", () => {
    // Every stylesheet but the homepage's and sign-in's, which have a scale of their own.
    const app = fileURLToPath(new URL("../src/app/", import.meta.url));
    const office = readdirSync(app, { recursive: true, encoding: "utf8" }).filter(
      (file) => file.endsWith(".module.css") && !/\((auth|public)\)/.test(file),
    );
    expect(office).toContain("controls.module.css");
    for (const name of office) {
      const sheet = read(`../src/app/${name}`).replace(/\/\*[\s\S]*?\*\//g, "");
      expect([name, /--brand(?![\w-])/.test(sheet)]).toEqual([name, false]);
      for (const m of sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (!/var\(--primary(-pressed)?\)/.test(m[2]!)) continue;
        expect([name, m[1]!.trim()]).toEqual([
          name,
          expect.stringMatching(/\.primary\b/),
        ]);
      }
    }
  });
});

// D'Sierra's homepage has a scale of its own (`[data-brand]` in theme.css): their navy and
// their red with tints and shades. It is not the phone's, so the test above does not see
// it; this one holds every pair the homepage puts together to its contrast. Sign-in, the
// homepage's next page, draws on the same scale and is held to the same rules.
describe("the homepage's scale", () => {
  const web = webColors();
  const start = css.indexOf("[data-brand] {");
  const block = css.slice(start, css.indexOf("}", start));
  const scale = new Map<string, string>();
  for (const m of block.matchAll(/--((?:navy|red)-\d+):\s*([^;]+);/g)) {
    const alias = /^var\(--([a-z-]+)\)$/.exec(m[2]!.trim());
    const name = alias?.[1]?.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    scale.set(m[1]!, (name === undefined ? m[2]!.trim() : web.get(name)!).toUpperCase());
  }
  const color = (name: string) => scale.get(name) ?? web.get(name)!;
  const home = read("../src/app/(public)/home.module.css");
  const auth = read("../src/app/(auth)/auth.module.css");

  it("is their navy and their red, with what is mixed from them", () => {
    expect(Object.fromEntries(scale)).toEqual({
      "navy-900": "#0D0041",
      "navy-700": web.get("brandNavy"),
      "navy-400": "#7266A2",
      "navy-200": "#BDB8D4",
      "navy-100": "#E3E0EC",
      "navy-50": "#F3F2F7",
      "red-600": web.get("brand"),
      "red-700": "#9A0A0A",
      "red-800": "#7C0808",
    });
  });

  it("keeps every text and ground the page pairs at 4.5:1 or better", () => {
    const pairs: [string, string][] = [
      // The header, the footer and the photo viewer: white, and the quieter tint, on navy.
      ["surface", "navy-700"],
      ["surface", "navy-900"],
      ["navy-200", "navy-900"],
      // Headings, links and words on white and on the near-white band.
      ["navy-700", "surface"],
      ["navy-700", "navy-50"],
      ["ink", "navy-50"],
      ["inkSecondary", "navy-50"],
      // White on their red, at rest, pointed at and pressed; and the red as a
      // link's hover color on white and on the band.
      ["surface", "red-600"],
      ["surface", "red-700"],
      ["surface", "red-800"],
      ["red-600", "surface"],
      ["red-600", "navy-50"],
    ];
    for (const [ink, ground] of pairs) {
      expect([ink, ground, contrast(color(ink), color(ground)) >= 4.5]).toEqual([
        ink,
        ground,
        true,
      ]);
    }
  });

  it("never puts the red on navy, where it cannot be seen", () => {
    // 2.63:1: under the 3:1 a control's edge or a focus ring needs.
    expect(contrast(color("red-600"), color("navy-700"))).toBeLessThan(3);
    // So no rule that paints a navy ground names a red, and the three navy places (the
    // header, the footer, the viewer) name none at all.
    const rules = [...home.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      (m) => [m[1]!.trim(), m[2]!] as const,
    );
    expect(rules.length).toBeGreaterThan(40);
    for (const [selector, body] of rules) {
      const onNavy =
        /background:\s*var\(--navy-(700|900)\)/.test(body) ||
        /\.(header|head[A-Z]\w*|brand\w*|signIn|footer\w*|viewer\w*)\b/.test(selector);
      if (onNavy) expect([selector, /--red-/.test(body)]).toEqual([selector, false]);
    }
    // A focus ring there is white.
    expect(home).toMatch(
      /\.header :focus-visible,\s*\.footer :focus-visible,\s*\.viewer :focus-visible \{\s*outline-color: var\(--surface\);/,
    );
    // Sign-in's sheet: the same rule. Its one red thing is the form's main button, on
    // white; nothing that paints navy, and nothing of the panel, names a red; and the
    // panel's focus ring is white.
    const authRules = [...auth.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      (m) => [m[1]!.trim(), m[2]!] as const,
    );
    expect(authRules.length).toBeGreaterThan(30);
    const reds = authRules.filter(([, body]) => /--red-/.test(body)).map(([sel]) => sel);
    expect(reds.map((sel) => sel.replace(/\/\*[^]*?\*\/\s*/g, ""))).toEqual([
      ".send",
      ".send:hover",
      ".send:active",
    ]);
    for (const [selector, body] of authRules) {
      const onNavy =
        /background:\s*var\(--navy-(700|900)\)/.test(body) ||
        /\.(panel|brand|mark|picture|line|home)\b/.test(selector);
      if (onNavy) expect([selector, /--red-/.test(body)]).toEqual([selector, false]);
    }
    expect(auth).toMatch(/background: var\(--navy-700\)/);
    expect(auth).toMatch(/\.panel :focus-visible \{\s*outline-color: var\(--surface\);/);
  });

  it("keeps what the sign-in form pairs at its contrast", () => {
    // The button's words on each of its reds, the heading and links, an error and the
    // helper on white, and the field's edge.
    for (const [ink, ground] of [
      ["surface", "red-600"],
      ["surface", "red-700"],
      ["surface", "red-800"],
      ["navy-700", "surface"],
      ["problemInk", "surface"],
      ["inkSecondary", "surface"],
      ["ink", "surface"],
    ] as const) {
      expect([ink, ground, contrast(color(ink), color(ground)) >= 4.5]).toEqual([
        ink,
        ground,
        true,
      ]);
    }
    expect(contrast(color("controlBorder"), color("surface"))).toBeGreaterThanOrEqual(3);
    for (const token of [
      "--red-600",
      "--navy-700",
      "--problem-ink",
      "--control-border",
    ]) {
      expect([token, auth.includes(`var(${token})`)]).toEqual([token, true]);
    }
  });

  it("rolls the four paint chips in together, in 280 ms, and not under reduced motion", () => {
    expect(block).toContain("--home-roll: 280ms;");
    expect(css).not.toContain("--home-roll-step");
    expect(home.match(/animation[a-z-]*:[^;]*;/g)).toEqual([
      "animation: roll var(--home-roll) var(--ease) both;",
    ]);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^{}]*\*::before[^{}]*\{[^}]*animation: none !important;/,
    );
  });

  it("sets the headline by the window, from 40 px to 54, 48 over 52 at 1280", () => {
    expect(css).toContain("--home-h1: clamp(40px, 3.75vw, 54px);");
    expect(css).toContain("--home-h1-line: calc(52 / 48);");
    expect((1280 * 3.75) / 100).toBe(48);
  });

  it("answers a press on the homepage and on sign-in with a ground of its own", () => {
    const grounds = (sheet: string) =>
      [
        ...sheet
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .matchAll(/([^{}]*:active[^{}]*)\{\s*([^}]*)\}/g),
      ].flatMap(([, selectors, body]) =>
        selectors!.split(",").flatMap((selector) => {
          const ground = /background: ([^;]+);/.exec(body!)?.[1];
          return ground === undefined ? [] : [[selector.trim(), ground] as const];
        }),
      );
    const wash = "var(--on-navy-press)";
    expect(Object.fromEntries(grounds(home))).toMatchObject({
      ".chat:active": "var(--navy-100)",
      ".email:active": "var(--navy-100)",
      ".heroEmail:active": "var(--border)",
      ".swipe:active": "var(--border)",
      ".tile:active::after": expect.stringContaining("var(--navy-700)"),
      ".brand:active": wash,
      ".headChat:active": wash,
      ".headLink:active": wash,
      ".signIn:active::after": wash,
      ".footerLinks a:active": wash,
      ".footerSwitch:active": wash,
      ".viewerButton:active": wash,
    });
    expect(Object.fromEntries(grounds(auth))).toMatchObject({
      ".send:active": "var(--red-800)",
      ".brand:active": wash,
      ".panel .language:active": wash,
      ".wide .language:active": "var(--border)",
      ".home:active": wash,
      ".textButton:active:not(:disabled)": "var(--border)",
      ".trouble summary:active": "var(--border)",
      ".ask:active": "var(--navy-100)",
      ".back:active": "var(--border)",
    });
  });

  it("draws sign-in's waiting button grey and whole, its word as readable as any", () => {
    const waiting = /\.send:disabled \{([^}]*)\}/.exec(auth)![1]!;
    expect(waiting).toContain("background: var(--muted);");
    expect(contrast(color("surface"), color("muted"))).toBeGreaterThanOrEqual(4.5);
    expect(auth).not.toContain("opacity");
  });

  it("names a token for every color: neither stylesheet holds a color of its own", () => {
    for (const sheet of [home, auth]) {
      expect(sheet).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    }
  });

  it("gives the browser's own bar the header's navy, on the homepage and on sign-in", () => {
    const own = read("../src/app/theme.ts");
    expect(own.toUpperCase()).toContain(`BRAND_NAVY = "${web.get("brandNavy")}"`);
    for (const file of [
      "(public)/page.tsx",
      "(auth)/sign-in/page.tsx",
      "(auth)/sign-in/sso-callback/page.tsx",
    ]) {
      const page = read(`../src/app/${file}`);
      expect([file, page.includes("themeColor: BRAND_NAVY")]).toEqual([file, true]);
    }
  });
});

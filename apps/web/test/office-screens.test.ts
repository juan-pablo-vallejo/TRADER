// What the office's screens draw where only the rendered page would otherwise show it,
// read from the files themselves: a refusal under its field instead of the browser's
// bubble, where the focus goes, the stacked row's lines and targets, placeholder rows that
// hold their room, and reads that stop. The browser suite (e2e/office.local.ts) sees the
// same on a page.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { refusalOf } from "../src/app/refusal";
import { en } from "../src/app/i18n/en";
import { es } from "../src/app/i18n/es";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../src/app/${path}`, import.meta.url)), "utf8");
// One CSS rule's body, by its exact selector, from the first occurrence after `from`.
function rule(css: string, selector: string, from = ""): string {
  const start = css.indexOf(from);
  const at = css.indexOf(`${selector} {`, start === -1 ? 0 : start);
  if (at === -1) return "";
  return css.slice(at, css.indexOf("}", at));
}
const NARROW = "@container (max-width: 699px)";

const valid = {
  valueMissing: false,
  typeMismatch: false,
};

describe("a write that failed", () => {
  it("hands its error to the words that know why, on every form and act", () => {
    const office = fileURLToPath(new URL("../src/app/(office)/", import.meta.url));
    const writes = readdirSync(office, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => [file, read(`(office)/${file}`)] as const)
      .filter(([, source]) => source.includes("useMutation("));
    expect(writes.length).toBeGreaterThan(10);
    for (const [file, source] of writes) {
      expect(source, file).toMatch(/writeFailed\(|useLostAct\(/);
      expect(source, file).not.toMatch(/onError: (async )?\(\) =>/);
    }
  });
});

describe("a field the browser refuses", () => {
  it("is refused in the office's own words, in the chosen language", () => {
    expect(refusalOf({ ...valid, valueMissing: true }, en)).toBe(en.fieldRefusal.missing);
    expect(refusalOf({ ...valid, valueMissing: true }, es)).toBe(es.fieldRefusal.missing);
    expect(refusalOf({ ...valid, typeMismatch: true }, en)).toBe(en.fieldRefusal.email);
    expect(refusalOf({ ...valid, typeMismatch: true }, es)).toBe(es.fieldRefusal.email);
    expect(refusalOf(valid, es)).toBe(es.fieldRefusal.other);
    expect(es.fieldRefusal.missing).not.toBe(en.fieldRefusal.missing);
  });

  it("is said under the field, with the browser's bubble held back, on every form", () => {
    const field = read("field.tsx");
    expect(field).toContain("onInvalid=");
    expect(field).toContain("preventDefault()");
    expect(field).toContain('role="alert"');
    // Every control an office form marks required, in whatever file, is drawn inside a
    // Field. Two helpers draw one round what they are given: Customers' `field`, where it is
    // a property (`required: true`), and Hours' TimeField.
    const office = fileURLToPath(new URL("../src/app/(office)/", import.meta.url));
    const forms = readdirSync(office, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => `(office)/${file}`)
      .filter((file) => /\srequired(?=[\s={])/.test(read(file)));
    expect(forms).toContain("(office)/hours/day-panel.tsx");
    expect(read("(office)/customers/customers-screen.tsx")).toMatch(
      /const field = \([\s\S]{0,300}?\) => \(\s*<Field /,
    );
    expect(read("(office)/hours/day-panel.tsx")).toMatch(
      /function TimeField\([\s\S]*?return \(\s*<Field [^>]*>\s*<input\s/,
    );
    for (const file of forms) {
      const source = read(file);
      for (const found of source.matchAll(/\srequired(?=[\s={])/g)) {
        const before = source.slice(0, found.index);
        expect(
          [
            file,
            before.lastIndexOf("<Field") > before.lastIndexOf("</Field>") ||
              before.lastIndexOf("<TimeField") === before.lastIndexOf("<"),
          ],
          `${file} at ${found.index}`,
        ).toEqual([file, true]);
      }
    }
  });
});

describe("a refusal", () => {
  // Its sentence is in ink (controls.module.css, .error): the mark is what says it is one.
  it("leads with the problem's mark, wherever the office says one", () => {
    const app = fileURLToPath(new URL("../src/app/", import.meta.url));
    const lines = readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) =>
        read(file)
          .split("controls.error}")
          .slice(1)
          .map((after) => [
            file,
            after
              .slice(0, after.search(/<\/(p|span)>/))
              .includes('<ToneIcon tone="problem" />'),
          ]),
      );
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter(([, marked]) => marked !== true)).toEqual([]);
    expect(read("note.tsx")).toContain(
      '{shown === "error" && <ToneIcon tone="problem" />}',
    );
  });
});

describe("Today", () => {
  it("flags a clock left open on an earlier day, and keeps the problem's mark for money overdue", () => {
    const today = read("(office)/today/today-screen.tsx");
    expect(today).toMatch(
      /tone="attention"\s+label=\{row\.kind === "open" \? t\.stillOpen : t\.crewStatus\.late\}/,
    );
    expect(today.match(/tone="problem"/g)).toHaveLength(1);
    expect(today).toContain('<StatusBadge tone="problem" label={f.money(');
  });
});

describe("the focus", () => {
  it("goes back to the record's own row when a panel opened by its address closes", () => {
    const panel = read("side-panel.tsx");
    expect(panel).toContain("returnTo");
    expect(read("data-table.tsx")).toContain("data-open=");
    for (const file of [
      "(office)/jobs/job-editor.tsx",
      "(office)/customers/customers-screen.tsx",
      "(office)/people/person-panel.tsx",
    ]) {
      expect(read(file), file).toMatch(/<SidePanel\b[\s\S]{0,600}?returnTo=\{/);
    }
  });

  it("goes into a correction's form as it opens, and brings the form into view", () => {
    const day = read("(office)/hours/day-panel.tsx");
    expect(day).toContain("scrollIntoView");
    expect(day.match(/ref=\{revealed\}/g)?.length).toBe(2);
  });
});

describe("Settings", () => {
  it("holds the room of Company and Time clock while they load", () => {
    const screen = read("(office)/settings/settings-screen.tsx");
    // While the person is not known yet, and while the company loads: the same placeholder.
    expect(screen).toMatch(/me\.isPending \? \([\s\S]{0,200}?<CompanyPlaceholder/);
    expect(screen).toMatch(/company\.isPending\) return <CompanyPlaceholder/);
  });
});

describe("Jobs and a job's page", () => {
  it("names Edit by the word it shows, then the job", () => {
    for (const catalog of [en, es])
      expect(catalog.jobForm.edit("Attic")).toBe(`${catalog.jobForm.editShort} Attic`);
    const jobs = read("(office)/jobs/jobs-screen.tsx");
    expect(jobs).toMatch(
      /key: "edit",[\s\S]{0,300}?open: \(row\) => \(\{\s*label: t\.jobForm\.edit\(row\.name\)/,
    );
  });

  it("writes a phone number as People does", () => {
    expect(read("(office)/jobs/[jobId]/job-screen.tsx")).toContain(
      "signInPhone(p.person.phone ",
    );
  });
});

describe("a stacked row", () => {
  const css = read("table.module.css");

  it("gives a name's target its whole line, a link and a button alike", () => {
    expect(rule(css, "  .rowLink", NARROW)).toContain("width: auto");
    const name = rule(css, "  .table tr td:first-child .cellOpen", NARROW);
    expect(name).toContain("display: flex");
    expect(name).toContain("width: 100%");
  });

  it("puts a row's Edit at the end of its last line, a full target tall", () => {
    expect(read("data-table.tsx")).toContain("table.action");
    expect(read("(office)/jobs/jobs-screen.tsx")).toMatch(
      /key: "edit",[\s\S]{0,300}?action: true/,
    );
    // The second of a row's two columns is its end.
    expect(rule(css, "  .table:not(.lines) tbody tr:not(.group)", NARROW)).toContain(
      "grid-template-columns: minmax(0, 1fr) auto;",
    );
    const line = rule(css, "  .table:not(.lines) tbody td.action", NARROW);
    expect(line).toContain("order: 5");
    expect(line).toContain("grid-column: 2");
    const button = rule(css, "  .table tr td.action .cellOpen", NARROW);
    expect(button).toContain("min-height: var(--target)");
  });

  it("lays its cells out in lines, with no separator left at a line's end", () => {
    const row = rule(css, "  .table:not(.lines) tbody tr:not(.group)", NARROW);
    expect(row).toContain("display: grid");
    for (const file of ["table.module.css", "(office)/people/people.module.css"]) {
      expect(read(file), file).not.toContain("·");
    }
  });

  it("makes a week's day a target tall at every narrow width: four and three to a row, and seven where seven targets fit", () => {
    const seven = "@container (min-width: 336px) and (max-width: 699px)";
    expect(rule(css, "  .table.lines .cellOpen", NARROW)).toContain(
      "min-height: var(--target)",
    );
    expect(rule(css, "  .table.lines tr", NARROW)).toContain("repeat(4, minmax(0, 1fr))");
    // The width is seven of a phone's targets.
    expect(7 * Number(/--target: (\d+)px/.exec(read("theme.css"))![1])).toBe(336);
    expect(rule(css, "  .table.lines tr", seven)).toContain("repeat(7, minmax(0, 1fr))");
    // The days' names stay in view over the rows there.
    const names = rule(css, "  .table.lines > thead", seven);
    expect(names).toContain("position: sticky");
    expect(names).toContain("top: var(--pinned-head)");
  });
});

describe("the header at phone width", () => {
  it("keeps the person's first name, and shortens the company's", () => {
    expect(read("account.tsx")).toContain("firstName(me.data.name)");
    const account = read("account.module.css");
    expect(account).toContain(".firstName");
    expect(rule(read("header.module.css"), ".wordmark")).toContain(
      "text-overflow: ellipsis",
    );
  });
});

describe("a draft invoice", () => {
  const screen = read("(office)/invoices/[invoiceId]/draft-editor.tsx");
  const jobHours = read("(office)/invoices/[invoiceId]/job-hours.tsx");

  it("says by its buttons why it cannot be issued yet", () => {
    expect(screen).toContain("s.noLinesToIssue");
    for (const catalog of [en, es]) {
      expect(catalog.invoices.noLinesToIssue).not.toMatch(/below|abajo/);
    }
  });

  it("sets a line's fields level whatever their labels' length", () => {
    // The names share one row of the line's grid and the fields the next, wherever a line is
    // a block; in the table of fields the names are over the table.
    const css = read("(office)/invoices/[invoiceId]/invoice.module.css");
    expect(rule(css, ".line > div")).toContain("display: contents");
    expect(css).toMatch(
      /\.line :is\(\.quantity, \.unit, \.price\) > label \{\s*grid-row: 4;/,
    );
    expect(css).toMatch(
      /\.line :is\(\.quantity, \.unit, \.price\) > input \{\s*grid-row: 5;/,
    );
  });

  it("copies a day with its date, offers none of a day nobody has finished, and ties each day's marks to its button", () => {
    const day = jobHours.slice(
      jobHours.indexOf("shown.map("),
      jobHours.indexOf("</ul>", jobHours.indexOf("shown.map(")),
    );
    expect(day).toMatch(/onAdd\(\{[^}]*workDate: l\.workDate/);
    expect(day).toMatch(/\{l\.hundredths > 0 && \(\s*<button/);
    expect(day).toContain("aria-describedby={marks}");
    expect(day).toContain("s.stillOnTheClock(l.onTheClock)");
  });

  it("stops reading itself once its deletion is sent", () => {
    expect(read("(office)/invoices/[invoiceId]/invoice-screen.tsx")).toMatch(
      /invoice\.read\.queryOptions\(\s*\{ invoiceId \},\s*\{ enabled: !deleting \}/,
    );
    expect(jobHours).toMatch(
      /invoice\.suggest\.queryOptions\(\s*\{ invoiceId \},\s*\{ enabled: !deleting \}/,
    );
    expect(screen).toMatch(
      /remove\.mutationOptions\(\{\s*onMutate: \(\) => stopReads\(true\)/,
    );
  });
});

describe("an invoice's bar on a phone", () => {
  // What stands between each FootBar's tags, in the file's order.
  const bars = (file: string) =>
    [...read(file).matchAll(/<FootBar( [^>]*)?>([\s\S]*?)<\/FootBar>/g)].map(
      ([, props, held]) => ({ props: props?.trim() ?? "", held: held! }),
    );

  it("holds Send and Record, each written once, the next step's before the other", () => {
    const file = "(office)/invoices/[invoiceId]/issued.tsx";
    expect(bars(file).map((bar) => bar.props)).toEqual([
      'first={steps.next === "send"}',
      'first={steps.next === "record"}',
    ]);
    for (const [words, look] of [
      ["{s.send}", 'look("send")'],
      ["{s.recordPayment}", 'look("record")'],
    ] as const) {
      expect(read(file).split(words), words).toHaveLength(2);
      expect(
        bars(file).filter((bar) => bar.held.includes(words) && bar.held.includes(look)),
        words,
      ).toHaveLength(1);
    }
  });

  it("holds a draft's total, its two buttons and all that is said of them", () => {
    const [bar, ...more] = bars("(office)/invoices/[invoiceId]/draft-editor.tsx");
    expect(more).toEqual([]);
    for (const held of [
      "{total}",
      "{s.save}",
      "s.issue",
      "{s.notSaved}",
      "{s.noLinesToIssue}",
      "<Note ",
      "{s.loadSaved}",
    ])
      expect(bar!.held, held).toContain(held);
  });
});

describe("the invoices' list in a narrow row", () => {
  it("says what the amount is, and leaves the customer and the job words", () => {
    const list = read("(office)/invoices/invoices-screen.tsx");
    for (const words of ["i.customer.name", "i.job.name"])
      expect(list, words).toContain(`narrow: { at: "line", cell: (i) => ${words} }`);
    expect(list).toContain('{i.state === "draft" ? s.comesTo : s.owing}');
    expect([en.invoices.owing, es.invoices.owing]).toEqual(["owed", "saldo"]);
  });
});

describe("the fields a page is drawn with", () => {
  // Hours' two dates, the company's, the person's name, and a draft's day, tax and lines. A
  // panel's are drawn once the page has taken over.
  it("give the form what was typed before the page took over, each of them", () => {
    const told = {
      "(office)/hours/hours-screen.tsx": [
        "DATE_FIELDS, ",
        "DATE_FIELDS.from",
        "DATE_FIELDS.to",
      ],
      "(office)/settings/settings-screen.tsx": [
        "COMPANY_FIELDS, ",
        "COMPANY_FIELDS.name",
        "COMPANY_FIELDS.address",
        "COMPANY_FIELDS.phone",
        "COMPANY_FIELDS.email",
        "COMPANY_FIELDS.invoiceTermsDays",
        "COMPANY_FIELDS.paymentInstructions",
      ],
      "(office)/settings/me-form.tsx": ['{ name: "profile-name" }, ', '"profile-name"'],
    };
    for (const [file, [ids, ...fields]] of Object.entries(told)) {
      const screen = read(file);
      expect(screen, file).toContain(`useTypedEarly(${ids}`);
      const drawn = [...screen.matchAll(/<(?:input|textarea)\s+id=\{?([^}\s]+)/g)];
      expect(drawn.map((m) => m[1]).sort(), file).toEqual(fields.sort());
    }
    // A line's are as many as the draft has.
    const draft = read("(office)/invoices/[invoiceId]/draft-editor.tsx");
    const drawn = [...draft.matchAll(/<input\s+id=\{?([^}\s]+(?:\}-\w`)?)/g)];
    expect(drawn.map((m) => m[1])).toEqual([
      '"invoice-due"',
      "`${id}-d`",
      "`${id}-q`",
      "`${id}-u`",
      "`${id}-p`",
      '"invoice-tax"',
    ]);
    expect(draft).toContain('["d", "q", "u", "p"].map((part) => `line-${l.id}-${part}`)');
    for (const id of ["invoice-due", "invoice-tax"])
      expect(draft, id).toContain(`typed["${id}"]`);
    for (const part of ["d", "q", "u", "p"])
      expect(draft, part).toContain(`typed[\`line-\${l.id}-${part}\`]`);
  });
});

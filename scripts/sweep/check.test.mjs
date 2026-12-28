// check.mjs's rules for a word on two lines, for what stands over a page that scrolls or is
// pinned at its foot, and for what is cut short.
//   node --test scripts/sweep/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { check, fromMaestro } from "./check.mjs";

// A phone's screen that draws one text, which the app has marked as broken inside a word.
const drawn = (text) => ({
  attributes: { "resource-id": "", bounds: "[0,0][402,874]" },
  children: [
    {
      attributes: { "resource-id": "text-broken", bounds: "[16,200][386,400]", text },
      children: [],
    },
  ],
});
const faults = (text) => check(fromMaestro(drawn(text), "ios", 1)).map((f) => f.what);

test("a word on two lines is a fault", () => {
  assert.deepEqual(faults("Restablecimiento"), [
    'broken inside a word: "Restablecimiento"',
  ]);
  assert.deepEqual(faults("Restablecimiento de a@b.co"), [
    'broken inside a word: "Restablecimiento de a@b.co"',
  ]);
});

// A page of the office at 390: a row of a list, and the bar at its foot with a total and a
// button.
const page = ({ pinned, total }) => {
  const node = (text, box, foot) => ({
    parent: -1,
    box,
    text,
    name: text,
    control: false,
    stateful: false,
    state: null,
    clip: null,
    pinned: foot && pinned,
    foot,
  });
  const nodes = [
    node("Whitmore exterior repaint", [16, 780, 300, 804], false),
    node("Total $1,250.00", total, true),
    node("Issue invoice", [16, 784, 374, 832], true),
  ];
  return {
    platform: "web",
    width: 390,
    height: 1600,
    layoutWidth: 390,
    nodes,
    faults: [],
  };
};
const crossed = (tree) => check(tree).map((f) => f.what);

test("the bar at a page's foot lies over the rows that go under it, and what stands in it crosses nothing", () => {
  const over = [16, 750, 374, 774];
  assert.deepEqual(crossed(page({ pinned: true, total: over })), []);
  assert.deepEqual(crossed(page({ pinned: true, total: [16, 774, 374, 798] })), [
    'overlapping: "Total $1,250.00" and "Issue invoice"',
  ]);
  // In a low window it is not pinned: a row under it is a fault.
  assert.deepEqual(crossed(page({ pinned: false, total: over })), [
    'overlapping: "Whitmore exterior repaint" and "Issue invoice"',
  ]);
});

test("words cross, or pass their box, by the lines they are drawn in, not by a target round them", () => {
  // A customer's link under a job's name, 48 px to press round a line of 20.
  const two = (y) => {
    const node = (text, box, lines, control) => ({
      parent: -1,
      box,
      lines,
      text,
      name: text,
      control,
      stateful: false,
      state: null,
      clip: [16, 60, 374, 200],
      scrolls: false,
      pinned: false,
      foot: false,
    });
    return {
      platform: "web",
      width: 390,
      height: 844,
      layoutWidth: 390,
      faults: [],
      nodes: [
        node("Elm Street exterior", [16, 80, 240, 110], [[16, 80, 240, 110]], false),
        node("Alder House", [4, y - 14, 120, y + 34], [[16, y, 108, y + 20]], true),
      ],
    };
  };
  assert.deepEqual(crossed(two(112)), []);
  assert.deepEqual(crossed(two(96)), [
    'overlapping: "Elm Street exterior" and "Alder House"',
  ]);
  const cut = two(112);
  cut.nodes[1].lines[0][0] = 4;
  assert.deepEqual(crossed(cut), ['past its box: "Alder House"']);
});

test("an address longer than the line is cut where the line ends, and is no fault", () => {
  assert.deepEqual(faults("Enviar un código a omar.haddad@demo.invalid"), []);
  assert.deepEqual(faults("We emailed it to luis.herrera@demo.invalid."), []);
});

// Words a page has under what does not move: the phone draws only the part over the foot, or
// under the band, open or shut, and an iPhone's tree still says where the rest would stand.
test("words that scroll under a band, a foot, a sheet's head or a toast are no fault, elsewhere they are", () => {
  const at = (id, y, text) => ({
    attributes: { "resource-id": id, bounds: `[16,${y}][386,${y + 24}]`, text },
    children: [],
  });
  const page = (foot) => ({
    attributes: { "resource-id": "", bounds: "[0,0][402,874]" },
    children: [
      at("", 700, "Marcus Bell"),
      {
        attributes: { "resource-id": foot, bounds: "[0,690][402,791]" },
        children: [at("", 704, "Add a shift today")],
      },
    ],
  });
  const found = (foot) => check(fromMaestro(page(foot), "ios", 1)).map((f) => f.what);
  assert.deepEqual(found("foot"), []);
  assert.deepEqual(found("sheet-head"), []);
  assert.deepEqual(found("band"), []);
  assert.deepEqual(found("toast"), []);
  assert.deepEqual(found(""), ['overlapping: "Marcus Bell" and "Add a shift today"']);
});

// An iPhone's tree begins with an empty box at the very top, where the status bar stands, and
// has the keyboard's keys beside the page they cover.
test("an iPhone's texts are compared, the status bar and the keyboard apart", () => {
  const text = (id, box, words) => ({
    attributes: { "resource-id": id, bounds: box, accessibilityText: words },
    children: [],
  });
  const tree = (...children) => ({
    attributes: { "resource-id": "", bounds: "[0,0][0,0]" },
    children: [{ attributes: { "resource-id": "", bounds: "[0,0][402,874]" }, children }],
  });
  const found = (...children) =>
    check(fromMaestro(tree(...children), "ios", 1)).map((f) => f.what);
  const help = text("", "[16,640][240,664]", "Trouble signing in?");
  assert.deepEqual(found(help, text("", "[200,644][380,668]", "Send another code")), [
    'overlapping: "Trouble signing in?" and "Send another code"',
  ]);
  const keys = {
    attributes: {
      "resource-id": "UIKeyboardLayoutStar Preview",
      bounds: "[0,583][402,816]",
    },
    children: [text("", "[136,644][268,698]", "5")],
  };
  assert.deepEqual(
    found(help, keys, text("dictation", "[200,640][268,700]", "Dictate")),
    [],
  );
  assert.deepEqual(
    found(text("", "[0,4][60,24]", "Carrier"), text("", "[30,6][120,26]", "7:55 AM")),
    [],
  );
});

// A line that reaches past the page's margins to be easier to press, as an iPhone's tree has
// it once it has scrolled under the band: still there, without its words.
test("a control whole under the band is not judged, and below it is", () => {
  const line = (y) => ({
    attributes: { "resource-id": "", bounds: `[16,${y}][359,${y + 147}]` },
    children: [
      {
        attributes: {
          "resource-id": "week-refresh",
          bounds: `[8,${y}][367,${y + 147}]`,
          accessibilityText: "Updated just now. Check now",
        },
        children: [],
      },
    ],
  });
  const page = (y) => ({
    attributes: { "resource-id": "", bounds: "[0,0][375,667]" },
    children: [
      line(y),
      { attributes: { "resource-id": "band", bounds: "[0,0][375,167]" }, children: [] },
    ],
  });
  const found = (y) => check(fromMaestro(page(y), "ios", 1)).map((f) => f.what);
  assert.deepEqual(found(-120), []);
  assert.deepEqual(found(309), ['past its box: "Updated just now. Check now"']);
});

// The page that asks for a newer build stands over the tabs, whose words Android still lists.
test("what a page over the tabs covers is not judged, and is where nothing covers it", () => {
  const text = (id, y, words, read) => ({
    attributes: {
      "resource-id": id,
      bounds: `[16,${y}][386,${y + 40}]`,
      text: words,
      "important-for-accessibility": read,
    },
    children: [],
  });
  const page = (id) => ({
    attributes: { "resource-id": id, bounds: "[0,0][402,874]" },
    children: [
      text("clock-since", 200, "Since 7:00 AM", "false"),
      text("update-why", 210, "Update TRADER", "true"),
    ],
  });
  const found = (id) => check(fromMaestro(page(id), "android", 1)).map((f) => f.what);
  assert.deepEqual(found("update-required"), []);
  assert.deepEqual(found("today"), ['overlapping: "Since 7:00 AM" and "Update TRADER"']);
});

// Android's tree of an invoice scrolled a little: React Native lays the band, a painted view,
// under its own words, so they stand after it, beside it, and not in it.
test("a band's words stay put where the tree has them beside it, and only what is in its box", () => {
  const node = (id, bounds, text, children = [], more = {}) => ({
    attributes: { "resource-id": id, bounds, text, ...more },
    children,
  });
  const page = (figure) =>
    node("", "[0,0][400,800]", "", [
      node("", "[0,0][400,180]", "", [
        node("band", "[0,0][400,180]", ""),
        node("", figure, "$556.40 owed"),
      ]),
      node("", "[0,100][400,700]", "", [node("", "[30,130][130,160]", "Customer")], {
        scrollable: "true",
      }),
    ]);
  const found = (figure) =>
    check(fromMaestro(page(figure), "android", 1)).map((f) => f.what);
  assert.deepEqual(found("[16,134][180,164]"), []);
  assert.deepEqual(found("[16,134][180,200]"), [
    'overlapping: "$556.40 owed" and "Customer"',
  ]);
});

test("a control at one side of an Android window is cut by it, but for a tab", () => {
  const said = (id, bounds) =>
    check(
      fromMaestro(
        {
          attributes: { "resource-id": "", bounds: "[0,0][640,1386]" },
          children: [
            {
              attributes: {
                "resource-id": id,
                bounds,
                clickable: "true",
                accessibilityText: "Saved on phone",
              },
              children: [],
            },
          ],
        },
        "android",
        2,
      ),
    ).map((f) => f.what);
  assert.deepEqual(said("sync-pending", "[32,182][640,338]"), [
    'cut by the window\'s side: "Saved on phone"',
  ]);
  assert.deepEqual(said("sync-pending", "[32,182][608,338]"), []);
  assert.deepEqual(said("tab-me", "[420,1290][640,1386]"), []);
  // What lies over the whole window reaches both.
  assert.deepEqual(said("shade", "[0,0][640,1386]"), []);
});

test("what the phone says while it waits may end in an ellipsis, other words may not", () => {
  const cut = (text) => {
    const tree = drawn(text);
    tree.children[0].attributes["resource-id"] = "";
    return check(fromMaestro(tree, "ios", 1)).length;
  };
  assert.equal(cut("Sending…"), 0);
  assert.equal(cut("Actualizado a las 9:50 a. m. Revisando…"), 0);
  assert.equal(cut("Whitmore exterior rep…"), 1);
  // Alone it is a shut band's sign that a count is left out.
  assert.equal(cut("…"), 0);
});

test("a text of no height, which keeps a button's room for its dots, is not judged", () => {
  const cut = (bounds) => {
    const tree = drawn("Save…");
    tree.children[0].attributes = { "resource-id": "", bounds, text: "Save…" };
    return check(fromMaestro(tree, "ios", 1)).length;
  };
  assert.equal(cut("[260,281][342,281]"), 0);
  assert.equal(cut("[260,281][342,301]"), 1);
});

test("a row that is pressed may reach past its words on both sides alike, its words may not", () => {
  const said = (row, words) =>
    check(
      fromMaestro(
        {
          attributes: { "resource-id": "", bounds: "[0,0][402,874]" },
          children: [
            {
              attributes: { "resource-id": "", bounds: "[16,200][386,300]" },
              children: [
                {
                  attributes: {
                    "resource-id": "week-refresh",
                    bounds: row,
                    accessibilityText: "Updated just now. Check now",
                  },
                  children: words.map((bounds) => ({
                    attributes: { "resource-id": "", bounds, text: "Updated just now." },
                    children: [],
                  })),
                },
              ],
            },
          ],
        },
        "ios",
        1,
      ),
    ).map((f) => f.what);
  const past = ['past its box: "Updated just now. Check now"'];
  assert.deepEqual(said("[8,200][394,300]", ["[16,210][309,256]"]), []);
  // To one side only, further than the margin allows, or with its words.
  assert.deepEqual(said("[16,200][394,300]", ["[16,210][309,256]"]), past);
  assert.deepEqual(said("[4,200][398,300]", ["[16,210][309,256]"]), past);
  assert.deepEqual(said("[8,200][394,300]", ["[8,210][394,256]"]), past);
  assert.deepEqual(said("[8,200][394,300]", []), past);
});

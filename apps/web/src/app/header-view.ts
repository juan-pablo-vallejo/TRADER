// The header's row from 768 px up (header-row.tsx): the logo and the company's name, the
// role's tabs, the search and the person's name. Where they do not all fit one row (768 to
// about 1000 px, Spanish, a long name), they give way in this order: the search folds to
// its icon, then the company's name goes (the logo stays), then the person's name shortens.
// The tabs never wrap or lose a word. Which fold a row takes is measured in the browser,
// since a word's width is the font's and the language's; this holds the order. No React.

export const FOLDS = ["whole", "search", "name", "person"] as const;
export type Fold = (typeof FOLDS)[number];

// The first fold under which the row fits, or the last when none does.
export function foldFor(fits: (fold: Fold) => boolean): Fold {
  return FOLDS.find(fits) ?? "person";
}

// What a fold puts on the row, as data attributes the stylesheets read; each fold keeps
// what the ones before it gave up.
export function foldMarks(fold: Fold): {
  search: "icon" | null;
  name: "hidden" | null;
  person: "shortens" | null;
} {
  const at = FOLDS.indexOf(fold);
  return {
    search: at >= 1 ? "icon" : null,
    name: at >= 2 ? "hidden" : null,
    person: at >= 3 ? "shortens" : null,
  };
}

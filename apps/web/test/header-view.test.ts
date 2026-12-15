// The header's row from 768 up: what gives way, in order, when the tabs, the search and
// the names do not fit one row.
import { describe, expect, it } from "vitest";

import { FOLDS, foldFor, foldMarks } from "../src/app/header-view";

describe("the header's row", () => {
  it("gives way in one order: the search to its icon, then the company's name, then the person's", () => {
    expect(FOLDS).toEqual(["whole", "search", "name", "person"]);
  });

  it("keeps everything when it fits, and takes the first fold that fits", () => {
    expect(foldFor(() => true)).toBe("whole");
    expect(foldFor((f) => f !== "whole")).toBe("search");
    expect(foldFor((f) => f === "name" || f === "person")).toBe("name");
  });

  it("ends shortening the person's name when nothing else fits: the tabs never wrap", () => {
    expect(foldFor(() => false)).toBe("person");
  });

  it("marks each fold with what it carries on to the next", () => {
    expect(foldMarks("whole")).toEqual({ search: null, name: null, person: null });
    expect(foldMarks("search")).toEqual({ search: "icon", name: null, person: null });
    expect(foldMarks("name")).toEqual({ search: "icon", name: "hidden", person: null });
    expect(foldMarks("person")).toEqual({
      search: "icon",
      name: "hidden",
      person: "shortens",
    });
  });
});

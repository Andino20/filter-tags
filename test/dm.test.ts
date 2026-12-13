import { describe, expect, it } from "vitest";
import { defaultOptions, isHiddenPage, noteIsHidden, stripDmSections } from "../src/dm";

const strip = (src: string, opts = {}) =>
  stripDmSections(src, { ...defaultOptions, ...opts }, "test.md");
const md = (...lines: string[]) => lines.join("\n");

describe("stripDmSections: callouts", () => {
  it("removes a [!dm] callout and keeps the text around it", () => {
    const out = strip(
      md("Before", "", "> [!dm] Secret", "> SPOILER line", "> more SPOILER", "", "After"),
    );
    expect(out).not.toContain("SPOILER");
    expect(out).not.toContain("Secret");
    expect(out).toContain("Before");
    expect(out).toContain("After");
  });

  it("handles foldable callouts, case and callouts without a title", () => {
    for (const head of ["> [!dm]-", "> [!DM]+ Folded", ">[!Dm]", "  > [!dm] x"]) {
      expect(strip(md("a", head, "> SPOILER", "", "b"))).toBe(md("a", "", "b"));
    }
  });

  it("does not match other callout types", () => {
    const src = md("> [!dmg] Damage", "> 2d6", "", "> [!note] Hi");
    expect(strip(src)).toBe(src);
  });

  it("keeps blank `>` lines inside the callout hidden", () => {
    expect(strip(md("> [!dm]", "> SPOILER", ">", "> SPOILER 2", "", "after"))).toBe(
      md("", "after"),
    );
  });

  it("hides lazy continuation lines of the callout's paragraph", () => {
    const out = strip(md("> [!dm] t", "> SPOILER", "LAZY SPOILER", "", "after"));
    expect(out).not.toContain("SPOILER");
    expect(out).toContain("after");
  });

  it("stops at a new block after the callout without a blank line", () => {
    expect(strip(md("> [!dm]", "> SPOILER", "## Next", "text"))).toBe(md("## Next", "text"));
  });

  it("removes a nested dm callout but keeps its parent callout", () => {
    const out = strip(
      md("> [!info] Public", "> visible", "> > [!dm] Hidden", "> > SPOILER", ">", "> also visible"),
    );
    expect(out).not.toContain("SPOILER");
    expect(out).toContain("> [!info] Public");
    expect(out).toContain("> visible");
    expect(out).toContain("> also visible");
  });

  it("supports custom callout types", () => {
    expect(strip(md("> [!secret] x", "> SPOILER"), { calloutTypes: ["secret"] })).not.toContain(
      "SPOILER",
    );
  });
});

describe("stripDmSections: headings", () => {
  it("hides a #dm heading section up to the next heading of the same level", () => {
    const out = strip(
      md(
        "# Title",
        "## Public",
        "ok",
        "## Secrets #dm",
        "SPOILER",
        "### Deeper",
        "SPOILER 2",
        "## Next",
        "visible",
      ),
    );
    expect(out).toBe(md("# Title", "## Public", "ok", "", "## Next", "visible"));
  });

  it("stops at a higher-level heading and runs to the end of the file otherwise", () => {
    expect(strip(md("### A #dm", "SPOILER", "# Top", "x"))).toBe(md("# Top", "x"));
    expect(strip(md("x", "## A #dm", "SPOILER", "## B #DM", "SPOILER"))).toBe(md("x", ""));
  });

  it("accepts the tag anywhere in the heading and nested tags", () => {
    expect(strip(md("## #dm The plan", "SPOILER", "## n"))).toBe(md("## n"));
    expect(strip(md("## Plan #dm/arc1", "SPOILER", "## n"))).toBe(md("## n"));
  });

  it("does not match similar tags", () => {
    const src = md("## Damage #dmg", "x", "## Notes #dm-notes", "y", "## Name#dm", "z");
    expect(strip(src)).toBe(src);
  });

  it("ignores headings inside code fences", () => {
    const src = md("```md", "## Example #dm", "```", "visible");
    expect(strip(src)).toBe(src);
  });

  it("does not end the section at a heading-like line in a code fence", () => {
    const out = strip(
      md("## S #dm", "```", "## not a heading", "SPOILER", "```", "SPOILER", "## n"),
    );
    expect(out).toBe(md("## n"));
  });
});

describe("stripDmSections: markers", () => {
  it("removes everything between the markers", () => {
    const out = strip(
      md("a", "<!-- dm-start -->", "SPOILER", "", "## SPOILER heading", "<!-- dm-end -->", "b"),
    );
    expect(out).toBe(md("a", "", "b"));
  });

  it("supports nesting, spacing and case", () => {
    const out = strip(
      md(
        "a",
        "<!--dm-start-->",
        "SPOILER",
        "<!-- DM-START -->",
        "SPOILER",
        "<!--  dm-end  -->",
        "SPOILER",
        "<!-- dm-end -->",
        "b",
      ),
    );
    expect(out).toBe(md("a", "", "b"));
  });

  it("ignores markers in code fences", () => {
    const src = md("~~~", "<!-- dm-start -->", "~~~", "visible");
    expect(strip(src)).toBe(src);
  });

  it("throws on an unclosed marker, or hides the rest when told to", () => {
    expect(() => strip(md("a", "<!-- dm-start -->", "SPOILER"))).toThrow(/test\.md:2/);
    expect(strip(md("a", "<!-- dm-start -->", "SPOILER"), { failOnUnclosedMarker: false })).toBe(
      md("a", ""),
    );
  });

  it("keeps a heading tag found inside markers hiding after the end marker", () => {
    const out = strip(md("<!-- dm-start -->", "## S #dm", "<!-- dm-end -->", "SPOILER", "## n"));
    expect(out).toBe(md("## n"));
  });
});

describe("stripDmSections: general", () => {
  it("returns a note without DM content unchanged", () => {
    const src = "---\r\ntitle: x\r\n---\r\n# Hi\r\n\r\n> [!note]\r\n> text\r\n";
    expect(strip(src)).toBe(src);
  });

  it("leaves frontmatter alone and keeps CRLF line endings", () => {
    const out = strip("---\r\ntags: [npc]\r\n---\r\nA\r\n> [!dm]\r\n> SPOILER\r\n\r\nB\r\n");
    expect(out).toBe("---\r\ntags: [npc]\r\n---\r\nA\r\n\r\nB\r\n");
  });
});

describe("isHiddenPage", () => {
  const opts = { tag: "dm" };
  it.each([
    [{ tags: ["dm"] }, true],
    [{ tags: ["NPC", "DM"] }, true],
    [{ tags: "dm" }, true],
    [{ tags: "npc, dm" }, true],
    [{ tags: ["#dm"] }, true],
    [{ tags: ["dm/secret"] }, true],
    [{ tag: "dm" }, true],
    [{ tags: ["dmg", "dm-notes", "npc"] }, false],
    [{}, false],
    [undefined, false],
  ])("%j -> %s", (fm, expected) => {
    expect(isHiddenPage(fm, opts)).toBe(expected);
  });
});

describe("noteIsHidden", () => {
  it("reads frontmatter tags and inline tags outside DM sections and code", () => {
    expect(noteIsHidden("---\ntags: [dm]\n---\nx", defaultOptions)).toBe(true);
    expect(noteIsHidden("Body with #dm tag.", defaultOptions)).toBe(true);
    expect(noteIsHidden("## Hidden #dm\nx", defaultOptions)).toBe(false);
    expect(noteIsHidden("`#dm` and\n```\n#dm\n```", defaultOptions)).toBe(false);
    expect(noteIsHidden("---\ntags: [npc]\n---\nx", defaultOptions)).toBe(false);
  });
});

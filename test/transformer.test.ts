import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { unified } from "unified";
import { VFile } from "vfile";
import type { Element, Root } from "hast";
import { DmContentTransformer } from "../src/transformer";
import { resetHiddenSlugCache } from "../src/dm";
import { assertFilePath, assertFullSlug, createCtx } from "./helpers";

const vault = fs.mkdtempSync(path.join(os.tmpdir(), "dm-filter-"));
const write = (fp: string, src: string) => {
  fs.mkdirSync(path.dirname(path.join(vault, fp)), { recursive: true });
  fs.writeFileSync(path.join(vault, fp), src);
};
write("Secret Cult.md", "---\ntags: [dm]\naliases: [The Cult]\n---\nSPOILER");
write("npcs/Villain.md", "---\ntags:\n  - npc\n  - dm/arc1\n---\nSPOILER");
write("Town.md", "---\ntags: [location]\n---\nPublic");
afterAll(() => fs.rmSync(vault, { recursive: true, force: true }));

const ctx = createCtx({
  argv: { directory: vault },
  allFiles: ["Secret Cult.md", "npcs/Villain.md", "Town.md"].map(assertFilePath),
  allSlugs: ["secret-cult", "npcs/villain", "town", "the-cult"].map(assertFullSlug),
});
(ctx as typeof ctx & { aliases: Record<string, string> }).aliases = { "the-cult": "secret-cult" };

const a = (slug: string, text: string): Element => ({
  type: "element",
  tagName: "a",
  properties: { href: `./${slug}`, className: ["internal"], dataSlug: slug },
  children: [{ type: "text", value: text }],
});
const p = (...children: Element["children"]): Element => ({
  type: "element",
  tagName: "p",
  properties: {},
  children,
});
const embed = (slug: string): Element => ({
  type: "element",
  tagName: "div",
  properties: { className: ["transclude", "internal-embed"], dataUrl: slug },
  children: [a(slug, `Transclude of ${slug}`)],
});

const run = async (tree: Root, links: string[], opts = {}) => {
  const plugins = DmContentTransformer(opts).htmlPlugins?.(ctx) ?? [];
  const file = new VFile("");
  file.data = { slug: assertFullSlug("town"), links } as VFile["data"];
  const out = (await unified().use(plugins).run(tree, file)) as Root;
  return { tree: out, file };
};

const html = (node: Root | Element): string =>
  node.children
    .map((c) =>
      c.type === "text"
        ? c.value
        : c.type === "element"
          ? `<${c.tagName}>${html(c)}</${c.tagName}>`
          : "",
    )
    .join("");

describe("DmContentTransformer html stage", () => {
  beforeEach(() => resetHiddenSlugCache());

  it("turns links to hidden pages into text and keeps others", async () => {
    const tree: Root = {
      type: "root",
      children: [
        p(
          { type: "text", value: "See " },
          a("secret-cult", "Secret Cult"),
          { type: "text", value: " near " },
          a("town", "Town"),
        ),
      ],
    };
    const { tree: out } = await run(tree, []);
    expect(html(out)).toBe("<p>See Secret Cult near <a>Town</a></p>");
  });

  it("unlinks links to hidden pages in subfolders, by alias and with anchors resolved to the page", async () => {
    const tree: Root = { type: "root", children: [p(a("npcs/villain", "V"), a("the-cult", "C"))] };
    const { tree: out } = await run(tree, []);
    expect(html(out)).toBe("<p>VC</p>");
  });

  it("removes embeds of hidden pages", async () => {
    const tree: Root = { type: "root", children: [embed("secret-cult"), embed("town")] };
    const { tree: out } = await run(tree, []);
    expect(out.children).toHaveLength(1);
    expect(html(out)).toContain("Transclude of town");
  });

  it("scrubs hidden pages from file.data.links", async () => {
    const { file } = await run({ type: "root", children: [] }, [
      "secret-cult",
      "npcs/villain",
      "town",
      "the-cult",
    ]);
    expect(file.data.links).toEqual(["town"]);
  });

  it("keeps links but still scrubs file.data.links with unlinkHiddenPages: false", async () => {
    const tree: Root = { type: "root", children: [p(a("secret-cult", "Secret Cult"))] };
    const { tree: out, file } = await run(tree, ["secret-cult"], { unlinkHiddenPages: false });
    expect(html(out)).toBe("<p><a>Secret Cult</a></p>");
    expect(file.data.links).toEqual([]);
  });
});

describe("DmContentTransformer text stage", () => {
  it("strips DM sections in textTransform", () => {
    const out = DmContentTransformer().textTransform?.(ctx, "a\n> [!dm]\n> SPOILER\n\nb") ?? "";
    expect(out).not.toContain("SPOILER");
  });
});

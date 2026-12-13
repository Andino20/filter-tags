import type { PluggableList, Plugin } from "unified";
import type { Element, ElementContent, Root, RootContent } from "hast";
import type { VFile } from "vfile";
import type { BuildCtx, FullSlug, QuartzTransformerPlugin } from "@quartz-community/types";
import { simplifySlug } from "@quartz-community/utils";
import { computeHiddenSlugs, resolveOptions, stripDmSections } from "./dm";
import type { DmFilterOptions } from "./types";

const classesOf = (node: Element): string[] => {
  const c: unknown = node.properties?.className;
  return Array.isArray(c) ? c.map(String) : typeof c === "string" ? c.split(/\s+/) : [];
};

/** The full slug a link element points at, as the built-in links step recorded it. */
const linkTarget = (node: Element): string | undefined => {
  const slug = node.properties?.dataSlug ?? node.properties?.["data-slug"];
  return typeof slug === "string" ? slug : undefined;
};

const isHiddenTarget = (hidden: Set<string>, target: string | undefined): boolean => {
  if (target === undefined) return false;
  return hidden.has(target) || hidden.has(simplifySlug(target as FullSlug));
};

/** Whether an element is an embed (`![[note]]`) of a hidden page. */
const isHiddenEmbed = (node: Element, hidden: Set<string>): boolean => {
  if (!classesOf(node).includes("transclude")) return false;
  const url = node.properties?.dataUrl ?? node.properties?.["data-url"];
  if (typeof url === "string" && isHiddenTarget(hidden, url)) return true;
  let found = false;
  const walk = (n: ElementContent) => {
    if (found || n.type !== "element") return;
    if (n.tagName === "a" && isHiddenTarget(hidden, linkTarget(n))) found = true;
    n.children.forEach(walk);
  };
  node.children.forEach(walk);
  return found;
};

/**
 * Rehype plugin, run after Quartz's built-in links step (order 60): drops links to hidden pages
 * from `file.data.links` (backlinks, graph, content index) and, if `unlink`, turns links to them
 * into plain text and removes embeds of them.
 */
export const rehypeUnlinkHiddenPages =
  (ctx: BuildCtx, opts: DmFilterOptions): Plugin<[], Root> =>
  () =>
  (tree: Root, file: VFile) => {
    const hidden = computeHiddenSlugs(ctx, opts);
    if (hidden.size === 0) return;

    const links = file.data.links;
    if (Array.isArray(links)) {
      file.data.links = links.filter((l) => !isHiddenTarget(hidden, l));
    }
    if (!opts.unlinkHiddenPages) return;

    const rewrite = (children: (RootContent | ElementContent)[]): ElementContent[] => {
      const out: ElementContent[] = [];
      for (const child of children) {
        if (child.type !== "element") {
          if (child.type !== "doctype") out.push(child as ElementContent);
          continue;
        }
        if (isHiddenEmbed(child, hidden)) continue;
        child.children = rewrite(child.children);
        if (child.tagName === "a" && isHiddenTarget(hidden, linkTarget(child))) {
          out.push(...child.children);
        } else {
          out.push(child);
        }
      }
      return out;
    };
    tree.children = rewrite(tree.children) as RootContent[];
  };

/**
 * Removes DM-only sections from every note (before Markdown is parsed, so nothing in them reaches
 * links, backlinks, tags, search or the table of contents), and unlinks links to DM-only pages.
 */
export const DmContentTransformer: QuartzTransformerPlugin<Partial<DmFilterOptions>> = (
  userOptions?: Partial<DmFilterOptions>,
) => {
  const opts = resolveOptions(userOptions);
  return {
    name: "DmContentTransformer",
    textTransform(_ctx: BuildCtx, src: string) {
      return stripDmSections(src, opts);
    },
    htmlPlugins(ctx: BuildCtx): PluggableList {
      return [rehypeUnlinkHiddenPages(ctx, opts)];
    },
  };
};

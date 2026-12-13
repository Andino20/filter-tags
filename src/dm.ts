import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type { BuildCtx, FilePath, FullSlug } from "@quartz-community/types";
import { simplifySlug, slugifyFilePath } from "@quartz-community/utils";
import type { DmFilterOptions } from "./types";

export const defaultOptions: DmFilterOptions = {
  tag: "dm",
  calloutTypes: ["dm"],
  startMarker: "dm-start",
  endMarker: "dm-end",
  unlinkHiddenPages: true,
  failOnUnclosedMarker: true,
};

export const resolveOptions = (userOptions?: Partial<DmFilterOptions>): DmFilterOptions => ({
  ...defaultOptions,
  ...userOptions,
});

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeTag = (tag: string) => tag.trim().replace(/^#/, "").toLowerCase();

const tagMatches = (candidate: string, tag: string) => {
  const t = normalizeTag(candidate);
  const wanted = normalizeTag(tag);
  return t === wanted || t.startsWith(`${wanted}/`);
};

const toTagList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  if (typeof value === "string") return value.split(/[,\s]+/).filter(Boolean);
  return [];
};

/** Whether a page's frontmatter marks it as DM-only (its `tags`/`tag` contain the DM tag). */
export const isHiddenPage = (frontmatter: unknown, opts: Pick<DmFilterOptions, "tag">): boolean => {
  if (!frontmatter || typeof frontmatter !== "object") return false;
  const fm = frontmatter as Record<string, unknown>;
  return [...toTagList(fm.tags), ...toTagList(fm.tag)].some((t) => tagMatches(t, opts.tag));
};

// ---------------------------------------------------------------------------------------------
// Section stripping
// ---------------------------------------------------------------------------------------------

const FRONTMATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
/** A line (after its `>` prefixes) that starts a new block, so it can't continue a paragraph. */
const BLOCK_START =
  /^[ \t]{0,3}(?:#{1,6}(?:[ \t]|$)|`{3,}|~{3,}|[-*+][ \t]|\d{1,9}[.)][ \t]|<!--|(?:[-*_][ \t]*){3,}$)/;
const FENCE = /^(?:[ \t]*>)*[ \t]{0,3}(`{3,}|~{3,})/;
const HEADING = /^[ \t]{0,3}(#{1,6})(?:[ \t]+(.*))?$/;

/** Number of blockquote levels (`>`) a line starts with. */
const quoteDepth = (line: string): number => {
  const prefix = /^(?:[ \t]*>)*/.exec(line)?.[0] ?? "";
  return (prefix.match(/>/g) ?? []).length;
};

const quotePrefix = (depth: number) => (depth > 0 ? ">".repeat(depth) : "");

export class UnclosedDmMarkerError extends Error {
  constructor(filePath: string | undefined, marker: string, line: number) {
    super(
      `[dm-filter] ${filePath ?? "<unknown file>"}:${line}: "<!-- ${marker} -->" has no matching end marker. ` +
        `Add the end marker, or set failOnUnclosedMarker: false to hide the rest of the note.`,
    );
    this.name = "UnclosedDmMarkerError";
  }
}

/**
 * Removes DM-only sections from a note's Markdown source:
 *
 * - callouts of a DM type (`> [!dm] Title`, also foldable `[!dm]-` / `[!dm]+`),
 * - a heading containing the DM tag (`## Secrets #dm`) and everything below it up to the next
 *   heading of the same or a higher level,
 * - everything between `<!-- dm-start -->` and `<!-- dm-end -->` (may be nested).
 *
 * Markers inside fenced code blocks are ignored. Frontmatter is left as it is. A note without
 * DM sections is returned unchanged.
 */
export const stripDmSections = (
  src: string,
  opts: Omit<DmFilterOptions, "unlinkHiddenPages">,
  filePath?: string,
): string => {
  const fmMatch = FRONTMATTER.exec(src);
  const head = fmMatch ? fmMatch[0] : "";
  const body = src.slice(head.length);
  const headLines = head === "" ? 0 : head.split(/\r?\n/).length - 1;

  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const lines = body.split(/\r?\n/);

  const callout = new RegExp(
    `^((?:[ \\t]*>)+)[ \\t]*\\[!(?:${opts.calloutTypes.map(escapeRegExp).join("|")})\\][+-]?(?:[ \\t]|$)`,
    "i",
  );
  const headingTag = new RegExp(`(?:^|\\s)#${escapeRegExp(opts.tag)}(?:/[^\\s#]*)?(?=\\s|$)`, "i");
  const marker = (name: string) =>
    new RegExp(`^(?:[ \\t]*>)*[ \\t]*<!--\\s*${escapeRegExp(name)}\\s*-->[ \\t]*$`, "i");
  const startMarker = marker(opts.startMarker);
  const endMarker = marker(opts.endMarker);

  const out: string[] = [];
  let changed = false;
  let fence: { char: string; len: number } | null = null;
  let markerStack: number[] = []; // line numbers of open start markers
  let headingLevel: number | null = null;
  let calloutDepth: number | null = null;
  let calloutLastBlank = false;
  let droppingRun = false;

  const drop = (separatorDepth: number) => {
    changed = true;
    if (droppingRun) return;
    droppingRun = true;
    // keep the content on either side of the removed block apart (and inside its blockquote)
    const sep = quotePrefix(separatorDepth);
    const prev = out[out.length - 1];
    if (prev !== undefined && prev.trim() !== sep) out.push(sep);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const depth = quoteDepth(line);

    // fenced code: nothing inside is a marker, but it is hidden with its surroundings
    const fenceMatch = FENCE.exec(line);
    let isFenceLine = false;
    if (fence) {
      if (fenceMatch?.[1] && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.len) {
        fence = null;
      }
      isFenceLine = true;
    } else if (fenceMatch?.[1]) {
      fence = { char: fenceMatch[1][0] ?? "`", len: fenceMatch[1].length };
      isFenceLine = true;
    }

    // ends of hidden regions
    const rest = line.replace(/^(?:[ \t]*>)*/, "");
    if (calloutDepth !== null && depth < calloutDepth) {
      // a lazy continuation line (no `>`) still belongs to the callout's last paragraph
      const lazy =
        !calloutLastBlank && !isFenceLine && rest.trim() !== "" && !BLOCK_START.test(rest);
      if (!lazy) calloutDepth = null;
    }
    const heading = isFenceLine ? null : HEADING.exec(line);
    const level = heading?.[1]?.length;
    if (headingLevel !== null && level !== undefined && level <= headingLevel) {
      headingLevel = null;
    }

    // markers and starts of hidden regions
    let isMarker = false;
    if (!isFenceLine) {
      if (startMarker.test(line)) {
        markerStack.push(headLines + i + 1);
        isMarker = true;
      } else if (endMarker.test(line)) {
        markerStack.pop();
        isMarker = true;
      }
    }
    if (!isFenceLine && !isMarker && calloutDepth === null) {
      const c = callout.exec(line);
      if (c) calloutDepth = quoteDepth(c[1] ?? "");
    }
    if (calloutDepth !== null) calloutLastBlank = rest.trim() === "";
    if (level !== undefined && headingLevel === null && headingTag.test(heading?.[2] ?? "")) {
      headingLevel = level;
    }

    const hidden =
      isMarker || markerStack.length > 0 || headingLevel !== null || calloutDepth !== null;
    if (hidden) {
      const sepDepth = calloutDepth !== null ? calloutDepth - 1 : isMarker ? depth : 0;
      drop(Math.min(sepDepth, depth));
    } else {
      // a blank line right after a removed block would double the separator
      const wasDropping = droppingRun;
      droppingRun = false;
      if (wasDropping && line.trim() === quotePrefix(depth) && out[out.length - 1] === line)
        continue;
      out.push(line);
    }
  }

  if (markerStack.length > 0) {
    if (opts.failOnUnclosedMarker) {
      throw new UnclosedDmMarkerError(filePath, opts.startMarker, markerStack[0] ?? 0);
    }
    markerStack = [];
  }

  if (!changed) return src;
  return head + out.join(eol);
};

// ---------------------------------------------------------------------------------------------
// Hidden pages across the vault
// ---------------------------------------------------------------------------------------------

/** Whether a note's body (with DM sections removed) carries the DM tag inline (`#dm`). */
const hasInlineTag = (body: string, tag: string): boolean => {
  const re = new RegExp(`(?:^|\\s)#${escapeRegExp(tag)}(?:/[^\\s#]*)?(?=[\\s.,;:!?)]|$)`, "i");
  let inFence = false;
  for (const line of body.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (re.test(line.replace(/`[^`]*`/g, ""))) return true;
  }
  return false;
};

/** Reads a note and tells whether Quartz will treat it as tagged with the DM tag. */
export const noteIsHidden = (src: string, opts: DmFilterOptions, filePath?: string): boolean => {
  const fmMatch = FRONTMATTER.exec(src);
  if (fmMatch) {
    try {
      if (isHiddenPage(parseYaml(fmMatch[1] ?? ""), opts)) return true;
    } catch {
      // invalid YAML: Quartz reports it; treat the frontmatter as carrying no tags
    }
  }
  let body = src.slice(fmMatch ? fmMatch[0].length : 0);
  try {
    body = stripDmSections(body, { ...opts, failOnUnclosedMarker: false }, filePath);
  } catch {
    // never thrown with failOnUnclosedMarker: false
  }
  return hasInlineTag(body, opts.tag);
};

let hiddenCache: { key: string; slugs: Set<string> } | null = null;

/**
 * The slugs of all hidden pages (and their aliases), as full and as simple slugs. Read from the
 * vault on disk once per build, since a transformer only ever sees its own note.
 */
export const computeHiddenSlugs = (ctx: BuildCtx, opts: DmFilterOptions): Set<string> => {
  const key = `${ctx.buildId}\u0000${ctx.allFiles.length}\u0000${opts.tag}`;
  if (hiddenCache?.key === key) return hiddenCache.slugs;

  const slugs = new Set<string>();
  const add = (slug: string) => {
    slugs.add(slug);
    slugs.add(simplifySlug(slug as FullSlug));
  };
  const hiddenPages = new Set<string>();
  for (const fp of ctx.allFiles) {
    if (!fp.endsWith(".md")) continue;
    let src: string;
    try {
      src = fs.readFileSync(path.join(ctx.argv.directory, fp), "utf8");
    } catch {
      continue;
    }
    if (!noteIsHidden(src, opts, fp)) continue;
    const slug = slugifyFilePath(fp as FilePath);
    hiddenPages.add(slug);
    add(slug);
  }
  // aliases of hidden pages: Quartz maps alias slug -> page slug
  const aliases = (ctx as BuildCtx & { aliases?: Record<string, string> }).aliases ?? {};
  for (const [alias, page] of Object.entries(aliases)) {
    if (hiddenPages.has(page)) add(alias);
  }

  hiddenCache = { key, slugs };
  return slugs;
};

/** For tests: forget the cached hidden slugs. */
export const resetHiddenSlugCache = () => {
  hiddenCache = null;
};

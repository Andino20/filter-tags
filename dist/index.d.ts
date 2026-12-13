import { Plugin } from 'unified';
import { Root } from 'hast';
import { QuartzTransformerPlugin, BuildCtx, QuartzFilterPlugin } from '@quartz-community/types';
export { QuartzFilterPlugin, QuartzTransformerPlugin } from '@quartz-community/types';
import { DmFilterOptions } from './types.js';

/**
 * Rehype plugin, run after Quartz's built-in links step (order 60): drops links to hidden pages
 * from `file.data.links` (backlinks, graph, content index) and, if `unlink`, turns links to them
 * into plain text and removes embeds of them.
 */
declare const rehypeUnlinkHiddenPages: (ctx: BuildCtx, opts: DmFilterOptions) => Plugin<[], Root>;
/**
 * Removes DM-only sections from every note (before Markdown is parsed, so nothing in them reaches
 * links, backlinks, tags, search or the table of contents), and unlinks links to DM-only pages.
 */
declare const DmContentTransformer: QuartzTransformerPlugin<Partial<DmFilterOptions>>;

/**
 * Leaves DM-only pages (frontmatter `tags` containing the DM tag) out of the site: no page, and
 * nothing in search, the graph, the explorer, backlinks, tag pages, RSS or the sitemap.
 */
declare const DmPageFilter: QuartzFilterPlugin<Partial<DmFilterOptions>>;

declare const defaultOptions: DmFilterOptions;
/** Whether a page's frontmatter marks it as DM-only (its `tags`/`tag` contain the DM tag). */
declare const isHiddenPage: (frontmatter: unknown, opts: Pick<DmFilterOptions, "tag">) => boolean;
declare class UnclosedDmMarkerError extends Error {
    constructor(filePath: string | undefined, marker: string, line: number);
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
declare const stripDmSections: (src: string, opts: Omit<DmFilterOptions, "unlinkHiddenPages">, filePath?: string) => string;

export { DmContentTransformer, DmFilterOptions, DmPageFilter, UnclosedDmMarkerError, defaultOptions, isHiddenPage, rehypeUnlinkHiddenPages, stripDmSections };

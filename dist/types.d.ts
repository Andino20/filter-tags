export { BuildCtx, ProcessedContent, QuartzFilterPlugin, QuartzFilterPluginInstance, QuartzPluginData, QuartzTransformerPlugin, QuartzTransformerPluginInstance } from '@quartz-community/types';

/** Options shared by `DmContentTransformer` and `DmPageFilter`. Pass the same values to both. */
interface DmFilterOptions {
    /**
     * The tag that marks DM-only content (without `#`, case-insensitive). A page whose frontmatter
     * `tags` contain it (or a nested tag below it, like `dm/secret`) is not published; a heading
     * containing `#<tag>` hides its whole section. Default `"dm"`.
     */
    tag: string;
    /** Callout types whose callouts are removed, e.g. `> [!dm] Secret`. Default `["dm"]`. */
    calloutTypes: string[];
    /** Name of the start marker: `<!-- dm-start -->`. Default `"dm-start"`. */
    startMarker: string;
    /** Name of the end marker: `<!-- dm-end -->`. Default `"dm-end"`. */
    endMarker: string;
    /**
     * Turn links and embeds that point at hidden pages into plain text (embeds are removed).
     * Links to hidden pages are always left out of backlinks, the graph and the search index.
     * Default `true`.
     */
    unlinkHiddenPages: boolean;
    /**
     * Fail the build when a start marker has no matching end marker, instead of hiding the rest of
     * the note. Default `true`.
     */
    failOnUnclosedMarker: boolean;
}

export type { DmFilterOptions };

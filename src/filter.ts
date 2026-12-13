import type { QuartzFilterPlugin, ProcessedContent, BuildCtx } from "@quartz-community/types";
import { isHiddenPage, resolveOptions } from "./dm";
import type { DmFilterOptions } from "./types";

/**
 * Leaves DM-only pages (frontmatter `tags` containing the DM tag) out of the site: no page, and
 * nothing in search, the graph, the explorer, backlinks, tag pages, RSS or the sitemap.
 */
export const DmPageFilter: QuartzFilterPlugin<Partial<DmFilterOptions>> = (
  userOptions?: Partial<DmFilterOptions>,
) => {
  const opts = resolveOptions(userOptions);
  return {
    name: "DmPageFilter",
    shouldPublish(_ctx: BuildCtx, [, vfile]: ProcessedContent) {
      return !isHiddenPage(vfile.data?.frontmatter, opts);
    },
  };
};

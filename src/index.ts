export { DmContentTransformer, rehypeUnlinkHiddenPages } from "./transformer";
export { DmPageFilter } from "./filter";
export { stripDmSections, isHiddenPage, defaultOptions, UnclosedDmMarkerError } from "./dm";

export type { DmFilterOptions } from "./types";

// Re-export shared types from @quartz-community/types
export type { QuartzTransformerPlugin, QuartzFilterPlugin } from "@quartz-community/types";

import { describe, expect, it } from "vitest";
import { DmPageFilter } from "../src/filter";
import { createCtx, createProcessedContent } from "./helpers";

describe("DmPageFilter", () => {
  const ctx = createCtx();

  it("removes pages tagged dm", () => {
    const content = createProcessedContent({
      frontmatter: { title: "Villain", tags: ["npc", "dm"] },
    });
    expect(DmPageFilter().shouldPublish(ctx, content)).toBe(false);
  });

  it("publishes other pages", () => {
    const content = createProcessedContent({ frontmatter: { title: "Town", tags: ["location"] } });
    expect(DmPageFilter().shouldPublish(ctx, content)).toBe(true);
    expect(DmPageFilter().shouldPublish(ctx, createProcessedContent({}))).toBe(true);
  });

  it("uses the configured tag", () => {
    const content = createProcessedContent({ frontmatter: { title: "x", tags: ["gm-only"] } });
    expect(DmPageFilter({ tag: "gm-only" }).shouldPublish(ctx, content)).toBe(false);
    expect(DmPageFilter().shouldPublish(ctx, content)).toBe(true);
  });
});

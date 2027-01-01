import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withTempDir } from "#testing/tempDir.js";
import { DIAGRAMS, renderAll, staleFiles } from "../../scripts/build-diagrams.mjs";

describe("build-diagrams", () => {
  it("renders every diagram in both themes, with a title and no external requests", async () => {
    const files = await renderAll();

    expect([...files.keys()].sort()).toEqual(
      Object.keys(DIAGRAMS)
        .flatMap((name) => [`diagram-${name}-dark.svg`, `diagram-${name}-light.svg`])
        .sort(),
    );
    for (const svg of files.values()) {
      expect(svg).toMatch(/<title id="title">[^<]+<\/title>/);
      expect(svg).not.toMatch(/(?:href|src)="http|url\(http/);
    }
  });

  it("reports missing and changed files as stale", async () => {
    await withTempDir(async (dir) => {
      await writeFile(path.join(dir, "same.svg"), "new");
      await writeFile(path.join(dir, "changed.svg"), "old");
      const files = new Map(["same.svg", "changed.svg", "missing.svg"].map((f) => [f, "new"]));

      expect(staleFiles(files, dir)).toEqual(["changed.svg", "missing.svg"]);
    });
  });
});

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withTempDir } from "#testing/tempDir.js";
import { BUNDLE_FILES, stageBundle } from "../../scripts/build-mcpb.mjs";

async function writeText(root: string, file: string, text = file): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), text);
}

async function fakePackageRoot(root: string, { built = true } = {}): Promise<void> {
  for (const file of ["package.json", "package-lock.json", "README.md", "LICENSE"]) {
    await writeText(root, file);
  }
  if (built) {
    await writeText(root, "dist/index.js");
    await writeText(root, "dist/cli.js");
  }
  await writeText(root, "mcpb/manifest.json", '{"name":"domeneshop-mcp"}');
  await writeText(root, "mcpb/icon.png");
  await writeText(root, "src/index.ts");
}

describe("stageBundle", () => {
  it("copies only the bundle files, the manifest and the icon into a fresh staging directory", async () => {
    await withTempDir(async (root) => {
      await fakePackageRoot(root);
      const staging = path.join(root, "mcpb", "build");
      await writeText(staging, "left-over-from-last-build");

      stageBundle(root, staging);

      expect((await readdir(staging)).sort()).toEqual(
        [...BUNDLE_FILES, "icon.png", "manifest.json"].sort(),
      );
      expect((await readdir(path.join(staging, "dist"))).sort()).toEqual(["cli.js", "index.js"]);
      expect(await readFile(path.join(staging, "manifest.json"), "utf8")).toBe(
        '{"name":"domeneshop-mcp"}',
      );
    });
  });

  it("refuses to stage before the server is built", async () => {
    await withTempDir(async (root) => {
      await fakePackageRoot(root, { built: false });
      const staging = path.join(root, "mcpb", "build");

      expect(() => stageBundle(root, staging)).toThrow("run `npm run build` first");
      await expect(readdir(staging)).rejects.toThrow("ENOENT");
    });
  });
});

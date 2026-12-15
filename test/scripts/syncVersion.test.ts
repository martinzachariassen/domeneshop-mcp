import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withTempDir } from "#testing/tempDir.js";
import { syncVersion } from "../../scripts/sync-version.mjs";

async function writeJson(dir: string, file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await writeFile(path.join(dir, file), JSON.stringify(value));
}

async function readText(dir: string, file: string): Promise<string> {
  return readFile(path.join(dir, file), "utf8");
}

describe("syncVersion", () => {
  it("copies the package version into server.json and the bundle manifest", async () => {
    await withTempDir(async (dir) => {
      await writeJson(dir, "package.json", { name: "domeneshop-mcp", version: "9.8.7" });
      await writeJson(dir, "server.json", {
        name: "io.github.example/domeneshop-mcp",
        version: "1.0.0",
        packages: [
          { registryType: "npm", version: "1.0.0" },
          { registryType: "mcpb", version: "1.0.0" },
        ],
      });
      await writeJson(dir, "mcpb/manifest.json", { name: "domeneshop-mcp", version: "1.0.0" });

      expect(syncVersion(dir)).toBe("9.8.7");

      expect(JSON.parse(await readText(dir, "server.json"))).toEqual({
        name: "io.github.example/domeneshop-mcp",
        version: "9.8.7",
        packages: [
          { registryType: "npm", version: "9.8.7" },
          { registryType: "mcpb", version: "9.8.7" },
        ],
      });
      expect(await readText(dir, "mcpb/manifest.json")).toBe(
        '{\n  "name": "domeneshop-mcp",\n  "version": "9.8.7"\n}\n',
      );
    });
  });

  it("throws when the bundle manifest is missing", async () => {
    await withTempDir(async (dir) => {
      await writeJson(dir, "package.json", { version: "9.8.7" });
      await writeJson(dir, "server.json", { version: "1.0.0", packages: [] });

      expect(() => syncVersion(dir)).toThrow("manifest.json");
    });
  });
});

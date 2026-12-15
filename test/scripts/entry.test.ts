import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const scriptsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");

describe("scripts run as commands", () => {
  it("exits 2 with usage when openapi.mjs gets no mode", async () => {
    const run = promisify(execFile)(process.execPath, [path.join(scriptsDir, "openapi.mjs")]);
    await expect(run).rejects.toMatchObject({
      code: 2,
      stderr: "usage: openapi.mjs --check | --update\n",
    });
  });
});

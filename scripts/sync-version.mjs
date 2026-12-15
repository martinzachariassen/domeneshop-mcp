#!/usr/bin/env node
/**
 * Copies the version from package.json into server.json (MCP Registry) and
 * mcpb/manifest.json (Claude Desktop bundle). Runs after `changeset version`
 * via `npm run version`; test/distribution.test.ts fails if they drift.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** @param {string} file */
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
/**
 * @param {string} file
 * @param {unknown} value
 */
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/**
 * @param {string} dir the package root
 * @returns {string} the version written
 */
export function syncVersion(dir) {
  const { version } = readJson(path.join(dir, "package.json"));

  const serverFile = path.join(dir, "server.json");
  const server = readJson(serverFile);
  server.version = version;
  for (const pkg of server.packages) {
    pkg.version = version;
  }
  writeJson(serverFile, server);

  const manifestFile = path.join(dir, "mcpb", "manifest.json");
  const manifest = readJson(manifestFile);
  manifest.version = version;
  writeJson(manifestFile, manifest);

  return version;
}

if (import.meta.main) {
  const version = syncVersion(process.cwd());
  console.log(`server.json and mcpb/manifest.json set to ${version}`);
}

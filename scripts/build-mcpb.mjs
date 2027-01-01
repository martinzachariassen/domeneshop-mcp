#!/usr/bin/env node
/**
 * Builds domeneshop-mcp-<version>.mcpb, a one-click install bundle for Claude
 * Desktop. Run `npm run build` first. The bundle contains the compiled server,
 * its production dependencies, mcpb/manifest.json and the icon.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

export const BUNDLE_FILES = ["package.json", "package-lock.json", "README.md", "LICENSE", "dist"];

/**
 * Copies what the bundle needs from root into a fresh staging directory.
 * @param {string} root
 * @param {string} staging
 */
export function stageBundle(root, staging) {
  if (!existsSync(path.join(root, "dist", "index.js"))) {
    throw new Error("dist/index.js is missing; run `npm run build` first.");
  }
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  for (const file of BUNDLE_FILES) {
    cpSync(path.join(root, file), path.join(staging, file), { recursive: true });
  }
  for (const file of ["manifest.json", "icon.png"]) {
    cpSync(path.join(root, "mcpb", file), path.join(staging, file));
  }
}

/**
 * Runs the npm that started this script through Node, because Windows cannot
 * start npm.cmd without a shell.
 * @param {string[]} args
 * @param {string} cwd
 */
function npm(args, cwd) {
  const cli = process.env["npm_execpath"];
  if (!cli) {
    throw new Error("Run this with `npm run mcpb:build`.");
  }
  execFileSync(process.execPath, [cli, ...args], { cwd, stdio: "inherit" });
}

if (import.meta.main) {
  const root = process.cwd();
  const staging = path.join(root, "mcpb", "build");
  const { version } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const output = path.join(root, `domeneshop-mcp-${version}.mcpb`);

  try {
    stageBundle(root, staging);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const skipHuskyPrepareHook = "--ignore-scripts";
  npm(["ci", "--omit=dev", skipHuskyPrepareHook, "--no-audit", "--no-fund"], staging);
  npm(["exec", "--yes", "--", "@anthropic-ai/mcpb@2.1.2", "pack", staging, output], root);

  console.log(`Built ${path.relative(root, output)}`);
}

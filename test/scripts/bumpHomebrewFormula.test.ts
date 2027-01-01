import { execFile } from "node:child_process";
import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { withTempDir } from "#testing/tempDir.js";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = path.join(repoRoot, "scripts", "bump-homebrew-formula.sh");
const PR_URL = "https://github.com/example/tap/pull/7";
const MERGE = `pr merge --repo example/tap --auto --squash ${PR_URL}`;

const formula = (version: string): string =>
  `class DomeneshopMcp < Formula\n  url "https://registry.npmjs.org/domeneshop-mcp/-/domeneshop-mcp-${version}.tgz"\n  sha256 "old"\nend\n`;

interface Tap {
  formulaVersion?: string;
  openPr?: string;
  openPrIsFromFork?: boolean;
  autoMergeEnabled?: boolean;
}

/** Runs the script with stand-ins for `gh` and `curl`, and returns the `gh` calls it made. */
async function bump({
  formulaVersion = "1.0.0",
  openPr = "",
  openPrIsFromFork = false,
  autoMergeEnabled = false,
}: Tap) {
  return withTempDir(async (dir) => {
    const log = path.join(dir, "calls");
    await writeFile(log, "");
    const content = Buffer.from(formula(formulaVersion)).toString("base64");
    const prs = openPr ? [{ url: openPr, isCrossRepository: openPrIsFromFork }] : [];
    const commands = {
      gh: `#!/usr/bin/env bash
echo "$*" >> "${log}"
case "$*" in
  *"--jq .content") echo "${content}" ;;
  "pr list"*) echo '${JSON.stringify(prs)}' | jq -r "\${@: -1}" ;;
  "pr view"*) echo "${String(autoMergeEnabled)}" ;;
  "pr create"*) echo "${PR_URL}" ;;
  *) echo sha ;;
esac
`,
      curl: "#!/usr/bin/env bash\nprintf tarball\n",
    };
    for (const [name, source] of Object.entries(commands)) {
      await writeFile(path.join(dir, name), source);
      await chmod(path.join(dir, name), 0o755);
    }
    await promisify(execFile)("bash", [script], {
      cwd: repoRoot,
      env: {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env["PATH"] ?? ""}`,
        GH_TOKEN: "token",
        TAP_REPO: "example/tap",
        VERSION: "2.0.0",
      },
    });
    return (await readFile(log, "utf8")).trim().split("\n");
  });
}

describe.skipIf(process.platform === "win32")("bump-homebrew-formula.sh", () => {
  it("opens a pull request with the new url and checksum, and enables auto-merge", async () => {
    const calls = await bump({});

    const put = calls.find((call) => call.startsWith("api -X PUT")) ?? "";
    const written = Buffer.from(/content=(\S+)/.exec(put)?.[1] ?? "", "base64").toString();
    expect(written).toContain("domeneshop-mcp-2.0.0.tgz");
    expect(written).toMatch(/sha256 "[0-9a-f]{64}"/);
    expect(calls.at(-1)).toBe(MERGE);
  });

  it("finishes a run that stopped before auto-merge was enabled", async () => {
    const calls = await bump({ openPr: PR_URL });

    expect(calls).toContain(MERGE);
    expect(calls.some((call) => call.startsWith("pr create"))).toBe(false);
  });

  it("leaves an open pull request alone when auto-merge is already on", async () => {
    const calls = await bump({ openPr: PR_URL, autoMergeEnabled: true });

    expect(calls).not.toContain(MERGE);
  });

  it("ignores a pull request from a fork that uses the same branch name", async () => {
    const forkPr = "https://github.com/example/tap/pull/6";
    const calls = await bump({ openPr: forkPr, openPrIsFromFork: true });

    expect(calls.some((call) => call.startsWith("pr create"))).toBe(true);
    expect(calls.filter((call) => call.startsWith("pr merge"))).toEqual([MERGE]);
  });

  it("does nothing when the formula is already on the version", async () => {
    await expect(bump({ formulaVersion: "2.0.0" })).resolves.toHaveLength(1);
  });
});

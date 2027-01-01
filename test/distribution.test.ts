import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ENV_HELP } from "../src/config.js";
import { listToolsByName, withHarness } from "./support/mcpHarness.js";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(repoRoot, file), "utf8"));

const pkg = readJson("package.json") as { name: string; version: string; mcpName: string };
const server = readJson("server.json") as {
  name: string;
  version: string;
  icons: { src: string; sizes: string[] }[];
  packages: { identifier: string; version: string; environmentVariables: { name: string }[] }[];
};
const manifest = readJson("mcpb/manifest.json") as {
  version: string;
  icon: string;
  tools: { name: string }[];
};

const readText = (file: string): string => readFileSync(path.join(repoRoot, file), "utf8");

/** The text from a `## ` heading up to the next one. */
function docSection(file: string, heading: string): string {
  const [, section] = readText(file).split(`\n${heading}\n`);
  return section?.split("\n## ")[0] ?? "";
}

describe("MCP Registry and Claude Desktop bundle metadata", () => {
  it("uses the package.json version everywhere", () => {
    expect(server.version).toBe(pkg.version);
    expect(manifest.version).toBe(pkg.version);
    for (const entry of server.packages) {
      expect(entry.version).toBe(pkg.version);
    }
  });

  it("names the server the same in server.json and package.json mcpName", () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(server.packages[0]?.identifier).toBe(pkg.name);
  });

  it("points at an icon that exists, as a square PNG of the declared size", () => {
    const [icon] = server.icons;
    const file = icon?.src.split("/domeneshop-mcp/main/")[1] ?? "";
    expect(file).toBe(`mcpb/${manifest.icon}`);
    const png = readFileSync(path.join(repoRoot, file));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(icon?.sizes).toEqual([`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`]);
  });

  it("documents every environment variable the CLI reads", () => {
    const documented = server.packages[0]?.environmentVariables.map((env) => env.name) ?? [];
    const read = [...ENV_HELP.matchAll(/^\s+(DOMENESHOP_\w+)/gm)].map((match) => match[1]);
    expect(documented.sort()).toEqual(read.sort());
  });

  it("documents every environment variable the CLI reads in docs/reference.md", () => {
    const section = docSection("docs/reference.md", "## Settings");
    const documented = [...section.matchAll(/^\| `(DOMENESHOP_\w+)` \|/gm)].map((m) => m[1]);
    const read = [...ENV_HELP.matchAll(/^\s+(DOMENESHOP_\w+)/gm)].map((match) => match[1]);
    expect(documented.length).toBeGreaterThan(0);
    expect(documented.sort()).toEqual(read.sort());
  });

  it("lists exactly the tools the server registers in the bundle manifest", async () => {
    await withHarness(
      (_req, res) => res.end(),
      async (harness) => {
        const tools = await listToolsByName(harness.client);
        expect(manifest.tools.map((tool) => tool.name).sort()).toEqual([...tools.keys()].sort());
      },
    );
  });
});

describe("docs/reference.md", () => {
  it("lists every tool with the access its annotations declare", async () => {
    const rows = [
      ...docSection("docs/reference.md", "## Tools").matchAll(
        /^\| [^|]*\| `(\w+)` \| ([\w-]+) \|/gm,
      ),
    ];
    const documented = Object.fromEntries(rows.map(([, name, access]) => [name, access]));
    await withHarness(
      (_req, res) => res.end(),
      async (harness) => {
        const tools = [...(await listToolsByName(harness.client)).values()];
        expect(Object.keys(documented).sort()).toEqual(tools.map(({ name }) => name).sort());
        for (const { name, annotations } of tools) {
          const expected = annotations?.readOnlyHint
            ? ["Read-only"]
            : annotations?.destructiveHint
              ? ["Overwrites", "Deletes"]
              : ["Adds"];
          expect(expected, name).toContain(documented[name]);
        }
        const readOnlyCount = tools.filter((tool) => tool.annotations?.readOnlyHint).length;
        expect(readText("docs/reference.md")).toContain(
          `There are ${tools.length} tools: ${readOnlyCount} that only read, and ${tools.length - readOnlyCount} that`,
        );
      },
    );
  });
});

describe("links between the documents", () => {
  const REPO_URL =
    /^https:\/\/(?:github\.com\/martinzachariassen\/domeneshop-mcp\/blob|raw\.githubusercontent\.com\/martinzachariassen\/domeneshop-mcp)\/main\//;
  const files = [
    "README.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    ".changeset/README.md",
    ".github/pull_request_template.md",
    ...readdirSync(path.join(repoRoot, "docs")).map((name) => `docs/${name}`),
  ];

  /** GitHub's heading anchors, for the plain headings used here. */
  const anchors = (file: string): string[] =>
    [...readText(file).matchAll(/^#+ (.+)$/gm)].map(([, heading = ""]) =>
      heading
        .toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu, "")
        .replaceAll(" ", "-"),
    );

  const linksIn = (file: string): string[] =>
    [...readText(file).matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map(
      (match) => match[1] ?? match[2] ?? "",
    );

  it.each(files)("resolve in %s", (file) => {
    for (const link of linksIn(file)) {
      const inRepo = REPO_URL.test(link);
      if (/^https?:/.test(link) && !inRepo) {
        continue;
      }
      const [target = "", anchor] = link.replace(REPO_URL, "").split("#");
      const resolved = target === "" ? file : path.join(inRepo ? "." : path.dirname(file), target);
      expect(existsSync(path.join(repoRoot, resolved)), `${link} in ${file}`).toBe(true);
      if (anchor !== undefined) {
        expect(anchors(resolved), `${link} in ${file}`).toContain(anchor);
      }
    }
  });

  it("are absolute in the README, which npm shows without the other files", () => {
    expect(linksIn("README.md").filter((link) => !link.startsWith("https://"))).toEqual([]);
  });
});

describe("diagrams in the documentation", () => {
  const files = ["README.md", "CONTRIBUTING.md", "SECURITY.md"].concat(
    readdirSync(path.join(repoRoot, "docs")).map((name) => `docs/${name}`),
  );
  const mermaidIn = (file: string): string[] =>
    [...readText(file).matchAll(/```mermaid\n([\s\S]+?)```/g)].map(([, source = ""]) => source);

  it.each(files)("describe every diagram in %s in words", (file) => {
    for (const source of mermaidIn(file)) {
      expect(source).toMatch(/^ {2}accTitle: \S/m);
      expect(source).toMatch(/^ {2}accDescr: \S/m);
    }
    for (const [image] of readText(file).matchAll(/<img [^>]+>/g)) {
      expect(image).toMatch(/ alt="[^"]+"/);
    }
  });

  it("use no Mermaid in the README, which npm shows as plain code", () => {
    expect(mermaidIn("README.md")).toEqual([]);
  });

  it("show each generated SVG somewhere, in both themes", () => {
    const text = files.map(readText).join("\n");
    const svgs = readdirSync(path.join(repoRoot, ".github", "assets")).filter((name) =>
      name.startsWith("diagram-"),
    );
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(text).toContain(`/${svg}"`);
    }
  });
});

describe("server configs the documentation hands out", () => {
  const readme = readFileSync(path.join(repoRoot, "README.md"), "utf8");
  const links = (prefix: string): URL[] =>
    [...readme.matchAll(/https:\/\/[^\s"')]+/g)]
      .map((match) => match[0])
      .filter((href) => href.startsWith(prefix))
      .map((href) => new URL(href));

  type ServerConfig = { command: string; args: string[]; env: Record<string, string> };
  const expectServerConfig = (config: ServerConfig): void => {
    expect(config.command).toBe("npx");
    expect(config.args).toEqual(["-y", pkg.name]);
    expect(Object.keys(config.env).sort()).toEqual([
      "DOMENESHOP_API_SECRET",
      "DOMENESHOP_API_TOKEN",
    ]);
  };

  it("encodes a valid config in every Cursor link", () => {
    const cursor = links("https://cursor.com/en/install-mcp");
    expect(cursor.length).toBeGreaterThan(0);
    for (const url of cursor) {
      expect(url.searchParams.get("name")).toBe("domeneshop");
      const encoded = url.searchParams.get("config") ?? "";
      expectServerConfig(
        JSON.parse(Buffer.from(encoded, "base64").toString("utf8")) as ServerConfig,
      );
    }
  });

  it("shows a valid Copilot config for VS Code in docs/clients.md", () => {
    const json = /```json\n([\s\S]+?)```/.exec(docSection("docs/clients.md", "## VS Code"))?.[1];
    const { mcpServers } = JSON.parse(json ?? "{}") as {
      mcpServers: Record<string, ServerConfig & { type: string; tools: string[] }>;
    };
    const config = mcpServers["domeneshop"];
    expect(config).toMatchObject({ type: "stdio", tools: ["*"] });
    expectServerConfig(config as ServerConfig);
  });
});

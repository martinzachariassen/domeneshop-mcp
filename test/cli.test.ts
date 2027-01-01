import { readFileSync } from "node:fs";
import { Client, type VersionNegotiationMode } from "@modelcontextprotocol/client";
import { InMemoryTransport, type McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { describe, expect, it, vi } from "vitest";
import { neverRespond, sendJson, withTestServer } from "#testing/testServer.js";
import { type CliIO, formatRequest, run, USAGE } from "../src/cli.js";
import { VERSION } from "../src/version.js";

const CREDENTIALS = { DOMENESHOP_API_TOKEN: "token", DOMENESHOP_API_SECRET: "secret" };

function fakeIO(overrides: Partial<CliIO> = {}) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const signals = new Map<string, (signal: NodeJS.Signals) => void>();
  const factories: (() => McpServer)[] = [];
  const close = vi.fn(() => Promise.resolve());
  const io: CliIO = {
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    serve: (createServer) => {
      factories.push(createServer);
      return { close };
    },
    onSignal: (signal, handler) => signals.set(signal, handler),
    exit: vi.fn(),
    ...overrides,
  };
  return { io, stdout, stderr, signals, factories, close };
}

/** Runs the CLI against a fake API that has no domains and lists them once through MCP. */
function listDomainsThroughCli(env: Record<string, string>) {
  return withTestServer(
    (_req, res) => sendJson(res, 200, []),
    async (apiServer) => {
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const { io, stderr } = fakeIO({
        serve: (createServer) => serveStdio(createServer, { transport: serverTransport }),
        apiBaseUrl: apiServer.baseUrl,
      });
      const client = new Client({ name: "cli-test", version: "1.0.0" });
      try {
        await run([], env, io);
        await client.connect(clientTransport);
        const result = await client.callTool({ name: "list_domains", arguments: {} });
        expect(result.isError).toBeFalsy();
        expect(apiServer.requests).toHaveLength(1);
        return stderr;
      } finally {
        await client.close();
      }
    },
  );
}

describe("run", () => {
  it.each(["--help", "-h"])("prints usage for %s", async (flag) => {
    const { io, stdout } = fakeIO();
    await expect(run([flag], {}, io)).resolves.toBe(0);
    expect(stdout).toEqual([USAGE]);
  });

  it("documents every environment variable the config reads in the usage text", () => {
    const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
    const read = [...config.matchAll(/"(DOMENESHOP_[A-Z_]+)"/g)].map((m) => m[1] ?? "");
    expect(read.length).toBeGreaterThan(5);
    for (const name of new Set(read)) {
      expect(USAGE).toContain(name);
    }
  });

  it.each(["--version", "-v", "-version"])("prints the version for %s", async (flag) => {
    const { io, stdout } = fakeIO();
    await expect(run([flag], {}, io)).resolves.toBe(0);
    expect(stdout).toEqual([`domeneshop-mcp ${VERSION}`]);
  });

  it("rejects an unknown argument with exit code 2", async () => {
    const { io, stderr } = fakeIO();
    await expect(run(["--nope"], {}, io)).resolves.toBe(2);
    expect(stderr.join("\n")).toContain('unknown argument "--nope"');
  });

  it("exits 1 with the message on invalid configuration", async () => {
    const { io, stderr, factories } = fakeIO();
    await expect(run([], {}, io)).resolves.toBe(1);
    expect(stderr.join("\n")).toContain("DOMENESHOP_API_TOKEN and DOMENESHOP_API_SECRET");
    expect(factories).toHaveLength(0);
  });

  it("exits 1 when a tool filter names an unknown tool", async () => {
    const { io, stderr } = fakeIO();
    await expect(run([], { ...CREDENTIALS, DOMENESHOP_TOOLS: "nope" }, io)).resolves.toBe(1);
    expect(stderr.join("\n")).toContain("DOMENESHOP_TOOLS names unknown tool(s): nope");
    expect(stderr.join("\n")).not.toContain("    at ");
  });

  it("prints no stack for an unknown tool name in debug mode", async () => {
    const { io, stderr } = fakeIO();
    const env = { ...CREDENTIALS, DOMENESHOP_DISABLED_TOOLS: "nope", DOMENESHOP_DEBUG: "1" };
    await expect(run([], env, io)).resolves.toBe(1);
    expect(stderr.join("\n")).not.toContain("    at ");
  });

  it("never prints a stack for a configuration error, even in debug mode", async () => {
    const { io, stderr } = fakeIO();
    await expect(run([], { DOMENESHOP_DEBUG: "1" }, io)).resolves.toBe(1);
    expect(stderr).toHaveLength(1);
  });

  it("prints the stack of an unexpected error in debug mode", async () => {
    const { io, stderr } = fakeIO({
      serve: () => {
        throw new Error("transport broke");
      },
    });
    await expect(run([], { ...CREDENTIALS, DOMENESHOP_DEBUG: "1" }, io)).resolves.toBe(1);
    expect(stderr.join("\n")).toContain("domeneshop-mcp: transport broke");
    expect(stderr.join("\n")).toContain("    at ");
  });

  it("reports a non-Error failure as text", async () => {
    const { io, stderr } = fakeIO({
      serve: () => {
        throw "plain string";
      },
    });
    await expect(run([], CREDENTIALS, io)).resolves.toBe(1);
    expect(stderr).toEqual(["domeneshop-mcp: plain string"]);
  });

  it("starts quietly when debug is off", async () => {
    const { io, stderr, factories } = fakeIO();
    await expect(run([], CREDENTIALS, io)).resolves.toBeUndefined();
    expect(factories).toHaveLength(1);
    expect(stderr).toEqual([]);
  });

  it("logs each warning from the tool filters once, however many servers are built", async () => {
    const { io, stderr, factories } = fakeIO();
    await run(
      [],
      { ...CREDENTIALS, DOMENESHOP_READ_ONLY: "1", DOMENESHOP_TOOLS: "delete_forward" },
      io,
    );
    const atStartup = [...stderr];
    expect(atStartup.join("\n")).toContain("warning: delete_forward is listed in DOMENESHOP_TOOLS");

    factories[0]?.();
    factories[0]?.();
    expect(stderr).toEqual(atStartup);
  });

  it("serves only read-only tools in read-only mode", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const { io, stderr } = fakeIO({
      serve: (createServer) => serveStdio(createServer, { transport: serverTransport }),
    });
    const client = new Client({ name: "cli-test", version: "1.0.0" });
    try {
      const env = {
        ...CREDENTIALS,
        DOMENESHOP_READ_ONLY: "true",
        DOMENESHOP_DEBUG: "true",
        DOMENESHOP_TIMEOUT_MS: "5000",
      };
      await expect(run([], env, io)).resolves.toBeUndefined();
      await client.connect(clientTransport);

      const { tools } = await client.listTools();
      expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
      expect(stderr.join("\n")).toContain("connected over stdio (read-only)");
    } finally {
      await client.close();
    }
  });

  it("logs every API request to stderr in debug mode", async () => {
    const stderr = await listDomainsThroughCli({ ...CREDENTIALS, DOMENESHOP_DEBUG: "1" });
    expect(stderr).toContainEqual(
      expect.stringMatching(/^domeneshop-mcp: GET \/domains -> 200 in \d+ ms$/),
    );
  });

  it("logs nothing about API requests when debug is off", async () => {
    const stderr = await listDomainsThroughCli(CREDENTIALS);
    expect(stderr).toEqual([]);
  });

  it("shuts down once on SIGINT or SIGTERM, logging in debug mode", async () => {
    const { io, stderr, signals } = fakeIO();
    await run([], { ...CREDENTIALS, DOMENESHOP_DEBUG: "1" }, io);
    expect([...signals.keys()].sort()).toEqual(["SIGINT", "SIGTERM"]);

    signals.get("SIGTERM")?.("SIGTERM");
    signals.get("SIGINT")?.("SIGINT");
    await vi.waitFor(() => expect(io.exit).toHaveBeenCalledWith(0));
    expect(io.exit).toHaveBeenCalledTimes(1);
    expect(stderr.join("\n")).toContain("received SIGTERM, shutting down");
    expect(stderr.join("\n")).not.toContain("received SIGINT");
  });

  it("shuts down without logging when debug is off", async () => {
    const { io, stderr, signals } = fakeIO();
    await run([], CREDENTIALS, io);
    signals.get("SIGINT")?.("SIGINT");
    await vi.waitFor(() => expect(io.exit).toHaveBeenCalledWith(0));
    expect(stderr).toEqual([]);
  });

  it("exits 1 when closing the server fails", async () => {
    const { io, signals, close } = fakeIO();
    close.mockRejectedValue(new Error("close failed"));
    await run([], CREDENTIALS, io);
    signals.get("SIGTERM")?.("SIGTERM");
    await vi.waitFor(() => expect(io.exit).toHaveBeenCalledWith(1));
  });
});

describe.each<[string, VersionNegotiationMode, string]>([
  ["an older client", "legacy", "2025-11-25"],
  ["a client that asks for the newest version", "auto", "2026-07-28"],
  ["a client that only accepts the newest version", { pin: "2026-07-28" }, "2026-07-28"],
])("serving %s", (_label, mode, version) => {
  async function withCliClient(
    apiBaseUrl: string,
    use: (client: Client) => Promise<void>,
  ): Promise<void> {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const { io } = fakeIO({
      serve: (createServer) => serveStdio(createServer, { transport: serverTransport }),
      apiBaseUrl,
    });
    const client = new Client(
      { name: "cli-test", version: "1.0.0" },
      { versionNegotiation: { mode } },
    );
    try {
      await run([], CREDENTIALS, io);
      await client.connect(clientTransport);
      await use(client);
    } finally {
      await client.close();
    }
  }

  it("negotiates the version, sends the instructions and runs a tool", async () => {
    await withTestServer(
      (_req, res) => sendJson(res, 200, [{ id: 1, domain: "example.no" }]),
      async (apiServer) => {
        await withCliClient(apiServer.baseUrl, async (client) => {
          expect(client.getNegotiatedProtocolVersion()).toBe(version);
          expect(client.getServerVersion()).toMatchObject({ name: "domeneshop-mcp" });
          expect(client.getInstructions()).toContain("Domeneshop");
          const result = await client.callTool({ name: "list_domains", arguments: {} });
          expect(result.structuredContent).toEqual({
            domains: [{ id: 1, domain: "example.no" }],
          });
        });
      },
    );
  });

  it("aborts the API request when the client cancels the call", async () => {
    let connectionClosed = false;
    await withTestServer(
      (req, res, body) => {
        res.on("close", () => {
          connectionClosed = true;
        });
        neverRespond(req, res, body);
      },
      async (apiServer) => {
        await withCliClient(apiServer.baseUrl, async (client) => {
          const controller = new AbortController();
          const call = client.callTool(
            { name: "list_domains", arguments: {} },
            { signal: controller.signal },
          );
          const outcome = expect(call).rejects.toThrow();
          await apiServer.received(1);
          controller.abort();
          await outcome;
          await vi.waitFor(() => expect(connectionClosed).toBe(true));
        });
      },
    );
  });
});

describe("formatRequest", () => {
  it.each([
    [{ status: 200, attempt: 1 }, "GET /domains -> 200 in 12 ms"],
    [{ status: undefined, attempt: 1 }, "GET /domains -> no response in 12 ms"],
    [{ status: 503, attempt: 3 }, "GET /domains -> 503 in 12 ms attempt 3"],
  ])("formats %j", (event, expected) => {
    expect(formatRequest({ method: "GET", path: "/domains", durationMs: 12, ...event })).toBe(
      expected,
    );
  });
});

import type { McpServer } from "@modelcontextprotocol/server";
import { ConfigError, ENV_HELP, isTruthy, loadConfig } from "./config.js";
import { DomeneshopClient, type RequestEvent } from "./domeneshop/index.js";
import { createServer, type ToolFilter } from "./mcp/index.js";
import { VERSION } from "./version.js";

export const USAGE = `domeneshop-mcp ${VERSION}
Lets an AI app manage your Domeneshop domains, DNS records, forwards and invoices.

Your AI app normally starts this program for you. To set that up, see
https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/clients.md

Usage: domeneshop-mcp [--help | --version]

Options:
  -h, --help     Show this help and exit
  -v, --version  Print the version and exit

${ENV_HELP}

Docs: https://github.com/martinzachariassen/domeneshop-mcp#readme`;

/** The process boundary, injected so the CLI can run in-process under test. */
export interface CliIO {
  /** stdout carries the MCP protocol, so only --help and --version write here. */
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** Calls the factory once a client connects, and again if it must start over with another protocol version. */
  serve: (createServer: () => McpServer) => { close: () => Promise<void> };
  onSignal: (signal: NodeJS.Signals, handler: (signal: NodeJS.Signals) => void) => void;
  exit: (code: number) => void;
  /** Points the client at a fake API under test; the bin never sets it, so users cannot. */
  apiBaseUrl?: string | undefined;
}

/**
 * Runs the CLI. Resolves with an exit code when it is done, or with
 * `undefined` once the server is connected and should keep running.
 */
export async function run(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  io: CliIO,
): Promise<number | undefined> {
  const log = (message: string): void => io.stderr(`domeneshop-mcp: ${message}`);
  try {
    return await start(argv, env, io, log);
  } catch (error) {
    log(error instanceof Error ? error.message : String(error));
    const expected = error instanceof ConfigError;
    if (!expected && isTruthy(env["DOMENESHOP_DEBUG"]) && error instanceof Error && error.stack) {
      io.stderr(error.stack);
    }
    return 1;
  }
}

async function start(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  io: CliIO,
  log: (message: string) => void,
): Promise<number | undefined> {
  if (argv.some((arg) => arg === "--help" || arg === "-h")) {
    io.stdout(USAGE);
    return 0;
  }
  if (argv.some((arg) => arg === "--version" || arg === "-version" || arg === "-v")) {
    io.stdout(`domeneshop-mcp ${VERSION}`);
    return 0;
  }
  if (argv.length > 0) {
    log(`unknown argument "${argv[0] ?? ""}". Run with --help for usage.`);
    return 2;
  }

  const config = loadConfig(env);

  const client = new DomeneshopClient(config.token, config.secret, {
    baseUrl: io.apiBaseUrl,
    timeoutMs: config.timeoutMs,
    onResponse: config.debug ? (event) => log(formatRequest(event)) : undefined,
  });
  const filter: ToolFilter = {
    readOnly: config.readOnly,
    tools: config.tools,
    disabledTools: config.disabledTools,
  };
  reportFilterProblems(client, filter, log);

  const connection = io.serve(() => createServer(client, filter));

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    if (config.debug) {
      log(`received ${signal}, shutting down`);
    }
    connection.close().then(
      () => io.exit(0),
      () => io.exit(1),
    );
  };
  io.onSignal("SIGINT", shutdown);
  io.onSignal("SIGTERM", shutdown);

  if (config.debug) {
    log(`v${VERSION} connected over stdio${config.readOnly ? " (read-only)" : ""}`);
  }
  return undefined;
}

/** Builds a server nobody connects to, so a bad filter stops the program and each warning is logged once. */
function reportFilterProblems(
  client: DomeneshopClient,
  filter: ToolFilter,
  log: (message: string) => void,
): void {
  createServer(client, { ...filter, onWarning: (message) => log(`warning: ${message}`) });
}

export function formatRequest(event: RequestEvent): string {
  const status = event.status === undefined ? "no response" : String(event.status);
  const attempt = event.attempt > 1 ? ` attempt ${String(event.attempt)}` : "";
  return `${event.method} ${event.path} -> ${status} in ${String(event.durationMs)} ms${attempt}`;
}

import type { ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { withHarness } from "#testing/mcpHarness.js";

const ARGS_BY_TOOL: Record<string, Record<string, unknown>> = {
  list_domains: {},
  get_domain: { domain_id: 42 },
  list_dns_records: { domain_id: 42 },
  find_dns_records: { type: "A" },
  get_dns_record: { domain_id: 42, record_id: 7 },
  create_dns_record: { domain_id: 42, host: "www", type: "A", data: "192.0.2.1" },
  update_dns_record: { domain_id: 42, record_id: 7, host: "www", type: "A", data: "192.0.2.1" },
  patch_dns_record: { domain_id: 42, record_id: 7, ttl: 3600 },
  upsert_dns_record: { domain_id: 42, host: "www", type: "A", data: "192.0.2.1" },
  delete_dns_record: { domain_id: 42, record_id: 7 },
  check_email_dns: { domain_id: 42 },
  list_forwards: { domain_id: 42 },
  get_forward: { domain_id: 42, host: "www" },
  create_forward: { domain_id: 42, host: "www", url: "https://example.com" },
  update_forward: { domain_id: 42, host: "www", url: "https://example.com", frame: false },
  delete_forward: { domain_id: 42, host: "www" },
  list_invoices: {},
  get_invoice: { invoice_id: 1 },
  update_dyndns: { hostname: "home.example.com" },
};

const ABORT_DEADLINE_MS = 5000;

describe("cancellation", () => {
  it("has a case for every tool", async () => {
    await withHarness(
      (_req, res) => {
        res.writeHead(500);
        res.end();
      },
      async (harness) => {
        const { tools } = await harness.client.listTools();
        expect(Object.keys(ARGS_BY_TOOL).sort()).toEqual(tools.map((tool) => tool.name).sort());
      },
    );
  });

  it.each(Object.entries(ARGS_BY_TOOL))(
    "%s aborts its API request when the MCP client cancels the call",
    async (name, args) => {
      let apiConnectionClosed: () => void = () => undefined;
      const closed = new Promise<"closed">((resolve) => {
        apiConnectionClosed = () => resolve("closed");
      });
      const holdOpenUntilClosed = (_req: unknown, res: ServerResponse): void => {
        res.on("close", apiConnectionClosed);
      };

      await withHarness(holdOpenUntilClosed, async (harness) => {
        const controller = new AbortController();
        const pending = harness.client.callTool(
          { name, arguments: args },
          { signal: controller.signal },
        );
        await harness.apiServer.received(1);
        controller.abort();

        await expect(pending).rejects.toThrow();
        const outcome = await Promise.race([
          closed,
          new Promise<"still open">((resolve) =>
            setTimeout(() => resolve("still open"), ABORT_DEADLINE_MS),
          ),
        ]);
        expect(outcome).toBe("closed");
        expect(harness.apiServer.requests).toHaveLength(1);
      });
    },
    ABORT_DEADLINE_MS * 2,
  );
});

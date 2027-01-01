import { describe, expect, it } from "vitest";
import { resultText, withHarness } from "#testing/mcpHarness.js";
import { type Handler, sendJson } from "#testing/testServer.js";

function zone(domain: Record<string, unknown>, records: unknown[]): Handler {
  return (req, res) => {
    sendJson(res, 200, req.url?.endsWith("/dns") ? records : { id: 42, ...domain });
  };
}

const CHECK = { name: "check_email_dns", arguments: { domain_id: 42 } };

describe("check_email_dns", () => {
  it("checks the stored records of the domain", async () => {
    const mx = { id: 1, host: "@", type: "MX", data: "mail.example.net", priority: "10" };
    await withHarness(
      zone({ domain: "example.no", nameservers: ["ns1.hyp.net"] }, [mx]),
      async (harness) => {
        const result = await harness.client.callTool(CHECK);

        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({
          domain: "example.no",
          dns_managed_here: true,
          nameservers: ["ns1.hyp.net"],
          checks: [
            { check: "mx", status: "pass", records: [{ id: 1, priority: 10 }] },
            { check: "spf", status: "warning", records: [] },
            { check: "dkim", status: "warning", records: [] },
            { check: "dmarc", status: "warning", records: [] },
          ],
        });
        expect(harness.apiServer.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
          "GET /domains/42",
          "GET /domains/42/dns",
        ]);
      },
    );
  });

  it("judges nothing when the DNS is managed elsewhere", async () => {
    await withHarness(
      zone({ domain: "example.no", nameservers: ["ns1.example.net"] }, []),
      async (harness) => {
        const result = await harness.client.callTool(CHECK);

        expect(result.structuredContent).toMatchObject({
          dns_managed_here: false,
          note: expect.stringContaining("Nothing was checked"),
          checks: [],
        });
        expect(harness.apiServer.requests).toHaveLength(1);
      },
    );
  });

  it("reports an API error", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 404, { code: "domain:not_found", help: "no such domain" });
      },
      async (harness) => {
        const result = await harness.client.callTool(CHECK);

        expect(result.isError).toBe(true);
        expect(resultText(result)).toContain("404");
      },
    );
  });
});

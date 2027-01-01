import { describe, expect, it } from "vitest";
import type { DNSRecord, Domain } from "#domeneshop/index.js";
import { resultText, withHarness } from "#testing/mcpHarness.js";
import { type Handler, neverRespond, sendJson } from "#testing/testServer.js";

const a = (id: number, host: string, data: string): DNSRecord => ({ id, host, type: "A", data });
const txt = (id: number, data: string): DNSRecord => ({ id, host: "@", type: "TXT", data });

const ZONES: Record<number, DNSRecord[]> = {
  1: [a(10, "www", "192.0.2.1"), txt(11, "v=spf1 include:_spf.Example.net ~all")],
  2: [a(20, "WWW", "198.51.100.1"), a(21, "api", "192.0.2.1")],
  3: [a(30, "www", "192.0.2.1")],
};
const DOMAINS: Domain[] = [
  { id: 1, domain: "one.no" },
  { id: 2, domain: "two.no", nameservers: ["ns1.hyp.net"] },
  { id: 3, domain: "three.no", services: { dns: false } },
];

function account({ broken = [] as number[], domains = DOMAINS } = {}): Handler {
  return (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/domains") {
      sendJson(res, 200, domains);
      return;
    }
    const id = Number(/^\/domains\/(\d+)\/dns$/.exec(url.pathname)?.[1]);
    if (broken.includes(id)) {
      sendJson(res, 500, { help: "zone is broken" });
      return;
    }
    const type = url.searchParams.get("type");
    sendJson(
      res,
      200,
      (ZONES[id] ?? []).filter((record) => type === null || record.type === type),
    );
  };
}

const find = (args: Record<string, unknown>) => ({ name: "find_dns_records", arguments: args });

describe("find_dns_records", () => {
  it.each<[string, Record<string, unknown>, number[]]>([
    ["an address, in every domain", { data: "192.0.2.1" }, [10, 21, 30]],
    ["part of a value in any case", { data: "_SPF.example.net" }, [11]],
    ["a host in any case", { host: "www" }, [10, 20, 30]],
    ["a type", { type: "TXT" }, [11]],
    ["all filters together", { data: "192.0.2.1", host: "www", type: "A" }, [10, 30]],
    ["nothing that matches", { data: "203.0.113.9" }, []],
    ["with an empty filter that is ignored", { data: "", host: " ", type: "TXT" }, [11]],
  ])("finds %s", async (_label, args, ids) => {
    await withHarness(account(), async (harness) => {
      const result = await harness.client.callTool(find(args));

      expect(result.isError, resultText(result)).not.toBe(true);
      const { records, ...rest } = result.structuredContent as { records: DNSRecord[] };
      expect(records.map((record) => record.id)).toEqual(ids);
      expect(rest).toEqual({ domains_searched: 3, failed: [] });
    });
  });

  it("says which domain a record belongs to and whether its DNS is in use", async () => {
    await withHarness(account(), async (harness) => {
      const result = await harness.client.callTool(find({ data: "192.0.2.1" }));

      expect(result.structuredContent).toMatchObject({
        records: [
          { domain_id: 1, domain: "one.no", dns_managed_here: true, id: 10 },
          { domain_id: 2, domain: "two.no", dns_managed_here: true, id: 21 },
          { domain_id: 3, domain: "three.no", dns_managed_here: false, id: 30 },
        ],
      });
    });
  });

  it("returns what it found and names the domains it could not read", async () => {
    await withHarness(account({ broken: [2] }), async (harness) => {
      const result = await harness.client.callTool(find({ data: "192.0.2.1" }));

      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        domains_searched: 2,
        records: [{ id: 10 }, { id: 30 }],
        failed: [{ domain_id: 2, domain: "two.no", error: expect.stringContaining("broken") }],
      });
    });
  });

  it("is an error when no domain could be read", async () => {
    await withHarness(account({ broken: [1, 2, 3] }), async (harness) => {
      const result = await harness.client.callTool(find({ type: "A" }));

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("zone is broken");
    });
  });

  it("finds nothing on an account without domains", async () => {
    await withHarness(account({ domains: [] }), async (harness) => {
      const result = await harness.client.callTool(find({ type: "A" }));

      expect(result.structuredContent).toEqual({ domains_searched: 0, records: [], failed: [] });
    });
  });

  it("reads at most four domains at a time", async () => {
    const domains = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, domain: `d${i}.no` }));
    let open = 0;
    let most = 0;
    await withHarness(
      (req, res) => {
        if (req.url === "/domains") {
          sendJson(res, 200, domains);
          return;
        }
        open++;
        most = Math.max(most, open);
        setTimeout(() => {
          open--;
          sendJson(res, 200, []);
        }, 10);
      },
      async (harness) => {
        const result = await harness.client.callTool(find({ type: "A" }));

        expect(result.structuredContent).toMatchObject({ domains_searched: 10 });
        expect(most).toBe(4);
      },
    );
  });

  it("stops asking for more domains when the call is cancelled", async () => {
    const domains = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, domain: `d${i}.no` }));
    await withHarness(
      (req, res, body) => {
        if (req.url === "/domains") {
          sendJson(res, 200, domains);
          return;
        }
        neverRespond(req, res, body);
      },
      async (harness) => {
        const controller = new AbortController();
        const call = harness.client.callTool(find({ type: "A" }), { signal: controller.signal });
        const outcome = expect(call).rejects.toThrow();
        await harness.apiServer.received(5);
        controller.abort();
        await outcome;
        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(harness.apiServer.requests).toHaveLength(5);
      },
    );
  });
});

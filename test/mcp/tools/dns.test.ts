import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import type { DNSRecord } from "#domeneshop/index.js";
import { resultText, withHarness } from "#testing/mcpHarness.js";
import { sendJson } from "#testing/testServer.js";

/**
 * A tiny in-memory DNS zone behind the test server, so patch/upsert can be
 * exercised through their full read-then-write sequence.
 */
/**
 * Like the live API, refuses a new host or type on an existing record with
 * 412, keeps the ttl when an update leaves it out, and returns text encoded twice.
 */
function fakeZone(initial: DNSRecord[], { ignoreHostCase = false } = {}) {
  const records = new Map(initial.map((r) => [r.id ?? 0, { ...r }]));
  let nextId = 100;
  const asReturned = (record: DNSRecord): DNSRecord => ({
    ...record,
    data: Buffer.from(record.data, "utf8").toString("latin1"),
  });
  const sameHost = (a: string, b: string): boolean =>
    ignoreHostCase ? a.toLowerCase() === b.toLowerCase() : a === b;

  const handler = (req: IncomingMessage, res: ServerResponse, body: string): void => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const match = /^\/domains\/42\/dns(?:\/(\d+))?$/.exec(url.pathname);
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }
    const id = match[1] ? Number(match[1]) : undefined;

    if (req.method === "GET" && id === undefined) {
      const host = url.searchParams.get("host");
      const type = url.searchParams.get("type");
      sendJson(
        res,
        200,
        [...records.values()]
          .filter(
            (r) => (host === null || sameHost(r.host, host)) && (type === null || r.type === type),
          )
          .map(asReturned),
      );
    } else if (req.method === "GET" && id !== undefined) {
      const record = records.get(id);
      if (record) {
        sendJson(res, 200, asReturned(record));
      } else {
        res.writeHead(404);
        res.end();
      }
    } else if (req.method === "PUT" && id !== undefined) {
      const sent = JSON.parse(body) as DNSRecord;
      const stored = records.get(id);
      if (sent.host !== stored?.host || sent.type !== stored.type) {
        sendJson(res, 412, { code: "record:illegalChange" });
        return;
      }
      records.set(id, { ttl: stored.ttl, ...sent, id });
      res.writeHead(204);
      res.end();
    } else if (req.method === "POST") {
      const newId = nextId++;
      records.set(newId, { ttl: 3600, ...(JSON.parse(body) as DNSRecord), id: newId });
      sendJson(res, 201, { id: newId });
    } else if (req.method === "DELETE" && id !== undefined) {
      const existed = records.delete(id);
      res.writeHead(existed ? 204 : 404);
      res.end();
    } else {
      res.writeHead(405);
      res.end();
    }
  };

  return { records, handler };
}

describe("dns record tools", () => {
  it("lists DNS records for a domain", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 200, [{ id: 1, host: "www", type: "A", data: "1.2.3.4" }]);
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "list_dns_records",
          arguments: { domain_id: 42 },
        });

        expect(result.isError).not.toBe(true);
        expect(resultText(result)).toContain("1.2.3.4");
        expect(harness.apiServer.requests[0]?.url).toBe("/domains/42/dns");
      },
    );
  });

  it("lists MX and SRV records whose numeric fields the API sends as strings", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 200, [
          { id: 1, host: "@", type: "MX", data: "mx.example.com", priority: "10" },
          {
            id: 2,
            host: "_sip._tcp",
            type: "SRV",
            data: "sip.example.com",
            priority: "10",
            weight: "100",
            port: "5060",
          },
        ]);
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "list_dns_records",
          arguments: { domain_id: 42 },
        });

        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toEqual({
          records: [
            { id: 1, host: "@", type: "MX", data: "mx.example.com", priority: 10 },
            {
              id: 2,
              host: "_sip._tcp",
              type: "SRV",
              data: "sip.example.com",
              priority: 10,
              weight: 100,
              port: 5060,
            },
          ],
        });
      },
    );
  });

  it("gets a single DNS record", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 200, { id: 7, host: "www", type: "A", data: "1.2.3.4" });
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "get_dns_record",
          arguments: { domain_id: 42, record_id: 7 },
        });

        expect(result.isError).not.toBe(true);
        expect(resultText(result)).toContain("1.2.3.4");
        expect(harness.apiServer.requests[0]?.url).toBe("/domains/42/dns/7");
      },
    );
  });

  it("updates a DNS record, sending every field and returning the old values", async () => {
    const old = { id: 7, host: "www", type: "A", data: "1.2.3.4", ttl: 600 };
    await withHarness(fakeZone([old]).handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "update_dns_record",
        arguments: {
          domain_id: 42,
          record_id: 7,
          host: "www",
          type: "A",
          data: "5.6.7.8",
          ttl: 120,
        },
      });

      expect(result.isError).not.toBe(true);
      expect(harness.apiServer.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
        "GET /domains/42/dns/7",
        "PUT /domains/42/dns/7",
        "GET /domains/42/dns/7",
      ]);
      const sent = { host: "www", type: "A", data: "5.6.7.8", ttl: 120 };
      expect(JSON.parse(harness.apiServer.requests[1]?.body ?? "{}")).toEqual(sent);
      expect(result.structuredContent).toEqual({ id: 7, ...sent, previous: old });
    });
  });

  it("returns the record that was sent when the read-back after a write fails", async () => {
    const zone = fakeZone([{ id: 7, host: "www", type: "A", data: "1.2.3.4" }]);
    let written = false;
    await withHarness(
      (req, res, body) => {
        if (written) {
          res.writeHead(500);
          res.end();
          return;
        }
        written = req.method === "PUT";
        zone.handler(req, res, body);
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "update_dns_record",
          arguments: { domain_id: 42, record_id: 7, host: "www", type: "A", data: "5.6.7.8" },
        });

        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toMatchObject({
          id: 7,
          data: "5.6.7.8",
          previous: { data: "1.2.3.4" },
        });
      },
    );
  });

  it("deletes a DNS record and returns it, so it can be created again", async () => {
    const old = { id: 7, host: "@", type: "MX", data: "mx.example.com", ttl: 600, priority: 10 };
    const zone = fakeZone([old]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "delete_dns_record",
        arguments: { domain_id: 42, record_id: 7 },
      });

      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toEqual({
        message: "DNS record 7 deleted from domain 42.",
        deleted: old,
      });
      expect(zone.records.size).toBe(0);
    });
  });

  it.each([
    ["update_dns_record", { record_id: 7, host: "www", type: "A", data: "5.6.7.8" }],
    ["delete_dns_record", { record_id: 7 }],
    ["create_dns_record", { host: "www", type: "A", data: "5.6.7.8" }],
  ])("%s changes nothing when the current records cannot be read", async (name, args) => {
    await withHarness(
      (_req, res) => {
        res.writeHead(500);
        res.end();
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name,
          arguments: { domain_id: 42, ...args },
        });

        expect(result.isError).toBe(true);
        expect(harness.apiServer.requests.map((r) => r.method)).toEqual(["GET"]);
      },
    );
  });

  it("accepts a null ttl from the API and does not send it back", async () => {
    const stored = { id: 7, host: "www", type: "A", data: "1.2.3.4", ttl: null };
    const zone = fakeZone([stored as unknown as DNSRecord]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, data: "5.6.7.8" },
      });

      expect(result.isError, resultText(result)).not.toBe(true);
      const put = harness.apiServer.requests.find((r) => r.method === "PUT");
      expect(JSON.parse(put?.body ?? "{}")).toEqual({ host: "www", type: "A", data: "5.6.7.8" });
    });
  });
});

describe("create_dns_record", () => {
  const MX = { host: "@", type: "MX", data: "mx.example.com", priority: 10 };
  const CAA = { host: "@", type: "CAA", data: "letsencrypt.org", flags: 0, tag: 0 };

  it.each<[string, DNSRecord, Record<string, unknown>]>([
    [
      "an A record with another ttl",
      { host: "www", type: "A", data: "192.0.2.1", ttl: 600 },
      { host: "WWW", type: "A", data: "192.0.2.1", ttl: 3600 },
    ],
    ["a hostname spelled differently", MX, { ...MX, data: "MX.example.com." }],
    ["a CAA tag in capitals", CAA, { ...CAA, tag: "ISSUE" }],
    [
      "an IPv6 address written out in full",
      { host: "www", type: "AAAA", data: "2001:db8::1" },
      { host: "www", type: "AAAA", data: "2001:0DB8:0:0:0:0:0:1" },
    ],
  ])("refuses a duplicate: %s", async (_label, stored, args) => {
    const handler = fakeZone([{ id: 5, ...stored }], { ignoreHostCase: true }).handler;
    await withHarness(handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "create_dns_record",
        arguments: { domain_id: 42, ...args },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("already exists (ID 5)");
      expect(harness.apiServer.requests.every((r) => r.method === "GET")).toBe(true);
    });
  });

  it.each<[string, DNSRecord, Record<string, unknown>]>([
    [
      "another address for the host",
      { host: "www", type: "A", data: "192.0.2.1" },
      { host: "www", type: "A", data: "192.0.2.2" },
    ],
    ["the same MX target with another priority", MX, { ...MX, priority: 20 }],
    [
      "a TXT value that differs only in case",
      { host: "@", type: "TXT", data: "token=abc" },
      { host: "@", type: "TXT", data: "token=ABC" },
    ],
    [
      "the same value on another host",
      { host: "www", type: "A", data: "192.0.2.1" },
      { host: "api", type: "A", data: "192.0.2.1" },
    ],
  ])("allows %s", async (_label, stored, args) => {
    const zone = fakeZone([{ id: 5, ...stored }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "create_dns_record",
        arguments: { domain_id: 42, ...args },
      });

      expect(result.isError, resultText(result)).not.toBe(true);
      expect(zone.records.size).toBe(2);
    });
  });
});

describe("undoing a change with the values a tool returned", () => {
  const stored: DNSRecord[] = [
    { id: 7, host: "www", type: "A", data: "192.0.2.1", ttl: 600 },
    { id: 7, host: "@", type: "TXT", data: "v=spf1 -all", ttl: 3600 },
    { id: 7, host: "@", type: "CAA", data: "letsencrypt.org", ttl: 3600, flags: 0, tag: 0 },
    {
      id: 7,
      host: "_sip._tcp",
      type: "SRV",
      data: "sip.example.com",
      ttl: 3600,
      priority: 1,
      weight: 2,
      port: 3,
    },
  ];

  it.each(stored)("recreates a deleted $type record", async (record) => {
    const zone = fakeZone([record]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "delete_dns_record",
        arguments: { domain_id: 42, record_id: 7 },
      });
      const { id: _id, ...deleted } = (result.structuredContent as { deleted: DNSRecord }).deleted;
      const restored = await harness.client.callTool({
        name: "create_dns_record",
        arguments: { domain_id: 42, ...deleted },
      });

      expect(restored.isError, resultText(restored)).not.toBe(true);
      expect([...zone.records.values()]).toEqual([{ ...record, id: 100 }]);
    });
  });

  it.each(stored)("puts an overwritten $type record back", async (record) => {
    const zone = fakeZone([record]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, ttl: 1200 },
      });
      expect(zone.records.get(7)).toMatchObject({ ttl: 1200 });
      const { id: _id, ...previous } = (result.structuredContent as { previous: DNSRecord })
        .previous;
      const restored = await harness.client.callTool({
        name: "update_dns_record",
        arguments: { domain_id: 42, record_id: 7, ...previous },
      });

      expect(restored.isError, resultText(restored)).not.toBe(true);
      expect(zone.records.get(7)).toEqual(record);
    });
  });
});

describe("parallel writes", () => {
  it("keeps both changes when two patches hit the same record", async () => {
    const zone = fakeZone([{ id: 7, host: "www", type: "A", data: "192.0.2.1", ttl: 3600 }]);
    await withHarness(zone.handler, async (harness) => {
      await Promise.all(
        [{ ttl: 600 }, { data: "192.0.2.2" }].map((change) =>
          harness.client.callTool({
            name: "patch_dns_record",
            arguments: { domain_id: 42, record_id: 7, ...change },
          }),
        ),
      );

      expect(zone.records.get(7)).toMatchObject({ ttl: 600, data: "192.0.2.2" });
    });
  });

  it.each(["upsert_dns_record", "create_dns_record"])(
    "%s creates one record when called twice at once",
    async (name) => {
      const zone = fakeZone([]);
      await withHarness(zone.handler, async (harness) => {
        const call = {
          name,
          arguments: { domain_id: 42, host: "www", type: "A", data: "192.0.2.1" },
        };
        await Promise.all([harness.client.callTool(call), harness.client.callTool(call)]);

        expect(zone.records.size).toBe(1);
      });
    },
  );
});

describe("text with Norwegian letters", () => {
  const stored = { id: 7, host: "www", type: "TXT", data: "blåbær 10 €", ttl: 3600 };
  const args = { domain_id: 42, host: "www", type: "TXT", data: stored.data };

  it.each([
    ["patch_dns_record", { domain_id: 42, record_id: 7, ttl: 600 }],
    ["upsert_dns_record", { ...args, ttl: 600 }],
  ])("%s keeps the text when only the ttl changes", async (name, change) => {
    const zone = fakeZone([stored]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({ name, arguments: change });

      expect(result.isError, resultText(result)).not.toBe(true);
      expect(zone.records.get(7)).toEqual({ ...stored, ttl: 600 });
      expect(result.structuredContent).toMatchObject({ previous: { data: stored.data } });
    });
  });

  it("recognizes a record that already exists", async () => {
    await withHarness(fakeZone([stored]).handler, async (harness) => {
      const result = await harness.client.callTool({ name: "create_dns_record", arguments: args });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("already exists");
    });
  });
});

describe("changing the host or type of a record", () => {
  const stored: DNSRecord = { id: 7, host: "www", type: "A", data: "192.0.2.1", ttl: 600 };
  const complete = { host: "www", type: "A", data: "192.0.2.1" };

  it.each([
    ["update_dns_record", { ...complete, host: "api" }, "host (www to api)"],
    [
      "update_dns_record",
      { ...complete, type: "CNAME", data: "a.example.net" },
      "type (A to CNAME)",
    ],
    ["patch_dns_record", { host: "api" }, "host (www to api)"],
    ["patch_dns_record", { type: "MX" }, "type (A to MX)"],
    [
      "patch_dns_record",
      { host: "api", type: "AAAA", data: "2001:db8::1" },
      "host (www to api) and type (A to AAAA)",
    ],
  ])("%s refuses %j without writing", async (name, change, described) => {
    const zone = fakeZone([stored]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name,
        arguments: { domain_id: 42, record_id: 7, ...change },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain(described);
      expect(resultText(result)).toContain("delete_dns_record");
      expect(resultText(result)).toContain("create_dns_record");
      expect(harness.apiServer.requests.map((r) => r.method)).toEqual(["GET"]);
      expect(zone.records.get(7)).toEqual(stored);
    });
  });

  it.each([
    ["update_dns_record", "Www", "WWW", { record_id: 7 }],
    ["patch_dns_record", "Www", "WWW", { record_id: 7 }],
    ["upsert_dns_record", "Www", "WWW", {}],
    ["update_dns_record", "xn--bl-zia", "blå", { record_id: 7 }],
    ["patch_dns_record", "xn--bl-zia", "blå", { record_id: 7 }],
    ["upsert_dns_record", "xn--bl-zia", "blå", {}],
  ])("%s keeps the stored host %s when given %s", async (name, storedHost, host, target) => {
    const zone = fakeZone([{ ...stored, host: storedHost }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name,
        arguments: { domain_id: 42, ...target, host, type: "A", data: "192.0.2.2" },
      });

      expect(result.isError, resultText(result)).not.toBe(true);
      expect(zone.records.get(7)).toMatchObject({ host: storedHost, data: "192.0.2.2" });
    });
  });
});

describe("patch_dns_record", () => {
  it("changes only the given field and keeps ttl and priority", async () => {
    const zone = fakeZone([
      { id: 7, host: "@", type: "MX", data: "mx1.example.com", ttl: 300, priority: 10 },
    ]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, data: "mx2.example.com" },
      });

      expect(result.isError).not.toBe(true);
      const put = harness.apiServer.requests.find((r) => r.method === "PUT");
      expect(JSON.parse(put?.body ?? "{}")).toEqual({
        host: "@",
        type: "MX",
        data: "mx2.example.com",
        ttl: 300,
        priority: 10,
      });
      expect(result.structuredContent).toMatchObject({
        id: 7,
        data: "mx2.example.com",
        ttl: 300,
        previous: { id: 7, data: "mx1.example.com", ttl: 300, priority: 10 },
      });
    });
  });

  it("sends a stored priority the API returned as a string back as a number", async () => {
    const zone = fakeZone([
      {
        id: 7,
        host: "@",
        type: "MX",
        data: "mx1.example.com",
        priority: "10" as unknown as number,
      },
    ]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, data: "mx2.example.com" },
      });

      expect(result.isError).not.toBe(true);
      const put = harness.apiServer.requests.find((r) => r.method === "PUT");
      expect(JSON.parse(put?.body ?? "{}")).toMatchObject({ priority: 10 });
    });
  });

  it("validates the merged record, e.g. an SRV record stored without weight and port", async () => {
    const zone = fakeZone([{ id: 7, host: "_sip._tcp", type: "SRV", data: "sip.example.com" }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, priority: 10 },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("missing: weight, port");
      expect(harness.apiServer.requests.some((r) => r.method === "PUT")).toBe(false);
    });
  });

  it("reports a missing record as a tool error", async () => {
    await withHarness(fakeZone([]).handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "patch_dns_record",
        arguments: { domain_id: 42, record_id: 7, data: "x" },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("404");
    });
  });
});

describe("upsert_dns_record", () => {
  it("creates the record when the host has none of that type", async () => {
    const zone = fakeZone([{ id: 1, host: "www", type: "AAAA", data: "2001:db8::1" }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "www", type: "A", data: "203.0.113.10" },
      });

      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        action: "created",
        record: { id: 100, host: "www", type: "A", data: "203.0.113.10" },
      });
      expect(zone.records.size).toBe(2);
    });
  });

  it("updates the single existing record for that host and type", async () => {
    const zone = fakeZone([{ id: 5, host: "www", type: "A", data: "198.51.100.1", ttl: 600 }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "www", type: "A", data: "203.0.113.10", ttl: 600 },
      });

      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({
        action: "updated",
        record: { id: 5, data: "203.0.113.10", ttl: 600 },
        previous: { id: 5, data: "198.51.100.1", ttl: 600 },
      });
      expect(harness.apiServer.requests.some((r) => r.method === "POST")).toBe(false);
      expect(zone.records.size).toBe(1);
    });
  });

  it("keeps the stored ttl and priority when the update leaves them out", async () => {
    const zone = fakeZone([
      { id: 5, host: "@", type: "MX", data: "mx1.example.com", ttl: 7200, priority: 10 },
    ]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "@", type: "MX", data: "mx2.example.com" },
      });

      expect(result.isError).not.toBe(true);
      const put = harness.apiServer.requests.find((r) => r.method === "PUT");
      expect(JSON.parse(put?.body ?? "{}")).toEqual({
        host: "@",
        type: "MX",
        data: "mx2.example.com",
        ttl: 7200,
        priority: 10,
      });
    });
  });

  it("still requires priority when creating an MX record", async () => {
    await withHarness(fakeZone([]).handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "@", type: "MX", data: "mx1.example.com" },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("missing: priority");
      expect(harness.apiServer.requests.some((r) => r.method === "POST")).toBe(false);
    });
  });

  it("refuses to replace a TXT record that holds something else", async () => {
    const spf = { id: 1, host: "@", type: "TXT", data: "v=spf1 -all" };
    const zone = fakeZone([spf]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "@", type: "TXT", data: "google-site-verification=abc" },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("v=spf1 -all");
      expect(resultText(result)).toContain("record_id 1");
      expect(zone.records.get(1)).toEqual(spf);
    });
  });

  it("updates the ttl of a TXT record with the same value", async () => {
    const zone = fakeZone([{ id: 1, host: "@", type: "TXT", data: '"v=spf1 -all"', ttl: 3600 }]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "@", type: "TXT", data: "v=spf1 -all", ttl: 600 },
      });

      expect(result.isError, resultText(result)).not.toBe(true);
      expect(zone.records.get(1)).toMatchObject({ ttl: 600 });
    });
  });

  it("refuses to guess when the host has several records of that type", async () => {
    const zone = fakeZone([
      { id: 1, host: "@", type: "TXT", data: "v=spf1 -all" },
      { id: 2, host: "@", type: "TXT", data: "google-site-verification=abc" },
    ]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "upsert_dns_record",
        arguments: { domain_id: 42, host: "@", type: "TXT", data: "v=spf1 include:x -all" },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("IDs 1, 2");
      expect(resultText(result)).toContain("patch_dns_record");
      expect(harness.apiServer.requests.every((r) => r.method === "GET")).toBe(true);
    });
  });

  it.each<[string, DNSRecord, Record<string, unknown>]>([
    [
      "a TLSA hash in capitals",
      { id: 1, host: "_25._tcp", type: "TLSA", data: "abcd", usage: 3, selector: 1, dtype: 1 },
      { host: "_25._tcp", type: "TLSA", data: "ABCD", usage: 3, selector: 1, dtype: 1 },
    ],
    [
      "a target with Norwegian letters",
      { id: 1, host: "www", type: "CNAME", data: "xn--blbr-roah.no" },
      { host: "www", type: "CNAME", data: "blåbær.no" },
    ],
    [
      "a host in capitals, even if the API's own filter is case-sensitive",
      { id: 1, host: "www", type: "A", data: "192.0.2.1" },
      { host: "WWW", type: "A", data: "192.0.2.1" },
    ],
  ])("does not create a duplicate of %s", async (_label, stored, args) => {
    const zone = fakeZone([stored]);
    await withHarness(zone.handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "create_dns_record",
        arguments: { domain_id: 42, ...args },
      });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("already exists");
      expect(zone.records.size).toBe(1);
    });
  });
});

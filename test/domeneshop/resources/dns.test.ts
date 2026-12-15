import { describe, expect, it } from "vitest";
import { HttpTransport } from "#domeneshop/http.js";
import { DnsResource, RECORD_TYPES } from "#domeneshop/resources/dns.js";
import { type Handler, sendJson, type TestServer, withTestServer } from "#testing/testServer.js";

function withResource(
  handler: Handler,
  run: (resource: DnsResource, server: TestServer) => Promise<void>,
): Promise<void> {
  return withTestServer(handler, (server) =>
    run(new DnsResource(new HttpTransport("token", "secret", { baseUrl: server.baseUrl })), server),
  );
}

describe("RECORD_TYPES", () => {
  it("covers every Domeneshop-supported type, in schema order", () => {
    expect(RECORD_TYPES).toEqual([
      "A",
      "AAAA",
      "ANAME",
      "CAA",
      "CNAME",
      "DS",
      "MX",
      "NS",
      "SRV",
      "TLSA",
      "TXT",
    ]);
  });
});

describe("DnsResource", () => {
  it("preserves type-specific fields for every record type on list", async () => {
    const body = [
      { id: 1, host: "@", ttl: 3600, type: "MX", data: "mx.example.com", priority: 10 },
      {
        id: 2,
        host: "_sip._tcp",
        type: "SRV",
        data: "sip.example.com",
        priority: 10,
        weight: 100,
        port: 5060,
      },
      { id: 3, host: "@", type: "TLSA", data: "ABCD", usage: 3, selector: 1, dtype: 1 },
      { id: 4, host: "@", type: "DS", data: "ABCD", tag: 12345, alg: 13, digest: 2 },
      { id: 5, host: "@", type: "CAA", data: "letsencrypt.org", flags: 0, tag: 0 },
      { id: 6, host: "@", type: "ANAME", data: "example.com" },
      { id: 7, host: "sub", type: "NS", data: "ns1.example.com" },
    ];

    await withResource(
      (_req, res) => {
        sendJson(res, 200, body);
      },
      async (dns) => {
        const records = await dns.list(1);
        expect(records).toHaveLength(7);

        const byType = new Map(records.map((r) => [r.type, r]));
        expect(byType.get("MX")?.priority).toBe(10);
        expect(byType.get("SRV")).toMatchObject({ weight: 100, port: 5060 });
        expect(byType.get("TLSA")).toMatchObject({ usage: 3, selector: 1, dtype: 1 });
        expect(byType.get("DS")).toMatchObject({ alg: 13, digest: 2, tag: 12345 });
        expect(byType.get("CAA")).toMatchObject({ flags: 0, tag: "issue" });
      },
    );
  });

  it("coerces numeric fields the live API returns as strings", async () => {
    const body = [
      { id: 1, host: "@", ttl: 3600, type: "MX", data: "mx.example.com", priority: "10" },
      {
        id: 2,
        host: "_sip._tcp",
        type: "SRV",
        data: "sip.example.com",
        priority: "10",
        weight: "100",
        port: "5060",
      },
      { id: 3, host: "@", type: "DS", data: "ABCD", tag: "12345", alg: "13", digest: "2" },
      { id: 4, host: "@", type: "CAA", data: "letsencrypt.org", flags: "0", tag: "0" },
      { id: 5, host: "@", type: "MX", data: "mx.example.com", priority: "high" },
    ];

    await withResource(
      (req, res) => {
        sendJson(res, 200, req.url?.endsWith("/dns/2") ? body[1] : body);
      },
      async (dns) => {
        const [mx, srv, ds, caa, odd] = await dns.list(1);
        expect(mx).toEqual({
          id: 1,
          host: "@",
          ttl: 3600,
          type: "MX",
          data: "mx.example.com",
          priority: 10,
        });
        expect(srv).toMatchObject({ priority: 10, weight: 100, port: 5060 });
        expect(ds).toMatchObject({ tag: 12345, alg: 13, digest: 2 });
        expect(caa).toMatchObject({ flags: 0, tag: "issue" });
        expect(odd?.priority).toBe("high");

        expect(await dns.get(1, 2)).toMatchObject({ priority: 10, weight: 100, port: 5060 });
      },
    );
  });

  it.each<[unknown, unknown]>([
    [0, "issue"],
    ["1", "issuewild"],
    [2, "iodef"],
    [7, 7],
    ["issue", "issue"],
  ])("reads the CAA tag code %j as %j", async (apiTag, tag) => {
    const record = { id: 1, host: "@", type: "CAA", data: "letsencrypt.org", flags: 0 };
    await withResource(
      (_req, res) => {
        sendJson(res, 200, [{ ...record, tag: apiTag }]);
      },
      async (dns) => {
        expect(await dns.list(1)).toEqual([{ ...record, tag }]);
      },
    );
  });

  it.each<[string, unknown]>([
    ["issue", 0],
    ["issuewild", 1],
    ["IODEF", 2],
    ["contactemail", "contactemail"],
  ])("sends the CAA tag %j as the code %j on create and update", async (tag, apiTag) => {
    const record = { host: "@", type: "CAA", data: "letsencrypt.org", flags: 0, tag };
    await withResource(
      (_req, res) => {
        sendJson(res, 201, { id: 1 });
      },
      async (dns, server) => {
        await dns.create(1, record);
        await dns.update(1, 1, record);
        const bodies = server.requests.map((r) => JSON.parse(r.body) as Record<string, unknown>);
        expect(bodies.map((body) => body["tag"])).toEqual([apiTag, apiTag]);
      },
    );
  });

  it("leaves a DS tag alone when sending it", async () => {
    await withResource(
      (_req, res) => {
        sendJson(res, 201, { id: 1 });
      },
      async (dns, server) => {
        await dns.create(1, { host: "@", type: "DS", data: "AB", tag: 2, alg: 13, digest: 2 });
        expect(JSON.parse(server.requests[0]?.body ?? "{}")).toMatchObject({ tag: 2 });
      },
    );
  });

  it("omits unset type-specific fields when creating a record", async () => {
    let received: Record<string, unknown> = {};
    await withResource(
      (_req, res, body) => {
        received = JSON.parse(body) as Record<string, unknown>;
        sendJson(res, 201, { id: 7 });
      },
      async (dns) => {
        const id = await dns.create(1, { host: "www", type: "A", data: "192.0.2.1" });
        expect(id).toBe(7);
        expect(received).toEqual({ host: "www", type: "A", data: "192.0.2.1" });
      },
    );
  });

  it("sends type-specific fields when set, even a falsy 0", async () => {
    let received: Record<string, unknown> = {};
    await withResource(
      (_req, res, body) => {
        received = JSON.parse(body) as Record<string, unknown>;
        sendJson(res, 200, { id: 1 });
      },
      async (dns) => {
        await dns.create(1, {
          host: "@",
          type: "CAA",
          data: "letsencrypt.org",
          ttl: 3600,
          flags: 0,
          tag: "issue",
        });
        expect(received["flags"]).toBe(0);
        expect(received["tag"]).toBe(0);
        expect(received["ttl"]).toBe(3600);
      },
    );
  });

  it("puts the record ID in the path, not the body, when updating", async () => {
    let path = "";
    let method = "";
    let received: Record<string, unknown> = {};
    await withResource(
      (req, res, body) => {
        path = req.url ?? "";
        method = req.method ?? "";
        received = JSON.parse(body) as Record<string, unknown>;
        res.writeHead(204);
        res.end();
      },
      async (dns) => {
        await dns.update(42, 7, { host: "www", type: "A", data: "192.0.2.2" });
        expect(method).toBe("PUT");
        expect(path).toBe("/domains/42/dns/7");
        expect(received).not.toHaveProperty("id");
      },
    );
  });
});

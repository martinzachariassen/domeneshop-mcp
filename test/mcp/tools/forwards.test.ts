import { describe, expect, it } from "vitest";
import { resultText, withHarness } from "#testing/mcpHarness.js";
import { type Handler, sendJson } from "#testing/testServer.js";

describe("forward tools", () => {
  it("lists forwards for a domain", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 200, [{ host: "www", url: "https://example.com", frame: false }]);
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "list_forwards",
          arguments: { domain_id: 42 },
        });

        expect(result.isError).not.toBe(true);
        expect(resultText(result)).toContain("https://example.com");
        expect(harness.apiServer.requests[0]?.url).toBe("/domains/42/forwards/");
      },
    );
  });

  it("gets the forward for a specific host", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 200, { host: "www", url: "https://example.com", frame: false });
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "get_forward",
          arguments: { domain_id: 42, host: "www" },
        });

        expect(result.isError).not.toBe(true);
        expect(resultText(result)).toContain("https://example.com");
        expect(harness.apiServer.requests[0]?.url).toBe("/domains/42/forwards/www");
      },
    );
  });

  it("updates a forward and returns the old values", async () => {
    const old = { host: "www", url: "https://example.com", frame: false };
    const updated = { host: "www", url: "https://updated.example.com", frame: true };
    await withHarness(
      (req, res) => {
        sendJson(res, 200, req.method === "GET" ? old : updated);
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "update_forward",
          arguments: { domain_id: 42, ...updated },
        });

        expect(result.isError).not.toBe(true);
        expect(harness.apiServer.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
          "GET /domains/42/forwards/www",
          "PUT /domains/42/forwards/www",
        ]);
        expect(JSON.parse(harness.apiServer.requests[1]?.body ?? "{}")).toEqual(updated);
        expect(result.structuredContent).toEqual({ ...updated, previous: old });
      },
    );
  });

  it("keeps both changes when two updates hit the same forward", async () => {
    let stored = { host: "www", url: "https://example.com", frame: false };
    await withHarness(
      (req, res, body) => {
        if (req.method === "PUT") {
          stored = JSON.parse(body) as typeof stored;
        }
        sendJson(res, 200, stored);
      },
      async (harness) => {
        const update = (args: Record<string, unknown>) =>
          harness.client.callTool({
            name: "update_forward",
            arguments: { domain_id: 42, host: "www", ...args },
          });
        await Promise.all([
          update({ url: "https://a.example.com", frame: true }),
          update({ url: "https://b.example.com" }),
        ]);

        expect(stored).toEqual({ host: "www", url: "https://b.example.com", frame: true });
      },
    );
  });

  it.each<[string, Record<string, unknown>, boolean]>([
    ["keeps a stored frame", { host: "www", url: "https://example.com", frame: true }, true],
    ["defaults to false without one", { host: "www", url: "https://example.com" }, false],
  ])("updates a forward without frame: %s", async (_case, stored, expected) => {
    let received: Record<string, unknown> = {};
    await withHarness(
      (req, res, body) => {
        if (req.method === "GET") {
          sendJson(res, 200, stored);
          return;
        }
        received = JSON.parse(body) as Record<string, unknown>;
        sendJson(res, 200, { ...received });
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "update_forward",
          arguments: { domain_id: 42, host: "www", url: "https://updated.example.com" },
        });

        expect(result.isError).not.toBe(true);
        expect(harness.apiServer.requests.map((r) => r.method)).toEqual(["GET", "PUT"]);
        expect(received).toEqual({
          host: "www",
          url: "https://updated.example.com",
          frame: expected,
        });
      },
    );
  });

  it("does not update a forward that cannot be read", async () => {
    await withHarness(
      (_req, res) => {
        sendJson(res, 404, { code: "NotFound", help: "Forward not found" });
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "update_forward",
          arguments: { domain_id: 42, host: "www", url: "https://updated.example.com" },
        });

        expect(result.isError).toBe(true);
        expect(harness.apiServer.requests.map((r) => r.method)).toEqual(["GET", "GET"]);
      },
    );
  });

  it("deletes a forward and returns it, so it can be created again", async () => {
    const old = { host: "www", url: "https://example.com", frame: true };
    await withHarness(
      (req, res) => {
        if (req.method === "GET") {
          sendJson(res, 200, old);
          return;
        }
        res.writeHead(204);
        res.end();
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "delete_forward",
          arguments: { domain_id: 42, host: "www" },
        });

        expect(result.isError).not.toBe(true);
        expect(harness.apiServer.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
          "GET /domains/42/forwards/www",
          "DELETE /domains/42/forwards/www",
        ]);
        expect(result.structuredContent).toEqual({
          message: "Forward for host 'www' deleted from domain 42.",
          deleted: old,
        });
      },
    );
  });

  describe("with a host the live API cannot address by host", () => {
    const stored = { host: "my-app", url: "https://example.com", frame: true };
    const listedButNotFoundByHost: Handler = (req, res) => {
      if (req.method === "GET" && req.url === "/domains/42/forwards/") {
        sendJson(res, 200, [stored]);
        return;
      }
      sendJson(res, 404, { code: "resource:unknown" });
    };

    it("get_forward finds it through the list", async () => {
      await withHarness(listedButNotFoundByHost, async (harness) => {
        const result = await harness.client.callTool({
          name: "get_forward",
          arguments: { domain_id: 42, host: "my-app" },
        });

        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toEqual(stored);
      });
    });

    it.each([
      ["update_forward", { url: "https://example.org", frame: false }],
      ["delete_forward", {}],
    ])("%s explains that it must be done in the control panel", async (name, extra) => {
      await withHarness(listedButNotFoundByHost, async (harness) => {
        const result = await harness.client.callTool({
          name,
          arguments: { domain_id: 42, host: "my-app", ...extra },
        });

        expect(result.isError).toBe(true);
        expect(resultText(result)).toContain("contains a hyphen");
        expect(resultText(result)).toContain("control panel");
      });
    });
  });

  it("update_forward returns the sent forward when the API answers 204", async () => {
    await withHarness(
      (req, res) => {
        if (req.method === "GET") {
          sendJson(res, 200, { host: "www", url: "https://example.com", frame: true });
          return;
        }
        res.writeHead(204);
        res.end();
      },
      async (harness) => {
        const result = await harness.client.callTool({
          name: "update_forward",
          arguments: { domain_id: 42, host: "www", url: "https://example.org", frame: false },
        });

        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).toEqual({
          host: "www",
          url: "https://example.org",
          frame: false,
          previous: { host: "www", url: "https://example.com", frame: true },
        });
      },
    );
  });

  it("does not claim a hyphenated forward is deleted because a retry got a 404", async () => {
    const forward = { host: "my-app", url: "https://example.no", frame: false };
    let deletes = 0;
    const handler: Handler = (req, res) => {
      if (req.method === "DELETE") {
        deletes++;
        sendJson(res, deletes === 1 ? 502 : 404, {});
      } else if (req.url?.endsWith("/forwards/")) {
        sendJson(res, 200, [forward]);
      } else {
        sendJson(res, 404, {});
      }
    };
    await withHarness(handler, async (harness) => {
      const result = await harness.client.callTool({
        name: "delete_forward",
        arguments: { domain_id: 42, host: "my-app" },
      });

      expect(deletes).toBe(2);
      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("contains a hyphen");
    });
  });

  it("creates a forward only after an earlier delete of it has finished", async () => {
    const order: string[] = [];
    const handler: Handler = (req, res) => {
      order.push(req.method ?? "");
      if (req.method === "GET") {
        sendJson(res, 200, { host: "www", url: "https://old.example.no", frame: false });
      } else {
        res.writeHead(req.method === "POST" ? 201 : 204);
        res.end();
      }
    };
    await withHarness(handler, async (harness) => {
      await Promise.all([
        harness.client.callTool({
          name: "delete_forward",
          arguments: { domain_id: 42, host: "www" },
        }),
        harness.client.callTool({
          name: "create_forward",
          arguments: { domain_id: 42, host: "www", url: "https://new.example.no" },
        }),
      ]);

      expect(order).toEqual(["GET", "DELETE", "POST"]);
    });
  });
});

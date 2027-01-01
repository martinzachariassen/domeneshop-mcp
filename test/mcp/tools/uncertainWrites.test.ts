import { describe, expect, it } from "vitest";
import { resultText, withHarness } from "#testing/mcpHarness.js";
import { type Handler, sendJson } from "#testing/testServer.js";

const RECORD = { id: 7, host: "www", type: "A", data: "192.0.2.1", ttl: 3600 };
const FORWARD = { host: "www", url: "https://old.example.no", frame: false };

/** Reads work, while every write gets `status`, as when the API applies it but fails to answer. */
function failingWrites(status: number): Handler {
  return (req, res) => {
    if (req.method !== "GET") {
      sendJson(res, status, { help: "x" });
    } else if (req.url?.includes("/forwards/")) {
      sendJson(res, 200, FORWARD);
    } else {
      sendJson(res, 200, /\/dns\/7$/.test(req.url ?? "") ? RECORD : [RECORD]);
    }
  };
}

const record = { domain_id: 42, host: "www", type: "A", data: "198.51.100.9" };
const WRITES: [string, Record<string, unknown>, string][] = [
  ["update_dns_record", { ...record, record_id: 7 }, RECORD.data],
  ["patch_dns_record", { domain_id: 42, record_id: 7, data: "198.51.100.9" }, RECORD.data],
  ["upsert_dns_record", record, RECORD.data],
  ["delete_dns_record", { domain_id: 42, record_id: 7 }, RECORD.data],
  ["update_forward", { domain_id: 42, host: "www", url: "https://new.example.no" }, FORWARD.url],
  ["delete_forward", { domain_id: 42, host: "www" }, FORWARD.url],
];

describe("a write whose outcome is unknown", () => {
  it.each(WRITES)("%s hands over the old values", async (name, args, oldValue) => {
    await withHarness(failingWrites(500), async (harness) => {
      const result = await harness.client.callTool({ name, arguments: args });

      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("status 500");
      expect(resultText(result)).toContain("may have been applied");
      expect(resultText(result)).toContain(oldValue);
    });
  });

  it.each(WRITES)("%s says nothing of the kind when the API refuses", async (name, args) => {
    await withHarness(failingWrites(400), async (harness) => {
      const result = await harness.client.callTool({ name, arguments: args });

      expect(result.isError).toBe(true);
      expect(resultText(result)).not.toContain("may have been applied");
    });
  });
});

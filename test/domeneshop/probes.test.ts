import { describe, expect, it } from "vitest";
import { type DNSRecord, DomeneshopClient } from "#domeneshop/index.js";
import { type Handler, sendJson, withTestServer } from "#testing/testServer.js";
import { probeApi } from "../e2e/probes.js";

interface ApiRules {
  refuseUpdates?: boolean;
  refuseDeletes?: boolean;
}

function fakeApi(rules: ApiRules = {}) {
  const records = new Map<number, DNSRecord>();
  const handler: Handler = (req, res, body) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const id = Number(/\/dns\/(\d+)$/.exec(url.pathname)?.[1]);
    const host = url.searchParams.get("host");
    if (req.method === "POST") {
      const newId = records.size + 1;
      records.set(newId, { ...(JSON.parse(body) as DNSRecord), id: newId });
      sendJson(res, 201, { id: newId });
    } else if (req.method === "GET") {
      const all = [...records.values()];
      sendJson(res, 200, id ? records.get(id) : all.filter((record) => record.host === host));
    } else if (req.method === "PUT" ? rules.refuseUpdates : rules.refuseDeletes) {
      sendJson(res, 400, { help: "not allowed" });
    } else {
      if (req.method === "PUT") {
        records.set(id, { ...(JSON.parse(body) as DNSRecord), id });
      } else {
        records.delete(id);
      }
      res.writeHead(204);
      res.end();
    }
  };
  return { records, handler };
}

async function probe(rules?: ApiRules) {
  const api = fakeApi(rules);
  return withTestServer(api.handler, async (server) => {
    const client = new DomeneshopClient("token", "secret", { baseUrl: server.baseUrl });
    const report = await probeApi(client, 42);
    const answers = new Map(report.observations.map(({ question, answer }) => [question, answer]));
    return { ...report, answers, records: api.records };
  });
}

describe("probeApi", () => {
  it("answers every question and removes its records", async () => {
    const { answers, leftovers, records } = await probe();

    expect(answers.size).toBe(12);
    expect(answers.get("Can an update change the host?")).toBe("yes");
    expect(answers.get("Can an update change the type?")).toBe("yes");
    expect(answers.get("Does the host filter ignore case?")).toBe("not found");
    expect(answers.get("How is a TXT value with quotes inside stored?")).toBe("stored unchanged");
    expect(answers.get("Can the same TXT record be created twice?")).toBe("yes, as two records");
    expect(leftovers).toEqual([]);
    expect(records.size).toBe(0);
  });

  it("reports a refusal and goes on with the other questions", async () => {
    const { answers, records } = await probe({ refuseUpdates: true });

    expect(answers.size).toBe(12);
    expect(answers.get("Can an update change the host?")).toContain("refused: domeneshop: API");
    expect(answers.get("Can an update change the host?")).toContain("not allowed");
    expect(records.size).toBe(0);
  });

  it("names the records it could not delete", async () => {
    const { leftovers, records } = await probe({ refuseDeletes: true });

    expect(leftovers).toHaveLength(records.size);
    expect(leftovers[0]).toMatch(/^TXT mcp-probe-[0-9a-f]{8}-a$/);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DomeneshopClient } from "#domeneshop/index.js";
import { createDemoApi, listen } from "../../scripts/demo-server.mjs";

const DOMAIN_ID = 1337;

describe("demo API", () => {
  let api: ReturnType<typeof createDemoApi>;
  let client: DomeneshopClient;

  beforeEach(async () => {
    api = createDemoApi();
    client = new DomeneshopClient("demo", "demo", { baseUrl: await listen(api) });
  });

  afterEach(() => {
    api.close();
    api.closeAllConnections();
  });

  it("stores a new record next to the existing ones", async () => {
    expect((await client.domains.list("example.no")).map(({ id }) => id)).toEqual([DOMAIN_ID]);
    const before = await client.dns.list(DOMAIN_ID);

    const record = { host: "blog", type: "CNAME", data: "your-name.github.io" };
    const id = await client.dns.create(DOMAIN_ID, record);

    expect(await client.dns.list(DOMAIN_ID)).toEqual([...before, { ...record, id, ttl: 3600 }]);
  });

  it("updates, filters and deletes records", async () => {
    await client.dns.update(DOMAIN_ID, 1, { host: "@", type: "A", data: "192.0.2.99" });
    expect(await client.dns.list(DOMAIN_ID, { host: "@", type: "A" })).toEqual([
      { id: 1, host: "@", type: "A", data: "192.0.2.99", ttl: 3600 },
    ]);

    await client.dns.delete(DOMAIN_ID, 1);
    await expect(client.dns.get(DOMAIN_ID, 1)).rejects.toThrow("404");
  });
});

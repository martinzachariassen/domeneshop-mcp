import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DomeneshopClient } from "#domeneshop/index.js";
import { checkEmailDns } from "#mcp/emailDns.js";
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

  const statuses = async () =>
    checkEmailDns("example.no", await client.dns.list(DOMAIN_ID)).map(({ status }) => status);

  it("lacks only DMARC, and passes once the record is created", async () => {
    expect((await client.domains.list("example.no")).map(({ id }) => id)).toEqual([DOMAIN_ID]);
    expect(await statuses()).toEqual(["pass", "pass", "pass", "warning"]);

    const data = "v=DMARC1; p=reject; rua=mailto:post@example.no";
    const id = await client.dns.create(DOMAIN_ID, { host: "_dmarc", type: "TXT", data });

    expect(await client.dns.get(DOMAIN_ID, id)).toMatchObject({ id, host: "_dmarc", data });
    expect(await statuses()).toEqual(["pass", "pass", "pass", "pass"]);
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

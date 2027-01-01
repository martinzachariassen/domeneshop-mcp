import { describe, expect, it } from "vitest";
import { DomeneshopClient } from "#domeneshop/index.js";
import { probeApi } from "./probes.js";

const token = process.env["DOMENESHOP_E2E_TOKEN"];
const secret = process.env["DOMENESHOP_E2E_SECRET"];
const domainId = Number(process.env["DOMENESHOP_E2E_DOMAIN_ID"]);
const enabled = Boolean(token && secret && Number.isInteger(domainId) && domainId > 0);

describe.skipIf(!enabled)("undocumented API behaviour", () => {
  it("is reported, and every temporary record is removed", async () => {
    const client = new DomeneshopClient(token ?? "", secret ?? "");
    const { observations, leftovers } = await probeApi(client, domainId);

    console.log(
      observations.map(({ question, answer }) => `${question}\n  -> ${answer}`).join("\n"),
    );
    expect(leftovers, "remove these records by hand").toEqual([]);
  }, 180_000);
});

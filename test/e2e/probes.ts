import { randomBytes } from "node:crypto";
import { type DNSRecord, DomeneshopApiError, type DomeneshopClient } from "#domeneshop/index.js";

export interface Observation {
  question: string;
  answer: string;
}

export interface ProbeReport {
  observations: Observation[];
  /** Records that could not be deleted and must be removed by hand. */
  leftovers: string[];
}

/**
 * Asks the API questions its documentation leaves open, using temporary
 * records with random names, and deletes them again. It reports what happened
 * instead of judging it, so a surprising answer never stops the other probes.
 */
export async function probeApi(client: DomeneshopClient, domainId: number): Promise<ProbeReport> {
  const name = `mcp-probe-${randomBytes(4).toString("hex")}`;
  const created = new Map<number, string>();
  const observations: Observation[] = [];

  async function create(record: DNSRecord): Promise<number> {
    const id = await client.dns.create(domainId, record);
    created.set(id, `${record.type} ${record.host}`);
    return id;
  }

  async function ask(question: string, probe: () => Promise<string>): Promise<void> {
    try {
      observations.push({ question, answer: await probe() });
    } catch (error) {
      observations.push({ question, answer: `refused: ${describeError(error)}` });
    }
  }

  async function findByHost(host: string, id: number): Promise<string> {
    const records = await client.dns.list(domainId, { host, type: "TXT" });
    return records.some((record) => record.id === id) ? "found" : "not found";
  }

  async function storedData(host: string, data: string): Promise<string> {
    const id = await create({ host, type: "TXT", data });
    const stored = await client.dns.get(domainId, id);
    return stored.data === data ? "stored unchanged" : `stored as ${JSON.stringify(stored.data)}`;
  }

  try {
    await ask("Can an update change the host?", async () => {
      const id = await create({ host: `${name}-a`, type: "TXT", data: "probe" });
      await client.dns.update(domainId, id, { host: `${name}-b`, type: "TXT", data: "probe" });
      const stored = await client.dns.get(domainId, id);
      return stored.host === `${name}-b` ? "yes" : `accepted, but the host is still ${stored.host}`;
    });

    await ask("Can an update change only the capitals of the host?", async () => {
      const id = await create({ host: `${name}-k`, type: "TXT", data: "probe" });
      await client.dns.update(domainId, id, { host: `${name}-K`, type: "TXT", data: "probe" });
      return `yes, and the host is then ${(await client.dns.get(domainId, id)).host}`;
    });

    await ask("Can an update write a stored punycode host with 'å'?", async () => {
      const host = `${name}-lå`;
      const id = await create({ host, type: "TXT", data: "probe" });
      await client.dns.update(domainId, id, { host, type: "TXT", data: "probe" });
      return `yes, and the host is then ${(await client.dns.get(domainId, id)).host}`;
    });

    await ask("Can an update change the type?", async () => {
      const id = await create({ host: `${name}-c`, type: "A", data: "192.0.2.1" });
      await client.dns.update(domainId, id, { host: `${name}-c`, type: "TXT", data: "probe" });
      const stored = await client.dns.get(domainId, id);
      return stored.type === "TXT" ? "yes" : `accepted, but the type is still ${stored.type}`;
    });

    await ask("Does the host filter ignore case?", async () => {
      const id = await create({ host: `${name}-d`, type: "TXT", data: "probe" });
      return findByHost(`${name}-d`.toUpperCase(), id);
    });

    await ask("How is a host in capitals stored?", async () => {
      const id = await create({ host: `${name}-E`, type: "TXT", data: "probe" });
      return (await client.dns.get(domainId, id)).host;
    });

    await ask("How is a host with 'å' stored, and which filter finds it?", async () => {
      const unicode = `${name}-å`;
      const punycode = new URL(`http://${unicode}`).hostname;
      const id = await create({ host: unicode, type: "TXT", data: "probe" });
      const stored = await client.dns.get(domainId, id);
      const byUnicode = await findByHost(unicode, id);
      const byPunycode = await findByHost(punycode, id);
      return `stored as ${stored.host}; unicode filter: ${byUnicode}; punycode filter: ${byPunycode}`;
    });

    await ask("How is a TXT value of 300 characters stored?", () =>
      storedData(`${name}-f`, "x".repeat(300)),
    );
    await ask("How is a TXT value in two quoted parts stored?", () =>
      storedData(`${name}-g`, '"first " "second"'),
    );
    await ask("How is a TXT value with quotes inside stored?", () =>
      storedData(`${name}-h`, 'say "hi"'),
    );

    await ask("Can the same TXT record be created twice?", async () => {
      const record = { host: `${name}-i`, type: "TXT", data: "probe" };
      const first = await create(record);
      const second = await create(record);
      return first === second ? "yes, but it is the same record" : "yes, as two records";
    });

    await ask("Is an ANAME record accepted on a subdomain?", async () => {
      await create({ host: `${name}-m`, type: "ANAME", data: "example.com" });
      return "yes";
    });

    await ask("Is a null MX record accepted?", async () => {
      const id = await create({ host: `${name}-j`, type: "MX", data: ".", priority: 0 });
      const stored = await client.dns.get(domainId, id);
      return `yes, stored as ${JSON.stringify(stored.data)} with priority ${String(stored.priority)}`;
    });
  } finally {
    await deleteAll();
  }
  return { observations, leftovers: [...created.values()] };

  async function deleteAll(): Promise<void> {
    for (const id of [...created.keys()]) {
      try {
        await client.dns.delete(domainId, id);
        created.delete(id);
      } catch (error) {
        if (error instanceof DomeneshopApiError && error.statusCode === 404) {
          created.delete(id);
        }
      }
    }
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

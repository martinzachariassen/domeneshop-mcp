/**
 * The MCP server behind the README demo (`scripts/demo.tape`): the real CLI,
 * pointed at an in-memory stand-in for the Domeneshop API. It holds one domain,
 * example.no, whose email setup lacks only DMARC. No account or token is involved.
 *
 * Run it with tsx, since it starts the server from source.
 */
import { createServer } from "node:http";

const DOMAIN = {
  id: 1337,
  domain: "example.no",
  status: "active",
  nameservers: ["ns1.hyp.net", "ns2.hyp.net", "ns3.hyp.net"],
  services: { registrar: true, dns: true, email: true, webhotel: "none" },
};

const RECORDS = [
  { host: "@", type: "A", data: "192.0.2.10" },
  { host: "www", type: "CNAME", data: "example.no" },
  { host: "mail", type: "A", data: "192.0.2.25" },
  { host: "@", type: "MX", data: "mail.example.no", priority: 10 },
  { host: "@", type: "TXT", data: "v=spf1 mx -all" },
  {
    host: "s1._domainkey",
    type: "TXT",
    data: "v=DKIM1; k=ed25519; p=i62AOs2k5KymTFJeuINqqA57iiUIrIJSyj4AluDKx38=",
  },
];

/** @typedef {{ id: number, host: string, type: string, data: string, ttl: number }} StoredRecord */

/** Every call gets its own copy of the zone, and writes last as long as the server. */
export function createDemoApi() {
  /** @type {Map<number, StoredRecord>} */
  const zone = new Map(
    RECORDS.map((record, index) => [index + 1, { id: index + 1, ttl: 3600, ...record }]),
  );
  let nextId = zone.size + 1;

  return createServer(async (req, res) => {
    /** @param {number} status @param {unknown} [body] */
    const reply = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    let body = "";
    for await (const chunk of req) {
      body += chunk;
    }

    const url = new URL(req.url ?? "/", "http://localhost");
    const dnsPath = `/domains/${DOMAIN.id}/dns`;
    const recordId = Number(url.pathname.slice(dnsPath.length + 1));
    const isRecordPath = url.pathname.startsWith(`${dnsPath}/`) && zone.has(recordId);

    switch (`${req.method} ${isRecordPath ? "record" : url.pathname}`) {
      case "GET /domains":
        return reply(
          200,
          [DOMAIN].filter(({ domain }) => domain.includes(url.searchParams.get("domain") ?? "")),
        );
      case `GET /domains/${DOMAIN.id}`:
        return reply(200, DOMAIN);
      case `GET ${dnsPath}`: {
        const host = url.searchParams.get("host");
        const type = url.searchParams.get("type");
        return reply(
          200,
          [...zone.values()].filter(
            (record) => (!host || record.host === host) && (!type || record.type === type),
          ),
        );
      }
      case `POST ${dnsPath}`: {
        const id = nextId++;
        zone.set(id, { ttl: 3600, ...JSON.parse(body), id });
        return reply(201, { id });
      }
      case "GET record":
        return reply(200, zone.get(recordId));
      case "PUT record":
        zone.set(recordId, { ttl: 3600, ...JSON.parse(body), id: recordId });
        return reply(204);
      case "DELETE record":
        zone.delete(recordId);
        return reply(204);
      default:
        return reply(404, { code: "not_found", help: "not part of the demo" });
    }
  });
}

/** @param {import("node:http").Server} api @returns {Promise<string>} the base URL */
export async function listen(api) {
  await new Promise((resolve) => {
    api.listen(0, "127.0.0.1", () => resolve(undefined));
  });
  const address = api.address();
  if (address === null || typeof address === "string") {
    throw new Error("the demo API did not bind to a TCP port");
  }
  return `http://127.0.0.1:${address.port}`;
}

if (import.meta.main) {
  const { StdioServerTransport } = await import("@modelcontextprotocol/server/stdio");
  const { run } = await import("../src/cli.js");
  const env = { DOMENESHOP_API_TOKEN: "demo", DOMENESHOP_API_SECRET: "demo" };
  await run([], env, {
    stdout: (text) => console.log(text),
    stderr: (text) => console.error(text),
    connect: (server) => server.connect(new StdioServerTransport()),
    onSignal: (signal, handler) => process.once(signal, handler),
    exit: (code) => process.exit(code),
    apiBaseUrl: await listen(createDemoApi()),
  });
}

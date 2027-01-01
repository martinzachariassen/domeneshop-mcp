import { assertDefined } from "../assert.js";
import { type CallOptions, type HttpTransport, MAY_HAVE_BEEN_APPLIED } from "../http.js";
import { decodeTwiceEncoded } from "../text.js";

/**
 * The OpenAPI spec omits ANAME, CAA, DS and NS, but the API accepts them;
 * see the record validation in Domeneshop's own client libraries:
 * https://github.com/domeneshop/domeneshop.js (src/lib/interfaces/dnsrecord.ts)
 * and https://github.com/domeneshop/python-domeneshop (domeneshop/client.py).
 */
export const RECORD_TYPES = [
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
] as const;

export type RecordType = (typeof RECORD_TYPES)[number];

export interface DNSRecord {
  id?: number | undefined;
  host: string;
  ttl?: number | undefined;
  type: string;
  data: string;

  priority?: number | undefined;
  weight?: number | undefined;
  port?: number | undefined;
  usage?: number | undefined;
  selector?: number | undefined;
  dtype?: number | undefined;
  alg?: number | undefined;
  digest?: number | undefined;
  flags?: number | undefined;
  /** Number for DS (key tag); for CAA the property name from {@link CAA_TAGS}. */
  tag?: number | string | undefined;
}

/**
 * The API stores a CAA property tag as its index in this list: it rejects
 * `tag: "issue"` and lists a record published as `0 issue "letsencrypt.org"`
 * with `tag: "0"`. Callers use the names, and the client converts both ways.
 */
export const CAA_TAGS = ["issue", "issuewild", "iodef"] as const;

const NUMERIC_FIELDS = [
  "ttl",
  "priority",
  "weight",
  "port",
  "usage",
  "selector",
  "dtype",
  "alg",
  "digest",
  "flags",
] as const;

/**
 * The live API returns some numeric fields as strings (MX/SRV `priority`,
 * `weight` and `port` arrive as e.g. "10"), although the OpenAPI spec types
 * them as integers. Coerce them so callers get the documented types, and drop
 * null fields so they are neither reported as values nor sent back.
 */
function normalizeRecord(record: DNSRecord): DNSRecord {
  const normalized = Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== null),
  ) as unknown as DNSRecord;
  normalized.data = decodeTwiceEncoded(record.data);
  for (const field of NUMERIC_FIELDS) {
    if (isIntegerString(record[field])) {
      normalized[field] = Number(record[field]);
    }
  }
  if (record.type.toUpperCase() === "DS" && isIntegerString(record.tag)) {
    normalized.tag = Number(record.tag);
  }
  if (record.type.toUpperCase() === "CAA") {
    const name = CAA_TAGS[Number(record.tag)];
    if (name !== undefined && (typeof record.tag === "number" || isIntegerString(record.tag))) {
      normalized.tag = name;
    }
  }
  return normalized;
}

function toApiRecord(record: DNSRecord): DNSRecord {
  if (record.type.toUpperCase() !== "CAA" || typeof record.tag !== "string") {
    return record;
  }
  const tag = record.tag.toLowerCase();
  const code = (CAA_TAGS as readonly string[]).indexOf(tag);
  return code === -1 ? record : { ...record, tag: code };
}

function isIntegerString(value: unknown): value is string {
  return typeof value === "string" && /^\d+$/.test(value);
}

export class DnsResource {
  constructor(private readonly transport: HttpTransport) {}

  async list(
    domainId: number,
    options: { host?: string | undefined; type?: string | undefined } = {},
    call: CallOptions = {},
  ): Promise<DNSRecord[]> {
    const { data } = await this.transport.request<DNSRecord[]>(
      "GET",
      `/domains/${String(domainId)}/dns`,
      {
        query: { host: options.host, type: options.type },
        signal: call.signal,
      },
    );
    return (data ?? []).map(normalizeRecord);
  }

  async get(domainId: number, recordId: number, call: CallOptions = {}): Promise<DNSRecord> {
    const { data } = await this.transport.request<DNSRecord>(
      "GET",
      `/domains/${String(domainId)}/dns/${String(recordId)}`,
      { signal: call.signal },
    );
    return normalizeRecord(assertDefined(data, "domeneshop: empty response for DNS record"));
  }

  async create(domainId: number, record: DNSRecord, call: CallOptions = {}): Promise<number> {
    const { data } = await this.transport.request<{ id: number }>(
      "POST",
      `/domains/${String(domainId)}/dns`,
      { body: toApiRecord(record), signal: call.signal },
    );
    const { id } = assertDefined(
      data,
      `domeneshop: empty response for created DNS record. ${MAY_HAVE_BEEN_APPLIED}`,
    );
    if (!Number.isInteger(id)) {
      throw new Error(
        `domeneshop: the response for the created DNS record has no id. ${MAY_HAVE_BEEN_APPLIED}`,
      );
    }
    return id;
  }

  /** Needs every field of the record type; only `ttl` keeps its stored value when left unset. */
  async update(
    domainId: number,
    recordId: number,
    record: DNSRecord,
    call: CallOptions = {},
  ): Promise<void> {
    await this.transport.request("PUT", `/domains/${String(domainId)}/dns/${String(recordId)}`, {
      body: toApiRecord(record),
      signal: call.signal,
    });
  }

  async delete(domainId: number, recordId: number, call: CallOptions = {}): Promise<void> {
    await this.transport.request("DELETE", `/domains/${String(domainId)}/dns/${String(recordId)}`, {
      signal: call.signal,
    });
  }
}

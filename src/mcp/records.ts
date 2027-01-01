import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { CAA_TAGS, type DNSRecord } from "../domeneshop/index.js";
import { normalizeHost, txtValue } from "./emailDns.js";
import { isUnscopedIP } from "./fields.js";

/** Every writable DNS record field; `id` is read-only. */
export const RECORD_FIELDS = [
  "host",
  "type",
  "data",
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
  "tag",
] as const satisfies readonly (keyof DNSRecord)[];

type RecordFields = { [K in (typeof RECORD_FIELDS)[number]]?: DNSRecord[K] | undefined };

/** Copies the writable record fields that are set, e.g. out of tool arguments. */
export function pickRecord(
  source: Pick<DNSRecord, "host" | "type" | "data"> & RecordFields,
): DNSRecord {
  return mergeRecord({ host: source.host, type: source.type, data: source.data }, source);
}

const FIELDS_SHARED_BY_ALL_TYPES: ReadonlySet<string> = new Set(["host", "type", "data", "ttl"]);

/**
 * Overlays the fields set in `patch` onto `existing`. Fields the patch leaves
 * undefined keep their stored value, except type-specific ones (e.g. MX
 * `priority`) when the patch changes the type. The read-only `id` is not sent back.
 */
export function mergeRecord(existing: DNSRecord, patch: RecordFields): DNSRecord {
  const typeChanged =
    patch.type !== undefined && patch.type.toUpperCase() !== existing.type.toUpperCase();
  const merged: DNSRecord = { host: existing.host, type: existing.type, data: existing.data };
  for (const field of RECORD_FIELDS) {
    const keepStored = !typeChanged || FIELDS_SHARED_BY_ALL_TYPES.has(field);
    const value = patch[field] ?? (keepStored ? existing[field] : undefined);
    if (value !== undefined) {
      Object.assign(merged, { [field]: value });
    }
  }
  return merged;
}

const REQUIRED_FIELDS: Partial<Record<string, readonly (keyof DNSRecord)[]>> = {
  MX: ["priority"],
  SRV: ["priority", "weight", "port"],
  TLSA: ["usage", "selector", "dtype"],
  DS: ["tag", "alg", "digest"],
  CAA: ["flags", "tag"],
};

const TYPES_WITH_HOSTNAME_DATA: ReadonlySet<string> = new Set([
  "ANAME",
  "CNAME",
  "MX",
  "NS",
  "SRV",
]);

/**
 * Whether two records for one host say the same thing, apart from `ttl`.
 * Compares values as DNS does: hostnames and IPv6 addresses have several
 * spellings, while TXT is case-sensitive.
 */
export function isSameRecord(a: DNSRecord, b: DNSRecord): boolean {
  const type = a.type.toUpperCase();
  const fields = REQUIRED_FIELDS[type] ?? [];
  return (
    type === b.type.toUpperCase() &&
    comparableData(type, a.data) === comparableData(type, b.data) &&
    fields.every((field) => comparable(a[field]) === comparable(b[field]))
  );
}

function comparableData(type: string, data: string): string {
  if (TYPES_WITH_HOSTNAME_DATA.has(type) && data !== ".") {
    return normalizeHost(data.replace(/\.$/, ""));
  }
  if (type === "AAAA") {
    return canonicalIPv6(data) ?? data;
  }
  if (type === "DS" || type === "TLSA") {
    return data.toLowerCase();
  }
  return type === "TXT" ? txtValue(data) : data;
}

function canonicalIPv6(address: string): string | undefined {
  return isIP(address) === 6 && isUnscopedIP(address)
    ? new URL(`http://[${address}]`).hostname
    : undefined;
}

/**
 * Whether the record's value contains `text`, ignoring case, in any spelling
 * that means the same. A hostname is also compared with its final dot, so the
 * dot is never stripped from `text`: `192.0.2.` must not match `192.0.20.1`.
 */
export function dataContains(record: DNSRecord, text: string): boolean {
  const type = record.type.toUpperCase();
  const stored = [record.data, comparableData(type, record.data)];
  if (TYPES_WITH_HOSTNAME_DATA.has(type)) {
    stored.push(`${comparableData(type, record.data)}.`);
  }
  const wanted = text === "" ? [""] : [text, normalizeHost(text), canonicalIPv6(text) ?? text];
  return stored.some((value) =>
    wanted.some((spelling) => value.toLowerCase().includes(spelling.toLowerCase())),
  );
}

function comparable(value: unknown): string {
  return String(value).toLowerCase();
}

/** Underscores are allowed: CNAME targets such as `_acme-challenge.example.net` are common. */
const LABEL = "[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?";
const HOSTNAME_DATA = new RegExp(`^(?=.{1,253}$)${LABEL}(?:\\.${LABEL})*$`, "i");

/** `.` is the RFC 7505 null MX and the SRV "service not available" target. */
function isHostnameData(type: string, data: string): boolean {
  if (data === "@") {
    return true;
  }
  if (data === ".") {
    return type === "MX" || type === "SRV";
  }
  const hasWhitespace = /\s/.test(data);
  return !hasWhitespace && HOSTNAME_DATA.test(domainToASCII(data.replace(/\.$/, "")));
}

/**
 * Checks rules that span several fields before the request is sent, so the
 * model gets an actionable message instead of a bare API 400.
 */
export function validateRecord(record: DNSRecord): void {
  const type = record.type.toUpperCase();
  const required = REQUIRED_FIELDS[type] ?? [];
  const missing = required.filter((field) => record[field] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `${record.type} records require ${required.join(", ")}; missing: ${missing.join(", ")}`,
    );
  }

  if (type === "A" && isIP(record.data) !== 4) {
    throw new Error(`A records need an IPv4 address as data, got "${record.data}"`);
  }
  if (type === "AAAA" && !(isIP(record.data) === 6 && isUnscopedIP(record.data))) {
    throw new Error(`AAAA records need an IPv6 address as data, got "${record.data}"`);
  }
  if (TYPES_WITH_HOSTNAME_DATA.has(type) && !isHostnameData(type, record.data)) {
    throw new Error(
      `${record.type} records need a hostname as data, e.g. 'mail.example.com', got "${record.data}"`,
    );
  }
  if (type === "DS" && typeof record.tag !== "number") {
    throw new Error("DS records need tag as a number: the key tag of the referenced DNSKEY");
  }
  if (type === "CAA" && !isCaaTag(record.tag)) {
    throw new Error(
      `CAA records need tag ${CAA_TAGS.join(", ")}, the only property tags Domeneshop stores, got ${JSON.stringify(record.tag)}`,
    );
  }
}

function isCaaTag(tag: unknown): boolean {
  return typeof tag === "string" && (CAA_TAGS as readonly string[]).includes(tag.toLowerCase());
}

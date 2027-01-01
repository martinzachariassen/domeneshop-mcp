import { z } from "zod";
import type { DNSRecord, Domain, DomeneshopClient } from "../../domeneshop/index.js";
import { RECORD_TYPES } from "../../domeneshop/index.js";
import { additive, destructive, readOnly } from "../annotations.js";
import { mapConcurrently } from "../concurrency.js";
import { isDnsManagedHere, normalizeHost } from "../emailDns.js";
import {
  domainIdField,
  hostField,
  optionalFilter,
  recordIdField,
  ttlField,
  uintField,
} from "../fields.js";
import {
  deletedRecordOutput,
  dnsRecordOutput,
  foundRecordsOutput,
  replacedRecordOutput,
} from "../outputs.js";
import {
  assertSameHostAndType,
  dataContains,
  isSameRecord,
  mergeRecord,
  pickRecord,
  RECORD_FIELDS,
  validateRecord,
} from "../records.js";
import type { ToolRegistrar } from "../registry.js";
import { jsonResult, listResult } from "../result.js";
import { toolHandler } from "../tool.js";
import { keepingOldValues } from "../uncertainWrite.js";
import { inTurn } from "../writeQueue.js";

const MAX_DOMAINS_READ_AT_ONCE = 4;

const recordFieldsShape = {
  host: hostField("the host/subdomain the record applies to, e.g. 'www' or '@' for the root"),
  type: z.enum(RECORD_TYPES).describe("the record type"),
  data: z
    .string()
    .min(1)
    .refine((data) => data.trim() !== "", { message: "must not be blank" })
    .describe(
      "the record's main value: an IPv4 address for A, an IPv6 address for AAAA, a hostname for ANAME/CNAME/MX/NS/SRV, free text for TXT, the CAA property value, or the hex hash for DS/TLSA",
    ),
  ttl: ttlField.optional(),
  priority: uintField(65535)
    .optional()
    .describe("required for MX and SRV: preference value 0-65535, lower is tried first"),
  weight: uintField(65535)
    .optional()
    .describe("required for SRV: relative weight 0-65535 among records with the same priority"),
  port: uintField(65535)
    .optional()
    .describe("required for SRV: the port 0-65535 the service is found on"),
  usage: uintField(3)
    .optional()
    .describe("required for TLSA: certificate usage (0 PKIX-TA, 1 PKIX-EE, 2 DANE-TA, 3 DANE-EE)"),
  selector: uintField(1)
    .optional()
    .describe(
      "required for TLSA: what the hash is taken from (0 full certificate, 1 subject public key)",
    ),
  dtype: uintField(2)
    .optional()
    .describe(
      "required for TLSA: matching type of the hash in data (0 exact match, 1 SHA-256, 2 SHA-512)",
    ),
  alg: uintField(255)
    .optional()
    .describe("required for DS: the DNSSEC signing algorithm number, 0-255"),
  digest: uintField(255)
    .optional()
    .describe("required for DS: digest type of the hash in data (1 SHA-1, 2 SHA-256, 4 SHA-384)"),
  flags: uintField(255)
    .optional()
    .describe("required for CAA: 128 to mark the property critical, otherwise 0"),
  tag: z
    .union([uintField(65535), z.string().trim().min(1)])
    .optional()
    .describe(
      "required for DS as a number (the key tag 0-65535 of the referenced DNSKEY) and for CAA as the property tag: issue, issuewild or iodef",
    ),
};

const recordInput = z.strictObject({ domain_id: domainIdField, ...recordFieldsShape });

/**
 * Reads the record back after a write so the model sees what the API
 * actually stored (defaults included). The write already succeeded, so a
 * failed read falls back to what was sent instead of reporting an error.
 */
async function readBack(
  client: DomeneshopClient,
  domainId: number,
  recordId: number,
  sent: DNSRecord,
  signal: AbortSignal,
): Promise<DNSRecord> {
  try {
    return await client.dns.get(domainId, recordId, { signal });
  } catch {
    return { ...sent, id: recordId };
  }
}

/** Compares the host here, since the API's own filter only finds the exact stored spelling. */
async function findRecords(
  client: DomeneshopClient,
  domainId: number,
  host: string,
  type: string,
  signal: AbortSignal,
): Promise<DNSRecord[]> {
  const records = await client.dns.list(domainId, { type }, { signal });
  return records.filter(
    (record) =>
      normalizeHost(record.host) === normalizeHost(host) && record.type.toUpperCase() === type,
  );
}

interface RecordFilter {
  data: string;
  host: string;
  type: string | undefined;
}

type DomainSearch = { domain: Domain; records: DNSRecord[] } | { domain: Domain; error: unknown };

async function searchDomain(
  client: DomeneshopClient,
  domain: Domain,
  filter: RecordFilter,
  signal: AbortSignal,
): Promise<DomainSearch> {
  try {
    const records = await client.dns.list(domain.id, { type: filter.type }, { signal });
    const matching = records.filter(
      (record) =>
        dataContains(record, filter.data) &&
        (filter.host === "" || normalizeHost(record.host) === normalizeHost(filter.host)),
    );
    return { domain, records: matching };
  } catch (error) {
    signal.throwIfAborted();
    return { domain, error };
  }
}

export function registerDNSTools(server: ToolRegistrar, client: DomeneshopClient): void {
  server.registerTool(
    "list_dns_records",
    {
      description: "List DNS records for a domain, optionally filtered by host and/or record type.",
      inputSchema: z.strictObject({
        domain_id: domainIdField,
        host: z
          .string()
          .trim()
          .optional()
          .describe("only return records for this host/subdomain, e.g. 'www' or '@'"),
        type: optionalFilter(RECORD_TYPES).describe("only return records of this type"),
      }),
      outputSchema: z.object({ records: z.array(dnsRecordOutput) }),
      ...readOnly("List DNS records"),
    },
    toolHandler(async ({ domain_id, host, type }, { signal }) => {
      const records = await client.dns.list(domain_id, { host, type }, { signal });
      return listResult("records", records);
    }),
  );

  server.registerTool(
    "find_dns_records",
    {
      description:
        "Find DNS records across all domains on the account, e.g. every name that points to an IP address or uses a mail provider. " +
        "Give at least one of data, host and type; a record must match all that are given. " +
        "Reads every domain, so use list_dns_records when the domain is known. " +
        "Domains that could not be read are listed in 'failed': the result is incomplete if there are any. " +
        "Records with dns_managed_here false are stored but not in use, since the domain's DNS is managed elsewhere.",
      inputSchema: z.strictObject({
        data: z
          .string()
          .trim()
          .optional()
          .describe(
            "text the record's value must contain, ignoring case, e.g. an IP address or hostname; 192.0.2.1 also matches 192.0.2.10",
          ),
        host: z
          .string()
          .trim()
          .optional()
          .describe("the exact host/subdomain, ignoring case, e.g. 'www' or '@' for the root"),
        type: optionalFilter(RECORD_TYPES).describe("only find records of this type"),
      }),
      outputSchema: foundRecordsOutput,
      ...readOnly("Find DNS records"),
    },
    toolHandler(async ({ data = "", host = "", type }, { signal }) => {
      if (!data && !host && !type) {
        throw new Error("find_dns_records needs at least one filter: data, host or type");
      }
      const domains = await client.domains.list(undefined, { signal });
      const searches = await mapConcurrently(domains, MAX_DOMAINS_READ_AT_ONCE, (domain) =>
        searchDomain(client, domain, { data, host, type: type || undefined }, signal),
      );
      const failures = searches.filter((search) => "error" in search);
      const [firstFailure] = failures;
      if (firstFailure && failures.length === domains.length) {
        throw firstFailure.error;
      }
      return jsonResult({
        domains_searched: domains.length - failures.length,
        records: searches.flatMap((search) =>
          "records" in search
            ? search.records.map((record) => ({
                domain_id: search.domain.id,
                domain: search.domain.domain,
                dns_managed_here: isDnsManagedHere(search.domain),
                ...record,
              }))
            : [],
        ),
        failed: failures.map(({ domain, error }) => ({
          domain_id: domain.id,
          domain: domain.domain,
          error: error instanceof Error ? error.message : String(error),
        })),
      });
    }),
  );

  server.registerTool(
    "get_dns_record",
    {
      description: "Get a single DNS record by ID.",
      inputSchema: z.strictObject({ domain_id: domainIdField, record_id: recordIdField }),
      outputSchema: dnsRecordOutput,
      ...readOnly("Get DNS record"),
    },
    toolHandler(async ({ domain_id, record_id }, { signal }) => {
      const record = await client.dns.get(domain_id, record_id, { signal });
      return jsonResult(record);
    }),
  );

  server.registerTool(
    "create_dns_record",
    {
      description:
        "Create a new DNS record for a domain. A host can have several records of one type with different values, " +
        "but creating one that already exists fails without changing anything. Returns the stored record, including its new ID.",
      inputSchema: recordInput,
      outputSchema: dnsRecordOutput,
      ...additive("Create DNS record"),
    },
    toolHandler(async (args, { signal }) => {
      const record = pickRecord(args);
      validateRecord(record);
      return inTurn(client, args.domain_id, signal, async () => {
        const existing = await findRecords(client, args.domain_id, args.host, args.type, signal);
        const duplicate = existing.find((candidate) => isSameRecord(candidate, record));
        if (duplicate) {
          throw new Error(
            `This ${args.type} record for ${args.host} already exists (ID ${String(duplicate.id)}), so nothing was created. ` +
              "To change its ttl, use patch_dns_record.",
          );
        }
        const id = await client.dns.create(args.domain_id, record, { signal });
        return jsonResult(await readBack(client, args.domain_id, id, record, signal));
      });
    }),
  );

  server.registerTool(
    "update_dns_record",
    {
      description:
        "Replace an existing DNS record. This overwrites the whole record, " +
        "so send every field it should keep: any omitted field is dropped, and " +
        "leaving out ttl resets it to the default 3600 seconds. " +
        "To change only some fields, use patch_dns_record instead. " +
        "The host and type must be the stored ones, since they cannot be changed: " +
        "delete the record and create a new one instead. " +
        "Returns the stored record, with the values it replaced in 'previous'.",
      inputSchema: recordInput.extend({
        record_id: recordIdField.describe("the DNS record ID to update, from list_dns_records"),
      }),
      outputSchema: replacedRecordOutput,
      ...destructive("Replace DNS record"),
    },
    toolHandler(async (args, { signal }) => {
      const record = pickRecord(args);
      validateRecord(record);
      return inTurn(client, args.domain_id, signal, async () => {
        const previous = await client.dns.get(args.domain_id, args.record_id, { signal });
        assertSameHostAndType(previous, record);
        const replacement = { ...record, host: previous.host, type: previous.type };
        await keepingOldValues(previous, () =>
          client.dns.update(args.domain_id, args.record_id, replacement, { signal }),
        );
        const stored = await readBack(client, args.domain_id, args.record_id, replacement, signal);
        return jsonResult({ ...stored, previous });
      });
    }),
  );

  server.registerTool(
    "patch_dns_record",
    {
      description:
        "Change only some fields of an existing DNS record, e.g. just data or ttl. " +
        "The current record is read first and every field you leave out keeps its stored value. " +
        "Give at least one field to change. The host and type cannot be changed: " +
        "delete the record and create a new one instead. " +
        "Prefer this over update_dns_record. Returns the stored record, with the values it replaced in 'previous'.",
      inputSchema: z.strictObject({
        domain_id: domainIdField,
        record_id: recordIdField.describe("the DNS record ID to change, from list_dns_records"),
        ...z.object(recordFieldsShape).partial().shape,
      }),
      outputSchema: replacedRecordOutput,
      ...destructive("Patch DNS record"),
    },
    toolHandler(async (args, { signal }) => {
      if (RECORD_FIELDS.every((field) => args[field] === undefined)) {
        throw new Error(
          `patch_dns_record needs at least one field to change: ${RECORD_FIELDS.join(", ")}`,
        );
      }
      return inTurn(client, args.domain_id, signal, async () => {
        const previous = await client.dns.get(args.domain_id, args.record_id, { signal });
        assertSameHostAndType(previous, args);
        const record = mergeRecord(previous, args);
        validateRecord(record);
        await keepingOldValues(previous, () =>
          client.dns.update(args.domain_id, args.record_id, record, { signal }),
        );
        const stored = await readBack(client, args.domain_id, args.record_id, record, signal);
        return jsonResult({ ...stored, previous });
      });
    }),
  );

  server.registerTool(
    "upsert_dns_record",
    {
      description:
        "Make sure a host has exactly this record of the given type: updates the existing record for that host and type, or creates one if there is none. " +
        "When updating, optional fields you leave out (e.g. ttl, priority) keep their stored value. " +
        "Fails without changing anything if the host already has several records of that type (common for MX and TXT), " +
        "or a TXT record with another value, since that may serve another purpose; " +
        "then use patch_dns_record with a record_id, or create_dns_record to add another. " +
        'Returns { action: "created" | "updated", record }, and when updated the values it replaced in \'previous\'.',
      inputSchema: recordInput,
      outputSchema: z.object({
        action: z.enum(["created", "updated"]),
        record: dnsRecordOutput,
        previous: dnsRecordOutput.optional(),
      }),
      ...destructive("Create or update DNS record"),
    },
    toolHandler(async (args, { signal }) => {
      const record = pickRecord(args);
      return inTurn(client, args.domain_id, signal, async () => {
        const matches = await findRecords(client, args.domain_id, args.host, args.type, signal);

        if (matches.length > 1) {
          const ids = matches.map((r) => String(r.id)).join(", ");
          throw new Error(
            `${args.host} has ${String(matches.length)} ${args.type} records (IDs ${ids}), so it is ambiguous which to update. ` +
              "Use patch_dns_record with one of these record_id values, or create_dns_record to add another.",
          );
        }

        const existing = matches[0];
        if (existing && args.type === "TXT" && !isSameRecord(existing, record)) {
          throw new Error(
            `${args.host} already has a TXT record with another value (record_id ${String(existing.id)}): ${existing.data}. Nothing was changed. ` +
              "To replace it, use patch_dns_record with that record_id. To keep it and add the new one, use create_dns_record.",
          );
        }
        if (existing?.id !== undefined) {
          const merged = mergeRecord(existing, record);
          validateRecord(merged);
          const id = existing.id;
          await keepingOldValues(existing, () =>
            client.dns.update(args.domain_id, id, merged, { signal }),
          );
          const stored = await readBack(client, args.domain_id, id, merged, signal);
          return jsonResult({ action: "updated", record: stored, previous: existing });
        }

        validateRecord(record);
        const id = await client.dns.create(args.domain_id, record, { signal });
        const stored = await readBack(client, args.domain_id, id, record, signal);
        return jsonResult({ action: "created", record: stored });
      });
    }),
  );

  server.registerTool(
    "delete_dns_record",
    {
      description:
        "Delete a DNS record. Returns the deleted record in 'deleted', so create_dns_record can restore it under a new ID.",
      inputSchema: z.strictObject({
        domain_id: domainIdField,
        record_id: recordIdField.describe("the DNS record ID to delete, from list_dns_records"),
      }),
      outputSchema: deletedRecordOutput,
      ...destructive("Delete DNS record"),
    },
    toolHandler(async ({ domain_id, record_id }, { signal }) => {
      return inTurn(client, domain_id, signal, async () => {
        const deleted = await client.dns.get(domain_id, record_id, { signal });
        await keepingOldValues(deleted, () => client.dns.delete(domain_id, record_id, { signal }));
        const message = `DNS record ${String(record_id)} deleted from domain ${String(domain_id)}.`;
        return jsonResult({ message, deleted });
      });
    }),
  );
}

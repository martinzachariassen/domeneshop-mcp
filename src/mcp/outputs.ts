import { z } from "zod";
import { CHECK_STATUSES, EMAIL_CHECKS } from "./emailDns.js";

/**
 * Output schemas for the tools' `structuredContent`. Only fields the API
 * always returns are required, and every object is loose, so a new or missing
 * field never fails output validation.
 */
export const domainOutput = z.looseObject({
  id: z.number(),
  domain: z.string(),
  expiry_date: z.string().optional(),
  registered_date: z.string().optional(),
  renew: z.boolean().optional(),
  registrant: z.string().optional(),
  status: z.string().optional(),
  nameservers: z.array(z.string()).optional(),
  services: z.looseObject({}).optional(),
});

export const dnsRecordOutput = z.looseObject({
  id: z.number().optional(),
  host: z.string(),
  type: z.string(),
  data: z.string(),
  ttl: z.number().optional(),
  priority: z.number().optional(),
  weight: z.number().optional(),
  port: z.number().optional(),
  usage: z.number().optional(),
  selector: z.number().optional(),
  dtype: z.number().optional(),
  alg: z.number().optional(),
  digest: z.number().optional(),
  flags: z.number().optional(),
  tag: z.union([z.number(), z.string()]).optional(),
});

export const replacedRecordOutput = dnsRecordOutput.extend({ previous: dnsRecordOutput });

export const foundRecordsOutput = z.looseObject({
  domains_searched: z.number(),
  records: z.array(
    dnsRecordOutput.extend({
      domain_id: z.number(),
      domain: z.string(),
      dns_managed_here: z.boolean(),
    }),
  ),
  failed: z.array(z.looseObject({ domain_id: z.number(), domain: z.string(), error: z.string() })),
});

export const deletedRecordOutput = z.looseObject({
  message: z.string(),
  deleted: dnsRecordOutput,
});

export const forwardOutput = z.looseObject({
  host: z.string(),
  url: z.string(),
  frame: z.boolean().optional(),
});

export const replacedForwardOutput = forwardOutput.extend({ previous: forwardOutput });

export const deletedForwardOutput = z.looseObject({
  message: z.string(),
  deleted: forwardOutput,
});

export const invoiceOutput = z.looseObject({
  id: z.number(),
  type: z.string().optional(),
  amount: z.number().optional(),
  currency: z.string().optional(),
  due_date: z.string().nullable().optional(),
  issued_date: z.string().optional(),
  paid_date: z.string().nullable().optional(),
  status: z.string().optional(),
  url: z.string().optional(),
});

export const emailDnsOutput = z.looseObject({
  domain: z.string(),
  dns_managed_here: z.boolean(),
  nameservers: z.array(z.string()),
  note: z.string(),
  checks: z.array(
    z.looseObject({
      check: z.enum(EMAIL_CHECKS),
      status: z.enum(CHECK_STATUSES),
      message: z.string(),
      records: z.array(dnsRecordOutput),
    }),
  ),
});

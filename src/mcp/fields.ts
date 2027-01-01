import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { z } from "zod";

export const domainIdField = z
  .number()
  .int()
  .positive()
  .describe("the Domeneshop domain ID, from list_domains");

export const recordIdField = z
  .number()
  .int()
  .positive()
  .describe("the DNS record ID, from list_dns_records");

export const invoiceIdField = z
  .number()
  .int()
  .positive()
  .describe("the invoice ID, from list_invoices");

/**
 * A non-blank host relative to the domain. An empty host would turn
 * `/forwards/{host}` into the list endpoint, and a trailing dot would make
 * `www.` a different host from `www` (or `.`/`..` a path segment).
 */
export function hostField(description: string) {
  return z
    .string()
    .trim()
    .min(1, { message: "must not be empty; use '@' for the root" })
    .refine((host) => !host.endsWith("."), {
      message: "must be relative to the domain without a trailing dot, e.g. 'www' or '@'",
    })
    .describe(description);
}

export const ttlField = z
  .number()
  .int()
  .min(60)
  .max(604800)
  .multipleOf(60)
  .describe(
    "time-to-live in seconds, 60-604800, must be a multiple of 60; if omitted, a new record gets 3600 and an existing one keeps its value",
  );

export function uintField(max: number) {
  return z.number().int().min(0).max(max);
}

export const forwardUrlField = z
  .url({ protocol: /^(https?|ftp)$/ })
  .describe(
    "the destination URL to forward requests to, including the scheme: http://, https:// or ftp://",
  );

export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/** Joins without spaces: the dynamic DNS endpoint would take a space after a comma verbatim. */
export function joinList(parts: readonly string[]): string {
  return parts.join(",");
}

const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

/**
 * Splits a comma-separated hostname list into the form the dynamic DNS
 * endpoint expects: ASCII (punycode for IDNs) without a trailing dot.
 * Entries that are not valid hostnames come back as "".
 */
export function hostnameList(value: string): string[] {
  return splitList(value).map((name) => {
    const ascii = domainToASCII(name.replace(/\.$/, ""));
    const isIPAddressForm = isIP(ascii) !== 0;
    return HOSTNAME.test(ascii) && !isIPAddressForm ? ascii : "";
  });
}

export const hostnameListField = z
  .string()
  .refine((value) => splitList(value).length > 0, { message: "must name at least one hostname" })
  .refine((value) => hostnameList(value).every((name) => name !== ""), {
    message: "must be valid hostnames, e.g. 'home.example.com', separated by commas",
  })
  .describe(
    "the fully qualified hostname to update, e.g. 'home.example.com'; several hostnames can be updated at once by separating them with commas",
  );

/** An IP address without an IPv6 zone suffix such as `%eth0`, which only means something locally. */
export function isUnscopedIP(value: string): boolean {
  return isIP(value) !== 0 && !value.includes("%");
}

/** Accepts "" as omitted, since some models send "" for "not set". */
export const ipListField = z
  .string()
  .refine(
    (value) => {
      const parts = splitList(value);
      return parts.length <= 9 && parts.every(isUnscopedIP);
    },
    { message: "must be an IPv4 or IPv6 address, or up to 9 of them separated by commas" },
  )
  .describe(
    "the IP address to set, IPv4 or IPv6; up to 9 addresses may be comma-separated, e.g. '192.0.2.1,2001:db8::1'. If omitted or empty, Domeneshop uses the caller's apparent IP",
  );

/** Also accepts "", which some models send for "no filter"; the HTTP layer drops it. */
export function optionalFilter<const T extends readonly [string, ...string[]]>(values: T) {
  return z.union([z.enum(values), z.literal("")]).optional();
}

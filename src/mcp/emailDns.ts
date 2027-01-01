import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import type { DNSRecord, Domain } from "../domeneshop/index.js";
import { spfFindings } from "./spf.js";

export const EMAIL_CHECKS = ["mx", "spf", "dkim", "dmarc"] as const;

/** From best to worst; a check reports the worst status among its findings. */
export const CHECK_STATUSES = ["pass", "info", "warning", "fail"] as const;

type CheckStatus = (typeof CHECK_STATUSES)[number];

export interface EmailCheck {
  check: (typeof EMAIL_CHECKS)[number];
  status: CheckStatus;
  message: string;
  records: DNSRecord[];
}

export interface Finding {
  status: CheckStatus;
  message: string;
}

const DMARC_POLICIES: ReadonlySet<string> = new Set(["none", "quarantine", "reject"]);
const ADDRESS_TYPES: ReadonlySet<string> = new Set(["A", "AAAA", "ANAME"]);

/**
 * Whether the records stored at Domeneshop are the ones the domain uses. Both
 * fields are optional in the API, so only positive evidence counts against it.
 */
export function isDnsManagedHere(domain: Domain): boolean {
  if (domain.services?.dns === false) {
    return false;
  }
  const nameservers = domain.nameservers ?? [];
  return nameservers.length === 0 || nameservers.some((name) => /\.hyp\.net\.?$/i.test(name));
}

export function checkEmailDns(domain: string, records: readonly DNSRecord[]): EmailCheck[] {
  const mx = recordsAt(records, "@", "MX");
  const receivesMail = mx.some((record) => !isNullMx(record));
  return [
    checkMx(domain, mx, records),
    checkSpf(records, receivesMail),
    checkDkim(records, receivesMail),
    checkDmarc(records, receivesMail),
  ];
}

/** Joins the quoted chunks of a long TXT value, e.g. `"v=DKIM1; p=MIIB" "IjAN"`, without a separator. */
export function txtValue(data: string): string {
  const value = data.trim();
  if (!/^"(?:[^"\\]|\\.)*"(?:\s*"(?:[^"\\]|\\.)*")*$/.test(value)) {
    return value;
  }
  return [...value.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
    .map((match) => (match[1] ?? "").replace(/\\(.)/g, "$1"))
    .join("");
}

function checkMx(domain: string, mx: DNSRecord[], records: readonly DNSRecord[]): EmailCheck {
  if (mx.length === 0) {
    const hasAddress = records.some(
      (record) => normalizeHost(record.host) === "@" && isAddress(record),
    );
    return summarize("mx", mx, [
      {
        status: "info",
        message: hasAddress
          ? "No MX record, so senders try the address of the domain itself. If it should receive no email, add a null MX record: priority 0 and data '.'."
          : "No MX record, so the domain is not set up to receive email.",
      },
    ]);
  }
  if (mx.every(isNullMx)) {
    return summarize("mx", mx, [
      { status: "pass", message: "A null MX record declares that the domain receives no email." },
    ]);
  }

  const findings: Finding[] = [];
  if (mx.some(isNullMx)) {
    findings.push({
      status: "fail",
      message: "A null MX record ('.') must be the only MX record; remove it or the others.",
    });
  }
  for (const record of mx.filter((candidate) => !isNullMx(candidate))) {
    const problem = mxTargetProblem(domain, record.data, records);
    if (problem !== undefined) {
      findings.push({ status: "fail", message: problem });
    }
  }
  return summarize("mx", mx, findings, `${count(mx.length, "MX record")} found.`);
}

function mxTargetProblem(
  domain: string,
  target: string,
  records: readonly DNSRecord[],
): string | undefined {
  if (isIP(target) !== 0) {
    return `MX target ${target} is an IP address; it must be a hostname.`;
  }
  const host = hostInZone(domain, target);
  if (host === undefined || isDelegated(host, records)) {
    return undefined;
  }
  const answers = recordsAnswering(host, records);
  if (answers.some((record) => hasType(record, "CNAME"))) {
    return `MX target ${target} is a CNAME; it must have its own A or AAAA record.`;
  }
  return answers.some(isAddress)
    ? undefined
    : `MX target ${target} has no A or AAAA record in this zone.`;
}

function checkSpf(records: readonly DNSRecord[], receivesMail: boolean): EmailCheck {
  const spf = recordsAt(records, "@", "TXT").filter((record) =>
    /^v=spf1(?: |$)/i.test(txtValue(record.data)),
  );
  const [record] = spf;
  if (record === undefined) {
    return summarize("spf", spf, [
      {
        status: "warning",
        message: receivesMail
          ? "No SPF record, so receivers cannot tell which servers may send for the domain. Use the value from the email provider."
          : "No SPF record. If the domain sends no email, add the TXT record 'v=spf1 -all' so nobody can send as it.",
      },
    ]);
  }
  if (spf.length > 1) {
    return summarize("spf", spf, [
      {
        status: "fail",
        message: `${String(spf.length)} SPF records found; receivers reject that as an error. Merge them into one.`,
      },
    ]);
  }
  return summarize(
    "spf",
    spf,
    spfFindings(txtValue(record.data)),
    "One SPF record found. Included records are not followed, so their DNS lookups are not counted.",
  );
}

function checkDkim(records: readonly DNSRecord[], receivesMail: boolean): EmailCheck {
  const keys = records.filter(
    (record) => hasType(record, "TXT") && isDkimSelector(normalizeHost(record.host)),
  );
  const delegated = records.filter((record) => {
    const host = normalizeHost(record.host);
    return (
      (hasType(record, "CNAME") && isDkimSelector(host)) ||
      (hasType(record, "NS") && (isDkimSelector(host) || host === "_domainkey"))
    );
  });
  const found = [...keys, ...delegated];
  const usable = keys.filter((record) => isUsableDkimKey(parseTags(txtValue(record.data))));

  if (usable.length > 0) {
    return summarize("dkim", found, [], `${count(usable.length, "DKIM key")} found.`);
  }
  if (delegated.length > 0) {
    return summarize("dkim", found, [
      {
        status: "info",
        message:
          "DKIM is delegated to another zone with CNAME or NS. The key there was not looked up.",
      },
    ]);
  }
  const allRevoked =
    keys.length > 0 && keys.every((record) => parseTags(txtValue(record.data)).get("p") === "");
  if (allRevoked && !receivesMail) {
    return summarize(
      "dkim",
      found,
      [],
      "The DKIM keys are revoked (empty 'p='), which fits a domain that sends no email.",
    );
  }
  if (keys.length > 0) {
    return summarize("dkim", found, [
      {
        status: "warning",
        message:
          "The DKIM records have no public key (empty, missing or invalid 'p=', or a 'v=' other than DKIM1), so none is usable.",
      },
    ]);
  }
  return summarize("dkim", found, [
    receivesMail
      ? {
          status: "warning",
          message: "No DKIM key found. Turn on DKIM at the email provider and add its record.",
        }
      : { status: "info", message: "No DKIM key found. Only needed if the domain sends email." },
  ]);
}

function checkDmarc(records: readonly DNSRecord[], receivesMail: boolean): EmailCheck {
  const dmarc = recordsAt(records, "_dmarc", "TXT").filter((record) =>
    /^[vV]\s*=\s*DMARC1\s*(?:;|$)/.test(txtValue(record.data)),
  );
  const [record] = dmarc;
  if (record === undefined) {
    const malformed = recordsAt(records, "_dmarc", "TXT").filter((candidate) =>
      /\bv\s*=\s*DMARC1\b/i.test(txtValue(candidate.data)),
    );
    if (malformed.length > 0) {
      return summarize("dmarc", malformed, [
        {
          status: "fail",
          message:
            "Receivers ignore the DMARC record because it does not start with exactly 'v=DMARC1;' (uppercase DMARC1).",
        },
      ]);
    }
    const delegated = [
      ...recordsAt(records, "_dmarc", "CNAME"),
      ...recordsAt(records, "_dmarc", "NS"),
    ];
    if (delegated.length > 0) {
      return summarize("dmarc", delegated, [
        {
          status: "info",
          message: "DMARC is delegated to another zone. The policy there was not looked up.",
        },
      ]);
    }
    return summarize("dmarc", dmarc, [
      {
        status: "warning",
        message: receivesMail
          ? "No DMARC record. Add a TXT record on '_dmarc', e.g. 'v=DMARC1; p=none; rua=mailto:<address>', and tighten the policy once reports look right."
          : "No DMARC record. If the domain sends no email, add the TXT record 'v=DMARC1; p=reject' on '_dmarc'.",
      },
    ]);
  }
  if (dmarc.length > 1) {
    return summarize("dmarc", dmarc, [
      {
        status: "fail",
        message: `${String(dmarc.length)} DMARC records found; receivers then ignore them all. Keep one.`,
      },
    ]);
  }

  const tags = parseTags(txtValue(record.data));
  return summarize(
    "dmarc",
    dmarc,
    dmarcFindings(tags),
    `DMARC is enforced with p=${tags.get("p")?.toLowerCase() ?? ""}.`,
  );
}

function dmarcFindings(tags: ReadonlyMap<string, string>): Finding[] {
  const findings: Finding[] = [];
  const reportUris = (tags.get("rua") ?? "")
    .split(",")
    .map((uri) => uri.trim())
    .filter((uri) => uri !== "");
  const invalidUris = reportUris.filter((uri) => !isReportUri(uri));
  const policy = tags.get("p")?.toLowerCase();
  const policyProblems = invalidPolicies(tags);

  if (policyProblems.length > 0) {
    const problem = `The DMARC record needs a policy of p=none, p=quarantine or p=reject (${policyProblems.join(", ")})`;
    findings.push(
      reportUris.length > invalidUris.length
        ? {
            status: "warning",
            message: `${problem}; until then receivers act as if it said p=none.`,
          }
        : { status: "fail", message: `${problem}; until then receivers do not apply DMARC.` },
    );
  } else if (policy === "none") {
    findings.push({
      status: "warning",
      message:
        "The DMARC policy is p=none, which only monitors; move to p=quarantine or p=reject when reports look right.",
    });
  } else {
    findings.push(...weakenedEnforcement(tags));
  }

  if (invalidUris.length > 0) {
    findings.push({
      status: "warning",
      message: `The 'rua' tag has invalid report addresses (${invalidUris.join(", ")}); write them as mailto:<address>.`,
    });
  }
  if (reportUris.length === 0) {
    findings.push({
      status: "info",
      message: "The DMARC record has no 'rua' address, so no reports are sent.",
    });
  }
  return findings;
}

/** RFC 9989 section 4.10.1 treats an invalid `sp` or `np` like a missing `p`. */
function invalidPolicies(tags: ReadonlyMap<string, string>): string[] {
  const problems = tags.has("p") ? [] : ["p is missing"];
  for (const name of ["p", "sp", "np"]) {
    const value = tags.get(name);
    if (value !== undefined && !DMARC_POLICIES.has(value.toLowerCase())) {
      problems.push(`${name}=${value} is invalid`);
    }
  }
  return problems;
}

function weakenedEnforcement(tags: ReadonlyMap<string, string>): Finding[] {
  const findings: Finding[] = [];
  if (tags.get("t")?.toLowerCase() === "y") {
    findings.push({
      status: "warning",
      message:
        "The DMARC record is in test mode (t=y), so receivers apply a weaker policy than it states; remove t=y to enforce it.",
    });
  }
  if (tags.get("pct") === "0") {
    findings.push({
      status: "warning",
      message:
        "The DMARC record has pct=0, which tells some receivers not to apply the policy; remove it to enforce the policy.",
    });
  }
  const unprotected = ["sp", "np"].filter((name) => tags.get(name)?.toLowerCase() === "none");
  if (unprotected.length > 0) {
    findings.push({
      status: "warning",
      message: `Not all subdomains are protected because of ${unprotected.map((name) => `${name}=none`).join(" and ")}.`,
    });
  }
  return findings;
}

/** RFC 7489 allowed a size limit such as `!10m` after the address; receivers now skip it. */
function isReportUri(value: string): boolean {
  const uri = value.replace(/!\d+[kmgt]?$/i, "");
  return /^mailto:/i.test(uri) ? /^mailto:[^\s@]+@[^\s@]+$/i.test(uri) : URL.canParse(uri);
}

function summarize(
  check: EmailCheck["check"],
  records: DNSRecord[],
  findings: readonly Finding[],
  passMessage = "",
): EmailCheck {
  const worst = Math.max(0, ...findings.map((finding) => CHECK_STATUSES.indexOf(finding.status)));
  return {
    check,
    status: CHECK_STATUSES[worst] ?? "pass",
    message: findings.map((finding) => finding.message).join(" ") || passMessage,
    records,
  };
}

/** Parses the `tag=value; tag=value` syntax DKIM and DMARC share. */
function parseTags(value: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const part of value.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0) {
      tags.set(part.slice(0, separator).trim().toLowerCase(), part.slice(separator + 1).trim());
    }
  }
  return tags;
}

function recordsAt(records: readonly DNSRecord[], host: string, type: string): DNSRecord[] {
  return records.filter((record) => normalizeHost(record.host) === host && hasType(record, type));
}

function hasType(record: DNSRecord, type: string): boolean {
  return record.type.toUpperCase() === type;
}

/** Converts only non-ASCII hosts: `domainToASCII` reads a numeric label as an IPv4 address. */
export function normalizeHost(host: string): string {
  const name = host.trim().toLowerCase() || "@";
  const isAscii = /^[!-~]+$/.test(name);
  return isAscii ? name : domainToASCII(name) || name;
}

function isAddress(record: DNSRecord): boolean {
  return ADDRESS_TYPES.has(record.type.toUpperCase());
}

function isNullMx(record: DNSRecord): boolean {
  return record.data.trim() === ".";
}

/** RFC 6376 section 3.6.1: `v` is optional, but must be DKIM1, and `p` is base64 with optional spaces. */
function isUsableDkimKey(tags: ReadonlyMap<string, string>): boolean {
  const version = tags.get("v") ?? "DKIM1";
  const key = (tags.get("p") ?? "").replaceAll(/\s/g, "");
  return version === "DKIM1" && /^[a-z0-9+/]+=*$/i.test(key);
}

function isDkimSelector(host: string): boolean {
  return host.endsWith("._domainkey");
}

/** The host relative to the domain, or `undefined` for a name outside it. */
function hostInZone(domain: string, name: string): string | undefined {
  const zone = domainToASCII(domain).toLowerCase();
  const target = name === "@" ? zone : domainToASCII(name.replace(/\.$/, "")).toLowerCase();
  if (target === zone) {
    return "@";
  }
  return target.endsWith(`.${zone}`) ? target.slice(0, -(zone.length + 1)) : undefined;
}

/** `a.b.c` -> `a.b.c`, `b.c`, `c`. */
function selfAndParents(host: string): string[] {
  const labels = host.split(".");
  return labels.map((_, index) => labels.slice(index).join("."));
}

function isDelegated(host: string, records: readonly DNSRecord[]): boolean {
  return (
    host !== "@" && selfAndParents(host).some((name) => recordsAt(records, name, "NS").length > 0)
  );
}

/**
 * The records at the host itself or, when the name does not exist, at the
 * wildcard directly below its closest existing parent (RFC 4592). A name also
 * exists when there are only records below it.
 */
function recordsAnswering(host: string, records: readonly DNSRecord[]): DNSRecord[] {
  const at = (name: string): DNSRecord[] =>
    records.filter((record) => normalizeHost(record.host) === name);
  const exists = (name: string): boolean =>
    records.some((record) => `.${normalizeHost(record.host)}`.endsWith(`.${name}`));
  if (host === "@" || exists(host)) {
    return at(host);
  }
  const closestParent = selfAndParents(host).slice(1).find(exists);
  return at(closestParent === undefined ? "*" : `*.${closestParent}`);
}

function count(amount: number, noun: string): string {
  return `${String(amount)} ${noun}${amount === 1 ? "" : "s"}`;
}

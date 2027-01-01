import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import type { DNSRecord, Domain } from "../domeneshop/index.js";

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

interface Finding {
  status: CheckStatus;
  message: string;
}

const MAX_SPF_LOOKUPS = 10;
const SPF_LOOKUP_TERMS: ReadonlySet<string> = new Set(["include", "a", "mx", "ptr", "exists"]);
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
    return summarize("mx", mx, [
      { status: "info", message: "No MX record, so the domain is not set up to receive email." },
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
  const atHost = records.filter((record) => normalizeHost(record.host) === host);
  if (atHost.some((record) => hasType(record, "CNAME"))) {
    return `MX target ${target} is a CNAME; it must have its own A or AAAA record.`;
  }
  const resolves =
    atHost.some((record) => ADDRESS_TYPES.has(record.type.toUpperCase())) ||
    (atHost.length === 0 && isCoveredByWildcard(host, records));
  return resolves ? undefined : `MX target ${target} has no A or AAAA record in this zone.`;
}

function checkSpf(records: readonly DNSRecord[], receivesMail: boolean): EmailCheck {
  const spf = recordsAt(records, "@", "TXT").filter((record) =>
    /^v=spf1(?:\s|$)/i.test(txtValue(record.data)),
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

function spfFindings(value: string): Finding[] {
  const terms = value
    .split(/\s+/)
    .slice(1)
    .map((term) => {
      const [, qualifier = "", name = ""] = /^([+\-~?]?)([a-z0-9_.-]+)/i.exec(term) ?? [];
      return { qualifier: qualifier || "+", name: name.toLowerCase() };
    });
  const all = terms.find((term) => term.name === "all");
  const hasRedirect = terms.some((term) => term.name === "redirect");
  const redirectLookups = hasRedirect && all === undefined ? 1 : 0;
  const lookups = terms.filter((term) => SPF_LOOKUP_TERMS.has(term.name)).length + redirectLookups;

  const findings: Finding[] = [];
  if (lookups > MAX_SPF_LOOKUPS) {
    findings.push({
      status: "fail",
      message: `The SPF record needs ${String(lookups)} DNS lookups, over the limit of ${String(MAX_SPF_LOOKUPS)}, so receivers treat it as an error.`,
    });
  }
  if (all?.qualifier === "+") {
    findings.push({
      status: "fail",
      message: "The SPF record ends in '+all', which lets anyone send as the domain.",
    });
  }
  if (all?.qualifier === "?") {
    findings.push({
      status: "warning",
      message: "The SPF record ends in '?all', which gives no protection; use '~all' or '-all'.",
    });
  }
  if (all === undefined && !hasRedirect) {
    findings.push({
      status: "warning",
      message: "The SPF record has no 'all' term, so other senders are not rejected; add '~all'.",
    });
  }
  if (terms.some((term) => term.name === "ptr")) {
    findings.push({
      status: "warning",
      message: "The SPF record uses 'ptr', which is deprecated and ignored by some receivers.",
    });
  }
  return findings;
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
  const usable = keys.filter((record) => Boolean(parseTags(txtValue(record.data)).get("p")));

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
  if (keys.length > 0) {
    return summarize("dkim", found, [
      {
        status: "warning",
        message: "The DKIM records have no public key (empty or missing 'p='), so none is usable.",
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
    /^v\s*=\s*DMARC1\s*(?:;|$)/i.test(txtValue(record.data)),
  );
  const [record] = dmarc;
  if (record === undefined) {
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
  const policy = tags.get("p")?.toLowerCase();
  if (policy === undefined || !DMARC_POLICIES.has(policy)) {
    return summarize("dmarc", dmarc, [
      {
        status: "fail",
        message: "The DMARC record needs a policy: p=none, p=quarantine or p=reject.",
      },
    ]);
  }
  const findings: Finding[] = [];
  if (policy === "none") {
    findings.push({
      status: "warning",
      message:
        "The DMARC policy is p=none, which only monitors; move to p=quarantine or p=reject when reports look right.",
    });
  }
  if (!tags.get("rua")) {
    findings.push({
      status: "info",
      message: "The DMARC record has no 'rua' address, so no reports are sent.",
    });
  }
  return summarize("dmarc", dmarc, findings, `DMARC is enforced with p=${policy}.`);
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

function normalizeHost(host: string): string {
  return host.trim().toLowerCase() || "@";
}

function isNullMx(record: DNSRecord): boolean {
  return record.data.trim() === ".";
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

function isCoveredByWildcard(host: string, records: readonly DNSRecord[]): boolean {
  const wildcards = new Set([
    "*",
    ...selfAndParents(host)
      .slice(1)
      .map((name) => `*.${name}`),
  ]);
  return (
    host !== "@" &&
    records.some(
      (record) =>
        wildcards.has(normalizeHost(record.host)) &&
        (ADDRESS_TYPES.has(record.type.toUpperCase()) || hasType(record, "CNAME")),
    )
  );
}

function count(amount: number, noun: string): string {
  return `${String(amount)} ${noun}${amount === 1 ? "" : "s"}`;
}

import { isIPv4, isIPv6 } from "node:net";
import type { Finding } from "./emailDns.js";

const MAX_LOOKUPS = 10;
const LOOKUP_MECHANISMS: ReadonlySet<string> = new Set(["include", "a", "mx", "ptr", "exists"]);
/** RFC 7208 section 6: either of these twice is an error; unknown modifiers are ignored. */
const SINGLE_USE_MODIFIERS = ["redirect", "exp"] as const;

interface Term {
  text: string;
  kind: "mechanism" | "modifier";
  /** Empty for a modifier. */
  qualifier: string;
  name: string;
  valid: boolean;
}

/** The macro letters c, r and t are valid only in the text an `exp` domain points to, never in a record. */
const MACRO = "%\\{[slodiphv]\\d*r?[.\\-+,/_=]*\\}";
const MACRO_STRING = `(?:${MACRO}|%[%_-]|[!-$&-~])*`;
const TOP_LABEL = "(?:[a-z0-9]*[a-z][a-z0-9]*|[a-z0-9]+-[a-z0-9-]*[a-z0-9])";
const MACRO_STRING_ONLY = new RegExp(`^${MACRO_STRING}$`, "i");
const DOMAIN_SPEC = new RegExp(`^${MACRO_STRING}(?:\\.${TOP_LABEL}\\.?|${MACRO})$`, "i");
const MAX_LABEL_LENGTH = 63;

/** Reviews an SPF record by the grammar and evaluation rules of RFC 7208. */
export function spfFindings(record: string): Finding[] {
  const terms = record.trim().split(/ +/).slice(1).map(parseTerm);
  return [...syntaxFindings(terms), ...evaluationFindings(terms)];
}

function syntaxFindings(terms: readonly Term[]): Finding[] {
  const findings: Finding[] = [];
  const invalid = terms.filter((term) => !term.valid);
  if (invalid.length > 0) {
    findings.push({
      status: "fail",
      message: `The SPF record has invalid terms, so receivers treat all of it as an error: ${quoted(invalid)}.`,
    });
  }
  for (const name of SINGLE_USE_MODIFIERS) {
    if (modifiers(terms, name).length > 1) {
      findings.push({
        status: "fail",
        message: `The SPF record has more than one '${name}=', which receivers treat as an error.`,
      });
    }
  }
  const mistyped = terms.filter((term) => term.kind === "modifier" && isMechanism(term.name));
  if (mistyped.length > 0) {
    findings.push({
      status: "warning",
      message: `Receivers ignore ${quoted(mistyped)}; write ':' instead of '='.`,
    });
  }
  return findings;
}

function evaluationFindings(terms: readonly Term[]): Finding[] {
  const mechanisms = terms.filter((term) => term.kind === "mechanism");
  const redirects = modifiers(terms, "redirect");
  const allIndex = mechanisms.findIndex((term) => term.name === "all");
  const all = mechanisms[allIndex];
  const evaluated = all === undefined ? mechanisms : mechanisms.slice(0, allIndex);
  const lookups =
    evaluated.filter((term) => LOOKUP_MECHANISMS.has(term.name)).length +
    (all === undefined ? redirects.length : 0);

  const findings: Finding[] = [];
  if (lookups > MAX_LOOKUPS) {
    findings.push({
      status: "fail",
      message: `The SPF record needs ${String(lookups)} DNS lookups, over the limit of ${String(MAX_LOOKUPS)}, so receivers treat it as an error.`,
    });
  }
  if (all?.qualifier === "+") {
    findings.push({
      status: "fail",
      message: "The SPF record has '+all', which lets anyone send as the domain.",
    });
  }
  if (all?.qualifier === "?") {
    findings.push({
      status: "warning",
      message: "The SPF record has '?all', which gives no protection; use '~all' or '-all'.",
    });
  }
  if (all === undefined && redirects.length === 0) {
    findings.push({
      status: "warning",
      message: "The SPF record has no 'all' term, so other senders are not rejected; add '~all'.",
    });
  }
  if (all !== undefined) {
    const unreachable = mechanisms.slice(allIndex + 1);
    if (unreachable.length > 0) {
      findings.push({
        status: "warning",
        message: `Receivers ignore everything after 'all': move ${quoted(unreachable)} before it, or remove it.`,
      });
    }
    if (redirects.length > 0) {
      findings.push({
        status: "warning",
        message: `Receivers ignore ${quoted(redirects)} because the record also has 'all'; keep one of them.`,
      });
    }
  }
  if (evaluated.some((term) => term.name === "ptr")) {
    findings.push({
      status: "warning",
      message: "The SPF record uses 'ptr', which is deprecated and ignored by some receivers.",
    });
  }
  return findings;
}

function parseTerm(text: string): Term {
  const modifier = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(text);
  if (modifier) {
    const name = (modifier[1] ?? "").toLowerCase();
    const value = modifier[2] ?? "";
    const takesDomain = (SINGLE_USE_MODIFIERS as readonly string[]).includes(name);
    const valid = takesDomain ? isDomainSpec(value) : MACRO_STRING_ONLY.test(value);
    return { text, kind: "modifier", qualifier: "", name, valid };
  }
  const [, qualifier = "", mechanism = "", value = ""] =
    /^([+\-~?]?)([^:/]*)(.*)$/.exec(text) ?? [];
  const name = mechanism.toLowerCase();
  const valid = isValidMechanism(name, value);
  return { text, kind: "mechanism", qualifier: qualifier || "+", name, valid };
}

/** `value` is everything after the name, with its leading `:` or `/`. */
function isValidMechanism(name: string, value: string): boolean {
  const argument = value.startsWith(":") ? value.slice(1) : undefined;
  switch (name) {
    case "all":
      return value === "";
    case "include":
    case "exists":
      return argument !== undefined && isDomainSpec(argument);
    case "ptr":
      return value === "" || (argument !== undefined && isDomainSpec(argument));
    case "a":
    case "mx":
      return isValidAddressMechanism(value);
    case "ip4":
      return argument !== undefined && isNetwork(argument, isIPv4, 32);
    case "ip6":
      return argument !== undefined && isNetwork(argument, isIPv6, 128);
    default:
      return false;
  }
}

/** Labels are checked only without macros, which expand to names unknown here. */
function isDomainSpec(value: string): boolean {
  const labels = value.replace(/\.$/, "").split(".");
  const validLabels =
    value.includes("%") ||
    labels.every((label) => label !== "" && label.length <= MAX_LABEL_LENGTH);
  return validLabels && DOMAIN_SPEC.test(value);
}

function isMechanism(name: string): boolean {
  return LOOKUP_MECHANISMS.has(name) || ["all", "ip4", "ip6"].includes(name);
}

/** `a` and `mx` take an optional domain and a prefix per address family, e.g. `a:example.no/24//64`. */
function isValidAddressMechanism(value: string): boolean {
  const [, domain, ip4Prefix, ip6Prefix] = /^(.*?)(?:\/(\d+))?(?:\/\/(\d+))?$/.exec(value) ?? [];
  const validDomain = !domain || (domain.startsWith(":") && isDomainSpec(domain.slice(1)));
  return validDomain && isPrefix(ip4Prefix, 32) && isPrefix(ip6Prefix, 128);
}

function isNetwork(value: string, isAddress: (ip: string) => boolean, maxPrefix: number): boolean {
  const [, address = "", prefix] = /^([^/%]*)(?:\/(\d+))?$/.exec(value) ?? [];
  return isAddress(address) && isPrefix(prefix, maxPrefix);
}

function isPrefix(digits: string | undefined, max: number): boolean {
  return digits === undefined || (/^(?:0|[1-9]\d*)$/.test(digits) && Number(digits) <= max);
}

function modifiers(terms: readonly Term[], name: string): Term[] {
  return terms.filter((term) => term.kind === "modifier" && term.name === name);
}

function quoted(terms: readonly Term[]): string {
  return terms.map((term) => `'${term.text}'`).join(", ");
}

import { describe, expect, it } from "vitest";
import type { DNSRecord, Domain } from "#domeneshop/index.js";
import { checkEmailDns, type EmailCheck, isDnsManagedHere, txtValue } from "#mcp/emailDns.js";

const txt = (host: string, data: string): DNSRecord => ({ host, type: "TXT", data });
const mx = (data: string): DNSRecord => ({ host: "@", type: "MX", data, priority: 10 });

const MX = mx("mail.example.net");
const SPF = txt("@", "v=spf1 include:_spf.example.net ~all");
const DKIM = txt("s1._domainkey", "v=DKIM1; k=rsa; p=MIIB");
const DMARC = txt("_dmarc", "v=DMARC1; p=reject; rua=mailto:dmarc@example.no");

function check(name: EmailCheck["check"], records: DNSRecord[], domain = "example.no"): EmailCheck {
  const found = checkEmailDns(domain, records).find((candidate) => candidate.check === name);
  if (!found) {
    throw new Error(`no ${name} check`);
  }
  return found;
}

type Case = [string, DNSRecord[], EmailCheck["status"], string];

describe("checkEmailDns", () => {
  it("passes a complete setup and reports the records behind each check", () => {
    const checks = checkEmailDns("example.no", [MX, SPF, DKIM, DMARC]);

    expect(checks.map(({ check, status }) => [check, status])).toEqual([
      ["mx", "pass"],
      ["spf", "pass"],
      ["dkim", "pass"],
      ["dmarc", "pass"],
    ]);
    expect(checks.map(({ records }) => records)).toEqual([[MX], [SPF], [DKIM], [DMARC]]);
  });

  it.each<Case>([
    ["no MX", [], "info", "not set up to receive"],
    [
      "no MX but an address at the root",
      [{ host: "@", type: "A", data: "192.0.2.1" }],
      "info",
      "null MX record",
    ],
    ["a null MX", [mx(".")], "pass", "receives no email"],
    ["a null MX next to another", [mx("."), MX], "fail", "only MX record"],
    ["an IP address target", [mx("192.0.2.1")], "fail", "must be a hostname"],
    ["an in-zone target without an address", [mx("mail.example.no")], "fail", "no A or AAAA"],
    [
      "an in-zone CNAME target",
      [mx("mail.example.no."), { host: "MAIL", type: "CNAME", data: "x.example.net" }],
      "fail",
      "is a CNAME",
    ],
    [
      "an in-zone target with an address",
      [mx("Mail.Example.no"), { host: "mail", type: "A", data: "192.0.2.1" }],
      "pass",
      "1 MX record found",
    ],
    [
      "the root as target",
      [mx("@"), { host: "@", type: "ANAME", data: "x.example.net" }],
      "pass",
      "1 MX record",
    ],
    ["the root without an address", [mx("example.no")], "fail", "no A or AAAA"],
    [
      "a target covered by a wildcard",
      [mx("a.b.example.no"), { host: "*.b", type: "AAAA", data: "2001:db8::1" }],
      "pass",
      "1 MX record",
    ],
    [
      "a target covered by a wildcard CNAME",
      [mx("mail.example.no"), { host: "*", type: "CNAME", data: "x.example.net" }],
      "fail",
      "is a CNAME",
    ],
    [
      "a target whose nearest wildcard has no address",
      [mx("a.b.example.no"), txt("*.b", "x"), { host: "*", type: "A", data: "192.0.2.1" }],
      "fail",
      "no A or AAAA",
    ],
    [
      "a target whose other records hide the wildcard",
      [mx("mail.example.no"), txt("mail", "x"), { host: "*", type: "A", data: "192.0.2.1" }],
      "fail",
      "no A or AAAA",
    ],
    [
      "a target that exists only through names below it, which hides the wildcard",
      [
        mx("mail.example.no"),
        { host: "_25._tcp.mail", type: "TLSA", data: "ab" },
        { host: "*", type: "A", data: "192.0.2.1" },
      ],
      "fail",
      "no A or AAAA",
    ],
    [
      "a target below a name that stops the wildcard",
      [
        mx("mx.b.example.no"),
        { host: "b", type: "A", data: "192.0.2.1" },
        { host: "*", type: "A", data: "192.0.2.1" },
      ],
      "fail",
      "no A or AAAA",
    ],
    [
      "a target in a delegated subdomain",
      [mx("mail.sub.example.no"), { host: "sub", type: "NS", data: "ns1.example.net" }],
      "pass",
      "1 MX record",
    ],
    ["a domain that only shares the suffix", [mx("mail.notexample.no")], "pass", "1 MX record"],
  ])("mx: %s", (_label, records, status, message) => {
    expect(check("mx", records)).toMatchObject({
      status,
      message: expect.stringContaining(message),
    });
  });

  it("recognizes a punycode MX target inside an IDN domain", () => {
    expect(check("mx", [mx("mail.xn--blbr-roah.no")], "blåbær.no").status).toBe("fail");
  });

  it.each([
    ["blåbær", "blåbær.example.no"],
    ["xn--blbr-roah", "blåbær.example.no"],
    ["1", "1.example.no"],
  ])("finds the address of host %s for the MX target %s", (host, target) => {
    const address = { host, type: "A", data: "192.0.2.1" };
    expect(check("mx", [mx(target), address]).status).toBe("pass");
  });

  it.each<Case>([
    ["missing while receiving mail", [MX], "warning", "email provider"],
    ["missing without mail", [], "warning", "v=spf1 -all"],
    ["missing with a null MX", [mx(".")], "warning", "v=spf1 -all"],
    ["two records", [SPF, txt("@", "V=SPF1 -all")], "fail", "Merge them"],
    ["+all", [txt("@", "v=spf1 +all")], "fail", "+all"],
    ["a bare all", [txt("@", "v=spf1 all")], "fail", "+all"],
    ["?all", [txt("@", "v=spf1 ?all")], "warning", "?all"],
    ["no all", [txt("@", "v=spf1 mx")], "warning", "no 'all'"],
    [
      "a redirect instead of all",
      [txt("@", "v=spf1 redirect=_spf.example.net")],
      "pass",
      "One SPF",
    ],
    ["ptr", [txt("@", "v=spf1 ptr -all")], "warning", "deprecated"],
    ["ten lookups", [txt("@", `v=spf1 ${"include:a.no ".repeat(10)}-all`)], "pass", "One SPF"],
    [
      "eleven lookups",
      [txt("@", `v=spf1 ${"include:a.no ".repeat(10)}a/24 -all`)],
      "fail",
      "11 DNS lookups",
    ],
    ["ip4 terms need no lookup", [txt("@", "v=spf1 ip4:192.0.2.0/24 -all")], "pass", "One SPF"],
    [
      "eleven lookups after all",
      [txt("@", `v=spf1 -all ${"include:a.no ".repeat(11)}`)],
      "warning",
      "after 'all'",
    ],
    ["a redirect next to all", [txt("@", "v=spf1 redirect=a.no -all")], "warning", "redirect=a.no"],
    ["a mechanism written with =", [txt("@", "v=spf1 include=a.no -all")], "warning", "':'"],
    ["a repeated redirect", [txt("@", "v=spf1 redirect=a.no redirect=b.no")], "fail", "redirect"],
    ["an unrelated TXT record", [MX, txt("@", "v=spf10 x")], "warning", "No SPF"],
    ["SPF on a subdomain", [MX, txt("mail", "v=spf1 -all")], "warning", "No SPF"],
  ])("spf: %s", (_label, records, status, message) => {
    expect(check("spf", records)).toMatchObject({
      status,
      message: expect.stringContaining(message),
    });
  });

  it.each([
    "ipv4:192.0.2.1",
    "ip4:999.1.1.1",
    "ip4:192.0.2.0/33",
    "ip4:2001:db8::1",
    "ip4",
    "ip6:192.0.2.1",
    "ip6:2001:db8::/129",
    "ip6:fe80::1%eth0",
    "include:",
    "include",
    "include:localhost",
    "include:a.no/24",
    "exists:",
    "redirect:x.no",
    "redirect=",
    "exp=",
    "-redirect=a.no",
    "a:",
    "a/33",
    "mx//129",
    "all:x.no",
    "include:a%b.no",
    "192.0.2.1",
    "ip4:192.0.2.5\ninclude:a.no",
    "a:mail.example...com",
    `a:${"a".repeat(64)}.example.no`,
    "exists:%{r}.example.no",
  ])("spf: rejects the invalid term %s", (term) => {
    expect(check("spf", [txt("@", `v=spf1 ${term} -all`)])).toMatchObject({
      status: "fail",
      message: expect.stringContaining(`'${term}'`),
    });
  });

  it.each([
    "ip4:192.0.2.1",
    "IP6:2001:db8::/32",
    "a",
    "a:mail.example.net/24//64",
    "a//64",
    "mx:example.net",
    "MX/24",
    "+include:_spf.example.net.",
    "exists:%{i}._spf.%{d2}",
    "include:example.xn--p1ai",
    "exp=explain._spf.%{d}",
    "ra=postmaster",
  ])("spf: accepts the term %s", (term) => {
    expect(check("spf", [txt("@", `v=spf1 ${term} -all`)]).status).toBe("pass");
  });

  it("spf: finds a syntax error after 'all'", () => {
    expect(check("spf", [txt("@", "v=spf1 -all ip4:x")]).status).toBe("fail");
  });

  it("reports every SPF problem under the worst status", () => {
    const result = check("spf", [txt("@", "v=spf1 ptr +all")]);

    expect(result.status).toBe("fail");
    expect(result.message).toContain("+all");
    expect(result.message).toContain("ptr");
  });

  it.each<Case>([
    ["missing while receiving mail", [MX], "warning", "Turn on DKIM"],
    ["missing without mail", [], "info", "Only needed"],
    ["a revoked key", [MX, txt("s1._domainkey", "v=DKIM1; p=")], "warning", "no public key"],
    [
      "a revoked wildcard key on a parked domain",
      [mx("."), txt("*._domainkey", "v=DKIM1; p=")],
      "pass",
      "revoked",
    ],
    [
      "a key record without p= on a parked domain",
      [mx("."), txt("s1._domainkey", "v=DKIM1")],
      "warning",
      "no public key",
    ],
    ["a key of another version", [txt("s1._domainkey", "v=DKIM2; p=abc")], "warning", "v="],
    ["a key that is not base64", [txt("s1._domainkey", "p=not base64!")], "warning", "invalid"],
    ["a key with spaces", [txt("s1._domainkey", "p=MIIB IjAN==")], "pass", "1 DKIM key"],
    ["a revoked key next to a valid one", [txt("s0._domainkey", "p="), DKIM], "pass", "1 DKIM key"],
    [
      "a CNAME",
      [{ host: "S1._DomainKey", type: "CNAME", data: "s1.example.net" }],
      "info",
      "not looked up",
    ],
    [
      "a delegated _domainkey",
      [{ host: "_domainkey", type: "NS", data: "ns1.example.net" }],
      "info",
      "not looked up",
    ],
    ["a key for a subdomain", [MX, txt("s1._domainkey.news", "p=MIIB")], "warning", "No DKIM"],
  ])("dkim: %s", (_label, records, status, message) => {
    expect(check("dkim", records)).toMatchObject({
      status,
      message: expect.stringContaining(message),
    });
  });

  it.each<Case>([
    ["missing while receiving mail", [MX], "warning", "p=none; rua="],
    ["missing without mail", [], "warning", "p=reject"],
    ["two records", [DMARC, DMARC], "fail", "Keep one"],
    ["no policy", [txt("_dmarc", "v=DMARC1")], "fail", "needs a policy"],
    ["an unknown policy", [txt("_dmarc", "v=DMARC1; p=block")], "fail", "needs a policy"],
    ["p=none", [txt("_dmarc", "v=DMARC1; p=none; rua=mailto:a@b.no")], "warning", "only monitors"],
    ["no report address", [txt("_dmarc", "v=DMARC1; p=quarantine")], "info", "'rua'"],
    ["mixed case", [txt("_DMARC", "V=DMARC1;P=Reject;RUA=mailto:a@b.no")], "pass", "p=reject"],
    [
      "a lowercase version",
      [txt("_dmarc", "v=dmarc1; p=reject; rua=mailto:a@b.no")],
      "fail",
      "v=DMARC1",
    ],
    ["a version that is not first", [txt("_dmarc", "p=reject; v=DMARC1")], "fail", "v=DMARC1"],
    ["an unrelated TXT record", [MX, txt("_dmarc", "hello")], "warning", "No DMARC"],
    [
      "no policy but a report address",
      [txt("_dmarc", "v=DMARC1; rua=mailto:a@b.no")],
      "warning",
      "p=none",
    ],
    [
      "an invalid subdomain policy",
      [txt("_dmarc", "v=DMARC1; p=reject; sp=block; rua=mailto:a@b.no")],
      "warning",
      "sp=block",
    ],
    [
      "an invalid subdomain policy without a report address",
      [txt("_dmarc", "v=DMARC1; p=reject; sp=block")],
      "fail",
      "sp=block",
    ],
    [
      "test mode",
      [txt("_dmarc", "v=DMARC1; p=reject; t=y; rua=mailto:a@b.no")],
      "warning",
      "test mode",
    ],
    ["pct=0", [txt("_dmarc", "v=DMARC1; p=reject; pct=0; rua=mailto:a@b.no")], "warning", "pct=0"],
    [
      "unprotected subdomains",
      [txt("_dmarc", "v=DMARC1; p=reject; sp=none; rua=mailto:a@b.no")],
      "warning",
      "sp=none",
    ],
    [
      "a report address without mailto:",
      [txt("_dmarc", "v=DMARC1; p=reject; rua=a@b.no")],
      "warning",
      "mailto:",
    ],
    [
      "several report addresses with an old size limit",
      [txt("_dmarc", "v=DMARC1; p=reject; rua=mailto:a@b.no!10m, mailto:c@d.no")],
      "pass",
      "p=reject",
    ],
    [
      "a CNAME",
      [{ host: "_dmarc", type: "CNAME", data: "d.example.net" }],
      "info",
      "not looked up",
    ],
  ])("dmarc: %s", (_label, records, status, message) => {
    expect(check("dmarc", records)).toMatchObject({
      status,
      message: expect.stringContaining(message),
    });
  });
});

describe("txtValue", () => {
  it.each([
    ["v=spf1 -all", "v=spf1 -all"],
    ['"v=spf1 -all"', "v=spf1 -all"],
    ['"v=DKIM1; p=MII" "BIjAN"', "v=DKIM1; p=MIIBIjAN"],
    ['"a \\"quoted\\" word"', 'a "quoted" word'],
    ['"unterminated', '"unterminated'],
  ])("reads %s", (data, expected) => {
    expect(txtValue(data)).toBe(expected);
  });
});

describe("isDnsManagedHere", () => {
  it.each<[string, Partial<Domain>, boolean]>([
    ["Domeneshop nameservers", { nameservers: ["ns1.hyp.net", "ns2.hyp.net"] }, true],
    ["other nameservers", { nameservers: ["ns1.example.net"] }, false],
    ["a lookalike nameserver", { nameservers: ["ns1.nothyp.net"] }, false],
    ["the DNS service off", { services: { dns: false }, nameservers: ["ns1.hyp.net"] }, false],
    ["nothing known", {}, true],
  ])("%s", (_label, fields, expected) => {
    expect(isDnsManagedHere({ id: 1, domain: "example.no", ...fields })).toBe(expected);
  });
});

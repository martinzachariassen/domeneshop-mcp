import { z } from "zod";
import type { DomeneshopClient } from "../../domeneshop/index.js";
import { readOnly } from "../annotations.js";
import { checkEmailDns, isDnsManagedHere } from "../emailDns.js";
import { domainIdField } from "../fields.js";
import { emailDnsOutput } from "../outputs.js";
import type { ToolRegistrar } from "../registry.js";
import { jsonResult } from "../result.js";
import { toolHandler } from "../tool.js";

const STORED_RECORDS_NOTE =
  "Based on the records stored at Domeneshop, not on public DNS lookups. Names in other zones (SPF includes, CNAME targets) are not followed.";
const MANAGED_ELSEWHERE_NOTE =
  "Nothing was checked: this domain's DNS is not managed at Domeneshop, so records stored there are not in use. Check the records at the provider running its nameservers.";

export function registerEmailTools(server: ToolRegistrar, client: DomeneshopClient): void {
  server.registerTool(
    "check_email_dns",
    {
      description:
        "Check whether a domain's email DNS is set up correctly: MX, SPF, DKIM and DMARC. " +
        "Returns a status (pass, info, warning or fail), an explanation and the records involved for each. Changes nothing. " +
        "Checks one domain per call; to check every domain, call list_domains and then this tool for each. " +
        "Looks only at records stored at Domeneshop: it does not query public DNS or follow SPF includes, " +
        "and skips the checks when dns_managed_here is false.",
      inputSchema: z.strictObject({ domain_id: domainIdField }),
      outputSchema: emailDnsOutput,
      ...readOnly("Check email DNS"),
    },
    toolHandler(async ({ domain_id }, { signal }) => {
      const domain = await client.domains.get(domain_id, { signal });
      const managedHere = isDnsManagedHere(domain);
      const checks = managedHere
        ? checkEmailDns(domain.domain, await client.dns.list(domain_id, {}, { signal }))
        : [];
      return jsonResult({
        domain: domain.domain,
        dns_managed_here: managedHere,
        nameservers: domain.nameservers ?? [],
        note: managedHere ? STORED_RECORDS_NOTE : MANAGED_ELSEWHERE_NOTE,
        checks,
      });
    }),
  );
}

---
"domeneshop-mcp": patch
---

Stricter input checks and configuration fixes from a break-it sweep:

- DNS writes reject hostname-type data (CNAME, MX, NS, SRV, ANAME) that is not a hostname, blank data, hosts with a trailing dot, and IPv6 addresses with a zone id. `patch_dns_record` refuses a call with no field to change.
- `update_dyndns` no longer turns numeric hostnames such as `1` into IPv4 addresses, and rejects IPs with a zone id.
- A blank `list_domains` filter is ignored.
- `DOMENESHOP_TIMEOUT_MS` accepts only plain whole numbers up to 2147483647. Larger values used to make every request fail at once.
- A `DOMENESHOP_TOOLS` value made only of commas no longer hides every tool. An unknown tool name in a tool list no longer prints a stack trace in debug mode.
- A `null` response body is reported as an empty response instead of a raw TypeError.
- The published package no longer includes the `prepare` script, so npm 12 no longer asks to approve it on install.

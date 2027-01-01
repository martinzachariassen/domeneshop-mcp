---
"domeneshop-mcp": patch
---

Fixes for problems found by running every tool against the live Domeneshop API:

- Text with letters such as `æ`, `ø` and `å` in `TXT` records and forwards is read correctly. Before, changing such a record damaged its text, even when only the TTL changed.
- `update_dyndns` works with IPv6 addresses, several addresses and several hostnames. Before, these failed with "Not found".
- `ANAME` on a subdomain is refused with advice to use `CNAME`, since Domeneshop only accepts it on the domain itself.
- The description of `update_dns_record` no longer says that leaving out `ttl` resets it to 3600. The stored value is kept.

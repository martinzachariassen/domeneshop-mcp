---
"domeneshop-mcp": minor
---

Changes to DNS records and forwards are safer and can be reversed:

- Tools that update or delete a DNS record or forward return the old values, as `previous` or `deleted`. If the API fails without confirming the change, the error has them.
- `upsert_dns_record` no longer replaces a `TXT` record that holds another value, such as an SPF record. It points to `patch_dns_record` and `create_dns_record` instead.
- `create_dns_record` refuses a record that already exists.
- Simultaneous changes to the DNS records and forwards of one domain run one at a time, so they no longer undo each other or create duplicates.
- Errors say when a create may have gone through anyway, and how long to wait when the API asks for more than 30 seconds.
- Read tools reject unknown arguments instead of ignoring them.

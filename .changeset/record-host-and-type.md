---
"domeneshop-mcp": patch
---

`patch_dns_record` and `update_dns_record` now say that the host and type of a DNS record cannot be changed, and to delete the record and create a new one. Before, the API refused with an error about forwards. Changing a record also works when its host is written with other capitals or with `æ`, `ø` or `å`.

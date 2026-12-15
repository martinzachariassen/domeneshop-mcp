---
"domeneshop-mcp": patch
---

Tools that change something (DNS records, forwards, dynamic DNS) reject unknown arguments. A misspelled argument such as `TTL` now comes back as an error naming the key instead of being ignored, which for `update_dns_record` silently reset the TTL to the default.

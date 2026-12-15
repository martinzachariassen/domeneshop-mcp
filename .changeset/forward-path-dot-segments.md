---
"domeneshop-mcp": patch
---

The API client refuses a forward host made of only dots (`.`, `..`) instead of sending the request to another endpoint.

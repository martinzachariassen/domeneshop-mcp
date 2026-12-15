---
"domeneshop-mcp": patch
---

CAA records work again. Domeneshop stores the CAA property tag as a code and rejected `tag: "issue"`, so CAA records could not be created or updated. The tools still take `issue`, `issuewild` or `iodef`, send the code the API expects, and show tags by name when listing records (they used to show `"0"`). Other property tags are rejected before anything is sent.

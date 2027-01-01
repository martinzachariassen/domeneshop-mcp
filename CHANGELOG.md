# domeneshop-mcp

## 2.1.0

### Minor Changes

- [#138](https://github.com/martinzachariassen/domeneshop-mcp/pull/138) [`1ca4ecf`](https://github.com/martinzachariassen/domeneshop-mcp/commit/1ca4ecfacbb66cc9006caa4f1253d2fedd3f8aa5) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add `check_email_dns`, a read-only tool that checks a domain's MX, SPF, DKIM and DMARC records and explains what is missing or wrong.

- [#144](https://github.com/martinzachariassen/domeneshop-mcp/pull/144) [`e68531d`](https://github.com/martinzachariassen/domeneshop-mcp/commit/e68531d52a9bb386a18fefd3996323f3ce61bafa) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add `find_dns_records`, a read-only tool that searches the DNS records of every domain by value, host or type, for example to find everything that points to an old IP address.

- [#145](https://github.com/martinzachariassen/domeneshop-mcp/pull/145) [`712977f`](https://github.com/martinzachariassen/domeneshop-mcp/commit/712977f20528dd73e2b5dc94cb6f450472e8e649) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Support the MCP version 2026-07-28. Apps that use an older version work as before.

- [#142](https://github.com/martinzachariassen/domeneshop-mcp/pull/142) [`f9dfc3b`](https://github.com/martinzachariassen/domeneshop-mcp/commit/f9dfc3b6f91b1f108b19d4f89462defd644673ba) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Changes to DNS records and forwards are safer and can be reversed:
  
  - Tools that update or delete a DNS record or forward return the old values, as `previous` or `deleted`. If the API fails without confirming the change, the error has them.
  - `upsert_dns_record` no longer replaces a `TXT` record that holds another value, such as an SPF record. It points to `patch_dns_record` and `create_dns_record` instead.
  - `create_dns_record` refuses a record that already exists.
  - Simultaneous changes to the DNS records and forwards of one domain run one at a time, so they no longer undo each other or create duplicates.
  - Errors say when a create may have gone through anyway, and how long to wait when the API asks for more than 30 seconds.
  - Read tools reject unknown arguments instead of ignoring them.

### Patch Changes

- [#139](https://github.com/martinzachariassen/domeneshop-mcp/pull/139) [`481b8be`](https://github.com/martinzachariassen/domeneshop-mcp/commit/481b8be8c083cf8477b600f4278d964346775ca0) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - `--help` now says that an AI app normally starts the program, and links to the setup guide.

- [#148](https://github.com/martinzachariassen/domeneshop-mcp/pull/148) [`e4972d7`](https://github.com/martinzachariassen/domeneshop-mcp/commit/e4972d7e08a4975b229df92ca00f3a4e57d5b656) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Updated setup guides for VS Code (Copilot), ChatGPT and Codex, Cursor and Devin Desktop, and a short guide in Norwegian. The Claude Desktop extension now has an icon and links to its privacy information. The VS Code install button is gone: Copilot in VS Code does not accept the setup it made.

- [#152](https://github.com/martinzachariassen/domeneshop-mcp/pull/152) [`05a7265`](https://github.com/martinzachariassen/domeneshop-mcp/commit/05a72650c8049e6708a287ec74b029bf7c0abf4d) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Fixes for problems found by running every tool against the live Domeneshop API:
  
  - Text with letters such as `æ`, `ø` and `å` in `TXT` records and forwards is read correctly. Before, changing such a record damaged its text, even when only the TTL changed.
  - `update_dyndns` works with IPv6 addresses, several addresses and several hostnames. Before, these failed with "Not found".
  - `ANAME` on a subdomain is refused with advice to use `CNAME`, since Domeneshop only accepts it on the domain itself.
  - The description of `update_dns_record` no longer says that leaving out `ttl` resets it to 3600. The stored value is kept.

- [#143](https://github.com/martinzachariassen/domeneshop-mcp/pull/143) [`03e632a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/03e632af5ec6f3b755120562646f7a8ee4b22ae4) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - `patch_dns_record` and `update_dns_record` now say that the host and type of a DNS record cannot be changed, and to delete the record and create a new one. Before, the API refused with an error about forwards. Changing a record also works when its host is written with other capitals or with `æ`, `ø` or `å`.

## 2.0.12

### Patch Changes

- [#112](https://github.com/martinzachariassen/domeneshop-mcp/pull/112) [`96f3ca1`](https://github.com/martinzachariassen/domeneshop-mcp/commit/96f3ca1023e1f7ebfbf00fb4d3dc653727203853) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Stricter input checks and configuration fixes from a break-it sweep:
  
  - DNS writes reject hostname-type data (CNAME, MX, NS, SRV, ANAME) that is not a hostname, blank data, hosts with a trailing dot, and IPv6 addresses with a zone id. `patch_dns_record` refuses a call with no field to change.
  - `update_dyndns` no longer turns numeric hostnames such as `1` into IPv4 addresses, and rejects IPs with a zone id.
  - A blank `list_domains` filter is ignored.
  - `DOMENESHOP_TIMEOUT_MS` accepts only plain whole numbers up to 2147483647. Larger values used to make every request fail at once.
  - A `DOMENESHOP_TOOLS` value made only of commas no longer hides every tool. An unknown tool name in a tool list no longer prints a stack trace in debug mode.
  - A `null` response body is reported as an empty response instead of a raw TypeError.
  - The published package no longer includes the `prepare` script, so npm 12 no longer asks to approve it on install.

- [#127](https://github.com/martinzachariassen/domeneshop-mcp/pull/127) [`97df8f0`](https://github.com/martinzachariassen/domeneshop-mcp/commit/97df8f00086fb486177539e2a56d387be5daf0e1) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - CAA records work again. Domeneshop stores the CAA property tag as a code and rejected `tag: "issue"`, so CAA records could not be created or updated. The tools still take `issue`, `issuewild` or `iodef`, send the code the API expects, and show tags by name when listing records (they used to show `"0"`). Other property tags are rejected before anything is sent.

- [#122](https://github.com/martinzachariassen/domeneshop-mcp/pull/122) [`ffdd9fa`](https://github.com/martinzachariassen/domeneshop-mcp/commit/ffdd9fa07dbc0c99bef630eabbca47942adf927d) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - The API client refuses a forward host made of only dots (`.`, `..`) instead of sending the request to another endpoint.

- [#125](https://github.com/martinzachariassen/domeneshop-mcp/pull/125) [`0b52741`](https://github.com/martinzachariassen/domeneshop-mcp/commit/0b52741ba88611e8eadbe064afc31b558c7db094) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Tools that change something (DNS records, forwards, dynamic DNS) reject unknown arguments. A misspelled argument such as `TTL` now comes back as an error naming the key instead of being ignored, which for `update_dns_record` silently reset the TTL to the default.

## 2.0.11

### Patch Changes

- [#109](https://github.com/martinzachariassen/domeneshop-mcp/pull/109) [`68ac8e3`](https://github.com/martinzachariassen/domeneshop-mcp/commit/68ac8e390bcaa14de4c4d31b5266dbf87ee65e45) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update `@modelcontextprotocol/server` to 2.5.0, plus dev dependencies and GitHub Actions.

## 2.0.10

### Patch Changes

- [#99](https://github.com/martinzachariassen/domeneshop-mcp/pull/99) [`1ec808d`](https://github.com/martinzachariassen/domeneshop-mcp/commit/1ec808df382fb345094fcd00ee7b269932eab189) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update `cross-spawn` to fix a Windows command and argument injection advisory, plus dev dependencies (vitest, `@types/node`) and the CodeQL action.

## 2.0.9

### Patch Changes

- [#91](https://github.com/martinzachariassen/domeneshop-mcp/pull/91) [`1cce467`](https://github.com/martinzachariassen/domeneshop-mcp/commit/1cce467faab9f02e30b30e765039fa181c029a9c) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update development and CI dependencies (Biome 2.6.8, Vitest 5.1.1, fast-check 4.11.0, create-github-app-token 3.4.0, OpenSSF Scorecard 2.6.0, CodeQL 4.39.4) and run CI, release and local tooling on Node 26 LTS.

## 2.0.8

### Patch Changes

- [#88](https://github.com/martinzachariassen/domeneshop-mcp/pull/88) [`460ef3e`](https://github.com/martinzachariassen/domeneshop-mcp/commit/460ef3e748de82b5eb2a63896e0cb8db8c04e2ec) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update development and CI dependencies: Biome 2.6.5, softprops/action-gh-release 3.0.4 and the CodeQL actions.

## 2.0.7

### Patch Changes

- [#83](https://github.com/martinzachariassen/domeneshop-mcp/pull/83) [`deebe8d`](https://github.com/martinzachariassen/domeneshop-mcp/commit/deebe8d1cb2712a914013613e8b770f73b6e1d6d) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Remove the mail-setup tracker from the README banner so the session card is the only animated focus. No change to the server's behaviour.

## 2.0.6

### Patch Changes

- [#81](https://github.com/martinzachariassen/domeneshop-mcp/pull/81) [`5637b2a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/5637b2aac5cf7a5c92c0f7810f30afed35d64e07) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Animate the README banner with an email-setup scenario and a read-only act, and add a social preview image. No change to the server's behaviour.

## 2.0.5

### Patch Changes

- [#79](https://github.com/martinzachariassen/domeneshop-mcp/pull/79) [`0755ac5`](https://github.com/martinzachariassen/domeneshop-mcp/commit/0755ac52ae597d22c648ecba44d1b2df4bb9ee50) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add `glama.json` to claim the Glama listing and give the CI workflows descriptive display names. No change to the server's behaviour.

## 2.0.4

### Patch Changes

- [#75](https://github.com/martinzachariassen/domeneshop-mcp/pull/75) [`0e8c5fc`](https://github.com/martinzachariassen/domeneshop-mcp/commit/0e8c5fc789c65d2551cf3d51130010795857e509) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Reorganise the README for faster onboarding: a three-step getting started guide, collapsible per-client setup, and a single tool table. Development notes moved to CONTRIBUTING.md and undocumented API behaviour to docs/api-notes.md.

## 2.0.3

### Patch Changes

- [#73](https://github.com/martinzachariassen/domeneshop-mcp/pull/73) [`07116f3`](https://github.com/martinzachariassen/domeneshop-mcp/commit/07116f3f9e040d0211fd6209fff949631193a507) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Fix DNS record patching and request retries:
  
  - `patch_dns_record` no longer sends the old type's fields when it changes a record's type, e.g. an MX record patched to CNAME kept its `priority`.
  - A `DELETE` whose first attempt got no response is now treated as done when a later retry gets 404, even if a retry in between failed with 502/503/504.
  - Requests rate limited with 429 are now retried for creates (POST) too, since the API did not process them.

## 2.0.2

### Patch Changes

- [#71](https://github.com/martinzachariassen/domeneshop-mcp/pull/71) [`22c9569`](https://github.com/martinzachariassen/domeneshop-mcp/commit/22c9569140578687ed2783113924c9968f9a795b) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Fix the HTTP forward tools against the live Domeneshop API:
  
  - `update_forward` reported an error after every successful update, because the API answers `204` with no body; it now returns the stored forward.
  - `get_forward`, and `update_forward` without `frame`, failed for hosts containing a hyphen (e.g. `my-app`), which the API cannot look up by host; they now find the forward through the list.
  - `update_forward` and `delete_forward` cannot work around that limitation for such hosts, so they now say so and point to the Domeneshop control panel instead of reporting a bare "not found".

- [#71](https://github.com/martinzachariassen/domeneshop-mcp/pull/71) [`22c9569`](https://github.com/martinzachariassen/domeneshop-mcp/commit/22c9569140578687ed2783113924c9968f9a795b) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Note for 2.0.1: since the move to MCP SDK v2, calling a tool that does not exist or is hidden by `DOMENESHOP_READ_ONLY`, `DOMENESHOP_TOOLS` or `DOMENESHOP_DISABLED_TOOLS` returns the JSON-RPC error `-32602` (as the MCP specification describes) instead of a tool result with `isError`. The call is still refused without reaching the API.

## 2.0.1

### Patch Changes

- [#69](https://github.com/martinzachariassen/domeneshop-mcp/pull/69) [`0d077f9`](https://github.com/martinzachariassen/domeneshop-mcp/commit/0d077f92a3c0569d0f7cf8d3caa14c1008a1c0e5) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Fix `list_dns_records`, `get_dns_record` and the DNS write tools failing with an output validation error on domains with MX or SRV records. The Domeneshop API returns `priority`, `weight` and `port` as strings, although its OpenAPI spec documents integers; they are now converted to numbers.

- [#68](https://github.com/martinzachariassen/domeneshop-mcp/pull/68) [`96738d2`](https://github.com/martinzachariassen/domeneshop-mcp/commit/96738d2402ac41b0e5e5659554770305c79fca20) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Move to the split MCP TypeScript SDK v2 (`@modelcontextprotocol/server`). The server no longer installs the HTTP, OAuth and Express dependencies of the v1 SDK, which it never used over stdio: a production install drops from 94 packages to 3. Tool schemas now declare JSON Schema draft 2020-12, the MCP default.

## 2.0.0

### Major Changes

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - **Breaking:** the npm package now exposes only the `domeneshop-mcp` command. Importing `domeneshop-mcp` used to start the MCP server as a side effect; it now fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`, and the package no longer ships type declarations.

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - **Breaking:** Node.js 20 is no longer supported, as it reached end of life in April 2026. Use Node.js 22 or newer.

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - **Breaking:** tool input is validated more strictly, so mistakes are reported before anything reaches the Domeneshop API. Calls that the API used to accept may now be rejected, for example a DS `tag` sent as a string:
  
  - An empty or blank `host` is rejected. Before, `get_forward` and `delete_forward` with `host: ""` hit the list endpoint instead.
  - DNS `data` must not be empty, and A/AAAA records must carry an IPv4/IPv6 address respectively (also checked for the merged record in `patch_dns_record` and `upsert_dns_record`).
  - Type-specific DNS fields have ranges: `priority`, `weight`, `port` and the DS key tag 0-65535; `usage` 0-3, `selector` 0-1, `dtype` 0-2; `alg`, `digest` and `flags` 0-255. DS needs a numeric `tag`, CAA a string `tag`.
  - `update_dyndns` rejects hostnames containing whitespace.

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - **Breaking:** `update_forward` keeps the forward's stored `frame` setting when `frame` is omitted, instead of resetting it to `false`. Pass `frame: false` to turn framing off.

### Minor Changes

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Align tool input with Domeneshop's OpenAPI spec:
  
  - `create_forward` and `update_forward` accept `ftp://` destinations, which the API supports, in addition to `http://` and `https://`.
  - `update_dyndns` checks that each hostname is a valid hostname, and sends it the way the API expects: without a trailing dot, and as punycode for internationalised names (e.g. `blåbær.no`).

- [#65](https://github.com/martinzachariassen/domeneshop-mcp/pull/65) [`575c19a`](https://github.com/martinzachariassen/domeneshop-mcp/commit/575c19a339ba4a7d0434026084f4c5352e42a686) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - The DNS and forward tools that create or change something (`create_dns_record`, `update_dns_record`, `patch_dns_record`, `upsert_dns_record`, `create_forward`, `update_forward`) now declare an output schema, so clients get typed structured results from them as they already did from the read-only tools.

## 1.1.6

### Patch Changes

- [#62](https://github.com/martinzachariassen/domeneshop-mcp/pull/62) [`5a89924`](https://github.com/martinzachariassen/domeneshop-mcp/commit/5a89924ad8e1391dbf978328cc490442c72ef00a) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Maintenance roundup:
  
  - Update `@modelcontextprotocol/sdk` to 1.32.2 ([#59](https://github.com/martinzachariassen/domeneshop-mcp/pull/59)).
  - README banner: "MCP" is now plain text, without the glitch effect ([#56](https://github.com/martinzachariassen/domeneshop-mcp/pull/56)).
  - Tooling: Biome 2.6, with Markdown formatting kept off ([#51](https://github.com/martinzachariassen/domeneshop-mcp/pull/51)).
  - CI and release: `changesets/action` v2 ([#53](https://github.com/martinzachariassen/domeneshop-mcp/pull/53)), `actions/setup-node` v7 ([#50](https://github.com/martinzachariassen/domeneshop-mcp/pull/50)), `softprops/action-gh-release` v3 ([#54](https://github.com/martinzachariassen/domeneshop-mcp/pull/54)) and `github/codeql-action` 4.39.1 ([#52](https://github.com/martinzachariassen/domeneshop-mcp/pull/52), [#61](https://github.com/martinzachariassen/domeneshop-mcp/pull/61)), with all `codeql-action` steps now bumped together by Dependabot.

- [#57](https://github.com/martinzachariassen/domeneshop-mcp/pull/57) [`d057670`](https://github.com/martinzachariassen/domeneshop-mcp/commit/d0576707dbf0df26f0b16801b00af82beddad0d5) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update transitive dependencies (body-parser, fast-uri, ip-address, qs) to versions without known vulnerabilities.

## 1.1.5

### Patch Changes

- [#48](https://github.com/martinzachariassen/domeneshop-mcp/pull/48) [`bc85e18`](https://github.com/martinzachariassen/domeneshop-mcp/commit/bc85e1839ab51018ce62560b0a3f45f4d493f597) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add one-click install buttons for Cursor and VS Code to the README. The VS Code button prompts for the API token and secret and stores them securely.

## 1.1.4

### Patch Changes

- [#46](https://github.com/martinzachariassen/domeneshop-mcp/pull/46) [`46cbb8f`](https://github.com/martinzachariassen/domeneshop-mcp/commit/46cbb8f549be5d61f23cb71de542375930d0002a) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - GitHub Releases now include the npm tarball and SLSA build provenance (`multiple.intoto.jsonl`) for both the tarball and the Claude Desktop bundle. See SECURITY.md for how to verify them.

## 1.1.3

### Patch Changes

- [#44](https://github.com/martinzachariassen/domeneshop-mcp/pull/44) [`a369442`](https://github.com/martinzachariassen/domeneshop-mcp/commit/a369442f0a0e50de5dee77c9ec220fc35a7818f6) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - README: add a short "New to MCP?" primer, expand the Claude Code quick start (read-only and scope flags, `/mcp` check), document the Claude Desktop bundle step by step, and add a configuration table and more troubleshooting.

## 1.1.2

### Patch Changes

- [#42](https://github.com/martinzachariassen/domeneshop-mcp/pull/42) [`b4145b9`](https://github.com/martinzachariassen/domeneshop-mcp/commit/b4145b910774e8f7e1c1ad66c9e2a226d036b0cc) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Update dependencies, including zod 4.6.7, and add a banner to the README.

## 1.1.1

### Patch Changes

- [#37](https://github.com/martinzachariassen/domeneshop-mcp/pull/37) [`d24cf89`](https://github.com/martinzachariassen/domeneshop-mcp/commit/d24cf89e1f90d4db3f6d6ff4f28d732e19700224) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Install with Homebrew: `brew install martinzachariassen/tap/domeneshop-mcp`. Every release now also updates the Homebrew tap.

## 1.1.0

### Minor Changes

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`511a6e9`](https://github.com/martinzachariassen/domeneshop-mcp/commit/511a6e948ec7a8ab0e6b7eb78f9bd7182d082281) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add access control and CLI polish. `DOMENESHOP_READ_ONLY` exposes only read-only tools, `DOMENESHOP_TOOLS` / `DOMENESHOP_DISABLED_TOOLS` allow- or deny-list individual tools (misspelled names fail at startup), `DOMENESHOP_TIMEOUT_MS` sets the request timeout and `DOMENESHOP_DEBUG` logs API requests to stderr. The CLI gains `--help`, rejects unknown arguments with exit code 2, trims whitespace around credentials and shuts down cleanly on SIGINT/SIGTERM.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`7c690b3`](https://github.com/martinzachariassen/domeneshop-mcp/commit/7c690b38aed2ab85a73e8cf62403f70eb476cc0a) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Add two DNS helper tools:
  
  - `patch_dns_record` changes only the fields you pass. It reads the record first, so `ttl`, `priority` and the other fields are no longer reset by accident the way they can be with `update_dns_record`.
  - `upsert_dns_record` updates the single record for a host and type, or creates it if there is none. When the host has several records of that type (common for MX and TXT), it refuses and lists their IDs instead of guessing.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`872be45`](https://github.com/martinzachariassen/domeneshop-mcp/commit/872be455fcfb4e4ea279ddd2478e0f6d498353eb) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Polish the MCP surface:
  
  - Every tool now has a human-readable title and the `openWorldHint` annotation, and the server sends usage instructions on initialize.
  - Inputs are validated before anything reaches Domeneshop: TTL range and multiple of 60, `http(s)` forward URLs, IP addresses for dynamic DNS (now including comma-separated IPv4/IPv6 lists), enums for the `list_dns_records` type and `list_invoices` status filters, and the fields each record type requires (e.g. `priority` for MX).
  - Read-only tools declare an `outputSchema` and return `structuredContent`; lists are wrapped as `{ domains }`, `{ records }`, `{ forwards }` and `{ invoices }` there, while the text content stays the plain array.
  - `create_dns_record` and `update_dns_record` return the record as stored instead of just an ID or a confirmation, and delete/dyndns messages say what was changed.
  - Cancelling a tool call from the client now aborts the underlying API request.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`1727632`](https://github.com/martinzachariassen/domeneshop-mcp/commit/17276320bb0447a5e54f5bed251a652a041f372d) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Make the API client more robust: requests now time out after 30 seconds, `GET`/`PUT`/`DELETE` are retried on 429/502/503/504 and network errors (honouring `Retry-After`, never retrying `POST`), a `User-Agent` header identifies the server, and error messages explain common statuses (401/403/404/409/429/5xx) with HTML bodies stripped and long bodies truncated. Network failures and timeouts surface as `DomeneshopNetworkError`. Node 20.3 or newer is now required.

### Patch Changes

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`855be46`](https://github.com/martinzachariassen/domeneshop-mcp/commit/855be46840521455ec79ceb9755b016506841b9c) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Publish to the official MCP Registry as `io.github.martinzachariassen/domeneshop-mcp` and attach a one-click Claude Desktop bundle (`.mcpb`) to each GitHub Release. The package is now published with `publishConfig` (public, provenance) and requires at least the MCP SDK and zod versions it is tested against.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`87163b5`](https://github.com/martinzachariassen/domeneshop-mcp/commit/87163b52dd897ee4f598fe25f825ccb55d8cee6e) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - `update_dyndns` now tells the model it can update several comma-separated hostnames in one call, as the Domeneshop API allows. The `Invoice` type marks `due_date` and `paid_date` as nullable, matching what the API returns for unpaid invoices.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`7f86965`](https://github.com/martinzachariassen/domeneshop-mcp/commit/7f86965e1fad7f949f728b472c863e210f5ee540) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Fixes from a review pass:
  
  - `update_dyndns` strips spaces around commas in `hostname` and `myip` before calling the API, and treats an empty `myip` as omitted.
  - `upsert_dns_record` keeps the stored `ttl`, `priority` and other optional fields when it updates an existing record and they are left out, instead of resetting them.
  - A create that times out or loses its connection now says it may still have been applied, so the model checks before retrying and does not create a duplicate.
  - A `DELETE` retried after a lost connection treats a `404` as success, since the first attempt already removed the resource.
  - The server logs a warning when the tool filters hide an allowlisted tool (e.g. a write tool in read-only mode) or leave no tools at all.
  - Clearer messages for a `412` from the forwards API and for `update_forward`, which cannot change a forward's host.

- [#34](https://github.com/martinzachariassen/domeneshop-mcp/pull/34) [`a584d13`](https://github.com/martinzachariassen/domeneshop-mcp/commit/a584d1344ecba45f60526b15b42dd0708e0c1ac1) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Require `@modelcontextprotocol/sdk` 1.32.1 or newer, which fixes several security advisories (GHSA-22jm-h49p-29qw, GHSA-6prh-2h8m-c8cw, GHSA-46jr-4wx8-v453, GHSA-rvq5-wwqv-78pq).

## 1.0.4

### Patch Changes

- Update dependencies, including `@modelcontextprotocol/sdk` 1.31.0 and zod 4.6, and resolve npm audit advisories in transitive dependencies.

## 1.0.3

### Patch Changes

- [#11](https://github.com/martinzachariassen/domeneshop-mcp/pull/11) [`fe54cb3`](https://github.com/martinzachariassen/domeneshop-mcp/commit/fe54cb30944801983814540dc4489372308d9a90) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Refresh README structure and trim non-essential comments across the codebase.

## 1.0.2

### Patch Changes

- [#10](https://github.com/martinzachariassen/domeneshop-mcp/pull/10) [`c21008b`](https://github.com/martinzachariassen/domeneshop-mcp/commit/c21008bf12dd1c9f60aa434439dcddca3b59d499) Thanks [@martinzachariassen](https://github.com/martinzachariassen)! - Document that this is a standard MCP server usable with any MCP-compatible client, not just Claude, and add setup instructions for Claude Desktop, Cursor, VS Code, Codex and other clients alongside Claude Code.

## 1.0.1

### Patch Changes

- Make the release workflow idempotent: skip `npm publish` when the current
  version is already on the registry instead of failing the run.

## 1.0.0

Initial public release: an MCP server exposing the Domeneshop API (domains,
DNS records, HTTP forwards, dynamic DNS and invoices) as 15 tools.

Future releases are documented here automatically by
[Changesets](https://github.com/changesets/changesets) — see
`.changeset/README.md` for the workflow.

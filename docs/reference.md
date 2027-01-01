# Reference

All settings, tools and record types. You don't need to know the tool names to
use the server, because the assistant picks them for you.

## Settings

Settings are environment variables. Put them in the `env` block of your app's
config, or pass them with `--env` in Claude Code and Codex. Only the first two are
required. The Claude Desktop bundle has only the token, the secret and read-only
mode: for the others, [set it up by hand](clients.md#claude-desktop).

| Variable | Required | Description |
| --- | --- | --- |
| `DOMENESHOP_API_TOKEN` | Yes | API token from the Domeneshop control panel |
| `DOMENESHOP_API_SECRET` | Yes | The matching API secret |
| `DOMENESHOP_READ_ONLY` | No | `true` to expose only read-only tools |
| `DOMENESHOP_TOOLS` | No | Comma-separated allowlist of tool names to expose |
| `DOMENESHOP_DISABLED_TOOLS` | No | Comma-separated tool names to hide |
| `DOMENESHOP_TIMEOUT_MS` | No | Timeout in milliseconds for each attempt of an API request (default `30000`); a retry gets a fresh timeout |
| `DOMENESHOP_DEBUG` | No | `true` to log every API request to stderr |

The tool settings combine: a tool must pass all of them to be available.

```mermaid
flowchart TD
  accTitle: How the tool settings combine
  accDescr: A tool is hidden if read-only mode is on and the tool changes something, if DOMENESHOP_TOOLS is set and does not list it, or if DOMENESHOP_DISABLED_TOOLS lists it. Otherwise it is available.
  ro[Read-only mode on, and<br/>the tool changes something?]
  ro -- no --> allow[DOMENESHOP_TOOLS set,<br/>and the tool not in it?]
  allow -- no --> deny[Listed in<br/>DOMENESHOP_DISABLED_TOOLS?]
  deny -- no --> ok([Available])
  ro -- yes --> hidden([Hidden])
  allow -- yes --> hidden
  deny -- yes --> hidden
```

A misspelled tool name stops the server at startup, so a typo can't leave a tool
exposed.

## Tools

There are 19 tools: 10 that only read, and 9 that change something. **Access** is
what each tool reports to your app, which uses it to decide when to ask you.

| Area | Tool | Access | Description |
| --- | --- | --- | --- |
| Domains | `list_domains` | Read-only | List all domains on the account, optionally filtered by name |
| | `get_domain` | Read-only | Get a single domain by its Domeneshop domain ID |
| DNS | `list_dns_records` | Read-only | List a domain's records, optionally filtered by host and type |
| | `find_dns_records` | Read-only | Find records across all domains by value, host or type; names the domains it could not read |
| | `get_dns_record` | Read-only | Get a single record by ID |
| | `create_dns_record` | Adds | Create a record and return it as stored |
| | `update_dns_record` | Overwrites | Replace a whole record (see [Good to know](#good-to-know)) |
| | `patch_dns_record` | Overwrites | Change only the given fields of a record |
| | `upsert_dns_record` | Overwrites | Update the single record for a host and type, or create it if there is none |
| | `delete_dns_record` | Deletes | Delete a record |
| Email | `check_email_dns` | Read-only | Check a domain's stored MX, SPF, DKIM and DMARC records and explain what is missing or wrong; does not query public DNS |
| Forwarding | `list_forwards` | Read-only | List a domain's HTTP forwards |
| | `get_forward` | Read-only | Get the forward for one host |
| | `create_forward` | Adds | Create a forward to an `http://`, `https://` or `ftp://` URL |
| | `update_forward` | Overwrites | Update a forward's destination or frame setting; an omitted `frame` keeps its stored value |
| | `delete_forward` | Deletes | Delete a forward |
| Dynamic DNS | `update_dyndns` | Overwrites | Point one or more comma-separated hostnames at up to nine IPv4/IPv6 addresses, or at the caller's apparent IP; creates the record if missing |
| Invoices | `list_invoices` | Read-only | List invoices from the past three years, optionally filtered by status |
| | `get_invoice` | Read-only | Get a single invoice |

### Good to know

**Which tool writes a DNS record?** The assistant chooses, but this is how they
differ:

```mermaid
flowchart LR
  accTitle: Choosing between create, patch, update and upsert
  accDescr: To add one more record, use create_dns_record. To change a few fields, use patch_dns_record. To replace a whole record, use update_dns_record. To make sure there is one record of a type, whether or not it exists already, use upsert_dns_record.
  add[Add one more] --> create([create_dns_record])
  few[Change a few fields] --> patch([patch_dns_record])
  all[Replace a whole record] --> update([update_dns_record])
  one[Have one of this type,<br/>new or not] --> upsert([upsert_dns_record])
```

`upsert_dns_record` looks at what is there first:

```mermaid
flowchart TD
  accTitle: What upsert_dns_record does
  accDescr: If the host has no record of the type, it creates one. If it has one, it updates it, unless it is a TXT record with another value. In that case, and when there are several, it refuses and lists what is there.
  count{How many of<br/>this type?}
  count -- none --> creates([Creates it])
  count -- one --> txt{TXT with<br/>another value?}
  count -- several --> refuses([Refuses, and<br/>lists them])
  txt -- no --> updates([Updates it])
  txt -- yes --> refuses
```

- **Fields left out:** `patch_dns_record` keeps them. `update_dns_record` needs every
  field the record type requires, and keeps only the TTL.
- **Host and type are fixed:** Domeneshop cannot change them on an existing record.
  `patch_dns_record` and `update_dns_record` refuse, and say to delete the record and
  create a new one.
- **Old values:** tools that update or delete a record or forward return what was
  there before, as `previous` or `deleted`.
- **Why `upsert_dns_record` refuses:** several records of one type are normal for `MX`
  and `TXT`, and a `TXT` record with another value may be your SPF record or a
  verification code. It doesn't guess which one to replace.
- **Duplicates:** `create_dns_record` refuses a record that already exists. Another
  value for the same host and type is fine.
- **Checks before sending:** TTL, IP addresses, URLs, the host of an `ANAME`
  record and the fields each record type needs are checked first. Arguments a tool doesn't know are rejected.

## Record types

| Type | Fields beyond `host`, `data` and `ttl` |
| --- | --- |
| `A`, `AAAA`, `ANAME`, `CNAME`, `NS`, `TXT` | — |
| `MX` | `priority` |
| `SRV` | `priority`, `weight`, `port` |
| `TLSA` | `usage`, `selector`, `dtype` |
| `DS` | `tag`, `alg`, `digest` |
| `CAA` | `flags`, `tag` |

`tag` is a number for `DS` (the key tag, 0-65535) and for `CAA` the property
tag: `issue`, `issuewild` or `iodef`. `A` and `AAAA` data must be an address of the
matching family, and the numeric fields are range-checked.

`ANAME` only works on the domain itself (host `@`). Use `CNAME` for a subdomain.

TTL is 60 to 604800 seconds, and a multiple of 60. A new record gets 3600, one hour, if
you don't say otherwise.

## MCP versions

The server speaks the MCP version `2026-07-28`, and the older ones that start with
an `initialize` request, up to `2025-11-25`. Your app and the server agree on one
when they connect, so there is nothing to set.

## Command line

Your AI app starts the program, so you rarely need this:

```sh
npx -y domeneshop-mcp --version   # print the version
npx -y domeneshop-mcp --help      # list the settings
```

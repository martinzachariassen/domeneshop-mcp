# Troubleshooting

Find what you see, and try the fix.

| What you see | What to do |
| --- | --- |
| The assistant doesn't know about your domains | Restart the app and start a new chat. Most apps load servers only at startup. In Claude Code, type `/mcp` to see the status. |
| The server won't start | Check `node --version`: you need 22 or newer, except with the Claude Desktop bundle. Then run `npx -y domeneshop-mcp --version`, which should print a version number. |
| It stopped after you edited a config file | Look for a missing comma or bracket. Compare with the [standard config](clients.md#standard-config). |
| `API returned status 401` | The token or secret is wrong. Copy both again from [domeneshop.no/admin?view=api](https://www.domeneshop.no/admin?view=api). |
| `API returned status 404` | The domain or record wasn't found on this account. Ask the assistant to list your domains or records first. |
| A forward can't be changed or deleted | If the name has a hyphen, such as `my-shop`, Domeneshop's API can't do it. Use the Domeneshop control panel. |
| "already exists ... nothing was created" | Nothing was added, because the domain has that exact record. To change its TTL, ask for that instead. |
| "already has a TXT record with another value" | Nothing was changed. Say whether to replace the old value or keep both. Keep both if the old one is something else, such as SPF. |
| "cannot change the host" or "the type" | Nothing was changed. Domeneshop can't rename a record or change its type. Ask the assistant to delete it and create a new one. |
| "only accepts ANAME records on the domain itself" | Nothing was changed. Ask for a `CNAME` record instead, which works for names such as `www`. |
| A text shows `Ã¥`, `Ã¦` or `Ã¸` instead of `å`, `æ` or `ø` | Version 2.0.12 and older could damage such a text when changing the record. Update, and then ask the assistant to set the right text again. |
| "may still have been applied" | The connection failed before Domeneshop confirmed. Ask the assistant to list the records or forwards before trying again. |
| A DNS change doesn't show | Usually it only needs time, often up to an hour. See [below](#when-a-dns-change-doesnt-show). |
| Requests time out | Each attempt gets 30 seconds, and some are retried. Raise the limit with [`DOMENESHOP_TIMEOUT_MS`](reference.md#settings). |
| The assistant says it can't change anything | Read-only mode may be on. See [settings](reference.md#settings). |

## When a DNS change doesn't show

Ask the assistant *"Show that record, and which nameservers the domain uses"*. Then:

```mermaid
flowchart TD
  accTitle: Finding out why a DNS change does not show
  accDescr: If the record is not saved with the new value, ask for the change again. If it is, but the domain does not use Domeneshop's nameservers, change the record where its DNS is managed. Otherwise wait until the record's old TTL has passed, usually an hour. If it still doesn't show, open an issue.
  saved[Is the new value saved?]
  saved -- no --> again([Ask for the change again])
  saved -- yes --> ns[Does the domain use<br/>Domeneshop's nameservers?]
  ns -- no --> other([Change it where the<br/>domain's DNS is managed])
  ns -- yes --> ttl[Has the old TTL passed?]
  ttl -- no --> wait([Wait, usually<br/>up to an hour])
  ttl -- yes --> issue([Open an issue])
```

## See what the server does

Set [`DOMENESHOP_DEBUG=true`](reference.md#settings) and restart the app. The server then logs each
request, with its path, status and duration, but never your token or secret. Most
apps show this in their MCP logs.

## Still stuck?

[Open an issue](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose),
and say which app you use and what you see. Leave out your token and secret.

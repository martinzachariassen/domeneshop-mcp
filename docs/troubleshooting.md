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
| "may still have been applied" | The connection failed before Domeneshop confirmed. Ask the assistant to list the records or forwards before trying again. |
| A DNS change doesn't show | Others may remember the old value for up to an hour, or as long as the record's TTL. Ask the assistant to show the record, to confirm that it is saved. If it is and nothing changes, check that the domain uses Domeneshop's nameservers. |
| Requests time out | Each attempt gets 30 seconds, and some are retried. Raise the limit with [`DOMENESHOP_TIMEOUT_MS`](reference.md#settings). |
| The assistant says it can't change anything | Read-only mode may be on. See [settings](reference.md#settings). |

## See what the server does

Set [`DOMENESHOP_DEBUG=true`](reference.md#settings) and restart the app. The server then logs each
request, with its path, status and duration, but never your token or secret. Most
apps show this in their MCP logs.

## Still stuck?

[Open an issue](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose),
and say which app you use and what you see. Leave out your token and secret.

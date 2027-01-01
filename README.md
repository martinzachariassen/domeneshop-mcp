<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/martinzachariassen/domeneshop-mcp/main/.github/assets/banner-dark.svg">
    <img src="https://raw.githubusercontent.com/martinzachariassen/domeneshop-mcp/main/.github/assets/banner-light.svg" alt="domeneshop-mcp: manage your Domeneshop domains from any AI assistant" width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/domeneshop-mcp"><img src="https://img.shields.io/npm/v/domeneshop-mcp" alt="npm version"></a>
  <a href="https://github.com/martinzachariassen/domeneshop-mcp/actions/workflows/ci.yml"><img src="https://github.com/martinzachariassen/domeneshop-mcp/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://glama.ai/mcp/servers/martinzachariassen/domeneshop-mcp"><img src="https://glama.ai/mcp/servers/martinzachariassen/domeneshop-mcp/badges/score.svg" alt="Glama score"></a>
  <a href="https://github.com/martinzachariassen/domeneshop-mcp/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/domeneshop-mcp" alt="MIT license"></a>
</p>

**Manage your [Domeneshop](https://www.domeneshop.no) domains by asking your AI
assistant.** Say what you want in plain language, and it finds the right
settings and changes them for you.

<p align="center">
  <img src="https://raw.githubusercontent.com/martinzachariassen/domeneshop-mcp/main/.github/assets/demo.gif" alt="A Claude Code session. Asked to point blog.example.no to a GitHub Pages site, Claude shows the DNS record it wants to create, waits for approval and adds it. It then lists every DNS record for example.no, with the new one next to the others." width="800">
</p>

## What you can ask

- "Which of my domains renew this year?"
- "Point blog.example.no to my GitHub Pages site, your-name.github.io"
- "Show all DNS records for example.no"
- "Which of my names point to the old server, 192.0.2.1?"
- "Is email set up correctly for example.no?"
- "Forward old.example.no to https://example.no"
- "Add the TXT record Google gave me to verify my domain"

*DNS records* are the settings that tell the internet where your website and
email are. More examples, step by step: [recipes](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/recipes.md).

## Get started

### 1. Get your API token and secret

Log in to Domeneshop and create them at
[domeneshop.no/admin?view=api](https://www.domeneshop.no/admin?view=api). Treat
them like a password. You can delete them there at any time to cut off access.

### 2. Add it to your AI app

**Claude Desktop** (nothing else to install)

1. Open the [latest release](https://github.com/martinzachariassen/domeneshop-mcp/releases/latest) and, under **Assets**,
   click the file ending in `.mcpb`. Ignore the other files.
2. Double-click the file to open it in Claude Desktop. Nothing happens? See
   [setup for Claude Desktop](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/clients.md#claude-desktop).
3. Paste your token and secret, and install. Turn on **Read-only mode** if you
   only want to look for now.

**Claude Code** (needs [Node.js](https://nodejs.org) 22 or newer)

```sh
claude mcp add domeneshop --scope user --env DOMENESHOP_API_TOKEN=<your-api-token> --env DOMENESHOP_API_SECRET=<your-api-secret> -- npx -y domeneshop-mcp
```

**Cursor and VS Code** (need [Node.js](https://nodejs.org) 22 or newer)

[![Install in Cursor](https://img.shields.io/badge/Cursor-Install-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=domeneshop&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImRvbWVuZXNob3AtbWNwIl0sImVudiI6eyJET01FTkVTSE9QX0FQSV9UT0tFTiI6Ijx5b3VyLWFwaS10b2tlbj4iLCJET01FTkVTSE9QX0FQSV9TRUNSRVQiOiI8eW91ci1hcGktc2VjcmV0PiJ9fQ%3D%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=domeneshop&inputs=%5B%7B%22type%22%3A%22promptString%22%2C%22id%22%3A%22domeneshop_api_token%22%2C%22description%22%3A%22Domeneshop%20API%20token%22%2C%22password%22%3Atrue%7D%2C%7B%22type%22%3A%22promptString%22%2C%22id%22%3A%22domeneshop_api_secret%22%2C%22description%22%3A%22Domeneshop%20API%20secret%22%2C%22password%22%3Atrue%7D%5D&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22domeneshop-mcp%22%5D%2C%22env%22%3A%7B%22DOMENESHOP_API_TOKEN%22%3A%22%24%7Binput%3Adomeneshop_api_token%7D%22%2C%22DOMENESHOP_API_SECRET%22%3A%22%24%7Binput%3Adomeneshop_api_secret%7D%22%7D%7D)

VS Code asks for your token and secret. For Cursor, open
`~/.cursor/mcp.json` afterwards and replace the two placeholders with your own.

**Codex, Windsurf or another app?** See [setup for every app](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/clients.md).

### 3. Try it

Start a new chat and ask:

> List my Domeneshop domains

You should see the domains on your account. If not, see
[troubleshooting](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/troubleshooting.md).

**Only want to look?** In read-only mode the assistant can see everything but
change nothing. It is a switch in Claude Desktop. In other apps, add
`DOMENESHOP_READ_ONLY=true` next to the token and secret.

## Is it safe?

- **You stay in control.** Most AI apps show each change and ask before making
  it. That is a setting in your app, so keep it on: these are live changes, and
  a wrong one can take a website or mailbox offline.
- **Your token and secret go only to Domeneshop.** The server runs on your own
  computer, and never logs them. What the assistant looks up, such as domains and
  invoices, is shared with your AI app and the company behind it, like the rest
  of the chat.
- **You decide what it can do.** A Domeneshop token gives access to everything the
  API can do on your account. Read-only mode blocks all changes, and in apps with
  a config file you can also
  [hide single tools](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/reference.md#settings).

There is no undo button, but the assistant gets the old values of whatever it
changes or deletes, so you can ask it to put them back. Before a big change, ask
it to list all DNS records and keep the list. Read more about
[safety and privacy](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/how-it-works.md#safety).

## How it works

```text
You  →  your AI app  →  domeneshop-mcp  →  Domeneshop
        (Claude, ...)   (on your computer)
```

This is an *MCP server*: a small program that gives an AI app new abilities,
using an open standard called [MCP](https://modelcontextprotocol.io). Your app
starts it in the background, so you never have to run it yourself.
[How it works, in more detail](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/how-it-works.md).

## What it covers

| Area | What the assistant can do |
| --- | --- |
| Domains | List your domains, with renewal dates and nameservers |
| DNS | See, add, change and delete records of every type Domeneshop supports, and search all domains at once |
| Email | Check that MX, SPF, DKIM and DMARC are in place |
| Forwarding | Send visitors from one address to another |
| Dynamic DNS | Keep a name pointed at your current IP address |
| Invoices | List and look up invoices |

Every tool and setting is listed in the [reference](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/reference.md).

## Learn more

- [Recipes](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/recipes.md): common tasks, from website to email
- [Setup for every app](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/clients.md): also Homebrew, updating and uninstalling
- [How it works](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/how-it-works.md): privacy, safety and DNS words explained
- [Reference](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/reference.md): all tools, settings and record types
- [Troubleshooting](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/docs/troubleshooting.md)

## Help and contributing

Something not working, or an idea?
[Open an issue](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose).
Code and documentation are welcome too: start with
[CONTRIBUTING.md](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/CONTRIBUTING.md). Report security problems privately, as
described in [SECURITY.md](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/SECURITY.md).
Everyone taking part follows the [Code of Conduct](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/CODE_OF_CONDUCT.md).

This is an independent open source project, not made by Domeneshop.
[MIT licensed](https://github.com/martinzachariassen/domeneshop-mcp/blob/main/LICENSE).

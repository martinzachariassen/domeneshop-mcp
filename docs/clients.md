# Setup for every app

You need an API token and secret from
[domeneshop.no/admin?view=api](https://www.domeneshop.no/admin?view=api). Every
app except Claude Desktop also needs [Node.js](https://nodejs.org) 22 or newer.

Jump to: [Claude Desktop](#claude-desktop) · [Claude Code](#claude-code) ·
[Cursor](#cursor) · [VS Code](#vs-code) ·
[Codex and ChatGPT](#codex-and-chatgpt) · [Devin Desktop](#devin-desktop) ·
[Other apps](#other-apps) · [Homebrew and npm](#homebrew-and-npm) ·
[Update](#update) · [Uninstall](#uninstall)

**Where your secret ends up:** Claude Desktop (with the bundle) stores it
securely. All other setups, including the Cursor button and the `claude` and
`codex` commands, save it as readable text in the app's config file. Never share or commit that file.

## Claude Desktop

1. Open the [latest release](https://github.com/martinzachariassen/domeneshop-mcp/releases/latest) and download the file ending in `.mcpb`.
   It is an installer for Claude Desktop (an *MCP bundle*) with everything included, so
   you don't need the other files.
2. Double-click it. If nothing happens, go to **Settings → Desktop app →
   Manage** (next to *Extensions*) and drag the file onto the page. Menu names can
   differ between versions.
3. Paste your token and secret. Turn on read-only mode if you only want to look.
4. Install, start a new chat and ask *"List my Domeneshop domains"*.

**Using a work account?** Your organization can turn extensions off or limit which
ones you can install. Ask whoever manages Claude there.

The bundle has no other settings than read-only mode. To use
[the rest](reference.md#settings), set it up by hand.

<details>
<summary>Set it up by hand instead</summary>

Needs Node.js. Open **Settings → Developer → Edit Config**, add the
[standard config](#standard-config) and restart Claude Desktop. The file is:

| Platform | Path |
| --- | --- |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

</details>

## Claude Code

```sh
claude mcp add domeneshop --scope user --env DOMENESHOP_API_TOKEN=<your-api-token> --env DOMENESHOP_API_SECRET=<your-api-secret> -- npx -y domeneshop-mcp
```

`--scope user` makes it available in all your projects. Leave it out to add it
to the current project only. Run `/mcp` in a session to see that it is connected.

<details>
<summary>Share the setup with your team</summary>

`--scope project` writes `.mcp.json` in the project, which is meant to be
committed. Don't put your token and secret in it. Refer to environment variables
instead, which each person sets on their own machine:

```json
{
  "mcpServers": {
    "domeneshop": {
      "command": "npx",
      "args": ["-y", "domeneshop-mcp"],
      "env": {
        "DOMENESHOP_API_TOKEN": "${DOMENESHOP_API_TOKEN}",
        "DOMENESHOP_API_SECRET": "${DOMENESHOP_API_SECRET}"
      }
    }
  }
}
```

</details>

## Cursor

Cursor is being renamed Grok Build. The button and file below are the same.

[![Install in Cursor](https://img.shields.io/badge/Cursor-Install-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=domeneshop&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImRvbWVuZXNob3AtbWNwIl0sImVudiI6eyJET01FTkVTSE9QX0FQSV9UT0tFTiI6Ijx5b3VyLWFwaS10b2tlbj4iLCJET01FTkVTSE9QX0FQSV9TRUNSRVQiOiI8eW91ci1hcGktc2VjcmV0PiJ9fQ%3D%3D)

The button installs the server with placeholders. Then open
`~/.cursor/mcp.json` (on Windows `%USERPROFILE%\.cursor\mcp.json`) and fill in your
own token and secret.

To do it by hand, add the [standard config](#standard-config) to
the same file, or to `.cursor/mcp.json` in one project.

## VS Code

These steps are for Copilot in VS Code. Add this to `~/.copilot/mcp-config.json`
(on Windows `%USERPROFILE%\.copilot\mcp-config.json`), or create the file:

```json
{
  "mcpServers": {
    "domeneshop": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "domeneshop-mcp"],
      "env": {
        "DOMENESHOP_API_TOKEN": "<your-api-token>",
        "DOMENESHOP_API_SECRET": "<your-api-secret>"
      },
      "tools": ["*"]
    }
  }
}
```

GitHub Copilot CLI uses the same file.

**Did you use the install button before?** It added the server to VS Code's own
`mcp.json`, for the *Local* chat mode that
[VS Code removes in February 2027](https://code.visualstudio.com/docs/agents/reference/mcp-configuration).
Copilot doesn't accept that setup, because it asks for the secret. Use the file
above instead.

## Codex and ChatGPT

The ChatGPT desktop app, Codex CLI and the Codex editor extension share one
setup, so you only do this once.

**In the ChatGPT desktop app:** open **Settings → MCP servers → Add server**. Enter
the name `domeneshop`, choose **STDIO**, and fill in the command `npx`, the
arguments `-y` and `domeneshop-mcp`, and the environment variables
`DOMENESHOP_API_TOKEN` and `DOMENESHOP_API_SECRET`. Save, and select **Restart**.

**In a terminal:**

```sh
codex mcp add domeneshop --env DOMENESHOP_API_TOKEN=<your-api-token> --env DOMENESHOP_API_SECRET=<your-api-secret> -- npx -y domeneshop-mcp
```

<details>
<summary>Set it up by hand instead</summary>

Add this to `~/.codex/config.toml` (`%USERPROFILE%\.codex\config.toml` on
Windows):

```toml
[mcp_servers.domeneshop]
command = "npx"
args = ["-y", "domeneshop-mcp"]
env = { DOMENESHOP_API_TOKEN = "<your-api-token>", DOMENESHOP_API_SECRET = "<your-api-secret>" }
```

</details>

## Devin Desktop

Devin Desktop is the new name for Windsurf. Open the **Customize** page, click
**MCPs**, and open the config file under **This computer**. Add the
[standard config](#standard-config). The file is `~/.config/devin/mcp_config.json`
(`%APPDATA%\devin\mcp_config.json` on Windows).

## Other apps

Cline, Continue, LM Studio and any other app that can start a local
(*stdio*) MCP server will work. Look up where your app keeps its MCP config, and
add the standard config there.

### Standard config

```json
{
  "mcpServers": {
    "domeneshop": {
      "command": "npx",
      "args": ["-y", "domeneshop-mcp"],
      "env": {
        "DOMENESHOP_API_TOKEN": "<your-api-token>",
        "DOMENESHOP_API_SECRET": "<your-api-secret>"
      }
    }
  }
}
```

If the file already lists other servers, add only the `"domeneshop"` part,
inside the existing `"mcpServers"`. Restart the app afterwards.

[More settings](reference.md#settings), such as read-only mode, go in the same
`env` block.

## Homebrew and npm

With `npx`, there is nothing to install first. If you prefer a fixed install:

```sh
brew install martinzachariassen/tap/domeneshop-mcp   # macOS and Linux
npm install -g domeneshop-mcp                        # anywhere with Node.js
```

Then use `domeneshop-mcp` as the command, without arguments. Apps such as Claude
Desktop often can't find Homebrew programs by name. Give them the full path,
which `which domeneshop-mcp` prints.

## Update

| Installed with | How to update |
| --- | --- |
| Claude Desktop bundle | Download and open the newest `.mcpb` file |
| `npx` | Write `domeneshop-mcp@latest` instead of `domeneshop-mcp` in the config, and restart the app |
| Homebrew | `brew upgrade domeneshop-mcp` |
| npm | `npm install -g domeneshop-mcp@latest` |

## Uninstall

1. Remove the server from your app: uninstall the extension in Claude Desktop's
   settings, run `claude mcp remove domeneshop` for Claude Code, or delete the
   `domeneshop` entry from the config file.
2. If you installed it with Homebrew or npm, run
   `brew uninstall domeneshop-mcp` or `npm uninstall -g domeneshop-mcp`.
3. Delete the token in the
   [Domeneshop control panel](https://www.domeneshop.no/admin?view=api), so it
   can no longer be used.

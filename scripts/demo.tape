# Records .github/assets/demo.gif, the demo in the README: a real Claude Code
# session talking to scripts/demo-server.mjs. Needs vhs and a logged-in Claude Code.
# Run `npm run demo:build`, which also crops away Claude Code's start banner, since
# that shows the account's plan and promotions.
#
# Claude Code asks whether to trust /tmp/domeneshop-demo the first time. Start
# `claude` there once and accept before recording.
#
# The session ignores personal settings and other MCP servers, and is asked for
# short answers so they fit the frame. Look through the GIF before committing it.

Output "/tmp/domeneshop-demo/raw.gif"

Set Shell "bash"
Set FontSize 20
Set Width 1200
Set Height 912
Set Padding 28
Set Framerate 12
Set TypingSpeed 45ms
Set Theme "Catppuccin Mocha"
Set WaitTimeout 90s

Hide
Type `export REPO=$PWD PS1='> '; mkdir -p /tmp/domeneshop-demo; cd /tmp/domeneshop-demo; clear` Enter
Type `claude --model haiku --setting-sources project --settings "{\"spinnerTipsEnabled\":false}" --strict-mcp-config --tools "" --permission-mode manual --append-system-prompt "Answer in at most two short lines, without follow-up questions. Show DNS records as a compact table with host, type and value, and nothing else." --allowedTools mcp__domeneshop__list_domains mcp__domeneshop__list_dns_records --mcp-config "{\"mcpServers\":{\"domeneshop\":{\"command\":\"$REPO/node_modules/.bin/tsx\",\"args\":[\"$REPO/scripts/demo-server.mjs\"]}}}"` Enter
Wait+Screen /manual mode on/
Sleep 1s
Show

Sleep 500ms
Type "Point blog.example.no to my GitHub Pages site, your-name.github.io"
Sleep 300ms
Enter
Wait+Screen /Do you want to proceed/
Sleep 3s
Enter
Wait+Screen /done [0-9]/
Sleep 3s

Type "Show all DNS records for example.no"
Sleep 300ms
Enter
Wait+Screen /Show all(.|\n)*done [0-9]/
Sleep 5s

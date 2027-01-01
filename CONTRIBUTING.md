# Contributing

Thanks for helping out. Fixing a typo, improving an explanation and reporting a
bug are as welcome as code. For a larger change, please
[open an issue](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose)
first, so we can agree on the direction.

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Get started

You need [Node.js](https://nodejs.org) 22 or newer. You don't need a Domeneshop
account: the tests run against a local stand-in for the API.

```sh
git clone https://github.com/martinzachariassen/domeneshop-mcp.git
cd domeneshop-mcp
npm install
npm test
```

If the tests pass, you are ready. To send a change, fork the repository, make the
change on a branch and open a pull request. The template has a short checklist.

## Everyday commands

```sh
npm test               # run the tests
npm run check          # lint and format, fixing what it can
npm run typecheck      # check the types
npm run test:coverage  # tests, with the 90 % coverage CI requires
npm run build          # compile to ./dist
```

A Git hook runs Biome on the files you commit, and checks the types. CI runs the
checks above on Node.js 22, 24 and 26, and runs the tests on Windows. It also checks
that the README banner and the SVG diagrams are up to date, that the package and the
Claude Desktop bundle build, and that no dependency has a known serious
vulnerability.

`npm run dev` starts the server from source. It needs `DOMENESHOP_API_TOKEN` and
`DOMENESHOP_API_SECRET`, and then waits for an MCP client on stdin.

## Where things are

```
src/
  domeneshop/       Domeneshop API client (HTTP transport + one resource per endpoint group)
  mcp/              MCP server: tool registration, input fields, record validation, results
  cli.ts            Flag parsing, configuration and startup, with injectable process I/O
  index.ts          bin entry point, wiring cli.ts to stdio
test/
  domeneshop/       Client tests, against a local HTTP server
  mcp/              Tool tests over an in-memory MCP transport, mirroring src/mcp
  contract/         Client and tools checked against Domeneshop's OpenAPI spec
  e2e/              Opt-in tests against the live API
  support/          Test server and MCP harness helpers
docs/               User documentation, linked from the README
scripts/            Release, bundle, spec-sync, banner, diagram and demo scripts
```

[How it works](docs/how-it-works.md) explains the whole picture, and the
[API notes](docs/api-notes.md) collect what Domeneshop's published spec leaves out.

## Writing documentation

The README is for someone who has never heard of MCP: keep it short, and put
details in `docs/`. Use everyday words, and explain a technical term the first
time. The README is also shown on npm, so its links and images must be absolute
URLs. A test checks that links between the documents work, and that
`docs/reference.md` lists every tool and setting.

Explain how something works with a diagram when that is clearer than text. In
`docs/` and this file, write it as [Mermaid](https://mermaid.js.org), with
`accTitle` and `accDescr` for people who can't see it. The README needs SVG, because
npm doesn't render Mermaid: edit `scripts/build-diagrams.mjs` and run
`npm run diagrams:build`. Anything the reader must know, such as a safety warning,
also belongs in the text.

## Describe your change for the changelog

If users will notice the change (a new tool, a fix, different behaviour), run this
and commit the file it creates:

```sh
npx changeset
```

Choose *patch* for a fix, *minor* for something new, or *major* if existing setups
will break. Changes to tests, CI or documentation don't need one.

## Less common tasks

<details>
<summary>Check against Domeneshop's API specification</summary>

`test/contract/` validates every request and response against Domeneshop's OpenAPI
spec, stored in `test/contract/domeneshop-openapi.json`. To see whether the
published spec has changed, or to refresh the stored copy:

```sh
npm run spec:check
npm run spec:update
```

</details>

<details>
<summary>Test against the live API</summary>

Use an account with a domain you can experiment on. The suite reads the account,
and creates, changes and deletes temporary `_mcp-e2e-*` and `mcp-e2e-*` DNS records
and an `mcpe2e*` forward on that domain. It also creates and deletes `mcp-probe-*`
records to find out how the API behaves where its documentation is silent, and
prints the answers. Without these variables it is skipped.

```sh
DOMENESHOP_E2E_TOKEN=... DOMENESHOP_E2E_SECRET=... DOMENESHOP_E2E_DOMAIN_ID=123 \
  npm run test:e2e
```

</details>

<details>
<summary>Re-record the README demo</summary>

`.github/assets/demo.gif` is a recording of a real Claude Code session against
`scripts/demo-server.mjs`, an in-memory stand-in for the Domeneshop API. With
[VHS](https://github.com/charmbracelet/vhs), ffmpeg and a logged-in Claude Code
installed:

```sh
npm run demo:build
```

The first time, run `claude` in `/tmp/domeneshop-demo` and accept the trust
prompt. The assistant words its answers differently each time, so look through the
GIF before committing it, and check that it shows nothing personal.

</details>

<details>
<summary>Release a new version (maintainers)</summary>

While changesets are pending on `main`, a "chore: release" pull request is kept
open. It bumps the version and updates `CHANGELOG.md`. Merging it is the only
manual step:

```mermaid
flowchart TD
  accTitle: From changeset to release
  accDescr: A pull request with a changeset is merged to main, which opens or updates the release pull request. A maintainer merges that, the version is tagged, and a job without publishing rights tests and packs it. A second job publishes to npm, the MCP Registry and GitHub Releases, and opens a pull request in the Homebrew tap, which merges itself when its checks pass.
  changeset[Changeset merged to main] --> pr[Release pull request<br/>opened or updated]
  pr -- "a maintainer merges it" --> tag[Tag vX.Y.Z]
  tag --> build["<b>build</b><br/>tests and packs,<br/>can't publish"]
  build -- finished files --> publish["<b>publish</b><br/>npm, MCP Registry,<br/>GitHub Release"]
  publish --> tap[Homebrew pull request,<br/>merges itself]
```

If the automatic tag ever fails, tag by hand:

```sh
git tag vX.Y.Z && git push --tags
```

</details>

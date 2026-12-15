#!/usr/bin/env node
/**
 * Domeneshop publishes its OpenAPI spec only embedded in the Redoc docs page.
 * `--update` stores it as the contract-test fixture; `--check` exits 1 if the
 * published spec differs from the fixture and prints the changed paths. Any
 * failure to fetch or parse the spec or the fixture exits 3, so the
 * spec-drift workflow can tell drift from a broken check.
 */
import { readFile, writeFile } from "node:fs/promises";

const DOCS_URL = "https://api.domeneshop.no/docs/";
const FIXTURE = new URL("../test/contract/domeneshop-openapi.json", import.meta.url);
const MARKER = "__redoc_state = ";
export const EXIT = { match: 0, drift: 1, usage: 2, checkFailed: 3 };

/**
 * @param {unknown} value
 * @returns {unknown}
 */
export function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(/** @type {Record<string, unknown>} */ (value)[key])]),
    );
  }
  return value;
}

/**
 * @param {string} html the docs page
 * @returns {unknown} the spec embedded in it, with sorted keys
 */
export function parseRedocState(html) {
  const start = html.indexOf(MARKER);
  if (start === -1) {
    throw new Error(`no ${MARKER.trim()} found in ${DOCS_URL}; the docs page changed format`);
  }
  const end = html.indexOf(";\n", start);
  if (end === -1) {
    throw new Error(
      `no end of ${MARKER.trim()} found in ${DOCS_URL}; the docs page changed format`,
    );
  }
  let state;
  try {
    state = JSON.parse(html.slice(start + MARKER.length, end));
  } catch (error) {
    throw new Error(
      `${MARKER.trim()} in ${DOCS_URL} is not valid JSON (${String(error)}); the docs page changed format`,
    );
  }
  if (state?.spec?.data === undefined) {
    throw new Error(`${MARKER.trim()} in ${DOCS_URL} holds no spec; the docs page changed format`);
  }
  return sortKeys(state.spec.data);
}

/** @returns {Promise<string>} */
async function fetchDocsPage() {
  const response = await fetch(DOCS_URL);
  if (!response.ok) {
    throw new Error(`GET ${DOCS_URL} returned ${String(response.status)}`);
  }
  return response.text();
}

/**
 * @param {any} a
 * @param {any} b
 * @param {string} path
 * @param {string[]} out
 * @returns {string[]}
 */
export function diffPaths(a, b, path = "", out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) {
    return out;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      diffPaths(a[key], b[key], `${path}/${key}`, out);
    }
  } else {
    out.push(path || "/");
  }
  return out;
}

/**
 * @typedef {object} MainOptions
 * @property {() => Promise<string>} [fetchPage]
 * @property {URL} [fixture]
 * @property {(line: string) => void} [log]
 * @property {(line: string) => void} [error]
 */

/**
 * @param {string[]} args
 * @param {MainOptions} [options] injected by tests in place of the network, the fixture and the console
 * @returns {Promise<number>} the exit code
 */
export async function main(
  args,
  { fetchPage = fetchDocsPage, fixture = FIXTURE, log = console.log, error = console.error } = {},
) {
  const mode = args[0];
  if (mode !== "--check" && mode !== "--update") {
    error("usage: openapi.mjs --check | --update");
    return EXIT.usage;
  }

  let published;
  try {
    published = parseRedocState(await fetchPage());
  } catch (cause) {
    error(`could not read the published spec: ${String(cause)}`);
    return EXIT.checkFailed;
  }
  if (mode === "--update") {
    await writeFile(fixture, `${JSON.stringify(published, null, 2)}\n`);
    log(`wrote ${fixture.pathname}`);
    return EXIT.match;
  }

  let stored;
  try {
    stored = sortKeys(JSON.parse(await readFile(fixture, "utf8")));
  } catch (cause) {
    error(`could not read the fixture: ${String(cause)}`);
    return EXIT.checkFailed;
  }
  if (JSON.stringify(stored) === JSON.stringify(published)) {
    log("Domeneshop OpenAPI spec matches the fixture.");
    return EXIT.match;
  }
  log("Domeneshop's published OpenAPI spec differs from test/contract/domeneshop-openapi.json:");
  for (const path of diffPaths(stored, published)) {
    log(`  ${path}`);
  }
  log("Run `npm run spec:update`, review the diff and update the client and contract tests.");
  return EXIT.drift;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}

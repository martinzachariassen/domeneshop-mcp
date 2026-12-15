import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { withTempDir } from "#testing/tempDir.js";
import { diffPaths, EXIT, main, parseRedocState, sortKeys } from "../../scripts/openapi.mjs";

const SPEC = { openapi: "3.0.1", info: { title: "Domeneshop", version: "0" }, paths: {} };
const STORED = JSON.stringify(SPEC);

function docsPage(state: unknown): string {
  return `<html><script>\nconst __redoc_state = ${JSON.stringify(state)};\n</script></html>`;
}

async function runMain(args: string[], page: string | Error, fixtureText?: string) {
  return withTempDir(async (dir) => {
    const fixture = pathToFileURL(path.join(dir, "spec.json"));
    if (fixtureText !== undefined) {
      await writeFile(fixture, fixtureText);
    }
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(args, {
      fetchPage: () => (page instanceof Error ? Promise.reject(page) : Promise.resolve(page)),
      fixture,
      log: (line) => out.push(line),
      error: (line) => err.push(line),
    });
    const written = await readFile(fixture, "utf8").catch(() => undefined);
    return { code, out, err, written };
  });
}

describe("parseRedocState", () => {
  it("returns the embedded spec with sorted keys", () => {
    const spec = parseRedocState(docsPage({ spec: { data: { b: 1, a: { d: 2, c: 3 } } } }));
    expect(JSON.stringify(spec)).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it.each([
    ["no state marker", "<html></html>", "no __redoc_state ="],
    ["no end of the state", "const __redoc_state = {}", "no end of __redoc_state ="],
    ["state that is not JSON", "const __redoc_state = {spec: 1};\n", "is not valid JSON"],
    ["state without a spec", docsPage({ spec: {} }), "holds no spec"],
    ["state that is null", docsPage(null), "holds no spec"],
  ])("throws for a page with %s", (_label, html, fragment) => {
    expect(() => parseRedocState(html)).toThrow(fragment);
  });
});

describe("sortKeys", () => {
  it("sorts keys at every depth, including inside arrays", () => {
    const sorted = sortKeys({ z: [{ y: 1, x: 2 }], a: null });
    expect(JSON.stringify(sorted)).toBe('{"a":null,"z":[{"x":2,"y":1}]}');
  });
});

describe("diffPaths", () => {
  it.each<[string, unknown, unknown, string[]]>([
    ["equal values", { a: [1] }, { a: [1] }, []],
    ["different scalars", 1, 2, ["/"]],
    ["a changed nested key", { a: { b: 1, c: 1 } }, { a: { b: 2, c: 1 } }, ["/a/b"]],
    ["added and removed keys", { a: 1 }, { b: 1 }, ["/a", "/b"]],
    ["an array element", { tags: ["x", "y"] }, { tags: ["x", "z"] }, ["/tags/1"]],
    ["null against an object", { a: null }, { a: {} }, ["/a"]],
  ])("reports %s", (_label, a, b, expected) => {
    expect(diffPaths(a, b)).toEqual(expected);
  });
});

describe("main", () => {
  it.each([[[]], [["--chek"]]])("prints usage and exits 2 for arguments %j", async (args) => {
    const { code, err } = await runMain(args, docsPage({ spec: { data: SPEC } }), STORED);
    expect(code).toBe(EXIT.usage);
    expect(err).toEqual(["usage: openapi.mjs --check | --update"]);
  });

  it("exits 0 when the published spec matches the fixture", async () => {
    const { code, out } = await runMain(["--check"], docsPage({ spec: { data: SPEC } }), STORED);
    expect(code).toBe(EXIT.match);
    expect(out).toEqual(["Domeneshop OpenAPI spec matches the fixture."]);
  });

  it("exits 1 and lists the changed paths when the spec drifted", async () => {
    const published = { ...SPEC, paths: { "/domains": {} } };
    const { code, out } = await runMain(
      ["--check"],
      docsPage({ spec: { data: published } }),
      STORED,
    );
    expect(code).toBe(EXIT.drift);
    expect(out).toContain("  /paths//domains");
  });

  it.each([
    ["the page cannot be fetched", new Error("fetch failed")],
    ["the page changed format", "<html></html>"],
  ])("exits 3 when %s", async (_label, page) => {
    const { code, err } = await runMain(["--check"], page, STORED);
    expect(code).toBe(EXIT.checkFailed);
    expect(err[0]).toMatch(/^could not read the published spec: /);
  });

  it.each([
    ["missing", undefined],
    ["not JSON", "{"],
  ])("exits 3, not 1, when the fixture is %s", async (_label, stored) => {
    const { code, err } = await runMain(["--check"], docsPage({ spec: { data: SPEC } }), stored);
    expect(code).toBe(EXIT.checkFailed);
    expect(err[0]).toMatch(/^could not read the fixture: /);
  });

  it("writes the published spec with sorted keys on --update", async () => {
    const { code, written } = await runMain(
      ["--update"],
      docsPage({ spec: { data: { b: 1, a: 2 } } }),
    );
    expect(code).toBe(EXIT.match);
    expect(written).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });
});

/**
 * Generates the README banners (`.github/assets/banner-{dark,light}.svg`) from one
 * template, so both themes stay in sync. The fonts are subset and embedded as WOFF2,
 * because GitHub serves the SVG through an `<img>` tag, which blocks every external
 * request.
 *
 * `--check` writes nothing and exits 1 when a banner on disk is stale or too big.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const MAX_BANNER_BYTES = 40_000;
const CHECK_ONLY = process.argv.includes("--check");

const TITLE = "Domeneshop MCP";
const TAGLINE = "Manage your domains by asking your AI assistant";
const LICENSE_LABEL = "OPEN SOURCE · MIT";

const THEMES = {
  dark: {
    background: "#151619",
    ink: "#e9ebef",
    soft: "#cfd1d5",
    muted: "#9b9ea5",
    line: "#2e3034",
    accent: "#a29aff",
    corner: "#968dfd",
    gridOpacity: "0.45",
  },
  light: {
    background: "#ebeff2",
    ink: "#101214",
    soft: "#3b3d40",
    muted: "#5c6166",
    line: "#caced3",
    accent: "#4d4691",
    corner: "#968dfd",
    gridOpacity: "0.7",
  },
};

/** @typedef {typeof THEMES.dark} Theme */

const ASSET_DIR = fileURLToPath(new URL("../.github/assets/", import.meta.url));
const require = createRequire(import.meta.url);

/** @param {string} specifier */
const readFont = (specifier) => readFileSync(require.resolve(specifier));

/** @param {{ family: string, weight: number, style: string, specifier: string, characters: string }} font */
const embedFont = async ({ family, weight, style, specifier, characters }) => {
  const subset = await subsetFont(readFont(specifier), characters, { targetFormat: "woff2" });
  return `@font-face { font-family: "${family}"; font-weight: ${weight}; font-style: ${style}; src: url(data:font/woff2;base64,${subset.toString("base64")}) format("woff2"); }`;
};

/** @param {Theme} t @param {string} fontFaces */
const render = (
  t,
  fontFaces,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="320" viewBox="0 0 1280 320" role="img" aria-labelledby="banner-title">
  <title id="banner-title">${TITLE}: ${TAGLINE}</title>
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M40 0 H0 V40" fill="none" stroke="${t.line}" stroke-width="1" stroke-opacity="${t.gridOpacity}"/>
    </pattern>
    <pattern id="grid-major" width="160" height="160" patternUnits="userSpaceOnUse">
      <path d="M160 0 H0 V160" fill="none" stroke="${t.line}" stroke-width="1"/>
    </pattern>
    <linearGradient id="fade">
      <stop offset="0.45" stop-color="#000"/>
      <stop offset="1" stop-color="#fff"/>
    </linearGradient>
    <mask id="grid-mask"><rect width="1280" height="320" fill="url(#fade)"/></mask>
    <style>
      ${fontFaces}
      .mono { font-family: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
      .display { font-family: Newsreader, Georgia, "Times New Roman", serif; font-style: italic; }
    </style>
  </defs>

  <rect width="1280" height="320" fill="${t.background}"/>
  <g mask="url(#grid-mask)">
    <rect width="1280" height="320" fill="url(#grid)"/>
    <rect width="1280" height="320" fill="url(#grid-major)"/>
  </g>

  <g fill="none" stroke="${t.corner}" stroke-width="2">
    <path d="M24 48 V24 H48"/><path d="M1232 24 H1256 V48"/>
    <path d="M24 272 V296 H48"/><path d="M1232 296 H1256 V272"/>
  </g>

  <g transform="translate(72 52)">
    <rect width="44" height="44" rx="9" fill="${t.ink}"/>
    <text x="22" y="31" text-anchor="middle" class="mono" font-size="28" font-weight="700" fill="${t.background}">@</text>
    <text x="60" y="31" class="mono" font-size="24" font-weight="700" letter-spacing="-0.5" fill="${t.ink}">domeneshop<tspan fill="${t.accent}">-</tspan>mcp</text>
    <text x="272" y="31" class="mono" font-size="14" fill="${t.muted}">by mlz.</text>
  </g>
  <g transform="translate(1004 58)">
    <rect width="204" height="32" rx="4" fill="${t.background}" stroke="${t.line}" stroke-width="1.5"/>
    <text x="103" y="21" text-anchor="middle" class="mono" font-size="13" letter-spacing="2.6" fill="${t.soft}">${LICENSE_LABEL}</text>
  </g>

  <text x="66" y="200" class="display" font-size="106" font-weight="500" letter-spacing="-1.5" fill="${t.ink}">${TITLE}</text>
  <text x="72" y="256" class="mono" font-size="25" fill="${t.soft}">${TAGLINE}</text>
</svg>
`;

const PLEX_FONTS = [
  {
    weight: 400,
    specifier: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    characters: `${TAGLINE}${LICENSE_LABEL}by mlz.`,
  },
  {
    weight: 700,
    specifier: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2",
    characters: "@domeneshop-mcp",
  },
];
const NEWSREADER = "@fontsource/newsreader/files/newsreader-latin-500-italic.woff2";

/** @type {string[]} */
const problems = [];

const fontFaces = (
  await Promise.all([
    ...PLEX_FONTS.map(({ weight, specifier, characters }) =>
      embedFont({ family: "IBM Plex Mono", weight, style: "normal", specifier, characters }),
    ),
    embedFont({
      family: "Newsreader",
      weight: 500,
      style: "italic",
      specifier: NEWSREADER,
      characters: TITLE,
    }),
  ])
).join("\n      ");

for (const [name, theme] of Object.entries(THEMES)) {
  const svg = render(theme, fontFaces);
  const path = `${ASSET_DIR}banner-${name}.svg`;
  if (!CHECK_ONLY) {
    writeFileSync(path, svg);
    continue;
  }
  const onDisk = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (onDisk !== svg) {
    problems.push(`${path} is out of date; run npm run banner:build`);
  }
  if (Buffer.byteLength(svg) > MAX_BANNER_BYTES) {
    problems.push(
      `${path} is ${Buffer.byteLength(svg)} bytes, over the ${MAX_BANNER_BYTES} byte budget`,
    );
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}

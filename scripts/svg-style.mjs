/**
 * The colours and fonts shared by the generated SVGs (banner and diagrams).
 * Fonts are subset and embedded as WOFF2, because GitHub serves an SVG through
 * an `<img>` tag, which blocks every external request.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

export const THEMES = {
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

export const ASSET_DIR = fileURLToPath(new URL("../.github/assets/", import.meta.url));
export const PLEX_MONO = {
  400: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
  700: "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2",
};

const require = createRequire(import.meta.url);

/** @param {string} specifier */
const readFont = (specifier) => readFileSync(require.resolve(specifier));

/** @param {{ family: string, weight: number, style: string, specifier: string, characters: string }} font */
export const embedFont = async ({ family, weight, style, specifier, characters }) => {
  const subset = await subsetFont(readFont(specifier), characters, { targetFormat: "woff2" });
  return `@font-face { font-family: "${family}"; font-weight: ${weight}; font-style: ${style}; src: url(data:font/woff2;base64,${subset.toString("base64")}) format("woff2"); }`;
};

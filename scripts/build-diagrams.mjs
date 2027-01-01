/**
 * Generates the SVG diagrams in `.github/assets/diagram-*-{dark,light}.svg`, in
 * the style of the banner. To change one, edit it here and run
 * `npm run diagrams:build`.
 *
 * SVG is for the README, since npm does not render Mermaid, and for the DNS
 * pictures. Every other diagram is Mermaid, written in the document itself.
 *
 * All are 560 units wide, so the text stays readable on a phone.
 *
 * `--check` writes nothing and exits 1 when a diagram on disk is stale.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ASSET_DIR, embedFont, PLEX_MONO, THEMES } from "./svg-style.mjs";

/** @typedef {import("./svg-style.mjs").Theme} Theme */
/** @typedef {{ title: string, height: number, body: (t: Theme) => string }} Diagram */
/** @typedef {{ x: number, y: number, w: number, h: number }} Box */

const WIDTH = 560;
const TITLE_SIZE = 20;
const TEXT_SIZE = 16;
const LINE_HEIGHT = 23;

/** @param {number} x @param {number} y @param {string} content @param {string} fill */
const text = (x, y, content, fill, { size = TEXT_SIZE, bold = false } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}"${bold ? ' font-weight="700"' : ""} fill="${fill}">${content}</text>`;

/**
 * A box with a bold heading and text lines below, centred.
 * @param {Theme} t @param {Box} box @param {string} heading @param {string[]} lines
 */
function card(t, { x, y, w, h }, heading, lines = [], { highlight = false } = {}) {
  const middle = x + w / 2;
  const top = y + (h - lines.length * LINE_HEIGHT) / 2 + 7;
  return [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${t.background}" stroke="${highlight ? t.accent : t.soft}" stroke-width="${highlight ? 2.5 : 1.5}"/>`,
    text(middle, top, heading, highlight ? t.accent : t.ink, { size: TITLE_SIZE, bold: true }),
    ...lines.map((line, i) => text(middle, top + (i + 1) * LINE_HEIGHT, line, t.soft)),
  ].join("\n  ");
}

/**
 * A dashed frame, with its label centred on `labelX` to stay clear of the arrows.
 * @param {Theme} t @param {Box} box @param {string} label @param {number} labelX
 */
const frame = (t, { x, y, w, h }, label, labelX) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="none" stroke="${t.corner}" stroke-width="1.5" stroke-dasharray="6 5"/>
  ${text(labelX, y + 26, label, t.muted, { size: 14 })}`;

/** @param {Theme} t @param {string} d */
const arrow = (t, d, { both = false } = {}) =>
  `<path d="${d}" fill="none" stroke="${t.accent}" stroke-width="2.5" marker-end="url(#head)"${both ? ' marker-start="url(#head)"' : ""}/>`;

/** @type {Record<string, Diagram>} */
export const DIAGRAMS = {
  overview: {
    title: "You ask your AI app, which uses domeneshop-mcp on your computer to reach Domeneshop",
    height: 424,
    body: (t) =>
      [
        card(t, { x: 24, y: 24, w: 232, h: 76 }, "You", ["ask in plain words"]),
        frame(t, { x: 12, y: 138, w: 536, h: 142 }, "ON YOUR COMPUTER", 420),
        card(t, { x: 24, y: 178, w: 232, h: 86 }, "Your AI app", ["Claude, Cursor, ..."]),
        card(t, { x: 304, y: 178, w: 232, h: 86 }, "domeneshop-mcp", ["checks and sends"], {
          highlight: true,
        }),
        card(t, { x: 304, y: 324, w: 232, h: 76 }, "Domeneshop", ["your domains"]),
        arrow(t, "M140 106 V172", { both: true }),
        arrow(t, "M262 221 H298", { both: true }),
        arrow(t, "M420 270 V318", { both: true }),
      ].join("\n  "),
  },
  "dns-lookup": {
    title:
      "DNS records lead a visitor to your website, and an email to your mailbox, by way of Domeneshop's nameservers",
    height: 484,
    body: (t) =>
      [
        card(t, { x: 24, y: 24, w: 244, h: 76 }, "A visitor", ["blog.example.no"]),
        card(t, { x: 292, y: 24, w: 244, h: 76 }, "An email", ["to you@example.no"]),
        frame(t, { x: 12, y: 144, w: 536, h: 186 }, "DOMENESHOP'S NAMESERVERS", 280),
        card(t, { x: 24, y: 186, w: 244, h: 128 }, "A, AAAA, CNAME", ["where is", "the website?"], {
          highlight: true,
        }),
        card(t, { x: 292, y: 186, w: 244, h: 128 }, "MX", ["who receives", "the email?"], {
          highlight: true,
        }),
        card(t, { x: 24, y: 380, w: 244, h: 76 }, "Your website", ["opens"]),
        card(t, { x: 292, y: 380, w: 244, h: 76 }, "Your mailbox", ["gets the email"]),
        ...[146, 414].flatMap((x) => [arrow(t, `M${x} 102 V180`), arrow(t, `M${x} 316 V374`)]),
      ].join("\n  "),
  },
  "email-checks": {
    title:
      "A receiver checks an email with SPF and DKIM. If neither passes for your domain, your DMARC policy decides",
    height: 600,
    body: (t) =>
      [
        card(t, { x: 90, y: 24, w: 380, h: 76 }, "An email arrives", [
          "it says: from you@example.no",
        ]),
        card(t, { x: 24, y: 150, w: 244, h: 104 }, "SPF", ["sent by a server", "on your list?"], {
          highlight: true,
        }),
        card(t, { x: 292, y: 150, w: 244, h: 104 }, "DKIM", ["signed with", "your key?"], {
          highlight: true,
        }),
        card(
          t,
          { x: 90, y: 304, w: 380, h: 104 },
          "DMARC",
          ["did at least one pass,", "for your own domain?"],
          { highlight: true },
        ),
        card(t, { x: 24, y: 472, w: 232, h: 104 }, "Yes", ["it counts as yours"]),
        card(t, { x: 280, y: 472, w: 256, h: 104 }, "No", [
          "your policy decides:",
          "allow, spam or reject",
        ]),
        arrow(t, "M146 102 V144"),
        arrow(t, "M414 102 V144"),
        arrow(t, "M146 256 V298"),
        arrow(t, "M414 256 V298"),
        arrow(t, "M146 410 V466"),
        arrow(t, "M414 410 V466"),
      ].join("\n  "),
  },
};

/** @param {string} svg */
const charactersIn = (svg) =>
  [...new Set([...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((match) => match[1]).join(""))]
    .sort()
    .join("");

/** @param {Diagram} diagram @param {Theme} theme @returns {Promise<string>} */
export async function renderDiagram({ title, height, body }, theme) {
  const content = body(theme);
  const characters = charactersIn(content);
  const fontFaces = await Promise.all(
    /** @type {const} */ ([400, 700]).map((weight) =>
      embedFont({
        family: "IBM Plex Mono",
        weight,
        style: "normal",
        specifier: PLEX_MONO[weight],
        characters,
      }),
    ),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-labelledby="title">
  <title id="title">${title}</title>
  <defs>
    <marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="${theme.accent}"/></marker>
    <style>
      ${fontFaces.join("\n      ")}
      text { font-family: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
    </style>
  </defs>
  <rect width="${WIDTH}" height="${height}" rx="14" fill="${theme.background}"/>
  ${content}
</svg>
`;
}

/** @returns {Promise<Map<string, string>>} the SVG source for each file name */
export async function renderAll() {
  const files = new Map();
  for (const [name, diagram] of Object.entries(DIAGRAMS)) {
    for (const [themeName, theme] of Object.entries(THEMES)) {
      files.set(`diagram-${name}-${themeName}.svg`, await renderDiagram(diagram, theme));
    }
  }
  return files;
}

/** @param {Map<string, string>} files @param {string} dir @returns {string[]} */
export function staleFiles(files, dir) {
  return [...files]
    .filter(([name, svg]) => {
      const file = path.join(dir, name);
      return !existsSync(file) || readFileSync(file, "utf8") !== svg;
    })
    .map(([name]) => name);
}

if (import.meta.main) {
  const files = await renderAll();
  if (process.argv.includes("--check")) {
    const stale = staleFiles(files, ASSET_DIR);
    if (stale.length > 0) {
      console.error(`Out of date: ${stale.join(", ")}. Run npm run diagrams:build.`);
      process.exitCode = 1;
    }
  } else {
    for (const [name, svg] of files) {
      writeFileSync(path.join(ASSET_DIR, name), svg);
    }
  }
}

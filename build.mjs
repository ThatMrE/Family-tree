// Builds single-file pages from src/.
//   node build.mjs            -> dist/lineage-map.html (offline, everything inlined, demo data only)
//   node build.mjs --artifact -> also writes the claude.ai artifact variant (libraries from cdnjs)
// Any *.json tree in private/ (gitignored) is added as a preset to extra builds
// written to private/, so personal family data never lands in dist/ or git.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const LIB_ORDER = ["gazetteer", "geocode", "gedcom", "csv", "dna", "history", "model", "share", "pedigree"];
const libs = LIB_ORDER.map((n) => read(`./src/lib/${n}.js`)).join("\n");
const css = read("./src/styles.css");
const world = read("./vendor/countries-110m.json");
const template = read("./src/index.html");
const demo = JSON.parse(read("./data/demo-family.json"));

const safe = (s) => s.replace(/<\/script/gi, "<\\/script");

function page({ presets, inlineLibs, standalone }) {
  const vendor = inlineLibs
    ? `<script>${safe(read("./vendor/d3.min.js"))}</script>\n<script>${safe(read("./vendor/topojson-client.min.js"))}</script>`
    : `<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js"></script>\n<script src="https://cdnjs.cloudflare.com/ajax/libs/topojson/3.0.2/topojson.min.js"></script>`;
  let html = template
    .replace("/*@CSS@*/", () => css)
    .replace("<!--@LIBS@-->", () => vendor)
    .replace("/*@WORLD@*/", () => "window.LM_WORLD = " + world + ";")
    .replace("/*@PRESETS@*/", () => "window.LM_PRESETS = " + safe(JSON.stringify(presets)) + ";" + (standalone ? "" : "\nwindow.LM_EMBEDDED = true;") + (!standalone && process.env.LM_SHARE_BASE ? "\nwindow.LM_SHARE_BASE = " + JSON.stringify(process.env.LM_SHARE_BASE) + ";" : ""))
    .replace("<!--@APP@-->", () => `<script>${safe(libs)}</script>\n<script>${safe(read("./src/app.js"))}</script>`);
  if (standalone) {
    html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n` +
      html.replace('<div class="app">', '</head>\n<body>\n<div class="app">') + "\n</body>\n</html>\n";
  }
  return html;
}

const demoPreset = { key: "demo", label: demo.meta.title, data: demo };
// A real, privacy-filtered example: Eric Roth's album, with everyone who may be living left out.
const roth = existsSync(new URL("./data/roth-family.json", import.meta.url)) ? JSON.parse(read("./data/roth-family.json")) : null;
const woodbine = existsSync(new URL("./data/woodbine-family.json", import.meta.url)) ? JSON.parse(read("./data/woodbine-family.json")) : null;
const examples = [demoPreset]
  .concat(roth ? [{ key: "roth", label: roth.meta.title, data: roth }] : [])
  .concat(woodbine ? [{ key: "woodbine", label: woodbine.meta.title, data: woodbine }] : []);
mkdirSync(new URL("./dist/", import.meta.url), { recursive: true });
writeFileSync(new URL("./dist/lineage-map.html", import.meta.url), page({ presets: examples, inlineLibs: true, standalone: true }));
console.log("wrote dist/lineage-map.html");

// --site <file>: a public, demo-only edition for elliotroth.com/research/.
// That site is sans-serif only with no italics, so the display face and the
// italic DNA labels are swapped out, and a link leads back to the research page.
const siteIdx = process.argv.indexOf("--site");
if (siteIdx > 0) {
  const out = process.argv[siteIdx + 1];
  let html = page({ presets: examples, inlineLibs: true, standalone: true })
    .replace(/family=IBM\+Plex\+Mono:wght@400;500&family=IBM\+Plex\+Sans:wght@400;500;600&family=Instrument\+Serif&display=swap/, "family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap")
    .replace("</style>", `
/* elliotroth.com edition: sans-serif only, no italics */
:root { --f-display: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif; }
.brand h1, .panel-head h2, .detail h4, .story h3, .dlg h2, .fam-head h2 { font-weight: 700; letter-spacing: -0.01em; }
.caption .year { font-weight: 700; letter-spacing: -0.03em; }
.lbl.deep { font-style: normal; }
a.btn { text-decoration: none; }
</style>`)
    .replace('<nav class="actions" aria-label="Tree actions">', '<nav class="actions" aria-label="Tree actions">\n    <a class="btn ghost" href="/research/lineage-map/">← About this map</a>');
  if (!html.includes('href="/research/lineage-map/"') || html.includes("Instrument+Serif")) throw new Error("site edition substitutions failed");
  writeFileSync(out, html);
  console.log("wrote " + out);
}

const wantArtifact = process.argv.includes("--artifact");
const privDir = new URL("./private/", import.meta.url);
const personal = existsSync(privDir)
  ? readdirSync(privDir).filter((f) => f.endsWith(".json")).map((f) => {
      const data = JSON.parse(readFileSync(new URL(f, privDir), "utf8"));
      return { key: f.replace(/\.json$/, ""), label: data.meta && data.meta.title ? data.meta.title : f, data };
    }).sort((a, b) => ((a.data.meta && a.data.meta.priority) || 9) - ((b.data.meta && b.data.meta.priority) || 9))
  : [];
if (personal.length) {
  const presets = [...personal, ...examples];
  writeFileSync(new URL("./lineage-map.personal.html", privDir), page({ presets, inlineLibs: true, standalone: true }));
  console.log("wrote private/lineage-map.personal.html (" + personal.map((p) => p.key).join(", ") + ")");
  if (wantArtifact) {
    writeFileSync(new URL("./lineage-map.artifact.html", privDir), page({ presets, inlineLibs: false, standalone: false }));
    console.log("wrote private/lineage-map.artifact.html");
  }
} else if (wantArtifact) {
  writeFileSync(new URL("./dist/lineage-map.artifact.html", import.meta.url), page({ presets: examples, inlineLibs: false, standalone: false }));
  console.log("wrote dist/lineage-map.artifact.html");
}

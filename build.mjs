// Builds single-file pages from src/.
//   node build.mjs            -> dist/lineage-map.html (offline, everything inlined, demo data only)
//   node build.mjs --artifact -> also writes the claude.ai artifact variant (libraries from cdnjs)
// Any *.json tree in private/ (gitignored) is added as a preset to extra builds
// written to private/, so personal family data never lands in dist/ or git.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const LIB_ORDER = ["gazetteer", "geocode", "gedcom", "csv", "dna", "history", "model"];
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
    .replace("/*@PRESETS@*/", () => "window.LM_PRESETS = " + safe(JSON.stringify(presets)) + ";" + (standalone ? "" : "\nwindow.LM_EMBEDDED = true;"))
    .replace("<!--@APP@-->", () => `<script>${safe(libs)}</script>\n<script>${safe(read("./src/app.js"))}</script>`);
  if (standalone) {
    html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n` +
      html.replace("<header", "</head>\n<body>\n<header") + "\n</body>\n</html>\n";
  }
  return html;
}

const demoPreset = { key: "demo", label: demo.meta.title, data: demo };
mkdirSync(new URL("./dist/", import.meta.url), { recursive: true });
writeFileSync(new URL("./dist/lineage-map.html", import.meta.url), page({ presets: [demoPreset], inlineLibs: true, standalone: true }));
console.log("wrote dist/lineage-map.html");

const wantArtifact = process.argv.includes("--artifact");
const privDir = new URL("./private/", import.meta.url);
const personal = existsSync(privDir)
  ? readdirSync(privDir).filter((f) => f.endsWith(".json")).map((f) => {
      const data = JSON.parse(readFileSync(new URL(f, privDir), "utf8"));
      return { key: f.replace(/\.json$/, ""), label: data.meta && data.meta.title ? data.meta.title : f, data };
    })
  : [];
if (personal.length) {
  const presets = [...personal, demoPreset];
  writeFileSync(new URL("./lineage-map.personal.html", privDir), page({ presets, inlineLibs: true, standalone: true }));
  console.log("wrote private/lineage-map.personal.html (" + personal.map((p) => p.key).join(", ") + ")");
  if (wantArtifact) {
    writeFileSync(new URL("./lineage-map.artifact.html", privDir), page({ presets, inlineLibs: false, standalone: false }));
    console.log("wrote private/lineage-map.artifact.html");
  }
} else if (wantArtifact) {
  writeFileSync(new URL("./dist/lineage-map.artifact.html", import.meta.url), page({ presets: [demoPreset], inlineLibs: false, standalone: false }));
  console.log("wrote dist/lineage-map.artifact.html");
}

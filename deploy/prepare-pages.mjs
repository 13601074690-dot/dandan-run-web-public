// Build a clean Pages deployment directory (dist-pages/) containing only the
// web shell: index.html plus the flat Vite bundle files (JS/CSS/fonts, no source
// maps). The large game asset subdirectories are deliberately omitted — they
// live in R2 and are served through functions/assets/[[path]].js, so they must
// not be part of the Pages static upload (which caps files at 25 MiB).
//
// Run after `npm run build`:  node deploy/prepare-pages.mjs
import fs from "node:fs";
import path from "node:path";

const DIST = path.resolve("dist");
const OUT = path.resolve("dist-pages");

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/index.html not found — run `npm run build` first.");
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
fs.copyFileSync(path.join(DIST, "index.html"), path.join(OUT, "index.html"));
for (const extra of ["manifest.webmanifest", "sw.js"]) {
  const src = path.join(DIST, extra);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, extra));
}
if (fs.existsSync(path.join(DIST, "icons"))) {
  fs.cpSync(path.join(DIST, "icons"), path.join(OUT, "icons"), { recursive: true });
}

let n = 0;
for (const e of fs.readdirSync(path.join(DIST, "assets"), { withFileTypes: true })) {
  if (e.isFile() && !e.name.endsWith(".map")) {
    fs.copyFileSync(path.join(DIST, "assets", e.name), path.join(OUT, "assets", e.name));
    n += 1;
  }
}
console.log(`dist-pages ready: index.html + ${n} bundle files. Game assets are served from R2.`);
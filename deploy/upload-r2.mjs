// Upload the game's large assets to R2 with concurrent wrangler workers and
// resume support. Each wrangler process reads its own stored credentials, so
// this script never touches secrets directly.
//
// dist/assets/ merges Vite bundles (flat files -> stay on Pages static CDN)
// with the game asset subdirectories copied from public/assets/ (-> R2, served
// back through functions/assets/[[path]].js). .assetsignore excludes those
// subdirectories, source maps and dev preview pages from the Pages upload.
//
// Prereqs: wrangler installed + authenticated, R2 enabled, fresh `npm run build`.
// Run from project root: node deploy/upload-r2.mjs   (safe to re-run; resumes)
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BUCKET = process.env.R2_BUCKET || "dandan-run-assets";
const CONCURRENCY = Number(process.env.R2_CONCURRENCY || 5);
const DIST = path.resolve("dist");
const PUBLIC_ASSETS = path.resolve("public/assets");
const DIST_ASSETS = path.join(DIST, "assets");
const WRANGLER = path.resolve("node_modules/wrangler/bin/wrangler.js");
const PROGRESS = path.resolve("deploy/.r2-progress.json");

const MIME = {
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".vrm": "application/octet-stream",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg",
  ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".txt": "text/plain; charset=utf-8",
  ".bin": "application/octet-stream", ".f32": "application/octet-stream",
};

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

const keyOf = (file) => path.relative(DIST, file).split(path.sep).join("/");

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WRANGLER, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`wrangler exit ${code}: ${out.slice(-600)}`)),
    );
  });
}

if (!fs.existsSync(DIST_ASSETS)) {
  console.error("dist/assets not found — run `npm run build` first.");
  process.exit(1);
}

const groups = fs
  .readdirSync(PUBLIC_ASSETS, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

fs.writeFileSync(
  path.join(DIST, ".assetsignore"),
  [...groups.map((g) => `assets/${g}/`), "*.map", "ui.html", "jifeng.html", ""].join("\n"),
);

const files = [];
for (const g of groups) {
  const dir = path.join(DIST_ASSETS, g);
  if (fs.existsSync(dir)) files.push(...walk(dir));
}
files.sort();

let done = new Set();
try { done = new Set(JSON.parse(fs.readFileSync(PROGRESS, "utf8"))); } catch {}
const pending = files.filter((f) => !done.has(keyOf(f)));
const total = files.length;
let completed = total - pending.length;
console.log(`Total ${total} assets; ${completed} already uploaded; ${pending.length} to go (concurrency ${CONCURRENCY}).`);

let idx = 0;
let failed = 0;
async function worker() {
  while (idx < pending.length) {
    const file = pending[idx++];
    const key = keyOf(file);
    const contentType = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    try {
      await runWrangler([
        "r2", "object", "put", `${BUCKET}/${key}`,
        "--file", file, "--content-type", contentType,
        "--cache-control", "public, max-age=31536000, immutable", "--remote",
      ]);
      done.add(key);
      completed += 1;
      if (completed % 10 === 0) fs.writeFileSync(PROGRESS, JSON.stringify([...done]));
      console.log(`[${completed}/${total}] ${key}`);
    } catch (err) {
      failed += 1;
      console.error(`FAILED ${key}: ${err.message}`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.writeFileSync(PROGRESS, JSON.stringify([...done]));
console.log(`Upload finished: ${completed}/${total} succeeded, ${failed} failed.`);
if (failed > 0) process.exit(1);
console.log("Next: wrangler pages deploy dist --project-name=dandan-run");
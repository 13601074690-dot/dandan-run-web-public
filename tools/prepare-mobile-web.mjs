// Stage a clean mobile web bundle in dist-mobile/ from dist/ for Capacitor
// Android APK and iOS IPA builds.
//
// Keeps 100% of gameplay logic, original Web visual quality, fonts, audio,
// characters, obstacles, props, collectibles, and shaders.
// Excludes ONLY non-runtime build artifacts and verified unused legacy files:
//   - Vite source maps (*.map)
//   - Dev-only HTML entrypoints (ui.html, jifeng.html)
//   - Historical non-default lobby throw directories superseded by menu-fast80
//   - Unused legacy ui/hazards icons (runtime uses ui/hazard-pins)
//   - Unused legacy KNBobohei-Intro.woff font
//
// Run after `npm run build`: node tools/prepare-mobile-web.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'dist-mobile');

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html not found — run `npm run build` first.');
  process.exit(1);
}

const EXCLUDED_ROOT_FILES = new Set(['ui.html', 'jifeng.html', 'sw.js']);
const EXCLUDED_ASSET_PREFIXES = [
  'assets/characters/menu-wheel/',
  'assets/characters/menu-reference-bind/',
  'assets/characters/menu-reference-transition/',
  'assets/ui/hazards/',
];
const EXCLUDED_ASSET_EXACT = new Set([
  'assets/fonts/KNBobohei-Intro.woff',
]);

function shouldExclude(relPosix) {
  if (EXCLUDED_ROOT_FILES.has(relPosix)) return true;
  if (relPosix.endsWith('.map')) return true;
  if (EXCLUDED_ASSET_EXACT.has(relPosix)) return true;
  for (const prefix of EXCLUDED_ASSET_PREFIXES) {
    if (relPosix.startsWith(prefix)) return true;
  }
  return false;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

let copiedFiles = 0;
let copiedBytes = 0;
let skippedFiles = 0;
let skippedBytes = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(DIST, abs).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      walk(abs);
      continue;
    }
    const size = fs.statSync(abs).size;
    if (shouldExclude(rel)) {
      skippedFiles += 1;
      skippedBytes += size;
      continue;
    }
    const dest = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
    copiedFiles += 1;
    copiedBytes += size;
  }
}

walk(DIST);

// Sanity-check every local href/src in dist-mobile/index.html
const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((u) => !u.startsWith('data:') && !u.startsWith('http://') && !u.startsWith('https://'));
const missing = refs.filter((u) => !fs.existsSync(path.join(OUT, u.replace(/^\.?\//, ''))));
if (missing.length > 0) {
  console.error('dist-mobile integrity check failed — missing referenced files:', missing);
  process.exit(1);
}

const mb = (b) => `${(b / (1024 * 1024)).toFixed(2)} MB`;
console.log(
  `dist-mobile ready: ${copiedFiles} files (${mb(copiedBytes)}), skipped ${skippedFiles} non-runtime files (${mb(skippedBytes)}), verified ${refs.length} index.html refs.`,
);

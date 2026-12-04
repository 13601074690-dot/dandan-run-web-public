import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST = path.resolve('dist');
const OUT = 'C:/Users/13601/.gemini/antigravity/brain/dce5862a-a67e-40aa-a63d-fcb6a5cd8097/scratch/hall_vending_probe';
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fp = path.join(DIST, rel);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } else { res.writeHead(404); res.end('Not found'); }
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', err => errors.push(`[pageerror] ${err.message}`));
page.on('console', msg => { if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`); });

const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [PASS] ${msg}`);
};

try {
  await page.goto(`http://127.0.0.1:${port}/?screen=lobby&nowarm=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__dandan?.debugState()?.ready === true, undefined, { timeout: 90000 });

  const check = await page.evaluate(async () => {
    const app = window.__dandan;
    app.debugPause();
    await app.startRun();
    app.restart();
    app.debugPause();

    const approaches = app.architecture.approaches;
    let legacyPlaceholders = 0;
    const replaced = [];

    approaches.updateMatrixWorld(true);
    approaches.traverse(obj => {
      if (obj.isMesh && /^SM-H-Government-Office-CoffeeMachine-01$/i.test(obj.name)) {
        legacyPlaceholders++;
      }
      if (obj.userData?.originalBounds) {
        // Compute exact Box3 of the replaced mesh (excluding outline hull)
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        obj.traverse(child => {
          if (!child.isMesh || child.userData?.obstacleInk) return;
          const pos = child.geometry.getAttribute('position');
          const m = child.matrixWorld.elements;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
            const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
            const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
          }
        });
        replaced.push({
          name: obj.name,
          original: obj.userData.originalBounds,
          actual: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
        });
      }
    });

    app.route.ensureRoute(5500);
    const halls = app.route.sections
      .filter(s => !s.corridor && s.start >= 0)
      .map(s => ({ start: s.start, end: s.start + s.length, entry: s.entry }));

    return { legacyPlaceholders, replaced, halls };
  });

  assert(check.legacyPlaceholders === 0, `Zero legacy white vending placeholders remain (got ${check.legacyPlaceholders})`);
  assert(check.replaced.length === 2, `Both Hall Approach E & F placeholders replaced with juice-vendor (got ${check.replaced.length})`);

  for (const item of check.replaced) {
    const diffs = [
      Math.abs(item.actual.min[0] - item.original.min[0]),
      Math.abs(item.actual.max[0] - item.original.max[0]),
      Math.abs(item.actual.min[1] - item.original.min[1]),
      Math.abs(item.actual.max[1] - item.original.max[1]),
      Math.abs(item.actual.min[2] - item.original.min[2]),
      Math.abs(item.actual.max[2] - item.original.max[2]),
    ];
    const maxDiff = Math.max(...diffs);
    console.log(`  [BOUNDS] ${item.name}: origMin=${item.original.min.map(v=>v.toFixed(3))} -> newMin=${item.actual.min.map(v=>v.toFixed(3))}, maxDiff=${maxDiff.toFixed(5)}m`);
    assert(maxDiff < 0.005, `${item.name} matches original obstacle Box3 within 5mm (maxDiff=${maxDiff.toFixed(5)}m)`);
  }

  // Capture AFTER: Exiting CEO Hall via Approach F (entry === 0)
  const h0 = check.halls.find(h => h.entry === 0);
  const h1 = check.halls.find(h => h.entry === 1);

  if (h0 && h0.start < (h1?.start ?? Infinity)) {
    await page.evaluate((target) => {
      const app = window.__dandan;
      app.debugAdvance(target - app.session.distance);
      app.model.obstacles = [];
      app.debugStep(0.05);
      app.present(performance.now());
    }, h0.end + 28);
    await page.screenshot({ path: path.join(OUT, 'after_exit_approachF.png') });

    // Simulate running straight past the exit vending machine to verify zero runway interference
    const exitRun = await page.evaluate(() => {
      const app = window.__dandan;
      app.model.obstacles = [];
      for (let i = 0; i < 60; i++) app.debugStep(1 / 30);
      return app.debugState();
    });
    assert(exitRun.gameOver === false, 'Runner exits CEO Hall past replaced vending machine cleanly with zero collision');
  }

  if (h1) {
    await page.evaluate((target) => {
      const app = window.__dandan;
      if (target > app.session.distance) app.debugAdvance(target - app.session.distance);
      app.model.obstacles = [];
      // Put runner on right lane (+1) just like the user's screenshot at 4,366m!
      app.runner.lane = 1;
      app.runner.lateral = 1.25;
      app.debugStep(0.05);
      app.present(performance.now());
    }, h1.start - 54);
    await page.screenshot({ path: path.join(OUT, 'after_entry_approachF.png') });

    // Simulate running forward into the CEO Hall from the right lane to verify runway auto-centering & clearance!
    const entryRun = await page.evaluate(() => {
      const app = window.__dandan;
      app.model.obstacles = [];
      for (let i = 0; i < 90; i++) app.debugStep(1 / 30);
      return app.debugState();
    });
    assert(entryRun.gameOver === false, 'Runner enters CEO Hall from right lane past replaced vending machine cleanly');
    assert(entryRun.shaderErrors.length === 0, `Zero shader errors (got ${entryRun.shaderErrors.length})`);
  }

  assert(errors.length === 0, `Zero console/page errors (got ${errors.length}: ${errors.join('; ')})`);
  console.log('\nALL HALL VENDING REPLACEMENT TESTS PASSED!');
} finally {
  await browser.close();
  server.close();
}

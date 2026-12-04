import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);

const DIST = path.resolve('dist');
const SHOT_DIR = path.resolve('output', 'review-bake', 'lighting_shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.vrm': 'application/octet-stream', '.bin': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml',
};

const extPort = args.port || process.env.TEST_PORT;
const extUrl = args.url || process.env.TEST_URL;
const bakedParam = args['baked-lighting'] ?? process.env.BAKED_LIGHTING ?? '1';
const bakedSuffix = bakedParam === '0' ? '&bakedLighting=0' : '&bakedLighting=1';

let server = null;
let baseUrl = extUrl || (extPort ? `http://127.0.0.1:${extPort}` : null);
if (!baseUrl) {
  server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const fp = path.join(DIST, rel);
    if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    } else { res.writeHead(404); res.end('Not found'); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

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
  await page.goto(`${baseUrl}/?screen=lobby&nowarm=1${bakedSuffix}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => {
    const s = window.__dandan?.debugState();
    return s?.ready === true && s?.screen === 'lobby';
  }, undefined, { timeout: 120000 });
  await page.waitForTimeout(450);

  // 1) CEO Hall Lobby (High Quality)
  const lobbyState = await page.evaluate(() => {
    const app = window.__dandan;
    app.debugPause();
    app.applySettings({ ...app.menu.getSettings(), quality: 'high' });
    app.debugStep(0.35);
    app.present(performance.now());
    return app.debugState();
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_01_lobby.png') });
  assert(lobbyState.shaderErrors.length === 0, `Lobby shader compile clean (errors=${lobbyState.shaderErrors.length})`);
  assert(lobbyState.lighting.shadows === true && lobbyState.lighting.ssrStrength > 0, 'High quality preset active in Lobby');
  assert(lobbyState.runAssetsLoaded === false, 'Lazy-load verified: run-only assets deferred during Lobby boot');

  // 2) Select Screen — Lulu (Unobstructed + Space City Hall DOF & Soft Shadows)
  await page.evaluate(() => {
    const app = window.__dandan;
    app.enterSelect(true);
    app.menu.selected = 1;
    app.menu.renderCharacter?.(0, false);
    app.menu.onCharacterChange?.(1);
    app.debugStep(1.6);
    app.present(performance.now());
  });
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__dandan.present(performance.now()));
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_02_select.png') });

  // 3) Executive Glass Corridor Run (72m — matching baseline!)
  const corridorProbe = await page.evaluate(async () => {
    const app = window.__dandan;
    await app.startRun();
    app.restart();
    app.debugPause();
    app.debugAdvance(72);
    app.debugStep(0.05);
    app.renderer.info.autoReset = false;
    app.renderer.info.reset();
    app.present(performance.now());
    const frameCalls = app.renderer.info.render.calls;
    const frameTris = app.renderer.info.render.triangles;
    app.renderer.info.autoReset = true;
    const t0 = performance.now();
    for (let i = 0; i < 24; i++) {
      app.present(performance.now() + i * 16.67);
    }
    const avgSubmitMs = +((performance.now() - t0) / 24).toFixed(2);
    let shadowCastersTotal = 0;
    let wideStraightOpaqueCount = 0;
    let wideStraightBakedLmCount = 0;
    let wideStraightBakedAoCount = 0;
    let wideStraightCasters = 0;
    app.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.castShadow) shadowCastersTotal++;
      let cur = obj;
      let inWideStraight = false;
      while (cur) {
        if (cur.name === 'corridor-NativeWideStraight' || cur.name === 'NativeWideStraight') {
          inWideStraight = true;
          break;
        }
        cur = cur.parent;
      }
      if (inWideStraight) {
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const name = mat?.name || '';
        const isOpaque = !/glass|decal|emission/i.test(name) && !(mat?.alphaTest > 0) && /MI_NRMAC/i.test(name);
        if (isOpaque) {
          wideStraightOpaqueCount++;
          if (mat?.lightMap) wideStraightBakedLmCount++;
          if (mat?.aoMap) wideStraightBakedAoCount++;
          if (obj.castShadow) wideStraightCasters++;
        }
      }
    });
    return {
      state: app.debugState(),
      frameCalls,
      frameTris,
      avgSubmitMs,
      shadowCastersTotal,
      wideStraightOpaqueCount,
      wideStraightBakedLmCount,
      wideStraightBakedAoCount,
      wideStraightCasters,
    };
  });
  const corridorState = corridorProbe.state;
  await page.waitForTimeout(560);
  await page.evaluate(() => window.__dandan.present(performance.now()));
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_03_corridor.png') });
  assert(corridorState.shaderErrors.length === 0, `Corridor shader compile clean (errors=${corridorState.shaderErrors.length})`);
  assert(corridorState.runAssetsLoaded === true, 'Lazy-load verified: run assets loaded cleanly on startRun()');
  if (bakedParam !== '0') {
    assert(
      corridorProbe.wideStraightOpaqueCount > 0 &&
        corridorProbe.wideStraightBakedLmCount === corridorProbe.wideStraightOpaqueCount &&
        corridorProbe.wideStraightBakedAoCount === corridorProbe.wideStraightOpaqueCount &&
        corridorProbe.wideStraightCasters === 0,
      `Pilot NativeWideStraight baked lightMap/aoMap active & opaque castShadow=false (${corridorProbe.wideStraightBakedLmCount}/${corridorProbe.wideStraightOpaqueCount}, casters=${corridorProbe.wideStraightCasters})`,
    );
  }
  console.log(
    `  [INFO] Desktop 1280x720 (baked=${bakedParam}): calls=${corridorProbe.frameCalls}, tris=${corridorProbe.frameTris}, avgSubmit=${corridorProbe.avgSubmitMs}ms, shadowCasters=${corridorProbe.shadowCastersTotal}`,
  );

  // 4) Standard Quality Tier verification on exact same 72m corridor frame!
  const standardState = await page.evaluate(() => {
    const app = window.__dandan;
    app.applySettings({ ...app.menu.getSettings(), quality: 'standard' });
    app.present(performance.now());
    const st = app.debugState();
    // Restore High quality immediately after check
    return st;
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_06_standard_tier.png') });
  assert(
    standardState.lighting.shadows === false &&
    standardState.lighting.ssrStrength === 0 &&
    standardState.lighting.volumetricStrength === 0,
    'Standard quality preset disables shadows, SSR & volumetric shafts cleanly',
  );
  await page.evaluate(() => {
    const app = window.__dandan;
    app.applySettings({ ...app.menu.getSettings(), quality: 'high' });
    app.present(performance.now());
  });

  // 5) Clean Hero Corridor Shot (Nannan sprinting in an unobstructed lane with sunlit window mullions, SSR & treasure box!)
  await page.evaluate(async () => {
    const app = window.__dandan;
    app.menu.selected = 0; // Nannan
    app.menu.onCharacterChange?.(0);
    await app.startRun();
    app.restart();
    app.debugPause();
    app.debugAdvance(94);
    // Clear any obstacle right on top of the runner so pose is clean sprinting
    const d = app.session.distance;
    app.model.obstacles = app.model.obstacles.filter(o => Math.abs(o.distance - d) > 5);
    app.debugStep(0.08);
    app.present(performance.now());
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_05_corridor_obstacles_ssr.png') });

  // 6) Clean Executive Hall Atrium Entrance / Turn View
  const hallState = await page.evaluate(() => {
    const app = window.__dandan;
    let hallStart = 180;
    for (const [start] of app.architecture.hallInstances) {
      if (start > 20) { hallStart = start; break; }
    }
    const targetDist = Math.max(app.session.distance + 2, hallStart - 6);
    app.debugAdvance(targetDist - app.session.distance);
    const d = app.session.distance;
    app.model.obstacles = app.model.obstacles.filter(o => Math.abs(o.distance - d) > 5);
    app.debugStep(0.06);
    app.present(performance.now());
    return app.debugState();
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_04_hall_atrium.png') });
  assert(hallState.shaderErrors.length === 0, `Hall atrium shader compile clean (errors=${hallState.shaderErrors.length})`);

  // 7) Real-Device Mobile GPU Emulation (iPhone 15 Pro landscape 844×390 @ 3x DPR, coarse touch)
  const mobileContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  });
  const mobilePage = await mobileContext.newPage();
  mobilePage.on('pageerror', err => errors.push(`[mobile pageerror] ${err.message}`));
  mobilePage.on('console', msg => { if (msg.type() === 'error') errors.push(`[mobile console.error] ${msg.text()}`); });

  await mobilePage.goto(`${baseUrl}/?screen=lobby&nowarm=1${bakedSuffix}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await mobilePage.waitForFunction(() => {
    const s = window.__dandan?.debugState();
    return s?.ready === true && s?.screen === 'lobby';
  }, undefined, { timeout: 120000 });

  const mobileMetrics = await mobilePage.evaluate(async () => {
    const app = window.__dandan;
    app.debugPause();
    app.applySettings({ ...app.menu.getSettings(), quality: 'high' });
    await app.startRun();
    app.restart();
    app.debugPause();
    app.debugAdvance(72);
    app.debugStep(0.06);
    app.renderer.info.autoReset = false;
    app.renderer.info.reset();
    app.present(performance.now());
    const frameCalls = app.renderer.info.render.calls;
    const frameTris = app.renderer.info.render.triangles;
    app.renderer.info.autoReset = true;
    // Measure average JS+WebGL submit frame time across 24 consecutive frames
    const t0 = performance.now();
    for (let i = 0; i < 24; i++) {
      app.present(performance.now() + i * 16.67);
    }
    const avgSubmitMs = (performance.now() - t0) / 24;
    let shadowCastersTotal = 0;
    app.scene.traverse((obj) => {
      if (obj.isMesh && obj.castShadow) shadowCastersTotal++;
    });
    return {
      state: app.debugState(),
      frameCalls,
      frameTris,
      pixelRatio: app.renderer.getPixelRatio(),
      shadowMapSize: app.lights.sun.shadow.mapSize.x,
      zeroShaftMeshes: app.volumetricShafts.group.children.length === 0,
      volumetricUniform: app.screenprint.material.uniforms.uVolumetricStrength.value,
      avgSubmitMs: +avgSubmitMs.toFixed(2),
      shadowCastersTotal,
    };
  });
  // Wait for CSS .cutscene 0.46s blackout transition to finish fading out after startRun/restart
  await mobilePage.waitForTimeout(560);
  await mobilePage.evaluate(() => window.__dandan.present(performance.now()));
  await mobilePage.screenshot({ path: path.join(SHOT_DIR, 'after_07_mobile_high.png') });
  await mobileContext.close();

  assert(mobileMetrics.state.lighting.mobileOpt === true, `Mobile GPU mode auto-detected (mobileOpt=${mobileMetrics.state.lighting.mobileOpt})`);
  assert(mobileMetrics.pixelRatio >= 1.15 && mobileMetrics.pixelRatio <= 1.35, `Mobile 3x DPR safely capped (~1.25x, got ${mobileMetrics.pixelRatio})`);
  assert(mobileMetrics.shadowMapSize === 768, `Mobile shadow map scaled to 768x768 (got ${mobileMetrics.shadowMapSize})`);
  assert(mobileMetrics.zeroShaftMeshes && mobileMetrics.volumetricUniform > 0, `Zero-mesh parallel screen-space window scattering active (uVolumetric=${mobileMetrics.volumetricUniform})`);
  assert(mobileMetrics.state.shaderErrors.length === 0, `Mobile shader compile clean (errors=${mobileMetrics.state.shaderErrors.length})`);
  console.log(`  [INFO] Mobile 844x390 @ capped ${mobileMetrics.pixelRatio}x DPR (baked=${bakedParam}): calls=${mobileMetrics.frameCalls}, tris=${mobileMetrics.frameTris}, avgSubmit=${mobileMetrics.avgSubmitMs}ms, shadowCasters=${mobileMetrics.shadowCastersTotal}`);

  assert(errors.length === 0, `Zero console/page errors (got ${errors.length}: ${errors.join('; ')})`);

  console.log('\nALL SPACE CITY LIGHTING TESTS PASSED!');
} finally {
  await browser.close();
  if (server) server.close();
}

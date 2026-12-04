import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST = path.resolve('dist');
const SHOT_DIR = 'C:/Users/13601/.gemini/antigravity/brain/dce5862a-a67e-40aa-a63d-fcb6a5cd8097/scratch/lulu_select_probe';
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.vrm': 'application/octet-stream', '.bin': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml',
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
  await page.goto(`http://127.0.0.1:${port}/?screen=lobby&nowarm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => {
    const s = window.__dandan?.debugState();
    return s?.ready === true && s?.screen === 'lobby';
  }, undefined, { timeout: 120000 });
  await page.waitForTimeout(300);

  // 1) Lobby: vending cluster visible
  const inLobby = await page.evaluate(() => {
    const app = window.__dandan;
    app.debugPause();
    app.present(performance.now());
    const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
    return { exists: !!vend, visible: vend?.visible };
  });
  assert(inLobby.exists && inLobby.visible === true, 'Lobby: OpeningLobbyVendingCluster is visible');

  // 2) Enter select screen and switch to Lulu (index 1)
  const luluSettled = await page.evaluate(() => {
    const app = window.__dandan;
    app.enterSelect(false);
    app.menu.selected = 1;
    app.menu.renderCharacter?.(0, false);
    app.menu.onCharacterChange?.(1);

    let clippedInsideBox = false;
    for (let i = 0; i < 95; i++) {
      app.debugStep(1 / 60);
      app.present(performance.now());
      const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
      const p = app.camera.position;
      // Vending bbox: x in [20.75, 24.45], y in [0.01, 2.41], z in [-3.38, -1.97]
      const insideVending = p.x >= 20.6 && p.x <= 24.5 && p.z <= -1.9 && p.y <= 2.5;
      if (insideVending && vend?.visible) clippedInsideBox = true;
    }
    const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
    const hall = app.architecture.openingHall;
    return {
      clippedInsideBox,
      arrived: app.runCamera.selectionArrived,
      vendVisible: vend?.visible,
      hallVisible: hall?.visible,
    };
  });
  // Allow UI animations / badges a moment to paint cleanly, then present once more
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__dandan.present(performance.now()));
  await page.screenshot({ path: path.join(SHOT_DIR, 'after_1_lulu_select.png') });

  assert(!luluSettled.clippedInsideBox, 'Zero frames where camera was inside visible vending cluster during flight');
  assert(luluSettled.arrived && luluSettled.vendVisible === false, 'Lulu select settled: occluding vending cluster temporarily hidden');
  assert(luluSettled.hallVisible === true, 'Lulu select settled: surrounding hall floor & walls stay visible');

  // 3) Switch Lulu -> Tete (index 2): vending cluster restores once camera swings out
  const onTete = await page.evaluate(() => {
    const app = window.__dandan;
    app.menu.selected = 2;
    app.menu.renderCharacter?.(0, false);
    app.menu.onCharacterChange?.(2);
    let clippedPullout = false;
    for (let i = 0; i < 90; i++) {
      app.debugStep(1 / 60);
      app.present(performance.now());
      const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
      const p = app.camera.position;
      if (p.x >= 20.6 && p.x <= 24.5 && p.z <= -1.9 && p.y <= 2.5 && vend?.visible) clippedPullout = true;
    }
    const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
    return { clippedPullout, vendVisible: vend?.visible };
  });
  assert(!onTete.clippedPullout && onTete.vendVisible === true, 'Switch Lulu -> Tete: zero pullout clip & vending restored to visible');

  // 4) Switch back to Lulu, then exit back to Lobby: restores cleanly after pullback
  const backLobby = await page.evaluate(() => {
    const app = window.__dandan;
    app.menu.selected = 1;
    app.menu.onCharacterChange?.(1);
    app.debugStep(1.5);
    app.present(performance.now());
    const hiddenOnLulu = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster')?.visible === false;

    app.menu.onBack?.();
    let clippedBack = false;
    for (let i = 0; i < 90; i++) {
      app.debugStep(1 / 60);
      app.present(performance.now());
      const vend = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster');
      const p = app.camera.position;
      if (p.x >= 20.6 && p.x <= 24.5 && p.z <= -1.9 && p.y <= 2.5 && vend?.visible) clippedBack = true;
    }
    const restoredInLobby = app.architecture.openingHall?.getObjectByName('OpeningLobbyVendingCluster')?.visible === true;
    return { hiddenOnLulu, clippedBack, restoredInLobby };
  });
  assert(backLobby.hiddenOnLulu && !backLobby.clippedBack && backLobby.restoredInLobby, 'Exit Lulu -> Lobby: zero pullback clip & vending restored in Lobby');

  // 5) Select Lulu -> Start Run: immediately restores for opening/run
  const onRun = await page.evaluate(async () => {
    const app = window.__dandan;
    app.enterSelect(true);
    app.menu.selected = 1;
    app.menu.onCharacterChange?.(1);
    app.debugStep(1.5);
    app.present(performance.now());
    await app.startRun();
    app.debugStep(0.05);
    app.present(performance.now());
    const hall = app.architecture.openingHall;
    const vend = hall?.getObjectByName('OpeningLobbyVendingCluster');
    return { screen: app.debugState().screen, vendVisible: vend?.visible };
  });
  assert(onRun.vendVisible === true, `Start Run from Lulu: vending immediately restored (screen=${onRun.screen})`);
  assert(errors.length === 0, `Zero console/page errors (got ${errors.length})`);

  console.log('\nALL LULU SELECT OCCLUSION TESTS PASSED!');
} finally {
  await browser.close();
  server.close();
}

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST = path.resolve('dist');
const SHOT_DIR = 'C:/Users/13601/.gemini/antigravity/brain/dce5862a-a67e-40aa-a63d-fcb6a5cd8097/scratch/soul_ingame_shots';
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.vrm': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fp = path.join(DIST, rel);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/?screen=lobby&nowarm=1`;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', err => errors.push(`[pageerror] ${err.message}`));
page.on('console', msg => {
  if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`);
});

const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [PASS] ${msg}`);
};

try {
  console.log(`Loading built game at ${url} ...`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => {
    const s = window.__dandan?.debugState();
    return s?.ready === true && s?.screen === 'lobby';
  }, undefined, { timeout: 120000 });
  await page.waitForTimeout(400);

  // Enter live run
  await page.evaluate(async () => {
    const app = window.__dandan;
    app.debugPause();
    await app.startRun();
    app.restart();
    app.debugStep(0.05);
    app.present(performance.now());
  });

  // Helper: trigger a real treasure box opening + throw for a forced hazard kind at ideal camera viewing distance
  async function testHazardSoul(kind, expectedSoul, shotName) {
    const res = await page.evaluate(({ kind, expectedSoul }) => {
      const app = window.__dandan;
      let launchedHazard = null;
      let chosenBox = null;
      for (let attempt = 0; attempt < 25; attempt++) {
        app.restart();
        app.debugPause();
        app.debugStep(0.05);
        // Hop along the track until we find a clean unopened treasure box ahead
        let box = null;
        for (let hop = 0; hop < 14 && !box; hop++) {
          app.debugAdvance(22);
          app.debugStep(1 / 60);
          if (app.session.isGameOver) break;
          const d = app.session.distance;
          const candidates = app.model.obstacles.filter(
            o => o.treasure && !o.treasure.outcome && o.distance > d + 12 && o.distance < d + 75,
          );
          if (candidates.length > 0) box = candidates[attempt % candidates.length];
        }
        if (!box) continue;

        // Place runner cleanly ~16m in front of the unopened treasure box
        const delta = Math.max(0, box.distance - app.session.distance - 16.5);
        if (delta > 0) app.debugAdvance(delta);
        if (app.session.isGameOver) continue;

        // Open box cleanly via real BoxLoot.boxOpened with forceNext
        app.session.loot.forceNext = kind;
        if (box.treasure) {
          box.treasure.startedAt = app.spawner.time - 0.55;
        }
        app.session.loot.boxOpened(box, 90);
        for (let i = 0; i < 45; i++) {
          app.debugStep(1 / 60);
          const h = app.session.loot.hazards.find(x => x.kind === kind && (x.state === 'flying' || x.state === 'armed'));
          if (h) {
            launchedHazard = h;
            chosenBox = box;
            break;
          }
          if (app.session.isGameOver) break;
        }
        if (launchedHazard) break;
      }
      if (!launchedHazard || !chosenBox) {
        throw new Error(`Hazard ${kind} never transitioned to flying (gameOver=${app.session.isGameOver})`);
      }

      // Sample early wind-up / fling pose (~0.14s) to verify toss tilt, then peak hover (~0.32s)
      app.debugStep(0.14);
      const flingTilt = app.lootVisuals.souls.find(s => s.active)?.plate.rotation.z ?? 0;

      app.debugStep(0.18);
      app.present(performance.now());

      const activeAtPeak = app.lootVisuals.souls
        .filter(s => s.active)
        .map(s => {
          const u = s.plate.material.uniforms;
          const tex = u?.uMap?.value;
          const img = tex?.image;
          let opaquePixels = 0;
          if (img && img.getContext) {
            const ctx = img.getContext('2d');
            const data = ctx.getImageData(0, 0, img.width, img.height).data;
            for (let p = 3; p < data.length; p += 16) if (data[p] > 20) opaquePixels++;
          }
          return {
            name: s.root.name,
            soulId: s.soulId,
            visible: s.root.visible,
            opacity: +(u?.uOpacity?.value ?? 0).toFixed(3),
            dissolve: +(u?.uDissolve?.value ?? 0).toFixed(3),
            wiggleTime: +(u?.uTime?.value ?? 0).toFixed(3),
            flingTilt: +flingTilt.toFixed(3),
            scaleX: +s.plate.scale.x.toFixed(3),
            scaleY: +s.plate.scale.y.toFixed(3),
            y: +s.root.position.y.toFixed(3),
            ahead: +(s.fromDistance - app.session.distance).toFixed(2),
            opaquePixels,
          };
        });

      return { kind, expectedSoul, activeAtPeak, boxAhead: +(chosenBox.distance - app.session.distance).toFixed(2) };
    }, { kind, expectedSoul });

    if (shotName) {
      await page.screenshot({ path: path.join(SHOT_DIR, shotName) });
    }

    // Capture a mid-dissolve frame for Luna grenade so we can visually inspect tail-to-head wispy fade!
    if (kind === 'grenade') {
      const midDissolve = await page.evaluate(() => {
        const app = window.__dandan;
        app.debugStep(0.56);
        app.present(performance.now());
        const s = app.lootVisuals.souls.find(x => x.active);
        return s ? +(s.plate.material.uniforms.uDissolve.value).toFixed(3) : -1;
      });
      await page.screenshot({ path: path.join(SHOT_DIR, '05_luna_dissolve.png') });
      assert(midDissolve > 0.2 && midDissolve < 0.9, `grenade: mid-dissolve uniform active (uDissolve=${midDissolve})`);
    }

    // Now advance past full SOUL_LIFE (~1.1s) and verify clean fade-out and deactivation
    const afterFade = await page.evaluate(() => {
      const app = window.__dandan;
      app.debugStep(1.1);
      app.present(performance.now());
      return app.lootVisuals.souls.filter(s => s.active).length;
    });

    if (expectedSoul) {
      assert(res.activeAtPeak.length === 1, `${kind}: spawned 1 active soul (got ${res.activeAtPeak.length})`);
      const s = res.activeAtPeak[0];
      assert(s.soulId === expectedSoul && s.name === `loot-soul-${expectedSoul}`, `${kind}: mapped to expected soul '${expectedSoul}' (got '${s.soulId}')`);
      assert(s.visible && s.opacity > 0.9 && s.wiggleTime > 0.2, `${kind}: soul shader active at peak (opacity=${s.opacity}, uTime=${s.wiggleTime}, flingTilt=${s.flingTilt}, y=${s.y}, ahead=${s.ahead}m)`);
      assert(Math.abs(s.flingTilt) > 0.08, `${kind}: wind-up -> fling toss motion active (flingTilt=${s.flingTilt})`);
      assert(s.opaquePixels > 1000, `${kind}: 2D PNG texture rendered onto CanvasTexture (sampled opaque=${s.opaquePixels})`);
      assert(afterFade === 0, `${kind}: soul dissolved and deactivated cleanly after ~1.1s (active=${afterFade})`);
    } else {
      assert(res.activeAtPeak.length === 0, `${kind}: correctly spawns NO operator soul (reserved for Hackclaw)`);
    }
  }

  console.log('\n--- Testing all 5 box-loot hazard kinds -> 2D operator souls ---');
  await testHazardSoul('c4', 'vyron', '01_vyron_c4.png');
  await testHazardSoul('cannon', 'dwolf', '02_dwolf_cannon.png');
  await testHazardSoul('arrow', 'luna', '03_luna_arrow.png');
  await testHazardSoul('grenade', 'luna', '04_luna_grenade.png');
  await testHazardSoul('emp', 'silverwing', '06_silverwing_emp.png');

  // Verify reset() clears mid-flight active souls cleanly
  const afterReset = await page.evaluate(() => {
    const app = window.__dandan;
    for (let attempt = 0; attempt < 10; attempt++) {
      app.restart();
      app.debugPause();
      app.debugStep(0.05);
      let candidates = [];
      for (let hop = 0; hop < 8 && candidates.length <= attempt; hop++) {
        app.debugAdvance(26);
        app.debugStep(1 / 60);
        if (app.session.isGameOver) break;
        const d = app.session.distance;
        candidates = app.model.obstacles.filter(
          o => o.treasure && !o.treasure.outcome && o.distance > d + 12 && o.distance < d + 85,
        );
      }
      const box = candidates[Math.min(attempt, candidates.length - 1)];
      if (!box) continue;
      const delta = Math.max(0, box.distance - app.session.distance - 16.5);
      if (delta > 0) app.debugAdvance(delta);
      if (app.session.isGameOver) continue;
      app.session.loot.forceNext = 'c4';
      app.session.loot.boxOpened(box, 90);
      for (let i = 0; i < 45; i++) {
        app.debugStep(1 / 60);
        if (app.lootVisuals.souls.some(s => s.active)) break;
      }
      const before = app.lootVisuals.souls.filter(s => s.active).length;
      if (before > 0) {
        app.lootVisuals.reset();
        const after = app.lootVisuals.souls.filter(s => s.active).length;
        return { before, after };
      }
    }
    return { before: 0, after: 0 };
  });
  assert(afterReset.before === 1 && afterReset.after === 0, `reset() clears active souls cleanly (${afterReset.before} -> ${afterReset.after})`);

  const shaderErrors = await page.evaluate(() => window.__dandan.debugState().shaderErrors);
  assert(shaderErrors.length === 0, `Zero shader errors (got ${shaderErrors.length})`);
  assert(errors.length === 0, `Zero console/page errors (got ${errors.length})`);

  console.log('\nALL OPERATOR SOUL TESTS PASSED!');
} finally {
  await browser.close();
  server.close();
}

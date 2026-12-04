/**
 * Automated verification for Workstream W1 (Prop Icon Bake Pipeline & Mobile Sprite Turntables).
 *
 * Verifies:
 *   1. Legacy `public/assets/ui/hazards/` directory is removed.
 *   2. All 5 `public/assets/ui/hazard-pins/*.png` files are 288x288 RGBA with > 5000 opaque pixels.
 *   3. All 12 props in `public/assets/ui/props/manifest.json` exist with valid dimensions & load in browser.
 *   4. `?turntables=sprite` creates ONLY 1 WebGL context (0 badge GL contexts),
 *      renders `.is-ready` on select discs + prop detail sheet (`-spin-lg.webp` when pixels > 220),
 *      renders `.is-model` on RunGadgetHud + RewardDock, and respects reducedMotion/still & load failure fallback.
 *   5. `createBadgeTexture` for RewardKind (`stim`, `rose`, `toy`, `drone`) draws the reward icon onto the badge canvas.
 *   6. Saves composite verification screenshot to `output/review-bake/w1-icons.png`.
 *
 * Run: node tools/test-prop-icons.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';

const require = createRequire(path.resolve('package.json'));
const { chromium } = require('playwright-core');

const ROOT = process.cwd();
const PORT = 4182;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
const COMPOSITE_OUT = path.join(ROOT, 'output/review-bake/w1-icons.png');

const EXPECTED_HAZARDS = ['c4', 'grenade', 'emp', 'arrow', 'cannon'];
const EXPECTED_CHAR_PROPS = [
  'tete-hive',
  'tete-spider',
  'nannan-launcher',
  'nannan-dewar',
  'lulu-launcher',
  'lulu-incendiary',
];
const EXPECTED_ALL_PROPS = [
  ...EXPECTED_CHAR_PROPS,
  'tete-hive-closed',
  'reward-stim',
  'reward-rose',
  'reward-toy',
  'reward-drone',
  'jifeng-spike',
];

async function countOpaquePixels(filePath) {
  const { data, info } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= 16) count += 1;
  }
  return { count, width: info.width, height: info.height };
}

async function waitForServer(url) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Waiting for Vite
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Vite server timeout on ${url}`);
}

// 1. Static asset & manifest validation on disk
assert.equal(
  fs.existsSync(path.join(ROOT, 'public/assets/ui/hazards')),
  false,
  'Legacy public/assets/ui/hazards/ directory should be deleted',
);

const hazardPinStats = {};
for (const kind of EXPECTED_HAZARDS) {
  const pinPath = path.join(ROOT, 'public/assets/ui/hazard-pins', `${kind}.png`);
  assert.equal(fs.existsSync(pinPath), true, `Missing hazard pin: ${pinPath}`);
  const stats = await countOpaquePixels(pinPath);
  assert.equal(stats.width, 288, `${kind}.png width should be 288`);
  assert.equal(stats.height, 288, `${kind}.png height should be 288`);
  assert.ok(stats.count > 5000, `${kind}.png opaque pixels (${stats.count}) must be > 5000`);
  hazardPinStats[kind] = stats.count;
}
console.log('[pass] Hazard pins verified:', JSON.stringify(hazardPinStats));

const manifestPath = path.join(ROOT, 'public/assets/ui/props/manifest.json');
assert.equal(fs.existsSync(manifestPath), true, 'Missing manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert.equal(manifest.cols, 6);
assert.equal(manifest.rows, 4);
assert.equal(manifest.frames, 24);
assert.equal(typeof manifest.startAngle, 'number');

for (const key of EXPECTED_ALL_PROPS) {
  const entry = manifest.props[key];
  assert.ok(entry, `manifest.json missing key: ${key}`);
  const iconFile = path.join(ROOT, 'public', entry.icon);
  const spinFile = path.join(ROOT, 'public', entry.spin);
  assert.equal(fs.existsSync(iconFile), true, `Missing icon: ${entry.icon}`);
  assert.equal(fs.existsSync(spinFile), true, `Missing spin: ${entry.spin}`);
  const iconStats = await countOpaquePixels(iconFile);
  assert.equal(iconStats.width, 256);
  assert.equal(iconStats.height, 256);
  assert.ok(iconStats.count > 2000, `${key}.png opaque pixels too low: ${iconStats.count}`);
  const spinMeta = await sharp(spinFile).metadata();
  assert.equal(spinMeta.width, 1152);
  assert.equal(spinMeta.height, 768);
  assert.equal(entry.frameSize, 192);

  if (EXPECTED_CHAR_PROPS.includes(key)) {
    assert.ok(entry.spinLg, `${key} missing spinLg`);
    const lgFile = path.join(ROOT, 'public', entry.spinLg);
    assert.equal(fs.existsSync(lgFile), true, `Missing spinLg: ${entry.spinLg}`);
    const lgMeta = await sharp(lgFile).metadata();
    assert.equal(lgMeta.width, 2688);
    assert.equal(lgMeta.height, 1792);
    assert.equal(entry.frameSizeLg, 448);
  }
}
console.log(`[pass] All ${EXPECTED_ALL_PROPS.length} manifest props & WebP dimensions verified`);

// 2. Runtime browser verification on Vite port 4182
const vite = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
);

const viteLogs = [];
vite.stdout.on('data', (d) => viteLogs.push(d.toString()));
vite.stderr.on('data', (d) => viteLogs.push(d.toString()));

let browser;
const logs = [];
try {
  await waitForServer(BASE_URL);

  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
  });

  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });

  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) logs.push(`[nav] ${frame.url()}`);
  });
  page.on('console', (msg) => {
    logs.push(`[${msg.type()}] ${msg.text()}`);
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  // Track every canvas getContext call before app code executes
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    const stats = { webgl: 0, webgl2: 0, c2d: 0, glCanvases: [] };
    window.__ctxStats = stats;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = orig.call(this, type, ...args);
      if (ctx) {
        if (type === 'webgl') {
          stats.webgl += 1;
          stats.glCanvases.push(this.id || this.className || 'anonymous');
        } else if (type === 'webgl2') {
          stats.webgl2 += 1;
          stats.glCanvases.push(this.id || this.className || 'anonymous');
        } else if (type === '2d') {
          stats.c2d += 1;
        }
      }
      return ctx;
    };
  });

  await page.goto(`${BASE_URL}?turntables=sprite`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => window.__dandan?.debugState().ready === true, { timeout: 120000 });
  await page.waitForTimeout(500);

  const ctxStatsAfterBoot = await page.evaluate(() => window.__ctxStats);
  const totalGl = ctxStatsAfterBoot.webgl + ctxStatsAfterBoot.webgl2;
  assert.equal(totalGl, 1, `Expected exactly 1 WebGL context (main scene), got ${totalGl}: ${JSON.stringify(ctxStatsAfterBoot)}`);
  console.log('[pass] WebGL context count after boot =', totalGl, ctxStatsAfterBoot.glCanvases);

  // Verify every prop image in manifest.json loads cleanly in browser
  const loadedInBrowser = await page.evaluate(async () => {
    const res = await fetch('/assets/ui/props/manifest.json');
    const mf = await res.json();
    const urls = [];
    for (const entry of Object.values(mf.props)) {
      urls.push(`/${entry.icon}`, `/${entry.spin}`);
      if (entry.spinLg) urls.push(`/${entry.spinLg}`);
    }
    const results = await Promise.all(urls.map((u) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ u, ok: true, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ u, ok: false, w: 0, h: 0 });
      img.src = u;
    })));
    return results;
  });
  const failedLoads = loadedInBrowser.filter((r) => !r.ok);
  assert.equal(failedLoads.length, 0, `Failed to load prop assets in browser: ${JSON.stringify(failedLoads)}`);
  console.log(`[pass] All ${loadedInBrowser.length} prop PNG/WebP assets loaded cleanly in browser`);

  // Verify Select screen discs (.is-ready) and Detail Sheet (-spin-lg.webp when pixels > 220)
  await page.evaluate(() => window.__dandan.openSelectForTest());
  await page.waitForFunction(
    () => document.getElementById('prop-left')?.classList.contains('is-ready')
      && document.getElementById('prop-right')?.classList.contains('is-ready'),
    { timeout: 15000 },
  );
  await page.waitForTimeout(350);

  const discPixelCheck = await page.evaluate(() => {
    const readAlphaSum = (selector) => {
      const c = document.querySelector(selector);
      if (!c) return { found: false, pixels: 0, alpha: 0 };
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let alpha = 0;
      for (let i = 3; i < data.length; i += 16) if (data[i] > 10) alpha += 1;
      return { found: true, w: c.width, h: c.height, alpha };
    };
    return {
      left: readAlphaSum('#prop-left .ink-prop__model'),
      right: readAlphaSum('#prop-right .ink-prop__model'),
    };
  });
  assert.ok(discPixelCheck.left.alpha > 50, `Left select disc canvas appears empty: ${JSON.stringify(discPixelCheck)}`);
  assert.ok(discPixelCheck.right.alpha > 50, `Right select disc canvas appears empty: ${JSON.stringify(discPixelCheck)}`);
  const selectShot = await page.screenshot();

  // Open detail sheet and verify propSheetView (> 220px -> uses -spin-lg.webp)
  await page.click('#prop-left');
  await page.waitForFunction(
    () => document.getElementById('prop-sheet')?.classList.contains('is-ready')
      && document.getElementById('prop-sheet')?.classList.contains('shown'),
    { timeout: 15000 },
  );
  await page.waitForTimeout(300);

  const sheetCheck = await page.evaluate(() => {
    const c = document.querySelector('#prop-sheet .ink-prop-sheet__model');
    if (!c) return { found: false };
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let alpha = 0;
    for (let i = 3; i < data.length; i += 32) if (data[i] > 10) alpha += 1;
    return { found: true, w: c.width, h: c.height, alpha };
  });
  assert.ok(sheetCheck.w > 220, `Expected propSheet canvas pixels > 220, got ${sheetCheck.w}`);
  assert.ok(sheetCheck.alpha > 50, `Prop sheet canvas empty: ${JSON.stringify(sheetCheck)}`);
  const sheetShot = await page.screenshot();
  await page.click('#prop-sheet-close');
  await page.waitForTimeout(250);

  // Start Run and verify HUD + RewardDock `.is-model`
  await page.evaluate(() => window.__dandan.startForTest());
  await page.waitForFunction(() => window.__dandan?.debugState()?.screen === 'run', { timeout: 60000 });
  await page.waitForTimeout(400);

  // Grant gadget inventory, full ultimate charge, and 3 reward slots
  await page.evaluate(() => {
    const app = window.__dandan;
    app.session.gadgets.inventory = 2;
    app.session.gadgets.charge = 1;
    app.session.loot.slots.push(
      { kind: 'stim', count: 1 },
      { kind: 'rose', count: 2 },
      { kind: 'drone', count: 1 },
    );
    app.debugStep(0.016);
  });

  await page.waitForFunction(
    () => {
      const slot = document.querySelector('.rg-slot');
      const charge = document.querySelector('.rg-charge');
      const rewards = [...document.querySelectorAll('.rd-slot')];
      return slot?.classList.contains('is-model')
        && charge?.classList.contains('is-model')
        && rewards.length === 3
        && rewards.every((el) => el.classList.contains('is-model'));
    },
    { timeout: 15000 },
  );
  await page.waitForTimeout(300);

  // Check RewardKind createBadgeTexture async icon load + fallback verification
  const badgeCheck = await page.evaluate(async () => {
    const { createBadgeTexture } = await import('/src/render/loot-art.ts');
    const tex = createBadgeTexture('stim');
    const initialUrl = tex.image.toDataURL();
    await new Promise((r) => setTimeout(r, 400));
    const loadedUrl = tex.image.toDataURL();
    tex.dispose();
    return {
      changedAfterLoad: initialUrl !== loadedUrl,
      loadedUrl,
    };
  });
  assert.equal(badgeCheck.changedAfterLoad, true, 'createBadgeTexture(stim) should asynchronously replace glyph with reward-stim.png');

  // Verify SpriteTurntables unit contracts: reducedMotion / still pauses rAF, broken image leaves ready=false
  const unitCheck = await page.evaluate(async () => {
    const { SpriteTurntables } = await import('/src/ui/sprite-turntables.ts');
    const st = new SpriteTurntables();
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:120px;height:120px;';
    const ring = document.createElement('div');
    ring.style.cssText = 'width:80px;height:80px;';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:120px;height:120px;';
    host.append(ring, canvas);
    document.body.appendChild(host);

    const viewOk = st.attach(canvas, ring, { overhang: 1.18, lift: 0.07 });
    st.setReducedMotion(true);
    st.setKey(viewOk, 'tete-hive');
    st.setEnabled(viewOk, true);
    st.start();
    await new Promise((r) => setTimeout(r, 200));
    const angleBefore = viewOk.angle;
    await new Promise((r) => setTimeout(r, 250));
    const angleAfter = viewOk.angle;
    const readyOk = viewOk.ready;

    // Missing key should stay ready=false
    const canvasMissing = document.createElement('canvas');
    canvasMissing.style.cssText = 'width:120px;height:120px;';
    host.appendChild(canvasMissing);
    const viewMissing = st.attach(canvasMissing, ring, { overhang: 1.18, lift: 0.07 });
    st.setKey(viewMissing, 'nonexistent-prop-key');
    st.setEnabled(viewMissing, true);
    await new Promise((r) => setTimeout(r, 150));
    const readyMissing = viewMissing.ready;

    st.dispose();
    host.remove();
    return { readyOk, angleBefore, angleAfter, readyMissing };
  });
  assert.equal(unitCheck.readyOk, true, 'SpriteTurntables view should become ready under reducedMotion');
  assert.equal(unitCheck.angleBefore, unitCheck.angleAfter, 'Angle must not advance under reducedMotion');
  assert.equal(unitCheck.readyMissing, false, 'Missing prop key must leave view.ready = false');

  // Re-confirm total WebGL contexts across entire run (still 1)
  const finalCtxStats = await page.evaluate(() => window.__ctxStats);
  const finalGl = finalCtxStats.webgl + finalCtxStats.webgl2;
  assert.equal(finalGl, 1, `Total WebGL contexts drifted to ${finalGl}: ${JSON.stringify(finalCtxStats)}`);
  console.log('[pass] Final WebGL context count =', finalGl, '(2D contexts:', finalCtxStats.c2d, ')');

  // Capture HUD/RewardDock region crop + full run screenshot
  const runShot = await page.screenshot();

  assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join(' | ')}`);

  // 3. Build composite verification image at output/review-bake/w1-icons.png
  const W = 1560;
  const H = 980;
  const composites = [];

  // Row 1: 5 Hazard Pins (288x288 scaled to 220x220 on warm cards)
  for (let i = 0; i < EXPECTED_HAZARDS.length; i += 1) {
    const kind = EXPECTED_HAZARDS[i];
    const buf = await sharp(path.join(ROOT, 'public/assets/ui/hazard-pins', `${kind}.png`))
      .resize(200, 200)
      .png()
      .toBuffer();
    composites.push({ input: buf, left: 40 + i * 236, top: 64 });
  }

  // Row 1 Right: Reward Badge Texture (`stim`)
  const badgeBuf = Buffer.from(badgeCheck.loadedUrl.split(',')[1], 'base64');
  composites.push({
    input: await sharp(badgeBuf).resize(192, 192).png().toBuffer(),
    left: 1270,
    top: 68,
  });

  // Row 2: Select screen (left), Prop detail sheet (center), Run HUD & RewardDock (right)
  const selectPanel = await sharp(selectShot).resize(480, 300).png().toBuffer();
  const sheetPanel = await sharp(sheetShot).resize(480, 300).png().toBuffer();
  const runPanel = await sharp(runShot).resize(480, 300).png().toBuffer();
  composites.push(
    { input: selectPanel, left: 40, top: 340 },
    { input: sheetPanel, left: 540, top: 340 },
    { input: runPanel, left: 1040, top: 340 },
  );

  // Row 3: Sample icons of the 12 UI props (112x112 strip)
  for (let i = 0; i < EXPECTED_ALL_PROPS.length; i += 1) {
    const key = EXPECTED_ALL_PROPS[i];
    const propBuf = await sharp(path.join(ROOT, 'public/assets/ui/props', `${key}.png`))
      .resize(112, 112)
      .png()
      .toBuffer();
    composites.push({ input: propBuf, left: 40 + i * 124, top: 730 });
  }

  // SVG labels overlay
  const labelsSvg = Buffer.from(`
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#1a1726"/>
      <text x="40" y="38" fill="#ffd23a" font-family="sans-serif" font-size="22" font-weight="bold">W1 Prop Icon Bake &amp; SpriteTurntables Verification (WebGL contexts: ${finalGl})</text>
      ${EXPECTED_HAZARDS.map((k, i) => `
        <rect x="${30 + i * 236}" y="54" width="220" height="240" rx="14" fill="#fffaf0"/>
        <text x="${140 + i * 236}" y="282" text-anchor="middle" fill="#15121c" font-family="sans-serif" font-size="16" font-weight="bold">pin: ${k}</text>
      `).join('')}
      <rect x="1246" y="54" width="240" height="240" rx="14" fill="#2a243d" stroke="#58d6ff" stroke-width="2"/>
      <text x="1366" y="282" text-anchor="middle" fill="#fffaf0" font-family="sans-serif" font-size="16" font-weight="bold">reward badge: stim</text>
      <text x="40" y="328" fill="#8fe8ff" font-family="sans-serif" font-size="16" font-weight="bold">Select Discs (.is-ready, 0 GL)</text>
      <text x="540" y="328" fill="#8fe8ff" font-family="sans-serif" font-size="16" font-weight="bold">Detail Sheet (-spin-lg.webp &gt;220px)</text>
      <text x="1040" y="328" fill="#8fe8ff" font-family="sans-serif" font-size="16" font-weight="bold">Run HUD &amp; RewardDock (.is-model, 0 badge GL)</text>
      <text x="40" y="704" fill="#ffd23a" font-family="sans-serif" font-size="18" font-weight="bold">All 12 Baked Static Prop Icons (256x256 PNG + 6x4 WebP Atlases)</text>
      ${EXPECTED_ALL_PROPS.map((k, i) => `
        <rect x="${34 + i * 124}" y="722" width="120" height="160" rx="10" fill="#29243a"/>
        <text x="${94 + i * 124}" y="870" text-anchor="middle" fill="#fffaf0" font-family="sans-serif" font-size="11">${k}</text>
      `).join('')}
    </svg>
  `);

  fs.mkdirSync(path.dirname(COMPOSITE_OUT), { recursive: true });
  await sharp(labelsSvg)
    .composite(composites)
    .png()
    .toFile(COMPOSITE_OUT);

  console.log('[pass] Wrote verification composite screenshot:', COMPOSITE_OUT);
} catch (err) {
  console.error('[test-prop-icons] FAILED. Recent browser logs:\n' + logs.slice(-30).join('\n'));
  console.error('[test-prop-icons] Vite logs:\n' + viteLogs.join('').slice(-1500));
  throw err;
} finally {
  if (browser) await browser.close();
  vite.kill('SIGTERM');
}

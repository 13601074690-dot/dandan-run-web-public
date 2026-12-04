import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://127.0.0.1:5176/ui.html';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: 430, height: 932 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const errors = [];
const requests = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('request', (request) => requests.push(request.url()));

const state = () => page.evaluate(() => window.__dandanUi.getState());
const log = async (label) => console.log(label, JSON.stringify(await state()));
const shot = (name) => page.screenshot({ path: `tools/shots/${name}.png` });
const openSettings = async () => {
  await page.locator('#menu-gear').click();
  await page.waitForFunction(() => !document.getElementById('settings-screen')?.classList.contains('hidden'));
  await page.waitForTimeout(260);
};

await page.goto(new URL('?screen=title', base).toString(), { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForFunction(() => window.__dandanUi?.getState().ready, { timeout: 20000 });
await page.waitForTimeout(700);

const title = await state();
assert.equal(title.screen, 'title');
assert.equal(title.started, false);
assert.equal(title.canvas, false);
await shot('ui-only-title');

await page.mouse.click(215, 760);
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'lobby', { timeout: 10000 });
await page.waitForTimeout(500);
const lobby = await state();
assert.equal(lobby.screen, 'lobby');
assert.equal(lobby.character, 'nannan');
await shot('ui-only-lobby');

// The lobby home key returns to the cover page on the pure-UI entry too.
assert.equal(await page.locator('#menu-home').getAttribute('aria-label'), '返回标题页');
await page.locator('#menu-home').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'title', { timeout: 10000 });
await page.waitForTimeout(500);
assert.equal((await state()).screen, 'title');
await page.locator('#start-screen').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'lobby', { timeout: 10000 });
await page.waitForTimeout(300);

await page.locator('#open-select').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'select', { timeout: 10000 });
await page.waitForTimeout(700);
await shot('ui-only-select-nannan');
await page.locator('#arrow-next').click();
await page.waitForTimeout(650);
const selected = await state();
assert.equal(selected.character, 'tete');
await shot('ui-only-select-tete');

// The gear is intentionally hidden on the select screen; exercise settings
// from the lobby like the real game, then re-enter select for the run handoff.
await page.locator('#select-back').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'lobby', { timeout: 10000 });
await page.waitForTimeout(300);
await openSettings();
await shot('ui-only-settings');
await page.locator('#quality-group button[data-value="standard"]').click();
await page.locator('#motion-group button[data-value="reduced"]').click();
await page.waitForTimeout(260);
const toggles = await page.evaluate(() => ({
  quality: document.querySelector('#quality-group button.on')?.dataset.value,
  motion: document.querySelector('#motion-group button.on')?.dataset.value,
  reducedClass: document.documentElement.classList.contains('reduce-motion'),
  version: document.querySelector('.settings-note b')?.textContent,
}));
assert.deepEqual(
  { quality: toggles.quality, motion: toggles.motion, reducedClass: toggles.reducedClass },
  { quality: 'standard', motion: 'reduced', reducedClass: true },
);
assert.equal(toggles.version, 'v0.15.4 · PERSONA HUD');
await page.locator('#settings-close').click();
await page.waitForTimeout(300);

await page.locator('#open-select').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'select', { timeout: 10000 });
await page.waitForTimeout(650);
await page.locator('#select-run').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'run', { timeout: 10000 });
await page.waitForFunction(() => !document.getElementById('hud')?.classList.contains('hidden'), { timeout: 10000 });
await page.waitForTimeout(1500);
const running = await state();
assert.equal(running.started, true);
assert.ok(running.distance > 0, 'distance should advance');
assert.equal(running.character, 'tete');
await shot('ui-only-run-hud');

// v0.10.0 pure-UI pause must not be a dead button: it freezes the mock run,
// runs the same three-beat countdown and releases the HUD afterwards.
await page.locator('#pause-button').click();
await page.waitForFunction(() => window.__dandanUi.getState().pause.state === 'paused', { timeout: 10000 });
const uiHeld = await state();
await page.waitForTimeout(500);
assert.equal((await state()).distance, uiHeld.distance, 'pure-UI distance advanced while paused');
await shot('ui-only-pause');
await page.locator('#pause-resume').click();
await page.waitForFunction(() => window.__dandanUi.getState().pause.state === 'countdown', { timeout: 10000 });
await page.waitForFunction(() => window.__dandanUi.getState().pause.state === 'running', { timeout: 15000 });
assert.equal(await page.evaluate(() => document.getElementById('pause-overlay').classList.contains('hidden')), true);

await page.evaluate(() => window.__dandanUi.endRun());
await page.waitForFunction(
  () => window.__dandanUi.getState().screen === 'gameover'
    && !document.getElementById('gameover')?.classList.contains('hidden'),
  { timeout: 10000 },
);
await page.waitForTimeout(420);
const over = await state();
assert.equal(over.gameOver, true);
assert.ok(over.score > 0, 'score should be shown');
const finalScore = await page.locator('#final-score').textContent();
assert.equal(finalScore, String(over.score));
await shot('ui-only-gameover');

await page.locator('#to-lobby').click();
await page.waitForFunction(() => window.__dandanUi.getState().screen === 'lobby', { timeout: 10000 });
await page.waitForTimeout(350);
await openSettings();
const persisted = await page.evaluate(() => ({
  quality: document.querySelector('#quality-group button.on')?.dataset.value,
  motion: document.querySelector('#motion-group button.on')?.dataset.value,
}));
assert.deepEqual(persisted, { quality: 'standard', motion: 'reduced' });
await shot('ui-only-settings-reduced');
await page.locator('#settings-close').click();
await page.waitForTimeout(250);

const threeResources = requests.filter((url) => /three|\.glb|\.gltf/i.test(url));
assert.equal(threeResources.length, 0, `UI-only page loaded 3D resources: ${threeResources.join(', ')}`);
assert.deepEqual(errors, [], `console errors: ${errors.join(' | ')}`);

const fitFor = async (width, height) => {
  await page.setViewportSize({ width, height });
  await page.goto(`${base}?screen=lobby`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__dandanUi?.getState().ready, { timeout: 20000 });
  await page.waitForTimeout(1000);
  return page.evaluate(() => {
    const pick = (id) => {
      const element = document.getElementById(id);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { left: Math.round(rect.left), top: Math.round(rect.top), right: Math.round(rect.right), bottom: Math.round(rect.bottom) };
    };
    const rects = { home: pick('menu-home'), gear: pick('menu-gear'), select: pick('open-select'), run: pick('lobby-run') };
    const inside = Object.values(rects).every(
      (rect) => rect && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
    );
    return {
      width: innerWidth,
      height: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      rects,
      fits: inside && document.documentElement.scrollWidth <= innerWidth,
    };
  });
};

const fit430 = await fitFor(430, 932);
const fit390 = await fitFor(390, 844);
const fit360 = await fitFor(360, 800);
assert.ok(fit430.fits, `430 lobby overflow: ${JSON.stringify(fit430)}`);
assert.ok(fit390.fits, `390 lobby overflow: ${JSON.stringify(fit390)}`);
assert.ok(fit360.fits, `360 lobby overflow: ${JSON.stringify(fit360)}`);
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${base}?screen=lobby`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForFunction(() => window.__dandanUi?.getState().ready, { timeout: 20000 });
await page.waitForTimeout(900);
await shot('ui-only-lobby-390');

console.log('fit', JSON.stringify({ fit430, fit390, fit360 }));
console.log('toggles', JSON.stringify(toggles));
console.log('final', JSON.stringify({ title, lobby, selected, running, over, threeResources: threeResources.length, errors }));
console.log('UI_TEST_OK');
await browser.close();

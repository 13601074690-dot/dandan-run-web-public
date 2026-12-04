import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5176/?autostart=1';
const outDir = 'tools/shots/v0100-pause';
fs.mkdirSync(outDir, { recursive: true });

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
page.on('pageerror', (error) => errors.push(`[pageerror] ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`[console] ${message.text()}`);
});

const state = () => page.evaluate(() => window.__dandan.debugState());
const waitPause = (value) =>
  page.waitForFunction((next) => window.__dandan.debugState().pause.state === next, value, { timeout: 30000 });
const waitScreen = (value) =>
  page.waitForFunction((next) => window.__dandan.debugState().screen === next, value, { timeout: 180000 });
const overlayHidden = () => page.evaluate(() => document.getElementById('pause-overlay').classList.contains('hidden'));

await page.goto(url, { waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await waitScreen('run');
await page.waitForTimeout(1200);
const running = await state();
console.log('running', JSON.stringify({ screen: running.screen, distance: running.distance, pause: running.pause }));
assert.equal(running.pause.state, 'running');

// 1. Pause freezes distance and discards any gesture made while held.
await page.locator('#pause-button').click();
await waitPause('paused');
const held = await state();
assert.equal(held.pause.automatic, false, 'manual pause must not be flagged automatic');
await page.waitForTimeout(700);
const stillHeld = await state();
assert.equal(stillHeld.distance, held.distance, 'distance advanced while paused');
assert.equal(await overlayHidden(), false, 'pause overlay did not open');
const lateralBefore = held.lateral;
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(240);
assert.equal((await state()).lateral, lateralBefore, 'input was accepted while paused');
await page.screenshot({ path: `${outDir}/pause-430.png` });

// Same poster at the narrow target, then restore the review viewport.
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(260);
await page.screenshot({ path: `${outDir}/pause-320.png` });
await page.setViewportSize({ width: 430, height: 932 });
await page.waitForTimeout(160);

// 2. Resume runs a three-beat countdown; the world stays frozen until zero.
await page.locator('#pause-resume').click();
await waitPause('countdown');
const counting = await state();
assert.ok(counting.pause.countdown > 0 && counting.pause.countdown <= 3);
await page.waitForTimeout(320);
assert.equal(await page.evaluate(() => document.querySelector('#pause-countdown strong')?.classList.contains('beat')), true);
await page.screenshot({ path: `${outDir}/countdown-430.png` });
const distanceDuringCountdown = counting.distance;
await page.waitForTimeout(300);
assert.equal((await state()).distance, distanceDuringCountdown, 'world advanced during countdown');
await waitPause('running');
assert.equal(await overlayHidden(), true, 'pause overlay stayed open after resume');
assert.equal((await state()).lateral, lateralBefore, 'queued swipe executed after resume');
// Software WebGL can run below 2 fps, so a fixed delay may land inside one
// frame. Wait for the simulation itself to advance after the countdown.
await page.waitForFunction(
  (before) => window.__dandan.debugState().distance > before,
  distanceDuringCountdown,
  { timeout: 30000 },
);
const resumed = await state();
assert.ok(resumed.distance > distanceDuringCountdown, 'distance did not resume after countdown');

// 3. Background blur is an automatic pause; P toggles pause/resume.
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await waitPause('paused');
assert.equal((await state()).pause.automatic, true, 'blur pause must be flagged automatic');
await page.keyboard.press('p');
await waitPause('countdown');
await waitPause('running');

await page.keyboard.press('p');
await waitPause('paused');
await page.keyboard.press('p');
await waitPause('countdown');
await waitPause('running');
assert.equal(await overlayHidden(), true);

// 4. Restart from the held-run poster resets the distance.
await page.locator('#pause-button').click();
await waitPause('paused');
await page.locator('#pause-restart').click();
await waitScreen('run');
await waitPause('running');
await page.waitForTimeout(700);
const afterRestart = await state();
assert.ok(afterRestart.distance < 40, `restart did not reset distance (${afterRestart.distance})`);
assert.equal(await overlayHidden(), true);

// 5. Return to lobby from the held-run poster.
await page.locator('#pause-button').click();
await waitPause('paused');
await page.locator('#pause-lobby').click();
await waitScreen('lobby');
await page.waitForTimeout(400);
assert.equal(await overlayHidden(), true, 'pause overlay survived the lobby return');
assert.equal(errors.length, 0, `browser errors:\n${errors.join('\n')}`);

console.log('PAUSE_TEST_OK', JSON.stringify({
  heldDistance: +held.distance.toFixed(1),
  resumedDistance: +resumed.distance.toFixed(1),
  afterRestart: +afterRestart.distance.toFixed(1),
  errors: errors.length,
}));
await browser.close();

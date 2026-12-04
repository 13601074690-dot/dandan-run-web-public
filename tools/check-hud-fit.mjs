
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const url = process.argv[2] ?? 'http://127.0.0.1:5176/?screen=lobby&nowarm';
const output = process.argv[3];
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({viewport: { width: 390, height: 844 }, hasTouch: true});
const errors = [];
page.on('pageerror', ({ message }) => errors.push(message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__dandan?.debugState().ready, null, { timeout: 160000 });
  await page.evaluate(async () => {
    const app = window.__dandan;
    app.debugPause();
    await app.startRun();
  });
  const screen = () => page.evaluate(() => window.__dandan.debugState().screen);
  for (let i = 0; i < 90 && await screen() === 'opening'; i++) {
    await page.evaluate(() => window.__dandan.debugStep(.35));
    await page.waitForTimeout(35);
  }
  assert.equal(await screen(), 'run');

  // Keep the fixture values steady while resizing the actual in-run components.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const layoutHold = await page.addStyleTag({
    content: '#ui .hj-sticker, #ui .rg-toast { animation: none !important; }',
  });
  const setState = (distance, phase = 'flight') => page.evaluate(({ distance, phase }) => {
    const app = window.__dandan;
    const pursuit = { gap: 22, chaserSpeed: 0, markers: [], chaserHold: { kind: 'shell' }, chaseShell: null };
    const session = { score: 99999, coins: 9999, distance, speed: 14, pursuit };
    app.hud.update(session, .016);
    app.chaseHud.update(session, true, 1);
    app.gadgetHud.update({ kind: 'lulu', phase, canCounter: phase === 'flight', remaining: 1.6, charge: .5,
      inventory: 3, canUse: true, lockRemaining: 0, clock: 1, feverRemaining: 0, burnRemaining: 0 }, true);
    app.hud.setRunnerName('鲁鲁', 'lulu');
    document.querySelector('.hint').classList.add('hidden');
  }, { distance, phase });

  for (const viewport of [
    { width: 320, height: 568 }, { width: 360, height: 800 },
    { width: 390, height: 844 }, { width: 430, height: 932 },
    { width: 720, height: 540 }, { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => { window.__dandan.hud.reset(); window.__dandan.gadgetHud.reset(); });
    await setState(999.8, 'warning');
    assert.equal(await page.locator('.hj-sticker').count(), 0);
    assert.equal(await page.locator('.rg-alert-copy b').textContent(), '电刺预警');

    await setState(1000.0);
    await page.evaluate(() => {
      const app = window.__dandan;
      app.rewardDock.update({ slots: [{kind:'stim',count:1}, {kind:'rose',count:1}, {kind:'drone',count:2}] },
        { immuneRemaining: 8, roseRemaining: 10, shields: 2 }, true);
    });
    assert.equal(await page.locator('.hj-sticker').textContent(), '1,000m');
    assert.equal(await page.locator('.hj-mark').count(), 4);
    await page.evaluate(() => {
      const hud = window.__dandan.gadgetHud;
      hud.notice('炮弹命中 · 疾风减速 50% / 10s', 1, 2, 'ok', { action: 'hit', icon: 'shell' });
      hud.notice('医疗无人机 +1', 1, 2, 'ok', { action: 'pickup', icon: 'drone' });
    });
    assert.equal(await page.locator('.rg-toast[data-action=hit]').count(), 1);
    assert.equal(await page.locator('.rg-toast[data-action=pickup]').count(), 1);
    await page.waitForTimeout(70);

    const layout = await page.evaluate(() => {
      const box = (selector) => {
        const element = document.querySelector(selector);
        if (!element) throw new Error('Missing layout fixture: ' + selector);
        return element.getBoundingClientRect().toJSON();
      };
      const keys = ['#hud-score', '#hud-distance', '#hud-coins', '.ch-arc', '.ch-readout',
        '.ch-chaser', '.ch-runner', '.rg-alert', '.hj-sticker', '.rg-feed', '.rg-toasts', '.item-dock', '.backpack-hud', '.hud-runner', '#pause-button'];
      return Object.fromEntries(keys.map(key => [key, box(key)]));
    });
    const { width, height } = viewport;
    const gap = (above, below, pixels) => assert.ok(layout[above].bottom + pixels <= layout[below].top,
      above + ' / ' + below + ' are too close at ' + width + 'x' + height);
    for (const [key, box] of Object.entries(layout)) {
      if (key === '.hud-runner' && height <= 620 && height > width) continue;
      assert.ok(box.left >= 0 && box.right <= width + 1 && box.top >= 0 && box.bottom <= height,
        key + ' crosses viewport edge at ' + width + 'x' + height);
    }
    gap('#hud-score', '#hud-distance', 8);
    gap('#hud-distance', '.rg-feed', 10);
    gap('#pause-button', '#hud-coins', 8);
    gap('.ch-arc', '.ch-readout', 2);
    gap('.hj-sticker', '.rg-alert', 9);
    // Chase HUD sits at the very bottom edge to keep the upper track horizon clear.
    assert.ok(layout['.ch-arc'].top >= height * 0.72, `chase arc not at bottom at ${width}x${height}`);
    assert.ok(layout['.ch-readout'].bottom >= height - 20, `chase readout not near bottom edge at ${width}x${height}`);
    assert.ok(layout['.rg-alert'].bottom <= layout['.ch-chaser'].top + 1 || layout['.rg-alert'].bottom <= layout['.item-dock'].top,
      `alerts crowd bottom chase HUD at ${width}x${height}`);
    // Stray inactive boost bar under left feed must stay hidden.
    assert.equal(await page.locator('.rg-boost').evaluate(el => getComputedStyle(el).display), 'none',
      `inactive boost bar leaked into feed at ${width}x${height}`);
    const clear = (a, b, margin) => {
      const x = layout[a], y = layout[b];
      assert.ok(x.bottom + margin <= y.top || y.bottom + margin <= x.top ||
        x.right + margin <= y.left || y.right + margin <= x.left, `${a} overlaps ${b} at ${width}×${height}
${JSON.stringify({x,y})}`);
    };
    assert.ok(layout['.rg-feed'].left >= 8 && layout['.rg-feed'].right < width * .46,
      `feedback crossed into the play lane at ${width}×${height}`);
    assert.ok(Math.abs((layout['.rg-alert'].left + layout['.rg-alert'].right) / 2 - width / 2) < 1,
      `warning misplaced at ${width}×${height}`);
    clear('.rg-toasts', '.hj-sticker', 6);
    clear('.rg-alert', '.rg-feed', 8);
    clear('.rg-feed', '.item-dock', 8);
    clear('.rg-feed', '.backpack-hud', 8);
    clear('.rg-alert', '.backpack-hud', 6);
    clear('.hj-sticker', '.backpack-hud', 6);
    clear('.rg-alert', '.item-dock', 6);
    clear('.hj-sticker', '.item-dock', 6);
    clear('.ch-arc', '.item-dock', 4);
    clear('.ch-readout', '.item-dock', 4);
    clear('.ch-arc', '.backpack-hud', 4);
    clear('.ch-readout', '.backpack-hud', 4);
    if (!(height <= 620 && height > width)) {
      clear('.rg-alert', '.hud-runner', 6);
      clear('.hj-sticker', '.hud-runner', 6);
      clear('.ch-arc', '.hud-runner', 4);
      clear('.ch-readout', '.hud-runner', 4);
    }
    assert.equal(await page.locator('.rg-flyer,.rd-flyer,.rg-zap b').count(), 0);
    const itemNames = (await page.locator('.item-dock .item-dock-name').allTextContents()).map(text => text.trim());
    assert.deepEqual(itemNames, ['燃烧弹', '二连爆破', '激素枪', '金玫瑰', '医疗无人机']);
    if (output) {
      await page.evaluate(() => window.__dandan.present(performance.now()));
      await page.screenshot({ path: `${output}/integrated-${width}.png` });
    }
    // The sheets include transparent padding, so compare centers and the visible footprint.
    const chaser = layout['.ch-chaser'];
    const runner = layout['.ch-runner'];
    assert.ok(runner.y + runner.height / 2 - (chaser.y + chaser.height / 2) >= Math.min(runner.height, chaser.height) * .62);
    assert.ok(layout['.rg-alert'].right + 10 <= layout['.item-dock'].left ||
      layout['.rg-alert'].bottom <= layout['.item-dock'].top, 'warning overlaps dock');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const x = await page.locator('.rg-alert').evaluate(el => el.getBoundingClientRect().x);
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.rg-alert').evaluate(el => el.getBoundingClientRect().x), x);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    console.log('HUD layout and stationary spike flight pass at ' + width + '×' + height);
  }
  await layoutHold.evaluate(style => style.remove());
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => window.__dandan.gadgetHud.reset());
  await setState(990, 'quiet');
  await page.evaluate(() => {
    const app = window.__dandan;
    app.gadgetHud.notice('医疗无人机 +1', 1, 1.35, 'ok', { action: 'pickup', icon: 'drone' });
    app.gadgetHud.notice('电刺命中 · 电击抽搐', 1, 1.6, 'warn', { action: 'hit', icon: 'spike' });
    app.pauseRun(false);
  });
  assert.equal(await page.locator('.item-dock').evaluate(el => el.inert), true);
  assert.equal(await page.locator('.rg-toast[data-action=hit]').evaluate(el => getComputedStyle(el).animationPlayState), 'paused');
  assert.equal(await page.locator('.rg-toast[data-action=pickup]').evaluate(el => getComputedStyle(el).visibility), 'hidden');
  await page.evaluate(() => {
    const app = window.__dandan;
    app.beginResumeCountdown();
    app.debugStep(3.1);
  });
  assert.equal(await page.locator('.item-dock').evaluate(el => el.inert), false);
  await page.locator('.rg-toast[data-action=hit]').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.rg-toast[data-action=pickup]').count(), 0);
  console.log('Pause, resume and expiration of hidden compact notices passed');
  await page.evaluate(() => {
    const app = window.__dandan;
    const gadgets = app.session.gadgets;
    gadgets.reset('nannan');
    gadgets.pickups.push({ id: 100001, kind: 'nannan', x: 0, y: 1.08, distance: app.route.distance });
    gadgets.collectAt(0, 0, 2, app.route.distance);
    app.processRunGadgetEvents();
    app.gadgetHud.update(gadgets, true);
  });
  assert.match(await page.locator('.rg-feed .rg-toast[data-action=pickup]').textContent(), /杜瓦冷罐/);
  await page.keyboard.press('KeyE');
  assert.match(await page.locator('.rg-feed .rg-toast[data-action=use]').textContent(), /杜瓦冷罐/);
  await page.evaluate(() => {
    const app = window.__dandan;
    app.session.pursuit.applyHit('emp', 'hazard');
    app.processPursuitEvents();
  });
  assert.match(await page.locator('.rg-feed .rg-toast[data-action=hit]').textContent(), /EMP/);
  assert.equal(await page.locator('.rg-toast:not(.rg-feed .rg-toast)').count(), 0);
  console.log('Runtime pickup, keyboard use and hit all reached the left feed');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

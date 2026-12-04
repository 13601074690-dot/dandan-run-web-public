import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://127.0.0.1:5176/?screen=lobby', { waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await page.waitForTimeout(1200);
for (let i = 0; i < 4; i += 1) {
  await page.screenshot({ path: `tools/shots/lobby-seq-${i}.png` });
  console.log('lobby', i, await page.evaluate(() => {
    const app = window.__dandan;
    const lobby = app.scene.getObjectByName('native-lobby-stage');
    return lobby.children.filter((o) => o.visible && o.type === 'Group').map((o) => ({ name: o.name, pos: o.position.toArray().map((n) => +n.toFixed(2)) }));
  }));
  await page.waitForTimeout(550);
}
await page.goto('http://127.0.0.1:5176/?autostart=1', { waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const app = window.__dandan;
  if (app.session.hasStarted && !app.session.isGameOver) app.hud.hintTimer = 99;
});
await page.waitForTimeout(600);
await page.screenshot({ path: 'tools/shots/run-hud-late.png' });
console.log('run', await page.evaluate(() => {
  const app = window.__dandan;
  const ids = ['hud', 'hud-distance', 'hud-score', 'hud-coins', 'hint'];
  const styles = Object.fromEntries(ids.map((id) => {
    const el = document.getElementById(id);
    if (!el) return [id, null];
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return [id, { opacity: cs.opacity, display: cs.display, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }];
  }));
  return { ...app.debugState(), styles };
}));
await browser.close();

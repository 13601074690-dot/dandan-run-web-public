import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5176/';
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
const logs = [];
page.on('console', (message) => logs.push(`[${message.type()}] ${message.text()}`));
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));

const state = () => page.evaluate(() => window.__dandan.debugState());
const log = async (label) => console.log(label, JSON.stringify(await state()));
const shot = (name) => page.screenshot({ path: `tools/shots/${name}.png` });

async function swipe(x1, y1, x2, y2) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  for (let i = 1; i <= 4; i += 1) {
    await page.mouse.move(x1 + ((x2 - x1) * i) / 4, y1 + ((y2 - y1) * i) / 4);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

await page.goto(url, { waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await page.waitForTimeout(1200);
await shot('test-start');
await log('start');

await page.mouse.click(215, 700);
await page.waitForFunction(() => window.__dandan.debugState().screen === 'lobby', { timeout: 20000 });
await page.waitForTimeout(900);
await shot('test-lobby');
await page.locator('#lobby-run').click();
await page.waitForTimeout(300);
await shot('test-cutscene');
console.log('cutscene', await page.evaluate(() => {
  const el = document.getElementById('cutscene');
  return { opacity: el ? getComputedStyle(el).opacity : null, display: el ? getComputedStyle(el).display : null };
}));
await page.waitForTimeout(1500);
await shot('test-running');
await log('running');

await swipe(310, 650, 170, 650);
await page.waitForTimeout(450);
await log('lane-left-swipe');
await shot('test-lane-left');

await swipe(150, 650, 300, 650);
await page.waitForTimeout(500);
await log('lane-right-swipe');

await swipe(215, 640, 215, 500);
await page.waitForTimeout(170);
await log('jump-1');
await shot('test-jump');
await swipe(215, 640, 215, 500);
await page.waitForTimeout(160);
await log('jump-2');
await page.waitForTimeout(1500);
await log('landed');

await swipe(215, 560, 215, 780);
await page.waitForTimeout(220);
console.log('rolling', await page.evaluate(() => window.__dandan.runner.isRolling));
await log('slide');
await shot('test-slide');
await page.waitForTimeout(1000);

await page.evaluate(() => window.__dandan.debugAdvance(80));
await page.waitForTimeout(500);
console.log('nearCoins', await page.evaluate(() => {
  const app = window.__dandan;
  const distance = app.route.distance;
  return app.model.coins
    .filter((coin) => !coin.collected && coin.distance > distance + 1)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5)
    .map((coin) => ({ x: coin.x, y: coin.y, distance: coin.distance }));
}));

for (let attempt = 0; attempt < 40; attempt += 1) {
  const snapshot = await page.evaluate(() => {
    const app = window.__dandan;
    const distance = app.route.distance;
    const ahead = app.model.coins
      .filter((coin) => !coin.collected && coin.distance > distance + 0.5)
      .sort((a, b) => a.distance - b.distance)[0];
    return {
      coins: app.session.coins,
      gameOver: app.session.isGameOver,
      lateral: app.runner.lateral,
      target: ahead ? { x: ahead.x, distance: ahead.distance } : null,
    };
  });
  if (snapshot.coins > 0 || snapshot.gameOver || !snapshot.target) break;
  if (snapshot.target.distance - (await page.evaluate(() => window.__dandan.route.distance)) < 18) {
    const delta = snapshot.target.x - snapshot.lateral;
    if (delta > 0.6) await page.keyboard.press('ArrowLeft');
    else if (delta < -0.6) await page.keyboard.press('ArrowRight');
  }
  await page.waitForTimeout(180);
}
await shot('test-coins');
await log('after-coins');

for (let attempt = 0; attempt < 90; attempt += 1) {
  const snapshot = await page.evaluate(() => {
    const app = window.__dandan;
    if (app.session.isGameOver) return { gameOver: true };
    const distance = app.route.distance;
    const obstacle = app.model.obstacles
      .filter((item) => item.distance > distance + 0.5 && item.distance < distance + 30)
      .sort((a, b) => a.distance - b.distance)[0];
    return {
      gameOver: false,
      lateral: app.runner.lateral,
      distance,
      obstacle: obstacle ? { x: obstacle.x, distance: obstacle.distance, type: obstacle.type } : null,
    };
  });
  if (snapshot.gameOver) break;
  if (snapshot.obstacle) {
    const delta = snapshot.obstacle.x - snapshot.lateral;
    if (delta > 0.6) await page.keyboard.press('ArrowLeft');
    else if (delta < -0.6) await page.keyboard.press('ArrowRight');
  }
  await page.waitForTimeout(160);
}
// 2026-11-13 距离追赶：撞障碍不再直接结束，结束只看疾风是否追上。把疾风放到身后 3 m，让抓捕演出走完。
await page.evaluate(() => { const app = window.__dandan; if (!app.session.isGameOver) app.session.pursuit.chaserDistance = app.route.distance - 3; });
await page.waitForFunction(() => document.querySelector('#gameover.shown'), null, { timeout: 30000 });
await page.waitForTimeout(2100);
await shot('test-gameover');
await log('gameover');
console.log('gameoverDom', await page.evaluate(() => {
  const card = document.getElementById('gameover');
  return card ? { hidden: card.classList.contains('hidden'), text: card.innerText.replace(/\s+/g, ' ').slice(0, 120) } : null;
}));

await page.locator('#retry').click();
await page.waitForTimeout(1500);
await shot('test-retry');
await log('retry');
console.log('best', await page.evaluate(() => localStorage.getItem('dandan_best_score')));
console.log('logs', logs.slice(-15).join('\n'));
await browser.close();

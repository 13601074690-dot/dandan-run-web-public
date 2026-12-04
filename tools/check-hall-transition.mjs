import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Regression for the post-President-hall lane drift: rows are pre-spawned from
// inside the hall's S-bend. Their visuals used to be offset with the runner's
// current tangent, so obstacles and coins after the hall left their collision
// lanes by more than a lane width. Every static view must use the tangent at
// its own route distance.
const url = process.argv[2] ?? 'http://127.0.0.1:5176/?autostart=1';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 240000 });
await page.waitForFunction(() => window.__dandan.debugState().screen === 'run', { timeout: 240000 });

const result = await page.evaluate(() => {
  const app = window.__dandan;
  app.debugPause();
  app.session.gameOver = () => {};
  app.route.ensureRoute(3200);
  const hall = app.route.sections.find((section) => !section.corridor && section.start > 0);
  if (!hall) return { error: 'no hall' };

  // Stand inside the bend: this is where the old code sampled `route.left`
  // while the spawner was filling the corridor after the hall.
  app.route.distance = hall.start + 60;
  app.session.distance = app.route.distance;
  app.runCamera.snap(app.runner);
  app.architecture.update();

  app.model.reset();
  app.visuals.clear();
  app.spawner.reset();
  app.spawner.difficulty = 0.65;
  app.spawner.nextSpawnDistance = hall.start + 70;
  for (let i = 0; i < 18; i++) app.spawner.update(0.016);
  app.visuals.sync(app.model, app.spawner.clock);

  const after = hall.start + hall.length + 8;
  const entities = [
    ...app.model.coins.map((coin) => ({
      kind: 'coin',
      name: `coin-${coin.id}`,
      x: coin.x,
      y: coin.y,
      distance: coin.distance,
    })),
    ...app.model.obstacles.map((obstacle) => ({
      kind: 'obstacle',
      name: `obstacle-${obstacle.type}-${obstacle.id}`,
      x: obstacle.x,
      y: 0,
      distance: obstacle.distance,
    })),
  ].filter((entity) => entity.distance > after);

  const errors = [];
  for (const entity of entities) {
    const group = app.scene.getObjectByName(entity.name);
    if (!group) {
      errors.push({ ...entity, missing: true });
      continue;
    }
    const sample = app.route.sample(entity.distance);
    const heading = sample.forward;
    const headingLength = Math.hypot(heading.x, heading.z) || 1;
    const hx = heading.x / headingLength;
    const hz = heading.z / headingLength;
    // Undo the X mirror used by toThree().
    const dx = -group.position.x - sample.position.x;
    const dz = group.position.z - sample.position.z;
    const lateral = dx * -hz + dz * hx;
    const along = dx * hx + dz * hz;
    errors.push({
      kind: entity.kind,
      name: entity.name,
      distance: +entity.distance.toFixed(2),
      expectedX: +entity.x.toFixed(2),
      lateral: +lateral.toFixed(3),
      error: +(lateral - entity.x).toFixed(3),
      along: +along.toFixed(3),
      y: +(group.position.y - sample.position.y - entity.y).toFixed(3),
    });
  }
  const max = (key) => errors.reduce((value, error) => Math.max(value, Math.abs(error[key] ?? Infinity)), 0);
  return {
    hall: { start: +hall.start.toFixed(1), length: +hall.length.toFixed(1) },
    count: errors.length,
    coins: errors.filter((error) => error.kind === 'coin').length,
    obstacles: errors.filter((error) => error.kind === 'obstacle').length,
    maxLateralError: +max('error').toFixed(3),
    maxAlongError: +max('along').toFixed(3),
    maxHeightError: +max('y').toFixed(3),
    worst: [...errors].sort((a, b) => Math.abs(b.error ?? Infinity) - Math.abs(a.error ?? Infinity)).slice(0, 6),
  };
});

console.log(JSON.stringify(result, null, 1));
assert.ok(result.count >= 6, `Expected post-hall rows, got ${result.count}`);
assert.ok(result.coins >= 3, `Expected post-hall coins, got ${result.coins}`);
assert.ok(result.obstacles >= 1, `Expected post-hall obstacles, got ${result.obstacles}`);
assert.ok(result.maxLateralError <= 0.05, `Post-hall lane drift ${result.maxLateralError}m`);
assert.ok(result.maxAlongError <= 0.05, `Post-hall longitudinal drift ${result.maxAlongError}m`);
assert.ok(result.maxHeightError <= 0.05, `Post-hall height drift ${result.maxHeightError}m`);
await browser.close();

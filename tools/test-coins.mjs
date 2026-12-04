import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

/**
 * Coin-layout regression.
 *
 * A coin group is only allowed to sit on a path that is open at both of its
 * bounding obstacle rows. This probe runs the real spawner for several
 * thousand metres and, every simulated second, checks that no ordinary
 * (non-jump) coin run is bisected by an obstacle. Jump arcs are exempt: they
 * are supposed to fly over a low obstacle.
 */

const seeds = [17, 7331, 90210];
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});

const summaries = [];
for (const seed of seeds) {
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript((value) => {
    let state = value >>> 0;
    Math.random = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
  await page.goto('http://127.0.0.1:5176/?autostart=1', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 240000 });
  await page.waitForFunction(() => window.__dandan.debugState().screen === 'run', { timeout: 240000 });

  const result = await page.evaluate(async () => {
    const app = window.__dandan;
    app.debugPause();
    app.session.gameOver = () => {};
    app.route.ensureRoute(4200);

    const { SPAWNER } = await import('/src/config/rules.ts');
    const spacing = SPAWNER.coinSpacing;
    const GROUP_GAP = spacing * 1.28;
    const seenCoins = new Map();
    const violations = [];
    const holes = [];
    const holeKeys = new Set();
    const leadIns = [];
    const leadInKeys = new Set();
    const violationKeys = new Set();
    let groupsChecked = 0;
    let longestRun = 0;
    let longestOrdinary = 0;
    let ordinaryRuns = 0;
    let singleLaneGroups = 0;
    let checkpoints = 0;
    let guard = 0;
    const deadline = performance.now() + 180000;

    const check = () => {
      checkpoints++;
      const coins = app.model.coins.filter((coin) => !coin.collected);
      const obstacles = app.model.obstacles;
      for (const coin of coins) {
        if (!seenCoins.has(coin.id)) {
          seenCoins.set(coin.id, { distance: coin.distance, jump: coin.jump });
        }
      }
      // Build lane runs: same lane, consecutive ring spacing, no detour.
      const byLane = new Map();
      for (const coin of coins) {
        const key = coin.x.toFixed(1);
        if (!byLane.has(key)) byLane.set(key, []);
        byLane.get(key).push(coin);
      }
      for (const laneCoins of byLane.values()) {
        laneCoins.sort((a, b) => a.distance - b.distance);
        let run = [];
        let previousRun = null;
        const flush = () => {
          if (run.length < 2) {
            run = [];
            return;
          }
          groupsChecked++;
          const jump = run.some((coin) => coin.jump);
          const start = run[0].distance;
          const end = run[run.length - 1].distance;
          longestRun = Math.max(longestRun, run.length);
          if (jump) {
            run = [];
            return;
          }
          ordinaryRuns++;
          longestOrdinary = Math.max(longestOrdinary, run.length);
          const lanesInRun = new Set(run.map((coin) => coin.x.toFixed(1)));
          if (lanesInRun.size === 1) singleLaneGroups++;
          // A missing coin in the middle of a gap would show up as two runs
          // separated by roughly one or two ring spacings with no row between.
          if (previousRun && previousRun.end < start) {
            const gap = start - previousRun.end;
            const rowBetween = obstacles.some(
              (obstacle) =>
                !obstacle.collapse &&
                obstacle.distance > previousRun.end + 0.2 &&
                obstacle.distance < start - 0.2,
            );
            if (gap > GROUP_GAP && gap < spacing * 3 - 1e-5 && !rowBetween) {
              const connectorRun = run.every((coin) => app.route.isConnectorCoinZone(coin.distance))
                && previousRun.coins.every((coin) => app.route.isConnectorCoinZone(coin.distance));
              const key = `${run[0].id}:${previousRun.start}`;
              if (!connectorRun && !holeKeys.has(key)) {
                holeKeys.add(key);
                holes.push({
                  laneX: run[0].x,
                  gap: +gap.toFixed(2),
                  before: +previousRun.end.toFixed(2),
                  after: +start.toFixed(2),
                  coins: run.map((coin) => ({
                    id: coin.id,
                    d: +coin.distance.toFixed(1),
                    jump: coin.jump,
                    owner: coin.ownerId,
                    connector: app.route.isConnectorCoinZone(coin.distance),
                  })),
                  rows: [...new Set(obstacles.map((o) => +o.distance.toFixed(1)))]
                    .filter((d) => d > previousRun.end - 12 && d < start + 12)
                    .sort((a, b) => a - b),
                });
              }
            }
          }
          previousRun = {
            start,
            end,
            coins: run.map((coin) => ({ distance: coin.distance })),
          };
          const coinY = run[0].y;
          for (const obstacle of obstacles) {
            if (obstacle.collapse) continue;
            for (const box of obstacle.boxes) {
              const lateral = Math.abs(obstacle.x + box.x - run[0].x);
              if (lateral >= box.hx + 0.4) continue;
              // A High frame is overhead; ground coins pass beneath it.
              if (Math.abs(box.y - coinY) >= box.hy + 0.4) continue;
              const centre = obstacle.distance + box.z;
              if (centre + box.hz < start - 0.5 || centre - box.hz > end + 0.5) continue;
              const key = `${run[0].id}:${obstacle.id}:${box.z.toFixed(2)}`;
              if (!violationKeys.has(key)) {
                violationKeys.add(key);
                violations.push({
                  coin: run[0].id,
                  obstacle: obstacle.id,
                  type: obstacle.type,
                  laneX: run[0].x,
                  obstacleX: +(obstacle.x + box.x).toFixed(2),
                  group: [+start.toFixed(2), +end.toFixed(2)],
                  obstacleDistance: +centre.toFixed(2),
                  obstacleDepth: [+(centre - box.hz).toFixed(2), +(centre + box.hz).toFixed(2)],
                  coins: run.map((coin) => ({
                    id: coin.id,
                    d: +coin.distance.toFixed(2),
                    jump: coin.jump,
                    owner: coin.ownerId,
                    connector: app.route.isConnectorCoinZone(coin.distance),
                  })),
                  rows: obstacles
                    .map((o) => o.distance)
                    .sort((a, b) => a - b)
                    .filter((d) => Math.abs(d - centre) < 40),
                });
              }
            }
          }
          // The group's last coin must not sit just in front of a blocked
          // lane: that would silently bait the player into a collision.
          for (const obstacle of obstacles) {
            if (obstacle.collapse) continue;
            for (const box of obstacle.boxes) {
              const lateral = Math.abs(obstacle.x + box.x - run[0].x);
              if (lateral >= box.hx + 0.4) continue;
              if (Math.abs(box.y - coinY) >= box.hy + 0.4) continue;
              const nearEdge = obstacle.distance + box.z - box.hz;
              if (nearEdge <= end + 0.5 || nearEdge > end + 6.8) continue;
              const key = `${run[0].id}:${obstacle.id}:${box.z.toFixed(2)}`;
              if (leadInKeys.has(key)) continue;
              leadInKeys.add(key);
              leadIns.push({
                laneX: run[0].x,
                end: +end.toFixed(2),
                obstacle: obstacle.type,
                nearEdge: +nearEdge.toFixed(2),
                coins: run.map((coin) => +coin.distance.toFixed(1)),
              });
            }
          }
          run = [];
        };
        for (const coin of laneCoins) {
          const previous = run[run.length - 1];
          if (previous && coin.distance - previous.distance > GROUP_GAP) flush();
          run.push(coin);
        }
        flush();
      }
    };

    while (app.route.distance < 3000 && guard++ < 20000 && performance.now() < deadline) {
      app.session.isGameOver = false;
      // 2026-11-13 距离追赶：本测试只看金币布局，把疾风按在远处、清掉受击减速。
      app.session.pursuit.chaserDistance = app.route.distance - 100;
      app.session.pursuit.statuses.length = 0;
      app.debugStep(1 / 30);
      if (guard % 30 === 0) check();
    }
    check();

    let ordinary = 0;
    let jump = 0;
    for (const info of seenCoins.values()) {
      if (info.jump) jump++;
      else ordinary++;
    }
    const distance = app.route.distance;
    const per100m = (seenCoins.size / distance) * 100;
    return {
      distance: +distance.toFixed(1),
      checkpoints,
      coinsSeen: seenCoins.size,
      ordinaryCoins: ordinary,
      jumpCoins: jump,
      coinsPer100m: +per100m.toFixed(2),
      groupsChecked,
      ordinaryRuns,
      singleLaneGroups,
      longestRun,
      longestOrdinary,
      holes: holes.slice(0, 8),
      holeCount: holes.length,
      leadIns: leadIns.slice(0, 8),
      leadInCount: leadIns.length,
      violations: violations.slice(0, 12),
      violationCount: violations.length,
      rows: app.spawner.recentTypes.length,
    };
  });

  await page.close();
  assert.deepEqual(errors, [], `page errors for seed ${seed}`);
  summaries.push({ seed, ...result });
}

await browser.close();

for (const summary of summaries) {
  console.log(JSON.stringify(summary));
}
const failing = summaries.filter((summary) => summary.violationCount > 0);
assert.equal(failing.length, 0, `obstacle-cut coin groups: ${JSON.stringify(failing)}`);
for (const summary of summaries) {
  assert.ok(summary.distance > 2900, `simulation stalled at ${summary.distance}m`);
  assert.ok(summary.coinsPer100m > 6, `coin density collapsed: ${summary.coinsPer100m}/100m`);
  assert.ok(summary.groupsChecked > 60, `too few coin runs checked: ${summary.groupsChecked}`);
  assert.equal(summary.holeCount, 0, `coin runs with a missing middle: ${JSON.stringify(summary.holes)}`);
  assert.equal(summary.leadInCount, 0, `coin runs leading into an obstacle: ${JSON.stringify(summary.leadIns)}`);
}
console.log('COIN_TEST_OK');

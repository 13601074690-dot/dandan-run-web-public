import assert from 'node:assert/strict';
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

/**
 * The close-up is a directed camera flight + pose hold. Screenshot timing used
 * to race it on software WebGL; wait for the UI's own seek/freeze states.
 */
const waitSeek = async () => {
  await page.waitForFunction(
    () => document.getElementById('select-screen')?.classList.contains('seeking'),
    { timeout: 8000 },
  );
};
const waitFrozen = async () => {
  await page.waitForFunction(
    () => document.getElementById('select-screen')?.classList.contains('frozen'),
    { timeout: 20000 },
  );
  await page.waitForTimeout(1200);
};

async function swipe(x1, y1, x2, y2) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  for (let i = 1; i <= 5; i += 1) {
    await page.mouse.move(x1 + ((x2 - x1) * i) / 5, y1 + ((y2 - y1) * i) / 5);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

await page.goto(url, { waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await page.waitForTimeout(1600);
await shot('title-attract');

const titleMeta = await page.evaluate(async () => {
  // Read the frost before any await. The attract page settles into its 10 s
  // low-power poster on its own, and SwiftShader can stall the main thread
  // for seconds right after `ready`; in that case the same --title-frost
  // recipe sits on the frozen #scene instead of the live .start-blur.
  const idleAtRead = window.__dandan.debugState().titleIdle;
  const frost = idleAtRead
    ? getComputedStyle(document.getElementById('scene')).filter
    : getComputedStyle(document.querySelector('.start-blur')).backdropFilter;
  const cn = document.querySelector('.start-title-cn');
  const glyph = cn?.querySelector('span');
  const face = glyph ? getComputedStyle(glyph, '::after') : null;
  // The fallback face is unused while the bubble face renders, so force it
  // to load here to prove it still works if the KN face has to be pulled.
  await document.fonts.load('16px "Smiley Sans"');
  return {
    screen: window.__dandan.debugState().screen,
    font: cn ? getComputedStyle(cn).fontFamily : '',
    loadedBubble: document.fonts.check('16px "KN Bobohei"', '氮氮快跑'),
    loadedSmiley: document.fonts.check('16px "Smiley Sans"'),
    stroke: glyph ? parseFloat(getComputedStyle(glyph).webkitTextStrokeWidth) : 0,
    faceClip: face?.backgroundClip ?? '',
    faceMask: face?.maskImage ?? face?.webkitMaskImage ?? '',
    faceImage: face?.backgroundImage ?? '',
    glyphs: [...(cn?.querySelectorAll('span') ?? [])].map((span) => span.dataset.ch),
    halo: Boolean(document.querySelector('.start-halo')),
    alt: Boolean(document.querySelector('.start-alt')),
    actorsVisible: window.__dandan.debugState().lobby.actorsVisible,
    idleAtRead,
    backdrop: frost,
    frostSheen: getComputedStyle(document.querySelector('.start-blur'), '::before').backgroundImage,
    frostGrain: getComputedStyle(document.querySelector('.start-blur'), '::after').backgroundImage,
  };
});
assert.equal(titleMeta.screen, 'title');
assert.match(titleMeta.font, /KN Bobohei/);
assert.equal(titleMeta.loadedBubble, true);
// The fallback stays usable if the bubble face is ever pulled.
assert.equal(titleMeta.loadedSmiley, true);
assert.ok(titleMeta.stroke >= 8, `wordmark rim too thin: ${titleMeta.stroke}`);
assert.match(titleMeta.faceClip, /text/);
assert.match(titleMeta.faceMask, /gradient/);
// v0.15.0 ink glass: the face is a clean wash, the v0.14 print dot screen is gone.
assert.doesNotMatch(titleMeta.faceImage, /radial-gradient/, `wordmark face still has a dot screen: ${titleMeta.faceImage}`);
assert.deepEqual(titleMeta.glyphs, ['氮', '氮', '快', '跑']);
assert.equal(titleMeta.halo, false);
assert.equal(titleMeta.alt, false);
// The attract page is a live, frosted set: all three roster characters stay on
// stage and are softened by a heavy gaussian blur, a milk-light sheen and grain.
// v0.15: 56px since the frost really reaches the canvas (the old soft-light
// halftone sibling had isolated #ui and the 76px value never applied live).
assert.equal(titleMeta.actorsVisible, true);
const attractBlur = Number(titleMeta.backdrop.match(/blur\((\d+)px\)/)?.[1] ?? 0);
console.log('attract-frost', JSON.stringify({ idleAtRead: titleMeta.idleAtRead, frost: titleMeta.backdrop }));
assert.ok(attractBlur >= 52, `attract frost too thin: ${attractBlur}px (idle ${titleMeta.idleAtRead})`);
assert.match(titleMeta.frostSheen, /radial-gradient/);
assert.match(titleMeta.frostGrain, /radial-gradient/);
await page.keyboard.press('a');
await page.waitForTimeout(220);
assert.equal(await page.evaluate(() => window.__dandan.debugState().screen), 'title');

// The low-power attract poster freezes the WebGL frame; the next tap must wake it.
await page.evaluate(() => window.__dandan.debugSettleTitle());
await page.waitForTimeout(450);
const idleMeta = await page.evaluate(() => ({
  titleIdle: window.__dandan.debugState().titleIdle,
  classed: document.documentElement.classList.contains('title-idle'),
  filter: getComputedStyle(document.getElementById('scene')).filter,
  backdrop: getComputedStyle(document.querySelector('.start-blur')).backdropFilter,
}));
assert.equal(idleMeta.titleIdle, true);
assert.equal(idleMeta.classed, true);
assert.match(idleMeta.filter, /blur/);
assert.equal(idleMeta.backdrop, 'none');
await shot('title-attract-idle');

await page.locator('#start-screen').click();
await page.waitForFunction(() => window.__dandan?.debugState().screen === 'lobby', { timeout: 20000 });
assert.equal(await page.evaluate(() => window.__dandan.debugState().titleIdle), false);
assert.equal(await page.evaluate(() => document.documentElement.classList.contains('title-idle')), false);
assert.equal(await page.evaluate(() => window.__dandan.debugState().lobby.actorsVisible), true);
await page.waitForTimeout(2400);
await shot('menu-start');
await log('start');

await page.locator('#menu-gear').click();
await page.waitForTimeout(420);
await shot('menu-settings-start');
console.log('startSettingsDom', await page.evaluate(() => {
  const settingsState = window.__dandan.debugState();
  return {
    gearHidden: document.getElementById('menu-gear')?.classList.contains('hidden'),
    settingsHidden: document.getElementById('settings-screen')?.classList.contains('hidden'),
    screen: settingsState.screen,
    started: settingsState.started,
  };
}));
await page.locator('#settings-close').click();
await page.waitForTimeout(320);

await page.mouse.click(215, 700);
await page.waitForTimeout(1100);
await shot('menu-lobby');
await log('lobby');
const lobbyDom = await page.evaluate(() => {
  const el = document.getElementById('lobby-screen');
  const home = document.getElementById('menu-home');
  return {
    hidden: el?.classList.contains('hidden'),
    gearHidden: document.getElementById('menu-gear')?.classList.contains('hidden'),
    selected: document.getElementById('lobby-name')?.textContent,
    homeLabel: home?.getAttribute('aria-label'),
    homeShown: Boolean(home?.offsetWidth),
  };
});
console.log('lobbyDom', lobbyDom);
assert.equal(lobbyDom.hidden, false);
assert.equal(lobbyDom.homeLabel, '返回标题页');
assert.equal(lobbyDom.homeShown, true);

// The lobby's home button is the only way back to the cover page. The return
// keeps the cast on stage behind the frosted cover; a fresh tap restores the
// lobby intact.
await page.locator('#menu-home').click();
await page.waitForFunction(() => window.__dandan?.debugState().screen === 'title', { timeout: 8000 });
await page.waitForTimeout(900);
const returned = await page.evaluate(() => ({
  screen: window.__dandan.debugState().screen,
  actorsVisible: window.__dandan.debugState().lobby.actorsVisible,
  startHidden: document.getElementById('start-screen')?.classList.contains('hidden'),
  railHidden: document.getElementById('utility-rail')?.classList.contains('hidden'),
}));
assert.equal(returned.actorsVisible, true);
assert.equal(returned.startHidden, false);
assert.equal(returned.railHidden, true);
await shot('title-return');
await page.locator('#start-screen').click();
await page.waitForFunction(() => window.__dandan?.debugState().screen === 'lobby', { timeout: 20000 });
assert.equal(await page.evaluate(() => window.__dandan.debugState().lobby.actorsVisible), true);
await page.waitForTimeout(1400);

await page.locator('#open-select').click();
await waitSeek();
await waitFrozen();
await shot('menu-select');
await log('select');
console.log('selectDom', await page.evaluate(() => {
  const el = document.getElementById('select-screen');
  return {
    hidden: el?.classList.contains('hidden'),
    role: document.getElementById('select-role')?.textContent,
    accessible: document.getElementById('select-accessible')?.textContent,
    // v0.15: the jump / roll numbers became two prop discs (name + kind).
    props: [...document.querySelectorAll('.ink-prop')].map((slot) => slot.innerText.replace(/\s+/g, ' ')),
    latin: document.getElementById('select-latin')?.textContent,
  };
}));

// `.seeking` is transient on software WebGL (frames can cross revealStart
// before Playwright polls); wait for the committed target instead.
const beforeNext = (await state()).character;
// Deterministic blend check: SwiftShader frames are far slower than the
// 0.56 s release, so wall-clock sampling can miss the whole crossfade.
await page.evaluate(() => window.__dandan.debugPause());
await page.evaluate(() => document.getElementById('arrow-next').click());
await page.evaluate(() => window.__dandan.debugStep(0.18));
const releaseMid = await state();
const outgoing = releaseMid.lobby.actors.find((actor) => actor.id === beforeNext);
assert.equal(outgoing.selected, false);
assert.equal(outgoing.release.releasing, true);
assert.ok(
  outgoing.release.progress > 0.1 && outgoing.release.progress < 0.6,
  `release midpoint off: ${outgoing.release.progress}`,
);
assert.notEqual(outgoing.release.roll, 0);
console.log('select-release-mid', JSON.stringify(outgoing.release));
await page.evaluate(() => window.__dandan.debugStep(0.6));
const releaseEnd = await state();
const outgoingEnd = releaseEnd.lobby.actors.find((actor) => actor.id === beforeNext);
assert.equal(outgoingEnd.release.releasing, false);
assert.equal(outgoingEnd.release.roll, 0);
await page.evaluate(() => window.__dandan.debugResume());
await page.waitForFunction(
  (prev) => window.__dandan.debugState().character !== prev,
  beforeNext,
  { timeout: 8000 },
);
await waitFrozen();
await shot('menu-select-2');
await log('select-next');
console.log('statDom', await page.evaluate(() => ({
  role: document.getElementById('select-role')?.textContent,
  accessible: document.getElementById('select-accessible')?.textContent,
  quip: document.getElementById('select-quip')?.textContent,
  latin: document.getElementById('select-latin')?.textContent,
  accent: getComputedStyle(document.getElementById('select-screen')).getPropertyValue('--char-accent'),
})));

await swipe(320, 460, 120, 460);
// v0.7 flights are short enough that the seek class can already be gone by
// the time a software-WebGL frame paints; wait for the target, then the land.
await page.waitForFunction(
  () => window.__dandan.debugState().character === 'lulu',
  { timeout: 8000 },
);
await waitFrozen();
console.log('after-swipe', await page.evaluate(() => window.__dandan.debugState().character));

// The gear intentionally hides on the select screen in the current UI, so
// settings are exercised from the lobby: back out, open settings, close, then
// re-enter the select screen for the run handoff.
await page.locator('#select-back').click();
await page.waitForTimeout(600);
console.log('back-to-lobby', await page.evaluate(() => ({
  lobbyHidden: document.getElementById('lobby-screen')?.classList.contains('hidden'),
  selectHidden: document.getElementById('select-screen')?.classList.contains('hidden'),
})));

// The crest belongs to the runner: the arrow landed on 特特 and the swipe
// moved to the actor on its left (鲁鲁), so the lobby headline must rewrite
// itself before it is shown again.
const crest = await page.evaluate(() => {
  const cn = document.getElementById('lobby-title-cn');
  const en = document.getElementById('lobby-title-en');
  const tag = document.getElementById('lobby-title');
  // v0.15.0: the rim lives on each glyph span (shared .wordmark-cn rule),
  // not on the container as the v0.14 `.lobby-top .title-cn` rule did.
  const glyph = cn?.querySelector('span');
  return {
    text: cn?.textContent.trim(),
    glyphs: [...(cn?.querySelectorAll('span') ?? [])].map((span) => span.dataset.ch),
    latin: en?.textContent.trim(),
    aria: tag?.getAttribute('aria-label'),
    font: cn ? getComputedStyle(cn).fontFamily : '',
    stroke: glyph ? parseFloat(getComputedStyle(glyph).webkitTextStrokeWidth) : 0,
    strokeColor: glyph ? getComputedStyle(glyph).webkitTextStrokeColor : '',
    plateA: cn ? getComputedStyle(cn).getPropertyValue('--wm-plate-a').trim() : '',
    plateB: cn ? getComputedStyle(cn).getPropertyValue('--wm-plate-b').trim() : '',
  };
});
assert.equal(crest.text, '鲁鲁快跑');
assert.deepEqual(crest.glyphs, ['鲁', '鲁', '快', '跑']);
assert.equal(crest.latin, 'LULURUN');
assert.equal(crest.aria, '鲁鲁快跑 LULU RUN');
assert.match(crest.font, /KN Bobohei/);
assert.ok(crest.stroke >= 6, `lobby rim too thin: ${crest.stroke}`);
assert.equal(crest.strokeColor, 'rgb(21, 18, 28)');
assert.equal(crest.plateA.toLowerCase(), '#ffd34e');
assert.equal(crest.plateB.toLowerCase(), '#e62d3f');
console.log('crestDom', crest);
await page.locator('#menu-gear').click();
await page.waitForTimeout(420);
await shot('menu-settings');
console.log('settingsDom', await page.evaluate(() => ({
  hidden: document.getElementById('settings-screen')?.classList.contains('hidden'),
  active: [...document.querySelectorAll('.ink-seg button.on')].map((button) => button.textContent),
})));

await page.locator('#settings-close').click();
await page.waitForTimeout(320);
await page.locator('#open-select').click();
await waitSeek();
await waitFrozen();
await page.locator('#select-run').click();
await page.waitForTimeout(120);
console.log('cutsceneDom', await page.evaluate(() => {
  const el = document.getElementById('cutscene');
  return { cls: el?.className, opacity: el ? getComputedStyle(el).opacity : null, opening: window.__dandan.debugState().opening };
}));
// The v0.5 opening is a ~5 s directed sequence (blackout, overview, reaction,
// burst, glass bay, approach); gameplay only starts when the director hands
// off. Wait for that hand-off instead of a fixed delay.
await page.waitForFunction(() => window.__dandan.debugState().screen === 'run', null, { timeout: 120000 });
await page.waitForTimeout(600);
await shot('menu-run');
await log('run');
console.log('runDom', await page.evaluate(() => {
  const hud = document.getElementById('hud');
  return {
    hudHidden: hud?.classList.contains('hidden'),
    distance: document.getElementById('hud-distance')?.textContent,
    runner: document.getElementById('hud-runner')?.textContent,
    score: document.getElementById('hud-score')?.textContent,
  };
}));

await page.evaluate(() => window.__dandan.session.gameOver());
await page.waitForFunction(() => !document.getElementById('gameover')?.classList.contains('hidden'), { timeout: 5000 });
await page.waitForTimeout(900);
await shot('menu-gameover');
console.log('gameoverDom', await page.evaluate(() => {
  const el = document.getElementById('gameover');
  const card = el?.querySelector('.gameover-card');
  return {
    hidden: el?.classList.contains('hidden'),
    shown: el?.classList.contains('shown'),
    opacity: el ? getComputedStyle(el).opacity : null,
    cardOpacity: card ? getComputedStyle(card).opacity : null,
    text: el?.innerText.replace(/\s+/g, ' ').slice(0, 80),
  };
}));
await page.locator('#to-lobby').click();
await page.waitForFunction(() => window.__dandan.debugState().screen === 'lobby', { timeout: 10000 });
await page.waitForTimeout(900);
await shot('menu-return-lobby');
await log('return-lobby');
console.log('returnDom', await page.evaluate(() => ({
  lobbyHidden: document.getElementById('lobby-screen')?.classList.contains('hidden'),
  gameoverHidden: document.getElementById('gameover')?.classList.contains('hidden'),
  hudHidden: document.getElementById('hud')?.classList.contains('hidden'),
  selected: document.getElementById('lobby-name')?.textContent,
})));

// A rapid double tap must not retarget the current Bézier flight: the first
// direction lands, the second is held in a one-slot buffer for that landing.
await page.locator('#open-select').click();
await waitSeek();
await waitFrozen();
const beforeQueue = await page.evaluate(() => window.__dandan.debugState());
await page.evaluate(() => {
  document.getElementById('arrow-next').click();
  document.getElementById('arrow-next').click();
});
const duringQueue = await page.evaluate(() => window.__dandan.debugState());
assert.equal(duringQueue.select.inputLocked, true);
assert.equal(duringQueue.select.queuedShift, 1);
assert.equal(duringQueue.select.flying, true);
assert.notEqual(duringQueue.character, beforeQueue.character);
await page.waitForFunction(
  () => {
    const s = window.__dandan.debugState();
    return s.select.frozenShown && !s.select.inputLocked && s.select.queuedShift === 0;
  },
  { timeout: 20000 },
);
await page.waitForTimeout(900);
const afterQueue = await page.evaluate(() => window.__dandan.debugState());
assert.equal(afterQueue.select.inputLocked, false);
assert.equal(afterQueue.select.queuedShift, 0);
assert.notEqual(afterQueue.character, duringQueue.character);
console.log('queueDom', {
  before: beforeQueue.character,
  during: duringQueue.character,
  after: afterQueue.character,
  locked: duringQueue.select.inputLocked,
  queued: duringQueue.select.queuedShift,
});
await page.locator('#select-back').click();
await page.waitForTimeout(600);

await page.locator('#menu-gear').click();
await page.waitForTimeout(320);
await page.locator('#quality-group button[data-value="standard"]').click();
await page.locator('#motion-group button[data-value="reduced"]').click();
await page.waitForTimeout(250);
const storedSettings = await page.evaluate(() => localStorage.getItem('dandan_ui_settings_v1'));
await page.reload({ waitUntil: 'networkidle', timeout: 180000 });
await page.waitForFunction(() => window.__dandan?.debugState().ready, { timeout: 180000 });
await page.waitForTimeout(700);
await page.mouse.click(215, 700);
await page.waitForFunction(() => window.__dandan?.debugState().screen === 'lobby', { timeout: 20000 });
await page.waitForTimeout(1100);
await page.locator('#menu-gear').click();
await page.waitForTimeout(320);
console.log('settingsPersist', await page.evaluate((stored) => ({
  stored,
  active: [...document.querySelectorAll('.ink-seg button.on')].map((button) => button.textContent),
  reduced: document.documentElement.classList.contains('reduce-motion'),
  pixelRatio: window.__dandan.renderer.getPixelRatio(),
}), storedSettings));

console.log('logs', logs.slice(-20).join('\n'));
await browser.close();

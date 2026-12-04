import '../style.css';
import '../ui/menu.css';
import '../ui/ink.css';
import '../ui/menu-pop.css';
import './ui-preview.css';
import { CHARACTERS } from '../config/characters';
import { Hud } from '../ui/hud';
import { MenuUi, type UiSettings } from '../ui/menu';
import type { GameSession } from '../game/session';
import '../ui/run-gadgets.css';
import '../ui/pop-hud.css';
import '../ui/hud-street-board.css';
import '../ui/comic-panel-theme.css';
import '../ui/layout-polish.css';

type UiScreen = 'title' | 'lobby' | 'select' | 'run' | 'gameover';
type PauseState = 'running' | 'paused' | 'countdown';

interface MockSession {
  score: number;
  coins: number;
  distance: number;
  bestScore: number;
  hasStarted: boolean;
  isGameOver: boolean;
}

const UI_VERSION = 'v0.15.4 · PERSONA HUD';
const DEMO_BEST = 1286;
const RUN_SECONDS = 18;
const COIN_SECONDS = 2.4;
const RUN_SPEED = 14.2;

const host = document.getElementById('app');
if (!host) throw new Error('Missing #app');

const stage = document.createElement('div');
stage.id = 'ui-preview-stage';
stage.dataset.mode = 'title';
stage.innerHTML = `
  <div class="ui-stage-ceiling"></div>
  <div class="ui-stage-wall"></div>
  <div class="ui-stage-floor"><i></i></div>
  <div class="ui-stage-spot"></div>
  <div class="ui-stage-disc"></div>
  <div class="ui-stage-beam one"></div>
  <div class="ui-stage-beam two"></div>
  <div class="ui-stage-watermark" aria-hidden="true"></div>
  <div class="ui-stage-crate left" aria-hidden="true"><span>CARGO · 07</span></div>
  <div class="ui-stage-crate right" aria-hidden="true"><span>FRAGILE</span></div>
  <div class="ui-stage-conveyor" aria-hidden="true"><i></i><i></i><i></i></div>
  <div class="ui-stage-speed" aria-hidden="true"></div>
  <div class="ui-stage-vignette"></div>
`;
host.appendChild(stage);

const hud = new Hud(host);
const menu = new MenuUi(host);

const versionLabel = host.querySelector<HTMLElement>('.menu-root .settings-note b');
if (versionLabel) versionLabel.textContent = UI_VERSION;

const session: MockSession = {
  score: 0,
  coins: 0,
  distance: 0,
  bestScore: DEMO_BEST,
  hasStarted: false,
  isGameOver: false,
};

const asSession = (): GameSession => session as unknown as GameSession;

let screen: UiScreen = 'title';
let ready = false;
let selected = 0;
let runElapsed = 0;
let coinClock = 0;
let lastFrame = performance.now();
let cutsceneToken = 0;
let pauseState: PauseState = 'running';
let resumeRemaining = 0;

function clearPause(): void {
  pauseState = 'running';
  resumeRemaining = 0;
  hud.hidePause();
}

function pauseRun(): void {
  if (screen !== 'run' || !session.hasStarted || session.isGameOver) return;
  if (pauseState === 'paused') return;
  pauseState = 'paused';
  resumeRemaining = 0;
  hud.showPause(false);
}

function resumeRun(): void {
  if (pauseState !== 'paused') return;
  pauseState = 'countdown';
  resumeRemaining = 3;
  hud.showResumeCountdown(resumeRemaining);
}

function resetSession(): void {
  clearPause();
  session.score = 0;
  session.coins = 0;
  session.distance = 0;
  session.hasStarted = false;
  session.isGameOver = false;
}

function setStage(mode: UiScreen, characterIndex = selected): void {
  const character = CHARACTERS[characterIndex] ?? CHARACTERS[0];
  stage.dataset.mode = mode;
  stage.style.setProperty('--stage-accent', hexColor(character.palette.accent));
  stage.style.setProperty('--stage-body', hexColor(character.palette.body));
  const watermark = stage.querySelector<HTMLElement>('.ui-stage-watermark');
  if (!watermark) return;
  watermark.textContent =
    mode === 'select' ? character.latin
      : mode === 'gameover' ? 'RUN ENDED'
        : mode === 'run' ? 'RUN'
          : 'DANDAN RUN';
}

function hexColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function applySettings(settings: UiSettings): void {
  document.documentElement.classList.toggle('reduce-motion', settings.motion === 'reduced');
  document.documentElement.dataset.sound = settings.sound;
  stage.dataset.motion = settings.motion;
  stage.dataset.quality = settings.quality;
}

function goTitle(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideGameOver();
  hud.hideRunHud();
  hud.reset();
  resetSession();
  screen = 'title';
  menu.hideAll();
  hud.showStart();
  setStage('title');
}

function enterLobby(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideGameOver();
  hud.hideRunHud();
  hud.hideStart();
  hud.reset();
  resetSession();
  screen = 'lobby';
  menu.showLobby();
  selected = menu.selectedIndex;
  setStage('lobby', selected);
}

function enterSelect(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideGameOver();
  hud.hideRunHud();
  hud.hideStart();
  screen = 'select';
  menu.showSelect();
  // No 3D camera flies here: the pure-UI sample jumps to the landed state.
  menu.revealSelectInfo();
  menu.freezeSelect();
  selected = menu.selectedIndex;
  setStage('select', selected);
}

function startRun(immediate = false): void {
  if (!ready) return;
  selected = menu.selectedIndex;
  cutsceneToken += 1;
  const token = cutsceneToken;
  resetSession();
  menu.hideAll();
  hud.hideStart();
  hud.hideRunHud();
  hud.hideGameOver();
  hud.reset();
  hud.setRunnerName(CHARACTERS[selected].name, CHARACTERS[selected].id);
  screen = 'run';
  runElapsed = 0;
  coinClock = 0;
  setStage('run', selected);
  if (immediate) {
    hud.endCutscene();
    hud.showRunHud();
    session.hasStarted = true;
    return;
  }
  hud.beginCutscene();
  window.setTimeout(() => {
    if (token !== cutsceneToken || screen !== 'run') return;
    hud.endCutscene();
    hud.showRunHud();
    session.hasStarted = true;
  }, 1050);
}

function endRun(): void {
  if (screen !== 'run') return;
  if (!session.hasStarted) return;
  clearPause();
  session.hasStarted = false;
  session.isGameOver = true;
  session.bestScore = Math.max(session.bestScore, Math.floor(session.score));
  cutsceneToken += 1;
  hud.endCutscene();
  hud.showGameOver(asSession());
  screen = 'gameover';
  setStage('gameover', selected);
}

function retryRun(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideGameOver();
  hud.reset();
  resetSession();
  menu.hideAll();
  hud.hideStart();
  hud.setRunnerName(CHARACTERS[selected].name, CHARACTERS[selected].id);
  screen = 'run';
  runElapsed = 0;
  coinClock = 0;
  setStage('run', selected);
  hud.showRunHud();
  session.hasStarted = true;
}

function returnToLobby(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideGameOver();
  hud.hideRunHud();
  hud.hideStart();
  hud.reset();
  resetSession();
  screen = 'lobby';
  menu.showLobby();
  selected = menu.selectedIndex;
  setStage('lobby', selected);
}

function showGameoverPreview(): void {
  cutsceneToken += 1;
  hud.endCutscene();
  hud.hideStart();
  hud.hideRunHud();
  hud.reset();
  menu.hideAll();
  session.hasStarted = false;
  session.isGameOver = true;
  session.score = 842;
  session.distance = 632;
  session.coins = 21;
  session.bestScore = Math.max(session.bestScore, 842);
  hud.setRunnerName(CHARACTERS[selected].name, CHARACTERS[selected].id);
  screen = 'gameover';
  setStage('gameover', selected);
  hud.showGameOver(asSession());
}

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  if (screen === 'run' && session.hasStarted && !session.isGameOver) {
    if (pauseState === 'countdown') {
      resumeRemaining = Math.max(0, resumeRemaining - dt);
      hud.updateResumeCountdown(resumeRemaining);
      if (resumeRemaining <= 0) {
        pauseState = 'running';
        hud.hidePause();
      }
    } else if (pauseState === 'running') {
      runElapsed += dt;
      coinClock += dt;
      session.distance += dt * RUN_SPEED;
      if (coinClock >= COIN_SECONDS) {
        coinClock -= COIN_SECONDS;
        session.coins += 1;
      }
      session.score = Math.floor(session.distance) + session.coins * 10;
      if (runElapsed >= RUN_SECONDS) {
        endRun();
      } else {
        hud.update(asSession(), dt);
      }
    }
  }
  requestAnimationFrame(frame);
}

hud.onStart = () => enterLobby();
hud.onRestart = () => retryRun();
hud.onLobby = () => returnToLobby();
hud.onPause = () => pauseRun();
hud.onResume = () => resumeRun();
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' && event.key.toLowerCase() !== 'p') return;
  if (screen !== 'run' || !session.hasStarted || session.isGameOver) return;
  event.preventDefault();
  if (pauseState === 'paused') resumeRun();
  else pauseRun();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun();
});
menu.onRun = () => startRun();
menu.onSelect = () => enterSelect();
menu.onBack = () => enterLobby();
menu.onTitle = () => goTitle();
menu.onCharacterChange = (index) => {
  selected = index;
  if (screen === 'select') {
    setStage('select', index);
    menu.revealSelectInfo();
    menu.freezeSelect();
  }
};
menu.onSettingsChange = (settings) => applySettings(settings);
applySettings(menu.getSettings());

window.__dandanUi = {
  getState: () => ({
    screen,
    ready,
    started: session.hasStarted,
    gameOver: session.isGameOver,
    character: CHARACTERS[menu.selectedIndex].id,
    characterIndex: menu.selectedIndex,
    score: Math.floor(session.score),
    coins: session.coins,
    distance: Math.floor(session.distance),
    pause: { state: pauseState, countdown: +resumeRemaining.toFixed(3) },
    settings: menu.getSettings(),
    canvas: Boolean(document.querySelector('canvas')),
  }),
  goto: (target: UiScreen) => {
    if (!ready) return;
    if (target === 'title') goTitle();
    else if (target === 'lobby') returnToLobby();
    else if (target === 'select') enterSelect();
    else if (target === 'run') startRun();
    else if (target === 'gameover') showGameoverPreview();
  },
  endRun: () => endRun(),
};

requestAnimationFrame(frame);

hud.setProgress(0.2, '装载 UI 组件…');
window.setTimeout(() => hud.setProgress(0.68, '校准版式与动效…'), 240);
window.setTimeout(() => {
  ready = true;
  hud.setProgress(1, '准备就绪');
  hud.hideLoading();
  // Match the migrated game's direct lobby entry; title remains an explicit sample.
  returnToLobby();
  const requested = new URLSearchParams(location.search).get('screen');
  if (requested === 'title') goTitle();
  else if (requested === 'lobby') returnToLobby();
  else if (requested === 'select') enterSelect();
  else if (requested === 'run') startRun();
  else if (requested === 'gameover') showGameoverPreview();
}, 620);

declare global {
  interface Window {
    __dandanUi: {
      getState: () => {
        screen: UiScreen;
        ready: boolean;
        started: boolean;
        gameOver: boolean;
        character: string;
        characterIndex: number;
        score: number;
        coins: number;
        distance: number;
        pause: { state: PauseState; countdown: number };
        settings: UiSettings;
        canvas: boolean;
      };
      goto: (target: UiScreen) => void;
      endRun: () => void;
    };
  }
}

import '../ui/pop-hud.css';
import '../ui/hud-street-board.css';
import '../ui/comic-panel-theme.css';

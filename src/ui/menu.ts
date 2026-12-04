import { titleChaseArt } from './title-pop';
import { CHARACTERS, characterIndexById, clampCharacterIndex } from '../config/characters';
import { NATIVE_MENU } from '../config/menu';
import { BADGE_STYLE, CHARACTER_PROPS, ELEMENT_LABELS, ELEMENT_PALETTES, type CharacterProp } from '../config/lobby-fx';
import { attachSpringPress } from './spring-press';
import { ICON, InkCursor, attachInkBursts, inkSplat } from './ink-art';
import { GlyphTurntables, type BadgeView, type PropTurntables } from './prop-turntables';
import {
  DEFAULT_LOBBY_BGM,
  DEFAULT_RUN_BGM,
  LOBBY_BGM_OPTIONS,
  RUN_BGM_OPTIONS,
  isValidLobbyBgm,
  isValidRunBgm,
  type LobbyBgmId,
  type RunBgmId,
} from '../audio/game-audio';

export type QualitySetting = 'standard' | 'high';
export type MotionSetting = 'full' | 'reduced';
export type SoundSetting = 'on' | 'off';

export interface UiSettings {
  quality: QualitySetting;
  motion: MotionSetting;
  /** Master audio gate. */
  sound: SoundSetting;
  /** Background music volume (0..1). */
  bgmVolume: number;
  /** Sound effects volume (0..1). */
  sfxVolume: number;
  /** Active in-run dynamic multi-layer BGM track. */
  runBgmId: RunBgmId;
  /** Active lobby idle BGM track. */
  lobbyBgmId: LobbyBgmId;
}

const SETTINGS_KEY = 'dandan_ui_settings_v1';
const SELECTION_KEY = 'dandan_selected_character';
export const UI_BUILD_LABEL = 'v0.15.4 · THREE r186';

/**
 * The lobby trio is staged 鲁鲁 / 氮氮 / 特特 from screen-left to screen-right
 * (native actor z: -1.34 / 0.25 / 1.78), which is not the CHARACTERS array
 * order. Arrow keys, the arrow buttons, the roster chips and swipe all travel
 * this ring so the input always lands on the actor standing in that direction.
 */
const SCREEN_ORDER = NATIVE_MENU.actorVisualOrder.map((id) => characterIndexById(id));

/**
 * Lobby tip strip (INKWAVE bottom ticker), also shown on the boot screen.
 * Facts only, from the frozen rules.
 */
export const TIPS = [
  '上滑跳跃，腾空时再上滑就是二段跳',
  '下滑翻滚，可以从低矮障碍下面钻过去',
  '左右滑动换道，金币串通常排在空车道上',
  '切到后台会自动暂停，回来点继续即可',
];

function hexColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function clampUnit(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function loadSettings(): UiSettings {
  const fallback: UiSettings = {
    quality: 'high',
    motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full',
    sound: 'on',
    bgmVolume: 0.75,
    sfxVolume: 0.90,
    runBgmId: DEFAULT_RUN_BGM,
    lobbyBgmId: DEFAULT_LOBBY_BGM,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      quality: parsed.quality === 'standard' ? 'standard' : 'high',
      motion: parsed.motion === 'reduced' ? 'reduced' : 'full',
      sound: parsed.sound === 'off' ? 'off' : 'on',
      bgmVolume: clampUnit(parsed.bgmVolume, fallback.bgmVolume),
      sfxVolume: clampUnit(parsed.sfxVolume, fallback.sfxVolume),
      runBgmId: isValidRunBgm(parsed.runBgmId) ? parsed.runBgmId : fallback.runBgmId,
      lobbyBgmId: isValidLobbyBgm(parsed.lobbyBgmId) ? parsed.lobbyBgmId : fallback.lobbyBgmId,
    };
  } catch {
    return fallback;
  }
}

function loadSelection(): number {
  try {
    const raw = Number(localStorage.getItem(SELECTION_KEY));
    return Number.isFinite(raw) ? clampCharacterIndex(raw) : 0;
  } catch {
    return 0;
  }
}

const glyphSpans = (text: string): string =>
  [...text].map((glyph, index) => `<span data-ch="${glyph}" style="--i:${index}">${glyph}</span>`).join('');

export class MenuUi {
  private readonly root: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly gear: HTMLElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly lobby: HTMLElement;
  private readonly select: HTMLElement;
  private readonly selectLiveLabel: HTMLElement;
  private selectFrozen = false;
  private readonly settingsScreen: HTMLElement;
  private readonly lobbyName: HTMLElement;
  private readonly lobbyLatin: HTMLElement;
  private readonly lobbySwatch: HTMLElement;
  private readonly lobbyGlyph: HTMLElement;
  private readonly lobbyTitle: HTMLElement;
  private readonly lobbyTitleCn: HTMLElement;
  private readonly lobbyTitleEn: HTMLElement;
  private readonly lobbyTip: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly latinEl: HTMLElement;
  private readonly taglineEl: HTMLElement;
  private readonly quipEl: HTMLElement;
  private readonly roleEl: HTMLElement;
  private readonly indexEl: HTMLElement;
  private readonly dotsEl: HTMLElement;
  /** v0.15 prop discs (left, right) and their turntables; they replaced the jump / roll numbers. */
  private readonly propButtons: HTMLButtonElement[];
  private readonly propViews: BadgeView[];
  private readonly propSheet: HTMLElement;
  private readonly propSheetView: BadgeView;
  /** Injected by the game (WebGL turntables); the pure-UI page keeps the glyph stand-in. */
  private readonly badges: PropTurntables;
  private propSheetOpen = false;
  private propSheetReturnFocus: HTMLElement | null = null;
  private propSheetCloseTimer = 0;
  private readonly cursor: InkCursor;
  private readonly settingsState: UiSettings;
  private selected = loadSelection();
  private visible: 'lobby' | 'select' | null = null;
  private settingsOpen = false;
  private settingsReturnFocus: HTMLElement | null = null;
  private settingsCloseTimer = 0;
  private selectExitTimer = 0;
  private tipTimer = 0;
  private tipIndex = 0;
  private backPending = false;
  /** One queued direction; a fresh flight starts only after the lens lands. */
  private selectInputLocked = false;
  private queuedShift = 0;
  private readonly uiAnimations = new Set<Animation>();
  private swipeStartX = 0;
  private swipeStartY = 0;
  private swiping = false;

  onRun: (() => void) | null = null;
  onSelect: (() => void) | null = null;
  onBack: (() => void) | null = null;
  /** Return to the attract title page (cast stays behind the frosted glass). */
  onTitle: (() => void) | null = null;
  onCharacterChange: ((index: number) => void) | null = null;
  onSettingsChange: ((settings: UiSettings) => void) | null = null;
  onAudioPreview: ((kind: 'lobby' | 'run', id: LobbyBgmId | RunBgmId) => void) | null = null;
  onAudioPreviewStop: (() => void) | null = null;
  onUiSfx: ((kind: 'click' | 'back') => void) | null = null;
  private activeAudition: string | null = null;

  constructor(host: HTMLElement, options: { turntables?: PropTurntables } = {}) {
    this.badges = options.turntables ?? new GlyphTurntables();
    this.settingsState = loadSettings();
    this.root = document.createElement('div');
    this.root.className = 'menu-root ink-ui';
    this.root.innerHTML = `
      <div id="utility-rail" class="ink-rail hidden">
        <button id="menu-home" class="ink-icon-btn" type="button" aria-label="返回标题页" title="返回标题页">${ICON.home}</button>
        <button id="menu-sound" class="ink-icon-btn ink-sound" type="button" aria-label="关闭声音" aria-pressed="true">${ICON.soundOn}${ICON.soundOff}</button>
        <button id="menu-gear" class="ink-icon-btn" type="button" aria-label="打开设置" title="设置" aria-haspopup="dialog" aria-controls="settings-screen" aria-expanded="false">${ICON.gear}</button>
      </div>

      <section id="lobby-screen" class="overlay menu-screen ink-screen ink-lobby hidden" aria-label="主界面">
        <div class="ink-scrim ink-scrim--lobby" aria-hidden="true"></div>
        <header class="ink-lobby-head ink-in" style="--i:0">
          <div class="ink-logo ink-logo--lobby" id="lobby-title" aria-label="氮氮快跑 DANDAN RUN">
            <div class="title-mark">
              ${titleChaseArt('lobby')}
              <div class="title-cn wordmark-cn ink-wordmark" id="lobby-title-cn" data-text="氮氮快跑" aria-hidden="true">${glyphSpans('氮氮快跑')}</div>
            </div>
            <div class="ink-subchip" id="lobby-title-en" aria-hidden="true"><span>DANDAN</span><i>RUN</i></div>
          </div>
        </header>
        <div class="ink-lobby-dock">
          <button id="lobby-run" class="ink-btn ink-btn--primary ink-btn--xl ink-in" style="--i:1;--tilt:-1.6deg" type="button">
            <span class="ink-btn__blob" aria-hidden="true"></span>
            <span class="ink-btn__icon" aria-hidden="true">${ICON.run}</span>
            <span class="ink-btn__text">
              <strong class="ink-btn__label">开跑</strong>
              <span class="ink-btn__sub">无限走廊 · 跑得越远分越高</span>
            </span>
            <kbd class="ink-key ink-kbm" aria-hidden="true">Enter</kbd>
            <span class="ink-btn__go ink-touch" aria-hidden="true">${ICON.go}</span>
          </button>
          <button id="open-select" class="ink-btn ink-btn--panel ink-in" style="--i:2;--tilt:1deg" type="button">
            <span class="ink-btn__blob" aria-hidden="true"></span>
            <span class="ink-avatar" id="lobby-swatch" aria-hidden="true"><b id="lobby-avatar-glyph">氮</b></span>
            <span class="ink-btn__text">
              <strong class="ink-btn__label">选择角色</strong>
              <span class="ink-btn__sub">当前跑者 · <b id="lobby-name">氮氮</b> <i id="lobby-latin">DANDAN</i></span>
            </span>
            <span class="ink-btn__go" aria-hidden="true">${ICON.next}</span>
          </button>
          <div class="ink-tip ink-in" style="--i:3" role="note">
            <b class="ink-tip__badge">TIP</b>
            <span class="ink-tip__text" id="lobby-tip">${TIPS[0]}</span>
          </div>
        </div>
      </section>

      <section id="select-screen" class="overlay menu-screen ink-screen ink-select hidden" aria-label="角色选择">
        <div class="ink-scrim ink-scrim--select" aria-hidden="true"></div>
        <header class="ink-select-head">
          <button id="select-back" class="ink-back" type="button" aria-label="返回大厅">
            <span class="ink-back__arrow" aria-hidden="true">${ICON.back}</span>
            <span class="ink-back__label">大厅</span>
            <kbd class="ink-key ink-kbm" aria-hidden="true">Esc</kbd>
          </button>
          <div class="ink-head-title" aria-hidden="true">
            ${inkSplat('head', 0x2cd)}
            <b>选择角色</b>
            <i>ROSTER</i>
          </div>
          <div class="ink-counter" aria-hidden="true"><b id="select-index">01</b><span>/03</span></div>
        </header>

        <span class="sr-only" id="select-live-label" role="status" aria-live="polite">队友还在扔</span>
        <h2 class="sr-only" id="select-accessible">氮氮</h2>

        <button id="arrow-prev" class="ink-arrow prev" type="button" aria-label="上一位角色">
          ${ICON.back}<kbd class="ink-key ink-kbm" aria-hidden="true">←</kbd>
        </button>
        <button id="arrow-next" class="ink-arrow next" type="button" aria-label="下一位角色">
          ${ICON.next}<kbd class="ink-key ink-kbm" aria-hidden="true">→</kbd>
        </button>

        ${[0, 1].map((slot) => `
        <button class="ink-prop ink-prop--${slot ? 'right' : 'left'}" id="prop-${slot ? 'right' : 'left'}" data-slot="${slot}" type="button" aria-haspopup="dialog" aria-controls="prop-sheet">
          <span class="ink-prop__ring" aria-hidden="true"></span>
          <b class="ink-prop__glyph" aria-hidden="true"></b>
          <span class="ink-prop__meta" aria-hidden="true">
            <b class="ink-prop__name"></b>
            <i class="ink-prop__kind"></i>
          </span>
        </button>`).join('')}

        <div class="ink-card ink-select-card">
          <div class="ink-select-name">
            <b class="ink-select-cn" id="select-role" aria-hidden="true">氮氮</b>
            <span class="ink-select-latin" id="select-latin" aria-hidden="true"></span>
          </div>
          <p class="ink-select-quip" id="select-quip"></p>
          <p class="ink-select-tagline" id="select-tagline"></p>
          <div class="ink-roster" id="select-dots" role="group" aria-label="切换角色"></div>
        </div>

        <button id="select-run" class="ink-btn ink-btn--primary ink-btn--xl ink-select-run" style="--tilt:-1deg" type="button">
          <span class="ink-btn__blob" aria-hidden="true"></span>
          <span class="ink-btn__icon" aria-hidden="true">${ICON.run}</span>
          <span class="ink-btn__text">
            <strong class="ink-btn__label">就你了，开跑</strong>
            <span class="ink-btn__sub">点两侧道具，看技能详情</span>
          </span>
          <kbd class="ink-key ink-kbm" aria-hidden="true">Enter</kbd>
          <span class="ink-btn__go ink-touch" aria-hidden="true">${ICON.go}</span>
        </button>
      </section>

      <section id="settings-screen" class="overlay ink-modal hidden" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabindex="-1">
        <div class="ink-card ink-settings">
          <header class="ink-settings-head">
            ${inkSplat('head', 0x3ef)}
            <h2 id="settings-title">设置</h2>
            <i aria-hidden="true">SETTINGS</i>
          </header>
          <div class="ink-row">
            <div class="ink-row__copy"><b>画面质量</b><span>高清更细腻，流畅更省电</span></div>
            <div class="ink-seg" id="quality-group" role="group" aria-label="画面质量">
              <i class="ink-seg__thumb" aria-hidden="true"></i>
              <button type="button" data-value="standard">流畅</button>
              <button type="button" data-value="high">高清</button>
            </div>
          </div>
          <div class="ink-row">
            <div class="ink-row__copy"><b>动态效果</b><span>减弱镜头推拉与弹簧动画</span></div>
            <div class="ink-seg" id="motion-group" role="group" aria-label="动态效果">
              <i class="ink-seg__thumb" aria-hidden="true"></i>
              <button type="button" data-value="full">标准</button>
              <button type="button" data-value="reduced">减弱</button>
            </div>
          </div>
          <div class="ink-audio-block">
            <div class="ink-slider-row">
              <b>音乐音量</b>
              <input id="bgm-volume" class="ink-slider" type="range" min="0" max="100" step="1" value="75" aria-label="音乐音量" />
              <span id="bgm-volume-val" class="ink-slider-val">75%</span>
            </div>
            <div class="ink-slider-row">
              <b>音效音量</b>
              <input id="sfx-volume" class="ink-slider" type="range" min="0" max="100" step="1" value="90" aria-label="音效音量" />
              <span id="sfx-volume-val" class="ink-slider-val">90%</span>
            </div>
          </div>
          <div class="ink-audio-block">
            <div class="ink-tracks-head">
              <b>局内音乐（点击试听）</b>
              <span>3 套多轨动态编曲</span>
            </div>
            <div class="ink-tracks ink-tracks--3" id="run-bgm-group" role="group" aria-label="局内音乐选择">
              ${RUN_BGM_OPTIONS.map(
                (t) => `<button type="button" class="ink-track-btn" data-track="${t.id}"><strong>${t.name}</strong><small>${t.tag}</small></button>`,
              ).join('')}
            </div>
          </div>
          <div class="ink-audio-block">
            <div class="ink-tracks-head">
              <b>大厅待机曲（点击试听）</b>
              <span>2 种候场氛围</span>
            </div>
            <div class="ink-tracks ink-tracks--2" id="lobby-bgm-group" role="group" aria-label="大厅待机曲选择">
              ${LOBBY_BGM_OPTIONS.map(
                (t) => `<button type="button" class="ink-track-btn" data-track="${t.id}"><strong>${t.name}</strong><small>${t.tag}</small></button>`,
              ).join('')}
            </div>
          </div>
          <div class="settings-note ink-settings-note"><span>设置会自动保存在当前设备</span><b>${UI_BUILD_LABEL}</b></div>
          <button id="settings-close" class="ink-btn ink-btn--primary ink-btn--wide" type="button">
            <span class="ink-btn__blob" aria-hidden="true"></span>
            <strong class="ink-btn__label">完成</strong>
            <kbd class="ink-key ink-kbm" aria-hidden="true">Esc</kbd>
          </button>
        </div>
      </section>

      <section id="prop-sheet" class="overlay ink-modal ink-prop-modal hidden" role="dialog" aria-modal="true" aria-labelledby="prop-sheet-title" aria-describedby="prop-sheet-summary" tabindex="-1">
        <div class="ink-card ink-prop-sheet">
          <header class="ink-prop-sheet__head">
            ${inkSplat('head', 0x4b1)}
            <h2 id="prop-sheet-title">道具</h2>
            <i id="prop-sheet-latin" aria-hidden="true"></i>
          </header>
          <div class="ink-prop-sheet__stage" aria-hidden="true">
            <span class="ink-prop-sheet__ring"></span>
            <b class="ink-prop-sheet__glyph" id="prop-sheet-glyph"></b>
          </div>
          <div class="ink-prop-sheet__chips" id="prop-sheet-chips"></div>
          <p class="ink-prop-sheet__summary" id="prop-sheet-summary"></p>
          <ul class="ink-prop-sheet__details" id="prop-sheet-details"></ul>
          <p class="ink-prop-sheet__note" id="prop-sheet-note"></p>
          <!-- v0.15 user brief: no "知道了" CTA; a white ink-outlined round X in the top-right corner closes the sheet. -->
          <button id="prop-sheet-close" class="ink-close" type="button" aria-label="关闭" title="关闭（Esc）">${ICON.close}</button>
        </div>
      </section>
    `;
    host.appendChild(this.root);

    const pick = <T extends HTMLElement>(selector: string): T => {
      const element = this.root.querySelector<T>(selector);
      if (!element) throw new Error(`Missing menu element ${selector}`);
      return element;
    };
    this.rail = pick('#utility-rail');
    this.gear = pick('#menu-gear');
    this.soundBtn = pick<HTMLButtonElement>('#menu-sound');
    this.lobby = pick('#lobby-screen');
    this.select = pick('#select-screen');
    this.selectLiveLabel = pick('#select-live-label');
    this.settingsScreen = pick('#settings-screen');
    this.lobbyName = pick('#lobby-name');
    this.lobbyLatin = pick('#lobby-latin');
    this.lobbySwatch = pick('#lobby-swatch');
    this.lobbyGlyph = pick('#lobby-avatar-glyph');
    this.lobbyTitle = pick('#lobby-title');
    this.lobbyTitleCn = pick('#lobby-title-cn');
    this.lobbyTitleEn = pick('#lobby-title-en');
    this.lobbyTip = pick('#lobby-tip');
    this.nameEl = pick('#select-accessible');
    this.latinEl = pick('#select-latin');
    this.taglineEl = pick('#select-tagline');
    this.quipEl = pick('#select-quip');
    this.roleEl = pick('#select-role');
    this.indexEl = pick('#select-index');
    this.dotsEl = pick('#select-dots');
    this.propButtons = [pick<HTMLButtonElement>('#prop-left'), pick<HTMLButtonElement>('#prop-right')];
    // Each turntable is framed against its own ink ring (ratio measured from
    // layout). The model canvases only join the DOM when real turntables are
    // injected: the pure-UI page keeps its glyphs and a canvas-free DOM.
    const turntableCanvas = (ring: HTMLElement, className: string): HTMLCanvasElement => {
      const canvas = document.createElement('canvas');
      canvas.className = className;
      canvas.setAttribute('aria-hidden', 'true');
      if (this.badges.available) ring.after(canvas);
      return canvas;
    };
    this.propViews = this.propButtons.map((button) => {
      const ring = button.querySelector('.ink-prop__ring') as HTMLElement;
      return this.badges.attach(turntableCanvas(ring, 'ink-prop__model'), ring, {
        overhang: BADGE_STYLE.overhang,
        lift: BADGE_STYLE.lift,
      });
    });
    this.propSheet = pick('#prop-sheet');
    const sheetRing = pick<HTMLElement>('#prop-sheet .ink-prop-sheet__ring');
    this.propSheetView = this.badges.attach(turntableCanvas(sheetRing, 'ink-prop-sheet__model'), sheetRing, {
      overhang: BADGE_STYLE.sheetOverhang,
      lift: BADGE_STYLE.sheetLift,
    });
    if (!this.badges.available) {
      this.select.classList.add('no-badge-gl');
      this.propSheet.classList.add('no-badge-gl');
    }
    this.badges.onReadyChange = (view) => {
      const host = view === this.propSheetView ? this.propSheet : this.propButtons[this.propViews.indexOf(view)];
      host?.classList.toggle('is-ready', view.ready);
    };
    this.propButtons.forEach((button, slot) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        this.onUiSfx?.('click');
        this.openPropSheet(slot);
      });
    });
    pick('#prop-sheet-close').addEventListener('click', () => {
      this.onUiSfx?.('back');
      this.closePropSheet();
    });
    this.propSheet.addEventListener('click', (event) => {
      if (event.target === this.propSheet) {
        this.onUiSfx?.('back');
        this.closePropSheet();
      }
    });

    this.gear.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onUiSfx?.(this.settingsOpen ? 'back' : 'click');
      if (this.settingsOpen) this.closeSettings();
      else this.openSettings();
    });
    this.soundBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.settingsState.sound = this.settingsState.sound === 'on' ? 'off' : 'on';
      this.saveSettings();
      this.renderSound();
      if (this.settingsState.sound === 'on') this.onUiSfx?.('click');
    });
    pick('#open-select').addEventListener('click', () => {
      this.onUiSfx?.('click');
      this.onSelect?.();
    });
    pick('#lobby-run').addEventListener('click', () => this.onRun?.());
    pick('#menu-home').addEventListener('click', () => {
      this.onUiSfx?.('back');
      this.onTitle?.();
    });
    pick('#select-run').addEventListener('click', () => this.onRun?.());
    pick('#select-back').addEventListener('click', () => {
      this.onUiSfx?.('back');
      this.requestBack();
    });
    pick('#arrow-prev').addEventListener('click', () => this.shift(-1));
    pick('#arrow-next').addEventListener('click', () => this.shift(1));
    this.dotsEl.addEventListener('click', (event) => {
      const chip = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-index]');
      if (!chip) return;
      event.stopPropagation();
      const target = Number(chip.dataset.index);
      if (!Number.isFinite(target) || target === this.selected) return;
      // Three actors on a ring: every other actor is exactly one step away.
      const from = SCREEN_ORDER.indexOf(this.selected);
      const to = SCREEN_ORDER.indexOf(target);
      this.shift(((to - from + SCREEN_ORDER.length) % SCREEN_ORDER.length) === 1 ? 1 : -1);
    });
    pick('#settings-close').addEventListener('click', () => {
      this.onUiSfx?.('back');
      this.closeSettings();
    });
    this.settingsScreen.addEventListener('click', (event) => {
      if (event.target === this.settingsScreen) {
        this.onUiSfx?.('back');
        this.closeSettings();
      }
    });
    pick('#quality-group').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-value]');
      if (!button) return;
      const value = button.dataset.value === 'standard' ? 'standard' : 'high';
      if (this.settingsState.quality === value) return;
      this.onUiSfx?.('click');
      this.settingsState.quality = value;
      this.saveSettings();
      this.renderSettings();
    });
    pick('#motion-group').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-value]');
      if (!button) return;
      const value = button.dataset.value === 'reduced' ? 'reduced' : 'full';
      if (this.settingsState.motion === value) return;
      this.onUiSfx?.('click');
      this.settingsState.motion = value;
      this.saveSettings();
      this.renderSettings();
    });
    const bgmSlider = pick<HTMLInputElement>('#bgm-volume');
    bgmSlider.addEventListener('input', () => {
      const pct = Math.max(0, Math.min(100, Number(bgmSlider.value) || 0));
      this.settingsState.bgmVolume = pct / 100;
      if (pct > 0 && this.settingsState.sound === 'off') {
        this.settingsState.sound = 'on';
        this.renderSound();
      }
      this.saveSettings();
      this.renderSettings();
    });
    const sfxSlider = pick<HTMLInputElement>('#sfx-volume');
    sfxSlider.addEventListener('input', () => {
      const pct = Math.max(0, Math.min(100, Number(sfxSlider.value) || 0));
      this.settingsState.sfxVolume = pct / 100;
      if (pct > 0 && this.settingsState.sound === 'off') {
        this.settingsState.sound = 'on';
        this.renderSound();
      }
      this.saveSettings();
      this.renderSettings();
    });
    sfxSlider.addEventListener('change', () => {
      this.onUiSfx?.('click');
    });
    pick('#run-bgm-group').addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-track]');
      const id = btn?.dataset.track;
      if (!id || !isValidRunBgm(id)) return;
      this.onUiSfx?.('click');
      this.settingsState.runBgmId = id;
      if (this.settingsState.sound === 'off') {
        this.settingsState.sound = 'on';
        this.renderSound();
      }
      this.activeAudition = `run:${id}`;
      this.saveSettings();
      this.renderSettings();
      this.onAudioPreview?.('run', id);
    });
    pick('#lobby-bgm-group').addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-track]');
      const id = btn?.dataset.track;
      if (!id || !isValidLobbyBgm(id)) return;
      this.onUiSfx?.('click');
      this.settingsState.lobbyBgmId = id;
      if (this.settingsState.sound === 'off') {
        this.settingsState.sound = 'on';
        this.renderSound();
      }
      this.activeAudition = `lobby:${id}`;
      this.saveSettings();
      this.renderSettings();
      this.onAudioPreview?.('lobby', id);
    });

    this.select.addEventListener('pointerdown', (event) => {
      if ((event.target as HTMLElement).closest('button')) return;
      this.swiping = true;
      this.swipeStartX = event.clientX;
      this.swipeStartY = event.clientY;
    });
    this.select.addEventListener('pointerup', (event) => {
      if (!this.swiping) return;
      this.swiping = false;
      const dx = event.clientX - this.swipeStartX;
      const dy = event.clientY - this.swipeStartY;
      if (Math.abs(dx) < Math.max(30, innerWidth * 0.05) || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      this.shift(dx < 0 ? 1 : -1);
    });
    this.select.addEventListener('pointercancel', () => {
      this.swiping = false;
    });

    attachSpringPress(this.root);
    attachInkBursts(this.root);
    this.cursor = new InkCursor(document.body);
    this.root.addEventListener('keydown', (event) => {
      this.onKeyDown(event);
      // Keep native button activation, without feeding UI keys to RunnerInput.
      if (['Enter', ' ', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.stopPropagation();
      }
    });
    document.addEventListener('keydown', this.onKeyDown);
    this.renderSettings();
    this.renderSound();
    this.renderCharacter(this.selected, false);
  }

  get selectedIndex(): number {
    return this.selected;
  }

  get selectLocked(): boolean {
    return this.selectInputLocked;
  }

  get selectQueued(): number {
    return this.queuedShift;
  }

  getSettings(): UiSettings {
    return { ...this.settingsState };
  }

  showTitle(): void {
    this.showLobby();
  }

  showLobby(): void {
    this.cancelUiAnimations();
    this.closeSettings(false);
    this.closePropSheet(false);
    this.stopBadges();
    // Warm the roster turntables: template downloads now, then (on idle) the
    // GL context, programs and textures, so the roster click stays light.
    const propKeys = Object.values(CHARACTER_PROPS).flatMap((props) => props.map((prop) => prop.key));
    this.badges.prefetch(propKeys);
    this.badges.warm(propKeys);
    this.resetSelectState();
    this.selectLiveLabel.textContent = '队友还在扔';
    this.conceal(this.select);
    this.visible = 'lobby';
    this.rail.classList.remove('hidden');
    this.renderSound();
    this.renderLobbyCrew();
    this.renderCharacter(this.selected, false);
    this.reveal(this.lobby);
    this.startTips();
  }

  showSelect(): void {
    this.cancelUiAnimations();
    this.closeSettings(false);
    this.closePropSheet(false);
    this.resetSelectState();
    this.stopTips();
    this.conceal(this.lobby);
    this.visible = 'select';
    this.rail.classList.add('hidden');
    // The entrance flight owns the lens; taps during it wait for the landing.
    this.selectInputLocked = true;
    this.queuedShift = 0;
    this.selectFrozen = false;
    this.select.classList.add('seeking');
    this.selectLiveLabel.textContent = '切换角色中';
    this.renderCharacter(this.selected, false);
    this.reveal(this.select);
    this.startBadges();
  }

  /**
   * A new target was chosen. The old identity leaves as a group instead of
   * vanishing; the new one stays withheld until the lens has basically turned
   * onto the actor (`revealSelectInfo`).
   */
  beginSelectRefind(): void {
    if (this.visible !== 'select') return;
    window.clearTimeout(this.selectExitTimer);
    this.backPending = false;
    this.selectFrozen = false;
    // Only a layer that actually made it on screen gets an exit performance.
    // Switching during the seek beat simply stays hidden.
    const hadInfo = this.select.classList.contains('revealing');
    this.select.classList.remove('revealing', 'frozen', 'leaving');
    this.select.classList.add('seeking');
    this.selectLiveLabel.textContent = '切换角色中';
    if (!hadInfo) return;
    void this.select.offsetWidth;
    this.select.classList.add('leaving');
    this.selectExitTimer = window.setTimeout(() => {
      this.select.classList.remove('leaving');
    }, this.reducedMotion() ? 0 : 470);
  }

  /**
   * Start generating the identity layer while the camera is still turning.
   * Called by GameApp once `selectionTime` crosses `MENU_SELECTION.revealStart`.
   */
  revealSelectInfo(): void {
    if (this.visible !== 'select' || this.backPending) return;
    window.clearTimeout(this.selectExitTimer);
    this.selectFrozen = false;
    this.select.classList.remove('seeking', 'leaving', 'frozen', 'revealing');
    // Force a style flush so the staggered entrance restarts on every target.
    void this.select.offsetWidth;
    this.select.classList.add('revealing');
    this.selectLiveLabel.textContent = '锁定中';
  }

  /** Settle the seek chrome when the camera lands. Entrance already ran. */
  freezeSelect(): void {
    if (this.visible !== 'select' || this.selectFrozen || this.backPending) return;
    this.selectFrozen = true;
    this.select.classList.remove('seeking', 'leaving');
    this.select.classList.add('revealing', 'frozen');
    this.selectLiveLabel.textContent = '队友还在扔';
    this.unlockSelectInput();
  }

  /**
   * The camera landed. If the player tapped during the flight, keep the last
   * requested direction and start exactly one new flight now; never retarget a
   * Bézier curve mid-air.
   */
  private unlockSelectInput(): void {
    if (this.visible !== 'select' || this.backPending) return;
    this.selectInputLocked = false;
    const direction = this.queuedShift;
    this.queuedShift = 0;
    if (direction !== 0) this.shift(direction);
  }

  hideAll(): void {
    this.cancelUiAnimations();
    this.closeSettings(false);
    this.closePropSheet(false);
    this.stopBadges();
    this.resetSelectState();
    this.stopTips();
    this.conceal(this.lobby);
    this.conceal(this.select);
    this.rail.classList.add('hidden');
    this.visible = null;
  }

  dispose(): void {
    window.clearTimeout(this.settingsCloseTimer);
    window.clearTimeout(this.propSheetCloseTimer);
    window.clearTimeout(this.selectExitTimer);
    this.stopTips();
    this.cancelUiAnimations();
    this.badges.dispose();
    this.cursor.dispose();
    document.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private startTips(): void {
    this.stopTips();
    this.tipTimer = window.setInterval(() => {
      if (this.visible !== 'lobby' || this.settingsOpen) return;
      this.tipIndex = (this.tipIndex + 1) % TIPS.length;
      this.lobbyTip.textContent = TIPS[this.tipIndex];
      this.lobbyTip.classList.remove('swap');
      void this.lobbyTip.offsetWidth;
      this.lobbyTip.classList.add('swap');
    }, 6000);
  }

  private stopTips(): void {
    window.clearInterval(this.tipTimer);
    this.tipTimer = 0;
  }

  private resetSelectState(): void {
    window.clearTimeout(this.selectExitTimer);
    this.backPending = false;
    this.selectFrozen = false;
    this.selectInputLocked = false;
    this.queuedShift = 0;
    this.select.classList.remove('seeking', 'revealing', 'frozen', 'leaving', 'back');
  }

  private reducedMotion(): boolean {
    return document.documentElement.classList.contains('reduce-motion')
      || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Back to the lobby is an exit, not a cut: the whole roster layer leaves as
   * a group first, then the app swaps scenes.
   */
  private requestBack(): void {
    if (this.visible !== 'select' || this.backPending) return;
    this.backPending = true;
    this.selectInputLocked = false;
    this.queuedShift = 0;
    this.cancelUiAnimations();
    this.selectFrozen = false;
    const hadInfo = this.select.classList.contains('revealing');
    this.select.classList.remove('frozen');
    this.select.classList.add('back');
    if (hadInfo) {
      this.select.classList.remove('revealing');
      this.select.classList.add('leaving');
    }
    this.selectLiveLabel.textContent = '收工';
    // Let the layer act its exit before the app swaps scenes underneath.
    this.selectExitTimer = window.setTimeout(() => {
      this.onBack?.();
    }, this.reducedMotion() ? 0 : 450);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (this.propSheetOpen) {
      // The detail sheet is modal: Esc closes it, Tab stays inside, and no
      // key reaches the roster (no character switch / run underneath).
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closePropSheet();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        this.propSheet.querySelector<HTMLButtonElement>('#prop-sheet-close')?.focus({ preventScroll: true });
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
      }
      return;
    }
    if (this.settingsOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeSettings();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const buttons = Array.from(this.settingsScreen.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.shiftKey ? (current <= 0 ? buttons.length - 1 : current - 1) : (current + 1) % buttons.length;
        buttons[next]?.focus({ preventScroll: true });
      }
      return;
    }
    // Enter starts the run from either menu screen unless a button already
    // owns the key (native activation then fires that button instead).
    const buttonFocused = document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement);
    if (event.key === 'Enter' && !buttonFocused && !event.repeat && (this.visible === 'lobby' || this.visible === 'select')) {
      if (this.visible === 'select' && this.backPending) return;
      event.preventDefault();
      this.onRun?.();
      return;
    }
    if (this.visible !== 'select') return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.shift(event.key === 'ArrowLeft' ? -1 : 1);
    }
    else if (event.key === 'Escape') this.requestBack();
  };

  private shift(direction: number): void {
    if (this.visible !== 'select' || this.backPending) return;
    if (this.selectInputLocked) {
      // One-slot intent buffer: rapid taps resolve in order after landing.
      this.queuedShift = direction;
      return;
    }
    this.selectInputLocked = true;
    this.cancelUiAnimations();
    const slot = Math.max(0, SCREEN_ORDER.indexOf(this.selected));
    this.selected = SCREEN_ORDER[(slot + direction + SCREEN_ORDER.length) % SCREEN_ORDER.length];
    this.persistSelection();
    this.beginSelectRefind();
    this.responsePop(direction);
    this.renderCharacter(direction, true);
    this.onCharacterChange?.(this.selected);
  }

  private responsePop(direction: number): void {
    this.animateUi(this.select,
      [
        { transform: 'translateX(0) scale(1)' },
        { transform: `translateX(${direction * -6}px) scale(0.996)`, offset: 0.4 },
        { transform: 'translateX(0) scale(1)' },
      ],
      { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
    );
  }

  private renderCharacter(direction: number, animate: boolean): void {
    const character = CHARACTERS[this.selected];
    this.nameEl.textContent = `${character.name} ${character.latin}`;
    this.roleEl.textContent = character.name;
    this.indexEl.textContent = String(this.selected + 1).padStart(2, '0');
    this.indexEl.dataset.text = this.indexEl.textContent;
    this.taglineEl.textContent = character.tagline;
    this.quipEl.textContent = character.quip;
    this.root.dataset.runner = character.id;
    this.root.style.setProperty('--char-accent', hexColor(character.palette.accent));
    this.root.style.setProperty('--char-body', hexColor(character.palette.body));
    this.root.style.setProperty('--char-deep', hexColor(character.palette.deep));
    this.select.style.setProperty('--char-accent', hexColor(character.palette.accent));
    this.select.style.setProperty('--char-body', hexColor(character.palette.body));
    this.select.style.setProperty('--char-deep', hexColor(character.palette.deep));
    this.renderLatin(character.latin);
    this.renderDots();
    this.renderProps();
    this.renderLobbyCrew();

    // Identity is withheld until GameApp calls revealSelectInfo(); the camera
    // flight owns the reveal start, not a fixed CSS delay.
    void animate;
    void direction;
  }

  private renderLatin(latin: string): void {
    this.latinEl.innerHTML = [...latin]
      .map((letter, index) => `<span data-ch="${letter}" style="--i:${index}">${letter}</span>`)
      .join('');
    this.latinEl.dataset.length = String([...latin].length);
  }

  private renderLobbyCrew(): void {
    const character = CHARACTERS[this.selected];
    this.lobbyName.textContent = character.name;
    this.lobbyLatin.textContent = character.latin;
    this.lobbyGlyph.textContent = [...character.name][0] ?? '';
    this.lobbySwatch.style.background = hexColor(character.palette.body);
    this.renderLobbyTitle(character.name, character.latin);
    this.lobby.style.setProperty('--char-body', hexColor(character.palette.body));
    this.lobby.style.setProperty('--char-accent', hexColor(character.palette.accent));
    this.lobby.style.setProperty('--char-deep', hexColor(character.palette.deep));
  }

  /**
   * The lobby crest is the current runner's name plus 快跑, not a fixed brand
   * string: pick 鲁鲁 and the headline becomes 鲁鲁快跑, with LULU RUN on the
   * chip. Rendering only when the text changes avoids restarting the letter
   * entrance while the lobby is already on screen.
   */
  private renderLobbyTitle(name: string, latin: string): void {
    const text = `${name}快跑`;
    if (this.lobbyTitleCn.dataset.text !== text) {
      this.lobbyTitleCn.dataset.text = text;
      this.lobbyTitleCn.innerHTML = glyphSpans(text);
    }
    if (this.lobbyTitleEn.dataset.latin !== latin) {
      this.lobbyTitleEn.dataset.latin = latin;
      this.lobbyTitleEn.innerHTML = `<span>${latin}</span><i>RUN</i>`;
    }
    this.lobbyTitle.setAttribute('aria-label', `${text} ${latin} RUN`);
  }

  /** Roster chips in on-stage order; the current runner is the lit one. */
  private renderDots(): void {
    this.dotsEl.innerHTML = SCREEN_ORDER.map((index) => {
      const character = CHARACTERS[index];
      const on = index === this.selected;
      return `<button type="button" class="ink-chip-btn${on ? ' on' : ''}" data-index="${index}" aria-pressed="${on}" aria-label="${character.name}" style="--chip:${hexColor(character.palette.body)}">`
        + `<b>${[...character.name][0] ?? ''}</b></button>`;
    }).join('');
  }

  private currentProps(): readonly [CharacterProp, CharacterProp] | null {
    return CHARACTER_PROPS[CHARACTERS[this.selected].id] ?? null;
  }

  /** Two spinning prop discs per runner: name under the ring, tap for the detail sheet. */
  private renderProps(): void {
    const props = this.currentProps();
    this.propButtons.forEach((button, slot) => {
      const prop = props?.[slot] ?? null;
      button.hidden = !prop;
      if (!prop) {
        this.badges.setKey(this.propViews[slot], null);
        return;
      }
      (button.querySelector('.ink-prop__name') as HTMLElement).textContent = prop.name;
      (button.querySelector('.ink-prop__kind') as HTMLElement).textContent = prop.kind;
      (button.querySelector('.ink-prop__glyph') as HTMLElement).textContent = [...prop.name][0] ?? '';
      button.setAttribute('aria-label', `${prop.name}，${prop.kind}，查看技能详情`);
      button.dataset.key = prop.key;
      // The two discs start a quarter turn apart so they never spin in lockstep.
      this.badges.setKey(this.propViews[slot], prop.key, prop.previewAngle ?? (BADGE_STYLE.startAngle + slot * Math.PI * 0.5));
    });
  }

  private startBadges(): void {
    this.badges.setReducedMotion(this.reducedMotion() || this.settingsState.motion === 'reduced');
    this.badges.start();
    this.select.classList.toggle('no-badge-gl', !this.badges.available);
    this.propSheet.classList.toggle('no-badge-gl', !this.badges.available);
    for (const view of this.propViews) this.badges.setEnabled(view, !this.propSheetOpen);
  }

  private stopBadges(): void {
    for (const view of this.propViews) this.badges.setEnabled(view, false);
    this.badges.setEnabled(this.propSheetView, false);
    this.badges.stop();
  }

  private openPropSheet(slot: number): void {
    if (this.propSheetOpen || this.visible !== 'select' || this.backPending || this.settingsOpen) return;
    const prop = this.currentProps()?.[slot];
    if (!prop) return;
    window.clearTimeout(this.propSheetCloseTimer);
    this.propSheetOpen = true;
    this.propSheetReturnFocus = this.propButtons[slot];
    const character = CHARACTERS[this.selected];
    const palette = prop.element ? ELEMENT_PALETTES[prop.element] : null;
    this.propSheet.style.setProperty('--char-body', hexColor(character.palette.body));
    this.propSheet.style.setProperty('--char-deep', hexColor(character.palette.deep));
    this.propSheet.style.setProperty('--prop-accent', palette ? palette.mid : hexColor(character.palette.accent));
    this.propSheet.dataset.element = prop.element ?? 'none';
    this.propSheet.dataset.key = prop.key;
    (this.propSheet.querySelector('#prop-sheet-title') as HTMLElement).textContent = prop.name;
    (this.propSheet.querySelector('#prop-sheet-latin') as HTMLElement).textContent = prop.latin;
    (this.propSheet.querySelector('#prop-sheet-glyph') as HTMLElement).textContent = [...prop.name][0] ?? '';
    (this.propSheet.querySelector('#prop-sheet-summary') as HTMLElement).textContent = prop.summary;
    const chips: string[] = [`<b class="ink-prop-chip">${prop.kind}</b>`];
    if (prop.element) chips.push(`<b class="ink-prop-chip ink-prop-chip--element" data-element="${prop.element}">${ELEMENT_LABELS[prop.element]}</b>`);
    chips.push(`<b class="ink-prop-chip ink-prop-chip--owner">${character.name}</b>`);
    (this.propSheet.querySelector('#prop-sheet-chips') as HTMLElement).innerHTML = chips.join('');
    const details = this.propSheet.querySelector('#prop-sheet-details') as HTMLElement;
    details.replaceChildren(...prop.details.map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }));
    const note = this.propSheet.querySelector('#prop-sheet-note') as HTMLElement;
    note.textContent = prop.placeholder ? '占位模型 · 正式美术待补' : '';
    note.hidden = !prop.placeholder;

    this.select.inert = true;
    this.rail.inert = true;
    for (const button of this.propButtons) button.setAttribute('aria-expanded', String(button === this.propButtons[slot]));
    for (const view of this.propViews) this.badges.setEnabled(view, false);
    this.badges.setKey(this.propSheetView, prop.key, prop.previewAngle ?? BADGE_STYLE.startAngle);
    this.badges.setEnabled(this.propSheetView, true);
    this.propSheet.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (!this.propSheetOpen) return;
      this.propSheet.classList.add('shown');
      this.propSheet.querySelector<HTMLButtonElement>('#prop-sheet-close')?.focus({ preventScroll: true });
    });
  }

  private closePropSheet(animate = true): void {
    window.clearTimeout(this.propSheetCloseTimer);
    for (const button of this.propButtons) button.setAttribute('aria-expanded', 'false');
    if (!this.propSheetOpen) {
      this.propSheet.classList.add('hidden');
      this.propSheet.classList.remove('shown');
      return;
    }
    this.propSheetOpen = false;
    this.select.inert = false;
    this.rail.inert = false;
    this.badges.setEnabled(this.propSheetView, false);
    if (this.visible === 'select') for (const view of this.propViews) this.badges.setEnabled(view, true);
    if (animate && this.propSheetReturnFocus?.isConnected) {
      this.propSheetReturnFocus.focus({ preventScroll: true });
    }
    this.propSheetReturnFocus = null;
    if (!animate) {
      this.propSheet.classList.add('hidden');
      this.propSheet.classList.remove('shown');
      return;
    }
    this.propSheet.classList.remove('shown');
    this.propSheetCloseTimer = window.setTimeout(() => {
      if (!this.propSheetOpen) this.propSheet.classList.add('hidden');
    }, 200);
  }

  private openSettings(): void {
    if (this.settingsOpen || !this.visible) return;
    window.clearTimeout(this.settingsCloseTimer);
    this.settingsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : this.gear;
    this.settingsOpen = true;
    this.gear.setAttribute('aria-expanded', 'true');
    this.gear.inert = true;
    this.rail.inert = true;
    this.lobby.inert = true;
    this.select.inert = true;
    this.renderSettings();
    this.settingsScreen.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (!this.settingsOpen) return;
      this.settingsScreen.classList.add('shown');
      this.settingsScreen.querySelector<HTMLButtonElement>('#quality-group button.on')?.focus({ preventScroll: true });
    });
  }

  private closeSettings(animate = true): void {
    window.clearTimeout(this.settingsCloseTimer);
    this.gear.setAttribute('aria-expanded', 'false');
    this.gear.inert = false;
    this.rail.inert = false;
    this.lobby.inert = false;
    this.select.inert = false;
    if (!this.settingsOpen) {
      this.settingsScreen.classList.add('hidden');
      this.settingsScreen.classList.remove('shown');
      return;
    }
    this.settingsOpen = false;
    this.activeAudition = null;
    this.onAudioPreviewStop?.();
    if (animate && this.settingsReturnFocus?.isConnected) {
      this.settingsReturnFocus.focus({ preventScroll: true });
    }
    this.settingsReturnFocus = null;
    if (!animate) {
      this.settingsScreen.classList.add('hidden');
      this.settingsScreen.classList.remove('shown');
      return;
    }
    this.settingsScreen.classList.remove('shown');
    this.settingsCloseTimer = window.setTimeout(() => {
      if (!this.settingsOpen) this.settingsScreen.classList.add('hidden');
    }, 200);
  }

  private renderSettings(): void {
    const groups: Array<[string, string]> = [
      ['#quality-group', this.settingsState.quality],
      ['#motion-group', this.settingsState.motion],
    ];
    for (const [selector, value] of groups) {
      const group = this.root.querySelector<HTMLElement>(selector);
      if (!group) continue;
      const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
      buttons.forEach((button, index) => {
        const on = button.dataset.value === value;
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));
        if (on) group.style.setProperty('--idx', String(index));
      });
    }
    const bgmPct = Math.round(this.settingsState.bgmVolume * 100);
    const sfxPct = Math.round(this.settingsState.sfxVolume * 100);
    const bgmSlider = this.root.querySelector<HTMLInputElement>('#bgm-volume');
    const bgmVal = this.root.querySelector<HTMLElement>('#bgm-volume-val');
    if (bgmSlider) {
      bgmSlider.value = String(bgmPct);
      bgmSlider.style.setProperty('--val', `${bgmPct}%`);
    }
    if (bgmVal) bgmVal.textContent = `${bgmPct}%`;
    const sfxSlider = this.root.querySelector<HTMLInputElement>('#sfx-volume');
    const sfxVal = this.root.querySelector<HTMLElement>('#sfx-volume-val');
    if (sfxSlider) {
      sfxSlider.value = String(sfxPct);
      sfxSlider.style.setProperty('--val', `${sfxPct}%`);
    }
    if (sfxVal) sfxVal.textContent = `${sfxPct}%`;

    const runBtns = this.root.querySelectorAll<HTMLButtonElement>('#run-bgm-group button[data-track]');
    runBtns.forEach((btn) => {
      const on = btn.dataset.track === this.settingsState.runBgmId;
      btn.classList.toggle('on', on);
      btn.classList.toggle('auditioning', this.activeAudition === `run:${btn.dataset.track}`);
      btn.setAttribute('aria-pressed', String(on));
    });
    const lobbyBtns = this.root.querySelectorAll<HTMLButtonElement>('#lobby-bgm-group button[data-track]');
    lobbyBtns.forEach((btn) => {
      const on = btn.dataset.track === this.settingsState.lobbyBgmId;
      btn.classList.toggle('on', on);
      btn.classList.toggle('auditioning', this.activeAudition === `lobby:${btn.dataset.track}`);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  /** Master audio gate. Persisted and exposed even before audio ships. */
  private renderSound(): void {
    const on = this.settingsState.sound === 'on';
    this.soundBtn.classList.toggle('muted', !on);
    this.soundBtn.setAttribute('aria-pressed', String(on));
    this.soundBtn.setAttribute('aria-label', on ? '关闭声音' : '开启声音');
    this.soundBtn.title = on ? '声音：开' : '声音：关';
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settingsState));
    } catch {
      // Private browsing can reject storage; settings still apply for this session.
    }
    if (this.settingsState.motion === 'reduced') this.cancelUiAnimations();
    this.badges.setReducedMotion(this.settingsState.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onSettingsChange?.({ ...this.settingsState });
  }

  private animateUi(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void {
    if (this.settingsState.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = element.animate(frames, options);
    this.uiAnimations.add(animation);
    const forget = () => this.uiAnimations.delete(animation);
    void animation.finished.then(forget, forget);
  }

  private cancelUiAnimations(): void {
    for (const animation of this.uiAnimations) animation.cancel();
    this.uiAnimations.clear();
  }

  private reveal(element: HTMLElement): void {
    element.classList.remove('hidden');
    requestAnimationFrame(() => element.classList.add('shown'));
  }

  private conceal(element: HTMLElement): void {
    element.classList.remove('shown');
    element.classList.add('hidden');
  }

  /** 在大厅/选角「开跑」按钮原地显示按需加载进度，彻底替代旧版黑底全屏 #loading 界面。 */
  setRunLoading(loading: boolean, ratio = 0, label?: string, errorText?: string): void {
    const clamped = Math.max(0.04, Math.min(1, ratio));
    const pct = Math.round(clamped * 100);
    const buttons: Array<{ el: HTMLButtonElement | null; defLabel: string; defSub: string }> = [
      {
        el: this.root.querySelector<HTMLButtonElement>('#lobby-run'),
        defLabel: '开跑',
        defSub: '无限走廊 · 跑得越远分越高',
      },
      {
        el: this.root.querySelector<HTMLButtonElement>('#select-run'),
        defLabel: '就你了，开跑',
        defSub: '点两侧道具，看技能详情',
      },
    ];
    for (const { el, defLabel, defSub } of buttons) {
      if (!el) continue;
      const lbl = el.querySelector<HTMLElement>('.ink-btn__label');
      const sub = el.querySelector<HTMLElement>('.ink-btn__sub');
      el.classList.toggle('is-loading', loading);
      el.disabled = loading;
      if (loading) {
        el.style.setProperty('--load-p', clamped.toFixed(4));
        if (lbl) lbl.textContent = `装载中 ${pct}%`;
        if (sub) sub.textContent = label || '正在准备跑道与道具…';
      } else {
        el.style.removeProperty('--load-p');
        if (lbl) lbl.textContent = defLabel;
        if (sub) sub.textContent = errorText || defSub;
      }
    }
  }

  private persistSelection(): void {
    try {
      localStorage.setItem(SELECTION_KEY, String(this.selected));
    } catch {
      // Selection still applies for this session.
    }
  }
}

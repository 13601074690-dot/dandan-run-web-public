import { titleChaseArt } from './title-pop';
import { HudJuice } from './hud-juice';
import { HudMetricFx } from './hud-metric-fx';
import { scoreBoardMarkup, distanceBoardMarkup } from './hud-board-art';
import type { GameSession } from '../game/session';
import { attachSpringPress, springPop } from './spring-press';
import { inkSplat } from './ink-art';
// 2026-11-11：跑局 HUD / 暂停 / 结算统一为美式街头涂鸦（只换皮，结构与尺寸不变）。
import './street-hud.css';
// 2026-11-12：跑局 HUD 与道具栏改为 INKWAVE 墨贴纸 × 涂鸦，按当前角色取色（只换皮）。
import './ink-hud.css';

function format(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

const METRIC_IMPACT_ART = `<span class="hud-metric-burst" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;

const RESULT_ICONS: Record<string, string> = {
  score: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 2.7 6.1 6.6.6-5 4.4 1.5 6.5-5.8-3.4-5.8 3.4 1.5-6.5-5-4.4 6.6-.6Z"/></svg>`,
  distance: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7.5 18h3.2c4.8 0 1.8-7 6-7H19M16.5 3.5 19 6l-2.5 2.5"/></svg>`,
  coins: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="7" rx="7" ry="3.5"/><path d="M5 7v5c0 1.9 3.1 3.5 7 3.5s7-1.6 7-3.5V7M5 12v5c0 1.9 3.1 3.5 7 3.5s7-1.6 7-3.5v-5"/></svg>`,
  best: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10v5c0 4-2 6-5 6s-5-2-5-6ZM7 5H3v2c0 2 1.5 3 4.5 3M17 5h4v2c0 2-1.5 3-4.5 3M12 14v4M7 21h10M9 18h6"/></svg>`,
  retry: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 8V3l-2 2a8 8 0 1 0 2.2 9M20 3h-5"/></svg>`,
  lobby: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 9-8 9 8M5.5 9v11h13V9M10 20v-6h4v6"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m7 3 14 9-14 9z"/></svg>`,
};

export class Hud {
  private readonly root: HTMLElement;
  private readonly startScreen: HTMLElement;
  private readonly startTap: HTMLElement;
  private readonly gameOver: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly pauseNote: HTMLElement;
  private readonly pauseCountdown: HTMLElement;
  private readonly hud: HTMLElement;

  private juice: HudJuice | null = null;
  private readonly metricFx: HudMetricFx;
  private readonly scoreEl: HTMLElement;
  private readonly coinEl: HTMLElement;
  private readonly distanceEl: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly finalScore: HTMLElement;
  private readonly finalDistance: HTMLElement;
  private readonly finalCoins: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly cutscene: HTMLElement;
  private readonly storySlate: HTMLElement;
  private readonly runnerName: HTMLElement;
  private readonly pursuitBadge = document.createElement('div');
  private lastScore = -1;
  private lastMeterScore = -1;
  private pendingScoreBonus = 0;
  private forceBonusPop = false;
  private lastCoins = -1;
  private pauseCountdownValue = 0;
  private hintTimer = 0;
  private readonly bumps = new Map<HTMLElement, Animation>();
  private metricImpactCooldown = 0;
  private lastMetricDistance = -1;
  /** The title page accepts the first tap exactly once per showing. */
  private startArmed = false;
  private startExitTimer = 0;
  private readonly hudResizeObserver: ResizeObserver | null = null;
  private readonly onViewportResize = (): void => {
    this.syncResponsiveLayout();
  };

  onStart: (() => void) | null = null;
  onRestart: (() => void) | null = null;
  onLobby: (() => void) | null = null;
  onPause: (() => void) | null = null;
  onResume: (() => void) | null = null;

  constructor(host: HTMLElement) {
    const hudPreview = new URLSearchParams(location.search).get('hud01');
    const metricStyle = hudPreview === 'b' || hudPreview === 'c' ? hudPreview : 'a';
    this.root = document.createElement('div');
    this.root.id = 'ui';
    this.root.innerHTML = `
      <div id="start-screen" class="overlay start-screen ink-title hidden">
        <div class="start-blur" aria-hidden="true"></div>
        <div class="start-stage">
        <div class="start-head">
          <div class="start-title" role="img" aria-label="氮氮快跑 DANDAN RUN">
            <div class="title-mark">
              ${titleChaseArt('start')}
              <div class="start-title-cn wordmark-cn" aria-hidden="true">
                <span data-ch="氮" style="--i:0">氮</span><span data-ch="氮" style="--i:1">氮</span><span data-ch="快" style="--i:2">快</span><span data-ch="跑" style="--i:3">跑</span>
              </div>
            </div>
            <div class="ink-subchip ink-subchip--start" aria-hidden="true"><span>DANDAN</span><i>RUN</i></div>
          </div>
        </div>
        <div class="start-foot">
          <button class="start-tap" type="button">
            <span class="start-tap__cn">点击任意处开始</span>
            <span class="start-tap__en">TAP ANYWHERE TO START</span>
          </button>
          <div class="start-note"><span>左右滑 换道</span><i></i><span>上滑 跳跃</span><i></i><span>下滑 翻滚</span></div>
        </div>
        </div>
        <div class="ink-corner" aria-hidden="true">v0.15.4</div>
      </div>
      <div id="hud" class="hud hidden" role="region" aria-label="跑局信息">
        <div class="hud-stack">
          <div class="hud-plate hud-score-plate" role="group" aria-label="本局分数">
            <span class="hud-plate-body" aria-hidden="true"></span>
            ${scoreBoardMarkup()}
            ${METRIC_IMPACT_ART}
            <span class="hud-tag hud-tag-score"><b>SCORE</b><i>本局分数</i></span>
            <strong id="hud-score" class="hud-score-value" data-text="0">0</strong>
            <div class="hud-score-gain-layer" aria-hidden="true"></div>
          </div>
          <div class="hud-plate hud-distance-plate" role="group" aria-label="奔跑米数">
            <span class="hud-plate-body" aria-hidden="true"></span>
            ${distanceBoardMarkup()}
            ${METRIC_IMPACT_ART}
            <span class="hud-tag hud-tag-distance"><b>DISTANCE</b><i>奔跑米数</i></span>
            <strong id="hud-distance" class="hud-distance-value" data-text="0m">0m</strong>
          </div>
        </div>
        <div class="hud-side">
          <button id="pause-button" class="pause-button" type="button" aria-label="暂停跑局" aria-haspopup="dialog" aria-expanded="false">${RESULT_ICONS.pause}</button>
          <div class="hud-plate hud-coin-plate" role="group" aria-label="哈弗币数量">
            <span class="hud-plate-body" aria-hidden="true"></span>
            <span class="hud-tag hud-tag-coin">
              <img class="coin-glyph" src="./assets/ui/havel-coin.png" width="18" height="18" alt="" aria-hidden="true" />
              <span class="hud-coin-copy"><b>COINS</b><i>哈弗币</i></span>
            </span>
            <strong id="hud-coins" class="hud-coin-value" data-text="0">0</strong>
          </div>
        </div>
        <div class="run-callouts"></div>
        <div class="hud-runner"><span class="runner-led"></span><b id="hud-runner">氮氮</b></div>
        <div id="hint" class="hint">
          <span>左滑 / 右滑 转向</span>
          <span>上滑 跳跃</span>
          <span>下滑 翻滚</span>
        </div>
      </div>
      <div id="pause-overlay" class="overlay pause-overlay hidden" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <div class="pause-card">
          <span class="pause-tape" aria-hidden="true"></span>
          <span class="pause-stamp" aria-hidden="true">HOLD!</span>
          <div class="pause-kicker"><i></i>RUN HELD · 跑局暂停</div>
          <div class="pause-title" id="pause-title">先喘口气</div>
          <p id="pause-note" class="pause-note">路线、追逐与计时均已冻结</p>
          <div class="pause-actions">
            <button id="pause-resume" class="pause-primary" type="button"><i>${RESULT_ICONS.play}</i><span>继续逃跑</span><b>→</b></button>
            <button id="pause-restart" class="pause-secondary" type="button"><i>${RESULT_ICONS.retry}</i><span>重新开始</span></button>
            <button id="pause-lobby" class="pause-lobby" type="button"><i>${RESULT_ICONS.lobby}</i><span>返回大厅</span></button>
          </div>
        </div>
        <div id="pause-countdown" class="pause-countdown" role="status" aria-live="polite" tabindex="-1">
          <span>GET READY · 准备继续</span>
          <strong>3</strong>
          <i>稳住，马上开跑</i>
        </div>
      </div>
      <div id="gameover" class="overlay gameover hidden" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div class="gameover-card">
          <span class="gameover-backdrop" aria-hidden="true">RUN<br>ENDED</span>
          <span class="gameover-tape gameover-tape-a" aria-hidden="true"></span>
          <span class="gameover-tape gameover-tape-b" aria-hidden="true"></span>
          <span class="gameover-stamp" aria-hidden="true"><b>CAUGHT</b><i>被疾风抓到</i></span>
          <span class="gameover-halftone" aria-hidden="true"></span>
          <svg class="gameover-graffiti" viewBox="0 0 180 130" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 93c38-25 85-28 128-7M125 72l17 15-20 10"/>
            <path d="m146 12 4 13 13-5-7 12 12 7-14 1 1 14-8-11-11 9 4-14-14-3 13-5-6-13 12 7Z"/>
          </svg>
          <div class="gameover-kicker"><i></i>RUN ENDED · 本局记录</div>
          <div class="gameover-title" id="gameover-title">这次跑到这里</div>
          <div class="gameover-score">
            <span class="gameover-score-cap"><em class="gameover-score-icon">${RESULT_ICONS.score}</em>TOTAL<br><i>本局得分</i></span>
            <strong id="final-score" data-text="0">0</strong>
            <span class="gameover-score-unit">分</span>
          </div>
          <div class="gameover-stats" role="list" aria-label="本次跑动记录">
            <div class="manifest-row" role="listitem">
              <span><em class="manifest-icon">${RESULT_ICONS.distance}</em>距离 <i>DIST</i></span>
              <b id="final-distance">0 m</b>
            </div>
            <div class="manifest-row" role="listitem">
              <span><em class="manifest-icon">${RESULT_ICONS.coins}</em>哈弗币 <i>COINS</i></span>
              <b id="final-coins">0</b>
            </div>
            <div class="manifest-row manifest-best" role="listitem">
              <span><em class="manifest-icon">${RESULT_ICONS.best}</em>最佳 <i>BEST</i></span>
              <b id="final-best">0</b>
            </div>
          </div>
          <div class="gameover-actions">
            <button id="retry" class="retry" type="button"><i class="action-icon" aria-hidden="true">${RESULT_ICONS.retry}</i><span>再跑一次</span><i class="action-go" aria-hidden="true">→</i></button>
            <button id="to-lobby" class="to-lobby" type="button"><span class="action-icon" aria-hidden="true">${RESULT_ICONS.lobby}</span><span>返回大厅</span></button>
          </div>
        </div>
      </div>
      <div id="cutscene" class="cutscene hidden"></div>
      <div id="story-slate" class="story-slate hidden" aria-hidden="true"><b></b><span></span></div>
    `;
    host.appendChild(this.root);

    const pick = <T extends HTMLElement>(id: string): T => {
      const element = this.root.querySelector<T>(`#${id}`);
      if (!element) throw new Error(`Missing HUD element #${id}`);
      return element;
    };
    this.startScreen = pick('start-screen');
    this.startTap = this.root.querySelector<HTMLElement>('.start-tap') as HTMLElement;
    this.gameOver = pick('gameover');
    this.pauseOverlay = pick('pause-overlay');
    this.pauseButton = pick('pause-button');
    this.pauseNote = pick('pause-note');
    this.pauseCountdown = pick('pause-countdown');
    this.hud = pick('hud');
    this.hud.dataset.hud01 = metricStyle;
    this.scoreEl = pick('hud-score');
    this.coinEl = pick('hud-coins');
    this.distanceEl = pick('hud-distance');
    this.metricFx = new HudMetricFx(this.hud, this.scoreEl, this.distanceEl);
    this.juice = new HudJuice(this.hud, {
      onScoreThousand: () => this.metricFx.impact('score', 'major'),
      onMilestone: () => this.metricFx.impact('distance', 'major'),
    });
    this.hint = pick('hint');
    this.finalScore = pick('final-score');
    this.finalDistance = pick('final-distance');
    this.finalCoins = pick('final-coins');
    this.bestEl = pick('final-best');
    this.cutscene = pick('cutscene');
    this.storySlate = pick('story-slate');
    this.runnerName = pick('hud-runner');
    this.pursuitBadge.className='pursuit-badge';
    this.pursuitBadge.hidden=true;
    this.hud.appendChild(this.pursuitBadge);
    this.root.addEventListener('keydown', (event) => {
      const fromButton = Boolean((event.target as HTMLElement).closest('button'));
      const escapeOrPause = event.key === 'Escape' || event.key.toLowerCase() === 'p';
      const itemShortcut = this.hud.contains(event.target as HTMLElement)
        && ['KeyE', 'KeyQ', 'Digit1', 'Digit2', 'Digit3'].includes(event.code);
      // Leave item shortcuts available after a HUD button receives focus.
      if (fromButton && !escapeOrPause && !itemShortcut) event.stopPropagation();
      if (event.key !== 'Tab') return;
      const pauseOpen = !this.pauseOverlay.classList.contains('hidden');
      if (pauseOpen) {
        event.preventDefault();
        const buttons = [...this.pauseOverlay.querySelectorAll<HTMLButtonElement>('.pause-actions button')]
          .filter((button) => button.offsetParent !== null);
        if (buttons.length === 0) {
          this.pauseCountdown.focus({ preventScroll: true });
          return;
        }
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.shiftKey ? -1 : 1;
        const next = index < 0
          ? (event.shiftKey ? buttons.length - 1 : 0)
          : (index + step + buttons.length) % buttons.length;
        buttons[next].focus({ preventScroll: true });
        return;
      }
      if (this.gameOver.classList.contains('hidden')) return;
      event.preventDefault();
      const retryButton = pick('retry');
      const lobbyButton = pick('to-lobby');
      (document.activeElement === retryButton ? lobbyButton : retryButton).focus({ preventScroll: true });
    });

    const start = pick('start-screen');
    start.addEventListener('pointerdown', () => {
      springPop(this.startTap, 0.8);
    }, { passive: true });
    start.addEventListener('click', () => this.fireStart());
    const retry = pick('retry');
    retry.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onRestart?.();
    });
    const toLobby = pick('to-lobby');
    toLobby.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onLobby?.();
    });
    this.pauseButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.onPause?.();
    });
    pick('pause-resume').addEventListener('click', (event) => {
      event.stopPropagation();
      this.onResume?.();
    });
    pick('pause-restart').addEventListener('click', (event) => {
      event.stopPropagation();
      this.onRestart?.();
    });
    pick('pause-lobby').addEventListener('click', (event) => {
      event.stopPropagation();
      this.onLobby?.();
    });
    attachSpringPress(this.root);
    window.addEventListener('resize', this.onViewportResize, { passive: true });
    if (typeof ResizeObserver === 'function') {
      this.hudResizeObserver = new ResizeObserver(() => this.syncResponsiveLayout());
      this.hudResizeObserver.observe(this.hud);
    }
  }

  /** 旧版 #loading 全屏黑屏加载页已彻底删除；保留空实现以兼容调试页与外层调用。 */
  setProgress(_ratio: number, _text?: string): void {}

  showError(message: string): void {
    console.error('[hud]', message);
  }

  showStart(): void {
    window.clearTimeout(this.startExitTimer);
    this.startArmed = true;
    this.root.classList.remove('title-exiting');
    this.startScreen.classList.remove('leaving');
    this.startScreen.classList.remove('hidden');
    // Flush `display:none` so the entrance animation plays on every showing.
    void this.startScreen.offsetWidth;
    this.startScreen.classList.add('shown');
  }

  showLoading(_text?: string): void {}

  hideLoading(): void {}

  hideStart(): void {
    this.startArmed = false;
    window.clearTimeout(this.startExitTimer);
    if (this.startScreen.classList.contains('hidden')) {
      this.startScreen.classList.remove('shown', 'leaving');
      this.root.classList.remove('title-exiting');
      return;
    }
    this.startScreen.classList.remove('shown');
    this.startScreen.classList.add('leaving');
    // The lobby mounts underneath at the same beat; lift the whole HUD root so
    // the per-layer title exit is not culled behind `.menu-root`.
    this.root.classList.add('title-exiting');
    const reduced =
      document.documentElement.classList.contains('reduce-motion') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The elastic pop-out owns the hand-off; the scene swap waits for it.
    this.startExitTimer = window.setTimeout(() => {
      this.startScreen.classList.remove('leaving');
      this.startScreen.classList.add('hidden');
      this.root.classList.remove('title-exiting');
    }, reduced ? 0 : 560);
  }

  setRageDim(active: boolean): void {
    this.hud.classList.toggle('is-rage-dim', active);
  }

  showRunHud(): void {
    this.hud.classList.remove('hidden');
    this.hud.classList.add('in');
    this.metricFx.playEntrance();
    this.hint.classList.remove('hidden');
    this.hintTimer = 5.2;
    this.syncResponsiveLayout();
    requestAnimationFrame(() => this.syncResponsiveLayout());
  }

  /**
   * 统一跑局 HUD 等距比例排布引擎：
   * - 将右侧竖向 5 槽道具栏（.item-dock）精确居中在右上金币板（.hud-side）下沿与右下角色名牌（.hud-runner）上沿之间，
   *   按可用垂直高度自动等比缩放，保证与上下 HUD 严格等距且全分辨率绝不重叠或越界；
   * - 将左侧事件流（.rg-feed）动态紧跟在米数板（#hud-distance）下方等距位置。
   */
  syncResponsiveLayout(): void {
    if (this.hud.classList.contains('hidden')) return;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const edge = Math.max(10, Math.min(24, Math.min(vw, vh) * 0.02));

    // 1) 右侧竖向道具栏：在右上金币板与右下角色名牌之间等距居中并按比例自适应缩放
    const dock = this.hud.querySelector<HTMLElement>('.item-dock');
    const side = this.hud.querySelector<HTMLElement>('.hud-side');
    const runnerBadge = this.hud.querySelector<HTMLElement>('.hud-runner');
    if (dock && !dock.hidden) {
      const sideRect = side?.getBoundingClientRect();
      const runnerRect = runnerBadge?.getBoundingClientRect();
      const topBound = sideRect && sideRect.height > 0 ? sideRect.bottom : edge + 90;
      const bottomBound = runnerRect && runnerRect.height > 0 ? runnerRect.top : vh - edge;
      const availH = Math.max(64, bottomBound - topBound);
      const naturalH = Math.max(1, dock.offsetHeight);
      // 上下等距安全留白（兼顾圆槽厚黑硬底影 ~6px）
      const equalGap = Math.max(12, Math.min(26, availH * 0.06));
      const maxScale = vh < 520 ? 1.04 : vw >= 1100 ? 1.04 : 1.0;
      const fitScale = Math.min(maxScale, Math.max(0.4, (availH - equalGap * 2) / naturalH));
      const centerY = (topBound + bottomBound) * 0.5;
      dock.style.setProperty('--dock-center-y', `${centerY.toFixed(1)}px`);
      dock.style.setProperty('--dock-fit-scale', fitScale.toFixed(4));
    }

    // 2) 左侧事件流紧跟米数板下沿等距展开
    const distPlate = this.distanceEl.closest<HTMLElement>('.hud-plate') ?? this.distanceEl;
    const feed = this.hud.querySelector<HTMLElement>('.rg-feed');
    if (feed && distPlate) {
      const distRect = distPlate.getBoundingClientRect();
      if (distRect.height > 0) {
        const feedGap = Math.max(12, Math.min(22, edge * 0.95));
        feed.style.setProperty('--feed-top', `${Math.round(distRect.bottom + feedGap)}px`);
      }
    }
  }

  /** 标记本帧有小值奖励加分（如极限闪避），在分数板处弹出紧凑 "+得分" 融合特效。 */
  markScoreBonus(): void {
    this.forceBonusPop = true;
  }

  hideRunHud(): void {
    this.hud.classList.add('hidden');
    this.hud.classList.remove('in');
    this.pendingScoreBonus = 0;
    this.forceBonusPop = false;
    this.metricFx.reset();
    this.hint.classList.add('hidden');
    this.hidePause();
  }

  showPause(automatic: boolean): void {
    this.hud.classList.add('is-paused');
    this.metricFx.setPaused(true);
    this.juice?.setPaused(true);
    this.pauseOverlay.classList.remove('hidden', 'counting');
    this.pauseNote.textContent = automatic
      ? '切到后台，已为你自动暂停'
      : '路线、追逐与计时均已冻结';
    this.pauseButton.setAttribute('aria-expanded', 'true');
    void this.pauseOverlay.offsetWidth;
    this.pauseOverlay.classList.add('shown');
    requestAnimationFrame(() => {
      if (this.pauseOverlay.classList.contains('hidden')) return;
      this.root.querySelector<HTMLButtonElement>('#pause-resume')?.focus({ preventScroll: true });
    });
  }

  showResumeCountdown(seconds: number): void {
    this.pauseOverlay.classList.remove('hidden');
    this.pauseOverlay.classList.add('shown', 'counting');
    this.pauseCountdownValue = 0;
    this.updateResumeCountdown(seconds);
    this.pauseCountdown.focus({ preventScroll: true });
  }

  updateResumeCountdown(seconds: number): void {
    const value = Math.max(1, Math.ceil(seconds));
    if (value === this.pauseCountdownValue) return;
    this.pauseCountdownValue = value;
    const number = this.pauseCountdown.querySelector<HTMLElement>('strong');
    if (!number) return;
    number.textContent = String(value);
    number.dataset.text = String(value);
    // Each beat gets its own pop; without the class toggle only the first
    // number would animate and 2/1 would swap as static text.
    number.classList.remove('beat');
    void number.offsetWidth;
    number.classList.add('beat');
  }

  hidePause(): void {
    this.hud.classList.remove('is-paused');
    this.metricFx.setPaused(false);
    this.juice?.setPaused(false);
    const wasVisible = !this.pauseOverlay.classList.contains('hidden');
    this.pauseOverlay.classList.add('hidden');
    this.pauseOverlay.classList.remove('shown', 'counting');
    this.pauseCountdownValue = 0;
    this.pauseButton.setAttribute('aria-expanded', 'false');
    if (wasVisible && !this.hud.classList.contains('hidden')) {
      this.pauseButton.focus({ preventScroll: true });
    }
  }

  setMilestoneVariant(variant: 'burst' | 'compact'): void {
    this.juice?.setMilestoneVariant(variant);
  }

  setRunnerName(name: string, id?: string): void {
    this.runnerName.textContent = name;
    // The ink-sticker skin (HUD, pause, results) takes the selected runner's colour (ink-hud.css `data-runner`).
    if (id) {
      this.root.dataset.runner = id;
      this.metricFx.setRunner(id);
    }
    this.syncResponsiveLayout();
  }

  reset(): void {
    for (const animation of this.bumps.values()) animation.cancel();
    this.bumps.clear();
    this.syncResponsiveLayout();
    this.lastScore = -1;
    this.lastMeterScore = -1;
    this.pendingScoreBonus = 0;
    this.forceBonusPop = false;
    this.lastCoins = -1;
    this.lastMetricDistance = -1;
    this.metricImpactCooldown = 0;
    this.scoreEl.parentElement!.classList.remove('metric-impact');
    this.distanceEl.parentElement!.classList.remove('metric-impact');
    this.metricFx.reset();
    this.juice?.reset();
    this.setValue(this.scoreEl, '0');
    this.setValue(this.coinEl, '0');
    this.setValue(this.distanceEl, '0m');
    this.hidePause();
    this.gameOver.classList.add('hidden');
    this.gameOver.classList.remove('shown');
  }

  update(session: GameSession, dt: number): void {
    // 纯 UI 入口（/ui.html）的模拟 session 没有追击状态，按“未被追击”处理。
    const pursuit = (session as Partial<GameSession>).pursuit;
    // 2026-11-13：追击距离改由顶部圆弧 HUD（chase-hud.ts）显示，旧“逼近 ·秒”徽章不再出现。
    this.pursuitBadge.hidden = true;
    if (pursuit?.threatened || pursuit?.captured) {
      this.hintTimer = 0;
      this.hint.classList.add('hidden');
    }
    const score = Math.floor(session.score);
    const meterScore = Math.floor(session.distance);
    this.updateMetricImpact(session.distance, dt);
    if (score !== this.lastScore) {
      const reduced =
        document.documentElement.classList.contains('reduce-motion') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (this.lastScore < 0 || score < this.lastScore || reduced || this.hud.classList.contains('hidden')) {
        this.pendingScoreBonus = 0;
        this.lastScore = score;
        this.lastMeterScore = meterScore;
        this.setValue(this.scoreEl, format(score));
      } else {
        const delta = score - this.lastScore;
        const meterDelta = this.lastMeterScore >= 0 ? meterScore - this.lastMeterScore : 0;
        const passivePart = meterDelta > 0 && meterDelta <= 5 ? meterDelta : 0;
        const bonusDelta = delta - passivePart;
        this.lastScore = score;
        this.lastMeterScore = meterScore;
        if (bonusDelta >= 50 || (this.forceBonusPop && bonusDelta >= 15)) {
          const compact = bonusDelta < 50;
          this.forceBonusPop = false;
          this.pendingScoreBonus += bonusDelta;
          this.setValue(this.scoreEl, format(Math.max(0, this.lastScore - this.pendingScoreBonus)));
          if (passivePart > 0) this.metricFx.pulseScoreTick(passivePart);
          this.metricFx.spawnScoreGain(
            bonusDelta,
            (absorbed) => {
              this.pendingScoreBonus = Math.max(0, this.pendingScoreBonus - absorbed);
              const merged = Math.max(0, this.lastScore - this.pendingScoreBonus);
              this.setValue(this.scoreEl, format(merged));
              this.metricFx.impact('score', compact ? 'minor' : 'major');
            },
            compact,
          );
        } else {
          this.forceBonusPop = false;
          this.setValue(this.scoreEl, format(Math.max(0, this.lastScore - this.pendingScoreBonus)));
          this.metricFx.pulseScoreTick(delta);
        }
      }
    } else {
      this.lastMeterScore = meterScore;
    }
    if (session.coins !== this.lastCoins) {
      this.setValue(this.coinEl, format(session.coins));
      if (this.lastCoins >= 0) this.bump(this.coinEl, 1.08);
      this.lastCoins = session.coins;
    }
    this.setValue(this.distanceEl, `${format(session.distance)}m`);
    const displayedScore = Math.max(0, score - this.pendingScoreBonus);
    this.juice?.update({
      score: displayedScore, coins: session.coins, distance: session.distance, speed: session.speed,
      pursuit: pursuit ? { gap: pursuit.gap, captured: pursuit.captured } : undefined,
    }, dt);
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hint.classList.add('hidden');
    }
  }

  showGameOver(session: GameSession): void {
    this.hideRunHud();
    const score = format(session.score);
    this.setValue(this.finalScore, score);
    this.finalScore.dataset.size = score.length >= 12 ? 'xl' : score.length >= 8 ? 'long' : 'short';
    this.setValue(this.finalDistance, `${format(session.distance)} m`);
    this.setValue(this.finalCoins, format(session.coins));
    this.setValue(this.bestEl, format(session.bestScore));
    this.hint.classList.add('hidden');
    this.gameOver.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (this.gameOver.classList.contains('hidden')) return;
      this.gameOver.classList.add('shown');
      this.root.querySelector<HTMLButtonElement>('#retry')?.focus({ preventScroll: true });
    });
  }

  hideGameOver(): void {
    this.gameOver.classList.remove('shown');
    this.gameOver.classList.add('hidden');
  }

  beginCutscene(): void {
    this.cutscene.classList.remove('hidden');
    // Flush display:none so the overlay reaches full black even on a dropped first frame.
    void this.cutscene.offsetWidth;
    this.cutscene.classList.add('on');
  }

  /** Source `MenuState.Blackout`: a hard 0.4 s black frame, no fade. */
  beginBlackout(): void {
    this.cutscene.classList.add('instant');
    this.cutscene.classList.remove('hidden');
    void this.cutscene.offsetWidth;
    this.cutscene.classList.add('on');
  }

  endBlackout(): void {
    this.cutscene.classList.remove('on');
    this.cutscene.classList.add('hidden');
    this.cutscene.classList.remove('instant');
  }

  endCutscene(): void {
    this.cutscene.classList.remove('on');
    window.setTimeout(() => this.cutscene.classList.add('hidden'), 420);
  }

  /**
   * 2026-11-01 storyboard placeholder label (shot 1: the villain and the
   * hound are not modelled yet). `null` hides it.
   */
  setStorySlate(title: string | null, detail = ''): void {
    if (!title) {
      this.storySlate.classList.add('hidden');
      return;
    }
    const [label, note] = [this.storySlate.querySelector('b'), this.storySlate.querySelector('span')];
    if (label) label.textContent = title;
    if (note) note.textContent = detail;
    this.storySlate.classList.remove('hidden');
  }

  private fireStart(): void {
    if (!this.startArmed) return;
    this.startArmed = false;
    this.onStart?.();
  }

  private updateMetricImpact(distance: number, dt: number): void {
    const distanceCrossed = this.lastMetricDistance >= 0
      && Math.floor(distance / 250) > Math.floor(this.lastMetricDistance / 250);
    this.lastMetricDistance = distance;
    this.metricImpactCooldown = Math.max(0, this.metricImpactCooldown - dt);
    if (this.hud.classList.contains('hidden') || this.metricImpactCooldown > 0) return;
    if (!distanceCrossed) return;
    const plate = this.distanceEl.parentElement!;
    plate.classList.remove('metric-impact');
    void plate.offsetWidth;
    plate.classList.add('metric-impact');
    this.metricFx.impact('distance', 'minor');
    this.metricImpactCooldown = .65;
  }

  /** Keep the printed ghost layer (`data-text`) in step with the live value. */
  private setValue(element: HTMLElement, text: string): void {
    if (element.dataset.text === text) return;
    element.textContent = text;
    element.dataset.text = text;
    element.style.setProperty('--hud-glyphs', String(text.length));
  }

  private bump(element: HTMLElement, scale: number): void {
    this.bumps.get(element)?.cancel();
    if (document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = element.animate(
      [
        { transform: 'scale(1)' },
        { transform: `scale(${scale})`, offset: 0.35 },
        { transform: 'scale(1)' },
      ],
      { duration: 320, easing: 'cubic-bezier(.22,1.4,.36,1)' },
    );
    this.bumps.set(element, animation);
    const forget = () => { if (this.bumps.get(element) === animation) this.bumps.delete(element); };
    void animation.finished.then(forget, forget);
  }
}

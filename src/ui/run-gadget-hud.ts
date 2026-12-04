import { BADGE_STYLE } from '../config/lobby-fx';
import { REWARDS } from '../config/box-loot';
import { RUN_GADGETS, RUN_GADGET_RULES as R } from '../config/run-gadgets';
import { GADGET_PLUS, SPIKE, ULTIMATE } from '../config/chase-rules';
import type { PursuitState } from '../game/pursuit-state';
import type { RunGadgets } from '../game/run-gadgets';
import type { BadgeView, PropTurntables } from './prop-turntables';
import { CHARGE_MARK, GADGET_MARKS, SPIKE_MARK, STREET_CROWN, STREET_DRIPS } from './run-gadget-art';
import { REWARD_ICONS } from './reward-dock';
import { SpikeAlertFx } from './spike-alert-fx';
import './run-gadgets.css';

/** 大招图标：选角页里的寒霜发射器 / 浮木发射器 / 寻猎蜘蛛。 */
const ULT_MODEL = { nannan: 'nannan-launcher', lulu: 'lulu-launcher', tete: 'tete-spider' } as const;

const NOTICE_ICONS = {
  ...GADGET_MARKS,
  ...REWARD_ICONS,
  spike: SPIKE_MARK,
  frost: '<svg viewBox="0 0 32 32"><path d="M16 3v26M4 9l24 14M4 23 28 9M10 5l6 5 6-5M10 27l6-5 6 5" fill="none" stroke="#15121c" stroke-width="3" stroke-linecap="round"/></svg>',
  fire: '<svg viewBox="0 0 32 32"><path d="M16 29C4 29 3 16 11 11c0 4 1 5 3 6 6-4 3-9 4-13 10 8 12 19 5 23-2 1-4 2-7 2Z" fill="#ff7436" stroke="#15121c" stroke-width="3"/><path d="M16 26c-4 0-5-4 0-8 5 4 5 8 0 8Z" fill="#ffec7f"/></svg>',
  web: '<svg viewBox="0 0 32 32"><g fill="none" stroke="#15121c" stroke-width="2"><circle cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="11"/><path d="M2 16h28M16 2v28M5 5l22 22M5 27 27 5"/></g></svg>',
  emp: '<svg viewBox="0 0 32 32"><path d="m16 1 3 8 9-4-3 9 6 5-9 2-1 9-7-5-8 4 1-9-6-4 8-4 1-8 6 5z" fill="#9eabff" stroke="#15121c" stroke-width="2"/><path d="m16 7-5 10h5l-2 8 8-12h-5l1-6Z" fill="#fff" stroke="#15121c" stroke-width="1.5"/></svg>',
  shell: '<svg viewBox="0 0 32 32"><path d="m12 10 12-2-3 6 8 1-8 4 3 5-13-3z" fill="#ff7739" stroke="#15121c" stroke-width="2"/><path d="M11 8h7v16h-7L3 16z" fill="#ffe166" stroke="#15121c" stroke-width="2.5"/></svg>',
  collectiblePurple: '<svg viewBox="0 0 32 32"><path d="M16 3 26 12 16 29 6 12Z" fill="#c77dff" stroke="#15121c" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 3 20 12 16 29 12 12Z" fill="#f0d4ff" opacity=".7"/></svg>',
  collectibleGold: '<svg viewBox="0 0 32 32"><path d="M16 3 26 12 16 29 6 12Z" fill="#ffc42e" stroke="#15121c" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 3 20 12 16 29 12 12Z" fill="#fff6c4" opacity=".8"/></svg>',
  collectibleRed: '<svg viewBox="0 0 32 32"><path d="M16 3 26 12 16 29 6 12Z" fill="#ff384c" stroke="#15121c" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 3 20 12 16 29 12 12Z" fill="#ffd2d8" opacity=".75"/></svg>',
  backpack: '<svg viewBox="0 0 32 32"><g stroke="#15121c" stroke-width="2.4" stroke-linejoin="round"><path d="M11 9V6a5 5 0 0 1 10 0v3" fill="none"/><rect x="6" y="9" width="20" height="19" rx="5" fill="#e6b064"/><rect x="10" y="18" width="12" height="7" rx="2" fill="#c98e4b"/><rect x="14" y="14" width="4" height="5" rx="1" fill="#ff4757"/></g></svg>',
  chariot: '<svg viewBox="0 0 32 32"><g stroke="#15121c" stroke-width="2.3" stroke-linejoin="round"><rect x="4" y="14" width="24" height="9" rx="3" fill="#ff4757"/><path d="M9 14l3-6h8l3 6z" fill="#ffd447"/><path d="M15 9h12v3H15z" fill="#3a3d4c"/><circle cx="8" cy="24" r="3.2" fill="#2a2d38"/><circle cx="16" cy="24" r="3.2" fill="#2a2d38"/><circle cx="24" cy="24" r="3.2" fill="#2a2d38"/></g></svg>',
};
type NoticeIcon = keyof typeof NOTICE_ICONS;
const NOTICE_ACTIONS = { pickup: '拾取', use: '已使用', hit: '命中', status: '效果' } as const;
type NoticeAction = keyof typeof NOTICE_ACTIONS;
type NoticeDesign = { action: NoticeAction; icon?: NoticeIcon };
const NOTICE_COLORS: Record<NoticeIcon, string> = {
  nannan: RUN_GADGETS.nannan.color, lulu: RUN_GADGETS.lulu.color, tete: RUN_GADGETS.tete.color,
  stim: REWARDS.stim.color, rose: REWARDS.rose.color, toy: REWARDS.toy.color, drone: REWARDS.drone.color,
  spike: '#62e8fb', frost: '#b1edff', fire: '#ffac61', web: '#d7b7ff', emp: '#aaa0ff', shell: '#ffbe60',
  collectiblePurple: '#c77dff', collectibleGold: '#ffc42e', collectibleRed: '#ff4757', backpack: '#f6cc7f',
  chariot: '#ff4b5c',
};

/**
 * Sleek half-cut widening-trapezoid SVG plate (`渐宽梯体 · 半切差色`) with
 * compact hard ink shadow, pulled-back offset contrasting stack, thick
 * `#111018` outline, and clean diagonal dual-tone split without edge clutter.
 */
function trapezoidPlateSvg(className: string, varPrefix: 'toast' | 'effect'): string {
  const ink = `var(--${varPrefix}-ink, #111018)`;
  const body = `var(--${varPrefix}-body, #181625)`;
  const accent = `var(--${varPrefix}-accent, #ffe44d)`;
  const secondary = `var(--${varPrefix}-secondary, #3be8ff)`;
  return `<svg class="${className}" viewBox="0 0 228 54" preserveAspectRatio="none" aria-hidden="true">`
    + `<polygon fill="${ink}" points="8,13 226.5,4.5 220.2,53.2 6,45.5"/>`
    + `<polygon fill="${ink}" points="4.5,10 223,1.5 216.8,49.8 2.5,42.5"/>`
    + `<polygon fill="${secondary}" points="6.5,11.5 220.5,3 214.5,47.5 4.5,40.5"/>`
    + `<polygon fill="${ink}" points="2,8.5 216,0 210,44.5 0,37.5"/>`
    + `<polygon fill="${body}" points="5.2,11.4 212.5,3.4 207,41.2 3.2,34.6"/>`
    + `<polygon fill="${accent}" points="145,6 212.5,3.4 207,41.2 121,38.5"/>`
    + `<polygon fill="${ink}" points="142,6.1 145.6,6 121.6,38.5 118,38.4"/>`
    + '</svg>';
}

type DurationKind = 'fever' | 'burn' | 'freeze' | 'stim' | 'rose';

interface TimerSpec {
  kind: DurationKind;
  icon: NoticeIcon;
  label: string;
  remaining: number;
  total: number;
}

interface TimerDom {
  el: HTMLElement;
  title: HTMLElement;
  time: HTMLElement;
  progInk: SVGPolygonElement;
  progFill: SVGPolygonElement;
  progHi: SVGPolygonElement;
  lastLabel: string;
  lastTime: string;
  lastRatio: number;
}

/**
 * Dual-layer horizontal exclamation bar for timed buffs:
 * - Lower trapezoid stays full width as the dark comic backing track (`下层做底`).
 * - Upper trapezoid sits slightly offset up-left and shrinks right-to-left with a
 *   slanted comic edge and live thick `#111018` outline (`上层做进度`).
 */
function timerPlateSvg(): string {
  const ink = 'var(--effect-ink, #111018)';
  const base = 'var(--effect-base, #1c152e)';
  const fill = 'var(--effect-fill, #ff3df0)';
  const hi = 'var(--effect-hi, #ffe44d)';
  return '<svg class="rg-timer-svg" viewBox="0 0 228 54" preserveAspectRatio="none" aria-hidden="true">'
    + `<polygon fill="${ink}" points="8,13 226.5,4.5 220.2,53.2 6,45.5"/>`
    + `<polygon fill="${ink}" points="4.5,10 223,1.5 216.8,49.8 2.5,42.5"/>`
    + `<polygon fill="${base}" points="7.4,12.4 219.8,4.4 214,46.8 5.2,39.8"/>`
    + '<polygon fill="rgb(0 0 0 / 28%)" points="7.4,12.4 219.8,4.4 219,10.2 6.8,17.8"/>'
    + `<polygon class="rg-timer-prog-ink" fill="${ink}" points="2,8.5 216,0 210,44.5 0,37.5"/>`
    + `<polygon class="rg-timer-prog-fill" fill="${fill}" points="5.2,11.4 212.5,3.4 207,41.2 3.2,34.6"/>`
    + `<polygon class="rg-timer-prog-hi" fill="${hi}" points="199.5,3.9 212.5,3.4 207,41.2 194,40.8"/>`
    + '</svg>';
}

function updateTimerPlate(dom: TimerDom, fraction: number): void {
  const p = Math.max(0, Math.min(1, fraction));
  if (Math.abs(p - dom.lastRatio) < 0.0015) return;
  dom.lastRatio = p;
  if (p <= 0.002) {
    dom.progInk.setAttribute('visibility', 'hidden');
    dom.progFill.setAttribute('visibility', 'hidden');
    dom.progHi.setAttribute('visibility', 'hidden');
    return;
  }
  dom.progInk.setAttribute('visibility', 'visible');
  const sinP = Math.sin(p * Math.PI);
  const oxT = Math.min(216, Math.max(2, 2 + 214 * p + 7 * sinP));
  const oxB = Math.min(210, Math.max(0, 210 * p - 7 * sinP));
  const oyT = 8.5 - 8.5 * ((oxT - 2) / 214);
  const oyB = 37.5 + 7.0 * (oxB / 210);
  dom.progInk.setAttribute('points', `2,8.5 ${oxT.toFixed(1)},${oyT.toFixed(1)} ${oxB.toFixed(1)},${oyB.toFixed(1)} 0,37.5`);

  const ixT = Math.min(212.5, oxT - 3.5);
  const ixB = Math.min(207.0, oxB - 3.0);
  if (ixT <= 5.8 || ixB <= 3.8) {
    dom.progFill.setAttribute('visibility', 'hidden');
    dom.progHi.setAttribute('visibility', 'hidden');
    return;
  }
  dom.progFill.setAttribute('visibility', 'visible');
  dom.progHi.setAttribute('visibility', 'visible');
  const iyT = 11.4 - 8.0 * ((ixT - 5.2) / 207.3);
  const iyB = 34.6 + 6.6 * ((ixB - 3.2) / 203.8);
  dom.progFill.setAttribute('points', `5.2,11.4 ${ixT.toFixed(1)},${iyT.toFixed(1)} ${ixB.toFixed(1)},${iyB.toFixed(1)} 3.2,34.6`);

  const hxT = Math.max(5.2, ixT - 13);
  const hxB = Math.max(3.2, ixB - 13);
  const hyT = 11.4 - 8.0 * ((hxT - 5.2) / 207.3);
  const hyB = 34.6 + 6.6 * ((hxB - 3.2) / 203.8);
  dom.progHi.setAttribute('points', `${hxT.toFixed(1)},${hyT.toFixed(1)} ${ixT.toFixed(1)},${iyT.toFixed(1)} ${ixB.toFixed(1)},${iyB.toFixed(1)} ${hxB.toFixed(1)},${hyB.toFixed(1)}`);
}

/** Runtime-built gadget dock, counters, and gameplay callouts. */
export class RunGadgetHud {
  private readonly root = document.createElement('div');
  private readonly dock: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly model: HTMLCanvasElement;
  private readonly count: HTMLElement;
  private readonly label: HTMLElement;
  private readonly charge: HTMLElement;
  private readonly chargeLabel: HTMLElement;
  private readonly chargeName: HTMLElement;
  private readonly alert: HTMLElement;
  private readonly alertKicker: HTMLElement;
  private readonly alertTitle: HTMLElement;
  private readonly alertSub: HTMLElement;
  private readonly alertTime: HTMLElement;
  private readonly alertFx: SpikeAlertFx;
  private alertView: BadgeView | null = null;
  private readonly boost: HTMLElement;
  private readonly timers = new Map<DurationKind, TimerDom>();
  private readonly timerTotals: Partial<Record<DurationKind, number>> = {};
  private readonly feed: HTMLElement;
  private readonly toastLayer: HTMLElement;
  private readonly zap: HTMLElement;
  private view: BadgeView | null = null;
  private lastKind = '';
  private lastCount = -1;
  private lastSecond = -1;
  private lastPhase = '';
  private lastState = '';
  private charged = false;
  private noticeSeq = 0;
  private readonly touchInput = matchMedia('(pointer: coarse)');
  private readonly motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly glyph: HTMLElement;
  private readonly lock: HTMLElement;

  private readonly ultButton: HTMLButtonElement;
  /** 大招按钮里的 3D 转台：选角页同款发射器 / 寻猎蜘蛛。 */
  private ultView: BadgeView | null = null;

  constructor(host: HTMLElement, use: () => void, private readonly turntables: PropTurntables | null = null, useUltimate: () => void = () => undefined) {
    this.root.className = 'run-gadgets';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="rg-zap" aria-hidden="true"></div>
      <aside class="rg-dock" aria-label="道具栏">
        <span class="rg-dock-tape" aria-hidden="true"></span>
        <span class="rg-dock-tag" aria-hidden="true">items</span>
        <div class="item-dock-slot">
          <button type="button" class="rg-slot" data-state="empty" disabled>
            <span class="rg-well" aria-hidden="true">${STREET_DRIPS}</span>
            <canvas class="rg-model" aria-hidden="true"></canvas>
            <span class="rg-glyph" aria-hidden="true"></span>
            <b class="rg-count" aria-hidden="true">0</b>
            <span class="rg-slot-key" aria-hidden="true">E</span>
            <span class="rg-lock" aria-hidden="true"><b>EMP</b><time></time></span>
          </button>
          <span class="rg-label item-dock-name" aria-hidden="true"></span>
        </div>
        <div class="item-dock-slot">
          <button type="button" class="rg-charge" aria-label="大招充能 0%">
            <svg class="rg-charge-ring" viewBox="0 0 48 48" aria-hidden="true">
              <circle class="rg-charge-track" cx="24" cy="24" r="19" pathLength="100"/>
              <circle class="rg-charge-fill" cx="24" cy="24" r="19" pathLength="100"/>
            </svg>
            <canvas class="pp-model" aria-hidden="true"></canvas><span class="pp-ring" aria-hidden="true"></span>
            <span class="rg-charge-icon" aria-hidden="true">${CHARGE_MARK}</span>
            <span class="rg-charge-crown" aria-hidden="true">${STREET_CROWN}</span>
            <span class="rg-slot-key" aria-hidden="true">Q</span>
            <span class="rg-charge-label" aria-hidden="true">0%</span>
          </button>
          <span class="rg-charge-name item-dock-name" aria-hidden="true"></span>
        </div>
      </aside>
      <div class="rg-alert" role="alert" hidden>
        <span class="rg-alert-icon" aria-hidden="true">
          <span class="rg-alert-prop">
            <canvas class="rg-alert-model"></canvas><span class="rg-alert-glyph">${SPIKE_MARK}</span>
          </span>
          <i class="rg-alert-urgent">!!</i>
        </span>
        <div class="rg-alert-plate">
          <span class="rg-alert-kicker" aria-hidden="true">WARNING</span>
          <span class="rg-alert-flare" aria-hidden="true"><i></i></span>
          <div class="rg-alert-copy"><b></b><span></span></div>
          <time class="rg-alert-time" aria-hidden="true"></time>
          <i class="rg-alert-track" aria-hidden="true"></i>
        </div>
        <svg class="rg-alert-electric" viewBox="-12 -14 376 92" aria-hidden="true">
          <g class="rg-arc-ink"></g>
          <g class="rg-arc-red"></g>
          <g class="rg-arc-cyan"></g>
          <g class="rg-arc-core"></g>
          <g class="rg-arc-sparks"></g>
        </svg>
      </div>
      <div class="rg-feed" hidden>
        <div class="rg-toasts" role="status" aria-live="polite"></div>
        <div class="rg-boost" hidden></div>
      </div>
    `;
    const query = <T extends HTMLElement>(selector: string) => this.root.querySelector<T>(selector)!;
    this.dock = query('.rg-dock');
    this.button = query('.rg-slot');
    this.model = query('.rg-model');
    this.glyph = query('.rg-glyph');
    this.count = query('.rg-count');
    this.label = query('.rg-label');
    this.charge = query('.rg-charge');
    this.ultButton = this.charge as HTMLButtonElement;
    this.ultButton.addEventListener('click', useUltimate);
    this.lock = query('.rg-lock');
    this.chargeLabel = query('.rg-charge-label');
    this.chargeName = query('.rg-charge-name');
    this.alert = query('.rg-alert');
    this.alertKicker = query('.rg-alert-kicker');
    this.alertTitle = query('.rg-alert-copy b');
    this.alertSub = query('.rg-alert-copy span');
    this.alertTime = query('.rg-alert-time');
    this.alertFx = new SpikeAlertFx(this.alert, () => this.reduced());
    this.boost = query('.rg-boost');
    this.feed = query('.rg-feed');
    this.toastLayer = query('.rg-toasts');
    this.feed.dataset.ui04 = 'exclaim';
    this.zap = query('.rg-zap');
    this.button.addEventListener('pointerdown', () => this.button.classList.add('is-pressed'));
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) this.button.addEventListener(end, () => this.button.classList.remove('is-pressed'));
    this.button.addEventListener('click', use);
    host.appendChild(this.root);
    const callouts = host.querySelector('.run-callouts');
    (callouts ?? this.root).append(this.alert);
    (callouts?.parentElement ?? this.root).append(this.feed);
    if (turntables?.available) {
      this.view = turntables.attach(this.model, this.button, { overhang: BADGE_STYLE.overhang * .96, lift: .02 });
      const alertIcon = this.alert.querySelector<HTMLElement>('.rg-alert-icon')!;
      const alertModel = this.alert.querySelector<HTMLCanvasElement>('.rg-alert-model')!;
      this.alertView = turntables.attach(alertModel, alertIcon, { overhang: .88, lift: 0 });
      turntables.setKey(this.alertView, 'jifeng-spike', .78);
      const prev = turntables.onReadyChange;
      turntables.onReadyChange = (view) => {
        prev?.(view);
        if (view === this.view) this.button.classList.toggle('is-model', view.ready);
        if (view === this.ultView) this.charge.classList.toggle('is-model', view.ready);
        if (view === this.alertView) alertIcon.classList.toggle('is-model', view.ready);
      };
      this.ultView = turntables.attach(query<HTMLCanvasElement>('.rg-charge canvas.pp-model') as unknown as HTMLCanvasElement, query('.rg-charge .pp-ring'), { overhang: BADGE_STYLE.overhang * 1.04, lift: .02 });
    } else {
      this.root.classList.add('no-badge-gl');
    }
  }

  private reduced(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || this.motionPreference.matches;
  }

  notice(text: string, _clock: number, duration = 1.35, tone: 'ok' | 'warn' | 'info' | 'score' = 'info', design: NoticeDesign = { action: 'status' }): void {
    const el = document.createElement('div');
    el.classList.add('rg-toast', 'rg-toast--' + tone);
    el.dataset.action = design.action;
    if (design.action === 'pickup' && design.icon && design.icon in RUN_GADGETS) {
      el.classList.add('rg-toast--runner-pickup');
    }
    const tilts = ['-1.4deg', '1.1deg', '-0.9deg', '1.3deg'];
    el.style.setProperty('--toast-tilt', tilts[this.noticeSeq % tilts.length]);
    this.noticeSeq += 1;

    const icon = document.createElement('span');
    icon.className = 'rg-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = design.icon ? NOTICE_ICONS[design.icon] : CHARGE_MARK;
    if (design.icon) el.style.setProperty('--notice-ink', NOTICE_COLORS[design.icon]);

    const body = document.createElement('div');
    body.className = 'rg-toast-body';
    const tag = document.createElement('small');
    tag.className = 'rg-toast-tag';
    tag.textContent = NOTICE_ACTIONS[design.action];

    const detailBreak = text.indexOf(' · ');
    let headline = detailBreak < 0 ? text : text.slice(0, detailBreak);
    let plusText = '';
    if (design.action === 'pickup') {
      const plusMatch = headline.match(/^(.*?)\s+(\+\d+)$/);
      if (plusMatch) {
        headline = plusMatch[1];
        plusText = plusMatch[2];
      }
    }

    const row = document.createElement('div');
    row.className = 'rg-toast-row';

    const barWrap = document.createElement('div');
    barWrap.className = 'rg-toast-bar-wrap';
    const bg = document.createElement('span');
    bg.className = 'rg-toast-bg';
    bg.setAttribute('aria-hidden', 'true');
    bg.innerHTML = trapezoidPlateSvg('rg-toast-svg', 'toast');

    const copy = document.createElement('div');
    copy.className = 'rg-toast-copy';
    const message = document.createElement('b');
    message.className = 'rg-toast-title';
    message.textContent = headline;
    copy.append(message);
    if (detailBreak >= 0) {
      const detail = document.createElement('span');
      detail.className = 'rg-toast-detail';
      detail.textContent = text.slice(detailBreak + 3);
      copy.appendChild(detail);
    }

    barWrap.append(bg, copy);
    row.append(barWrap);
    if (plusText) {
      const plus = document.createElement('b');
      plus.className = 'rg-toast-plus';
      plus.textContent = plusText;
      row.append(plus);
    }
    body.append(tag, row);
    el.append(icon, body);
    el.style.setProperty('--life', Math.max(1.35, duration) + 's');
    this.toastLayer.prepend(el);
    while (this.toastLayer.children.length > 2) this.toastLayer.lastElementChild?.remove();
    el.addEventListener('animationend', ({ animationName, target }) => {
      if (target === el && animationName.startsWith('rg-toast-out')) el.remove();
    });
  }

  collect(): void {
    if (!this.root.hidden) this.bounceSlot();
  }

  private bounceSlot(): void {
    if (this.reduced()) return;
    this.button.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.08) rotate(-4deg)', offset: .3 }, { transform: 'scale(.9) rotate(3deg)', offset: .6 }, { transform: 'scale(1)' }],
      { duration: 420, easing: 'ease-out' },
    );
    this.dock.classList.remove('is-splash');
    void this.dock.offsetWidth;
    this.dock.classList.add('is-splash');
  }

  /** 使用道具时槽位下压后弹起。 */
  used(): void {
    if (!this.reduced()) {
      this.button.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(.78) rotate(4deg)', offset: .25 }, { transform: 'scale(1.07) rotate(-3deg)', offset: .6 }, { transform: 'scale(1)' }],
        { duration: 380, easing: 'ease-out' },
      );
    }
  }

  /** 电刺命中：保留屏幕边沿电光。 */
  spikeHit(_clock: number): void {
    this.zap.classList.remove('on');
    void this.zap.offsetWidth;
    this.zap.classList.add('on');
  }

  /** 极限闪避充能奖励：直接在 Q 充能技能图标处弹出紧凑 "+2%~+3%" 微反馈并轻弹图标。 */
  pulseChargeGain(fraction: number): void {
    if (this.root.hidden) return;
    const pct = Math.max(1, Math.round(fraction * 200) / 2);
    const text = `+${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;

    const existing = this.charge.querySelectorAll('.rg-charge-pop');
    if (existing.length >= 2) existing[0].remove();

    const pop = document.createElement('span');
    pop.className = 'rg-charge-pop';
    pop.setAttribute('aria-hidden', 'true');
    pop.textContent = text;
    pop.addEventListener('animationend', () => pop.remove(), { once: true });
    this.charge.appendChild(pop);

    if (!this.reduced()) {
      this.charge.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.13, 0.90)', offset: 0.28 },
          { transform: 'scale(0.95, 1.07)', offset: 0.62 },
          { transform: 'scale(1)' },
        ],
        { duration: 280, easing: 'ease-out' },
      );
    }
  }

  get dockElement(): HTMLElement { return this.dock; }

  mountBuffs(buffs: HTMLElement): void { this.feed.append(buffs); }

  private finishHideAlert(): void {
    this.alert.classList.remove('is-leaving');
    this.alert.hidden = true;
    this.alert.removeAttribute('aria-hidden');
    if (this.alertView) {
      this.turntables?.setEnabled(this.alertView, false);
    }
  }

  private showAlert(visible: boolean, animateExit = false): void {
    if (!visible && animateExit && !this.alert.hidden && !this.reduced()) {
      if (!this.alert.classList.contains('is-leaving')) {
        this.alert.classList.add('is-leaving');
        this.alert.setAttribute('aria-hidden', 'true');
        this.alertFx.playExit(() => this.finishHideAlert());
      }
    } else {
      if (!visible) this.alertFx.reset();
      this.alert.classList.remove('is-leaving');
      this.alert.hidden = !visible;
      if (visible) this.alert.removeAttribute('aria-hidden');
    }
    if (this.alertView) {
      if (visible) this.turntables?.setStill?.(this.alertView, this.reduced());
      this.turntables?.setEnabled(this.alertView, visible && !this.root.classList.contains('is-paused'));
    }
  }

  update(state: RunGadgets, active: boolean, pursuit?: PursuitState): void {
    const wasHidden = this.root.hidden;
    this.root.hidden = !active;
    if (this.view && this.turntables) {
      this.turntables.setEnabled(this.view, active && state.inventory > 0);
    }
    if (this.ultView && this.turntables) {
      this.turntables.setEnabled(this.ultView, active);
      this.turntables.setStill?.(this.ultView, !state.ultReady);
    }
    this.feed.hidden = !active;
    if (!active) {
      this.showAlert(false);
      return;
    }
    if (wasHidden && this.view) this.turntables?.start();
    const spec = RUN_GADGETS[state.kind];
    if (state.kind !== this.lastKind) {
      this.lastKind = state.kind;
      this.root.dataset.kind = state.kind;
      this.root.style.setProperty('--gadget', spec.color);
      this.dock.style.setProperty('--gadget', spec.color);
      this.glyph.innerHTML = GADGET_MARKS[state.kind];
      if (this.view) this.turntables?.setKey(this.view, spec.key);
      if (this.ultView) this.turntables?.setKey(this.ultView, ULT_MODEL[state.kind]);
    }
    const warning = state.phase === 'warning';
    // 2026-11-13：预警只是提示，投出后的 2 s 才能反制。
    const counter = state.canCounter;
    const locked = state.lockRemaining > 0;
    const mode = locked ? 'EMP 锁定' : counter ? (state.canUse ? '反制!' : '技能施放中') : warning ? '等它投出' : state.burnRemaining > 0 ? '燃烧中' : state.feverRemaining > 0 ? 'FEVER' : state.freezeRemaining > 0 ? '冰封中' : '点击释放';
    this.button.disabled = !state.canUse;
    const slotState = !state.inventory ? 'empty' : locked ? 'locked' : state.canUse ? counter ? 'counter' : 'ready' : 'held';
    if (slotState !== this.lastState) {
      this.lastState = slotState;
      this.button.dataset.state = slotState;
    }
    this.button.setAttribute('aria-label', `${spec.name}，库存 ${state.inventory}，${mode}`);
    this.button.title = `${spec.name} · ${mode}（E）`;
    if (state.inventory !== this.lastCount) {
      const up = state.inventory > this.lastCount && this.lastCount >= 0;
      this.lastCount = state.inventory;
      this.count.textContent = `×${state.inventory}`;
      this.count.classList.remove('flip-up', 'flip-down');
      void this.count.offsetWidth;
      if (this.lastCount >= 0) this.count.classList.add(up ? 'flip-up' : 'flip-down');
    }
    const name = state.inventory ? spec.name : '';
    if (this.label.textContent !== name) this.label.textContent = name;
    this.dock.dataset.warning = String(counter);
    this.dock.dataset.locked = String(locked);
    if (locked) this.lock.querySelector('time')!.textContent = `${Math.ceil(state.lockRemaining)}s`;

    // Charge follows the gameplay cooldown.
    const percentage = Math.floor(state.charge * 100);
    this.charge.style.setProperty('--charge', String(percentage));
    const ready = percentage === 100;
    this.charge.dataset.ready = String(ready);
    const charge = ready ? 'MAX' : percentage + '%';
    if (this.chargeLabel.textContent !== charge) this.chargeLabel.textContent = charge;
    const ultName = ULTIMATE[state.kind].name;
    if (this.chargeName.textContent !== ultName) this.chargeName.textContent = ultName;
    this.charge.title = ready ? `${ultName} · 点击或按 Q` : `${ultName} 充能 ${percentage}%`;
    this.ultButton.disabled = !state.ultReady;
    this.ultButton.setAttribute('aria-label', `大招 ${ultName}，充能 ${percentage}%`);
    if (!ready) this.charged = false;
    if (ready && !this.charged) {
      this.charged = true;
      this.charge.classList.remove('flash');
      void this.charge.offsetWidth;
      this.charge.classList.add('flash');
    }

    // The two telegraph phases share a stable fixed landmark and use distinct icon and timer treatments.
    const wasLeaving = this.alert.classList.contains('is-leaving');
    this.showAlert(state.phase !== 'quiet', true);
    if (state.phase !== 'quiet') {
      const phaseChanged = state.phase !== this.lastPhase || wasLeaving;
      this.alert.dataset.phase = state.phase;
      const second = Math.max(1, Math.ceil(state.remaining - 1e-6));
      const kicker = warning ? 'WARNING // 预警' : 'LIVE // 拦截!';
      const title = warning ? '电刺预警' : '电刺已投出';
      const counterHint = this.touchInput.matches ? '点专属道具拦截' : '点专属道具或按 E 拦截';
      const hint = warning ? '投出后 ' + SPIKE.flightSeconds + ' 秒可拦截'
        : locked ? 'EMP 锁定专属道具' : !state.inventory ? '专属道具已用空'
          : !state.canUse ? '技能施放中' : counterHint;
      if (this.alertKicker.textContent !== kicker) this.alertKicker.textContent = kicker;
      if (this.alertTitle.textContent !== title) this.alertTitle.textContent = title;
      if (this.alertSub.textContent !== hint) this.alertSub.textContent = hint;
      if (second !== this.lastSecond || phaseChanged) {
        this.lastSecond = second;
        this.alertTime.textContent = String(second);
        if (!phaseChanged) this.alertFx.pulseSecond();
      }
      this.alert.style.setProperty('--remaining', String(state.remaining / (warning ? SPIKE.warningSeconds : SPIKE.flightSeconds)));
      if (phaseChanged) {
        if (warning) {
          this.alertFx.playWarningIn();
        } else {
          this.alertFx.playFlightShift(this.lastPhase === 'warning' && !wasLeaving);
        }
      }
    } else {
      this.lastSecond = -1;
    }
    this.lastPhase = state.phase;

    const activeTimers: TimerSpec[] = [];
    if (state.feverRemaining > 0) {
      activeTimers.push({
        kind: 'fever',
        icon: 'tete',
        label: `FEVER! ×${R.feverCoinMultiplier}`,
        remaining: state.feverRemaining,
        total: Math.max(state.feverSeconds, state.feverRemaining),
      });
    }
    if (state.burnRemaining > 0) {
      activeTimers.push({
        kind: 'burn',
        icon: 'fire',
        label: `烧光光! ×${R.clearMultiplier}`,
        remaining: state.burnRemaining,
        total: Math.max(R.burnSeconds, state.burnRemaining),
      });
    }
    if (state.freezeRemaining > 0) {
      activeTimers.push({
        kind: 'freeze',
        icon: 'frost',
        label: '极寒冰封',
        remaining: state.freezeRemaining,
        total: Math.max(GADGET_PLUS.freezeSeconds, state.freezeRemaining),
      });
    }
    if (pursuit && pursuit.immuneRemaining > 0) {
      const base = REWARDS.stim.seconds ?? 10;
      const total = Math.max(this.timerTotals.stim ?? base, pursuit.immuneRemaining);
      this.timerTotals.stim = total;
      activeTimers.push({
        kind: 'stim',
        icon: 'stim',
        label: '激素免疫',
        remaining: pursuit.immuneRemaining,
        total,
      });
    } else {
      delete this.timerTotals.stim;
    }
    if (pursuit && pursuit.roseRemaining > 0) {
      const base = REWARDS.rose.seconds ?? 20;
      const total = Math.max(this.timerTotals.rose ?? base, pursuit.roseRemaining);
      this.timerTotals.rose = total;
      activeTimers.push({
        kind: 'rose',
        icon: 'rose',
        label: '花来加速',
        remaining: pursuit.roseRemaining,
        total,
      });
    } else {
      delete this.timerTotals.rose;
    }

    this.syncDurationTimers(activeTimers);
  }

  private syncDurationTimers(specs: readonly TimerSpec[]): void {
    const activeSet = new Set<DurationKind>(specs.map(s => s.kind));
    for (const [kind, dom] of this.timers) {
      if (!activeSet.has(kind)) {
        dom.el.remove();
        this.timers.delete(kind);
      }
    }
    this.boost.hidden = specs.length === 0;
    for (const spec of specs) {
      let dom = this.timers.get(spec.kind);
      if (!dom) {
        dom = this.createTimerDom(spec);
        this.timers.set(spec.kind, dom);
        this.boost.appendChild(dom.el);
      }
      if (dom.lastLabel !== spec.label) {
        dom.lastLabel = spec.label;
        dom.title.textContent = spec.label;
      }
      const timeText = `${spec.remaining.toFixed(1)}s`;
      if (dom.lastTime !== timeText) {
        dom.lastTime = timeText;
        dom.time.textContent = timeText;
      }
      const low = String(spec.remaining < 1.6);
      if (dom.el.dataset.low !== low) dom.el.dataset.low = low;
      updateTimerPlate(dom, spec.total > 0 ? spec.remaining / spec.total : 0);
    }
  }

  private createTimerDom(spec: TimerSpec): TimerDom {
    const el = document.createElement('div');
    el.className = 'rg-timer';
    el.dataset.kind = spec.kind;
    el.innerHTML = `
      <span class="rg-timer-icon" aria-hidden="true">${NOTICE_ICONS[spec.icon]}</span>
      <div class="rg-timer-bar-wrap">
        <span class="rg-timer-bg" aria-hidden="true">${timerPlateSvg()}</span>
        <div class="rg-timer-copy">
          <b class="rg-timer-title"></b>
          <time class="rg-timer-time"></time>
        </div>
      </div>
    `;
    return {
      el,
      title: el.querySelector<HTMLElement>('.rg-timer-title')!,
      time: el.querySelector<HTMLElement>('.rg-timer-time')!,
      progInk: el.querySelector<SVGPolygonElement>('.rg-timer-prog-ink')!,
      progFill: el.querySelector<SVGPolygonElement>('.rg-timer-prog-fill')!,
      progHi: el.querySelector<SVGPolygonElement>('.rg-timer-prog-hi')!,
      lastLabel: '',
      lastTime: '',
      lastRatio: -1,
    };
  }

  reset(): void {
    this.charged = false;
    this.lastCount = -1;
    this.lastSecond = -1;
    this.lastPhase = '';
    this.lastState = '';
    this.toastLayer.replaceChildren();
    this.boost.replaceChildren();
    this.boost.hidden = true;
    this.timers.clear();
    delete this.timerTotals.stim;
    delete this.timerTotals.rose;
    this.zap.classList.remove('on');
    this.charge.classList.remove('flash');
    for (const pop of this.charge.querySelectorAll('.rg-charge-pop')) pop.remove();
    this.showAlert(false);
    this.feed.hidden = true;
    this.root.hidden = true;
    if (this.view) this.turntables?.setEnabled(this.view, false);
    if (this.ultView) this.turntables?.setEnabled(this.ultView, false);
  }

  /** 跑局结束 / 回大厅：转台停下，交还给选角页。 */
  release(): void {
    if (this.view) this.turntables?.setEnabled(this.view, false);
    this.showAlert(false);
  }

  setPaused(paused: boolean): void {
    this.root.inert = paused;
    this.root.classList.toggle('is-paused', paused);
    this.alertFx.setPaused(paused);
    // 暂停时转台也停住，与“世界整体冻结”一致。
    if (this.view) this.turntables?.setEnabled(this.view, !paused && this.lastCount > 0);
    if (this.ultView) this.turntables?.setStill?.(this.ultView, paused || !this.charged);
    if (this.alertView) {
      this.turntables?.setEnabled(this.alertView, !paused && !this.alert.hidden && !this.alert.classList.contains('is-leaving'));
    }
  }

  dispose(): void {
    this.alertFx.dispose();
    this.alert.remove();
    this.feed.remove();
    this.root.remove();
  }
}

import { CHASE } from '../config/chase-rules';
import type { RunGadgetId } from '../config/run-gadgets';
import type { MarkerKind } from '../game/pursuit-state';
import type { GameSession } from '../game/session';
import './chase-hud.css';

/** The chase track and all its markers share the same quadratic arc. */
const ARC = { W: 360, H: 92, P0: { x: 25, y: 72 }, P1: { x: 180, y: 0 }, P2: { x: 335, y: 72 } };
const RUNNER_T = .8;
const FAR = CHASE.hudFarGap;

function arcPoint(t: number): { x: number; y: number; angle: number } {
  const { P0, P1, P2 } = ARC;
  const u = 1 - t;
  const x = u * u * P0.x + 2 * u * t * P1.x + t * t * P2.x;
  const y = u * u * P0.y + 2 * u * t * P1.y + t * t * P2.y;
  const dx = 2 * u * (P1.x - P0.x) + 2 * t * (P2.x - P1.x);
  const dy = 2 * u * (P1.y - P0.y) + 2 * t * (P2.y - P1.y);
  return { x, y, angle: Math.atan2(dy, dx) * 180 / Math.PI };
}
/** 距离（m）→ 弧线参数：0 m 贴着角色，≥ 200 m 停在左端。 */
function gapT(gap: number, range: number = FAR): number {
  return RUNNER_T - (RUNNER_T - .035) * Math.min(1, Math.max(0, gap) / range);
}

const MARKER_ICONS: Record<MarkerKind, string> = {
  frost: `<svg viewBox="0 0 32 32"><g stroke="#15121c" stroke-width="5" stroke-linecap="round">${[0, 60, 120].map(a => `<path transform="rotate(${a} 16 16)" d="M16 3v26M10 6l6 5 6-5M10 26l6-5 6 5"/>`).join('')}</g><g stroke="#e8fbff" stroke-width="2.4" stroke-linecap="round" fill="none">${[0, 60, 120].map(a => `<path transform="rotate(${a} 16 16)" d="M16 3v26M10 6l6 5 6-5M10 26l6-5 6 5"/>`).join('')}</g></svg>`,
  fire: `<svg viewBox="0 0 32 32"><path d="M16 30c-8 0-11-6-9-12 1-4 4-6 4-11 4 2 6 6 5 9 2-1 3-3 3-6 5 4 7 9 6 13-1 5-4 7-9 7z" fill="#ff6a1a" stroke="#15121c" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 27c-3 0-5-2-4-6 1-2 2-3 2-5 3 2 4 4 3 6 1 0 2-1 2-2 2 2 2 4 1 5-1 1-2 2-4 2z" fill="#ffd43a"/></svg>`,
  web: `<svg viewBox="0 0 32 32" fill="none" stroke="#15121c" stroke-linecap="round"><g stroke-width="2.2">${[0, 45, 90, 135].map(a => `<path transform="rotate(${a} 16 16)" d="M16 2v28"/>`).join('')}</g><g stroke-width="1.8"><circle cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="9.5"/><circle cx="16" cy="16" r="13.5"/></g><circle cx="16" cy="16" r="3.4" fill="#15121c"/></svg>`,
  toy: `<svg viewBox="0 0 32 32"><circle cx="16" cy="13" r="8" fill="#ffe2d0" stroke="#15121c" stroke-width="2.4"/><path d="M8 12a8 8 0 0 1 16 0c-3-2-5-2-8 0-3-2-5-2-8 0z" fill="#ff9ad5" stroke="#15121c" stroke-width="2"/><rect x="11" y="20" width="10" height="9" rx="4" fill="#b9a2ff" stroke="#15121c" stroke-width="2.4"/><circle cx="13" cy="14" r="1.2" fill="#15121c"/><circle cx="19" cy="14" r="1.2" fill="#15121c"/></svg>`,
};
const SHELL_ICON = '<svg viewBox="0 0 38 26" aria-hidden="true"><path d="M17 7h16l-5 5 7 3-9 1 5 4H16" fill="#ff873a" stroke="#15121c" stroke-width="2"/><path d="M12 5h10v16H12L3 13Z" fill="#ffe166" stroke="#15121c" stroke-width="3" stroke-linejoin="round"/><path d="M17 7v12M8 12h7" stroke="#ab350e" stroke-width="2" stroke-linecap="round"/></svg>';
const HOLD_ICONS = { ...MARKER_ICONS, shell: SHELL_ICON };

type MarkerEl = { el: HTMLElement; kind: MarkerKind; t: number };

export class ChaseHud {
  private readonly root = document.createElement('div');
  private readonly chaser: HTMLElement;
  private readonly runner: HTMLElement;
  private readonly heat: SVGPathElement;
  private readonly leader: SVGLineElement;
  private readonly meters: HTMLElement;
  private readonly heldWord: HTMLElement;
  private readonly shell: HTMLElement;
  private readonly trend: HTMLElement;
  private readonly hold: HTMLElement;
  private readonly markerLayer: HTMLElement;
  private readonly markers = new Map<number, MarkerEl>();
  private shown = false;
  private lastTens = -1;
  private lastMeters = -1;
  private lastDangerZone = 0;
  private lastCharacter = '';
  private smoothGap: number = CHASE.startGap;
  private lastHold = '';

  constructor(host: HTMLElement) {
    this.root.className = 'chase-hud';
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-label', '疾风追击距离');
    const { W, H, P0, P2 } = ARC;
    const path = `M${ARC.P0.x} ${ARC.P0.y} Q${ARC.P1.x} ${ARC.P1.y} ${ARC.P2.x} ${ARC.P2.y}`;
    this.root.innerHTML = `
      <div class="ch-plate" aria-hidden="true"></div>
      <svg class="ch-arc" viewBox="0 0 ${W} ${H}" aria-hidden="true">
        <defs>
          <linearGradient id="ch-heat" x1="0" x2="1">
            <stop offset="0" stop-color="#ff3b4e"/><stop offset=".6" stop-color="#ff8a2a"/><stop offset="1" stop-color="var(--ra, #2f6bff)"/>
          </linearGradient>
        </defs>
        <path class="ch-shadow" d="${path}" pathLength="100"/>
        <path class="ch-ink" d="${path}" pathLength="100"/>
        <path class="ch-key" d="${path}" pathLength="100"/>
        <path class="ch-track" d="${path}" pathLength="100"/>
        <path class="ch-heat" d="${path}" pathLength="100"/>
        <path class="ch-ticks" d="${path}" pathLength="100"/>
        <circle class="ch-end ch-end--l" cx="${P0.x}" cy="${P0.y}" r="6"/>
        <circle class="ch-end ch-end--r" cx="${P2.x}" cy="${P2.y}" r="6"/>
        <line class="ch-leader"/>
      </svg>
      <div class="ch-markers"></div>
      <div class="ch-icon ch-chaser"><i class="ch-sprite" data-id="jifeng"></i><span class="ch-dust"></span><b class="ch-hold"></b></div>
      <div class="ch-icon ch-runner"><i class="ch-sprite" data-id="nannan"></i><span class="ch-speed"></span><span class="ch-dust"></span></div>
      <span class="ch-shell" aria-hidden="true" hidden>${SHELL_ICON}</span>
      <div class="ch-readout">
        <span class="ch-trend" aria-hidden="true"></span>
        <b class="ch-meters"><span>100</span><small>m</small></b>
        <strong class="ch-held-word" hidden>STOP</strong>
      </div>
    `;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.chaser = q('.ch-chaser');
    this.runner = q('.ch-runner');
    this.heat = q('.ch-heat');
    this.leader = q('.ch-leader');
    this.meters = q('.ch-meters');
    this.heldWord = q('.ch-held-word');
    this.shell = q('.ch-shell');
    this.trend = q('.ch-trend');
    this.hold = q('.ch-hold');
    this.markerLayer = q('.ch-markers');
    host.appendChild(this.root);
  }

  private reduced(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private place(el: HTMLElement, t: number, lift = 0): void {
    const p = arcPoint(t);
    el.style.setProperty('--x', `${(p.x / ARC.W) * 100}%`);
    el.style.setProperty('--y', `${((p.y - lift) / ARC.H) * 100}%`);
    el.style.setProperty('--a', `${p.angle.toFixed(1)}deg`);
  }

  /** 大招开始：角色剪影跳一下。 */
  ultimate(_kind: RunGadgetId): void {
    if (this.reduced()) return;
    this.runner.classList.remove('is-cast'); void this.runner.offsetWidth; this.runner.classList.add('is-cast');
  }

  markerPlaced(kind: MarkerKind): void {
    // 实际位置在 update 里按标记距离算；这里只给新标记一个“从角色身上飞出”的起点。
    this.root.dataset.lastMarker = kind;
  }

  markerHit(kind: MarkerKind): void {
    if (this.reduced()) return;
    this.chaser.classList.remove('is-hit'); void this.chaser.offsetWidth; this.chaser.classList.add('is-hit');
    this.chaser.dataset.hitKind = kind;
  }

  update(session: GameSession, active: boolean, dt: number): void {
    if (!active) {
      if (this.shown) { this.root.hidden = true; this.shown = false; this.root.classList.remove('is-in'); }
      return;
    }
    if (!this.shown) {
      this.shown = true;
      this.root.hidden = false;
      this.root.classList.remove('is-in'); void this.root.offsetWidth; this.root.classList.add('is-in');
    }
    const pursuit = session.pursuit;
    const character = (document.querySelector('#ui') as HTMLElement | null)?.dataset.runner ?? 'nannan';
    if (character !== this.lastCharacter) {
      this.lastCharacter = character;
      this.runner.querySelector('.ch-sprite')!.setAttribute('data-id', character);
    }
    const gap = Math.max(0, pursuit.gap);
    const shell = pursuit.chaseShell;
    const range = shell ? Math.max(FAR, shell.initialGap) : FAR;
    const trackGap = shell ? shell.origin - pursuit.chaserDistance : gap;
    this.smoothGap += (trackGap - this.smoothGap) * (1 - Math.exp(-dt * 10));
    // Use the launch point for both glyphs so they meet on the same arc
    // even while the displayed runner-to-chaser gap is growing.
    const tChaser = shell ? gapT(trackGap, range) : gapT(this.smoothGap);
    this.place(this.runner, RUNNER_T, 0);
    // Preserve the chaser's along-track position while lifting its silhouette above the runner at close range.
    const lift = Math.max(0, 1 - this.smoothGap / 72) * 56;
    this.place(this.chaser, tChaser, lift);
    this.leader.style.opacity = lift > 4 ? '1' : '0';
    const track = arcPoint(tChaser);
    this.leader.setAttribute('x1', String(track.x));
    this.leader.setAttribute('x2', String(track.x));
    this.leader.setAttribute('y1', String(track.y));
    this.leader.setAttribute('y2', String(track.y - lift));
    // 疾风与角色之间那一段弧线变成“热区”：越近越红、越抖。
    const danger = 1 - Math.min(1, gap / 60);
    const gapRatio = Math.max(0, Math.min(1, 1 - gap / FAR));
    this.heat.style.strokeDasharray = `${((RUNNER_T - tChaser) * 100).toFixed(2)} 200`;
    this.heat.style.strokeDashoffset = `${(-tChaser * 100).toFixed(2)}`;
    this.root.style.setProperty('--danger', danger.toFixed(3));
    this.root.style.setProperty('--gap-ratio', gapRatio.toFixed(3));
    const speedFactor = Math.max(0.45, Math.min(1.6, 18 / Math.max(8, session.speed)));
    this.root.style.setProperty('--tick-dur', `${(speedFactor * 0.72).toFixed(2)}s`);
    this.root.dataset.danger = danger > .72 ? 'high' : danger > .35 ? 'mid' : 'low';
    // 靠近 / 拉开的箭头与胶囊联动
    const closing = pursuit.chaserSpeed - session.speed;
    const trend = pursuit.chaserHold ? 'held' : closing > .4 ? 'closing' : closing < -.4 ? 'away' : 'even';
    this.trend.dataset.trend = trend;
    this.root.dataset.trend = trend;
    this.heldWord.hidden = trend !== 'held';
    // 疾风被困的状态贴纸
    const hold = pursuit.chaserHold?.kind ?? '';
    if (hold !== this.lastHold) {
      this.lastHold = hold;
      this.chaser.dataset.hold = hold;
      this.hold.innerHTML = hold ? HOLD_ICONS[hold] : '';
    }
    this.chaser.dataset.running = String(pursuit.chaserSpeed > .2);
    this.runner.dataset.running = String(session.speed > .5);
    this.runner.dataset.status = pursuit.dominant?.kind ?? (pursuit.roseRemaining > 0 ? 'rose' : '');
    // 米数与实时距离变化交互反馈
    const meters = Math.ceil(gap);
    const near = gap < FAR;
    this.root.dataset.range = near ? 'near' : 'far';
    this.meters.querySelector('span')!.textContent = String(meters);
    this.shell.hidden = !shell;
    if (shell) this.place(this.shell, gapT(shell.origin - shell.distance, range), 3);
    const tens = Math.floor(meters / 10);
    const dangerZone = meters <= 15 ? 2 : meters <= 30 ? 1 : 0;
    if (!this.reduced() && this.lastMeters >= 0 && meters !== this.lastMeters) {
      const closingStep = meters < this.lastMeters;
      const major = (near && tens !== this.lastTens) || dangerZone > this.lastDangerZone;
      this.meters.classList.remove('bump', 'tick-close', 'tick-away');
      void this.meters.offsetWidth;
      this.meters.classList.add(major ? 'bump' : closingStep ? 'tick-close' : 'tick-away');
    }
    this.lastMeters = meters;
    this.lastTens = tens;
    this.lastDangerZone = dangerZone;
    // 标记
    const live = new Set<number>();
    for (const marker of pursuit.markers) {
      live.add(marker.id);
      let view = this.markers.get(marker.id);
      if (!view) {
        const el = document.createElement('span');
        el.className = `ch-marker ch-marker--${marker.kind}`;
        el.innerHTML = MARKER_ICONS[marker.kind];
        this.markerLayer.appendChild(el);
        view = { el, kind: marker.kind, t: RUNNER_T };
        this.markers.set(marker.id, view);
        this.place(el, RUNNER_T, 18);
        void el.offsetWidth;
        el.classList.add('is-placed');
      }
      const behind = Math.max(0, session.distance - marker.distance);
      view.t += (gapT(behind) - view.t) * (1 - Math.exp(-dt * 7));
      this.place(view.el, view.t, 18);
    }
    for (const [id, view] of this.markers) {
      if (live.has(id)) continue;
      this.markers.delete(id);
      view.el.classList.add('is-gone');
      window.setTimeout(() => view.el.remove(), 420);
    }
  }

  reset(): void {
    this.markerLayer.replaceChildren();
    this.markers.clear();
    this.smoothGap = CHASE.startGap;
    this.lastTens = -1;
    this.lastMeters = -1;
    this.lastDangerZone = 0;
    this.lastHold = '';
    this.chaser.dataset.hold = '';
    this.chaser.classList.remove('is-hit');
    this.runner.classList.remove('is-cast');
    this.shell.hidden = true;
    this.shown = false;
    this.root.hidden = true;
    this.root.classList.remove('is-in');
  }

  dispose(): void { this.root.remove(); }
}

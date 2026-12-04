import { MilestoneFx, type MilestoneVariant } from './milestone-fx';
import { buildMilestoneGraffitiSvg, type MilestoneTier } from './milestone-graffiti';
import './hud-juice.css';

/** Contextual HUD feedback based on the active run state. */
export interface JuiceSession {
  score: number;
  coins: number;
  distance: number;
  speed: number;
  pursuit?: { gap: number; started?: boolean; captured?: boolean };
}

const MILESTONE = 1000;
const COMBO_WINDOW = 1.2;
const COMBO_MIN = 5;
const DANGER_GAP = 22;

/** Tapered comic exclamation blade + sharp triangular base shard (2 animated parts). */
const MILESTONE_MARK =
  '<svg class="hj-mark" viewBox="0 0 26 52" aria-hidden="true">' +
  '<path class="hj-mark-shaft" d="M4 3 22 1 16 24 13.5 35 8.5 35.5 7 22Z"/>' +
  '<path class="hj-mark-dot" d="M8.5 40.5 16.5 39 14.5 48.5 7 47Z"/>' +
  '</svg>';

/** Single crisp radial speed-line burst ring (active on impact). */
const BURST_RING_SVG =
  '<svg class="hj-burst-ring" viewBox="0 0 240 110" aria-hidden="true">' +
  '<g class="hj-ring-lines">' +
  '<line x1="22" y1="18" x2="50" y2="34"/><line x1="8" y1="55" x2="36" y2="55"/><line x1="24" y1="92" x2="52" y2="76"/>' +
  '<line x1="218" y1="18" x2="190" y2="34"/><line x1="232" y1="55" x2="204" y2="55"/><line x1="216" y1="92" x2="188" y2="76"/>' +
  '<line x1="92" y1="6" x2="100" y2="24"/><line x1="148" y1="6" x2="140" y2="24"/>' +
  '<line x1="92" y1="104" x2="100" y2="86"/><line x1="148" y1="104" x2="140" y2="86"/>' +
  '</g></svg>';

function buildSparks(tier: 1 | 2 | 3, compact: boolean): string {
  const specs: Array<[number, number, 'needle' | 'diamond' | 'gold']> = compact
    ? [
      [-158, 72, 'needle'], [-22, 72, 'needle'],
      [158, 72, 'needle'], [22, 72, 'needle'],
      [-115, 56, 'diamond'], [-65, 56, 'diamond'],
    ]
    : [
      [-160, 82, 'needle'], [-132, 68, 'diamond'], [-20, 82, 'needle'],
      [-48, 68, 'diamond'], [20, 82, 'needle'], [160, 82, 'needle'],
      ...(tier >= 2 ? [
        [-90, 56, 'diamond'] as [number, number, 'diamond'],
        [90, 56, 'diamond'] as [number, number, 'diamond'],
        [136, 70, 'needle'] as [number, number, 'needle'],
        [44, 70, 'needle'] as [number, number, 'needle'],
      ] : []),
      ...(tier >= 3 ? [
        [-146, 94, 'gold'] as [number, number, 'gold'],
        [-34, 94, 'gold'] as [number, number, 'gold'],
        [146, 94, 'gold'] as [number, number, 'gold'],
        [34, 94, 'gold'] as [number, number, 'gold'],
      ] : []),
    ];
  return specs
    .map(([angle, dist, kind]) => `<i class="hj-spark hj-spark--${kind}" data-angle="${angle}" data-dist="${dist}"></i>`)
    .join('');
}

export interface HudJuiceHooks {
  onScoreThousand?: () => void;
  onMilestone?: () => void;
}

export class HudJuice {
  private readonly layer: HTMLElement;
  private readonly milestones = document.createElement('div');
  private readonly danger: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly comboCount: HTMLElement;
  private readonly motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly milestoneFx: MilestoneFx;
  private variant: MilestoneVariant = 'burst';
  private milestoneSeq = 0;
  private lastMilestone = 0;
  private lastThousand = 0;
  private lastCoins = -1;
  private comboTimer = 0;
  private comboValue = 0;

  constructor(private readonly hud: HTMLElement, private readonly hooks?: HudJuiceHooks) {
    this.milestoneFx = new MilestoneFx(() => this.reduced());
    this.layer = document.createElement('div');
    this.layer.className = 'hj-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.innerHTML = `
      <div class="hj-danger"><i></i><i></i><i></i><i></i></div>
      <div class="hj-combo" hidden><b class="hj-combo-n">×5</b><span>连击!</span></div>
    `;
    hud.appendChild(this.layer);
    this.milestones.className = 'hj-milestones';
    this.milestones.setAttribute('role', 'status');
    this.milestones.setAttribute('aria-live', 'polite');
    hud.querySelector('.run-callouts')!.appendChild(this.milestones);
    this.danger = this.layer.querySelector('.hj-danger') as HTMLElement;
    this.combo = this.layer.querySelector('.hj-combo') as HTMLElement;
    this.comboCount = this.layer.querySelector('.hj-combo-n') as HTMLElement;
    this.combo.addEventListener('animationend', ({ animationName }) => {
      if (animationName === 'hj-combo-out' && this.comboValue === 0) this.combo.hidden = true;
    });
  }

  private reduced(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || this.motionPreference.matches;
  }

  /** Switch milestone visual density (`burst` = Option 1, `compact` = Option 2). */
  setMilestoneVariant(variant: MilestoneVariant): void {
    this.variant = variant;
  }

  setPaused(paused: boolean): void {
    this.milestoneFx.setPaused(paused);
  }

  reset(): void {
    this.lastMilestone = 0;
    this.lastThousand = 0;
    this.lastCoins = -1;
    this.comboTimer = 0;
    this.comboValue = 0;
    this.combo.hidden = true;
    this.danger.style.setProperty('--hj-danger', '0');
    this.combo.classList.remove('hj-out');
    this.milestoneFx.stop();
    this.milestones.replaceChildren();
  }

  update(session: JuiceSession, dt: number): void {
    // 里程碑
    const milestone = Math.floor(session.distance / MILESTONE);
    if (milestone > this.lastMilestone && session.distance > 1) {
      this.lastMilestone = milestone;
      const metres = milestone * MILESTONE;
      this.sticker(metres);
      this.hooks?.onMilestone?.();
    }
    // 分数千位
    const thousand = Math.floor(session.score / 1000);
    if (thousand > this.lastThousand) {
      this.lastThousand = thousand;
      this.wiggle('.hud-score-plate');
      this.hooks?.onScoreThousand?.();
    }
    // 金币连击
    if (this.lastCoins >= 0 && session.coins > this.lastCoins) {
      this.comboValue = this.comboTimer > 0 ? this.comboValue + (session.coins - this.lastCoins) : session.coins - this.lastCoins;
      this.comboTimer = COMBO_WINDOW;
      this.flip('.hud-coin-plate');
      if (this.comboValue >= COMBO_MIN) {
        this.combo.hidden = false;
        this.combo.classList.remove('hj-out');
        this.comboCount.textContent = `×${this.comboValue}`;
        this.combo.style.setProperty('--hj-combo', String(Math.min(1, (this.comboValue - COMBO_MIN) / 15)));
        this.restart(this.combo, 'hj-pop');
      }
    }
    this.lastCoins = session.coins;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboValue = 0;
        this.combo.classList.add('hj-out');
      }
    }
    // 疾风逼近
    const pursuit = session.pursuit;
    const near = pursuit && pursuit.started !== false && !pursuit.captured ? Math.max(0, 1 - pursuit.gap / DANGER_GAP) : 0;
    this.danger.style.setProperty('--hj-danger', near.toFixed(3));
    this.danger.style.setProperty('--hj-beat', `${(0.9 - near * 0.55).toFixed(3)}s`);
  }

  private sticker(metres: number): void {
    const el = document.createElement('div');
    const tier: MilestoneTier = metres >= 5000 ? 3 : metres >= 3000 ? 2 : 1;
    const badge = tier === 3 ? 'LEGEND!!' : tier === 2 ? 'OVERDRIVE!' : 'MILESTONE';
    const compact = this.variant === 'compact';
    this.milestoneSeq += 1;
    // Fresh random graffiti seed per trigger in live runs; deterministic under reducedMotion layout checks.
    const seed = this.reduced()
      ? (metres * 31 + 17) >>> 0
      : ((Date.now() & 0xffffff) ^ Math.imul(this.milestoneSeq, 2654435761) ^ Math.imul(metres, 1597334677)) >>> 0;

    el.className = 'hj-sticker';
    el.dataset.variant = this.variant;
    el.dataset.tier = String(tier);
    el.dataset.seed = String(seed);
    const distance = metres.toLocaleString('en-US');
    el.style.setProperty('--hj-glyphs', String(distance.length + 1));

    const wing = `<span class="hj-wing" aria-hidden="true">${MILESTONE_MARK.repeat(2)}</span>`;
    const graffitiSvg = buildMilestoneGraffitiSvg(seed, tier);
    // Keep zero text nodes outside `<b>${distance}<small>m</small></b>` so `.hj-sticker` textContent === "1,000m".
    el.innerHTML =
      `<span class="hj-fx-stage" aria-hidden="true">${graffitiSvg}${BURST_RING_SVG}<span class="hj-sparks">${buildSparks(tier, compact)}</span></span>` +
      `${wing}` +
      `<span class="hj-card-wrap">` +
        `<i class="hj-plate-ghost" aria-hidden="true"></i>` +
        `<span class="hj-sticker-tag" data-badge="${badge}" aria-hidden="true"></span>` +
        `<b class="hj-card"><span class="hj-card-flare" aria-hidden="true"><i></i></span>${distance}<small>m</small></b>` +
      `</span>` +
      `${wing}`;

    el.setAttribute('aria-label', '跑过 ' + metres + ' 米');
    this.milestones.replaceChildren(el);

    // In reduced-motion mode, keep CSS animationend removal so layout-hold tests stay mounted cleanly.
    el.addEventListener('animationend', (event) => {
      if (event.target === el && event.animationName === 'hj-sticker-out') el.remove();
    });
    this.milestoneFx.play(el, () => {
      if (el.parentNode === this.milestones) el.remove();
    });
  }

  private wiggle(selector: string): void {
    const el = this.hud.querySelector<HTMLElement>(selector);
    if (el) this.restart(el, 'hj-wiggle');
  }

  private flip(selector: string): void {
    const el = this.hud.querySelector<HTMLElement>(`${selector} .coin-glyph`);
    if (el) this.restart(el, 'hj-flip');
  }

  private restart(el: HTMLElement, cls: string): void {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
}

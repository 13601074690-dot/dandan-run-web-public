import './backpack-hud.css';

/**
 * 占位背包图标（左侧道具 HUD 上方）：
 * - 背包种类暂不做说明，仅作占位。
 * - 图标左上角显示当前背包容量（按红色品质收集品占格数量化：used/capacity）。
 */
const BACKPACK_SVG = `<svg viewBox="0 0 44 44" aria-hidden="true">
  <g stroke="#15121c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
    <path d="M16 11V8a6 6 0 0 1 12 0v3" fill="none"/>
    <path d="M9 17c-2.6 0-4 2-4 5v8c0 2.5 1.4 4 4 4" fill="#c98e4b"/>
    <path d="M35 17c2.6 0 4 2 4 5v8c0 2.5-1.4 4-4 4" fill="#c98e4b"/>
    <rect x="9" y="11" width="26" height="27" rx="8" fill="#e6b064"/>
    <path d="M9 19c0-4.4 3.6-8 8-8h10c4.4 0 8 3.6 8 8v3c-4.5 2-8.8 3-13 3s-8.5-1-13-3v-3Z" fill="#f6cc7f"/>
    <rect x="14" y="25" width="16" height="9" rx="3" fill="#c98e4b"/>
    <rect x="19" y="20" width="6" height="6" rx="1.6" fill="#ff4757"/>
    <path d="M16 14h12" stroke="#fff7df" stroke-width="2.2"/>
  </g>
</svg>`;

export class BackpackHud {
  private readonly root = document.createElement('aside');
  private readonly slot: HTMLElement;
  private readonly badge: HTMLElement;
  private lastUsed = -1;
  private lastCap = -1;
  private shown = false;

  constructor(host: HTMLElement) {
    this.root.className = 'backpack-hud';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', '背包容量');
    this.root.innerHTML = `
      <div class="bp-slot">
        <span class="bp-cap" aria-live="polite">0/24</span>
        <span class="bp-icon">${BACKPACK_SVG}</span>
      </div>
      <span class="bp-name" aria-hidden="true">背包</span>
    `;
    this.slot = this.root.querySelector<HTMLElement>('.bp-slot')!;
    this.badge = this.root.querySelector<HTMLElement>('.bp-cap')!;
    host.appendChild(this.root);
  }

  private reduced(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  update(usedSlots: number, capacity: number, active: boolean): void {
    if (!active) {
      if (this.shown) {
        this.shown = false;
        this.root.hidden = true;
        this.root.classList.remove('is-in');
      }
      return;
    }
    if (!this.shown) {
      this.shown = true;
      this.root.hidden = false;
      this.root.classList.remove('is-in');
      void this.root.offsetWidth;
      this.root.classList.add('is-in');
    }
    if (usedSlots !== this.lastUsed || capacity !== this.lastCap) {
      const gained = this.lastUsed >= 0 && usedSlots > this.lastUsed;
      this.lastUsed = usedSlots;
      this.lastCap = capacity;
      this.badge.textContent = `${usedSlots}/${capacity}`;
      this.root.dataset.used = String(usedSlots > 0);
      this.root.dataset.full = String(usedSlots >= capacity);
      this.root.setAttribute('aria-label', `背包容量 ${usedSlots} / ${capacity} 格`);
      if (gained && !this.reduced()) {
        this.pulse();
      }
    }
  }

  pulse(): void {
    if (this.reduced()) return;
    this.slot.classList.remove('is-pop');
    this.badge.classList.remove('is-flip');
    void this.slot.offsetWidth;
    this.slot.classList.add('is-pop');
    this.badge.classList.add('is-flip');
  }

  warnFull(): void {
    if (this.reduced()) return;
    this.slot.classList.remove('is-warn');
    void this.slot.offsetWidth;
    this.slot.classList.add('is-warn');
  }

  setPaused(paused: boolean): void {
    this.root.classList.toggle('is-paused', paused);
  }

  reset(capacity = 24): void {
    this.lastUsed = -1;
    this.lastCap = -1;
    this.badge.textContent = `0/${capacity}`;
    this.root.dataset.used = 'false';
    this.root.dataset.full = 'false';
    this.shown = false;
    this.root.hidden = true;
    this.root.classList.remove('is-in', 'is-paused');
  }

  dispose(): void {
    this.root.remove();
  }
}

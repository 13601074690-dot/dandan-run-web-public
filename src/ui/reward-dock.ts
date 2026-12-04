import { BADGE_STYLE } from '../config/lobby-fx';
import { BOX_LOOT, REWARDS, type RewardKind } from '../config/box-loot';
import type { BoxLoot } from '../game/box-loot';
import type { PursuitState } from '../game/pursuit-state';
import type { BadgeView, PropTurntables } from './prop-turntables';
import './reward-dock.css';

/**
 * 右侧公用道具栏（2026-11-13）：盒子里拿到的奖励道具，最多 3 个，同种叠数字（右上角）。
 * 点按或数字键 1 / 2 / 3 使用；下面是生效中的增益小签（激素枪免疫、花来加速、无人机层数）。
 * 和左侧专属道具栏同一套 INKWAVE 墨贴纸，入场与拾取都是弹性动效。
 */
export const REWARD_ICONS: Record<RewardKind, string> = {
  stim: `<svg viewBox="0 0 40 40"><g stroke="#15121c" stroke-width="3" stroke-linejoin="round"><rect x="6" y="14" width="22" height="10" rx="3" fill="#e9fff0"/><rect x="9" y="16.5" width="14" height="5" rx="2" fill="#5dff7a"/><path d="M28 17h7l-2 2 2 2h-7z" fill="#b8c0c8"/><path d="M10 24l-3 9h6l2-9z" fill="#2c3440"/><path d="M3 17h3v4H3z" fill="#2c3440"/></g></svg>`,
  rose: `<svg viewBox="0 0 40 40"><g stroke="#15121c" stroke-width="3" stroke-linejoin="round"><path d="M20 22v14" /><path d="M20 30c-5-1-8-4-8-8 4 1 7 3 8 8z" fill="#3f9a4a"/><path d="M11 12c0-5 4-8 9-8s9 3 9 8c0 6-4 10-9 10s-9-4-9-10z" fill="#ffc12e"/><path d="M15 11c2-3 8-3 10 0-2 4-8 4-10 0z" fill="#ffe38a"/></g></svg>`,
  toy: `<svg viewBox="0 0 40 40"><g stroke="#15121c" stroke-width="3" stroke-linejoin="round"><rect x="13" y="24" width="14" height="12" rx="6" fill="#b9a2ff"/><circle cx="20" cy="16" r="10" fill="#ffe2d0"/><path d="M10 15a10 10 0 0 1 20 0c-4-3-6-3-10 0-4-3-6-3-10 0z" fill="#ff9ad5"/><path d="M12 8l-1-6 5 4zM28 8l1-6-5 4z" fill="#ff9ad5"/></g><circle cx="16.5" cy="17" r="1.6" fill="#15121c"/><circle cx="23.5" cy="17" r="1.6" fill="#15121c"/></svg>`,
  drone: `<svg viewBox="0 0 40 40"><g stroke="#15121c" stroke-width="3" stroke-linejoin="round"><path d="M8 12h24M8 28h24" /><rect x="12" y="15" width="16" height="10" rx="3" fill="#f2f6fa"/><ellipse cx="8" cy="11" rx="6" ry="2.4" fill="#8fe8ff"/><ellipse cx="32" cy="11" rx="6" ry="2.4" fill="#8fe8ff"/><ellipse cx="8" cy="29" rx="6" ry="2.4" fill="#8fe8ff"/><ellipse cx="32" cy="29" rx="6" ry="2.4" fill="#8fe8ff"/></g><path d="M18.5 16.5h3v2h2v3h-2v2h-3v-2h-2v-3h2z" fill="#ff3b3b"/></svg>`,
};

export class RewardDock {
  private readonly root = document.createElement('aside');
  private readonly slots: HTMLButtonElement[] = [];
  private readonly names: HTMLElement[] = [];
  private readonly buffs: HTMLElement;
  private readonly lastKinds: string[] = [];
  private readonly lastCounts: number[] = [];
  private shown = false;
  private lastBuffs = '';

  private readonly views: Array<BadgeView | null> = [];

  constructor(host: HTMLElement, use: (index: number) => void, private readonly turntables: PropTurntables | null = null) {
    this.root.className = 'reward-dock';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', '公用道具栏');
    this.root.innerHTML = `
      <span class="rd-tag" aria-hidden="true">LOOT</span>
      ${[0, 1, 2].map(i => `
        <div class="item-dock-slot">
          <button type="button" class="rd-slot" data-state="empty" disabled>
            <canvas class="pp-model" aria-hidden="true"></canvas><span class="pp-ring" aria-hidden="true"></span>
            <span class="rd-icon"></span><b class="rd-count"></b><span class="rd-key" aria-hidden="true">${i + 1}</span>
          </button>
          <span class="rd-name item-dock-name" aria-hidden="true"></span>
        </div>
      `).join('')}
      <div class="rd-buffs" aria-live="polite"></div>
    `;
    this.root.querySelectorAll<HTMLButtonElement>('.rd-slot').forEach((slot, i) => {
      this.slots.push(slot);
      this.names.push(slot.parentElement!.querySelector('.rd-name')!);
      // 盒子道具拿到后也像专属道具一样，在格子里缓慢自转 3D 模型（共用同一个离屏转台渲染器）。
      const view = turntables?.available ? turntables.attach(slot.querySelector('canvas')!, slot.querySelector('.pp-ring')!, { overhang: BADGE_STYLE.overhang * 1.04, lift: .02 }) : null;
      this.views.push(view);
      slot.addEventListener('click', () => use(i));
      slot.addEventListener('pointerdown', () => slot.classList.add('is-pressed'));
      for (const end of ['pointerup', 'pointercancel', 'pointerleave']) slot.addEventListener(end, () => slot.classList.remove('is-pressed'));
    });
    if (turntables?.available) {
      const prev = turntables.onReadyChange;
      turntables.onReadyChange = (view) => {
        prev?.(view);
        const index = this.views.indexOf(view);
        if (index >= 0) this.slots[index]?.classList.toggle('is-model', view.ready);
      };
    }
    this.buffs = this.root.querySelector('.rd-buffs')!;
    host.appendChild(this.root);
  }

  private reduced(): boolean {
    return document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  update(loot: BoxLoot, pursuit: PursuitState, active: boolean): void {
    if (!active) {
      if (this.shown) { this.shown = false; this.root.hidden = true; this.root.classList.remove('is-in'); }
      return;
    }
    if (!this.shown) {
      this.shown = true;
      this.root.hidden = false;
      this.root.classList.remove('is-in'); void this.root.offsetWidth; this.root.classList.add('is-in');
    }
    this.slots.forEach((slot, i) => {
      const view = this.views[i];
      if (view) slot.classList.toggle('is-model', view.ready);
      const entry = loot.slots[i];
      const kind = entry?.kind ?? '';
      const count = entry?.count ?? 0;
      if (kind !== this.lastKinds[i]) {
        this.lastKinds[i] = kind;
        slot.dataset.state = kind ? 'ready' : 'empty';
        slot.dataset.kind = kind;
        slot.disabled = !kind;
        const name = kind ? REWARDS[kind].name : '';
        this.names[i].textContent = name.split('（')[0];
        slot.querySelector('.rd-icon')!.innerHTML = kind ? REWARD_ICONS[kind as RewardKind] : '';
        const view = this.views[i];
        if (view && this.turntables) { this.turntables.setKey(view, kind ? `reward-${kind}` : null); this.turntables.setEnabled(view, !!kind); }
        slot.setAttribute('aria-label', kind ? `${REWARDS[kind as RewardKind].name}（${i + 1}）` : '空');
        slot.title = kind ? `${REWARDS[kind as RewardKind].name} · 按 ${i + 1}` : '';
        if (kind && !this.reduced()) { slot.classList.remove('pop'); void slot.offsetWidth; slot.classList.add('pop'); }
      }
      if (count !== this.lastCounts[i]) {
        const el = slot.querySelector('.rd-count')!;
        el.textContent = count > 1 ? `×${count}` : '';
        if (count > (this.lastCounts[i] ?? 0) && count > 1 && !this.reduced()) { el.classList.remove('flip'); void (el as HTMLElement).offsetWidth; el.classList.add('flip'); }
        this.lastCounts[i] = count;
      }
    });
    this.root.dataset.full = String(loot.rewardCount >= BOX_LOOT.rewardLimit);
    // 次数类护盾小标（持续时间类增益已统一并入左侧双层横置“!”读条 HUD）
    const parts: string[] = [];
    if (pursuit.shields > 0) parts.push(`drone:${pursuit.shields}`);
    const key = parts.join('|');
    if (key !== this.lastBuffs) {
      this.lastBuffs = key;
      this.buffs.innerHTML = parts.map(p => {
        const [kind, value] = p.split(':');
        return `<span class="rd-buff" data-kind="${kind}">${REWARD_ICONS[kind as RewardKind]}<b>×${value}</b></span>`;
      }).join('');
    }
  }

  reset(): void {
    this.lastKinds.length = 0;
    this.lastCounts.length = 0;
    for (const label of this.names) label.textContent = '';
    this.lastBuffs = '';
    this.buffs.replaceChildren();
    for (const view of this.views) if (view && this.turntables) { this.turntables.setKey(view, null); this.turntables.setEnabled(view, false); }
    for (const slot of this.slots) { slot.dataset.state = 'empty'; slot.disabled = true; slot.querySelector('.rd-icon')!.innerHTML = ''; slot.querySelector('.rd-count')!.textContent = ''; }
    this.shown = false;
    this.root.hidden = true;
    this.root.classList.remove('is-in');
  }

  setPaused(paused: boolean): void {
    for (const view of this.views) if (view) this.turntables?.setStill?.(view, paused);
  }

  get element(): HTMLElement { return this.root; }
  get buffElement(): HTMLElement { return this.buffs; }

  dispose(): void { this.root.remove(); }
}

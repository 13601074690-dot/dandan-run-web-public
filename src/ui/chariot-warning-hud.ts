import { Vector3, type PerspectiveCamera } from 'three';
import { ROUTE } from '../config/rules';
import type { ObstacleEntity } from '../game/model';
import type { RouteWorld } from '../game/route';
import { toThree } from '../render/coords';
import './chariot-warning-hud.css';

const UP = new Vector3(0, 1, 0);

const CHARIOT_ICON_SVG = `<svg class="cw-icon" viewBox="0 0 32 32" aria-hidden="true">
  <g stroke="#111018" stroke-width="2.4" stroke-linejoin="round">
    <rect x="3" y="14" width="26" height="9" rx="3" fill="#ffe44d"/>
    <path d="M9 14l3-6h8l3 6z" fill="#fffaf0"/>
    <path d="M16 9h12v3H16z" fill="#181822"/>
    <circle cx="8" cy="24" r="3.2" fill="#181822"/>
    <circle cx="16" cy="24" r="3.2" fill="#181822"/>
    <circle cx="24" cy="24" r="3.2" fill="#181822"/>
  </g>
</svg>`;

const DOWN_CHEVRONS_SVG = `<svg viewBox="0 0 28 20" aria-hidden="true">
  <path d="M4 3l10 8 10-8" fill="none" stroke="#111018" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M4 3l10 8 10-8" fill="none" stroke="#ffe44d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M7 10l7 6 7-6" fill="none" stroke="#111018" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M7 10l7 6 7-6" fill="none" stroke="#ff3b54" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/**
 * 德穆兰战车来车车道预警标：
 * 在战车启动向角色驶来后，自动投影至对应跑道屏幕上方位置，提示躲避方向与剩余距离；
 * 德穆兰空降/冲锋阶段切换为高危爆闪状态，战车擦过或撞击后立刻收起。
 */
export class ChariotWarningHud {
  private readonly layer = document.createElement('div');
  private readonly badge = document.createElement('div');
  private readonly titleEl: HTMLElement;
  private readonly distEl: HTMLElement;
  private readonly probeWorld = new Vector3();
  private readonly probeLeft = new Vector3();
  private readonly probeNdc = new Vector3();
  private visible = false;

  constructor(host: HTMLElement) {
    this.layer.className = 'chariot-warn-layer';
    this.layer.hidden = true;
    this.layer.setAttribute('aria-live', 'polite');

    this.badge.className = 'cw-badge';
    this.badge.innerHTML = `
      <div class="cw-card">
        ${CHARIOT_ICON_SVG}
        <div class="cw-copy">
          <span class="cw-title">战车来袭!</span>
          <span class="cw-dist">48m</span>
        </div>
      </div>
      <div class="cw-chevrons">${DOWN_CHEVRONS_SVG}</div>
    `;
    this.titleEl = this.badge.querySelector('.cw-title') as HTMLElement;
    this.distEl = this.badge.querySelector('.cw-dist') as HTMLElement;
    this.layer.appendChild(this.badge);
    host.appendChild(this.layer);
  }

  setPaused(paused: boolean): void {
    this.layer.classList.toggle('is-paused', paused);
  }

  update(
    obstacles: readonly ObstacleEntity[],
    route: RouteWorld,
    camera: PerspectiveCamera,
    activeRun: boolean,
  ): void {
    if (!activeRun) {
      this.hide();
      return;
    }
    const runnerDist = route.distance;
    let target: ObstacleEntity | null = null;
    let bestAhead = Infinity;
    for (const o of obstacles) {
      if (!o.chariot || o.chariot.phase === 'staged' || o.chariot.hitRunner) continue;
      const ahead = o.distance - runnerDist;
      if (ahead <= 1.2) continue;
      if (ahead < bestAhead) {
        bestAhead = ahead;
        target = o;
      }
    }
    if (!target || !target.chariot) {
      this.hide();
      return;
    }

    // 将对应跑道前方 18m 处投影至屏幕横向比例，确保无论桌面/手机或镜头偏移都精准对准该车道
    const sampleDist = runnerDist + Math.min(22, Math.max(8, bestAhead));
    const heading = route.heading(sampleDist);
    this.probeLeft.crossVectors(heading, UP);
    this.probeWorld
      .copy(route.position(sampleDist))
      .addScaledVector(this.probeLeft, target.x * ROUTE.laneScale);
    this.probeWorld.y += 1.2;
    this.probeNdc.copy(toThree(this.probeWorld)).project(camera);
    const screenPct = Math.max(18, Math.min(82, (this.probeNdc.x * 0.5 + 0.5) * 100));

    const intense = target.chariot.phase === 'dropping' || target.chariot.phase === 'charging';
    this.badge.style.setProperty('--cw-x', `${screenPct.toFixed(1)}%`);
    this.badge.classList.toggle('is-charging', intense);
    this.titleEl.textContent = target.chariot.phase === 'charging'
      ? '德穆兰冲锋!'
      : target.chariot.phase === 'dropping'
        ? '德穆兰空降!'
        : '战车来袭!';
    this.distEl.textContent = `${Math.max(1, Math.round(bestAhead))}m`;

    if (!this.visible) {
      this.layer.hidden = false;
      this.visible = true;
    }
  }

  reset(): void {
    this.hide();
    this.layer.classList.remove('is-paused');
  }

  private hide(): void {
    if (!this.visible) return;
    this.layer.hidden = true;
    this.visible = false;
  }

  dispose(): void {
    this.layer.remove();
  }
}

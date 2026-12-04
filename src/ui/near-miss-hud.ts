import { Vector3, type Camera } from 'three';
import type { NearMissEvent, NearMissKind } from '../game/near-miss';
import './near-miss-hud.css';

interface ActiveSticker {
  el: HTMLElement;
  worldPos: Vector3;
  baseDepth: number;
}

interface WordStyleSpec {
  word: 'WHOOSH' | 'VAULT' | 'ZIP';
  viewW: number;
  viewH: number;
  cx: number;
  baseY: number;
  step: number;
  archDrop: number;
  maxTilt: number;
  topColor: string;
  midColor: string;
  botColor: string;
  wallColor: string;
  rimColor: string;
  /** 角落极简涂鸦星芒 [x, y, scale] */
  glints: ReadonlyArray<[number, number, number]>;
}

const WORD_SPECS: Record<NearMissKind, WordStyleSpec> = {
  lane: {
    word: 'WHOOSH',
    viewW: 312,
    viewH: 106,
    cx: 156,
    baseY: 46,
    step: 43,
    archDrop: 9.5,
    maxTilt: 12.5,
    topColor: '#9af9ff',
    midColor: '#25d4ff',
    botColor: '#0c8eff',
    wallColor: '#133eb3',
    rimColor: '#e8ffff',
    glints: [
      [18, 28, 0.85],
      [294, 68, 0.72],
    ],
  },
  jump: {
    word: 'VAULT',
    viewW: 256,
    viewH: 104,
    cx: 128,
    baseY: 46,
    step: 43,
    archDrop: 8.0,
    maxTilt: 11.0,
    topColor: '#fff987',
    midColor: '#ffcb21',
    botColor: '#ff8a14',
    wallColor: '#bd3f00',
    rimColor: '#fffde0',
    glints: [
      [16, 28, 0.85],
      [238, 26, 0.72],
    ],
  },
  roll: {
    word: 'ZIP',
    viewW: 168,
    viewH: 102,
    cx: 84,
    baseY: 46,
    step: 42,
    archDrop: 5.5,
    maxTilt: 8.5,
    topColor: '#ff9fd7',
    midColor: '#ff4294',
    botColor: '#e01668',
    wallColor: '#7f0e4b',
    rimColor: '#ffe8f5',
    glints: [
      [15, 66, 0.76],
      [152, 24, 0.88],
    ],
  },
};

const EXTRUDE_STEPS: ReadonlyArray<readonly [number, number, string, number, boolean]> = [
  [6.2, 7.6, '#111018', 17.5, true],
  [5.0, 6.1, '', 11.5, false],
  [3.8, 4.7, '', 11.2, false],
  [2.6, 3.3, '', 11.0, false],
  [1.4, 1.8, '', 10.8, false],
];

function buildGraffitiSvg(kind: NearMissKind, seq: number): string {
  const s = WORD_SPECS[kind];
  const uid = `nm${seq}`;
  const chars = [...s.word];
  const half = (chars.length - 1) * 0.5;

  // 逐字母沿上凸弧线定位与微倾旋转
  const placements = chars.map((ch, idx) => {
    const u = idx - half;
    const t = half > 0 ? u / half : 0;
    const x = s.cx + u * s.step;
    const y = s.baseY + s.archDrop * t * t;
    const angle = t * s.maxTilt;
    return { ch, x, y, angle };
  });

  // 1. 伪 3D 立体厚挤出 + 外轮廓黑墨底影（整体先画底影与侧墙，保证字母衔接处无穿帮）
  const extrudeSvg = EXTRUDE_STEPS.map(([dx, dy, fixedCol, sw, isInk]) => {
    const col = isInk ? fixedCol : s.wallColor;
    return placements
      .map(
        ({ ch, x, y, angle }) =>
          `<text class="nm-glyph" transform="translate(${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}) rotate(${angle.toFixed(1)})" fill="${col}" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill">${ch}</text>`,
      )
      .join('');
  }).join('');

  // 2. 主泡泡字外黑描边 + 亮彩渐变主体 + 贴合每个字母顶缘的涂鸦伪高光与光泽胶囊
  const frontSvg = placements
    .map(
      ({ ch, x, y, angle }) =>
        `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})">` +
          `<text class="nm-glyph" x="0" y="0" fill="url(#${uid}-fill)" stroke="#111018" stroke-width="11.5" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill">${ch}</text>` +
          `<g clip-path="url(#${uid}-topclip)">` +
            `<text class="nm-glyph" x="-1.1" y="-2.1" fill="url(#${uid}-sheen)">${ch}</text>` +
          `</g>` +
          `<ellipse cx="-3.5" cy="-16" rx="6.6" ry="2.4" transform="rotate(-18 -3.5 -16)" fill="#ffffff" opacity="0.92"/>` +
        `</g>`,
    )
    .join('');

  // 3. 极简四角涂鸦星芒点缀
  const glintStars = s.glints
    .map(
      ([sx, sy, sc]) =>
        `<g class="nm-glint" transform="translate(${sx} ${sy}) scale(${sc})">` +
          `<path d="M0 -11 C1.6 -3.5 3.5 -1.6 11 0 C3.5 1.6 1.6 3.5 0 11 C-1.6 3.5 -3.5 1.6 -11 0 C-3.5 -1.6 -1.6 -3.5 0 -11 Z" fill="#fffdf6" stroke="#111018" stroke-width="2.4" stroke-linejoin="round"/>` +
        `</g>`,
    )
    .join('');

  return (
    `<svg class="nm-graffiti" viewBox="0 0 ${s.viewW} ${s.viewH}" aria-hidden="true">` +
      `<defs>` +
        `<linearGradient id="${uid}-fill" x1="0" y1="-28" x2="0" y2="28" gradientUnits="userSpaceOnUse">` +
          `<stop offset="0%" stop-color="${s.topColor}"/>` +
          `<stop offset="52%" stop-color="${s.midColor}"/>` +
          `<stop offset="100%" stop-color="${s.botColor}"/>` +
        `</linearGradient>` +
        `<linearGradient id="${uid}-sheen" x1="0" y1="-28" x2="0" y2="6" gradientUnits="userSpaceOnUse">` +
          `<stop offset="0%" stop-color="${s.rimColor}" stop-opacity="0.82"/>` +
          `<stop offset="56%" stop-color="#ffffff" stop-opacity="0.24"/>` +
          `<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>` +
        `</linearGradient>` +
        `<clipPath id="${uid}-topclip">` +
          `<rect x="-48" y="-48" width="96" height="51"/>` +
        `</clipPath>` +
      `</defs>` +
      `${extrudeSvg}` +
      `${frontSvg}` +
      `${glintStars}` +
    `</svg>`
  );
}

/**
 * 任务 2 · 极限闪避纯涂鸦泡泡字提示（仅显示 WHOOSH / VAULT / ZIP，无说明与字卡）。
 * 出现后固定停留在判定发生处的 3D 世界坐标上（不随角色前进），自然停留一小段时间后消失。
 */
export class NearMissHud {
  private readonly layer: HTMLElement;
  private readonly active: ActiveSticker[] = [];
  private readonly proj = new Vector3();
  private seq = 0;

  constructor(host: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'nm-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    host.appendChild(this.layer);
  }

  trigger(event: NearMissEvent, worldAnchor: Vector3, camera: Camera): void {
    this.seq += 1;
    while (this.active.length >= 2) {
      const oldest = this.active.shift();
      oldest?.el.remove();
    }

    const tiltDeg = event.screenDir !== 0 ? event.screenDir * 15 : (this.seq % 2 === 0 ? -14 : 14);
    const el = document.createElement('div');
    el.className = 'nm-sticker';
    el.dataset.kind = event.kind;
    el.style.setProperty('--nm-tilt', `${tiltDeg.toFixed(1)}deg`);
    el.innerHTML = buildGraffitiSvg(event.kind, this.seq);

    const entry: ActiveSticker = {
      el,
      worldPos: worldAnchor.clone(),
      baseDepth: Math.max(2.5, camera.position.distanceTo(worldAnchor)),
    };

    el.addEventListener('animationend', (ev) => {
      if (ev.target !== el) return;
      el.remove();
      const idx = this.active.indexOf(entry);
      if (idx >= 0) this.active.splice(idx, 1);
    });

    this.active.push(entry);
    this.layer.appendChild(el);
    camera.updateMatrixWorld();
    this.projectEntry(entry, camera);
  }

  /** 每帧将停留在判定发生处的贴纸同步投影到当前镜头视角下，不跟随角色移动。 */
  update(camera: Camera): void {
    if (!this.active.length) return;
    camera.updateMatrixWorld();
    for (let i = this.active.length - 1; i >= 0; i--) {
      const entry = this.active[i];
      if (!this.projectEntry(entry, camera)) {
        entry.el.remove();
        this.active.splice(i, 1);
      }
    }
  }

  private projectEntry(entry: ActiveSticker, camera: Camera): boolean {
    this.proj.copy(entry.worldPos).project(camera);
    if (!Number.isFinite(this.proj.x) || !Number.isFinite(this.proj.y) || this.proj.z > 1 || this.proj.z < -1) {
      return false;
    }
    const xRatio = (this.proj.x + 1) * 0.5;
    const yRatio = (1 - this.proj.y) * 0.5;
    if (xRatio < -0.25 || xRatio > 1.25 || yRatio < -0.25 || yRatio > 1.25) {
      return false;
    }
    const dist = Math.max(1.6, camera.position.distanceTo(entry.worldPos));
    const persp = Math.max(0.75, Math.min(1.22, entry.baseDepth / dist));
    entry.el.style.setProperty('--nm-x', `${(xRatio * 100).toFixed(2)}%`);
    entry.el.style.setProperty('--nm-y', `${(yRatio * 100).toFixed(2)}%`);
    entry.el.style.setProperty('--nm-persp', persp.toFixed(3));
    return true;
  }

  setPaused(paused: boolean): void {
    this.layer.classList.toggle('is-paused', paused);
  }

  reset(): void {
    this.layer.classList.remove('is-paused');
    this.active.length = 0;
    this.layer.replaceChildren();
  }

  dispose(): void {
    this.reset();
    this.layer.remove();
  }
}

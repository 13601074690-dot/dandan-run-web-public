import { CanvasTexture, LinearFilter, NoColorSpace } from 'three';

/**
 * 2026-11-01 opening comic panels: the decor drawn behind the actors (the
 * screenprint pass only shows it on backdrop pixels). One 2 × 2 canvas atlas,
 * redrawn on each panel entry with the actors' real screen positions so the
 * marks sit around the heads instead of on top of them.
 *
 *   row 0 (texture bottom) — balloon, shock lines, sweat drops, sparkles
 *   row 1 (texture top)    — the "!!" / "!?" / "!" marks
 *   columns                — two hand-jittered drawings; the shader swaps
 *                            them ~11× a second (line boil) and pulses /
 *                            pops / wobbles each row on its own.
 *
 * `shock`  — shot 2, the trio's close-up.
 * `menace` — Jifeng's doorway leap; leave the centre clear for her silhouette.
 */
export type ComicDecorKind = 'shock' | 'menace';

/** Screen-space head: UV (0..1, y up) and radius in screen heights. */
export interface ComicHead {
  x: number;
  y: number;
  r: number;
}

const INK = '#0b0b12';
const FONT = '"Cherry Bomb One", "Titan One", "Arial Black", sans-serif';
const CELL_HEIGHT = 720;
/** Draw beyond the logical viewport so pulsing an oversized balloon never
 * pulls an already-clipped rectangular atlas edge into the picture. */
export const COMIC_DECOR_OVERSCAN = 1.25;

/** Small deterministic PRNG so the same panel always draws the same decor. */
function random(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

type Cell = {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  unit: number;
  px: (u: number) => number;
  py: (v: number) => number;
  rnd: () => number;
  /** Hand jitter of this drawing (0 or 1 variant). */
  j: (amount: number) => number;
};

export class ComicDecor {
  readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;

  constructor() {
    this.canvas.width = 4;
    this.canvas.height = 4;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = NoColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.userData.comicDecorOverscan = COMIC_DECOR_OVERSCAN;
  }

  /** `aspect` = drawing width / height of the WebGL canvas. */
  draw(kind: ComicDecorKind, aspect: number, heads: ComicHead[], seed = 7): void {
    const H = CELL_HEIGHT;
    const W = Math.round(Math.min(1400, Math.max(280, H * aspect)));
    const tileW = Math.round(W * COMIC_DECOR_OVERSCAN);
    const tileH = Math.round(H * COMIC_DECOR_OVERSCAN);
    if (this.canvas.width !== tileW * 2 || this.canvas.height !== tileH * 2) {
      this.canvas.width = tileW * 2;
      this.canvas.height = tileH * 2;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, tileW * 2, tileH * 2);
    for (let col = 0; col < 2; col += 1) {
      for (const row of [0, 1]) {
        ctx.save();
        // Texture row 0 is the canvas bottom half (CanvasTexture flips Y).
        ctx.translate(col * tileW, row === 0 ? tileH : 0);
        ctx.beginPath();
        ctx.rect(0, 0, tileW, tileH);
        ctx.clip();
        // Keep every mark and head-relative size in the same logical W/H.
        // The tiny scale compensates integer tile rounding while preserving
        // an exact (p + .125) / 1.25 mapping in the shader.
        ctx.scale(tileW / (W * COMIC_DECOR_OVERSCAN), tileH / (H * COMIC_DECOR_OVERSCAN));
        ctx.translate(W * (COMIC_DECOR_OVERSCAN - 1) * 0.5, H * (COMIC_DECOR_OVERSCAN - 1) * 0.5);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const jitter = random(seed * 31 + col * 977 + row * 13);
        const cell: Cell = {
          ctx, W, H, unit: Math.min(W, H),
          px: (u) => u * W, py: (v) => (1 - v) * H,
          // Same layout in both drawings (same seed), different hand jitter.
          rnd: random(seed + row * 101),
          j: (amount) => (jitter() - 0.5) * 2 * amount * (col === 0 ? 0.6 : 1),
        };
        if (kind === 'shock') {
          if (row === 0) this.drawShockLines(cell, heads);
          else this.drawShockMarks(cell, heads);
        } else if (row === 0) {
          this.drawMenaceLines(cell);
        } else {
          this.drawMenaceMarks(cell);
        }
        ctx.restore();
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }

  private cluster(c: Cell, heads: ComicHead[]) {
    const list = heads.length ? heads : [{ x: 0.5, y: 0.58, r: 0.08 }];
    const cx = list.reduce((s, h) => s + c.px(h.x), 0) / list.length;
    const cy = list.reduce((s, h) => s + c.py(h.y), 0) / list.length;
    const left = Math.min(...list.map((h) => c.px(h.x) - h.r * c.H));
    const right = Math.max(...list.map((h) => c.px(h.x) + h.r * c.H));
    const top = Math.min(...list.map((h) => c.py(h.y) - h.r * c.H));
    const spread = Math.max(right - left, c.unit * 0.42);
    return { list, cx, cy, left, right, top, spread };
  }

  private drawShockLines(c: Cell, heads: ComicHead[]): void {
    const { ctx, unit, H, W } = c;
    const { list, cx, cy, spread } = this.cluster(c, heads);
    // Jagged scream balloon behind the heads (white, heavy ink, offset red shadow).
    // Sized from the biggest head too: a close-up head would otherwise hide it.
    const spikes = 18;
    const biggest = Math.max(...list.map((h) => h.r * H));
    const outer = Math.max(spread * 0.82, biggest * 2.2), inner = outer * 0.68;
    const radii = Array.from({ length: spikes * 2 + 1 }, (_, i) => (i % 2 ? inner : outer) * (0.86 + 0.28 * c.rnd()));
    const balloon = () => {
      ctx.beginPath();
      for (let i = 0; i <= spikes * 2; i += 1) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + 0.12 + c.j(0.02);
        const r = radii[i] * (1 + c.j(0.04));
        const x = cx + Math.cos(a) * r, y = cy - spread * 0.05 + Math.sin(a) * r * 0.9;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    ctx.save();
    ctx.translate(unit * 0.022, unit * 0.022);
    balloon();
    ctx.fillStyle = '#e8202a';
    ctx.fill();
    ctx.restore();
    balloon();
    ctx.fillStyle = '#fffbea';
    ctx.fill();
    ctx.lineWidth = unit * 0.018;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Shock lines (emanata) round every head: short heavy strokes over the upper arc.
    for (const h of list) {
      const hx = c.px(h.x), hy = c.py(h.y), hr = h.r * H;
      const strokes = 11;
      for (let i = 0; i < strokes; i += 1) {
        const a = Math.PI * (1.02 + (i / (strokes - 1)) * 0.96) + (c.rnd() - 0.5) * 0.08 + c.j(0.05);
        const r0 = hr * (1.1 + 0.06 * c.rnd()), r1 = hr * (1.45 + 0.2 * c.rnd() + c.j(0.08));
        ctx.beginPath();
        ctx.moveTo(hx + Math.cos(a) * r0, hy + Math.sin(a) * r0);
        ctx.lineTo(hx + Math.cos(a) * r1, hy + Math.sin(a) * r1);
        ctx.lineWidth = unit * (0.014 + 0.006 * c.rnd());
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
    }

    // Sweat drops beside the outer heads, flying off.
    const sorted = [...list].sort((a, b) => a.x - b.x);
    [sorted[0], sorted[sorted.length - 1]].forEach((h, i) => {
      const side = i === 0 ? -1 : 1;
      for (let k = 0; k < 2; k += 1) {
        this.drop(c, c.px(h.x) + side * h.r * H * (1.3 + 0.35 * k) + c.j(3), c.py(h.y) - h.r * H * (0.6 - 0.45 * k) + c.j(3), unit * (0.045 - 0.012 * k), side * (0.5 + 0.3 * k));
      }
    });

    // Sparkles and action stars round the panel.
    const sparks: Array<[number, number, number]> = [[0.1, 0.1, 0.06], [0.9, 0.12, 0.05], [0.07, 0.86, 0.045], [0.93, 0.8, 0.055], [0.5, 0.06, 0.04]];
    for (const [u, v, s] of sparks) this.sparkle(c, u * W + c.j(4), v * H + c.j(4), unit * s * (1 + c.j(0.12)));
  }

  private drawShockMarks(c: Cell, heads: ComicHead[]): void {
    const { unit, H, W } = c;
    const { list, cx, spread, left, right, top } = this.cluster(c, heads);
    const clampX = (x: number, size: number) => Math.min(W - size * 0.72, Math.max(size * 0.72, x));
    const big = unit * 0.3, ask = unit * 0.25;
    // 2026-11-01 three-shot: the flung side faces fill the top corners, so
    // marks clamped above them only showed in slivers (f3g). Then they go
    // beside the lead's chest instead (`list[0]` is the selected actor),
    // and the small ones further down.
    const crowded = top - unit * 0.14 < big * 0.9 && list.length > 1;
    let small: Array<[number, number, number, string]>;
    if (!crowded) {
      const markY = Math.min(top - unit * 0.14, H * 0.2);
      this.mark(c, '!!', clampX(Math.min(cx - spread * 0.32, left + spread * 0.12), big) + c.j(4), Math.max(big * 0.7, markY) + c.j(4), big, -0.22 + c.j(0.04), '#ffffff', '#e8202a');
      this.mark(c, '!?', clampX(Math.max(cx + spread * 0.32, right - spread * 0.1), ask) + c.j(4), Math.max(ask * 0.7, markY + unit * 0.07) + c.j(4), ask, 0.2 + c.j(0.04), '#53d6ff', '#1b2a8a');
      small = [[0.08, 0.48, -0.32, '#ffe14d'], [0.92, 0.44, 0.3, '#ffe14d'], [0.13, 0.25, 0.12, '#ff7ad9'], [0.87, 0.27, -0.16, '#ff7ad9']];
    } else {
      const lead = list[0];
      const leadX = c.px(lead.x), leadR = lead.r * H;
      const chestY = c.py(lead.y) + leadR * 1.45;
      // Halfway between the frame edge and the lead's head, pulled in no further than its head.
      const besideL = Math.max(big * 0.72, Math.min((leadX - leadR) * 0.5, leadX - leadR * 1.1));
      const besideR = Math.min(W - ask * 0.72, Math.max((leadX + leadR + W) * 0.5, leadX + leadR * 1.1));
      this.mark(c, '!!', besideL + c.j(4), chestY + c.j(4), big, -0.22 + c.j(0.04), '#ffffff', '#e8202a');
      this.mark(c, '!?', besideR + c.j(4), chestY + unit * 0.06 + c.j(4), ask, 0.2 + c.j(0.04), '#53d6ff', '#1b2a8a');
      small = [[0.07, 0.72, -0.32, '#ffe14d'], [0.93, 0.68, 0.3, '#ffe14d'], [0.15, 0.86, 0.12, '#ff7ad9'], [0.85, 0.88, -0.16, '#ff7ad9']];
    }
    for (const [u, v, rot, fill] of small) this.mark(c, '!', u * W + c.j(5), v * H + c.j(5), unit * (0.12 + 0.03 * c.rnd()), rot + c.j(0.06), fill, '#e8202a');
  }

  private drawMenaceLines(c: Cell): void {
    const { ctx, unit, W, H } = c;
    // Jagged red flash in the doorway (screen centre, upper half).
    const cx = W * 0.5, cy = H * 0.44, spread = unit * 0.52;
    ctx.beginPath();
    for (let i = 0; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2 + c.j(0.02);
      const r = (i % 2 ? spread * 0.55 : spread) * (0.85 + 0.3 * c.rnd()) * (1 + c.j(0.05));
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.9;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#ff2a2a';
    ctx.fill();
    ctx.lineWidth = unit * 0.018;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const bolts: Array<[number, number, number]> = [[0.16, 0.2, -0.4], [0.84, 0.22, 0.4], [0.12, 0.64, -0.2], [0.88, 0.62, 0.25]];
    for (const [u, v, rot] of bolts) this.bolt(c, u * W + c.j(5), v * H + c.j(5), unit * 0.2, rot + c.j(0.08));
  }

  private drawMenaceMarks(c: Cell): void {
    const { unit, W, H } = c;
    this.mark(c, '!!', W * 0.76 + c.j(4), H * 0.32 + c.j(4), unit * 0.20, -0.08 + c.j(0.04), '#fff6d8', '#000000');
  }

  /** A comic mark: fat letters, heavy ink, hard offset shadow. */
  private mark(c: Cell, text: string, x: number, y: number, size: number, rotation: number, fill: string, shadow: string): void {
    const { ctx, unit } = c;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.font = `${Math.round(size)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const off = size * 0.08;
    ctx.lineWidth = size * 0.18;
    ctx.strokeStyle = INK;
    ctx.fillStyle = shadow;
    ctx.strokeText(text, off, off);
    ctx.fillText(text, off, off);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.lineWidth = Math.max(1, unit * 0.004);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.strokeText(text, -off * 0.25, -off * 0.35);
    ctx.restore();
  }

  private drop(c: Cell, x: number, y: number, size: number, tilt: number): void {
    const { ctx, unit } = c;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.4);
    ctx.bezierCurveTo(size * 0.9, -size * 0.2, size, size * 0.9, 0, size);
    ctx.bezierCurveTo(-size, size * 0.9, -size * 0.9, -size * 0.2, 0, -size * 1.4);
    ctx.fillStyle = '#8fe3ff';
    ctx.fill();
    ctx.lineWidth = unit * 0.011;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-size * 0.3, size * 0.15, size * 0.18, size * 0.32, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  private sparkle(c: Cell, x: number, y: number, size: number): void {
    const { ctx, unit } = c;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? size * 0.28 : size;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = unit * 0.01;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  private bolt(c: Cell, x: number, y: number, size: number, rotation: number): void {
    const { ctx, unit } = c;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    const s = size;
    ctx.beginPath();
    ctx.moveTo(-0.1 * s, -0.5 * s);
    ctx.lineTo(0.22 * s, -0.5 * s);
    ctx.lineTo(0.02 * s, -0.08 * s);
    ctx.lineTo(0.24 * s, -0.08 * s);
    ctx.lineTo(-0.18 * s, 0.55 * s);
    ctx.lineTo(-0.02 * s, 0.06 * s);
    ctx.lineTo(-0.24 * s, 0.06 * s);
    ctx.closePath();
    ctx.fillStyle = '#ffd400';
    ctx.fill();
    ctx.lineWidth = unit * 0.011;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
}

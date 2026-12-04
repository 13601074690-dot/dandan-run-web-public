import { CanvasTexture, SRGBColorSpace } from 'three';
import type { ElementPalette, PropElement } from '../config/lobby-fx';

/**
 * Canvas plates for the glass-corridor feedback, drawn once at boot. The look
 * is the American pseudo-3D comic SFX: flat cel bands, a thick ink keyline and
 * a solid ink extrusion offset down-right so every plate reads as a cut-out
 * with thickness. Nothing here is lit; the screenprint pass adds the dots.
 */
export const COMIC_INK = '#0c0e13';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return [element, ctx];
}

function texture(element: HTMLCanvasElement): CanvasTexture {
  const map = new CanvasTexture(element);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Point = [number, number];

/** Star outline: alternating tip / valley radii with seeded jitter. */
function starOutline(
  cx: number, cy: number, spikes: number, outer: number, inner: number,
  jitter: number, random: () => number, phase = 0, longEvery = 0,
): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const angle = phase + (i / (spikes * 2)) * Math.PI * 2;
    const tip = i % 2 === 0;
    let radius = tip ? outer : inner;
    if (tip && longEvery > 0 && (i / 2) % longEvery !== 0) radius *= 0.74;
    radius *= 1 - jitter * 0.5 + random() * jitter;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius * 0.94]);
  }
  return points;
}

function pathPolygon(ctx: CanvasRenderingContext2D, points: Point[], dx = 0, dy = 0): void {
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x + dx, y + dy);
    else ctx.lineTo(x + dx, y + dy);
  });
  ctx.closePath();
}

/** Flame tongues: every tip is reached by a curve that swirls one way. */
function pathFlames(ctx: CanvasRenderingContext2D, points: Point[], cx: number, cy: number, dx = 0, dy = 0): void {
  ctx.beginPath();
  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const [x, y] = points[i];
    if (i === 0) {
      ctx.moveTo(x + dx, y + dy);
      continue;
    }
    const [px, py] = points[i - 1];
    // Control point pushed sideways so each tongue leans with the swirl.
    const mx = (px + x) / 2;
    const my = (py + y) / 2;
    const ox = (my - cy) * 0.22;
    const oy = -(mx - cx) * 0.22;
    ctx.quadraticCurveTo(mx + ox + dx, my + oy + dy, x + dx, y + dy);
  }
  const [lx, ly] = points[count - 1];
  const [fx, fy] = points[0];
  ctx.quadraticCurveTo((lx + fx) / 2 + dx, (ly + fy) / 2 + dy, fx + dx, fy + dy);
  ctx.closePath();
}

function scaleOutline(points: Point[], cx: number, cy: number, factor: number): Point[] {
  return points.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
}

/**
 * Burst plate. `blast` is the classic jagged KA-BOOM star, `fire` swirls into
 * flame tongues, `ice` alternates long crystal spikes with short ones and
 * carries facet lines.
 */
export function createBurstTexture(element: PropElement, palette: ElementPalette, seed: number): CanvasTexture {
  const size = 512;
  const [plate, ctx] = canvas(size, size);
  const random = rng(seed);
  const cx = size * 0.47;
  const cy = size * 0.47;
  const unit = size / 512;
  const radius = size * 0.4;
  const spikes = element === 'fire' ? 11 : element === 'ice' ? 12 : 15;
  const inner = element === 'ice' ? 0.42 : element === 'fire' ? 0.7 : 0.64;
  const jitter = element === 'ice' ? 0.12 : 0.24;
  const outline = starOutline(cx, cy, spikes, radius, radius * inner, jitter, random, random() * 0.6,
    element === 'ice' ? 2 : 0);
  const draw = (points: Point[], dx = 0, dy = 0) => {
    if (element === 'fire') pathFlames(ctx, points, cx, cy, dx, dy);
    else pathPolygon(ctx, points, dx, dy);
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Solid ink extrusion: the plate's thickness, stacked down-right.
  ctx.fillStyle = COMIC_INK;
  for (let k = 14; k >= 1; k -= 1) {
    draw(outline, k * 0.85 * unit, k * 1.2 * unit);
    ctx.fill();
  }
  // Outer plate with a fat keyline.
  draw(outline);
  ctx.fillStyle = palette.dark;
  ctx.fill();
  ctx.lineWidth = 15 * unit;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();

  // Halftone shadow screen on the outer band only.
  ctx.save();
  draw(outline);
  ctx.clip();
  ctx.fillStyle = 'rgba(12, 14, 19, 0.26)';
  const cell = 13 * unit;
  for (let y = 0; y < size; y += cell) {
    for (let x = (Math.round(y / cell) % 2) * cell * 0.5; x < size; x += cell) {
      const distance = Math.hypot(x - cx, y - cy) / radius;
      const dot = Math.max(0, distance - 0.48) * 6.2 * unit;
      if (dot <= 0.4) continue;
      ctx.beginPath();
      ctx.arc(x, y, Math.min(dot, cell * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  const mid = scaleOutline(starOutline(cx, cy, spikes, radius, radius * inner, jitter, random, random() * 0.5,
    element === 'ice' ? 2 : 0), cx, cy, 0.74);
  draw(mid);
  ctx.fillStyle = palette.mid;
  ctx.fill();
  ctx.lineWidth = 6 * unit;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();

  const light = scaleOutline(mid, cx, cy, 0.66);
  draw(light);
  ctx.fillStyle = palette.light;
  ctx.fill();

  const core = scaleOutline(light, cx, cy, 0.52);
  draw(core);
  ctx.fillStyle = palette.core;
  ctx.fill();

  if (element === 'ice') {
    // Crystal facets: thin light rules from the core to the long tips.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 3.2 * unit;
    for (let i = 0; i < outline.length; i += 4) {
      const [x, y] = outline[i];
      ctx.beginPath();
      ctx.moveTo(cx + (x - cx) * 0.22, cy + (y - cy) * 0.22);
      ctx.lineTo(cx + (x - cx) * 0.86, cy + (y - cy) * 0.86);
      ctx.stroke();
    }
  }

  // Pseudo-3D shine: two cel glints on the upper-left of the core plate.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.2, cy - radius * 0.24, radius * 0.11, radius * 0.045, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.06, cy - radius * 0.34, radius * 0.035, radius * 0.022, -0.7, 0, Math.PI * 2);
  ctx.fill();
  return texture(plate);
}

interface WordRun { text: string; censored: boolean; small: boolean }

/** `\n` lines; `[..]` censored mosaic runs; `{..}` smaller trailing runs. */
function parseWord(word: string): WordRun[][] {
  return word.split('\n').map((line) => {
    const runs: WordRun[] = [];
    for (const match of line.matchAll(/\[([^\]]*)\]|\{([^}]*)\}|([^[{]+)/g)) {
      if (match[1] !== undefined) runs.push({ text: match[1], censored: true, small: false });
      else if (match[2] !== undefined) runs.push({ text: match[2], censored: false, small: true });
      else runs.push({ text: match[3], censored: false, small: false });
    }
    return runs;
  });
}

const SMALL_RUN = 0.72;

/** Rough width in full-width glyphs, used to size the plate before drawing. */
function runUnits(run: WordRun): number {
  let units = 0;
  for (const ch of run.text) units += ch.charCodeAt(0) < 0x2000 ? 0.36 : 1;
  return units * (run.small ? SMALL_RUN : 1);
}

/**
 * Plate size for a word. Short one-liners keep the original 640x320 plate;
 * longer copy widens it (up to 900) and each extra line adds 170 px, so the
 * glyphs stay as large as the two-glyph words instead of shrinking to fit.
 */
export function wordPlateSize(word: string): { width: number; height: number } {
  const lines = parseWord(word);
  const units = Math.max(...lines.map((runs) => runs.reduce((sum, run) => sum + runUnits(run), 0)));
  const width = Math.round(Math.min(900, Math.max(640, (640 * units) / 2.6)));
  return { width, height: 320 + (lines.length - 1) * 170 };
}

/** Average each block in place: the coarse square TV censor mosaic. */
function pixelate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, block: number): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(ctx.canvas.width, Math.ceil(x + w));
  const y1 = Math.min(ctx.canvas.height, Math.ceil(y + h));
  if (x1 <= x0 || y1 <= y0) return;
  const image = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  const { data, width, height } = image;
  for (let by = 0; by < height; by += block) {
    for (let bx = 0; bx < width; bx += block) {
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      const ey = Math.min(height, by + block);
      const ex = Math.min(width, bx + block);
      for (let py = by; py < ey; py += 1) {
        for (let px = bx; px < ex; px += 1) {
          const i = (py * width + px) * 4;
          const alpha = data[i + 3];
          r += data[i] * alpha; g += data[i + 1] * alpha; b += data[i + 2] * alpha; a += alpha; n += 1;
        }
      }
      const inv = a > 0 ? 1 / a : 0;
      // A faint checker lift so neighbouring blocks of one colour still read as tiles.
      const lift = ((bx / block + by / block) & 1) ? 1.06 : 0.95;
      for (let py = by; py < ey; py += 1) {
        for (let px = bx; px < ex; px += 1) {
          const i = (py * width + px) * 4;
          data[i] = Math.min(255, r * inv * lift);
          data[i + 1] = Math.min(255, g * inv * lift);
          data[i + 2] = Math.min(255, b * inv * lift);
          data[i + 3] = a / n;
        }
      }
    }
  }
  ctx.putImageData(image, x0, y0);
}

/** Comic SFX lettering: tilted face, fat keyline and a stacked ink extrusion. */
export function drawWord(
  target: HTMLCanvasElement, word: string, palette: ElementPalette, tilt: number,
): void {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  const width = target.width;
  const height = target.height;
  const unit = Math.min(width / 640, height / 320);
  ctx.clearRect(0, 0, width, height);
  const family = '"KN Bobohei", "ZCOOL KuaiLe", "Arial Black", "Microsoft YaHei", sans-serif';
  const lines = parseWord(word);
  const reference = 200 * unit;
  const runWidth = (run: WordRun, size: number): number => {
    ctx.font = `${size * (run.small ? SMALL_RUN : 1)}px ${family}`;
    return ctx.measureText(run.text).width;
  };
  const lineGap = 0.98;
  const widest = Math.max(...lines.map((runs) => runs.reduce((sum, run) => sum + runWidth(run, reference), 0)));
  const blockHeight = reference * (1 + (lines.length - 1) * lineGap);
  const fontSize = reference * Math.min(1, (width * 0.8) / widest, (height * 0.84) / blockHeight);

  // Lay every run out in the unrotated plate frame, centred on the origin.
  const placed: Array<WordRun & { x: number; y: number; w: number; size: number }> = [];
  lines.forEach((runs, row) => {
    const total = runs.reduce((sum, run) => sum + runWidth(run, fontSize), 0);
    const y = (row - (lines.length - 1) / 2) * fontSize * lineGap;
    let x = -total / 2;
    for (const run of runs) {
      const w = runWidth(run, fontSize);
      placed.push({ ...run, x: x + w / 2, y: y + (run.small ? fontSize * 0.08 : 0), w, size: fontSize * (run.small ? SMALL_RUN : 1) });
      x += w;
    }
  });

  // Draw unrotated on a layer (the mosaic must be pixelated square to the
  // glyphs), then stamp the layer onto the plate with the tilt.
  const [layer, art] = canvas(width, height);
  art.textAlign = 'center';
  art.textBaseline = 'middle';
  art.lineJoin = 'round';
  const ox = width * 0.47;
  const oy = height * 0.47;
  art.translate(ox, oy);
  const depth = 13;
  const font = (size: number): string => `${size}px ${family}`;
  // Extrusion: dark plate colour stacked away from the light, inked at the back.
  for (const run of placed) {
    art.font = font(run.size);
    art.lineWidth = 18 * unit;
    art.strokeStyle = COMIC_INK;
    art.strokeText(run.text, run.x + depth * 0.6 * unit, run.y + depth * unit);
    art.fillStyle = palette.dark;
    for (let k = depth; k >= 1; k -= 1) art.fillText(run.text, run.x + k * 0.6 * unit, run.y + k * unit);
    art.fillStyle = COMIC_INK;
    art.globalAlpha = 0.35;
    art.fillText(run.text, run.x + depth * 0.6 * unit, run.y + depth * unit);
    art.globalAlpha = 1;
  }
  const censorBoxes: Array<[number, number, number, number]> = [];
  for (const run of placed) {
    art.font = font(run.size);
    if (run.censored) {
      // Solid backing so the mosaic reads as one tiled bar, not loose pixels.
      const pad = 12 * unit;
      const box: [number, number, number, number] = [run.x - run.w / 2 - pad, run.y - run.size * 0.56 - pad, run.w + pad * 2, run.size * 1.12 + pad * 2];
      censorBoxes.push(box);
      art.fillStyle = palette.dark;
      art.fillRect(...box);
    }
    // Face.
    art.lineWidth = 17 * unit;
    art.strokeStyle = COMIC_INK;
    art.strokeText(run.text, run.x, run.y);
    const gradient = art.createLinearGradient(0, run.y - run.size * 0.5, 0, run.y + run.size * 0.5);
    gradient.addColorStop(0, palette.core);
    gradient.addColorStop(0.42, palette.light);
    gradient.addColorStop(1, palette.mid);
    art.fillStyle = gradient;
    art.fillText(run.text, run.x, run.y);
    // Thin inner ink rule keeps the face crisp against the fat outer keyline.
    art.lineWidth = 2.4 * unit;
    art.strokeStyle = 'rgba(12, 14, 19, 0.55)';
    art.strokeText(run.text, run.x, run.y);
  }
  for (const [x, y, w, h] of censorBoxes) {
    const block = Math.max(8, Math.round(fontSize / 4.4));
    pixelate(art, ox + x, oy + y, w, h, block);
    // Crisp keyline round the bar: a censor sticker printed on the page.
    art.lineWidth = 7 * unit;
    art.strokeStyle = COMIC_INK;
    art.strokeRect(x, y, w, h);
  }
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(tilt);
  ctx.drawImage(layer, -ox, -oy);
  ctx.restore();

  // Three action ticks off the leading corner.
  ctx.strokeStyle = COMIC_INK;
  ctx.lineCap = 'round';
  ctx.lineWidth = 9 * unit;
  const ticks: Array<[number, number, number, number]> = [
    [0.09, 0.2, 0.025, 0.08], [0.06, 0.48, 0.0, 0.48], [0.1, 0.76, 0.03, 0.86],
  ];
  for (const [x1, y1, x2, y2] of ticks) {
    ctx.beginPath();
    ctx.moveTo(width * x1, height * y1);
    ctx.lineTo(width * x2, height * y2);
    ctx.stroke();
  }
}

export function createWordTexture(word: string, palette: ElementPalette, tilt: number): CanvasTexture {
  const size = wordPlateSize(word);
  const [plate] = canvas(size.width, size.height);
  drawWord(plate, word, palette, tilt);
  const map = texture(plate);
  // Sprite proportions for `LobbyImpactFx.stepWord`: height / width, and the
  // plate width relative to the original 640 px plate.
  map.userData.aspect = size.height / size.width;
  map.userData.widthScale = size.width / 640;
  return map;
}

/** Inks for the corrosive goo plates (`CORROSION.inks`). */
export interface GooInks { shadow: string; base: string; mid: string; sheen: string; glint: string }

/** Closed wobbly blob through `count` jittered radii (smooth quadratic joins). */
function blobPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, count: number, wobble: number, random: () => number, scale = 1, dx = 0, dy = 0): void {
  const points: Point[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const r = radius * scale * (1 - wobble * 0.5 + random() * wobble);
    points.push([cx + dx + Math.cos(angle) * r, cy + dy + Math.sin(angle) * r * 0.9]);
  }
  ctx.beginPath();
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(points[points.length - 1], points[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < points.length; i += 1) {
    const next = mid(points[i], points[(i + 1) % points.length]);
    ctx.quadraticCurveTo(points[i][0], points[i][1], next[0], next[1]);
  }
  ctx.closePath();
}

/**
 * Corrosive splat: a wobbly goo blob with flung satellite drops, an ink
 * extrusion, two inner bands and a wet sheen, matching the burst plates.
 */
export function createGooSplatTexture(inks: GooInks, seed: number): CanvasTexture {
  const size = 512;
  const [plate, ctx] = canvas(size, size);
  const c = size / 2;
  const unit = size / 512;
  const random = rng(seed);
  // A flat splatter, not a ball: an irregular core, tapering arms thrown out
  // from it with a drop on each tip, and loose specks. Frozen from the seed so
  // every pass (extrusion, keyline, bands) redraws the same silhouette.
  const core = { r: size * 0.2, n: 13, wob: 0.42, seed: seed ^ 0x9e37 };
  const arms: Array<{ angle: number; reach: number; root: number; tip: number }> = [];
  const armCount = 9 + Math.floor(random() * 4);
  for (let i = 0; i < armCount; i += 1) {
    arms.push({
      angle: (i / armCount) * Math.PI * 2 + (random() - 0.5) * 0.5,
      reach: size * (0.25 + random() * 0.17),
      root: size * (0.05 + random() * 0.035),
      tip: size * (0.022 + random() * 0.026),
    });
  }
  const specks: Array<[number, number, number]> = [];
  for (let i = 0; i < 7; i += 1) {
    const angle = random() * Math.PI * 2;
    const reach = size * (0.38 + random() * 0.08);
    specks.push([c + Math.cos(angle) * reach, c + Math.sin(angle) * reach * 0.9, size * (0.01 + random() * 0.016)]);
  }
  /** Draw the whole silhouette grown by `grow` px, shifted by (dx, dy). */
  const silhouette = (grow: number, dx: number, dy: number, fill: string, armScale = 1): void => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill;
    ctx.lineCap = 'round';
    blobPath(ctx, c, c, core.r + grow, core.n, core.wob, rng(core.seed), 1, dx, dy);
    ctx.fill();
    for (const arm of arms) {
      const cos = Math.cos(arm.angle);
      const sin = Math.sin(arm.angle) * 0.9;
      const reach = arm.reach * armScale;
      // Tapered arm: a few overlapping round strokes from thick to thin.
      for (let k = 0; k < 4; k += 1) {
        const a = k / 4;
        const b = (k + 1) / 4;
        ctx.lineWidth = Math.max(1, (arm.root + (arm.tip * 0.7 - arm.root) * a) * 2 + grow * 2);
        ctx.beginPath();
        ctx.moveTo(c + dx + cos * reach * a * 0.9, c + dy + sin * reach * a * 0.9);
        ctx.lineTo(c + dx + cos * reach * b * 0.9, c + dy + sin * reach * b * 0.9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(c + dx + cos * reach, c + dy + sin * reach, Math.max(0.5, arm.tip + grow), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [x, y, r] of specks) {
      // Inset bands skip specks smaller than the inset (they stay shadow-ink dots).
      if (r + grow <= 0.5) continue;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r + grow, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  ctx.lineJoin = 'round';
  // Ink extrusion, keyline, then shadow / base / mid bands shifted up-left.
  silhouette(7 * unit, 8 * unit, 10 * unit, COMIC_INK);
  silhouette(7 * unit, 0, 0, COMIC_INK);
  silhouette(0, 0, 0, inks.shadow);
  silhouette(-6 * unit, -3 * unit, -4 * unit, inks.base, 0.9);
  ctx.fillStyle = inks.mid;
  blobPath(ctx, c, c, core.r * 0.62, core.n, core.wob, rng(core.seed), 1, -10 * unit, -12 * unit);
  ctx.fill();
  // Wet glints: short flat highlights, not a crescent (that read as a balloon).
  ctx.strokeStyle = inks.sheen;
  ctx.lineCap = 'round';
  ctx.lineWidth = 9 * unit;
  ctx.beginPath();
  ctx.moveTo(c - size * 0.13, c - size * 0.05);
  ctx.quadraticCurveTo(c - size * 0.12, c - size * 0.12, c - size * 0.06, c - size * 0.14);
  ctx.stroke();
  ctx.fillStyle = inks.glint;
  ctx.beginPath();
  ctx.ellipse(c - size * 0.035, c - size * 0.15, size * 0.02, size * 0.011, -0.4, 0, Math.PI * 2);
  ctx.fill();
  for (const arm of arms.slice(0, 5)) {
    const x = c + Math.cos(arm.angle) * arm.reach - arm.tip * 0.35;
    const y = c + Math.sin(arm.angle) * arm.reach * 0.9 - arm.tip * 0.35;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, arm.tip * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  return texture(plate);
}

/**
 * One drip, anchored at the top edge: a tapering goo run ending in a bulb.
 * The sprite's centre sits on the top edge so scaling Y lengthens it downward.
 */
export function createGooDripTexture(inks: GooInks): CanvasTexture {
  const width = 96;
  const height = 384;
  const [plate, ctx] = canvas(width, height);
  const cx = width / 2;
  const bulb = 26;
  const shape = (inset: number, dx: number, dy: number): void => {
    const top = 4 + dy;
    const bottom = height - bulb - 10 + dy;
    const half = 17 - inset;
    ctx.beginPath();
    ctx.moveTo(cx - half - 6 + dx, top);
    ctx.quadraticCurveTo(cx - half + dx, top + 40, cx - half * 0.62 + dx, bottom - 30);
    ctx.quadraticCurveTo(cx - half * 0.55 + dx, bottom, cx - (bulb - inset) * 0.86 + dx, bottom + 4);
    ctx.arc(cx + dx, bottom + bulb * 0.55, bulb - inset, Math.PI * 1.08, Math.PI * 1.92, true);
    ctx.quadraticCurveTo(cx + half * 0.55 + dx, bottom, cx + half * 0.62 + dx, bottom - 30);
    ctx.quadraticCurveTo(cx + half + dx, top + 40, cx + half + 6 + dx, top);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  shape(0, 5, 6);
  ctx.fillStyle = COMIC_INK;
  ctx.fill();
  shape(0, 0, 0);
  ctx.lineWidth = 10;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();
  ctx.fillStyle = inks.base;
  ctx.fill();
  shape(7, -3, 0);
  ctx.fillStyle = inks.mid;
  ctx.fill();
  ctx.strokeStyle = inks.sheen;
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 9, 30);
  ctx.lineTo(cx - 7, height - bulb - 70);
  ctx.stroke();
  ctx.fillStyle = inks.glint;
  ctx.beginPath();
  ctx.arc(cx - 9, height - bulb - 6, 5, 0, Math.PI * 2);
  ctx.fill();
  return texture(plate);
}

/** A goo bubble: inked ring with a glint; scaled up and popped by the FX. */
export function createGooBubbleTexture(inks: GooInks): CanvasTexture {
  const size = 128;
  const [plate, ctx] = canvas(size, size);
  const c = size / 2;
  ctx.beginPath();
  ctx.arc(c + 3, c + 4, size * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = COMIC_INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, size * 0.36, 0, Math.PI * 2);
  ctx.lineWidth = 9;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();
  ctx.fillStyle = inks.mid;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, size * 0.26, Math.PI * 1.05, Math.PI * 1.55);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = inks.sheen;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c - size * 0.14, c - size * 0.15, size * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = inks.glint;
  ctx.fill();
  return texture(plate);
}

/** Shock ring with comic speed lines radiating off it. */
export function createRingTexture(ink = '#fff8e6'): CanvasTexture {
  const size = 512;
  const [plate, ctx] = canvas(size, size);
  const c = size / 2;
  const random = rng(0x51f15e);
  ctx.strokeStyle = COMIC_INK;
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * Math.PI * 2 + random() * 0.08;
    const r0 = size * (0.39 + random() * 0.03);
    const r1 = size * (0.45 + random() * 0.04);
    ctx.lineWidth = 4 + random() * 7;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(angle) * r0, c + Math.sin(angle) * r0);
    ctx.lineTo(c + Math.cos(angle) * r1, c + Math.sin(angle) * r1);
    ctx.stroke();
  }
  ctx.lineWidth = 22;
  ctx.strokeStyle = COMIC_INK;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.33, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 11;
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.33, 0, Math.PI * 2);
  ctx.stroke();
  return texture(plate);
}

export type SparkKind = 'star' | 'ember' | 'bolt';

/** Small inked sparkles: ice four-point stars, fire embers, blast energy bolts. */
export function createSparkTexture(kind: SparkKind, palette: ElementPalette): CanvasTexture {
  const size = 128;
  const [plate, ctx] = canvas(size, size);
  const c = size / 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (kind === 'star') {
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const radius = i % 2 === 0 ? size * 0.44 : size * 0.12;
      ctx.lineTo(c + Math.cos(angle) * radius, c + Math.sin(angle) * radius);
    }
    ctx.closePath();
  } else if (kind === 'ember') {
    ctx.arc(c, c, size * 0.3, 0, Math.PI * 2);
  } else {
    const bolt: Point[] = [[0.56, 0.06], [0.24, 0.52], [0.47, 0.52], [0.36, 0.94], [0.78, 0.4], [0.54, 0.4], [0.68, 0.06]];
    bolt.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x * size, y * size) : ctx.lineTo(x * size, y * size)));
    ctx.closePath();
  }
  ctx.lineWidth = 12;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();
  ctx.fillStyle = kind === 'ember' ? palette.light : palette.core;
  ctx.fill();
  if (kind !== 'star') {
    ctx.lineWidth = 4;
    ctx.strokeStyle = palette.mid;
    ctx.stroke();
  }
  return texture(plate);
}

/** Soft additive glow (tinted per sprite). */
export function createGlowTexture(): CanvasTexture {
  const size = 128;
  const [plate, ctx] = canvas(size, size);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return texture(plate);
}

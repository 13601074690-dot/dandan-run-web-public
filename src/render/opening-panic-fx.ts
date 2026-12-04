import {
  AlwaysDepth,
  CanvasTexture,
  Group,
  LessEqualDepth,
  PerspectiveCamera,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { OPENING_PANIC } from '../config/opening-panic';

/**
 * 2026-11-12 round 2 (user): 2D comic marks over the shot-2 scare and flee — punctuation
 * (!! / ? / !), emanata (shock strokes, sweat drops, tremble ticks), dust clouds (briffits)
 * and speed streaks, after the chase gags of classic cartoons ("Off Like a Shot": hold the
 * anticipation, zip off, leave a dust cloud hanging; "Running on the Spot").
 *
 * Every mark is a pure function of the performance clock (no particles, no randomness at run
 * time), so `OpeningDirector.debugSeek` reproduces it exactly. Hand-drawn canvas plates in the
 * same ink as the corridor SFX; two drawings of each plate are swapped 12× a second (line
 * boil, "animated on twos"); prefers-reduced-motion keeps one drawing and drops the pops.
 * Marks sit in the scene (the screenprint pass prints them with the rest) and are drawn on
 * top with their own depth so the depth of field keeps them sharp.
 */

const INK = '#0b0b12';
const MARK_FONT = '"Cherry Bomb One", "Titan One", "Arial Black", sans-serif';
const BEATS = OPENING_PANIC.beats;
const FLING = OPENING_PANIC.fling;
const BOIL_FPS = 12;
/** Head radius (m) the world sizes below are drawn for: the lobby-size trio (hood ≈ 0.32 m). */
const REFERENCE_RADIUS = 0.32;

type PlateKind = 'bang2' | 'ask' | 'bang' | 'shock' | 'sweat' | 'tick' | 'dust' | 'streak' | 'wheel';
const PLATE_ASPECT: Record<PlateKind, number> = { bang2: 1, ask: 1, bang: 1, shock: 1, sweat: 0.66, tick: 1, dust: 1.25, streak: 8, wheel: 1.25 };

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => { const t = clamp01(x); return t * t * (3 - 2 * t); };

/** Pop: 0 → 1.22 (at 55 ms) → 1 (at 140 ms). */
function pop(age: number, reduced: boolean): number {
  if (age <= 0) return 0;
  if (reduced) return 1;
  if (age < 0.055) return 1.22 * smooth(age / 0.055);
  return 1 + 0.22 * (1 - smooth((age - 0.055) / 0.085));
}

/** 0 before `from`, 1 inside, fading out over `fade` before `to`. */
function life(t: number, from: number, to: number, fadeIn = 0.04, fadeOut = 0.12): number {
  return smooth((t - from) / fadeIn) * (1 - smooth((t - (to - fadeOut)) / fadeOut));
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

// ------------------------------------------------------------------ plates

function plate(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number, jitter: (a: number) => number) => void, variant: number): CanvasTexture {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const ctx = element.getContext('2d');
  if (ctx) {
    const random = rng(97 + variant * 7919);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx, width, height, (a) => (random() - 0.5) * 2 * a * (variant === 0 ? 0.55 : 1));
  }
  const map = new CanvasTexture(element);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

/** Fat comic punctuation: ink keyline, hard offset shadow, a thin highlight. */
function drawMark(text: string, fill: string, shadow: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number) => {
    const size = h * (text.length > 1 ? 0.6 : 0.74);
    ctx.save();
    ctx.translate(w / 2 + j(5), h / 2 + j(5));
    ctx.rotate(j(0.05));
    ctx.font = `${Math.round(size)}px ${MARK_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const off = size * 0.075;
    ctx.lineWidth = size * 0.17;
    ctx.strokeStyle = INK;
    ctx.fillStyle = shadow;
    ctx.strokeText(text, off, off);
    ctx.fillText(text, off, off);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    ctx.lineWidth = Math.max(1, size * 0.018);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.strokeText(text, -off * 0.3, -off * 0.4);
    ctx.restore();
  };
}

/** Emanata round the upper half of a head: tapered strokes on 1.12–1.6 head radii (plate = ±1.7). */
function drawShock(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  const cx = w / 2, cy = h / 2, unit = w / 2 / 1.7;
  const strokes = 9;
  for (let i = 0; i < strokes; i += 1) {
    const a = Math.PI * (1.08 + (i / (strokes - 1)) * 0.84) + j(0.04);
    const r0 = unit * (1.14 + 0.05 * Math.abs(j(1))), r1 = unit * (1.52 + j(0.07) + (i % 2 ? -0.1 : 0));
    const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
    const nx = -Math.sin(a), ny = Math.cos(a), thick = unit * (0.055 + 0.015 * Math.abs(j(1)));
    // Wedge: a point on the head side, fat at the outer end, a white rim so it reads on the blue.
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1 + nx * thick, y1 + ny * thick);
    ctx.lineTo(x1 - nx * thick, y1 - ny * thick);
    ctx.closePath();
    ctx.lineWidth = unit * 0.05;
    ctx.strokeStyle = '#fffbea';
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fill();
  }
}

function drawSweat(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  const s = w * 0.34, x = w / 2 + j(2), y = h * 0.6;
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.55);
  ctx.bezierCurveTo(x + s * 0.95, y - s * 0.25, x + s * 1.05, y + s * 0.95, x, y + s);
  ctx.bezierCurveTo(x - s * 1.05, y + s * 0.95, x - s * 0.95, y - s * 0.25, x, y - s * 1.55);
  ctx.fillStyle = '#8fe3ff';
  ctx.fill();
  ctx.lineWidth = w * 0.07;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - s * 0.32, y + s * 0.12, s * 0.17, s * 0.32, 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

/** Tremble ticks: three short arcs, like ))) beside a shaking body. */
function drawTick(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  ctx.strokeStyle = INK;
  for (let i = 0; i < 3; i += 1) {
    const r = w * (0.2 + i * 0.12) + j(2);
    ctx.beginPath();
    ctx.arc(w * 0.22, h / 2 + j(2), r, -0.55 + j(0.06), 0.55 + j(0.06));
    ctx.lineWidth = w * (0.07 - i * 0.012);
    ctx.stroke();
  }
}

/** A briffit: puffy cream cloud, ink keyline, a shaded belly. */
function drawDust(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  const puffs: Array<[number, number, number]> = [[0.3, 0.6, 0.2], [0.47, 0.45, 0.25], [0.66, 0.52, 0.22], [0.8, 0.64, 0.15], [0.52, 0.68, 0.2], [0.2, 0.7, 0.12]];
  const path = (grow: number) => {
    ctx.beginPath();
    for (const [u, v, r] of puffs) {
      const x = u * w + j(3), y = v * h + j(3), rr = (r * h + j(2)) + grow;
      ctx.moveTo(x + rr, y);
      ctx.arc(x, y, rr, 0, Math.PI * 2);
    }
  };
  path(h * 0.03);
  ctx.fillStyle = INK;
  ctx.fill();
  path(0);
  ctx.fillStyle = '#fffbea';
  ctx.fill();
  // Belly shade.
  ctx.save();
  path(0);
  ctx.clip();
  ctx.fillStyle = 'rgba(160,150,170,0.55)';
  ctx.beginPath();
  ctx.ellipse(w * 0.52, h * 0.92, w * 0.42, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Speed streak: tapered ink line, thin head (left) to a fat tail (right). */
function drawStreak(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  const y = h / 2 + j(1.5);
  ctx.beginPath();
  ctx.moveTo(w * 0.03, y);
  ctx.quadraticCurveTo(w * 0.55, y - h * 0.12, w * 0.97, y - h * 0.22);
  ctx.lineTo(w * 0.97, y + h * 0.22);
  ctx.quadraticCurveTo(w * 0.55, y + h * 0.12, w * 0.03, y);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
}

/** Task 2 Q3 = A: Classic American cartoon spinning-leg motion blur circle ("Wheel o' Feet")! */
function drawWheel(ctx: CanvasRenderingContext2D, w: number, h: number, j: (a: number) => number): void {
  const cx = w * 0.5, cy = h * 0.52;
  const rx = w * 0.40, ry = h * 0.36;
  // Soft cream/white motion-blur disc behind ink whirl arcs
  const grad = ctx.createRadialGradient(cx, cy, ry * 0.15, cx, cy, rx);
  grad.addColorStop(0, 'rgba(255,252,238,0.42)');
  grad.addColorStop(0.65, 'rgba(255,248,225,0.28)');
  grad.addColorStop(1, 'rgba(255,248,225,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // 4 bold comic whirl speed-arcs rotating around the pedaling feet
  const arcs = [
    [0.15, 1.55, 0.92, 0.055],
    [1.95, 3.20, 0.78, 0.048],
    [3.55, 4.95, 0.95, 0.055],
    [5.15, 6.10, 0.68, 0.042],
  ] as const;
  ctx.strokeStyle = INK;
  for (const [a0, a1, rScale, lw] of arcs) {
    ctx.beginPath();
    ctx.ellipse(cx + j(3), cy + j(3), rx * rScale, ry * rScale, j(0.06), a0 + j(0.08), a1 + j(0.08));
    ctx.lineWidth = h * lw;
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ layer

export interface PanicFxAnchors {
  /** Selected actor's eyes and feet (world), its route heading (unit, horizontal). */
  heroHead: Vector3;
  heroFeet: Vector3;
  heading: Vector3;
  /** World head radius of the selected actor (m). */
  heroRadius: number;
  /** The selected actor's feet at an earlier performance time (for what it leaves behind). */
  heroAt: (perf: number, out: Vector3) => Vector3;
  /** Side actors: `lag` = peek delay, `exit` = performance time it starts ducking back out. */
  companions: ReadonlyArray<{ head: Vector3; radius: number; side: number; lag: number; exit: number; visible: boolean }>;
}

type Slot = { sprite: Sprite; material: SpriteMaterial };

export class OpeningPanicFx {
  readonly group = new Group();
  private readonly plates = new Map<PlateKind, [CanvasTexture, CanvasTexture]>();
  private readonly pool: Slot[] = [];
  private used = 0;
  private built = false;
  private fontRetry = false;

  constructor() {
    this.group.name = 'opening-panic-fx';
    this.group.visible = false;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const { material } of this.pool) material.dispose();
    for (const [a, b] of this.plates.values()) { a.dispose(); b.dispose(); }
    this.plates.clear();
    this.pool.length = 0;
  }

  /** Pose every mark for performance time `perf` (call after the lens is final for the frame). */
  update(perf: number, camera: PerspectiveCamera, anchors: PanicFxAnchors, reduced: boolean): void {
    this.build();
    this.used = 0;
    this.group.visible = true;
    camera.updateMatrixWorld();
    const boil = reduced ? 0 : Math.floor(perf * BOIL_FPS) % 2;
    this.heroTake(perf, camera, anchors, boil, reduced);
    this.companionMarks(perf, camera, anchors, boil, reduced);
    this.coilTicks(perf, camera, anchors, boil, reduced);
    this.takeoff(perf, camera, anchors, boil, reduced);
    this.scramble(perf, camera, anchors, boil, reduced);
    this.zip(perf, camera, anchors, boil, reduced);
    for (let i = this.used; i < this.pool.length; i += 1) this.pool[i].sprite.visible = false;
  }

  // ---------------------------------------------------------------- beats

  /** The take: !! pops beside the head as it springs up, shock strokes, then one sweat drop. */
  private heroTake(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    const R = a.heroRadius;
    const at = BEATS.accent;
    const end = BEATS.pull + 0.42;
    const w = life(t, at, end, 0.02, 0.16);
    if (w > 0) {
      const s = pop(t - at, reduced);
      this.mark('bang2', boil, camera, a.heroHead, -1.3, 0.95, R, 1.75 * s, 0.17, 0.62, -0.2 + 0.03 * Math.sin(t * 5), w);
      const shock = life(t, at, BEATS.settleH + 0.3, 0.02, 0.14);
      if (shock > 0) this.mark('shock', boil, camera, a.heroHead, 0, 0.12, R, 3.4 * (0.8 + 0.2 * pop(t - at, reduced)), 0.2, 2.4, 0, shock, false);
    }
    // One drop beads at the temple, runs down the cheek and falls off.
    const drop = t - (BEATS.settleH - 0.1);
    const dw = life(t, BEATS.settleH - 0.1, BEATS.settleH + 0.55, 0.05, 0.12);
    if (dw > 0) {
      const slide = smooth(drop / 0.3) * 0.38 + Math.max(0, drop - 0.3) ** 2 * 6;
      this.mark('sweat', boil, camera, a.heroHead, 1.0, 0.5 - slide, R, 0.8, 0.08, 0.3, 0.15, dw);
    }
    // Round 3 gulp: swallow ticks either side of the chin as it goes down, and a drop that beads
    // on the temple with the inhale and flicks off on the swallow.
    const g = OPENING_PANIC.gulp;
    const swallow = g.at + g.up;
    const gw = life(t, swallow - 0.02, swallow + g.down + 0.24, 0.03, 0.1);
    if (gw > 0) {
      const s = pop(t - (swallow - 0.02), reduced);
      const sink = 0.1 * smooth((t - swallow) / g.down);
      for (const side of [-1, 1]) {
        const slot = this.mark('tick', boil, camera, a.heroHead, side * 1.12, -0.56 - sink, R, 0.9 * s, 0.07, 0.24, 0, gw, false);
        if (slot && side < 0) slot.material.rotation = Math.PI;
      }
    }
    const fly = Math.max(0, t - swallow);
    const fw = life(t, g.at, swallow + 0.48, 0.06, 0.12);
    if (fw > 0) {
      this.mark('sweat', boil, camera, a.heroHead, 0.98 + 1.2 * fly, 0.62 + 1.5 * fly - 7 * fly * fly, R, 0.72, 0.07, 0.26,
        0.25 + 1.4 * fly, fw, false);
    }
  }

  /**
   * The side actors peek in curious (?), and flinch to ! as they realise, right before they duck
   * back out (round 3: the mark is gone as the head zips out, it never clings to the frame edge).
   */
  private companionMarks(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    for (const c of a.companions) {
      if (!c.visible) continue;
      // 第六轮：两人撞在一起之后一起冒叹号（不再先冒问号）。
      const enter = FLING.start + FLING.sideLag + 0.07 + 0.12 + (c.side > 0 ? 0.05 : 0);
      const realise = enter;
      const w = life(t, enter, c.exit + 0.05, 0.03, 0.06);
      if (w <= 0) continue;
      const curious = false;
      const s = curious ? pop(t - enter, reduced) : pop(t - realise, reduced);
      const wobble = curious && !reduced ? 0.1 * Math.sin(2 * Math.PI * 1.3 * (t - enter)) : 0;
      this.mark(curious ? 'ask' : 'bang', boil, camera, c.head, -c.side * 0.4, 1.35, c.radius, 1.4 * s, 0.14, 0.46,
        -c.side * 0.22 + wobble, w);
    }
  }

  /** Spring-loaded coil: tremble ticks either side of the hips while it holds. */
  private coilTicks(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    const w = life(t, BEATS.coil - 0.02, BEATS.takeoff + 0.02, 0.04, 0.04);
    if (w <= 0) return;
    const hip = a.heroFeet.clone().lerp(a.heroHead, 0.42);
    const shake = reduced ? 0 : (boil ? 0.06 : -0.06);
    for (const side of [-1, 1]) {
      const slot = this.mark('tick', boil, camera, hip, side * (1.6 + shake), 0, a.heroRadius, 1.3, 0.08, 0.34, 0, w);
      if (slot && side < 0) slot.material.rotation = Math.PI;
    }
  }

  /** Take-off: a dust ring bursts off the floor, streaks rise under it. */
  private takeoff(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    const at = BEATS.takeoff;
    const age = t - at;
    if (age < 0 || age > 0.6) return;
    const ground = a.heroAt(at, new Vector3());
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const scale = a.heroRadius / REFERENCE_RADIUS;
    for (const [k, dx, size] of [[0, -1, 1], [1, 1, 0.9], [2, -0.45, 0.7], [3, 0.5, 0.75]] as const) {
      const grow = smooth(age / 0.32);
      const p = ground.clone().addScaledVector(right, dx * (0.3 + 0.5 * grow) * scale).add(new Vector3(0, (0.16 + 0.14 * grow + k * 0.03) * scale, 0));
      this.world('dust', (boil + k) % 2, camera, p, (0.5 + 0.35 * grow) * size * scale, life(t, at, at + 0.6, 0.02, 0.28), dx < 0 ? 0.1 : -0.1, true);
    }
    const sw = life(t, at, at + 0.3, 0.02, 0.14);
    if (sw > 0) {
      // Rising streaks under the airborne body (the jump lives in the clip's hips, so measure
      // down from the eyes): fat end up towards the body, thin end trailing down.
      const soles = a.heroHead.clone().add(new Vector3(0, -1.05 * scale, 0));
      for (const [k, dx] of [[0, -0.5], [1, -0.17], [2, 0.17], [3, 0.5]] as const) {
        const length = (0.55 + 0.25 * (k % 2)) * scale;
        const p = soles.clone().addScaledVector(right, dx * 0.55 * scale).add(new Vector3(0, -length * 0.5 - (k % 2) * 0.1 * scale, 0));
        this.world('streak', boil, camera, p, length / PLATE_ASPECT.streak, sw, Math.PI / 2, false);
      }
    }
  }

  /** Running on the spot ("Off Like a Shot"): comic spinning-feet blur circle + puffs kicked back every half stride! */
  private scramble(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    const from = BEATS.scramble, to = BEATS.run;
    if (t < from || t > to + 0.5) return;
    const scale = a.heroRadius / REFERENCE_RADIUS;
    // Classic cartoon "Wheel o' Feet" spinning motion circle right around the fast-pedaling feet!
    const wheelW = life(t, from + 0.04, to + 0.05, 0.06, 0.08);
    if (wheelW > 0) {
      const wheelPos = a.heroFeet.clone().add(new Vector3(0, 0.38 * scale, 0));
      const spin = reduced ? 0 : -(t - from) * 18.0;
      this.world('wheel', boil, camera, wheelPos, 0.76 * scale, wheelW * 0.90, spin, true);
    }
    const step = 0.095;
    for (let k = 0; ; k += 1) {
      const born = from + 0.03 + k * step;
      if (born > to || born > t) break;
      const age = t - born;
      if (age > 0.44) continue;
      const feet = a.heroAt(born, new Vector3());
      const back = a.heading.clone().multiplyScalar(-(0.20 + 0.68 * smooth(age / 0.44)) * scale);
      const lateral = new Vector3(a.heading.z, 0, -a.heading.x).multiplyScalar((k % 2 ? 0.15 : -0.15) * scale);
      const p = feet.add(back).add(lateral).add(new Vector3(0, (0.09 + 0.20 * smooth(age / 0.44)) * scale, 0));
      this.world('dust', (boil + k) % 2, camera, p, (0.24 + 0.26 * smooth(age / 0.25)) * scale, life(t, born, born + 0.44, 0.02, 0.2), 0, true);
    }
    // Two drops fly off the head, backwards and up, then fall.
    for (const [k, born] of [[0, from + 0.04], [1, from + 0.17]] as const) {
      const age = t - born;
      if (age < 0 || age > 0.5) continue;
      const head = a.heroAt(born, new Vector3()).add(new Vector3(0, a.heroHead.y - a.heroFeet.y, 0));
      const side = new Vector3(a.heading.z, 0, -a.heading.x).multiplyScalar((k ? 1 : -1) * 0.25 * scale * age / 0.5);
      const p = head.addScaledVector(a.heading, -1.1 * age * scale).add(side).add(new Vector3(0, (0.25 + 1.5 * age - 4.5 * age * age) * scale, 0));
      this.world('sweat', boil, camera, p, 0.24 * scale, life(t, born, born + 0.5, 0.03, 0.15), k ? 0.6 : -0.6, false);
    }
  }

  /** Off like a shot: a dust cloud hangs where it stood, streaks trail behind the runner. */
  private zip(t: number, camera: PerspectiveCamera, a: PanicFxAnchors, boil: number, reduced: boolean): void {
    const at = BEATS.run;
    const age = t - at;
    if (age < 0 || age > 1.6) return;
    const scale = a.heroRadius / REFERENCE_RADIUS;
    const spot = a.heroAt(at, new Vector3());
    const cloud = life(t, at, at + 1.6, 0.03, 0.7);
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    for (const [k, dx, dy, size] of [[0, 0, 0.3, 1.25], [1, -0.42, 0.18, 0.95], [2, 0.42, 0.16, 0.9], [3, 0.05, 0.62, 0.8]] as const) {
      const grow = smooth(age / 0.5);
      const p = spot.clone().addScaledVector(right, dx * (0.8 + 0.4 * grow) * scale).add(new Vector3(0, (dy + 0.12 * grow) * scale, 0));
      this.world('dust', (boil + k) % 2, camera, p, (0.55 + 0.25 * grow) * size * scale, cloud, 0, true);
    }
    // Streaks behind the runner along its heading (screen-projected), gone as it gets small.
    const sw = life(t, at + 0.04, at + 1.1, 0.06, 0.4);
    if (sw <= 0) return;
    const feet = a.heroFeet;
    const lateral = new Vector3(a.heading.z, 0, -a.heading.x);
    const angle = this.screenAngle(camera, feet, feet.clone().add(a.heading));
    for (const [k, h, l] of [[0, 0.35, -0.32], [1, 0.75, 0.3], [2, 1.12, -0.18], [3, 0.55, 0.05], [4, 1.38, 0.22]] as const) {
      const length = (0.95 + 0.35 * (k % 2)) * scale;
      const p = feet.clone().addScaledVector(a.heading, -(0.75 + 0.18 * (k % 3)) * scale).addScaledVector(lateral, l * scale).add(new Vector3(0, h * scale, 0));
      this.world('streak', (boil + k) % 2, camera, p, length / PLATE_ASPECT.streak, sw, angle, true);
    }
  }

  // ---------------------------------------------------------------- placement

  /** Screen angle (rad, CCW from screen right) of the world direction a → b. */
  private screenAngle(camera: PerspectiveCamera, a: Vector3, b: Vector3): number {
    const pa = a.clone().project(camera), pb = b.clone().project(camera);
    return Math.atan2((pb.y - pa.y), (pb.x - pa.x) * camera.aspect);
  }

  /**
   * A mark beside a head: offset (head radii, view plane), size (head radii) clamped to
   * [minFrac, maxFrac] of the half screen height, then kept inside the frame.
   */
  private mark(kind: PlateKind, boil: number, camera: PerspectiveCamera, anchor: Vector3, ox: number, oy: number, radius: number,
    size: number, minFrac: number, maxFrac: number, rotation: number, opacity: number, keepInFrame = true): Slot | null {
    if (opacity <= 0.001 || size <= 1e-4) return null;
    const view = anchor.clone().applyMatrix4(camera.matrixWorldInverse);
    const depth = -view.z - 0.06;
    if (depth <= camera.near * 2) return null;
    const tanY = Math.tan(camera.fov * Math.PI / 360), tanX = tanY * camera.aspect;
    const rFrac = radius / (depth * tanY);
    const frac = Math.min(maxFrac, Math.max(minFrac, size * rFrac));
    let x = (view.x + ox * radius) / (depth * tanX);
    let y = (view.y + oy * radius) / (depth * tanY);
    if (keepInFrame) {
      const half = frac * PLATE_ASPECT[kind] * 0.5;
      const mx = 0.95 - half / camera.aspect, my = 0.94 - frac * 0.5;
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
    }
    const p = new Vector3(x * depth * tanX, y * depth * tanY, -depth).applyMatrix4(camera.matrixWorld);
    const world = frac * depth * tanY;
    return this.place(kind, boil, p, world, opacity, rotation, false);
  }

  /** A mark at a world point with a world size (m, plate height). */
  private world(kind: PlateKind, boil: number, camera: PerspectiveCamera, point: Vector3, size: number, opacity: number, rotation: number, depthTested: boolean): Slot | null {
    if (opacity <= 0.001 || size <= 1e-4) return null;
    const view = point.clone().applyMatrix4(camera.matrixWorldInverse);
    if (-view.z <= camera.near * 2) return null;
    return this.place(kind, boil, point, size, opacity, rotation, depthTested);
  }

  private place(kind: PlateKind, boil: number, point: Vector3, height: number, opacity: number, rotation: number, depthTested: boolean): Slot {
    const slot = this.take();
    const map = this.plates.get(kind)![boil % 2];
    const m = slot.material;
    if (m.map !== map) {
      // Only the first map changes the program (USE_MAP); swapping plates after that is a uniform.
      if (!m.map) m.needsUpdate = true;
      m.map = map;
    }
    // Marks: always on top, writing their own depth (sharp under the depth of field).
    // World dust / streaks: hidden by whatever stands in front of them.
    m.depthFunc = depthTested ? LessEqualDepth : AlwaysDepth;
    m.depthWrite = !depthTested;
    m.alphaTest = depthTested ? 0.02 : 0.35;
    m.opacity = Math.min(1, opacity);
    m.rotation = rotation;
    slot.sprite.renderOrder = depthTested ? 8 : 12;
    slot.sprite.position.copy(point);
    slot.sprite.scale.set(height * PLATE_ASPECT[kind], height, 1);
    slot.sprite.visible = true;
    return slot;
  }

  private take(): Slot {
    if (this.used < this.pool.length) return this.pool[this.used++];
    const material = new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false });
    const sprite = new Sprite(material);
    sprite.frustumCulled = false;
    sprite.visible = false;
    this.group.add(sprite);
    const slot = { sprite, material };
    this.pool.push(slot);
    this.used++;
    return slot;
  }

  private build(): void {
    if (this.built) return;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    const fontReady = !fonts?.check || fonts.check(`96px ${MARK_FONT}`);
    const both = (w: number, h: number, draw: Parameters<typeof plate>[2]): [CanvasTexture, CanvasTexture] => [plate(w, h, draw, 0), plate(w, h, draw, 1)];
    this.plates.set('bang2', both(256, 256, drawMark('!!', '#ffffff', '#e8202a')));
    this.plates.set('ask', both(256, 256, drawMark('?', '#53d6ff', '#1b2a8a')));
    this.plates.set('bang', both(256, 256, drawMark('!', '#ffe14d', '#e8202a')));
    this.plates.set('shock', both(512, 512, drawShock));
    this.plates.set('sweat', both(128, 192, drawSweat));
    this.plates.set('tick', both(128, 128, drawTick));
    this.plates.set('dust', both(320, 256, drawDust));
    this.plates.set('streak', both(512, 64, drawStreak));
    this.plates.set('wheel', both(320, 256, drawWheel));
    this.built = true;
    // The punctuation face loads at boot; if it was not ready yet, redraw the marks once it is.
    if (!fontReady && fonts?.load && !this.fontRetry) {
      this.fontRetry = true;
      void fonts.load(`96px ${MARK_FONT}`).then(() => {
        for (const kind of ['bang2', 'ask', 'bang'] as const) {
          const old = this.plates.get(kind)!;
          const text = kind === 'bang2' ? drawMark('!!', '#ffffff', '#e8202a') : kind === 'ask' ? drawMark('?', '#53d6ff', '#1b2a8a') : drawMark('!', '#ffe14d', '#e8202a');
          this.plates.set(kind, both(256, 256, text));
          old[0].dispose(); old[1].dispose();
        }
      }).catch(() => undefined);
    }
  }
}

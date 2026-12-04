import {
  Box3,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { runCyclesPerSecond } from '../config/run-cadence';
import { applyCurvedWorld } from './curved-world';

/**
 * Nannan's alternating lean-back sprint layer (Task 5; elongated figure-8 cartoon wheel replacement).
 * - `'a'` (default): Lean-back torso + trailing arms riding at normal grounded height while real 3D legs
 *   snap-hide into the pelvis and are replaced by twin side-by-side out-of-phase elongated horizontal
 *   oval / figure-8 cartoon wheels (`+1 body-length` fore-aft span!).
 *   Supports two user-reviewable wheel art styles:
 *   - `'blur'`: Classic Sonic / Tom & Jerry royal-blue leg-blur + white sneaker-flash mass + comic speed arcs.
 *   - `'comic'`: Pure American-comic thick-ink white/cyan/yellow speed-line vortex (no solid blue leg core).
 * - `'b'` and `'c'`: legacy noodle-arm alternatives preserved.
 */
export type NoodleRunStyle = 'a' | 'b' | 'c';
export type NannanRunGait = 'normal' | 'cartoon' | 'ed' | 'wheel';
export type NoodleWheelLook = 'blur' | 'comic';

export interface NoodleRunContext {
  dt: number;
  active: boolean;       // Eligible running state (grounded, not rolling, not game over, not opening)
  upperBodyYield: boolean; // True during gadget cast / ultimate launcher / status stumble
  lookbackActive: boolean; // Task 4 tongue lookback active — keep noodle sprint while letting head turn cleanly!
  speed: number;
  excited: boolean;      // High speed, Golden Rose, or close chaser — triggers noodle sprint eagerly
  stridePhase: number;   // Continuous run cycle (cycles, 1.0 = full left+right stride)
}

interface LimbTriple {
  upper: Object3D;
  lower: Object3D;
  end: Object3D;
  upperAxis: 'x' | 'y' | 'z';
  lowerAxis: 'x' | 'y' | 'z';
}

function dominantAxis(child: Object3D): 'x' | 'y' | 'z' {
  const ax = Math.abs(child.position.x);
  const ay = Math.abs(child.position.y);
  const az = Math.abs(child.position.z);
  if (ax >= ay && ax >= az) return 'x';
  if (ay >= ax && ay >= az) return 'y';
  return 'z';
}

interface RigBones {
  hips: Object3D;
  spine: Object3D;
  chest: Object3D;
  neck: Object3D;
  head: Object3D;
  shoulderL: Object3D;
  shoulderR: Object3D;
  armL: LimbTriple;
  armR: LimbTriple;
  legL: LimbTriple;
  legR: LimbTriple;
  footL: Object3D;
  footR: Object3D;
  toesL: Object3D | null;
  toesR: Object3D | null;
}

const DEG = Math.PI / 180;
const WORLD_UP = new Vector3(0, 1, 0);
const WORLD_FWD = new Vector3(0, 0, 1);

/**
 * Restored 2026-11-25 Ed-style lean-back run tuning (verbatim from baseline `cd8504a`).
 * Angles in degrees, in character root space. Legs toward front, arms toward back.
 */
const ED_LEAN_BACK = {
  leanDeg: 38,
  leanBobDeg: 2,
  leanHips: 0.4, leanSpine: 0.3, leanChest: 0.3,
  headExtraDeg: 3,
  headBobDeg: 3,
  lookbackHeadForwardDeg: 28,
  twistDeg: 7, rollDeg: 3,
  shoulderBackDeg: 8,
  armMidDeg: 62, armAmpDeg: 26,
  armSplayDeg: 18, armSplaySwingDeg: 10,
  forearmLag: 0.85, elbowRestDeg: 8, elbowMaxDeg: 50, handFlapDeg: 22,
  upperArmStretch: 1.08, forearmStretch: 1.18,
  thighMidDeg: 12, thighAmpDeg: 24,
  kneeBaseDeg: 24, kneeLoadDeg: 8, kneeSwingDeg: 50,
  legOut: 0.08,
  toeDownDeg: 32,
  hop: 0.025, hopLag: 0.45,
} as const;

/**
 * New elongated horizontal cartoon wheel lean-back sprint tuning.
 * Upper body keeps the ~25° backward lean & trailing arms while twin elongated
 * horizontal oval / figure-8 wheels replace the hidden 3D legs underneath at normal grounded height.
 */
const LEAN_BACK = {
  leanDeg: 35,            // hips + spine + chest pitch; hips→neck line reads ~25° backward lean
  leanBobDeg: 3.0,        // lively rhythmic nod synced to twin-wheel churn
  leanHips: 0.36, leanSpine: 0.32, leanChest: 0.32,
  headExtraDeg: 3.5,      // head sits slightly further back than torso line
  headBobDeg: 3.2,        // head nods a beat after each churn
  lookbackHeadForwardDeg: 28, // head comes forward while lookback tongue shows
  shoulderBackDeg: 10,
  armMidDeg: 78, armAmpDeg: 20, // trailing arms stream cleanly behind the leaned-back torso (58°..98°)
  armSplayDeg: 22, armSplaySwingDeg: 11, // clear silhouette past blue hood from chase camera
  forearmLag: 0.85, elbowRestDeg: 8, elbowMaxDeg: 42, handFlapDeg: 28,
  upperArmStretch: 1.12, forearmStretch: 1.22,
} as const;

interface SideWheelUnit {
  /** Outer positioned & non-uniformly scaled horizontal oval container (`scale.z = elongationZ`). */
  oval: Group;
  /** Spinning inner core (rotates around X inside `oval` → exact elliptical orbital motion!). */
  spinCore: Group;
  /** Counter-phased outer speed-aura ring (rotates faster with stepped comic snap). */
  spinAura: Group;
  /** Rear ground-skim comic kick sparks. */
  kickSparks: Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  side: 1 | -1;
}

interface WheelFxRig {
  root: Group;
  left: SideWheelUnit;
  right: SideWheelUnit;
  coreDiscMat: MeshBasicMaterial;
  coreBandMat: MeshBasicMaterial;
  auraDiscMat: MeshBasicMaterial;
  sparkMat: MeshBasicMaterial;
  blurDiscTex: CanvasTexture;
  blurBandTex: CanvasTexture;
  comicDiscTex: CanvasTexture;
  comicBandTex: CanvasTexture;
  auraDiscTex: CanvasTexture;
  sparkTex: CanvasTexture;
  geometries: Array<PlaneGeometry | CylinderGeometry>;
  wheelRadiusY: number;
  elongationZ: number;
  appliedLook: NoodleWheelLook | null;
}

function drawTaperedArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  start: number,
  end: number,
  width: number,
  color: string,
  outlineWidth: number,
): void {
  const steps = 28;
  const ptsOut: Array<[number, number]> = [];
  const ptsIn: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + (end - start) * t;
    const taper = Math.sin(t * Math.PI);
    const half = width * 0.5 * (0.14 + 0.86 * Math.pow(taper, 0.65));
    ptsOut.push([cx + Math.cos(a) * (radius + half), cy + Math.sin(a) * (radius + half)]);
    ptsIn.push([cx + Math.cos(a) * (radius - half), cy + Math.sin(a) * (radius - half)]);
  }
  ctx.beginPath();
  ctx.moveTo(ptsOut[0][0], ptsOut[0][1]);
  for (let i = 1; i < ptsOut.length; i++) ctx.lineTo(ptsOut[i][0], ptsOut[i][1]);
  for (let i = ptsIn.length - 1; i >= 0; i--) ctx.lineTo(ptsIn[i][0], ptsIn[i][1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outlineWidth > 0) {
    ctx.lineWidth = outlineWidth;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111018';
    ctx.stroke();
  }
}

/**
 * Style 1 (`blur`): Classic Sonic / Tom & Jerry / Road Runner open-center royal-blue blurred leg-wheel disc
 * with crisp hollow hub (prevents flat whirlpool illusion!), chunky `#111018` comic ink outlines,
 * racing royal-blue leg smears, white/cyan sneaker-flash crescents, and outer velocity arcs.
 */
function makeBlurDiscTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // 1. Open-center royal-blue leg-blur ring (r = 98..206 — hollow center keeps silhouette unmistakably vertical!)
  ctx.beginPath();
  ctx.arc(c, c, 210, 0, Math.PI * 2);
  ctx.arc(c, c, 94, 0, Math.PI * 2, true);
  ctx.closePath();
  ctx.fillStyle = '#111018';
  ctx.fill();

  const grad = ctx.createRadialGradient(c, c, 98, c, c, 204);
  grad.addColorStop(0.0, '#0a339c');
  grad.addColorStop(0.48, '#1660f5');
  grad.addColorStop(0.84, '#2c82ff');
  grad.addColorStop(1.0, '#0f47cc');
  ctx.beginPath();
  ctx.arc(c, c, 202, 0, Math.PI * 2);
  ctx.arc(c, c, 102, 0, Math.PI * 2, true);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // 2. Dynamic royal-blue & deep-blue leg-stride smear crescents (2 opposing feet chasing around the oval!)
  drawTaperedArc(ctx, c, c, 152, 0.05, 2.25, 58, '#092d8f', 0);
  drawTaperedArc(ctx, c, c, 152, 3.20, 5.40, 56, '#092d8f', 0);
  drawTaperedArc(ctx, c, c, 166, 0.30, 2.05, 36, '#4fa6ff', 5.5);
  drawTaperedArc(ctx, c, c, 166, 3.45, 5.20, 36, '#4fa6ff', 5.5);

  // 3. Two bold white + cryo-cyan blurred cartoon shoe-sole flash crescents whipping along the outer rim!
  drawTaperedArc(ctx, c, c, 186, 0.12, 1.65, 32, '#ffffff', 6.5);
  drawTaperedArc(ctx, c, c, 186, 3.26, 4.78, 32, '#ffffff', 6.5);
  drawTaperedArc(ctx, c, c, 174, 1.92, 3.04, 24, '#3be8ff', 5.5);
  drawTaperedArc(ctx, c, c, 174, 5.06, 6.14, 24, '#3be8ff', 5.5);

  // 4. Inner high-contrast comic spoke accents (figure-8 crossing flashes across the hollow hub edge)
  drawTaperedArc(ctx, c, c, 120, 0.85, 2.55, 18, '#8fd4ff', 4.5);
  drawTaperedArc(ctx, c, c, 120, 4.00, 5.70, 18, '#8fd4ff', 4.5);

  // 5. Outer speed-line slashes breaking cleanly past the blue blur boundary
  drawTaperedArc(ctx, c, c, 224, 0.50, 2.05, 16, '#3be8ff', 4.5);
  drawTaperedArc(ctx, c, c, 224, 3.65, 5.18, 16, '#ffe44d', 4.5);
  drawTaperedArc(ctx, c, c, 236, 2.30, 3.42, 12, '#ffffff', 4);
  drawTaperedArc(ctx, c, c, 236, 5.42, 6.45, 12, '#ffffff', 4);

  // 6. Crisp inner ink outline framing the open center
  ctx.beginPath();
  ctx.arc(c, c, 98, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#111018';
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Style 1 (`blur`) 3D cylindrical tread texture: chunky royal-blue blurred leg bands + white shoe flashes
 * + crisp `#111018` comic outlines wrapping the elongated 3D oval for unmistakable rear-camera readability!
 */
function makeBlurBandTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  // Chunky blue tread band with thick black top/bottom comic ink edges
  ctx.fillStyle = '#111018';
  ctx.fillRect(0, 22, w, h - 44);
  const bg = ctx.createLinearGradient(0, 30, 0, h - 30);
  bg.addColorStop(0.0, '#0d3ec2');
  bg.addColorStop(0.25, '#1966ff');
  bg.addColorStop(0.5, '#3b8fff');
  bg.addColorStop(0.75, '#145bf2');
  bg.addColorStop(1.0, '#092c88');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 32, w, h - 64);

  const drawStreak = (x0: number, len: number, y: number, thick: number, color: string, outline: number) => {
    const drawOne = (ox: number) => {
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.quadraticCurveTo(ox + len * 0.48, y - thick * 0.62, ox + len, y);
      ctx.quadraticCurveTo(ox + len * 0.48, y + thick * 0.62, ox, y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      if (outline > 0) {
        ctx.lineWidth = outline;
        ctx.strokeStyle = '#111018';
        ctx.stroke();
      }
    };
    drawOne(x0);
    if (x0 + len > w) drawOne(x0 - w);
  };

  drawStreak(16, 210, 66, 34, '#082678', 4);
  drawStreak(270, 215, 188, 34, '#082678', 4);
  drawStreak(56, 226, 128, 42, '#ffffff', 6);
  drawStreak(316, 198, 128, 36, '#3be8ff', 5.5);
  drawStreak(140, 170, 76, 24, '#8fd1ff', 4);
  drawStreak(370, 165, 180, 24, '#ffffff', 4.5);
  drawStreak(22, 130, 184, 22, '#ffe44d', 4.5);
  drawStreak(286, 135, 70, 22, '#ffe44d', 4.5);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Style 2 (`comic`): Pure American-comic open-center thick-ink spinning speed-line wheel (NO solid blue fill!) —
 * crisp hollow hub (`r < 92`) framed by sweeping white/cyan/volt-yellow tapered velocity crescents & sharp sparks.
 */
function makeComicDiscTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // Outer sweeping bold comic speed-ring (white + cryo-cyan + volt-yellow with chunky `#111018` outlines)
  drawTaperedArc(ctx, c, c, 214, 0.05, 1.92, 30, '#3be8ff', 7.5);
  drawTaperedArc(ctx, c, c, 214, 2.22, 3.72, 26, '#ffffff', 7);
  drawTaperedArc(ctx, c, c, 214, 4.02, 5.76, 28, '#ffe44d', 7.5);

  // Mid-outer razor speed slashes
  drawTaperedArc(ctx, c, c, 172, 0.62, 2.72, 28, '#ffffff', 7);
  drawTaperedArc(ctx, c, c, 172, 3.18, 5.12, 28, '#3be8ff', 7);
  drawTaperedArc(ctx, c, c, 172, 5.38, 6.22, 22, '#ffffff', 6);

  // Inner open-rim crossing motion whips (center r < 92 stays cleanly transparent!)
  drawTaperedArc(ctx, c, c, 128, 0.18, 2.28, 22, '#ffe44d', 6);
  drawTaperedArc(ctx, c, c, 128, 2.68, 4.62, 22, '#ffffff', 6);
  drawTaperedArc(ctx, c, c, 128, 4.92, 6.12, 18, '#3be8ff', 5.5);
  drawTaperedArc(ctx, c, c, 102, 1.15, 2.85, 14, '#ffffff', 4.5);
  drawTaperedArc(ctx, c, c, 102, 4.25, 5.95, 14, '#3be8ff', 4.5);

  // Sharp comic 4-point velocity sparks around outer perimeter
  const drawSpark = (angle: number, dist: number, r: number, color: string) => {
    const sx = c + Math.cos(angle) * dist;
    const sy = c + Math.sin(angle) * dist;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.6);
    ctx.lineTo(r * 0.55, 0);
    ctx.lineTo(0, r * 1.6);
    ctx.lineTo(-r * 0.55, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#111018';
    ctx.stroke();
    ctx.restore();
  };
  drawSpark(2.02, 232, 14, '#ffe44d');
  drawSpark(3.84, 232, 13, '#3be8ff');
  drawSpark(5.90, 230, 14, '#ffffff');

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Style 2 (`comic`) 3D tread texture: open crisp white/cyan/yellow comic speed-lines & sharp sparks
 * wrapping the elongated 3D oval with thick black outlines (zero solid blue fill!).
 */
function makeComicBandTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  const drawStreak = (x0: number, len: number, y: number, thick: number, color: string) => {
    const drawOne = (ox: number) => {
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.quadraticCurveTo(ox + len * 0.45, y - thick * 0.60, ox + len, y);
      ctx.quadraticCurveTo(ox + len * 0.45, y + thick * 0.60, ox, y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 8.5;
      ctx.strokeStyle = '#111018';
      ctx.stroke();
    };
    drawOne(x0);
    if (x0 + len > w) drawOne(x0 - w);
  };

  drawStreak(10, 240, 44, 38, '#ffffff');
  drawStreak(262, 232, 52, 34, '#3be8ff');
  drawStreak(66, 252, 104, 42, '#3be8ff');
  drawStreak(330, 208, 110, 38, '#ffe44d');
  drawStreak(18, 224, 166, 38, '#ffe44d');
  drawStreak(252, 244, 172, 40, '#ffffff');
  drawStreak(128, 210, 218, 34, '#ffffff');
  drawStreak(354, 184, 216, 32, '#3be8ff');

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Thin crisp outer speed-aura arcs layered around BOTH styles for extra high-speed comic snap. */
function makeAuraDiscTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  drawTaperedArc(ctx, c, c, 114, 0.25, 1.45, 11, '#ffffff', 3.4);
  drawTaperedArc(ctx, c, c, 114, 2.35, 3.70, 12, '#3be8ff', 3.4);
  drawTaperedArc(ctx, c, c, 114, 4.45, 5.65, 11, '#ffe44d', 3.4);
  drawTaperedArc(ctx, c, c, 94, 1.35, 2.55, 8, '#ffffff', 2.8);
  drawTaperedArc(ctx, c, c, 94, 4.05, 5.20, 8, '#3be8ff', 2.8);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Rear ground-skim comic speed-kick streaks shooting backward off the heel of the elongated wheels. */
function makeKickSparkTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  const drawDart = (x0: number, y0: number, x1: number, y1: number, thick: number, color: string) => {
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * thick * 0.5;
    const ny = (dx / len) * thick * 0.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(mx + nx, my + ny);
    ctx.lineTo(x1, y1);
    ctx.lineTo(mx - nx, my - ny);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#111018';
    ctx.stroke();
  };

  drawDart(18, 92, 232, 34, 22, '#ffffff');
  drawDart(46, 108, 242, 68, 18, '#3be8ff');
  drawDart(12, 66, 198, 18, 16, '#ffe44d');

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const GAIT_ROTATION: readonly NannanRunGait[] = ['normal', 'cartoon', 'wheel'];

function nextGaitDuration(): number {
  return 12 + Math.random() * 3;
}

function randomWheelLook(): NoodleWheelLook {
  return Math.random() < 0.5 ? 'blur' : 'comic';
}

function parseInitialStyle(): NoodleRunStyle {
  try {
    const q = new URLSearchParams(location.search).get('noodleStyle')?.toLowerCase();
    if (q === 'a' || q === 'b' || q === 'c') return q;
  } catch { /* ignore non-browser */ }
  return 'a';
}

function parseInitialGait(): NannanRunGait | null {
  try {
    const q = new URLSearchParams(location.search).get('nannanGait')?.toLowerCase();
    if (q === 'normal' || q === 'cartoon' || q === 'ed' || q === 'wheel') return q;
  } catch { /* ignore non-browser */ }
  return null;
}

function parseInitialWheelLook(): NoodleWheelLook | null {
  try {
    const q = new URLSearchParams(location.search).get('noodleWheel')?.toLowerCase();
    if (q === 'blur' || q === 'comic') return q;
  } catch { /* ignore non-browser */ }
  return null;
}

function parseInitialForce(): boolean {
  try {
    const params = new URLSearchParams(location.search);
    if (params.get('nannanGait')) return true;
    const q = params.get('noodleForce');
    return q === '1' || q === 'true';
  } catch { return false; }
}

function smoothstep(x: number): number {
  const t = MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Crisp comic back-out overshoot curve (`0 -> ~1.16 -> 1`) for the ~0.18s snap transition. */
function backOut(x: number): number {
  const t = MathUtils.clamp(x, 0, 1);
  const c1 = 2.1;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * Procedural post-retarget bone layer & unified 12-15s run gait controller applied to Nannan's
 * `LuluPresentation` VRM skeleton right after standard retargeting and BEFORE ground support & launcher grip.
 *
 * Four selectable/previewable run gaits:
 * - `'normal'`: Pure original `Nannan_Run`.
 * - `'cartoon'`: Pure original `Nannan_CartoonRun` (`RunAlternate`).
 * - `'ed'`: Restored 2026-11-25 Ed-style lean-back run (quick bent-knee steps + trailing arms).
 * - `'wheel'`: New +1 body-length twin side-by-side out-of-phase elongated horizontal oval / ∞ cartoon wheels
 *   replacing hidden real 3D legs (`'blur'` royal-blue leg blur OR `'comic'` pure speed-line vortex).
 */
export class NannanNoodleRun {
  style: NoodleRunStyle = parseInitialStyle();
  gait: NannanRunGait = parseInitialGait() ?? 'normal';
  wheelLook: NoodleWheelLook = parseInitialWheelLook() ?? randomWheelLook();
  forceActive = parseInitialForce();

  /** Overall procedural overlay weight (max of active procedural gaits). */
  weight = 0;
  /** Upper-body arm/torso blend (yields cleanly during gadget throw/aim). */
  upperWeight = 1;

  private wheelLookLocked = parseInitialWheelLook() !== null;
  private gaitTimer = nextGaitDuration();
  private edWeight = 0;
  private wheelWeight = 0;
  private legacyWeight = 0;
  private phase = 0;
  private lockPhase = 0;
  private wheelPhase = 0;
  private time = 0;
  private bones: RigBones | null = null;
  private leftAxis = new Vector3(1, 0, 0);
  private activeNow = false;
  private lookBlend = 0;
  private groundLockValue = 0;
  private hopValue = 0;
  private restToeL: Vector3 | null = null;
  private restToeR: Vector3 | null = null;
  private fxRig: WheelFxRig | null = null;

  // Reusable scratch math (zero per-frame allocations)
  private readonly rootInvQ = new Quaternion();
  private readonly rootQ = new Quaternion();
  private readonly bonePos = new Vector3();
  private readonly childPos = new Vector3();
  private readonly curDir = new Vector3();
  private readonly wantDir = new Vector3();
  private readonly deltaQ = new Quaternion();
  private readonly parentQ = new Quaternion();
  private readonly worldQ = new Quaternion();
  private readonly targetLocalQ = new Quaternion();
  private readonly axisScratch = new Vector3();
  private readonly rotX = new Quaternion();
  private readonly rotY = new Quaternion();
  private readonly rotZ = new Quaternion();
  private readonly combinedQ = new Quaternion();

  constructor(private readonly root: Object3D, target: Object3D) {
    this.bones = this.bind(target);
    if (this.bones) {
      // Measure actual character left axis (+X in VRM 1 where +Z is forward and +Y is up)
      root.updateWorldMatrix(true, true);
      const lPos = this.bones.armL.upper.getWorldPosition(new Vector3());
      const rPos = this.bones.armR.upper.getWorldPosition(new Vector3());
      const inv = root.getWorldQuaternion(new Quaternion()).invert();
      this.leftAxis.copy(lPos).sub(rPos).applyQuaternion(inv).setY(0).normalize();
      if (this.leftAxis.lengthSq() < 0.1) this.leftAxis.set(1, 0, 0);
      // Rest-pose (feet flat) foot→toes directions, used to keep the sole flat through stance in Ed run.
      const toeDir = (foot: Object3D, toes: Object3D | null) => toes
        ? toes.getWorldPosition(new Vector3()).sub(foot.getWorldPosition(new Vector3())).applyQuaternion(inv).normalize()
        : null;
      this.restToeL = toeDir(this.bones.footL, this.bones.toesL);
      this.restToeR = toeDir(this.bones.footR, this.bones.toesR);
      this.fxRig = this.buildWheelFx(this.bones, target);
    }
  }

  private buildWheelFx(b: RigBones, target: Object3D): WheelFxRig | null {
    const blurDiscTex = makeBlurDiscTexture();
    const blurBandTex = makeBlurBandTexture();
    const comicDiscTex = makeComicDiscTexture();
    const comicBandTex = makeComicBandTexture();
    const auraDiscTex = makeAuraDiscTexture();
    const sparkTex = makeKickSparkTexture();
    if (!blurDiscTex || !blurBandTex || !comicDiscTex || !comicBandTex || !auraDiscTex || !sparkTex) {
      blurDiscTex?.dispose();
      blurBandTex?.dispose();
      comicDiscTex?.dispose();
      comicBandTex?.dispose();
      auraDiscTex?.dispose();
      sparkTex?.dispose();
      return null;
    }

    this.root.updateMatrixWorld(true);
    const toRoot = (obj: Object3D) => this.root.worldToLocal(obj.getWorldPosition(new Vector3()));
    const hipL = toRoot(b.legL.upper);
    const hipR = toRoot(b.legR.upper);
    // Measure actual sole bottom in root-local coordinates (`footL` bone sits mid-ankle, ~0.15m above sole!)
    const targetWorldBox = new Box3().setFromObject(target);
    const minLocal = this.root.worldToLocal(targetWorldBox.min.clone());
    const maxLocal = this.root.worldToLocal(targetWorldBox.max.clone());
    const floorLocalY = Math.min(minLocal.y, maxLocal.y);
    const hipLocalY = (hipL.y + hipR.y) * 0.5;
    const fullLegHeight = Math.max(0.42, hipLocalY - floorLocalY);
    const halfSep = Math.max(0.06, Math.abs(hipL.x - hipR.x) * 0.5);

    // A1: Match FULL real floor-to-hip vertical leg height (`2*ry ≈ fullLegHeight`), sitting flush on the floor
    // shadow right under Nannan's hips (never a floating flat UFO puddle!), while stretching fore-to-aft
    // by +1 body-length (`elongationZ = 2.22`) into an iconic standing horizontal oval / ∞ cartoon running wheel!
    const ry = fullLegHeight * 0.56;
    const elongationZ = 2.22;
    const wheelWidth = ry * 0.60;
    const baseY = floorLocalY + ry * 0.88;
    const baseZ = ry * 0.38;

    const root = new Group();
    root.name = 'NannanWheelFx';
    root.visible = false;

    const coreDiscMat = new MeshBasicMaterial({
      map: blurDiscTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    const coreBandMat = new MeshBasicMaterial({
      map: blurBandTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    const auraDiscMat = new MeshBasicMaterial({
      map: auraDiscTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    const sparkMat = new MeshBasicMaterial({
      map: sparkTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    applyCurvedWorld(coreDiscMat);
    applyCurvedWorld(coreBandMat);
    applyCurvedWorld(auraDiscMat);
    applyCurvedWorld(sparkMat);

    const outerDiscGeo = new PlaneGeometry(ry * 2.08, ry * 2.08);
    const innerDiscGeo = new PlaneGeometry(ry * 1.98, ry * 1.98);
    const bandGeo = new CylinderGeometry(ry * 0.96, ry * 0.96, wheelWidth, 40, 1, true);
    const auraGeo = new PlaneGeometry(ry * 2.38, ry * 2.38);
    const sparkGeo = new PlaneGeometry(ry * 1.85, ry * 0.92);

    const makeSide = (side: 1 | -1): SideWheelUnit => {
      // Twin side-by-side layout under left & right hips with plump 3D tread visible from rear chase & 3/4!
      const baseX = side * (halfSep + wheelWidth * 0.54);
      const oval = new Group();
      oval.position.set(baseX, baseY, baseZ);
      oval.scale.set(1, 1, elongationZ);
      oval.rotation.y = side * 0.11;

      // Rotating core inside non-uniformly scaled `oval` → true elliptical orbital motion!
      const spinCore = new Group();
      const band = new Mesh(bandGeo, coreBandMat);
      band.rotation.z = Math.PI * 0.5;
      band.renderOrder = 3;
      spinCore.add(band);

      // -PI/2 maps plane +X to world +Z (forward), so clockwise canvas arcs match forward +X spin!
      const outerDisc = new Mesh(outerDiscGeo, coreDiscMat);
      outerDisc.position.x = side * wheelWidth * 0.48;
      outerDisc.rotation.y = -Math.PI * 0.5;
      outerDisc.renderOrder = 4;
      spinCore.add(outerDisc);

      const innerDisc = new Mesh(innerDiscGeo, coreDiscMat);
      innerDisc.position.x = -side * wheelWidth * 0.45;
      innerDisc.rotation.y = -Math.PI * 0.5;
      innerDisc.renderOrder = 4;
      spinCore.add(innerDisc);

      // Counter-phased stepped comic outer speed-aura ring
      const spinAura = new Group();
      const auraDisc = new Mesh(auraGeo, auraDiscMat);
      auraDisc.position.x = side * wheelWidth * 0.56;
      auraDisc.rotation.y = -Math.PI * 0.5;
      auraDisc.renderOrder = 5;
      spinAura.add(auraDisc);

      oval.add(spinCore, spinAura);
      root.add(oval);

      // Rear floor-skimming comic kick sparks (sibling of `oval`, not Z-stretched)
      const kickSparks = new Mesh(sparkGeo, sparkMat);
      kickSparks.position.set(baseX * 1.04, floorLocalY + ry * 0.36, baseZ - ry * elongationZ * 0.94);
      // +PI/2 maps texture +X to -Z (backward) so sparks launch cleanly behind the heel!
      kickSparks.rotation.y = Math.PI * 0.5 - side * 0.18;
      kickSparks.renderOrder = 5;
      root.add(kickSparks);

      return { oval, spinCore, spinAura, kickSparks, baseX, baseY, baseZ, side };
    };

    const left = makeSide(1);
    const right = makeSide(-1);
    this.root.add(root);

    return {
      root,
      left,
      right,
      coreDiscMat,
      coreBandMat,
      auraDiscMat,
      sparkMat,
      blurDiscTex,
      blurBandTex,
      comicDiscTex,
      comicBandTex,
      auraDiscTex,
      sparkTex,
      geometries: [outerDiscGeo, innerDiscGeo, bandGeo, auraGeo, sparkGeo],
      wheelRadiusY: ry,
      elongationZ,
      appliedLook: null,
    };
  }

  private syncWheelLook(): void {
    const fx = this.fxRig;
    if (!fx || fx.appliedLook === this.wheelLook) return;
    fx.appliedLook = this.wheelLook;
    const isBlur = this.wheelLook === 'blur';
    fx.coreDiscMat.map = isBlur ? fx.blurDiscTex : fx.comicDiscTex;
    fx.coreBandMat.map = isBlur ? fx.blurBandTex : fx.comicBandTex;
    fx.coreDiscMat.needsUpdate = true;
    fx.coreBandMat.needsUpdate = true;
  }

  dispose(): void {
    if (!this.fxRig) return;
    this.fxRig.root.removeFromParent();
    this.fxRig.blurDiscTex.dispose();
    this.fxRig.blurBandTex.dispose();
    this.fxRig.comicDiscTex.dispose();
    this.fxRig.comicBandTex.dispose();
    this.fxRig.auraDiscTex.dispose();
    this.fxRig.sparkTex.dispose();
    for (const geo of this.fxRig.geometries) geo.dispose();
    this.fxRig.coreDiscMat.dispose();
    this.fxRig.coreBandMat.dispose();
    this.fxRig.auraDiscMat.dispose();
    this.fxRig.sparkMat.dispose();
    this.fxRig = null;
  }

  /** Base NativeMotion clip required by the currently active run gait. */
  get desiredBaseState(): 'Run' | 'RunAlternate' {
    return this.gait === 'cartoon' && this.style === 'a' ? 'RunAlternate' : 'Run';
  }

  /** 0..1 while Ed lean-back runs grounded: `LuluPresentation` pulls a floating sole down to the floor. */
  get groundLock(): number {
    return this.groundLockValue;
  }

  /** Vertical hop/buoyancy (metres), added after the ground correction. */
  get hop(): number {
    return this.hopValue;
  }

  private bind(target: Object3D): RigBones | null {
    const get = (name: string) => target.getObjectByName(name) ?? null;
    const hips = get('hips'), spine = get('spine'), chest = get('chest'), neck = get('neck'), head = get('head');
    const shoulderL = get('shoulderL'), shoulderR = get('shoulderR');
    const uArmL = get('upper_armL'), lArmL = get('lower_armL'), handL = get('handL');
    const uArmR = get('upper_armR'), lArmR = get('lower_armR'), handR = get('handR');
    const uLegL = get('upper_legL'), lLegL = get('lower_legL'), footL = get('footL'), toesL = get('toesL');
    const uLegR = get('upper_legR'), lLegR = get('lower_legR'), footR = get('footR'), toesR = get('toesR');
    if (!hips || !spine || !chest || !neck || !head || !shoulderL || !shoulderR ||
      !uArmL || !lArmL || !handL || !uArmR || !lArmR || !handR ||
      !uLegL || !lLegL || !footL || !uLegR || !lLegR || !footR) {
      return null;
    }
    return {
      hips, spine, chest, neck, head, shoulderL, shoulderR,
      armL: { upper: uArmL, lower: lArmL, end: handL, upperAxis: dominantAxis(lArmL), lowerAxis: dominantAxis(handL) },
      armR: { upper: uArmR, lower: lArmR, end: handR, upperAxis: dominantAxis(lArmR), lowerAxis: dominantAxis(handR) },
      legL: { upper: uLegL, lower: lLegL, end: footL, upperAxis: dominantAxis(lLegL), lowerAxis: dominantAxis(footL) },
      legR: { upper: uLegR, lower: lLegR, end: footR, upperAxis: dominantAxis(lLegR), lowerAxis: dominantAxis(footR) },
      footL, footR, toesL, toesR,
    };
  }

  setStyle(style: NoodleRunStyle, forceActive?: boolean): void {
    this.style = style;
    if (forceActive !== undefined) {
      this.forceActive = forceActive;
      if (forceActive && style === 'a' && (this.gait === 'normal' || this.gait === 'cartoon')) {
        this.gait = 'wheel';
      }
    }
  }

  setRunGait(gait: NannanRunGait, locked = true): void {
    this.style = 'a';
    this.gait = gait;
    this.forceActive = locked;
    this.gaitTimer = nextGaitDuration();
  }

  setWheelLook(look: NoodleWheelLook, forceWheel?: boolean): void {
    this.wheelLook = look;
    this.wheelLookLocked = true;
    if (forceWheel) {
      this.style = 'a';
      this.gait = 'wheel';
      this.forceActive = true;
      this.gaitTimer = nextGaitDuration();
    }
  }

  reset(afterOpening = false): void {
    this.weight = 0;
    this.edWeight = 0;
    this.wheelWeight = 0;
    this.legacyWeight = 0;
    this.upperWeight = 1;
    if (!this.forceActive) {
      // Right out of opening `continueOpening` runs `RunAlternate` (cartoon), so start there seamlessly!
      this.gait = afterOpening ? 'cartoon' : 'normal';
    }
    if (!this.wheelLookLocked) {
      this.wheelLook = randomWheelLook();
    }
    this.gaitTimer = nextGaitDuration();
    this.phase = 0;
    this.lockPhase = 0;
    this.wheelPhase = 0;
    this.time = 0;
    this.lookBlend = 0;
    this.activeNow = false;
    this.groundLockValue = 0;
    this.hopValue = 0;
    if (this.fxRig) this.fxRig.root.visible = false;
  }

  /** Advance unified 12-15s run gait rotation & per-gait blend weights. */
  step(ctx: NoodleRunContext): void {
    const dt = Math.min(0.05, Math.max(0, ctx.dt));
    this.time += dt;

    const baseHz = runCyclesPerSecond(ctx.speed);
    const cadenceHz = MathUtils.clamp(2.2 + (ctx.speed - 11) * 0.085, 2.0, 3.6);
    this.phase += dt * cadenceHz * Math.PI * 2;
    this.lockPhase = ctx.stridePhase * Math.PI * 2;
    // Twin cartoon wheel angular speed: brisk comic churn tracking live run speed!
    if (this.wheelWeight <= 0.001) {
      this.wheelPhase = this.lockPhase;
    } else {
      this.wheelPhase += dt * baseHz * 3.15 * Math.PI * 2;
    }

    this.activeNow = ctx.active;
    const lookTarget = ctx.lookbackActive ? 1 : 0;
    const lookRate = lookTarget > this.lookBlend ? 1 / 0.16 : 1 / 0.14;
    this.lookBlend = MathUtils.clamp(this.lookBlend + Math.sign(lookTarget - this.lookBlend) * dt * lookRate, 0, 1);

    if (!ctx.active) {
      // Fast clean elastic pop-out back to real legs on jump, roll, stumble, or non-run state
      this.edWeight = Math.max(0, this.edWeight - dt / 0.14);
      this.wheelWeight = Math.max(0, this.wheelWeight - dt / 0.13);
      this.legacyWeight = Math.max(0, this.legacyWeight - dt / 0.14);
      this.weight = Math.max(this.edWeight, this.wheelWeight, this.legacyWeight);
      this.upperWeight = Math.min(1, this.upperWeight + dt / 0.15);
      return;
    }

    // Unified 12-15s gait cycle across the 3 kept Nannan runs: normal -> cartoon -> wheel (random 4A blur / 4B comic)
    if (!this.forceActive && this.style === 'a' && !ctx.lookbackActive) {
      this.gaitTimer -= dt;
      if (this.gaitTimer <= 0) {
        const idx = GAIT_ROTATION.indexOf(this.gait);
        this.gait = GAIT_ROTATION[(idx + 1) % GAIT_ROTATION.length];
        if (this.gait === 'wheel' && !this.wheelLookLocked) {
          this.wheelLook = randomWheelLook();
        }
        this.gaitTimer = nextGaitDuration();
      }
    }

    const wantLegacy = this.style !== 'a' ? 1 : 0;
    const wantEd = this.style === 'a' && this.gait === 'ed' ? 1 : 0;
    const wantWheel = this.style === 'a' && this.gait === 'wheel' ? 1 : 0;

    const moveToward = (cur: number, target: number, inDur: number, outDur: number) => {
      const rate = target > cur ? 1 / inDur : 1 / outDur;
      return MathUtils.clamp(cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), dt * rate), 0, 1);
    };
    this.edWeight = moveToward(this.edWeight, wantEd, 0.30, 0.22);
    // A4: Crisp comic elastic ~0.18s wind-up + pop-in transition into twin wheels!
    this.wheelWeight = moveToward(this.wheelWeight, wantWheel, 0.18, 0.14);
    this.legacyWeight = moveToward(this.legacyWeight, wantLegacy, 0.32, 0.24);
    this.weight = Math.max(this.edWeight, this.wheelWeight, this.legacyWeight);

    const targetUpper = ctx.upperBodyYield ? 0 : 1;
    const upperRate = targetUpper < this.upperWeight ? (1 / 0.10) : (1 / 0.22);
    this.upperWeight = MathUtils.clamp(
      this.upperWeight + Math.sign(targetUpper - this.upperWeight) * Math.min(Math.abs(targetUpper - this.upperWeight), dt * upperRate),
      0, 1,
    );
  }

  /** Apply the active procedural run layer onto Nannan's posed VRM skeleton inside `LuluPresentation.sync()`. */
  apply(lookbackActive: boolean): void {
    this.groundLockValue = 0;
    this.hopValue = 0;
    if (!this.bones) {
      if (this.fxRig) this.fxRig.root.visible = false;
      return;
    }

    const uScale = smoothstep(this.upperWeight);

    // Priority 1: New +1 body-length twin horizontal oval cartoon wheels replacing hidden legs
    if (this.wheelWeight > 0.001) {
      this.root.updateWorldMatrix(true, true);
      this.root.getWorldQuaternion(this.rootQ);
      this.rootInvQ.copy(this.rootQ).invert();
      this.applyWheelSprint(this.wheelWeight, smoothstep(this.wheelWeight) * uScale);
      return;
    }

    if (this.fxRig) this.fxRig.root.visible = false;

    // Priority 2: Restored 2026-11-25 Ed-style lean-back run
    if (this.edWeight > 0.001) {
      const w = smoothstep(this.edWeight);
      this.root.updateWorldMatrix(true, true);
      this.root.getWorldQuaternion(this.rootQ);
      this.rootInvQ.copy(this.rootQ).invert();
      this.applyEdLeanBack(w, w * uScale);
      return;
    }

    // Priority 3: Legacy styles 'b' / 'c' (only if explicitly selected via setStyle)
    const w = smoothstep(this.legacyWeight);
    if (w <= 0.001) return;
    const uW = w * uScale;
    const b = this.bones;

    this.root.updateWorldMatrix(true, true);
    this.root.getWorldQuaternion(this.rootQ);
    this.rootInvQ.copy(this.rootQ).invert();

    const ph = this.phase;
    const s1 = Math.sin(ph);
    const c1 = Math.cos(ph);
    const s2 = Math.sin(2 * ph);
    const c2 = Math.cos(2 * ph);

    // Style-specific posture, giant stride, and unmistakable noodle-arm signatures
    let leanDeg: number;      // Strong backward torso lean (-X around leftAxis tilts torso back toward -Z!)
    let twistDeg: number;     // Alternating torso yaw per stride
    let rollDeg: number;      // Playful lateral swagger roll
    let bounceY: number;      // Energetic bounding loft
    let strideScale: number;  // Big forward kick / bounding stride amplitude
    let legStretch: number;   // Subtle cartoon leg reach on giant strides
    let armBaseStretch: number; // Rubber-noodle arm elongation so chibi arms clear Nannan's giant blue hood!

    if (this.style === 'b') {
      // Style B: SpongeBob / Adventure Time — bouncy 22° backward lean + joyful side-to-side swagger,
      // arms raised SKY-HIGH ABOVE HEAD & HAIR BUN like an inflatable wavy-arm tube man!
      leanDeg = 22 + 3.8 * Math.sin(2 * ph + 0.5);
      twistDeg = 11 * s1;
      rollDeg = 13.5 * s1;
      bounceY = 0.075 * Math.abs(s1) - 0.018;
      strideScale = 1.04;
      legStretch = 0.10;
      armBaseStretch = 0.58;
    } else {
      // Style C: One Piece Luffy / Anime Gag Dash — proud 26° chest-out backward lean, giant wide-arc
      // bounding strides, arms streaming SUPER WIDE OUT & BACK like elastic Gum-Gum ribbon wings!
      leanDeg = 26 + 3.5 * c2;
      twistDeg = 19 * s1;
      rollDeg = 7.0 * s1;
      bounceY = 0.072 * Math.abs(s1) - 0.020;
      strideScale = 1.24;
      legStretch = 0.16;
      armBaseStretch = 0.54;
    }

    // 1. Bold Backward Torso Lean + Dynamic Stride Loft & Forward Pelvis Counter-Shift!
    b.hips.position.y += bounceY * w;
    const totalLeanRad = -leanDeg * DEG * uW;
    const twistRad = twistDeg * DEG * uW;
    const rollRad = rollDeg * DEG * uW;

    this.rotateBoneRoot(b.hips, totalLeanRad * 0.30, twistRad * 0.25, rollRad * 0.35);
    this.rotateBoneRoot(b.spine, totalLeanRad * 0.36, twistRad * 0.35, rollRad * 0.35);
    this.rotateBoneRoot(b.chest, totalLeanRad * 0.34, twistRad * 0.40, rollRad * 0.30);

    // Keep head proudly readable; during Task 4 lookback keep the full backward lean while letting head turn cleanly!
    const headCounter = lookbackActive ? 0.32 : 0.62;
    const headBob = (this.style === 'b' ? 6.5 * s2 : 4.2 * c2) * DEG * uW;
    const headRoll = lookbackActive ? 0 : -rollRad * 0.45;
    this.rotateBoneRoot(b.neck, -totalLeanRad * headCounter * 0.55 + headBob * 0.4, -twistRad * 0.30, headRoll * 0.5);
    this.rotateBoneRoot(b.head, -totalLeanRad * headCounter * 0.45 + headBob * 0.6, lookbackActive ? 0 : -twistRad * 0.25, headRoll * 0.5);

    // 2. Giant Bounding Cartoon Strides (big forward kicks out in front of the backward-leaning chest!)
    this.poseBigStrideLeg(b.legL, b.footL, +1, ph, w, strideScale, legStretch);
    this.poseBigStrideLeg(b.legR, b.footR, -1, ph + Math.PI, w, strideScale, legStretch);

    // 3. Unmistakable High Trailing Rubber-Noodle Arms (stretched cleanly along actual VRM bone length axis!)
    if (uW > 0.005) {
      this.poseNoodleArm(b.shoulderL, b.armL, +1, ph, uW, armBaseStretch);
      this.poseNoodleArm(b.shoulderR, b.armR, -1, ph + Math.PI, uW, armBaseStretch);
    }
  }

  /**
   * Giant cartoon bounding stride: bold forward reach (+Z) under the leaned-back chest +
   * dramatic trailing rear extension (-Z) + snappy tucked recovery knee!
   */
  private poseBigStrideLeg(
    leg: LimbTriple,
    foot: Object3D,
    side: 1 | -1,
    ph: number,
    w: number,
    scale: number,
    legStretch: number,
  ): void {
    const s = Math.sin(ph); // +1 = huge front kick, -1 = far rear push-off
    const c = Math.cos(ph);

    const lateralOut = side * (this.style === 'b' ? 0.24 : 0.16);
    const thighZ = (0.18 + 0.88 * s) * scale;
    const thighY = -0.74 + 0.46 * Math.max(0, s) + 0.16 * Math.max(0, c);
    this.wantDir.set(lateralOut, thighY, thighZ).normalize();
    this.aimBoneToRootDir(leg.upper, leg.lower, this.wantDir, w * 0.94);

    // Front kick swings lower leg far forward (+Z) for huge comical stride; rear phase folds calf tightly back & up!
    const kneeFold = Math.max(0, -s * 0.92 - c * 0.45);
    const frontKick = Math.max(0, s) * (0.58 + 0.35 * Math.max(0, -c));
    const calfZ = (frontKick * 0.92 - kneeFold * 0.98 - 0.08) * scale;
    const calfY = -0.84 + kneeFold * 0.86;
    this.wantDir.set(lateralOut * 0.7, calfY, calfZ).normalize();
    this.aimBoneToRootDir(leg.lower, leg.end, this.wantDir, w * 0.90);

    // Subtle cartoon leg stretch at peak stride extension so steps read huge even from the chase camera!
    const ext = Math.abs(s);
    this.applyAxisStretch(leg.upper, leg.upperAxis, 1 + legStretch * 0.55 * ext * w);
    this.applyAxisStretch(leg.lower, leg.lowerAxis, 1 + legStretch * 0.70 * ext * w);

    const anklePitch = (s > 0 ? -16 * s : 28 * (-s)) * DEG * w * 0.8;
    this.rotateBoneRoot(foot, anklePitch, 0, 0);
  }

  /**
   * 3-segment inertial rubber-noodle arm:
   * Stretches cleanly along each bone's actual local length axis so Nannan's chibi arms clear
   * his giant blue hood dramatically, creating unmistakable silhouettes for styles B and C.
   */
  private poseNoodleArm(
    shoulder: Object3D,
    arm: LimbTriple,
    side: 1 | -1,
    ph: number,
    w: number,
    armStretch: number,
  ): void {
    const shLift = (this.style === 'b' ? 28 : 18) * DEG * w;
    this.rotateBoneRoot(shoulder, -10 * DEG * w, -side * 12 * DEG * w, -side * shLift);

    if (this.style === 'b') {
      // === STYLE B: SpongeBob / Adventure Time — Sky-High Overhead W/U Inflatable Tube-Man Arms ===
      // Both arms tower HIGH ABOVE Nannan's giant blue hair bun, flailing wildly side-to-side like a tube man!
      const p0 = ph * 1.12;
      const p1 = p0 - 1.20;
      const p2 = p0 - 2.35;
      const overtone = Math.sin(2 * p0 + side * 1.1);

      this.wantDir.set(
        side * (0.48 + 0.34 * Math.sin(p0)),
        0.96 + 0.14 * Math.cos(p0),
        -0.22 - 0.16 * Math.sin(p0 + 0.6),
      ).normalize();
      this.aimBoneToRootDir(arm.upper, arm.lower, this.wantDir, w);

      // Forearms whip dramatically side-to-side overhead (unmistakable tall wavy noodle silhouette above the head!)
      this.wantDir.set(
        side * (0.14 + 0.82 * Math.sin(p1) + 0.28 * overtone),
        0.82 + 0.36 * Math.cos(p1),
        -0.28 - 0.34 * Math.sin(p1 - 0.4),
      ).normalize();
      this.aimBoneToRootDir(arm.lower, arm.end, this.wantDir, w);

      const wristX = (58 * Math.sin(p2) + 26 * Math.cos(2 * p2)) * DEG * w;
      const wristZ = side * (52 * Math.cos(p2) + 24 * overtone) * DEG * w;
      this.rotateBoneRoot(arm.end, wristX, 0, wristZ);

      const whip = Math.abs(Math.cos(p1));
      this.applyAxisStretch(arm.upper, arm.upperAxis, 1 + (armStretch * 0.78 + 0.09 * whip) * w);
      this.applyAxisStretch(arm.lower, arm.lowerAxis, 1 + (armStretch * 1.08 + 0.16 * whip) * w);
    } else {
      // === STYLE C: One Piece Luffy / Anime Gag Dash — Super-Wide Elastic Wing-Ribbon Figure-8 ===
      // Arms spread WIDE out past shoulder width & trail back like long rubber streamers in big swirling figure-8s!
      const p0 = ph;
      const p1 = ph - 1.05;
      const p2 = ph - 2.05;

      this.wantDir.set(
        side * (0.94 + 0.16 * Math.cos(p0)),
        0.24 + 0.42 * Math.sin(p0),
        -0.52 - 0.18 * Math.sin(p0),
      ).normalize();
      this.aimBoneToRootDir(arm.upper, arm.lower, this.wantDir, w);

      this.wantDir.set(
        side * (0.86 + 0.26 * Math.sin(2 * p1)),
        0.16 + 0.68 * Math.sin(p1),
        -0.66 + 0.24 * Math.cos(p1),
      ).normalize();
      this.aimBoneToRootDir(arm.lower, arm.end, this.wantDir, w);

      const wristX = (46 * Math.sin(p2)) * DEG * w;
      const wristY = side * (32 * Math.sin(2 * p2)) * DEG * w;
      const wristZ = side * (36 * Math.cos(p2)) * DEG * w;
      this.rotateBoneRoot(arm.end, wristX, wristY, wristZ);

      const whip = Math.abs(Math.cos(p1));
      this.applyAxisStretch(arm.upper, arm.upperAxis, 1 + (armStretch * 0.72 + 0.08 * whip) * w);
      this.applyAxisStretch(arm.lower, arm.lowerAxis, 1 + (armStretch * 1.05 + 0.14 * whip) * w);
    }
  }

  /**
   * Restored 2026-11-25 Ed-style lean-back run (verbatim from `cd8504a`).
   * Legs follow the base run phase with quick bent-knee steps; torso, head and arms ride on top.
   */
  private applyEdLeanBack(w: number, uW: number): void {
    const b = this.bones!;
    const P = ED_LEAN_BACK;
    const ph = this.lockPhase;
    const s1 = Math.sin(ph);
    const look = smoothstep(this.lookBlend);

    // 1. Torso thrown back. Pelvis and shoulders counter-twist, and body sways over stance foot.
    const lean = -(P.leanDeg + P.leanBobDeg * Math.cos(2 * ph)) * DEG * uW;
    const twist = P.twistDeg * s1 * DEG * uW;
    const roll = P.rollDeg * Math.cos(ph) * DEG * uW;
    this.rotateBoneRoot(b.hips, lean * P.leanHips, -twist * 0.5, roll * 0.4);
    this.rotateBoneRoot(b.spine, lean * P.leanSpine, twist * 0.2, roll * 0.3);
    this.rotateBoneRoot(b.chest, lean * P.leanChest, twist * 0.6, roll * 0.3);

    // 2. Head sits further back than torso and nods a beat late; comes forward cleanly during lookback.
    const headPitch = (-P.headExtraDeg - P.headBobDeg * Math.sin(2 * ph - 0.8) + P.lookbackHeadForwardDeg * look) * DEG * uW;
    const headYaw = -twist * 0.3 * (1 - look);
    const headRoll = -roll * 0.5 * (1 - look);
    this.rotateBoneRoot(b.neck, headPitch * 0.45, headYaw * 0.5, headRoll * 0.5);
    this.rotateBoneRoot(b.head, headPitch * 0.55, headYaw * 0.5, headRoll * 0.5);

    // 3. Quick bent-knee steps.
    this.poseEdShuffleLeg(b.legL, b.footL, b.toesL, this.restToeL, 1, ph, w);
    this.poseEdShuffleLeg(b.legR, b.footR, b.toesR, this.restToeR, -1, ph + Math.PI, w);

    // 4. Arms near original length, hanging behind and swinging with the stride.
    if (uW > 0.005) {
      this.poseEdTrailingArm(b.shoulderL, b.armL, 1, ph, uW);
      this.poseEdTrailingArm(b.shoulderR, b.armR, -1, ph + Math.PI, uW);
    }

    if (this.activeNow) this.groundLockValue = w;
    const hopWave = Math.sin(ph - P.hopLag);
    this.hopValue = P.hop * hopWave * hopWave * w;
  }

  /** Restored 2026-11-25 Ed leg: short, quick bent-knee step. `p`: sin = 1 at the front of the stride. */
  private poseEdShuffleLeg(
    leg: LimbTriple,
    foot: Object3D,
    toes: Object3D | null,
    restToe: Vector3 | null,
    side: 1 | -1,
    p: number,
    w: number,
  ): void {
    const P = ED_LEAN_BACK;
    const thigh = (P.thighMidDeg + P.thighAmpDeg * Math.sin(p)) * DEG;
    const lift = Math.max(0, Math.cos(p + 0.6));
    const knee = (P.kneeBaseDeg + P.kneeLoadDeg * Math.max(0, -Math.cos(p)) + P.kneeSwingDeg * lift * lift) * DEG;
    const calf = thigh - knee;
    const out = side * P.legOut;
    this.wantDir.set(out, -Math.cos(thigh), Math.sin(thigh)).normalize();
    this.aimBoneToRootDir(leg.upper, leg.lower, this.wantDir, w);
    this.wantDir.set(out * 0.7, -Math.cos(calf), Math.sin(calf)).normalize();
    this.aimBoneToRootDir(leg.lower, leg.end, this.wantDir, w);
    if (toes && restToe) {
      const toeDown = P.toeDownDeg * Math.pow(Math.max(0, Math.cos(p + 0.2)), 1.2) * DEG;
      this.wantDir.copy(restToe).applyAxisAngle(this.leftAxis, toeDown);
      this.aimBoneToRootDir(foot, toes, this.wantDir, w);
    }
  }

  /** Restored 2026-11-25 Ed trailing arm. */
  private poseEdTrailingArm(shoulder: Object3D, arm: LimbTriple, side: 1 | -1, p: number, w: number): void {
    const P = ED_LEAN_BACK;
    this.rotateBoneRoot(shoulder, -P.shoulderBackDeg * DEG * w, 0, 0);
    const upper = (P.armMidDeg + P.armAmpDeg * Math.sin(p)) * DEG;
    const splay = (P.armSplayDeg + P.armSplaySwingDeg * Math.sin(p)) * DEG;
    this.wantDir.set(side * Math.sin(splay), -Math.cos(splay) * Math.cos(upper), -Math.cos(splay) * Math.sin(upper));
    this.aimBoneToRootDir(arm.upper, arm.lower, this.wantDir, w);
    const fore = MathUtils.clamp(
      (P.armMidDeg + P.armAmpDeg * Math.sin(p - P.forearmLag) - P.elbowRestDeg) * DEG,
      upper - P.elbowMaxDeg * DEG, upper - 2 * DEG,
    );
    const splayFore = splay + 4 * DEG;
    this.wantDir.set(side * Math.sin(splayFore), -Math.cos(splayFore) * Math.cos(fore), -Math.cos(splayFore) * Math.sin(fore));
    this.aimBoneToRootDir(arm.lower, arm.end, this.wantDir, w);
    this.rotateBoneRoot(arm.end, P.handFlapDeg * Math.sin(p - 1.7) * DEG * w, 0, 0);
    this.applyAxisStretch(arm.upper, arm.upperAxis, 1 + (P.upperArmStretch - 1) * w);
    this.applyAxisStretch(arm.lower, arm.lowerAxis, 1 + (P.forearmStretch - 1) * w);
  }

  /**
   * New Round-2 cartoon wheel sprint:
   * - Crisp ~0.18s comic elastic wind-up (`rawW 0..0.36`) → snap-hide real 3D legs into pelvis
   *   (`upper_legL/R` scale → `0.001`) and pop in twin side-by-side out-of-phase `+1 body-length`
   *   elongated horizontal oval / ∞ cartoon wheels (`blur` OR `comic` look)!
   * - Keeps `groundLockValue = 0` while legs are hidden so `LuluPresentation.sync()` holds Nannan's
   *   hips & torso at exact normal grounded running height (A1).
   */
  private applyWheelSprint(rawW: number, uW: number): void {
    const b = this.bones!;
    const P = LEAN_BACK;
    const ph = this.wheelPhase;
    const s1 = Math.sin(ph);
    const c1 = Math.cos(ph);
    const look = smoothstep(this.lookBlend);

    // Phase 1 (`0..0.36`): brisk comic anticipation kick before legs morph into spinning oval wheels.
    // Phase 2 (`0.36..1.0`): hide real 3D legs completely & pop twin horizontal wheels in with backOut overshoot!
    const windT = MathUtils.clamp(rawW / 0.36, 0, 1);
    const windPulse = Math.sin(windT * Math.PI) * (rawW < 0.36 ? 1 : 0);
    const popT = MathUtils.clamp((rawW - 0.36) / 0.64, 0, 1);
    const hideT = smoothstep(popT * 2.4);

    // 1. Bold ~25° backward torso lean + dynamic twin-wheel counter-churn
    const lean = -(P.leanDeg + P.leanBobDeg * Math.cos(2 * ph) + 8 * windPulse) * DEG * uW;
    const hipYaw = 11 * s1 * DEG * uW;
    const chestYaw = -9.5 * s1 * DEG * uW;
    const hipRoll = 5.2 * c1 * DEG * uW;
    const chestRoll = -3.4 * c1 * DEG * uW;
    this.rotateBoneRoot(b.hips, lean * P.leanHips, hipYaw, hipRoll);
    this.rotateBoneRoot(b.spine, lean * P.leanSpine, chestYaw * 0.35, chestRoll * 0.45);
    this.rotateBoneRoot(b.chest, lean * P.leanChest, chestYaw * 0.65, chestRoll * 0.55);

    // 2. Head rides slightly further back than torso and nods cleanly; turns forward cleanly during lookback.
    const headPitch = (-P.headExtraDeg - P.headBobDeg * Math.sin(2 * ph - 0.8) + P.lookbackHeadForwardDeg * look) * DEG * uW;
    const headYaw = -chestYaw * 0.38 * (1 - look);
    const headRoll = -hipRoll * 0.45 * (1 - look);
    this.rotateBoneRoot(b.neck, headPitch * 0.45, headYaw * 0.5, headRoll * 0.5);
    this.rotateBoneRoot(b.head, headPitch * 0.55, headYaw * 0.5, headRoll * 0.5);

    // 3. Legs: crisp wind-up forward tuck during anticipation, then cleanly vanish (`scale = 0.001`) into hips!
    if (windPulse > 0.01) {
      const kick = 52 * windPulse * DEG;
      this.wantDir.set(0.14, -Math.cos(kick), Math.sin(kick)).normalize();
      this.aimBoneToRootDir(b.legL.upper, b.legL.lower, this.wantDir, windPulse * 0.9);
      this.wantDir.set(-0.14, -Math.cos(kick * 0.6), Math.sin(kick * 0.6)).normalize();
      this.aimBoneToRootDir(b.legR.upper, b.legR.lower, this.wantDir, windPulse * 0.9);
    }
    if (hideT > 0.001) {
      const legScale = MathUtils.lerp(1, 0.001, hideT);
      b.legL.upper.scale.setScalar(legScale);
      b.legR.upper.scale.setScalar(legScale);
      b.legL.upper.updateWorldMatrix(false, true);
      b.legR.upper.updateWorldMatrix(false, true);
    }

    // 4. Trailing cartoon arms streaming behind & splayed clearly past the blue hood.
    if (uW > 0.005) {
      this.poseWheelTrailingArm(b.shoulderL, b.armL, 1, ph * 0.55, uW);
      this.poseWheelTrailingArm(b.shoulderR, b.armR, -1, ph * 0.55 + Math.PI, uW);
    }

    // 5. Keep groundLockValue = 0 while legs are hidden so `LuluPresentation.sync()` preserves exact
    //    grounded torso/hip elevation instead of dragging the collapsed pelvis onto the floor!
    this.groundLockValue = 0;
    const bounce = Math.sin(ph);
    this.hopValue = (0.018 * windPulse) + (0.022 * bounce * bounce * popT);

    // 6. Drive the twin elongated horizontal oval / ∞ cartoon wheels!
    this.updateWheelFx(popT, ph);
  }

  private updateWheelFx(popT: number, ph: number): void {
    const fx = this.fxRig;
    if (!fx) return;
    if (popT <= 0.005) {
      fx.root.visible = false;
      return;
    }
    this.syncWheelLook();
    fx.root.visible = true;

    const elastic = Math.max(0.01, backOut(popT));
    const alpha = smoothstep(popT * 1.9);
    const isBlur = this.wheelLook === 'blur';
    const steppedAura = Math.floor(this.time * 18) * 0.85;

    const updateUnit = (unit: SideWheelUnit, phase: number, auraOffset: number) => {
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      // Living twin-wheel figure-8 (∞) churn: out-of-phase vertical lift, fore-aft surge, and slight camber sway!
      unit.oval.position.set(
        unit.baseX + unit.side * (0.014 * Math.sin(phase * 0.5)),
        unit.baseY + s * 0.026 * alpha,
        unit.baseZ + c * 0.062 * alpha,
      );
      unit.oval.scale.set(
        elastic * (0.96 + 0.06 * Math.abs(c)),
        elastic * (0.96 + 0.06 * Math.abs(s)),
        fx.elongationZ * elastic * (0.97 + 0.05 * Math.abs(c)),
      );
      unit.oval.rotation.z = unit.side * (0.065 + 0.075 * s);

      // Positive X rotation spins top forward (+Z) and bottom backward (-Z) inside the Z-elongated oval!
      unit.spinCore.rotation.x = phase;
      unit.spinAura.rotation.x = phase * 1.2 + steppedAura + auraOffset;

      // Rear ground-skim sparks pulse out of phase with each wheel's rear kick!
      const kickPulse = 0.55 + 0.45 * Math.max(0, -s);
      const sparkScale = elastic * (0.82 + 0.34 * kickPulse);
      unit.kickSparks.scale.set(sparkScale, sparkScale * (0.85 + 0.3 * Math.abs(c)), 1);
      unit.kickSparks.position.z = unit.baseZ - fx.wheelRadiusY * fx.elongationZ * 0.92 - 0.06 * kickPulse;
    };

    updateUnit(fx.left, ph, 0);
    updateUnit(fx.right, ph + Math.PI, Math.PI * 0.65);

    fx.coreDiscMat.opacity = (isBlur ? 0.97 : 0.98) * alpha;
    fx.coreBandMat.opacity = (isBlur ? 0.96 : 0.95) * alpha;
    fx.auraDiscMat.opacity = (isBlur ? 0.86 : 0.94) * alpha;
    fx.sparkMat.opacity = 0.90 * alpha;
  }

  /** Trailing arms for the elongated wheel sprint: swept clearly behind & outward past the hood. */
  private poseWheelTrailingArm(shoulder: Object3D, arm: LimbTriple, side: 1 | -1, p: number, w: number): void {
    const P = LEAN_BACK;
    this.rotateBoneRoot(shoulder, -P.shoulderBackDeg * DEG * w, 0, 0);
    const upper = (P.armMidDeg + P.armAmpDeg * Math.sin(p)) * DEG;
    const splay = (P.armSplayDeg + P.armSplaySwingDeg * Math.sin(p)) * DEG;
    this.wantDir.set(side * Math.sin(splay), -Math.cos(splay) * Math.cos(upper), -Math.cos(splay) * Math.sin(upper));
    this.aimBoneToRootDir(arm.upper, arm.lower, this.wantDir, w);
    const fore = MathUtils.clamp(
      (P.armMidDeg + P.armAmpDeg * Math.sin(p - P.forearmLag) - P.elbowRestDeg) * DEG,
      upper - P.elbowMaxDeg * DEG, upper - 2 * DEG,
    );
    const splayFore = splay + 5 * DEG;
    this.wantDir.set(side * Math.sin(splayFore), -Math.cos(splayFore) * Math.cos(fore), -Math.cos(splayFore) * Math.sin(fore));
    this.aimBoneToRootDir(arm.lower, arm.end, this.wantDir, w);
    this.rotateBoneRoot(arm.end, P.handFlapDeg * Math.sin(p - 1.7) * DEG * w, 0, 0);
    this.applyAxisStretch(arm.upper, arm.upperAxis, 1 + (P.upperArmStretch - 1) * w);
    this.applyAxisStretch(arm.lower, arm.lowerAxis, 1 + (P.forearmStretch - 1) * w);
  }

  /** Rotate a bone by Euler angles expressed in character root axes (`left`, `up`, `forward`). */
  private rotateBoneRoot(bone: Object3D, pitchRad: number, yawRad: number, rollRad: number): void {
    if (Math.abs(pitchRad) < 1e-5 && Math.abs(yawRad) < 1e-5 && Math.abs(rollRad) < 1e-5) return;
    if (!bone.parent) return;

    this.rotX.setFromAxisAngle(this.leftAxis, pitchRad);
    this.rotY.setFromAxisAngle(WORLD_UP, yawRad);
    this.rotZ.setFromAxisAngle(WORLD_FWD, rollRad);
    // Root-space delta rotation = Yaw * Pitch * Roll
    this.combinedQ.copy(this.rotY).multiply(this.rotX).multiply(this.rotZ);
    // Lift delta into world space: worldDelta = rootQ * combinedQ * rootInvQ
    this.deltaQ.copy(this.rootQ).multiply(this.combinedQ).multiply(this.rootInvQ);

    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(this.parentQ);
    this.worldQ.copy(this.parentQ).multiply(bone.quaternion);
    this.worldQ.premultiply(this.deltaQ);
    bone.quaternion.copy(this.parentQ.invert().multiply(this.worldQ));
    bone.updateWorldMatrix(false, true);
  }

  /**
   * Aim a limb bone so the vector `bone → child` points along `desiredRootDir` (in character root space),
   * slerped smoothly by `blend` from the currently retargeted pose (100% invariant to VRM bone roll!).
   */
  private aimBoneToRootDir(bone: Object3D, child: Object3D, desiredRootDir: Vector3, blend: number): void {
    if (blend <= 1e-4 || !bone.parent) return;
    bone.updateWorldMatrix(true, true);
    bone.getWorldPosition(this.bonePos);
    child.getWorldPosition(this.childPos);
    this.curDir.copy(this.childPos).sub(this.bonePos);
    if (this.curDir.lengthSq() < 1e-8) return;
    this.curDir.normalize().applyQuaternion(this.rootInvQ);

    // Shortest-arc rotation in root space from current bone direction to desired direction
    const dot = MathUtils.clamp(this.curDir.dot(desiredRootDir), -1, 1);
    if (dot < -0.999) {
      // Nearly antiparallel: pick safe orthogonal swing axis
      this.axisScratch.crossVectors(this.curDir, WORLD_UP);
      if (this.axisScratch.lengthSq() < 1e-4) this.axisScratch.set(1, 0, 0);
      this.axisScratch.normalize();
      this.combinedQ.setFromAxisAngle(this.axisScratch, Math.PI);
    } else {
      this.combinedQ.setFromUnitVectors(this.curDir, desiredRootDir);
    }
    // Convert root-space delta to world-space delta, then to bone-local target quaternion
    this.deltaQ.copy(this.rootQ).multiply(this.combinedQ).multiply(this.rootInvQ);
    bone.parent.getWorldQuaternion(this.parentQ);
    this.worldQ.copy(this.parentQ).multiply(bone.quaternion).premultiply(this.deltaQ);
    this.targetLocalQ.copy(this.parentQ.invert().multiply(this.worldQ));
    bone.quaternion.slerp(this.targetLocalQ, MathUtils.clamp(blend, 0, 1));
    bone.updateWorldMatrix(false, true);
  }

  /**
   * True rubber-hose noodle elongation along the bone's actual local length axis (`x` for VRM arms,
   * `y` for VRM legs!), gently slimming the perpendicular axes to preserve rubbery noodle volume.
   * Restored automatically at the start of every `LuluPresentation.sync()`.
   */
  private applyAxisStretch(bone: Object3D, axis: 'x' | 'y' | 'z', factor: number): void {
    if (Math.abs(factor - 1) < 1e-4) return;
    const slim = Math.pow(factor, -0.32); // keep noodle plump & readable (not too skinny)
    bone.scale.set(
      bone.scale.x * (axis === 'x' ? factor : slim),
      bone.scale.y * (axis === 'y' ? factor : slim),
      bone.scale.z * (axis === 'z' ? factor : slim),
    );
    bone.updateWorldMatrix(false, true);
  }

  debug(): Record<string, unknown> {
    return {
      style: this.style,
      gait: this.gait,
      wheelLook: this.wheelLook,
      desiredBaseState: this.desiredBaseState,
      forceActive: this.forceActive,
      edWeight: +this.edWeight.toFixed(3),
      wheelWeight: +this.wheelWeight.toFixed(3),
      weight: +this.weight.toFixed(3),
      upperWeight: +this.upperWeight.toFixed(3),
      gaitTimer: +this.gaitTimer.toFixed(2),
      lookBlend: +this.lookBlend.toFixed(3),
      groundLock: +this.groundLockValue.toFixed(3),
      hop: +this.hopValue.toFixed(4),
      fxVisible: Boolean(this.fxRig?.root.visible),
      elongationZ: this.fxRig ? +this.fxRig.elongationZ.toFixed(2) : 0,
    };
  }
}

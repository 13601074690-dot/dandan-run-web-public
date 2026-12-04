import { CanvasTexture, LinearFilter, PerspectiveCamera, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';

export interface NannanTapMarkState {
  /** 0 = hidden, 1..5 = progressive icon completeness matching tap count. */
  count: number;
  /** 0..1 visibility envelope (fades cleanly on timeout or tap-5 rage handoff). */
  opacity: number;
  /** 0..1 legacy decay pulse kept for compatibility. */
  pulse: number;
  /** Seconds elapsed since the most recent tap (drives damped Q-bounce elastic spring). */
  tapAge: number;
  /** Last tapped side relative to Nannan (-1 = left side clicked, +1 = right side clicked). */
  tapSide: number;
  /** 0..1 final tap-5 burst expansion progress (0 during taps 1..4). */
  burst: number;
  /** Elapsed clock for subtle high-charge comic tremor on stage 4+. */
  time: number;
  reducedMotion: boolean;
}

interface SpikeSpec {
  /** Polar angle around the crescent's inner arc center (degrees, 0 = right, -90 = up, +90 = down). */
  deg: number;
  /** Radial protrusion beyond the inner arc radius (canvas px). */
  len: number;
  /** Optional angular lean for sharper directional manga hook. */
  leanDeg?: number;
}

interface StageSpec {
  /** Radius of the inner concave crescent curve (smaller = deeper C-wrap). */
  innerR: number;
  /** Inner arc top & bottom angles (degrees). */
  topDeg: number;
  botDeg: number;
  /** Sharp calligraphic top-left & bottom-left tail extensions [dx, dy] from arc ends. */
  topTail: [number, number];
  botTail: [number, number];
  /** Thickness of the crescent body at the concave scallop valleys. */
  bodyWidth: number;
  /** Complete set of outer scalloped spikes for this stage (2 -> 3 -> 4 -> 5 -> 5). */
  spikes: SpikeSpec[];
  /** Calligraphic inner brushstroke peak half-width. */
  innerInkMax: number;
  /** Whether to draw the double dry-brush split streak along the inner ink arc. */
  doubleInnerInk: boolean;
  /** Outer scalloped contour peak half-width in the concave valleys. */
  outerInkMax: number;
  /** Hatching density & intensity inside spike roots. */
  hatchLines: number;
  hatchAlpha: number;
  /** Cream-beige fill gradient (stages 1-3 pure warm cream-beige; stages 4-5 warm goose-yellow/apricot blush). */
  fillLight: string;
  fillMid: string;
  fillEdge: string;
}

const CANVAS_SIZE = 640;
/** Shared x anchor for the inner concave arc midpoint so all 5 complete stages hug Nannan's right flank seamlessly. */
const INNER_ARC_X = 252;
const ARC_CY = 328;
const DEG = Math.PI / 180;
const INK = '#121318';

// 5 complete, self-contained hand-inked manga crescents (A2 + A3):
// Stage 1 (2 spikes slim) -> Stage 2 (3 spikes) -> Stage 3 (4 spikes matching left sketch)
// -> Stage 4 (5 spikes deepening C-arc) -> Stage 5 (5 spikes bold heavy-ink C-arc matching right sketch).
const STAGE_SPECS: StageSpec[] = [
  {
    // Stage 1: Sleek complete 2-spike slim manga crescent with crisp concave valleys.
    innerR: 220,
    topDeg: -38,
    botDeg: 40,
    topTail: [-30, -18],
    botTail: [-42, 16],
    bodyWidth: 28,
    spikes: [
      { deg: -15, len: 112, leanDeg: -5 },
      { deg: 17, len: 108, leanDeg: 4 },
    ],
    innerInkMax: 7.2,
    doubleInnerInk: false,
    outerInkMax: 4.3,
    hatchLines: 12,
    hatchAlpha: 0.52,
    fillLight: '#fbf0be',
    fillMid: '#f6e3a6',
    fillEdge: '#ecd58c',
  },
  {
    // Stage 2: Complete 3-spike slim crescent with bolder inner curve & deeper valleys.
    innerR: 212,
    topDeg: -43,
    botDeg: 45,
    topTail: [-36, -21],
    botTail: [-50, 19],
    bodyWidth: 34,
    spikes: [
      { deg: -30, len: 108, leanDeg: -6 },
      { deg: 1, len: 116, leanDeg: -2 },
      { deg: 32, len: 104, leanDeg: 5 },
    ],
    innerInkMax: 8.6,
    doubleInnerInk: false,
    outerInkMax: 4.6,
    hatchLines: 14,
    hatchAlpha: 0.56,
    fillLight: '#fbf0bb',
    fillMid: '#f6e3a4',
    fillEdge: '#ebd184',
  },
  {
    // Stage 3: Matches left reference sketch — slender vertical crescent, 4 scalloped spikes, long lower-left tail.
    innerR: 204,
    topDeg: -48,
    botDeg: 51,
    topTail: [-44, -24],
    botTail: [-64, 22],
    bodyWidth: 40,
    spikes: [
      { deg: -41, len: 112, leanDeg: -7 },
      { deg: -13, len: 118, leanDeg: -4 },
      { deg: 17, len: 112, leanDeg: 2 },
      { deg: 45, len: 96, leanDeg: 8 },
    ],
    innerInkMax: 10.4,
    doubleInnerInk: true,
    outerInkMax: 4.8,
    hatchLines: 17,
    hatchAlpha: 0.62,
    fillLight: '#fbefb8',
    fillMid: '#f6e2a0',
    fillEdge: '#eacc7a',
  },
  {
    // Stage 4: Deepening bold C-crescent with 5 scalloped spikes + warm goose-yellow tint.
    innerR: 168,
    topDeg: -66,
    botDeg: 68,
    topTail: [-66, -6],
    botTail: [-62, 14],
    bodyWidth: 48,
    spikes: [
      { deg: -60, len: 130, leanDeg: -9 },
      { deg: -26, len: 120, leanDeg: -5 },
      { deg: 6, len: 130, leanDeg: -1 },
      { deg: 38, len: 116, leanDeg: 5 },
      { deg: 67, len: 100, leanDeg: 9 },
    ],
    innerInkMax: 13.4,
    doubleInnerInk: true,
    outerInkMax: 5.1,
    hatchLines: 20,
    hatchAlpha: 0.66,
    fillLight: '#fceda8',
    fillMid: '#f4cf72',
    fillEdge: '#eaa446',
  },
  {
    // Stage 5: Matches right reference sketch — deep wide heavy-ink C-crescent, 5 dramatic horns, dry-brush split ink.
    innerR: 146,
    topDeg: -82,
    botDeg: 84,
    topTail: [-78, 2],
    botTail: [-68, 10],
    bodyWidth: 54,
    spikes: [
      { deg: -72, len: 158, leanDeg: -6 },
      { deg: -34, len: 136, leanDeg: -5 },
      { deg: 4, len: 150, leanDeg: -1 },
      { deg: 42, len: 134, leanDeg: 4 },
      { deg: 79, len: 114, leanDeg: 8 },
    ],
    innerInkMax: 17.2,
    doubleInnerInk: true,
    outerInkMax: 5.4,
    hatchLines: 23,
    hatchAlpha: 0.72,
    fillLight: '#fff0ae',
    fillMid: '#f6c85e',
    fillEdge: '#ec9232',
  },
];

type Pt = [number, number];

function polar(cx: number, cy: number, r: number, deg: number): Pt {
  const rad = deg * DEG;
  return [cx + Math.cos(rad) * r, cy + Math.sin(rad) * r];
}

function quadPoint(p0: Pt, q: Pt, p1: Pt, t: number): Pt {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * q[0] + t * t * p1[0],
    u * u * p0[1] + 2 * u * t * q[1] + t * t * p1[1],
  ];
}

/** Quadratic Bézier control point Q so the curve passes exactly through `mid` at t = 0.5. */
function controlThrough(p0: Pt, mid: Pt, p1: Pt): Pt {
  return [
    2 * mid[0] - 0.5 * (p0[0] + p1[0]),
    2 * mid[1] - 0.5 * (p0[1] + p1[1]),
  ];
}

/** Draw a variable-width hand-inked calligraphic ribbon along sampled points `pts`. */
function fillVariableRibbon(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  widthFn: (t: number) => number,
  color = INK,
): void {
  const n = pts.length;
  if (n < 2) return;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const hw = Math.max(0.45, widthFn(i / (n - 1)));
    left.push([pts[i][0] + nx * hw, pts[i][1] + ny * hw]);
    right.push([pts[i][0] - nx * hw, pts[i][1] - ny * hw]);
  }
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i][0], left[i][1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Sample a quadratic Bézier into `steps + 1` points. */
function sampleQuad(p0: Pt, q: Pt, p1: Pt, steps = 28): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) pts.push(quadPoint(p0, q, p1, i / steps));
  return pts;
}

/** Build the smooth inner concave crescent spine from top-left tail through the arc down to bottom-left tail. */
function buildInnerSpine(spec: StageSpec, cx: number, cy: number): {
  pts: Pt[];
  topTail: Pt;
  botTail: Pt;
  arcStart: Pt;
  arcEnd: Pt;
} {
  const arcStart = polar(cx, cy, spec.innerR, spec.topDeg);
  const arcEnd = polar(cx, cy, spec.innerR, spec.botDeg);
  const topTail: Pt = [arcStart[0] + spec.topTail[0], arcStart[1] + spec.topTail[1]];
  const botTail: Pt = [arcEnd[0] + spec.botTail[0], arcEnd[1] + spec.botTail[1]];

  // Smooth tangent-blended top & bottom tail approach points along the inner arc
  const topJoin = polar(cx, cy, spec.innerR, spec.topDeg + 8);
  const botJoin = polar(cx, cy, spec.innerR, spec.botDeg - 8);
  const topCtrl: Pt = [
    arcStart[0] * 0.62 + topTail[0] * 0.38,
    arcStart[1] * 0.68 + topTail[1] * 0.32,
  ];
  const botCtrl: Pt = [
    arcEnd[0] * 0.60 + botTail[0] * 0.40,
    arcEnd[1] * 0.66 + botTail[1] * 0.34,
  ];

  const pts: Pt[] = [];
  const topSeg = sampleQuad(topTail, topCtrl, topJoin, 14);
  for (let i = 0; i < topSeg.length - 1; i++) pts.push(topSeg[i]);

  const midSteps = 44;
  const a0 = spec.topDeg + 8;
  const a1 = spec.botDeg - 8;
  for (let i = 0; i <= midSteps; i++) {
    const a = a0 + (a1 - a0) * (i / midSteps);
    pts.push(polar(cx, cy, spec.innerR, a));
  }

  const botSeg = sampleQuad(botJoin, botCtrl, botTail, 14);
  for (let i = 1; i < botSeg.length; i++) pts.push(botSeg[i]);

  return { pts, topTail, botTail, arcStart, arcEnd };
}

/**
 * Render one complete, self-contained 640x640 manga-ink crescent stage texture:
 * - Cream-beige fill (deepening subtly to warm goose-yellow on stages 4-5)
 * - Scalloped concave-valley outer spikes with fine G-pen root cross-hatching
 * - Calligraphic variable-width heavy brush ink along the inner curve (with dry-brush split on stages 3-5)
 */
function createStageTexture(stageIndex: number): CanvasTexture {
  const spec = STAGE_SPECS[stageIndex];
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = INNER_ARC_X - spec.innerR;
  const cy = ARC_CY;
  const { pts: innerPts, topTail, botTail } = buildInnerSpine(spec, cx, cy);

  // Compute outer spike apex positions and concave scallop segments from topTail -> spikes... -> botTail
  const tips: Pt[] = spec.spikes.map((sp) =>
    polar(cx, cy, spec.innerR + sp.len, sp.deg + (sp.leanDeg ?? 0) * 0.45),
  );
  const outerNodes: Pt[] = [topTail, ...tips, botTail];
  const nodeDegs: number[] = [spec.topDeg - 10, ...spec.spikes.map((s) => s.deg), spec.botDeg + 10];

  interface ScallopSeg { p0: Pt; q: Pt; p1: Pt; valley: Pt; midDeg: number }
  const scallops: ScallopSeg[] = [];
  for (let i = 0; i < outerNodes.length - 1; i++) {
    const p0 = outerNodes[i];
    const p1 = outerNodes[i + 1];
    const midDeg = (nodeDegs[i] + nodeDegs[i + 1]) * 0.5;
    const isEnd = i === 0 || i === outerNodes.length - 2;
    // End segments hug tighter near the tapering top/bottom tails, mirroring the sketch silhouette
    const valleyR = spec.innerR + spec.bodyWidth * (isEnd ? 0.72 : 1.0);
    const valley = polar(cx, cy, valleyR, midDeg);
    const q = controlThrough(p0, valley, p1);
    scallops.push({ p0, q, p1, valley, midDeg });
  }

  const traceSilhouette = () => {
    ctx.beginPath();
    ctx.moveTo(outerNodes[0][0], outerNodes[0][1]);
    for (const seg of scallops) {
      ctx.quadraticCurveTo(seg.q[0], seg.q[1], seg.p1[0], seg.p1[1]);
    }
    // Return along inner concave spine from botTail -> topTail
    for (let i = innerPts.length - 2; i >= 0; i--) {
      ctx.lineTo(innerPts[i][0], innerPts[i][1]);
    }
    ctx.closePath();
  };

  // 1. Cream-beige base fill with soft directional manga luminosity
  ctx.save();
  traceSilhouette();
  const fillGrad = ctx.createRadialGradient(
    INNER_ARC_X + 24, cy - 18, 12,
    INNER_ARC_X + 60, cy, spec.innerR * 0.9 + 150,
  );
  fillGrad.addColorStop(0.0, spec.fillLight);
  fillGrad.addColorStop(0.55, spec.fillMid);
  fillGrad.addColorStop(1.0, spec.fillEdge);
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Clip interior for fine manga G-pen hatching shadows & subtle inner warmth
  ctx.clip();

  // Subtle warm paper-highlight ribbon running down the spine of the crescent
  ctx.beginPath();
  for (let i = 0; i < innerPts.length; i++) {
    const t = i / (innerPts.length - 1);
    const a = spec.topDeg + (spec.botDeg - spec.topDeg) * t;
    const [hx, hy] = polar(cx, cy, spec.innerR + spec.bodyWidth * 0.52, a);
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.strokeStyle = 'rgba(255, 252, 232, 0.55)';
  ctx.lineWidth = spec.bodyWidth * 0.34;
  ctx.stroke();

  // 2. Fine manga pen-line cross-hatching nestled inside every spike root (signature detail of reference sketch!)
  for (let i = 0; i < tips.length; i++) {
    const tip = tips[i];
    const prevValley = scallops[i].valley;
    const nextValley = scallops[i + 1].valley;
    const rootCenter: Pt = [
      (prevValley[0] + nextValley[0]) * 0.5,
      (prevValley[1] + nextValley[1]) * 0.5,
    ];
    // Anchor shading slightly toward the concave base corner (upper/lower shadow pocket just like sketch)
    const count = spec.hatchLines;
    for (let h = 0; h < count; h++) {
      const f = h / Math.max(1, count - 1);
      // Sample along the concave flank curve from tip toward root valley
      const edgePtA = quadPoint(scallops[i].p0, scallops[i].q, scallops[i].p1, 0.52 + 0.44 * f);
      const edgePtB = quadPoint(scallops[i + 1].p0, scallops[i + 1].q, scallops[i + 1].p1, 0.48 * (1 - f));
      const shadeT = 0.24 + 0.46 * (1 - f);

      // Upper flank fine hatching strokes sweeping inward into the spike base
      ctx.beginPath();
      ctx.moveTo(edgePtA[0], edgePtA[1]);
      ctx.lineTo(
        edgePtA[0] + (rootCenter[0] - edgePtA[0]) * shadeT + (tip[0] - rootCenter[0]) * 0.08,
        edgePtA[1] + (rootCenter[1] - edgePtA[1]) * shadeT + (tip[1] - rootCenter[1]) * 0.08,
      );
      ctx.strokeStyle = `rgba(18, 19, 24, ${(spec.hatchAlpha * (0.32 + 0.68 * f)).toFixed(3)})`;
      ctx.lineWidth = 0.95 + 0.85 * f;
      ctx.stroke();

      // Complementary finer shading along the opposite flank of each spike
      if (h % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(edgePtB[0], edgePtB[1]);
        ctx.lineTo(
          edgePtB[0] + (rootCenter[0] - edgePtB[0]) * (shadeT * 0.78),
          edgePtB[1] + (rootCenter[1] - edgePtB[1]) * (shadeT * 0.78),
        );
        ctx.strokeStyle = `rgba(18, 19, 24, ${(spec.hatchAlpha * 0.45 * (0.4 + 0.6 * f)).toFixed(3)})`;
        ctx.lineWidth = 0.85 + 0.55 * f;
        ctx.stroke();
      }
    }

    // Crisp dark ink wedge accent tucked right inside the cusp shadow corner (gives sharp manga pop!)
    const shadowAnchor = i < tips.length * 0.5 ? nextValley : prevValley;
    const wedgeBase: Pt = [
      shadowAnchor[0] * 0.72 + tip[0] * 0.28,
      shadowAnchor[1] * 0.72 + tip[1] * 0.28,
    ];
    const wedgeIn: Pt = [
      shadowAnchor[0] * 0.78 + rootCenter[0] * 0.22,
      shadowAnchor[1] * 0.78 + rootCenter[1] * 0.22,
    ];
    ctx.beginPath();
    ctx.moveTo(shadowAnchor[0], shadowAnchor[1]);
    ctx.lineTo(wedgeBase[0], wedgeBase[1]);
    ctx.lineTo(wedgeIn[0], wedgeIn[1]);
    ctx.closePath();
    ctx.fillStyle = `rgba(18, 19, 24, ${(spec.hatchAlpha * 0.42).toFixed(3)})`;
    ctx.fill();
  }

  // Subtle fine diagonal shading lines tucked near the top & bottom inner cusp pockets
  for (const endIdx of [0, scallops.length - 1]) {
    const seg = scallops[endIdx];
    const tail = endIdx === 0 ? topTail : botTail;
    for (let k = 0; k < 8; k++) {
      const f = k / 7;
      const p = quadPoint(seg.p0, seg.q, seg.p1, endIdx === 0 ? 0.14 + 0.42 * f : 0.44 + 0.42 * f);
      const target = innerPts[endIdx === 0 ? 4 + k : innerPts.length - 5 - k];
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(
        p[0] + (target[0] - p[0]) * 0.52 + (tail[0] - p[0]) * 0.08,
        p[1] + (target[1] - p[1]) * 0.52 + (tail[1] - p[1]) * 0.08,
      );
      ctx.strokeStyle = `rgba(18, 19, 24, ${(spec.hatchAlpha * 0.52 * (1 - 0.5 * f)).toFixed(3)})`;
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }
  }
  ctx.restore();

  // 3. Variable-width manga G-pen outer scallop outlines (juicy in valleys, needle-sharp at spike tips!)
  for (let i = 0; i < scallops.length; i++) {
    const seg = scallops[i];
    const pts = sampleQuad(seg.p0, seg.q, seg.p1, 28);
    fillVariableRibbon(
      ctx,
      pts,
      (t) => 0.85 + spec.outerInkMax * Math.pow(Math.sin(t * Math.PI), 0.72),
      INK,
    );
  }

  // Crisp dry-brush hairline overshoot flicks at each razor spike tip (2-4px hand-inked energy!)
  for (let i = 0; i < tips.length; i++) {
    const tip = tips[i];
    const sp = spec.spikes[i];
    const rad = (sp.deg + (sp.leanDeg ?? 0) * 0.55) * DEG;
    const flickLen = 5 + stageIndex * 1.4;
    ctx.beginPath();
    ctx.moveTo(tip[0] - Math.cos(rad) * 3, tip[1] - Math.sin(rad) * 3);
    ctx.lineTo(tip[0] + Math.cos(rad) * flickLen, tip[1] + Math.sin(rad) * flickLen);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // 4. Heavy calligraphic brushstroke inner concave arc (the signature dark expressive stroke of the sketch!)
  // Main bold ink ribbon swelling thick in the middle of the C-curve and tapering sharply to the tails
  fillVariableRibbon(
    ctx,
    innerPts,
    (t) => {
      const belly = Math.pow(Math.sin(t * Math.PI), 1.05);
      // Slight expressive weight swell near lower curve matching the bold sweep in both sketches
      const tailSwell = 0.22 * Math.exp(-Math.pow((t - 0.86) / 0.10, 2));
      return 1.1 + spec.innerInkMax * (belly + tailSwell);
    },
    INK,
  );

  // Expressive dry-brush split highlight + secondary companion ink bristle along the inner arc (stages 3-5)
  if (spec.doubleInnerInk) {
    // Thin luminous cream/paper dry-brush split cutting slightly inside the heavy brush belly
    const splitPts: Pt[] = [];
    for (let i = 5; i < innerPts.length - 5; i++) {
      const p = innerPts[i];
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      const d = Math.hypot(dx, dy) || 1;
      const off = spec.innerInkMax * 0.24;
      splitPts.push([p[0] + (dx / d) * off, p[1] + (dy / d) * off]);
    }
    fillVariableRibbon(
      ctx,
      splitPts,
      (t) => (stageIndex >= 4 ? 1.85 : 1.15) * Math.pow(Math.sin(t * Math.PI), 0.9),
      spec.fillLight,
    );

    // Secondary thin expressive ink hairline hugging just outside the cream split (right-sketch multi-bristle look)
    const bristlePts: Pt[] = [];
    for (let i = 3; i < innerPts.length - 3; i++) {
      const p = innerPts[i];
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      const d = Math.hypot(dx, dy) || 1;
      const off = spec.innerInkMax * 0.68 + 2.2;
      bristlePts.push([p[0] + (dx / d) * off, p[1] + (dy / d) * off]);
    }
    fillVariableRibbon(
      ctx,
      bristlePts,
      (t) => 0.75 + (stageIndex >= 4 ? 2.5 : 1.45) * Math.pow(Math.sin(t * Math.PI), 1.1),
      INK,
    );
  }

  // Expressive bottom-left flicked ink tail double-stroke (matches the crisp bottom brush stroke in both sketches!)
  const botFlickStart = innerPts[innerPts.length - 10];
  const botFlickEnd: Pt = [botTail[0] - 8, botTail[1] + 5];
  const botFlickCtrl: Pt = [
    (botFlickStart[0] + botFlickEnd[0]) * 0.5 + 4,
    (botFlickStart[1] + botFlickEnd[1]) * 0.5 + 8,
  ];
  fillVariableRibbon(
    ctx,
    sampleQuad(botFlickStart, botFlickCtrl, botFlickEnd, 16),
    (t) => 0.6 + (1.6 + stageIndex * 0.45) * Math.sin(t * Math.PI),
    INK,
  );

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const UP = new Vector3(0, 1, 0);

/**
 * Floating hand-drawn manga-ink right-side hit emblem for Nannan's 5-tap buildup.
 * - Sized compactly (~55-60% of legacy emblem), hugging Nannan's right temple/upper-shoulder.
 * - All 5 stages are complete, self-contained scalloped crescents (cream-beige + G-pen hatching + heavy inner ink).
 * - Strong damped Q-bounce elastic spring (0.65x squash -> 1.38x overshoot -> 2 crisp aftershock rebounds)
 *   modulated by which side of Nannan was tapped.
 */
export class NannanTapMark {
  private readonly textures: CanvasTexture[];
  private readonly material: SpriteMaterial;
  readonly sprite: Sprite;
  private activeStage = -1;
  private readonly camRight = new Vector3();
  private readonly camUp = new Vector3();
  private readonly camBack = new Vector3();
  private readonly headCenter = new Vector3();
  private readonly relOffset = new Vector3();

  constructor(scene: Scene) {
    this.textures = STAGE_SPECS.map((_, i) => createStageTexture(i));
    this.material = new SpriteMaterial({
      map: this.textures[0],
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      opacity: 0,
    });
    this.sprite = new Sprite(this.material);
    this.sprite.name = 'Nannan_TapHitMark';
    this.sprite.visible = false;
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = 30;
    scene.add(this.sprite);
  }

  update(headWorld: Vector3, camera: PerspectiveCamera, state: NannanTapMarkState): void {
    const visible = state.count > 0 && state.opacity > 0.01;
    this.sprite.visible = visible;
    if (!visible) return;

    const stage = Math.max(0, Math.min(this.textures.length - 1, state.count - 1));
    if (stage !== this.activeStage) {
      this.activeStage = stage;
      this.material.map = this.textures[stage];
      this.material.needsUpdate = true;
    }

    camera.updateMatrixWorld(false);
    this.camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    this.camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    this.camBack.setFromMatrixColumn(camera.matrixWorld, 2).normalize();

    // Directional modulation from clicked side (+1 = clicked right near emblem -> stronger kick & backward tilt;
    // -1 = clicked left pushing Nannan right -> energetic follow-through & forward whip tilt).
    const side = state.tapSide >= 0 ? 1 : -1;
    const sideEnergy = side > 0 ? 1.16 : 0.96;

    // Strong Q-bounce damped elastic spring (A4):
    // 0.00s: squash X to ~0.65x & elongate Y along crescent tangent to ~1.26x
    // ~0.088s: juicy overshoot pop to ~1.38x
    // ~0.18s & ~0.27s: 2 crisp rapid elastic aftershock oscillations settling cleanly by ~0.46s
    let elasticX = 1;
    let elasticY = 1;
    let bounceRadial = 0;
    let bounceTangent = 0;
    let kickTilt = 0;

    const age = state.tapAge;
    if (!state.reducedMotion && Number.isFinite(age) && age >= 0 && age < 0.52) {
      const decay = Math.exp(-5.5 * age);
      const omega = 2 * Math.PI * 5.4 * age;
      // Boost the initial rebound lobe so t=0 hits ~0.65x and t~0.088s peaks cleanly around ~1.38x
      const overshootBoost = 0.28 * Math.sin(Math.min(1, age / 0.145) * Math.PI);
      const ampX = (0.35 + overshootBoost) * sideEnergy;
      elasticX = Math.max(0.56, 1 - Math.cos(omega) * decay * ampX);

      // Tangent elongation on impact (starts tall ~1.26x while X is squashed, pops with overshoot, rings slightly out of phase)
      const tangentStretch = 0.26 * Math.exp(-15 * age);
      const yWave = -Math.cos(omega - 0.42) * decay * (0.20 + overshootBoost * 0.62) * sideEnergy;
      elasticY = Math.max(0.72, 1 + tangentStretch + yWave);

      // Radial outward bounce away from Nannan's head + subtle tangent whip
      const kickEnv = Math.sin(Math.min(1, age / 0.16) * Math.PI) * Math.exp(-4.6 * age);
      const kickRing = Math.sin(omega * 0.95) * decay * 0.042;
      bounceRadial = (kickEnv * 0.125 + kickRing) * sideEnergy;
      bounceTangent = (kickEnv * 0.028 * (side > 0 ? 1 : -0.7)) + Math.sin(omega) * decay * 0.014;

      // Directional angular flick & 2 rapid damped tilt oscillations
      const tiltDir = side > 0 ? -1 : 1;
      kickTilt = tiltDir * Math.sin(omega * 0.92) * Math.exp(-5.4 * age) * (side > 0 ? 0.23 : 0.18);
    }

    // Subtle high-charge comic tension shiver on stage 4+
    const jitterX = !state.reducedMotion && state.count >= 4 ? Math.sin(state.time * 58) * 0.015 : 0;
    const jitterY = !state.reducedMotion && state.count >= 4 ? Math.cos(state.time * 67) * 0.013 : 0;

    // Position slightly upper-right of Nannan's head and dynamically aim the crescent's concave center
    // straight toward Nannan's visual head center (outer spikes radiating cleanly up-right away from head).
    const restRight = 0.72 + stage * 0.028;
    const restUp = 0.30 + stage * 0.018;
    this.headCenter.copy(headWorld).addScaledVector(UP, -0.14);
    this.sprite.position
      .copy(headWorld)
      .addScaledVector(this.camRight, restRight)
      .addScaledVector(this.camUp, restUp)
      .addScaledVector(this.camBack, 0.26);

    this.relOffset.copy(this.sprite.position).sub(this.headCenter);
    const screenDx = this.relOffset.dot(this.camRight);
    const screenDy = this.relOffset.dot(this.camUp);
    const aimAngle = Math.atan2(screenDy, screenDx);
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);

    // Apply elastic bounce along the radial aim axis (popping outward away from Nannan's head)
    this.sprite.position
      .addScaledVector(this.camRight, bounceRadial * cosA - bounceTangent * sinA + jitterX)
      .addScaledVector(this.camUp, bounceRadial * sinA + bounceTangent * cosA + jitterY);

    const stageScale = 0.62 + stage * 0.036;
    const burstScale = 1 + state.burst * 0.44;
    const baseSize = stageScale * burstScale;
    this.sprite.scale.set(baseSize * elasticX, baseSize * elasticY, 1);

    const highShake = !state.reducedMotion && state.count >= 4 ? Math.sin(state.time * 46) * 0.036 : 0;
    this.material.rotation = aimAngle + kickTilt + highShake;
    this.material.opacity = Math.max(0, Math.min(1, state.opacity));
  }

  hide(): void {
    this.sprite.visible = false;
    this.material.opacity = 0;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.material.dispose();
    for (const tex of this.textures) tex.dispose();
  }
}

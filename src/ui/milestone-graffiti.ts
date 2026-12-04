/**
 * Simplified two-layer comic starburst (UI-03):
 * 1. Innermost solid comic starburst hugging the milestone card.
 * 2. One cleanly offset hollow broken-ink (`断墨`) variable-width colorful brush outline.
 *
 * Clean, uncluttered 2-color palette, subtle per-seed spike length & offset variation,
 * strictly zero text nodes & safe top ceiling beneath `.ch-readout`.
 */

export type MilestoneTier = 1 | 2 | 3;

interface Pt {
  x: number;
  y: number;
}

/** Iconic wide comic starburst template (24 points, alternating tip & valley) in 280x108 space. */
const BASE_STARBURST: readonly Pt[] = [
  { x: 140, y: 15 }, { x: 166, y: 28 },
  { x: 206, y: 13 }, { x: 212, y: 33 },
  { x: 256, y: 19 }, { x: 242, y: 46 },
  { x: 276, y: 58 }, { x: 240, y: 74 },
  { x: 260, y: 95 }, { x: 214, y: 87 },
  { x: 198, y: 105 }, { x: 158, y: 91 },
  { x: 134, y: 105 }, { x: 110, y: 89 },
  { x: 70, y: 103 }, { x: 62, y: 83 },
  { x: 18, y: 92 }, { x: 36, y: 68 },
  { x: 4, y: 54 }, { x: 38, y: 40 },
  { x: 20, y: 17 }, { x: 70, y: 29 },
  { x: 92, y: 13 }, { x: 120, y: 27 },
];

const CX = 140;
const CY = 57;

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fmt(n: number): string {
  return n.toFixed(1);
}

function polyStr(pts: Pt[]): string {
  return pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
}

function clampSafe(x: number, y: number): Pt {
  const cx = Math.max(2, Math.min(278, x));
  const minY = Math.abs(cx - CX) < 76 ? 13 : 8;
  const cy = Math.max(minY, Math.min(106, y));
  return { x: cx, y: cy };
}

/** True variable-width calligraphic ribbon polygon (thick at corners, tapered dry ends). */
function buildTaperedRibbon(pts: Pt[], widths: number[]): string {
  if (pts.length < 2) return '';
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const hw = widths[i] * 0.5;
    left.push({ x: pts[i].x + nx * hw, y: pts[i].y + ny * hw });
    right.push({ x: pts[i].x - nx * hw, y: pts[i].y - ny * hw });
  }
  const merged = [...left, ...right.reverse()];
  return merged
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`)
    .join(' ') + ' Z';
}

function varyStarburst(rand: () => number, tier: MilestoneTier): Pt[] {
  const amp = tier === 3 ? 0.14 : tier === 2 ? 0.12 : 0.10;
  return BASE_STARBURST.map((base, i) => {
    const isTip = i % 2 === 0;
    const dx = base.x - CX;
    const dy = base.y - CY;
    const radialScale = isTip
      ? 1 + (rand() * 2 - 0.9) * amp
      : 1 + (rand() * 2 - 1) * 0.04;
    return clampSafe(CX + dx * radialScale, CY + dy * radialScale);
  });
}

function offsetRing(ring: Pt[], ox: number, oy: number, scale = 1, rotDeg = 0): Pt[] {
  const rad = (rotDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return ring.map((p) => {
    const dx = (p.x - CX) * scale;
    const dy = (p.y - CY) * scale;
    return clampSafe(CX + dx * c - dy * s + ox, CY + dx * s + dy * c + oy);
  });
}

/**
 * Trace ONE clean hollow broken-ink (`断墨`) variable-width brush outline around the offset ring.
 * Keeps long readable brush arcs with crisp organic gaps and subtle thick-to-thin calligraphy.
 */
function buildCleanBrokenBrush(
  ring: Pt[],
  rand: () => number,
  tier: MilestoneTier,
): { primary: string[]; accent: string[] } {
  const primary: string[] = [];
  const accent: string[] = [];
  const n = ring.length;

  for (let i = 0; i < n; i += 2) {
    const vPrev = ring[(i - 1 + n) % n];
    const tip = ring[i];
    const vNext = ring[(i + 1) % n];

    // Clean seeded broken-ink skip (~18% of spikes drop softly to create breathing gaps).
    if (rand() < 0.18) continue;

    // Slight dry-brush entry/exit trim creates natural broken-ink breaks between spikes.
    const trimIn = 0.08 + rand() * 0.24;
    const trimOut = 0.08 + rand() * 0.26;
    const pStart: Pt = {
      x: vPrev.x + (tip.x - vPrev.x) * trimIn,
      y: vPrev.y + (tip.y - vPrev.y) * trimIn,
    };
    const pEnd: Pt = {
      x: tip.x + (vNext.x - tip.x) * (1 - trimOut),
      y: tip.y + (vNext.y - tip.y) * (1 - trimOut),
    };

    const peakW = (tier === 3 ? 5.2 : tier === 2 ? 4.8 : 4.2) + rand() * 1.8;
    const entryW = 1.0 + rand() * 1.1;
    const exitW = 0.8 + rand() * 1.1;

    // Tier 1 stays mostly 1 bold pop color; Tier 2/3 weave in a crisp second accent color cleanly.
    const useAccent = tier >= 2 && rand() < 0.34;
    const target = useAccent ? accent : primary;

    if (rand() < 0.24) {
      // Crisp broken-ink split just past the spike tip.
      const d1 = buildTaperedRibbon([pStart, tip], [entryW, peakW]);
      const gapStart: Pt = {
        x: tip.x + (pEnd.x - tip.x) * 0.34,
        y: tip.y + (pEnd.y - tip.y) * 0.34,
      };
      const d2 = buildTaperedRibbon([gapStart, pEnd], [peakW * 0.58, exitW]);
      target.push(d1, d2);
    } else {
      const d = buildTaperedRibbon([pStart, tip, pEnd], [entryW, peakW, exitW]);
      target.push(d);
    }
  }

  return { primary, accent };
}

/**
 * Render the clean 2-layer starburst:
 * - Innermost solid comic starburst (`.hj-g-fill`)
 * - One slightly offset hollow broken-ink variable-width brush starburst (`.hj-g-brush`)
 */
export function buildMilestoneGraffitiSvg(seed: number, tier: MilestoneTier): string {
  const rand = createRng(seed);
  const mainRing = varyStarburst(rand, tier);

  // Subtle random-seed spatial shift for the single hollow outer brush layer
  const dirX = rand() < 0.5 ? 1 : -1;
  const ox = dirX * (5.2 + rand() * 2.4);
  const oy = 2.6 + (rand() - 0.4) * 2.4;
  const rot = dirX * (1.2 + rand() * 1.4);

  // Layer 1 (SOLID): Innermost starburst right behind the card
  const coreOuter = offsetRing(mainRing, 0, 0, 0.96, 0);
  const coreInner = offsetRing(mainRing, 0, 0, 0.88, 0);

  // Layer 2 (HOLLOW, NO FILL): Slightly offset variable-width broken-ink brush outline
  const outerBrushRing = offsetRing(mainRing, ox, oy, 1.07, rot);
  const strokes = buildCleanBrokenBrush(outerBrushRing, rand, tier);

  return (
    `<svg class="hj-burst-bg" viewBox="0 0 280 108" aria-hidden="true">` +
      `<g class="hj-g-fill">` +
        `<polygon class="hj-burst-outer" points="${polyStr(coreOuter)}"/>` +
        `<polygon class="hj-burst-inner" points="${polyStr(coreInner)}"/>` +
      `</g>` +
      `<g class="hj-g-brush">` +
        `<g class="hj-brush-a"><path d="${strokes.primary.join(' ')}"/></g>` +
        (strokes.accent.length ? `<g class="hj-brush-b"><path d="${strokes.accent.join(' ')}"/></g>` : '') +
      `</g>` +
    `</svg>`
  );
}

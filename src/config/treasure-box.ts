/** GTI case: yaw on the floor, then a short anticipation before the lid snaps open. */
export const TREASURE_BOX = {
  yawDegrees: 30,
  scale: 2.39,
  minimumVisiblePixels: 6,
  visibilityCheckSeconds: 0.06,
  visibilityProbeRange: 90,
  shakeSeconds: 0.42,
  releaseSeconds: 0.045,
  openSeconds: 0.07,
  reboundSeconds: 0.28,
  peakLidDegrees: 124,
  lidDegrees: 108,
  sourceClosed: 1 / 30,
  sourceReleased: 15 / 30,
  sourceOpen: 36 / 30,
} as const;

export type TreasureOutcome = 'hazard' | 'reward' | 'empty' | 'cleared';

export function treasureStaysClosed(outcome?: TreasureOutcome): boolean {
  return outcome === 'empty' || outcome === 'cleared';
}

export function treasurePose(elapsed: number): { sourceTime: number; lidDegrees: number; reveal: number; burstAge: number } {
  const c = TREASURE_BOX;
  const release = Math.min(1, Math.max(0, (elapsed - c.shakeSeconds) / c.releaseSeconds));
  const open = Math.min(1, Math.max(0, (elapsed - c.shakeSeconds - c.releaseSeconds) / c.openSeconds));
  const burstAge = elapsed - c.shakeSeconds - c.releaseSeconds;
  const bounce = Math.min(1, Math.max(0, (burstAge - c.openSeconds) / c.reboundSeconds));
  // A two-to-four-frame spring release, followed by a visibly damped return.
  // Both ends of the rebound envelope have zero slope.
  const lidDegrees = burstAge <= c.openSeconds
    ? c.peakLidDegrees * (1 - Math.pow(1-open, 3))
    : c.lidDegrees + (c.peakLidDegrees-c.lidDegrees) * Math.pow(1-bounce*bounce, 2) * Math.cos(bounce*Math.PI*3);
  return {
    sourceTime: open > 0
      ? c.sourceReleased + (c.sourceOpen - c.sourceReleased) * open
      : c.sourceClosed + (c.sourceReleased - c.sourceClosed) * release,
    lidDegrees,
    reveal: Math.min(1, Math.max(0, lidDegrees / 75)),
    burstAge,
  };
}

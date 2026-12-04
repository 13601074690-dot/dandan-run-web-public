/** Stronger lateral camera translation with a brief, critically damped lag.
 * Increased per the user's 2026-11-07 feedback; source FOV is not inferred. */
export const LANE_CAMERA = {
  followFraction: 0.60,
  smoothSeconds: 0.18,
} as const;

export function stepLaneCamera(position: number, velocity: number, target: number, dt: number): { position: number; velocity: number } {
  const omega = 2 / LANE_CAMERA.smoothSeconds;
  const delta = position - target;
  const c = velocity + omega * delta;
  const decay = Math.exp(-omega * Math.max(0, dt));
  return {
    position: target + (delta + c * Math.max(0, dt)) * decay,
    velocity: (velocity - omega * c * Math.max(0, dt)) * decay,
  };
}

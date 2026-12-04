import { TREASURE_BOX } from './treasure-box';

export type SafeVisual = 'safeSmall' | 'safeLarge';
export type SafeQuality = 'purple' | 'gold' | 'red';

export const SAFE_LAYOUT = {
  safeLarge: { scale: 1.25, yaw: -Math.PI / 6 },
  safeSmall: { scale: 0.5, yaw: Math.PI / 6 },
} as const satisfies Record<SafeVisual, { scale: number; yaw: number }>;

export const SAFE_OBSTACLES = {
  unlockDistance: 100,
  smallChance: 0.04,
  largeChance: 0.03,
  // Both obstacles use the same scene visibility test. The safe waits until
  // just after the point at which the GTI lid would first leave its latch.
  openDelay: TREASURE_BOX.shakeSeconds + TREASURE_BOX.releaseSeconds + 0.15,
  openSeconds: 0.6,
  samplesPerSecond: 30,
} as const;

export function safeQualityForRoll(roll: number): SafeQuality {
  if (roll < 0.62) return 'purple';
  if (roll < 0.93) return 'gold';
  return 'red';
}

// The bear run authored for Tete contains one left/right stride per 52 frames.
// Its shipped playback rate is the common cadence for gameplay run loops.
const REFERENCE_STRIDE_SECONDS = (52 / 60) / 2.25;

export function runCyclesPerSecond(speed: number): number {
  return Math.max(0.5, Math.min(2, speed / 13)) / REFERENCE_STRIDE_SECONDS;
}

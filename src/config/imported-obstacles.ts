// The stack is about 83.5% of the 2.60 m coffee vendor in the source video.
// Its Web GLB is grounded and normalised to 1 m tall.
export const MILITARY_HARD_CASE_SCALE = 2.17;

// Ground-centred Web GLB bounds in metres, rounded outwards before scaling.
export const IMPORTED_OBSTACLE_SIZES = {
  militaryHardCase: [
    0.948 * MILITARY_HARD_CASE_SCALE,
    1.000 * MILITARY_HARD_CASE_SCALE,
    0.533 * MILITARY_HARD_CASE_SCALE,
  ],
  wideCoffeeVendor: [1.653, 2.601, 1.264],
  juiceVendor: [1.652, 2.600, 1.380],
} as const;

export type ImportedObstacleVisual = keyof typeof IMPORTED_OBSTACLE_SIZES;

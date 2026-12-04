/** Calibrated against Nannan's projected full-body height in the normal chase lens. */
export const JIFENG_SCALE = 1.02;

/** Source-space framing extents, scaled together with the whole pursuer. */
export const JIFENG_FRAMING = { height: 2.1, rearReach: 0.65 } as const;

/** Match the player's near-black costume ink at the same world scale. */
export const JIFENG_INK = { color: 0x111624, width: 0.018 * 0.70 / JIFENG_SCALE } as const;

/** Top of the pursuer stays below the lens until the first independent hit. */
export const JIFENG_PURSUIT_VIEW = { hidden: -0.25, threatened: 2 / 3 } as const;

// Original native-prefab coordinates, before the uniform loop-hall scale.
export const APPROACH_NEAR = 10.273984;
export const APPROACH_FAR = 32.5;
export const APPROACH_LENGTH = APPROACH_FAR - APPROACH_NEAR;

// The original F-side coffee machine remains in place. Its side lane needs
// a short automatic passage, including room to return from either outer lane.
export const FLOAT_CORRIDOR_MACHINE = {
  nearZ: 29.7630,
  farZ: 31.3602,
  centeringLead: 6,
  clearanceTail: 1.5,
} as const;

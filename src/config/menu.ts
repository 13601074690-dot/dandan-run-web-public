/**
 * Main-menu staging extracted verbatim from the source Tuanjie project:
 * `Assets/Art/NativeCorner/NativeHall.prefab` -> `NativeCornerLayout` plus the
 * serialized `MainMenuPresentation` values in `Assets/Scenes/Main.unity`.
 *
 * Coordinates are converted to the Three.js world by negating X (the same
 * reflection the gameplay route uses), leaving Y/Z untouched.
 */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * 2026-10-31 user staging (option A): the trio is tighter (1.25 m between
 * neighbours instead of ~1.56 m), shifted 0.35 m to screen-left (-Z) and set
 * as a triangle, 氮氮 0.9 m in front (-X, towards the lens) of 鲁鲁 / 特特.
 * The lobby camera keeps framing the authored `sourcePosition` layout, so
 * on screen the group reads tighter and further left rather than re-centred.
 */
const STAGING = { spacing: 1.25, left: 0.35, front: 0.9, frontX: 24.2 } as const;
const STAGE_Z = 0.24580431 - STAGING.left;

/** NativeHall is instanced at identity scale in the opening section. */
export const NATIVE_MENU = {
  actors: [
    {
      id: 'nannan',
      sourcePosition: { x: 25.011942, y: 0.01199913, z: 0.24580431 },
      position: { x: STAGING.frontX, y: 0.01199913, z: STAGE_Z },
      yawDeg: -60.806572,
      phase: 0.42857143,
    },
    {
      id: 'lulu',
      sourcePosition: { x: 24.32301, y: 0.01199913, z: -1.3360171 },
      position: { x: STAGING.frontX + STAGING.front, y: 0.01199913, z: STAGE_Z - STAGING.spacing },
      yawDeg: -87.79206,
      phase: -0.071428575,
    },
    {
      id: 'tete',
      sourcePosition: { x: 24.613008, y: 0.01199913, z: 1.775032 },
      position: { x: STAGING.frontX + STAGING.front, y: 0.01199913, z: STAGE_Z + STAGING.spacing },
      yawDeg: -104.79205,
      phase: 0.9285714,
    },
  ] as ReadonlyArray<{ id: string; sourcePosition: Vec3Like; position: Vec3Like; yawDeg: number; phase: number }>,
  /**
   * Switching actors orbits a pivot this far behind the trio's centroid (m,
   * along the lobby lens axis): the three close-ups sit on a rough circle
   * round the triangle, so the camera swings along an arc between them.
   */
  switchPivotBehind: 0.6,
  /** Extra lift at the middle of a switch arc (m). */
  switchArcLift: 0.07,
  /** Extra outward swing (away from the pivot) at mid-arc, per metre of chord. */
  switchArcOut: 0.12,
  /** Runway positions, kept in the same order as the three actors. */
  actorVisualOrder: ['lulu', 'nannan', 'tete'] as const,
  actorScale: 1.75,
  cameraPosition: { x: 19.264072, y: 1.7548313, z: 0.51698494 },
  cameraForward: { x: 0.9997426, y: 0.022687584, z: -0.000039607286 },
  cameraUp: { x: -0.022687614, y: 0.9997411, z: 0.0017449409 },
  throwTarget: { x: 25.535748, y: 0.123838425, z: 10.583984 },
  horizontalFov: 78.57881,
} as const;

export const MENU_SELECTION = {
  /**
   * Lobby -> actor close-up. v0.7 tighten: the same launch/deceleration shape
   * as before, but ~28% less flight time. The camera still stops a beat after
   * the pose; it simply gets there sooner.
   */
  duration: 1.12,
  /** Actor -> actor. Shorter because the rig is already in the close-up family. */
  switchDuration: 0.92,
  /** Actor close-up -> lobby. Faster than the entrance; the UI is already out. */
  backDuration: 0.78,
  /**
   * The DOM identity layer starts generating here (fraction of the flight).
   * At 0.56 the lens has basically turned onto the new actor; the staggered
   * entrance then lands together with the camera instead of after it.
   */
  revealStart: 0.56,
  lateralOffset: 0,
  fov: 36,
  /** Percentage of the portrait screen the trio may occupy when fitting. */
  fitHorizontalMargin: 0.89,
  safeHorizontal: 0.055,
  safeHorizontalRight: 0.945,
  fitVerticalHalf: 0.42,
  /**
   * The pose reaches its held frame at this fraction of the camera flight.
   * Everything after it is the "camera stops a beat later" tail.
   */
  poseArrival: 0.86,
  /**
   * Camera launch. It first winds up over `launchFraction` of the flight while
   * covering only `launchDistance`, then accelerates into a long deceleration.
   * The speed jump at the end of the wind-up is the visible `弹射`.
   */
  launchFraction: 0.14,
  launchDistance: 0.04,
  /**
   * Per-actor hero shot in world metres. The aim point is the character's
   * centre of gravity (`aimHeight` is a fraction of display height), so the
   * full body sits around the middle of the portrait instead of the head
   * filling the frame. `side` gives each shot a different three-quarter angle
   * without moving any actor.
   */
  // `yawDeg` (2026-10-31 triangle staging): the two back actors are shot from
  // ±16° round the trio, so the three close-ups sit on an arc and a switch
  // swings the lens round the group instead of sliding sideways.
  shots: [
    { distance: 3.90, side: 0.33, lift: 0.10, aimHeight: 0.515, aimLift: -0.01, rollDeg: -1.0, yawDeg: 0 },
    { distance: 4.02, side: -0.31, lift: 0.08, aimHeight: 0.525, aimLift: 0.01, rollDeg: 1.1, yawDeg: -16 },
    { distance: 3.86, side: 0.29, lift: 0.13, aimHeight: 0.51, aimLift: -0.015, rollDeg: -0.7, yawDeg: 16 },
  ],
  /** The Chinese art word billboard sits this far behind the aim point. */
  backdropDistance: 0.55,
  /** DOF: keep the full body + art word sharp, let the hall fall away. */
  focusSharp: 0.6,
  focusFalloff: 1.5,
} as const;

export const MENU_THROW = {
  /**
   * Native `Nannan_ThrowLoop` duration: 7 frames at 30 fps. The restored
   * source plays this state at speed 1, so the lobby must not slow it down.
   */
  cycleSeconds: 7 / 30,
  /** Normalised phase of the source reference release. */
  releasePhase: 2 / 7,
  /** MainMenuPresentation.propFlightDuration / propGravity. */
  flightSeconds: 0.65,
  gravity: 28,
  /** Held prop footprint from MainMenuPresentation.PropSize. */
  size: { x: 0.085, y: 0.047, z: 0.149 },
  /** Source projectile pool (shared by all three actors). */
  poolSize: 24,
} as const;

/** Source ReferenceReleasePhase / ReferenceShots starting values. */
export const MENU_THROW_STATE = {
  restPhase: 0.82,
  spinDegrees: { x: 610, y: 330, z: 470 },
} as const;

export const MENU_POSE = {
  /** Normal-speed portion of the selected character's pose. */
  normalPortion: 0.58,
  /** Portion where the clip is eased down into slow motion. */
  slowPortion: 0.34,
  /** Degrees of exaggerated head tilt added on the held pose. */
  headTilt: 0.14,
  freezeTimeScale: 0.015,
  /**
   * Time warp over the camera flight. slope at 0 is `posePower`, slope at 1
   * is zero, so a 1.55 s flight plays the 1 s clip at native speed first and
   * arrives at the held frame with no residual motion.
   */
  posePower: 1.6,
  holdFraction: 0.985,
  /** Per-character saucy attitude layered over the unmodified native clip. */
  attitudes: {
    nannan: { headYaw: 0.23, headRoll: 0.15, bodyRoll: 0.055, bodyShift: 0.018 },
    lulu: { headYaw: -0.17, headRoll: -0.19, bodyRoll: -0.07, bodyShift: -0.016 },
    tete: { headYaw: 0.19, headRoll: 0.22, bodyRoll: 0.085, bodyShift: 0.022 },
  } as Record<string, { headYaw: number; headRoll: number; bodyRoll: number; bodyShift: number }>,
} as const;

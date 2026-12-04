import { SHOT1_BEATS, shot1SceneTime } from './shot1-command';

/**
 * leapv2 clip time 疾风 has reached when the slow motion starts. The clip
 * crouches until ≈.2 s (feet leave the floor), peaks at ≈.44 (root 1.69 m)
 * and touches down at ≈.75. From the low lens the near golden post hides
 * her until ≈.37. Round 3: the slow motion starts on the hit (the stylised
 * impact frame), so she is already clear of the post there (≈.41); the ramp
 * carries her to ≈.45 and the live ×0.06 slow motion to ≈.51 at the cut,
 * hanging round the apex.
 */
const AIR_AT_SLOW = .41;
/** Run-up along the south wall (τ s), ending on the take-off mark. */
const RUN_UP_SECONDS = .28;
const RUN_UP = shot1SceneTime(SHOT1_BEATS.slowAt) - AIR_AT_SLOW;

/**
 * Physical staging in the existing H4 exit; the hall and its crates stay in place.
 *
 * 2026-11-12 (user, round 2): the pre-rework placements were right. 露娜
 * stands side-on in the white room (body towards +Z, the room's south
 * side, it never turns), her own left arm (the 总裁厅 side) ends pointing at
 * the 总裁厅 (+X, through H4) and her head swings that way. 疾风 runs along
 * the inside of the south wall (hidden behind the near golden post from the
 * low lens), springs up and leaps out towards H4 past 露娜's lens side.
 * The lens ends at the lower-left corner of the H4 golden frame (inside the
 * crate in front of the doorway, which is single-sided: invisible from
 * there and behind the lens while it pulls back into it).
 *
 * Ray-probed: H4 opening x ≈ −17.3 (z −3.3…3.4 at 1 m, the crate in front
 * of its south part, west face x −16.9, z 1.5…4.45); white-room side walls
 * z ±3.53; boxes against the south wall x −26.2…−23.8.
 * All times are shot-1 scene time τ (`shot1SceneTime`).
 */
export const JIFENG_OPENING = {
    /** She waits out of every lens until `runFrom`, then runs along `path` (τ s) onto the take-off mark. */
    runFrom: RUN_UP - RUN_UP_SECONDS,
    runUp: RUN_UP,
    airAtSlow: AIR_AT_SLOW,
    /** leapv2 clip times: apex (kept for the old field name), lift-off and touch-down. */
    leapPoseTime: 13 / 30,
    liftOff: .17,
    touchdown: .75,
    floor: .011,
    /** Along the inside of the south wall, clear of the boxes at x < −23.8. */
    path: [[-23.4, 2.35], [-22.8, 2.55], [-22.1, 2.75], [-21.4, 2.72]],
    /** Flight, take-off → touch-down in the hall (never reached in shot 1: it freezes in the air). */
    leapControls: [[-19.8, 2.25], [-17.9, 1.3]],
    landing: [-16.2, .75],
    /** Share of the flight covered during the clip's crouch (keeps the run-up's momentum). */
    crouchTravel: .06,
    /** Run-out after a touch-down (only reached when seeking past the shot). */
    exit: [[-16.2, .75], [-14.6, .5], [-13.2, .4], [-11.0, .4]],
    exitSpeed: 10.5,
    /** Root lift ≈ 1.2–1.4 m through the slow motion: high in the low lens, above 露娜's head line. */
    jumpHeightGain: .85,
    signalPosition: [-19.6, .012, -.55],
    /** 露娜 faces +Z (8° towards the lens so the side-on body still opens a little to it)… */
    faceYawDeg: 8,
    /** …and points along her own left / up (deg): out through H4 at the 总裁厅. */
    pointLeft: 95,
    pointUp: 18,
    /** Kept for diagnostics: the stylised slow-motion length (real s). */
    freeze: SHOT1_BEATS.slideAt - SHOT1_BEATS.slowAt,
    slow: SHOT1_BEATS.slowRate,
} as const;
/** 露娜's facing target (a point 5 m ahead along `faceYawDeg`). */
export const JIFENG_OPENING_FACE: readonly [number, number, number] = [
    JIFENG_OPENING.signalPosition[0] + 5 * Math.sin(JIFENG_OPENING.faceYawDeg * Math.PI / 180),
    0,
    JIFENG_OPENING.signalPosition[2] + 5 * Math.cos(JIFENG_OPENING.faceYawDeg * Math.PI / 180),
];
/** Real shot-1 time at which the low slow-motion hold starts (疾风 airborne). */
export const JIFENG_OPENING_LIVE = SHOT1_BEATS.slowAt;

import { Color, Mesh, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3, type Euler, type Material, type Object3D } from 'three';
import { CAMERA, MENU, OPENING, OPENING_CAMERA, ROUTE } from '../config/rules';
import { isMobileBrowser } from '../config/run-view';
import { NATIVE_MENU } from '../config/menu';
import { shortestAngle, toThree } from '../render/coords';
import { curveUniforms, updateCurve } from '../render/curved-world';
import type { GameApp } from './game-app';
import { RunnerVisual } from '../render/runner-visual';
import { OpeningLuna } from '../render/opening-luna';
import { ComicDecor, type ComicHead } from '../render/comic-decor';
import type { ComicPanel } from '../render/screenprint';
import { OPENING_PANIC, panicCurve, panicFling, panicHoldAt, panicLookAround, panicTravel } from '../config/opening-panic';
import { TAKE_STAGING, heroTakeTime, stagingAuthoredRealTime, stagingPerformanceTime } from '../config/opening-staging';
import { ElasticFling } from '../render/elastic-fling';
import { CompanionFramePose } from '../render/companion-frame-pose';
import { CompanionSquash, type SquashActor } from '../render/companion-squash';
import { JIFENG_OPENING, JIFENG_OPENING_FACE } from '../config/jifeng-opening';
import { SHOT1_BEATS, SHOT1_CARD_EXIT, shot1SceneTime } from '../config/shot1-command';
import { IntroCards } from '../render/intro-cards';
import { OpeningPanicFx } from '../render/opening-panic-fx';

const UP = new Vector3(0, 1, 0);
/** Shot 2 lens axis (the lobby faces +X): rotation about it tilts a body's top towards +Z for positive angles. */
const LENS_AXIS = new Vector3(1, 0, 0);

/** `OpeningSequence.CartoonReleaseTime` (fallback cartoon opening). */
const CARTOON_RELEASE = 1.8;

const PANIC = OPENING_PANIC.beats;
const COMIC = OPENING_PANIC.comic;

// v5 trio after the snap pull-back (index 0 = screen-left, 1 = screen-right):
// the side actors' eyes land on these NDC marks, `depth` m in front of the
// lens (the hero's face plane is at `SHOT2.recoilDistance`), their heads
// `size`× the hero's apparent size. A triangle: hero's head on top in the
// centre, the side heads lower at the frame edges, partly cropped, tilted in
// (heads first), the bodies running out of the lower corners.
// 2026-11-12 review of cap2b: the old phone marks (depth 0.3–0.6 m, NDC y
// −0.7/−0.8, scale 0.15/0.26) put two giant faces over each other in the
// bottom of the frame, covering the hero.
/**
 * 第六轮：右边闪进来撞上左边的时刻、冲镜时向两侧推出的距离。
 * 2026-11-25：撞开 / 挤扁 / 回弹改由软体模拟算（companion-squash.ts）；这里只写推搡的“用力”脉冲：
 * side = 谁用力（−1 左、+1 右），at = 相对 contactAt 的开始时刻（s），amp = 脖子目标往对方顶的距离（m）。
 */
const SCRAMBLE = {
  contactAt: OPENING_PANIC.fling.start + OPENING_PANIC.fling.sideLag + 0.07,
  shoves: [
    { side: -1, at: 0.22, amp: 0.09, rise: 0.07, hold: 0.05, fall: 0.16 },
    { side: 1, at: 0.38, amp: 0.11, rise: 0.06, hold: 0.06, fall: 0.16 },
    { side: -1, at: 0.5, amp: 0.06, rise: 0.06, hold: 0.03, fall: 0.12 },
  ],
  /** 右边撞进来后保持“绷紧”多久（相对 contactAt，s）。 */
  entryFirm: 0.16,
  /** 冲镜后软体再模拟多久（回弹余震），s。 */
  settle: 0.6,
  pushOut: 0.8,
  /** 冲镜：从拉远位置冲回原来的小幅拉开位置（m、半画幅），用时 0.3 s。 */
  rushSeconds: 0.38,
  rushDistance: 2.55,
  rushPhone: [0.7, 0.6],
  rushWide: [0.92, 0.74],
} as const;
const TRIO_MARKS = {
  // Portrait is too narrow for three heads in a row (cap2c: the side heads
  // covered the hero's face): the hero's head sits high, the side heads low
  // against its arms, cropped by the edges.
  // Round 2 (user: 只有头部和颈部入画, 头与身体同步): the whole body leans in at `roll`
  // (head included, no separate head angle) with its feet far off-frame; the trunk's held
  // C-curve (ElasticFling `hold`) hooks the neck and head back up by ~25°.
  // Round 3 (user: 两人物从画框左右露头，不要露出悬空身体): further out and higher, so the
  // shoulders and arms run out of the side edges (r3/s2-before: an arm and a chest in the lower
  // corners read as floating bodies); the heads are partly cropped by the edges, peeking in.
  // Round 4 (2026-11-13 proposal): flung in with the pull-back, right up against the lens and in front of the hero,
  // one low and one high (not on the hero's line), a softer roll so the faces read.
  // Round 5 (user): popped up from below the frame halfway through the pull-back, clinging to the bottom edge —
  // only the head and both hands in frame, no floating body; very close to the lens, almost upright.
  // Round 6 (phone recording feedback): the left one pops up huge from just below the lens (about 3/4 of a phone
  // screen, no lower body), the right one darts in from the right edge and shoves it aside - both crowd in like
  // peering into a freshly opened box.
  phone: { x: [-0.15, 0.36], y: [-0.46, -0.52], depth: [0.87, 0.88], size: [3.35, 3.35], roll: 6 },
  wide: { x: [-0.2, 0.26], y: [-0.36, -0.32], depth: [0.95, 1.0], size: [2.9, 2.7], roll: 6 },
} as const;

/**
 * Shot 1 (user, round 2): 露娜 side-on in the white room, 疾风 springs out
 * from behind the near golden post; the lens pulls back from 露娜's hand to
 * the lower-left corner of the H4 golden frame, low and looking up.
 */
const SHOT1 = {
  /** Hand close-up: lens distance in front of the wrist mark, to her left, height; trail (s). */
  closeDistance: 1.25,
  /**
   * Angle of the close lens round from her front towards her left (rad; − =
   * her right). ≈ the bearing of the low wide from her, so the pull-back is
   * a straight dolly-out along the same line.
   */
  closeAngle: 0.62,
  closeSide: 0,
  closeLift: -0.16,
  closeLag: 0.09,
  closeFov: 40,
  /** Portrait close-up: horizontal field (deg) and distance factor. */
  closePortraitFov: 36,
  closePortraitDistance: 1.3,
  /** Dutch tilt of the close-up (rad), straightened during the pull. */
  closeRoll: -0.07,
  /** Share of the look pulled from the hand towards her face. */
  closeFaceBias: 0.22,
  /**
   * Low wide after the pull: stays inside the verified crate-free doorway spot
   * `[-15.2, 0.18, 4.2]` while arriving slightly tighter (68° wide / 72° portrait)
   * so the post-hit slow-motion phase glides smoothly into an ultra-slow continuous
   * pull-back (zero push-in / zero rebound!).
   */
  wide: { position: [-15.2, 0.18, 4.2], look: [-19.5, 1.92, 0.75], fov: 68, roll: 0 },
  /**
   * Portrait: stays at the verified crate-free spot while widening horizontal
   * FOV (vFOV cap 106°) so horizontal 3D world-space cards for both 疾风 and 露娜
   * fit cleanly inside the 430×932 frame throughout the ultra-slow pull-back.
   */
  portrait: { position: [-15.35, 0.2, 4.05], look: [-19.4, 1.82, 0.65], fov: 72, roll: 0 },
  /**
   * Post-hit slow-motion camera drift (real time, styleAt → slideAt):
   * Zero punch-in rebound (`punch: 0`), negative `push` + widening `zoom` (> 1)
   * so after the fast whip-pull brakes into the stylised poster, the lens continues
   * drifting backward in an ultra-slow monotonic pull-back.
   */
  push: -0.18,
  aim: 0.12,
  aimLuna: 0.35,
  aimLift: 0.22,
  zoom: 1.055,
  punch: 0,
} as const;

/**
 * Shot 2 (user's final version, 2026-11-01): the selected actor stands in
 * the centre slot, the other two take the back-left / back-right slots at
 * random. Lens move 1 is a Hitchcock dolly *out* with the zoom *in*: the
 * trio's framing is held while the wall behind them looms in (from the
 * caught throw through the disbelief turn to the eye contact). Lens move 2
 * crashes in with heavy motion blur onto the selected actor's big-head
 * close-up for the take; the side actors, moved off-frame meanwhile, are
 * flung back in from left and right (whole body and head tilted 45°), the
 * comic freeze, the shiver, then the escape filmed from where the lens
 * stopped, only turning to send the runner off. All times on the
 * performance clock.
 *
 * Framing = half-extents kept at the selected actor's face plane (width on
 * portrait, height on landscape). The room is entered through an opening at
 * x ≈ 17.2 (z −3…3, up to ≈ 3.4 m, ray-probed); the far end of move 1
 * looks through it from the main hall.
 */
const SHOT2 = {
  /** Move 1: trio framing held (full bodies; the side faces sit at ±1.25 m). */
  wideHalfWidth: 1.6,
  wideHalfHeight: 1.15,
  wideLookY: 1.0,
  /** v5 wide: distance from the face plane (m) and lens height above the eyes; the moving-hold creeps. */
  startDistance: 4.2,
  endDistance: 14,
  // 第五轮（用户：现在是俯拍三人的，应该与三人平视）：镜头放到眼睛高度、平视。
  startLift: 0,
  endLift: 1.0,
  wideCreep: 0.12,
  closeCreep: 0.07,
  /** Move 2: a relaxed close-up, keeping the hero clear of foreground peers.
   * The longer lens distance separates their real meshes without widening
   * the selected actor's image by the same amount. */
  closeDistance: 2.2,
  closeHalfWidth: 0.43,
  closeHalfHeight: 0.58,
  recoilStart: TAKE_STAGING.recoilStart,
  recoilEnd: TAKE_STAGING.recoilEnd,
  /** Round 3: the snap pull-back travels less (2.7 → 2.55 m from the face plane). */
  recoilDistance: 4.3,
  /** Near eye level; negative drop aims slightly above the eyes. */
  closeLift: 0,
  closeLookDrop: 0,
  /** The crash brakes 3 % past the close-up and settles back (impact read). */
  overshoot: 0.03,
  settle: 0.1,
  /** Bubble lens: used sparingly (user), only on the last frames of the crash. */
  lens: 0.08,
  /** Motion-blur length cap during the crash (CSS px; default 48). */
  motionCap: 160,
  /** Original 45-degree fling and its clock stay intact. Peers now occupy
   * the nearer, lower corners; partial entry is intentional on a phone.
   * Negative depth is towards the lens. Keep physical separation from the
   * hero's raised hands as well as a clear central head/chest silhouette. */
  flingReach: 1.6,
  /** Whatever is left of the fling spring eases onto the held lean over this much performance time
   * once the eyes lock (round 2: the springs have settled by then, this only tidies up). */
  flingHold: 0.2,
  /** Round 2: a slight motion blur while the look-around turns (× its speed envelope). */
  lookBlur: 0.32,
  /** Round 3: share of the side actors' held C-hook (ElasticFling `hold`) kept on the peek. */
  peekHook: 0.55,
  /** Outer comic ink (CSS px) and the backdrop split behind the trio (m past the back actors). */
  comicLine: 6,
  comicMargin: 0.6,
  /** Escape: the lens stays put and only turns after the runner's head. */
  followRate: 7,
  /** Round 3 (phone): from the nod to the coil hold the escape look leads this far (m) to the lens's
   * left, so the wound-up hero's hood stays inside the tighter pull-back (frame-bounds measured its
   * silhouette out to NDC x −1.22 without it); eased off over the takeoff. */
  phoneCrouchLead: 0.24,
  /** Cut to the glass bay when the runner reaches this route distance (m). */
  cutRoute: -1.0,
  /** Lobby display height vs the 2 m gameplay rig (keeps the three-shot one size). */
  heroScale: NATIVE_MENU.actorScale / 2,
  /** Hood radius of a gameplay rig at scale 1 (m), for sizing the comic marks round the heads. */
  heroRadius: 0.37,
} as const;

/** Kept for diagnostics: the shot-2 beats on the performance clock. */
export const OPENING_PERFORMANCE = {
  push: PANIC.comic,
  comicEnd: PANIC.comicEnd,
  comicSeconds: COMIC.realSeconds,
  runAt: PANIC.run,
  panicSeconds: OPENING_PANIC.duration,
  companionBolt: PANIC.companionBolt,
} as const;

type PerformanceStage = 'shot1' | 'group' | 'push' | 'comic' | 'panic' | 'flee' | 'window' | 'approach';
type Companion = {
  actor: GameApp['lobby']['actors'][number];
  rig: RunnerVisual;
  owned: boolean;
  parent: Object3D;
  position: Vector3;
  // Lobby steering edits rotation.y directly. Preserve its Euler branch:
  // restoring a quaternion past +/-90 deg canonicalizes XYZ to x=z=PI,
  // making subsequent yaw-only edits turn the reused Tete rig on wrong axes.
  rotation: Euler;
  scale: Vector3;
  /** Back-row slot of this performance (feet), and the off-frame fling pivot (feet) for the close-up. */
  slot: Vector3;
  pivot: Vector3;
  /** Where its eyes land at 45° in the close-up; the pivot is re-solved from the rig until it is flung. */
  eyes: Vector3;
  aimed: boolean;
  /**
   * Extra outward start of the fling (m along `slideDir`) so a wide frame
   * does not show it before it is flung in; closes with the fling spring.
   */
  slide: number;
  slideDir: Vector3;
  /** Screen side (−1 left / −Z, +1 right / +Z); it ducks back out of the same edge. */
  side: number;
  /** Companion-clip delay: 0 for the side that moves first, `sideLag` for the other. */
  lag: number;
  /** Ducked back out of the frame (round 3): hidden for the rest of the shot. */
  gone: boolean;
  bend: ElasticFling;
  bendOffset: Vector3;
  framePose: CompanionFramePose;
};

// Perpendicular glass view, centred beyond the widening adapter. Wide screens
// move further forward so the near edge still stays on the straight bay.
const WINDOW_SHOT_HEIGHT = 2.5;
const WINDOW_ROUTE_DISTANCE = 14;
const WINDOW_APPEARANCE_HOLD = 0.18;
const WINDOW_EMPTY_HOLD_LIMIT = 5;

type Phase = 'blackout' | 'shot1' | 'launch' | 'window' | 'approach';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function smooth(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function easeOut(value: number): number {
  const t = clamp01(value);
  return 1 - (1 - t) ** 3;
}

/** `OpeningSequence.CartoonDistance`: linear 11.271 m/s after a .11 s ramp. */
function cartoonDistance(cartoonTime: number): number {
  const t = Math.max(0, cartoonTime - CARTOON_RELEASE);
  const u = clamp01(t / 0.11);
  const integral = 2.5 * u ** 4 - 3 * u ** 5 + u ** 6;
  return OPENING.cartoonBurstSpeed * (0.11 * integral + Math.max(0, t - 0.11));
}

/** `OpeningCameraSequence.ApproachEase`: cubic-bezier time inversion. */
function approachEase(progress: number): number {
  const x = clamp01(progress);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 16; i += 1) {
    const u = (low + high) * 0.5;
    const v = 1 - u;
    const sample =
      3 * v * v * u * OPENING_CAMERA.approachEaseIn[0] +
      3 * v * u * u * OPENING_CAMERA.approachEaseOut[0] +
      u * u * u;
    if (sample < x) low = u;
    else high = u;
  }
  const t = (low + high) * 0.5;
  const s = 1 - t;
  return (
    3 * s * s * t * OPENING_CAMERA.approachEaseIn[1] +
    3 * s * t * t * OPENING_CAMERA.approachEaseOut[1] +
    t * t * t
  );
}

/**
 * Move 1 progress (0 at the cut → 1 at the eye contact): barely felt while
 * the throw is caught, building through the stunned hold and the turns, an
 * exclamation mark as the selected actor's eyes lock on the lens.
 */
function dollyProgress(perf: number): number {
  const u = clamp01(perf / PANIC.lock);
  const s = u * u * u * (u * (u * 6 - 15) + 10);
  return 0.55 * s + 0.45 * u ** 3;
}

/** Move 2 progress (0 → 1, overshooting by `overshoot`, then settling back). */
function crashProgress(perf: number): number {
  const length = PANIC.crashEnd - PANIC.crash;
  const u = clamp01((perf - PANIC.crash) / length);
  if (perf <= PANIC.crashEnd) {
    // Snaps off the hold (motion blur hides the jolt) and brakes hard into the overshoot.
    const e = u < 0.4 ? 0.5 * (u / 0.4) ** 2 : 1 - 0.5 * ((1 - u) / 0.6) ** 3;
    return e * (1 + SHOT2.overshoot);
  }
  return 1 + SHOT2.overshoot * (1 - smooth((perf - PANIC.crashEnd) / SHOT2.settle));
}

/** Vertical FOV (deg) that keeps the given half-extents at `distance`. */
function framingFov(halfWidth: number, halfHeight: number, distance: number, aspect: number): number {
  const tan = Math.max(halfWidth / (Math.max(0.2, distance) * Math.max(0.2, aspect)), halfHeight / Math.max(0.2, distance));
  return Math.min(90, Math.max(6, 2 * Math.atan(tan) * 180 / Math.PI));
}

/**
 * Bubble lens of ScreenprintPipeline (same formula as `lensWarp`): output
 * radius ρ samples the scene at ρ·s(ρ), s = 1 − k + k·ρ²/R², R = the far
 * corner. `lensEdge` is s at the frame's side / top edge (the visible share
 * of the base frame); `lensForward` maps a scene UV to where it lands on screen.
 */
function lensEdge(k: number, aspect: number): { side: number; top: number } {
  const r2 = (0.5 * aspect) ** 2 + 0.25;
  return { side: 1 - k + k * (0.5 * aspect) ** 2 / r2, top: 1 - k + k * 0.25 / r2 };
}

function lensForward(uv: Vector2, k: number, aspect: number): Vector2 {
  if (k <= 1e-4) return uv.clone();
  const dx = (uv.x - 0.5) * aspect, dy = uv.y - 0.5;
  const source = Math.hypot(dx, dy);
  if (source < 1e-6) return uv.clone();
  const r2 = (0.5 * aspect) ** 2 + 0.25;
  // Solve ρ·(1 − k + k·ρ²/R²) = source (monotonic for k < 1).
  let rho = source / (1 - k);
  for (let i = 0; i < 12; i += 1) {
    const f = rho * (1 - k + k * rho * rho / r2) - source;
    const d = 1 - k + 3 * k * rho * rho / r2;
    rho -= f / d;
  }
  const scale = rho / source;
  return new Vector2(0.5 + dx * scale / aspect, 0.5 + dy * scale);
}

/**
 * Round 3 exit of a side actor (user: 不要露出悬空身体): on the realisation it dips its lean
 * `antic` s further in, then zips back out of its own frame edge along the line it peeked in
 * on (the lean kept, so the body never swings through the frame) and is gone after `zip` s.
 * `reach` = metres past its hidden start it travels.
 */
const EXIT = { antic: 0.07, zip: 0.16, reach: 0.6 } as const;

/** Share of the exit distance covered `age` s after the realisation (accelerating, 0 during the dip). */
function exitZip(age: number): number {
  const u = clamp01((age - EXIT.antic) / EXIT.zip);
  return u * u * u;
}

/**
 * Side actor's roll (deg, top towards the centre) on its own clip clock:
 * hidden off-frame tilted outwards, flung in on a damped spring. Once the
 * eyes lock (shared clock `perf`) whatever is left of the spring eases onto
 * the held lean. Round 3: no unwind any more; the realisation (`exitAge` ≥ 0)
 * only dips it 6° further in before the zip-out.
 */
function flingAngle(clipTime: number, perf: number, exitAge: number, toDeg: number = OPENING_PANIC.fling.toDeg): number {
  const { start, fromDeg } = OPENING_PANIC.fling;
  const spring = fromDeg + (toDeg - fromDeg) * panicFling(clipTime, start);
  const hold = smooth((perf - PANIC.comic + 0.01) / SHOT2.flingHold);
  const antic = exitAge > 0 && exitAge < EXIT.antic ? 6 * Math.sin((exitAge / EXIT.antic) * Math.PI) : 0;
  return spring + (toDeg - spring) * hold + antic;
}

const SHOCK_PANEL = { rayA: new Color(1.0, 0.86, 0.05), rayB: new Color(1.0, 0.3, 0.05), dots: new Color(0.93, 0.05, 0.5), shadow: new Color(0.13, 0.04, 0.42) };

/**
 * 2026-11-01 opening: hard 0.4 s blackout → shot 1 placeholder (H4 exit, low
 * angle, comic panel) → hard cut to shot 2 (caught mid-throw, disbelief
 * turn under a Hitchcock dolly-out, crash push onto the selected actor's
 * take, side actors flung in, comic freeze, shiver, companions bolt, the
 * lens stays put and turns after the fleeing actor) → fixed glass shot of
 * the corridor → approach blend into the chase camera → handed to gameplay.
 */
export class OpeningDirector {
  private readonly phoneFraming = isMobileBrowser();
  // Round 3 (user: 拉开距离减少): the pulled-back framing at the hero's face plane, tighter than
  // round 2 (phone 0.84 × 0.70, wide 1.03 × 0.86 m).
  // 第五轮：拉远距离加大（主角整个人入画，两侧从下缘扒进来）。
  private get revealWidth(): number { return this.phoneFraming ? 1.05 : 1.5; }
  private get revealHeight(): number { return this.phoneFraming ? 1.15 : 1.05; }
  private get trioMarks() { return this.phoneFraming ? TRIO_MARKS.phone : TRIO_MARKS.wide; }
  /** World-scale multiplier so a side head at its mark reads `size`× the hero's head. */
  private companionDisplayScale(companion: Companion): number {
    const index = companion.side > 0 ? 1 : 0;
    const marks = this.trioMarks;
    const heightFactor = Math.min(1, this.trioEye / 1.293);
    return marks.size[index] * marks.depth[index] / SHOT2.recoilDistance * heightFactor;
  }
  private companionFocus(companion: Companion, target: Vector3, synchronize = true): Vector3 {
    return companion.rig.openingFocus(target, synchronize,
      this.phoneFraming && companion.actor.definition.id === 'nannan');
  }
  active = false;
  phase: Phase = 'blackout';
  private host: GameApp | null = null;
  private time = 0;
  private launchAt = MENU.blackoutDuration + SHOT1_BEATS.slideAt;
  private stageTime = 0;
  private windowEnteredAt = -1;
  private windowVisibleTime = 0;
  private approachStartedAt = -1;
  private hiddenTime = 0;
  private headOccluded = false;
  private windowActorVisible = false;
  private windowEverVisible = false;
  private cutReason: 'route' | 'occluded' | 'fallback' | null = null;
  private readonly occluders: Mesh[] = [];
  private readonly visibilityRay = new Raycaster();
  private selectedIndex = 0;
  private framed = false;
  /** The settled shot-2 close-up (solved in `frameTrio`), for the side actors' off-frame start. */
  private closeLens: PerspectiveCamera | null = null;
  /** Round 3: this frame's shot-2 lens without the impact jolts (the attached side actors follow it). */
  private readonly lensRest = new Quaternion();
  private readonly lensRestPosition = new Vector3();
  private readonly attachTurn = new Quaternion();
  private readonly companions: Companion[] = [];
  /** The selected actor's spot in this performance: always the centre slot (user, final version). */
  private readonly actorHome = new Vector3();
  private readonly startPoint = new Vector3();
  private readonly startHeading = new Vector3(1, 0, 0);
  private readonly lobbyPosition = new Vector3();
  private readonly lobbyQuaternion = new Quaternion();
  private readonly menuForward = new Vector3(0, 0, -1);
  private readonly face = new Vector3();
  private readonly windowPosition = new Vector3();
  private readonly windowLook = new Vector3();
  private readonly windowAnchor = new Vector3();
  private readonly windowForward = new Vector3(0, 0, 1);
  private usePanic = true;
  // Shot 2 framing (resolved on its first frame).
  private readonly trioLook = new Vector3();
  private readonly scrambleSide = new Vector3();
  private readonly rushFromQ = new Quaternion();
  private readonly rushFromP = new Vector3();
  private trioFacePlane = 0;
  private trioEye = 1.25;
  private trioBack = 0.9;
  /** Close-up aim (below the selected actor's eyes) and the lens height there. */
  private readonly closeLook = new Vector3();
  private readonly revealLook = new Vector3();
  private closeHeight = 1.6;
  private readonly followLook = new Vector3();
  private readonly followAim = new Vector3();
  private readonly followSide = new Vector3();
  private hasFollow = false;
  private comicLevel = 0;
  private comicDecorDrawn: string | null = null;
  private readonly decor = new ComicDecor();
  private readonly introMotionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly comicCenter = new Vector2(0.5, 0.55);
  private signalRig: OpeningLuna | null = null;
  private introCards: IntroCards | null = null;
  private readonly jifengNameAnchor = { origin: new Vector3(), axisX: new Vector3(), axisY: UP, normal: new Vector3() };
  private readonly lunaNameAnchor = {
    origin: new Vector3(), axisX: new Vector3(0.877, 0, -0.48).normalize(), axisY: UP,
    normal: new Vector3(0.48, 0, 0.877).normalize(),
  };
  private panicFx: OpeningPanicFx | null = null;
  /** 2026-11-25：两侧配角头套的真实软体推搡（companion-squash.ts），取代共享切平面。 */
  private readonly squash = new CompanionSquash();
  private readonly shoveFrom = new Vector3();
  private readonly shoveTo = new Vector3();
  private readonly shoveIntents: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  private readonly shoveFirm: [number, number] = [0, 0];

  /** 露娜 and the intro cards (with 疾风, the cut-outs of the shot-1 poster freeze). */
  get shot1Actors(): Object3D[] {
    if (!this.signalRig) return [];
    return this.introCards ? [this.signalRig.group, ...this.introCards.roots] : [this.signalRig.group];
  }

  begin(host: GameApp, characterIndex: number): void {
    this.releaseCompanions();
    this.host = host;
    this.signalRig = new OpeningLuna();
    this.signalRig.stage(new Vector3(...JIFENG_OPENING.signalPosition), new Vector3(...JIFENG_OPENING_FACE),
      JIFENG_OPENING.pointLeft, JIFENG_OPENING.pointUp);
    this.signalRig.group.visible = false;
    host.scene.add(this.signalRig.group);
    this.introCards = new IntroCards();
    for (const root of this.introCards.roots) host.scene.add(root);
    this.panicFx = new OpeningPanicFx();
    host.scene.add(this.panicFx.group);
    host.screenprint.panelSlide.clear();
    this.selectedIndex = characterIndex;
    this.active = true;
    this.phase = 'blackout';
    this.time = 0;
    this.stageTime = 0;
    this.resetShotState();
    this.occluders.length = 0;

    const route = host.route;
    const length = route.openingLength;
    // User, final version: the selected actor always takes the centre slot (氮氮's lobby spot).
    const centre = NATIVE_MENU.actors[0].position;
    this.actorHome.set(centre.x, centre.y, centre.z);
    const start = toThree(route.position(-length));
    this.startPoint.copy(start).addScaledVector(UP, 0.03);
    this.startHeading.copy(toThree(route.heading(-length))).setY(0).normalize();

    // Identity may swap sides; entry order is always left then right.
    // `?openingSides=<left>-<right>` pins identity for captures.
    const others = host.lobby.actors.map((_, index) => index).filter((index) => index !== characterIndex);
    const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const pinned = params?.get('openingSides')?.split('-') ?? null;
    const ids = others.map((index) => host.lobby.actors[index].definition.id);
    const leftFirst = pinned && ids.includes(pinned[0]) ? ids.indexOf(pinned[0]) === 0 : Math.random() < 0.5;
    const order = leftFirst ? others : [...others].reverse();
    const backLeft = NATIVE_MENU.actors.reduce((a, b) => (b.position.z < a.position.z ? b : a)).position;
    const backRight = NATIVE_MENU.actors.reduce((a, b) => (b.position.z > a.position.z ? b : a)).position;

    // The lobby cast is reused only for this performance. Its original parent,
    // placement and scale are restored on finish/cancel; source assets stay intact.
    order.forEach((i, slotIndex) => {
      const actor = host.lobby.actors[i];
      const side = slotIndex === 0 ? -1 : 1;
      const slotSource = side < 0 ? backLeft : backRight;
      const slot = new Vector3(slotSource.x, 0.03, slotSource.z);
      // Menu throw rigs use a different binding reference. Native curves must
      // be played on the corresponding gameplay rig to avoid exploding bind
      // transforms. Tete's independent driver already owns its menu rig.
      const owned = actor.definition.id !== 'tete';
      const rig = owned ? new RunnerVisual(actor.definition.id) : actor.rig;
      const group = rig.group;
      if (owned) { group.position.copy(actor.home); group.rotation.y = actor.yaw; group.scale.setScalar(SHOT2.heroScale); }
      actor.gaze.restore(); actor.wheel.restore(); actor.rig.cancelOpening();
      this.companions.push({
        actor, rig, owned, parent: owned ? host.scene : group.parent!, position: group.position.clone(),
        rotation: group.rotation.clone(), scale: group.scale.clone(), slot, pivot: slot.clone(),
        eyes: new Vector3(), aimed: false, slide: 0, slideDir: new Vector3(), side, lag: side > 0 ? OPENING_PANIC.fling.sideLag : 0,
        gone: false,
        bend: new ElasticFling(), bendOffset: new Vector3(), framePose: new CompanionFramePose(),
      });
      host.scene.attach(group);
      group.visible = false;
      group.userData.openingCompanion = true;
      group.userData.openingCompanionRunning = false;
      group.userData.openingCompanionTime = 0;
      delete group.userData.openingCompanionScare;
      actor.heldProp.visible = false;
      for (const p of actor.projectiles) { p.active = false; p.prop.visible = false; p.trail.hide(); }
    });

    const lobby = host.runCamera.openingLobbyPose();
    this.lobbyPosition.copy(lobby.position);
    this.lobbyQuaternion.copy(lobby.quaternion);
    this.menuForward.set(0, 0, -1).applyQuaternion(this.lobbyQuaternion).setY(0).normalize();

    // Frame the straight bay beyond the first 8m widening adapter. The near
    // edge clears it on wide desktop screens as well as portrait phones.
    const halfSpan = OPENING_CAMERA.windowDistance * Math.tan(OPENING_CAMERA.windowFieldOfView * Math.PI / 360) * host.camera.aspect;
    const windowRouteDistance = Math.max(WINDOW_ROUTE_DISTANCE, ROUTE.nativeTransitionLength + 2 + halfSpan);
    const windowLook = toThree(route.position(windowRouteDistance));
    windowLook.y += WINDOW_SHOT_HEIGHT;
    this.windowLook.copy(windowLook);
    this.windowForward.copy(toThree(route.heading(windowRouteDistance))).setY(0).normalize();
    const left = new Vector3().crossVectors(UP, this.windowForward);
    this.windowPosition.copy(windowLook).addScaledVector(left, -OPENING_CAMERA.windowDistance);
    this.windowAnchor.copy(windowLook).addScaledVector(UP, -WINDOW_SHOT_HEIGHT);
    this.windowAnchor.addScaledVector(this.windowForward, Math.max(0, halfSpan - ROUTE.straightNearDistance + 1));

    host.route.distance = 0;
    host.runnerVisual.cancelOpening();
    host.runnerVisual.group.visible = false;
    host.chaser.reset(host.route);
    this.applyShot1(host.camera, 0);
    host.screenprint.setFocus(null);
    host.screenprint.setCameraMotion(0, true);
    host.screenprint.setComic(0);
    host.screenprint.setLens(0);
    host.screenprint.setMotionCap();
    host.hud.setStorySlate(null);
  }

  cancel(): void {
    if (!this.active) return;
    this.active = false;
    this.host?.hud.endBlackout();
    this.host?.hud.setStorySlate(null);
    this.host?.runnerVisual.cancelOpening();
    this.host?.chaser.hide();
    this.host?.screenprint.setCameraMotion(0, true);
    this.host?.screenprint.setComic(0);
    this.host?.screenprint.setPursuerIntro(0);
    this.host?.screenprint.setPoster(0);
    this.host?.screenprint.setLens(0);
    this.host?.screenprint.setMotionCap();
    this.host?.screenprint.panelSlide.clear();
    this.releaseCompanions();
  }

  /** 2026-11-13（用户 3f）：预热完成前停在黑场，不开始计时。 */
  private gated = false;
  holdBlackout(ready: Promise<unknown>): void {
    this.gated = true;
    void ready.finally(() => { this.gated = false; });
  }
  get waiting(): boolean { return this.gated; }

  update(dt: number): void {
    if (!this.active || !this.host) return;
    if (this.gated && this.phase === 'blackout') { this.time = 0; this.step(0); return; }
    this.time += dt;
    this.stageTime += dt;
    this.step(dt);
  }

  /** Deterministic playback for verification captures. */
  debugSeek(seconds: number): void {
    if (!this.active || !this.host) return;
    this.time = 0;
    this.stageTime = 0;
    this.phase = 'blackout';
    this.resetShotState();
    this.host.screenprint.setCameraMotion(0, true);
    this.host.screenprint.setComic(0);
    this.host.screenprint.setPursuerIntro(0);
    this.host.screenprint.setPoster(0);
    this.host.screenprint.setLens(0);
    this.host.screenprint.setMotionCap();
    this.host.hud.setStorySlate(null);
    for (const companion of this.companions) {
      const { rig, position, rotation } = companion;
      companion.gone = false;
      rig.cancelOpening();
      rig.group.position.copy(position); rig.group.rotation.copy(rotation);
      rig.group.visible = false;
      rig.group.userData.openingCompanionRunning = false;
      delete rig.group.userData.openingCompanionScare;
    }
    this.host.route.distance = 0;
    this.host.runnerVisual.cancelOpening();
    this.host.runnerVisual.group.visible = false;
    this.host.chaser.reset(this.host.route);
    this.time = Math.min(seconds, MENU.blackoutDuration);
    this.step(0);
    while (this.time < seconds && this.active) {
      this.time = Math.min(seconds, this.time + 1 / 60);
      this.step(1 / 60);
    }
  }

  get elapsed(): number {
    return this.time;
  }

  /** Visible companion rigs (the frame loop protects their faces too). */
  companionGroups(): Object3D[] {
    return this.companions.filter((c) => c.rig.group.visible).map((c) => c.rig.group);
  }

  /** Remove the prior additive pose before animation/retargeting, including repeated renders. */
  restoreCompanionBends(): void {
    this.squash.restore();
    for (const companion of this.companions) {
      companion.framePose.restore();
      companion.bend.restore();
      companion.rig.group.position.sub(companion.bendOffset);
      companion.bendOffset.set(0, 0, 0);
    }
  }

  /**
   * Final visible-skeleton pass, after replacement models have followed their animation drivers.
   * Round 2 (user: 软软的像橡皮糖一样弯曲甩进来，头跟随进不要自己有单独旋转角度): one soft trunk
   * curve — drag, follow-through, then a held C that hooks the neck and head back up — and the
   * head simply rides it. Only the held C is compensated on the root, so the eyes still settle on
   * their mark; the wobble moves the head with the body. (The 11-04 head-preserving
   * `CompanionFramePose` lean, which left the head at its own angle, is no longer applied.)
   */
  applyCompanionBends(): void {
    if (!this.active || this.phase !== 'launch') {
      this.squash.clear();
      return;
    }
    const perf = this.performance.panicTime;
    for (const companion of this.companions) {
      const group = companion.rig.group;
      if (!group.visible || group.userData.openingCompanionRunning) continue;
      const t = perf - companion.lag;
      const elapsed = t - OPENING_PANIC.fling.start;
      if (elapsed <= 0) continue;
      // The hook forms once it is in (r2b: forming it during the entry stood the head upright as it
      // slid in) and lets go on the exit's anticipation. Round 3: a little over half of it, so the
      // upper trunk runs out of the frame edge with the lean instead of standing up under the head
      // (r3/s2a: a shoulder and a dangling hand showed below each peeking head).
      const hold = SHOT2.peekHook * smooth((elapsed - 0.1) / 0.35)
        * (1 - smooth((perf - this.companionExitAt(companion) + 0.02) / 0.1));
      const eyes = this.companionFocus(companion, new Vector3(), false);
      companion.bend.apply(group, { elapsed, side: companion.side, hold, dynamic: 0 });
      const hooked = this.companionFocus(companion, new Vector3(), false);
      companion.bend.restore();
      companion.bend.apply(group, { elapsed, side: companion.side, hold, dynamic: 1 });
      companion.bendOffset.copy(eyes).sub(hooked);
      group.position.add(companion.bendOffset);
      group.updateWorldMatrix(true, true);
    }
    // 2026-11-25：两侧头套是两个充气软体，在三维里真实相撞、互相推开、挤扁、回弹（companion-squash.ts）。
    // 这里只给“用力”的节奏（SCRAMBLE.shoves：谁在什么时候往对方那边顶多少），位移和形变由模拟算出。
    const leftComp = this.companions.find((c) => c.side < 0);
    const rightComp = this.companions.find((c) => c.side > 0);
    const first = OPENING_PANIC.fling.start + OPENING_PANIC.fling.sideLag;
    const window = perf >= first - 0.03 && perf < PANIC.companionBolt + SCRAMBLE.settle;
    const actor = (c: Companion | undefined, index: number): SquashActor | null => c ? {
      root: c.rig.group, visible: c.rig.group.visible && !c.gone, intent: this.shoveIntents[index], firm: this.shoveFirm[index],
    } : null;
    if (leftComp && rightComp && window) this.updateShoveIntents(leftComp, rightComp, perf);
    else { this.shoveIntents[0].set(0, 0, 0); this.shoveIntents[1].set(0, 0, 0); this.shoveFirm[0] = this.shoveFirm[1] = 0; }
    // 冲镜开始后不再算接触（镜头从两人中间穿过、把他们推出画面），软体只带着余震回弹。
    this.squash.update(perf, [actor(leftComp, 0), actor(rightComp, 1)], window, this.host?.camera ?? null, perf < PANIC.companionBolt);
  }

  /** 推搡用力：沿画面里两颗头的连线（去掉镜头纵深分量），按 SCRAMBLE.shoves 的脉冲往对方那边顶。 */
  private updateShoveIntents(left: Companion, right: Companion, perf: number): void {
    const camera = this.host?.camera;
    this.companionFocus(left, this.shoveFrom, false);
    this.companionFocus(right, this.shoveTo, false);
    const axis = this.shoveTo.sub(this.shoveFrom);
    if (camera) {
      const forward = this.shoveFrom.set(0, 0, -1).applyQuaternion(camera.quaternion);
      axis.addScaledVector(forward, -axis.dot(forward));
    }
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, 1);
    axis.normalize();
    let towardRight = 0, towardLeft = 0;
    // 右边闪进来撞人时是它在用力（绷紧），之后谁推谁绷紧：接触面弯向被推的一方
    let firmLeft = 0;
    let firmRight = 1 - smooth((perf - (SCRAMBLE.contactAt + SCRAMBLE.entryFirm)) / 0.12);
    for (const shove of SCRAMBLE.shoves) {
      const t = perf - (SCRAMBLE.contactAt + shove.at);
      if (t <= 0 || t >= shove.rise + shove.hold + shove.fall) continue;
      const push = t < shove.rise ? 1 - (1 - t / shove.rise) ** 3
        : t < shove.rise + shove.hold ? 1
        : 1 - smooth((t - shove.rise - shove.hold) / shove.fall);
      if (shove.side < 0) { towardRight += shove.amp * push; firmLeft = Math.max(firmLeft, push); }
      else { towardLeft += shove.amp * push; firmRight = Math.max(firmRight, push); }
    }
    this.shoveIntents[0].copy(axis).multiplyScalar(towardRight);
    this.shoveIntents[1].copy(axis).multiplyScalar(-towardLeft);
    this.shoveFirm[0] = firmLeft;
    this.shoveFirm[1] = firmRight;
  }

  /** Actual static-geometry visibility, used by deterministic capture QA. */
  get visibility(): { headOccluded: boolean; hiddenTime: number; windowActorVisible: boolean; windowEverVisible: boolean; windowVisibleTime: number; cutReason: string | null } {
    return {headOccluded:this.headOccluded,hiddenTime:this.hiddenTime,windowActorVisible:this.windowActorVisible,
      windowEverVisible:this.windowEverVisible,windowVisibleTime:this.windowVisibleTime,cutReason:this.cutReason};
  }

  /** Events used by the independently authored Tete body and face layers. */
  get performance(): {
    stage: PerformanceStage; launchTime: number; reactionTime: number; bodyTime: number;
    nativeCartoonTime: number; fleeTime: number; companionEscapeTime: number; releaseTime: number;
    /** Performance-clock time of the shared panic performance, and whether its clip still plays. */
    panicTime: number; heroTime: number; panicActive: boolean; comic: number;
  } {
    const launchTime = this.time - this.launchAt;
    const perf = launchTime < 0 ? launchTime : stagingPerformanceTime(launchTime);
    const hero = heroTakeTime(perf);
    const timing = OPENING_PERFORMANCE;
    const fleeTime = Math.max(0, perf - timing.runAt);
    const launched = this.phase === 'launch' || this.phase === 'window' || this.phase === 'approach';
    const panicActive = this.usePanic && launched && perf >= 0 && perf < timing.panicSeconds;
    let stage: PerformanceStage = launchTime < 0 ? (this.phase === 'shot1' ? 'shot1' : 'group')
      : perf < timing.push ? 'push'
      : perf < timing.comicEnd ? 'comic'
      : perf < PANIC.land ? 'panic' : 'flee';
    if (this.phase === 'window' || this.phase === 'approach') stage = this.phase;
    return {stage, launchTime, reactionTime: hero - PANIC.flinch, bodyTime: Math.max(0, hero), nativeCartoonTime: Math.max(0, hero), fleeTime,
      companionEscapeTime: perf - timing.companionBolt, releaseTime: timing.runAt,
      panicTime: Math.max(0, perf), heroTime: Math.max(0, hero), panicActive, comic: +this.comicLevel.toFixed(3)};
  }

  /** Route distance the selected actor has covered at performance time `perf`. */
  private heroTravel(perf: number): number {
    return this.usePanic ? panicTravel(perf) : cartoonDistance(Math.max(0, perf - PANIC.flinch));
  }

  /**
   * The selected actor's feet at performance time `perf`: it starts in the centre slot, the
   * lead offset fades over 8 m of route, plus the flustered weave. A pure function of `perf`
   * (the comic marks use it for what the runner leaves behind).
   */
  private heroSpot(host: GameApp, perf: number, out: Vector3): Vector3 {
    const travelled = this.heroTravel(perf);
    const distance = -host.route.openingLength + travelled;
    const fade = 1 - smooth(travelled / 8);
    const heading = toThree(host.route.heading(distance)).setY(0).normalize();
    const sway = this.usePanic && perf < OPENING_PANIC.duration ? panicCurve('sway', perf) : 0;
    const lead = this.actorHome.clone().sub(this.startPoint);
    return out.copy(toThree(host.route.position(distance)))
      .addScaledVector(UP, 0.03)
      .addScaledVector(lead, fade)
      .addScaledVector(new Vector3(heading.z, 0, -heading.x), sway);
  }

  /** Round 2: the comic marks of the scare and the flee, posed after the lens (shot 2 only). */
  private updatePanicFx(host: GameApp, camera: PerspectiveCamera, perf: number, feet: Vector3, heading: Vector3): void {
    // Released on the glass cut; a later seek back into shot 2 builds it again.
    if (!this.panicFx) { this.panicFx = new OpeningPanicFx(); host.scene.add(this.panicFx.group); }
    const fx = this.panicFx;
    const heroRadius = SHOT2.heroRadius * SHOT2.heroScale;
    fx.update(perf, camera, {
      heroHead: this.face,
      heroFeet: feet,
      heading,
      heroRadius,
      heroAt: (time, out) => this.heroSpot(host, time, out),
      companions: this.companions.map((c) => ({
        head: this.companionFocus(c, new Vector3()),
        radius: heroRadius * this.companionDisplayScale(c),
        side: c.side,
        lag: c.lag,
        exit: this.companionExitAt(c),
        visible: c.rig.group.visible && !c.gone,
      })),
    }, this.introMotionPreference.matches);
  }

  private resetShotState(): void {
    this.squash.clear();
    this.windowEnteredAt = -1;
    this.windowVisibleTime = 0;
    this.approachStartedAt = -1;
    this.hiddenTime = 0;
    this.headOccluded = false;
    this.windowActorVisible = false;
    this.windowEverVisible = false;
    this.cutReason = null;
    this.framed = false;
    this.hasFollow = false;
    this.usePanic = true;
    this.comicLevel = 0;
    this.comicDecorDrawn = null;
  }

  /**
   * Group orientation of a side actor: its yaw, then the whole body (head
   * included, user: 头也斜着 45°) rolled about its feet around the lens axis,
   * top towards the centre.
   */
  private sideOrientation(yaw: number, side: number, rollDeg: number): Quaternion {
    const orientation = new Quaternion().setFromAxisAngle(UP, yaw);
    if (Math.abs(rollDeg) < 1e-3) return orientation;
    return orientation.premultiply(new Quaternion().setFromAxisAngle(LENS_AXIS, -side * rollDeg * Math.PI / 180));
  }

  private step(dt: number): void {
    const host = this.host;
    if (!host) return;
    this.restoreCompanionBends();
    const camera = host.camera;

    if (this.phase === 'blackout') {
      this.applyShot1(camera, 0);
      if (this.time >= MENU.blackoutDuration) {
        this.phase = 'shot1';
        this.stageTime = 0;
        host.hud.endBlackout();
        // The P5-style intro cards carry the names now (no corner slate).
        host.hud.setStorySlate(null);
      }
      return;
    }

    if (this.phase === 'shot1') {
      const t = this.time - MENU.blackoutDuration;
      this.applyShot1(camera, t);
      if (this.time >= this.launchAt) {
        this.phase = 'launch';
        host.chaser.actor.setOpeningHappy(false);
        if (this.signalRig) this.signalRig.group.visible = false;
        // Round 2: the cards stay through the freeze (no exit); the sliding panel carries their
        // captured image, so the 3D cards go with the cut.
        this.introCards?.hide();
        this.stageTime = 0;
        host.hud.setStorySlate(null);
        host.runnerVisual.group.visible = true;
        // Hard cut into the moving push: no blur smeared across the cut, no panel.
        host.screenprint.setComic(0);
        host.screenprint.setPursuerIntro(0);
        host.screenprint.setPoster(0);
        host.screenprint.setMotionCap();
        this.comicLevel = 0;
        this.comicDecorDrawn = null;
        host.screenprint.setCameraMotion(0, true);
      } else {
        return;
      }
    }

    const launchTime = this.time - this.launchAt;
    const perf = stagingPerformanceTime(Math.max(0, launchTime));
    const hero = heroTakeTime(perf);
    const travelled = this.heroTravel(perf);
    const distance = -host.route.openingLength + travelled;
    const advance = Math.max(0, distance) - host.route.distance;
    if (advance > 0) host.route.advance(advance);

    const heading = toThree(host.route.heading(distance)).setY(0).normalize();
    const position = this.heroSpot(host, perf, new Vector3());

    // Start facing back down the route towards the lens; the authored turn is
    // π (plus the weave's heading wobble), then eases onto the live route heading.
    const startYaw = Math.atan2(-this.startHeading.x, -this.startHeading.z);
    const routeYaw = Math.atan2(heading.x, heading.z);
    const facingFront = perf >= PANIC.crash && perf < PANIC.look;
    const turn = facingFront ? 0 : panicCurve('yaw', Math.min(hero, OPENING_PANIC.duration));
    const onRoute = smooth((perf - PANIC.touchdown) / 0.4);
    const yaw = startYaw + turn + shortestAngle(startYaw + Math.PI, routeYaw) * onRoute;
    const visual = host.runnerVisual;
    const step = Math.max(0, dt);
    // The three-shot uses the lobby size; the glass cut hides the return to gameplay size.
    const heroScale = this.phase === 'launch' ? SHOT2.heroScale : 1;
    if (this.usePanic) {
      this.usePanic = visual.posePanic(position, yaw, hero, panicCurve('stretch', hero), panicCurve('air', hero), step, { baseScale: heroScale });
    }
    if (!this.usePanic) {
      visual.poseOpeningCartoon(position, yaw, Math.max(0, hero - PANIC.flinch), step);
      visual.group.scale.setScalar(heroScale);
    }
    // Nannan O-mouth shocked face only (pursed-mouth expression removed)
    const heroShockWeight = this.usePanic && hero < OPENING_PANIC.duration ? panicCurve('face', hero) : 0;
    visual.setFaceShock(heroShockWeight);
    visual.openingFocus(this.face);
    this.updateCompanions(perf, dt);
    this.updateChaser(host, perf, travelled, dt);

    if (this.phase === 'launch') {
      // The shot-1 panel is cut away along a diagonal gutter over the first beat of shot 2 (reduced
      // motion: a plain cut).
      const slide = launchTime / SHOT1_BEATS.slideSeconds;
      if (slide < 1 && !this.introMotionPreference.matches) host.screenprint.panelSlide.setSlide(slide);
      else host.screenprint.panelSlide.clear();
      this.applyShot2(camera, perf, host, dt, launchTime);
      this.attachCompanions(perf);
      this.updatePanicFx(host, camera, perf, position, heading);
      // Hand over to the glass bay once the runner nears the corridor, or as
      // soon as real static geometry hides the head from the chasing lens.
      if (perf > PANIC.run) {
        this.headOccluded = !this.headVisible(host, camera);
        this.hiddenTime = this.headOccluded ? this.hiddenTime + dt : 0;
        const reason = distance >= SHOT2.cutRoute ? 'route' : this.hiddenTime >= 0.12 ? 'occluded' : travelled > 24 ? 'fallback' : null;
        if (reason) {
          this.cutReason = reason;
          this.phase = 'window';
          this.stageTime = 0;
          this.windowEnteredAt = this.time;
          this.windowVisibleTime = 0;
          host.screenprint.setFocus(null);
          host.screenprint.setCameraMotion(0, true);
          host.screenprint.setComic(0);
          host.screenprint.setLens(0);
          host.screenprint.setMotionCap();
          this.comicLevel = 0;
          this.releaseCompanions();
          // Back to gameplay size on the cut (the next frame re-poses at scale 1).
          if (this.usePanic) visual.posePanic(position, yaw, perf, panicCurve('stretch', perf), panicCurve('air', perf), 0, { baseScale: 1 });
          // Apply the hard cut on this frame; the window phase must never
          // render one stale frame from the hall camera.
          this.applyWindow(camera, position, host, 0);
        }
      }
      return;
    }

    if (this.phase === 'window') {
      this.applyWindow(camera, position, host, dt);
      return;
    }

    if (this.phase === 'approach') {
      this.applyApproach(camera, position, host);
      if (
        this.approachStartedAt >= 0 &&
        this.time - this.approachStartedAt >= OPENING_CAMERA.approachDuration
      ) {
        this.finish(host);
      }
    }
  }

  // ------------------------------------------------------------------ shot 1

  /**
   * Shot 1 (2026-11-12, user round 3): a close lens rides 露娜's left hand
   * through its semicircle and brakes with it at the top for a short beat; the
   * arm chops straight at the 总裁厅 (her body keeps its facing, the head
   * follows) and the lens pulls back hard (motion blur) into the lower-left
   * corner of the H4 golden frame, low and looking up, as 疾风 springs out
   * from behind the near post. As the pull brakes: the impact frame, the
   * poster style and the slow motion all hit at once and the intro cards slam
   * in; the slow motion stays live (no freeze) while the lens creeps in on
   * her, then the frame grows a comic gutter and is cut away diagonally.
   */
  private applyShot1(camera: PerspectiveCamera, time: number): void {
    const host = this.host;
    const b = SHOT1_BEATS;
    const t = Math.min(time, b.slideAt);
    const tau = shot1SceneTime(t);
    const luna = this.signalRig;
    const inShot = this.phase === 'shot1';
    if (luna) {
      luna.group.visible = inShot;
      luna.perform(Math.max(0, t), Math.max(0, tau));
    }
    if (host) host.chaser.openingLeap(inShot ? tau : 0);

    const final = this.shot1Final(camera.aspect);
    const reduced = this.introMotionPreference.matches;
    let blur = 0;
    let focus = final.focus;
    let sharp = t < b.pullAt ? 0.55 : 0.85;
    if (luna && t < b.pullAt) {
      // Close follow: the lens trails the hand by a beat and brakes with it.
      this.shot1Close(luna, Math.max(0, t), camera);
      focus = SHOT1.closeDistance;
      blur = reduced ? 0 : 0.52 * clamp01(this.shot1HandSpeed(luna, t) / 1.9);
    } else if (luna && t < b.styleAt) {
      const u = (t - b.pullAt) / (b.pullEnd - b.pullAt);
      // 75 % of the distance in the first quarter (expo out), braking into the low wide.
      const e = (1 - Math.pow(2, -9 * u)) / (1 - Math.pow(2, -9));
      const look = 1 - (1 - clamp01(u)) ** 3;
      this.shot1Close(luna, b.pullAt, camera);
      const from = camera.position.clone();
      const fromLook = this.shot1CloseLook.clone();
      const fromFov = camera.fov;
      camera.position.lerpVectors(from, final.position, e);
      camera.up.set(0, 1, 0);
      camera.lookAt(fromLook.lerp(final.look, look));
      camera.rotateZ(SHOT1.closeRoll * (1 - look) + final.roll * look);
      camera.fov = Math.exp(Math.log(fromFov) + (Math.log(final.fov) - Math.log(fromFov)) * look);
      camera.updateProjectionMatrix();
      blur = reduced ? 0 : Math.pow(1 - clamp01(u), 0.32);
      focus = camera.position.distanceTo(luna.group.position) + 0.3;
    } else {
      // From the hit on (it lands on the pull's last braking frames, < 1 % from the low wide):
      // the slow-motion lens creeping in on 疾风.
      this.shot1Wide(camera, final, t, reduced ? 0 : smooth((time - b.styleAt) / 0.04));
      if (host && luna) {
        // Both 露娜 and the airborne 疾风 (and their cards) sit in the sharp slice; the hall behind stays soft.
        const dl = camera.position.distanceTo(luna.group.position);
        const dj = camera.position.distanceTo(host.chaser.group.position);
        focus = (dl + dj) / 2;
        sharp = Math.abs(dj - dl) / 2 + 1.1;
      }
    }
    if (!host) return;
    host.screenprint.setFocus(focus, sharp, t < b.pullAt ? 0.9 : 1.5);
    // The hit: impact frame, then the poster style over the live slow motion (round 3: no freeze).
    // Over the last `borderIn` the frame grows a comic gutter; those frames are captured for the cut.
    const panel = host.screenprint.panelSlide;
    if (inShot && time >= b.styleAt) {
      const age = time - b.styleAt;
      const gutterAt = b.slideAt - b.borderIn;
      if (time >= gutterAt - 0.02) panel.capture();
      panel.setFreeze(reduced ? (time >= gutterAt ? 1 : 0) : smooth((time - gutterAt) / b.borderIn));
      const mark = this.shot1JifengMark(new Vector3()).add(new Vector3(0, 0.35, 0)).project(camera);
      const center = new Vector2(mark.x * 0.5 + 0.5, mark.y * 0.5 + 0.5);
      const hit = reduced ? 0 : 1 - smooth((age - 0.05) / Math.max(0.01, b.styleIn - 0.05));
      host.screenprint.setPoster(1, hit, age, center);
    } else {
      panel.setFreeze(0);
      host.screenprint.setPoster(0);
    }
    const pulling = t >= b.pullAt && t < b.styleAt;
    host.screenprint.setCameraMotion(blur);
    host.screenprint.setMotionCap(pulling ? 280 : 64, pulling ? 2.9 : 1);
    host.screenprint.setPursuerIntro(0);
    host.screenprint.setComic(0);
    this.comicLevel = 0;
    updateCurve(toThree(host.route.position(0)), toThree(host.route.heading(0)).setY(0).normalize());
    // The cards keep their loop sway through the slow motion (real time).
    this.updateIntroCards(camera, time, inShot);
  }

  /** 疾风's root at the cut (lift included) + chest height: where the slow-motion lens creeps to. */
  private shot1JifengMark(out: Vector3): Vector3 {
    if (!this.host) return out.set(-19.0, 1.9, 1.8);
    this.host.chaser.openingRoot(shot1SceneTime(SHOT1_BEATS.slideAt), out);
    return out.add(new Vector3(0, 0.6, 0));
  }

  /**
   * Low wide at real time t: from the hit onward, zero push-in rebound —
   * transitions seamlessly from the fast whip-pull into an ultra-slow monotonic
   * pull-back (`push < 0`, `zoom > 1`) up to the diagonal comic cut.
   */
  private shot1Wide(camera: PerspectiveCamera, final: ReturnType<OpeningDirector['shot1Final']>, t: number, _punch: number): void {
    const b = SHOT1_BEATS;
    const u = clamp01((t - b.styleAt) / (b.slideAt - b.styleAt));
    // Gentle monotonic ease-out so velocity carries cleanly out of the whip-pull with zero reversal
    const k = u * (1.2 - 0.2 * u);
    const mark = this.shot1JifengMark(new Vector3());
    const head = this.signalRig ? this.signalRig.headWorld(new Vector3()).add(new Vector3(0, 0.2, 0)) : mark.clone();
    const toward = mark.clone().sub(final.position).setY(0).normalize();
    camera.position.copy(final.position).addScaledVector(toward, SHOT1.push * k);
    const aim = mark.clone().lerp(head, SHOT1.aimLuna).add(new Vector3(0, SHOT1.aimLift, 0));
    camera.up.set(0, 1, 0);
    camera.lookAt(final.look.clone().lerp(aim, SHOT1.aim * k));
    camera.rotateZ(final.roll);
    camera.fov = Math.min(112, final.fov * (1 + (SHOT1.zoom - 1) * k));
    camera.updateProjectionMatrix();
  }

  /** Low-wide lens of shot 1 for this aspect (the lower-left corner of the H4 golden frame). */
  private shot1Final(aspect: number): { position: Vector3; look: Vector3; fov: number; focus: number; roll: number } {
    const portrait = aspect < 1;
    const frame = portrait ? SHOT1.portrait : SHOT1.wide;
    const position = new Vector3(...frame.position);
    const look = new Vector3(...frame.look);
    // Portrait keeps a fixed horizontal field; landscape a fixed vertical one.
    const fov = portrait
      ? Math.min(106, 2 * Math.atan(Math.tan(frame.fov * Math.PI / 360) / Math.max(0.3, aspect)) * 180 / Math.PI)
      : frame.fov;
    return { position, look, fov, roll: frame.roll, focus: position.distanceTo(new Vector3(...JIFENG_OPENING.signalPosition)) };
  }

  private readonly shot1CloseLook = new Vector3();

  /** The hand close-up at real time t: trails the wrist mark by `closeLag`, looks a touch ahead. */
  private shot1Close(luna: OpeningLuna, t: number, camera: PerspectiveCamera): void {
    const front = new Vector3(0, 0, 1).applyQuaternion(luna.group.quaternion);
    const left = new Vector3(1, 0, 0).applyQuaternion(luna.group.quaternion);
    const trail = luna.wristWorld(Math.max(0, t - SHOT1.closeLag), new Vector3());
    const lead = luna.wristWorld(t, new Vector3());
    // From her left-front diagonal: the hand reads against the bright wall, not her dark costume.
    const side = new Vector3().addScaledVector(front, Math.cos(SHOT1.closeAngle)).addScaledVector(left, Math.sin(SHOT1.closeAngle));
    const portrait = camera.aspect < 1;
    camera.position.copy(trail).addScaledVector(side, SHOT1.closeDistance * (portrait ? SHOT1.closePortraitDistance : 1))
      .addScaledVector(left, SHOT1.closeSide).add(new Vector3(0, SHOT1.closeLift, 0));
    // Look at the hand and a little towards her face, so the mask's eyes sit behind it.
    const headPoint = luna.headWorld(new Vector3()).add(new Vector3(0, 0.25, 0));
    // Starts on the hand alone; her face comes in as it rises.
    this.shot1CloseLook.copy(lead).lerp(headPoint, SHOT1.closeFaceBias * (portrait ? 0.5 : 1) * (0.25 + 0.75 * smooth(t / SHOT1_BEATS.sweepApex)));
    camera.up.set(0, 1, 0);
    camera.lookAt(this.shot1CloseLook);
    camera.rotateZ(SHOT1.closeRoll);
    // Portrait keeps a fixed horizontal field so the hand's arc stays inside the narrow frame.
    camera.fov = portrait
      ? Math.min(80, 2 * Math.atan(Math.tan(SHOT1.closePortraitFov * Math.PI / 360) / Math.max(0.3, camera.aspect)) * 180 / Math.PI)
      : SHOT1.closeFov;
    camera.updateProjectionMatrix();
  }

  /** Wrist-mark speed (m/s) for the close-up's blur. */
  private shot1HandSpeed(luna: OpeningLuna, t: number): number {
    const a = luna.wristWorld(Math.max(0, t - 0.01), new Vector3());
    const c = luna.wristWorld(t + 0.01, new Vector3());
    return a.distanceTo(c) / 0.02;
  }

  /**
   * 漫画名字固定在场景里。疾风的字沿飞扑方向排开，露娜的字贴近后墙并向镜头略微转面。
   */
  private updateIntroCards(camera: PerspectiveCamera, t: number, visible: boolean): void {
    const cards = this.introCards;
    const host = this.host;
    const luna = this.signalRig;
    if (!cards || !host || !luna) return;
    const b = SHOT1_BEATS;
    const reduced = this.introMotionPreference.matches;
    if (!visible) { cards.hide(); return; }
    cards.layout(camera.aspect);

    const chaser = host.chaser;
    const jifengAnchor = this.jifengNameAnchor;
    jifengAnchor.origin.copy(chaser.group.position).y += chaser.actor.group.position.y + 0.65;
    jifengAnchor.axisX.set(0, 0, 1).applyQuaternion(chaser.group.quaternion).setY(0).normalize();
    jifengAnchor.normal.crossVectors(jifengAnchor.axisX, UP).normalize();
    this.lunaNameAnchor.origin.copy(luna.group.position).y += 1.15;
    cards.jifeng.updateWorld(jifengAnchor, t - b.cardJifeng, t - SHOT1_CARD_EXIT, reduced);
    cards.luna.updateWorld(this.lunaNameAnchor, t - b.cardLuna, t - SHOT1_CARD_EXIT, reduced);
  }

  private panel(depth: number, floor: boolean, line: number, colors: { rayA: Color; rayB: Color; dots: Color; shadow: Color }, time: number): ComicPanel {
    return { depth, floor, center: this.comicCenter, line, decor: this.decor.texture, rayA: colors.rayA, rayB: colors.rayB, dots: colors.dots, shadow: colors.shadow, time };
  }

  // ------------------------------------------------------------------ shot 2

  /** Resolve the shot-2 axis and the fling pivots on the first shot-2 frame (actors are posed by then). */
  private frameTrio(camera: PerspectiveCamera): void {
    const centre = NATIVE_MENU.actors[0].position;
    // The selected actor's eyes (centre slot).
    this.trioEye = this.face.y;
    this.trioFacePlane = centre.x - 0.14;
    this.trioBack = Math.max(...NATIVE_MENU.actors.map((a) => a.position.x)) - centre.x;
    this.trioLook.set(centre.x, this.trioEye, centre.z);
    this.closeLook.set(this.face.x, this.trioEye - SHOT2.closeLookDrop, centre.z);
    this.revealLook.copy(this.closeLook);
    // Phone: the hero's eyes at about NDC y +0.38 after the pull (triangle with the side heads;
    // round 3's tighter pull-back: 0.6 m below the eyes ≈ the old 0.72 m on the wider frame).
    // 第五轮：平视，不再往下看。
    this.closeHeight = this.trioEye + SHOT2.closeLift;
    // Resolve the original fling's eye marks in the lower foreground.
    const aspect = Math.max(0.2, camera.aspect);
    const lens = new PerspectiveCamera(framingFov(this.revealWidth, this.revealHeight, SHOT2.recoilDistance, aspect), aspect, 0.05, 100);
    lens.position.set(this.trioFacePlane - SHOT2.recoilDistance, this.closeHeight, centre.z);
    lens.lookAt(this.revealLook);
    lens.updateMatrixWorld(true);
    for (const companion of this.companions) {
      // Stage the faces near the lens, independently of the hero's position.
      // Solve screen marks on two depth planes so portrait faces stay inside the frame.
      const index = companion.side > 0 ? 1 : 0;
      const forward = lens.getWorldDirection(new Vector3());
      const marks = this.trioMarks;
      const ray = new Vector3(marks.x[index], marks.y[index], 0.5)
        .unproject(lens).sub(lens.position).normalize();
      const reach = marks.depth[index] / ray.dot(forward);
      companion.eyes.copy(lens.position).addScaledVector(ray, reach);
      companion.aimed = false;
      // Provisional feet from the selected actor's eye height; re-solved from each rig until it is flung.
      const eyeOffset = new Vector3(0, this.trioEye, 0);
      this.aimCompanion(companion, eyeOffset);
      this.hideCompanion(companion, lens, eyeOffset);
    }
    this.closeLens = lens;
    this.framed = true;
  }

  /**
   * How far (m, along the lens's horizontal, outwards) a side actor's
   * fling-in pose (pivot, tilted `fling.fromDeg`) has to start so its face,
   * body and feet are all past the frame edge of the settled close-up `lens`:
   * 0 in portrait (the pivot is off-frame already), ~0.5 m in a 16:10 frame
   * (f3jw: both side actors showed at the edges before the fling). The slide
   * closes with the fling spring, so it is still flung in from off-frame
   * (user: 从画外弹性"甩"进来).
   */
  private hideCompanion(companion: Companion, lens: PerspectiveCamera, eyeOffset: Vector3): void {
    const q = this.sideOrientation(this.companionLensYaw(companion), companion.side, OPENING_PANIC.fling.fromDeg);
    // 第六轮：左边从画面下缘弹上来，右边从右画边闪进来。
    const fromRight = companion.side > 0;
    const out = companion.slideDir.set(fromRight ? 1 : 0, fromRight ? 0 : -1, 0).applyQuaternion(lens.quaternion).normalize();
    const eyes = eyeOffset.clone().applyQuaternion(q).add(companion.pivot);
    // Face, mid-body (arms) and feet, each with its half-width towards the selected actor.
    const probes: Array<[Vector3, number]> = [[eyes, 0.4], [eyes.clone().add(companion.pivot).multiplyScalar(0.5), 0.45], [companion.pivot, 0.35]];
    const p = new Vector3();
    for (let slide = 0; slide <= 3; slide += 0.05) {
      const hidden = probes.every(([point, rim]) => {
        p.copy(point).addScaledVector(out, slide - rim).project(lens);
        return fromRight ? p.x > 1.04 : p.y < -1.04;
      });
      if (hidden) { companion.slide = slide; return; }
    }
    companion.slide = 3;
  }

  /** The yaw at which a side actor faces the lens (gameplay rigs look down +Z at yaw 0; 特特's menu rig at its lobby yaw). */
  private companionLensYaw(companion: Companion): number {
    return companion.owned ? Math.atan2(-this.startHeading.x, -this.startHeading.z) : companion.actor.yaw;
  }

  /**
   * Off-frame feet (pivot) for a side actor whose eyes sit at `eyeOffset`
   * from its feet (group space, scaled), so that squared to the lens and
   * tilted 45° its eyes land on `eyes`.
   */
  private aimCompanion(companion: Companion, eyeOffset: Vector3): void {
    const hold = this.sideOrientation(this.companionLensYaw(companion), companion.side,
      this.trioMarks.roll);
    companion.pivot.copy(companion.eyes).sub(eyeOffset.clone().applyQuaternion(hold));
    // Portrait phones have tall vertical FOV; allow off-frame feet below floor so heads stay low
    // at the bottom edge (head & neck ONLY, never pushing the torso/arms into view!).
    companion.pivot.y = Math.max(this.phoneFraming ? -0.6 : 0.05, companion.pivot.y);
  }

  /**
   * 2026-11-12 v5 lens on the performance clock (no Hitchcock dolly any more):
   * wide moving hold → 0.16 s crash push (overshoot, settle) → close moving
   * hold → 0.12 s snap pull-back as the side actors are flung in → trio hold.
   * Returns the face-plane distance and the bubble-lens strength.
   */
  private shot2Pose(camera: PerspectiveCamera, perf: number): { distance: number; crashing: number; lens: number } {
    const centreZ = NATIVE_MENU.actors[0].position.z;
    const aspect = camera.aspect;
    // Wide: a barely felt creep keeps the hold alive (Pixar "moving hold").
    const drift = smooth(perf / Math.max(0.01, PANIC.crash)) * SHOT2.wideCreep;
    const wideDistance = SHOT2.startDistance - drift;
    const wideHeight = this.trioEye + SHOT2.startLift;
    if (perf < PANIC.crash) {
      camera.position.set(this.trioFacePlane - wideDistance, wideHeight, centreZ);
      camera.lookAt(this.trioLook);
      camera.fov = framingFov(SHOT2.wideHalfWidth, SHOT2.wideHalfHeight, wideDistance, aspect);
      camera.updateProjectionMatrix();
      return { distance: wideDistance, crashing: 0, lens: 0 };
    }
    // Crash in onto the selected actor's big-head close-up, then creep while it holds.
    const c = crashProgress(perf);
    const k = Math.min(1, c);
    const creep = SHOT2.closeCreep * smooth((perf - PANIC.crashEnd) / Math.max(0.01, SHOT2.recoilStart - PANIC.crashEnd));
    // Snap pull-back: 85 % of the move in the first third (expo out), a 4 % overshoot settling back.
    const r = clamp01((perf - SHOT2.recoilStart) / (SHOT2.recoilEnd - SHOT2.recoilStart));
    const recoil = perf <= SHOT2.recoilStart ? 0 : perf < SHOT2.recoilEnd
      ? (1 - Math.pow(2, -9 * r)) * 1.04
      : 1 + 0.04 * (1 - smooth((perf - SHOT2.recoilEnd) / 0.14));
    const pushDistance = wideDistance + (SHOT2.closeDistance - wideDistance) * c - creep;
    let distance = pushDistance + (SHOT2.recoilDistance - pushDistance) * recoil;
    const pushBlur = perf < PANIC.crashEnd ? 1 : 0;
    // The pull's blur is strongest on its fast first frames and gone as it brakes.
    const recoilBlur = perf > SHOT2.recoilStart && perf < SHOT2.recoilEnd ? Math.sqrt(1 - r) : 0;
    let crashing = Math.max(pushBlur, recoilBlur);
    // A touch of bubble lens only on the last frames of the crash (user: 鱼泡慎用).
    const lens = SHOT2.lens * smooth((k - 0.6) / 0.4) * (1 - smooth((k - 0.86) / 0.14)) * pushBlur;
    const edge = lensEdge(lens, aspect);
    // Framing eases from the trio to the close-up in log space (equal zoom steps per frame).
    const mixLog = (a: number, b: number) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
    const pushWidth = mixLog(SHOT2.wideHalfWidth, SHOT2.closeHalfWidth);
    const pushHeight = mixLog(SHOT2.wideHalfHeight, SHOT2.closeHalfHeight);
    // 第六轮：两人冒完叹号，镜头从中间冲出去推开他们，回到原来的小幅拉开位置接逃跑。
    const rushT = clamp01((perf - PANIC.companionBolt - 0.03) / SCRAMBLE.rushSeconds);
    const rush = smooth(rushT);
    const [rushW, rushH] = this.phoneFraming ? SCRAMBLE.rushPhone : SCRAMBLE.rushWide;
    const revealW = this.revealWidth + (rushW - this.revealWidth) * rush;
    const revealH = this.revealHeight + (rushH - this.revealHeight) * rush;
    const rushedDistance = distance + (SCRAMBLE.rushDistance - distance) * rush;
    const halfWidth = (pushWidth + (revealW - pushWidth) * recoil) / edge.side;
    const halfHeight = (pushHeight + (revealH - pushHeight) * recoil) / edge.top;
    distance = rushedDistance;
    if (rushT > 0 && rushT < 1) crashing = Math.max(crashing, 1 - rushT);
    camera.position.set(this.trioFacePlane - distance, wideHeight + (this.closeHeight - wideHeight) * k, centreZ);
    camera.lookAt(new Vector3().lerpVectors(this.trioLook, this.closeLook, k).lerp(this.revealLook, recoil));
    camera.fov = framingFov(halfWidth, halfHeight, distance, aspect);
    camera.updateProjectionMatrix();
    return { distance, crashing, lens };
  }

  /**
   * Impact jolts (decaying, ~3 frames): the crash landing and each side
   * actor's first overshoot. Rotation only, so the framing math stays exact.
   */
  private impactShake(camera: PerspectiveCamera, perf: number): void {
    if (this.introMotionPreference.matches) return;
    const { start, sideLag, peak } = OPENING_PANIC.fling;
    let pitch = 0, roll = 0;
    // Round 2: the curious, soft flings only nudge the lens.
    for (const [at, strength] of [[PANIC.crashEnd, 1], [start + peak, 0.22], [start + sideLag + peak, 0.22]] as const) {
      const t = perf - at;
      if (t < 0 || t > 0.22) continue;
      const envelope = strength * Math.exp(-t * 26);
      pitch += envelope * 0.014 * Math.sin(t * 2 * Math.PI * 17);
      roll += envelope * 0.018 * Math.sin(t * 2 * Math.PI * 13 + 1.1);
    }
    if (pitch || roll) { camera.rotateX(pitch); camera.rotateZ(roll); }
  }

  private applyShot2(camera: PerspectiveCamera, perf: number, host: GameApp, dt: number, real = perf): void {
    if (!this.framed) this.frameTrio(camera);
    const lensCentre = new Vector2(0.5, 0.5);

    // v5: no comic freeze and no shiver — the trio hold runs straight into the escape.
    if (perf < PANIC.comicEnd) {
      const { distance, crashing, lens } = this.shot2Pose(camera, perf);
      // Round 2: the first-person look-around after the pull-back (left, then right, downward arcs).
      const look = panicLookAround(perf, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect));
      const reduced = this.introMotionPreference.matches;
      if (look.yaw || look.pitch || look.roll) {
        // Reduced motion: the same beats on half the swing, without the blur.
        const swing = reduced ? 0.5 : 1;
        camera.rotateY(look.yaw * swing);
        camera.rotateX(look.pitch * swing);
        camera.rotateZ(look.roll * swing);
      }
      this.lensRest.copy(camera.quaternion);
      this.lensRestPosition.copy(camera.position);
      const turning = reduced ? 0 : SHOT2.lookBlur * look.moving;
      host.screenprint.setLens(lens, lensCentre);
      host.screenprint.setMotionCap(64 + (SHOT2.motionCap - 64) * crashing, 1 + 0.8 * crashing);
      host.screenprint.setCameraMotion(crashing > 0.01 ? crashing : turning);
      if (perf < PANIC.crash) host.screenprint.setFocus(distance + 0.45, 1.3, 1.8);
      else host.screenprint.setFocus(distance + 0.15, 0.7, 1.2);
      // 第四轮：两侧贴到镜头前惊讶时焦点转到他们脸上，主角退出景深虚掉；闪出后拉回主角。
      const near = this.companions.find((c) => c.rig.group.visible);
      const rack = smooth((perf - OPENING_PANIC.fling.start - 0.1) / 0.14) * (1 - smooth((perf - PANIC.companionBolt - 0.08) / 0.12));
      if (near && rack > 0.01) {
        const nearDistance = camera.position.distanceTo(this.companionFocus(near, new Vector3()));
        host.screenprint.setFocus(distance + 0.15 + (nearDistance - distance - 0.15) * rack, 0.7 - 0.4 * rack, 1.2 - 0.6 * rack);
      }
      // 第四轮：两次漫画定格（受惊顶点、两侧最惊讶），表演时钟停住，画面进漫画格。
      const hold = this.introMotionPreference.matches ? null : panicHoldAt(real);
      if (hold) {
        this.enterShockPanel(host, camera, distance, lens, `hold${hold.index}`);
        return;
      }
      if (this.comicLevel > 0) { this.comicLevel = 0; host.screenprint.setComic(0); }
      this.impactShake(camera, perf);
      updateCurve(toThree(host.route.position(0)), toThree(host.route.heading(0)).setY(0).normalize());
      return;
    }

    if (perf < PANIC.shiverEnd) {
      // Move 1 (Hitchcock dolly-out) through the caught throw and the disbelief
      // turn, move 2 (crash push) into the take, then the stopped close-up for
      // the flings, the comic freeze and the shiver.
      const { distance, crashing, lens } = this.shot2Pose(camera, perf);
      this.lensRest.copy(camera.quaternion);
      this.lensRestPosition.copy(camera.position);
      host.screenprint.setLens(lens, lensCentre);
      if (perf < PANIC.comic) {
        host.screenprint.setMotionCap(64 + (SHOT2.motionCap - 64) * crashing, 1 + 0.8 * crashing);
        if (perf < PANIC.crash) {
          // The trio's framing holds, the background streams a little.
          host.screenprint.setFocus(distance + 0.45, 1.3, 1.8);
          host.screenprint.setCameraMotion(0.25 + 0.40 * smooth(perf / PANIC.lock));
        } else {
          host.screenprint.setFocus(distance + 0.15, 0.7, 1.2);
          host.screenprint.setCameraMotion(perf < PANIC.crashEnd || (perf > SHOT2.recoilStart && perf < SHOT2.recoilEnd) ? 1 : 0.3 * crashing);
        }
        host.screenprint.setComic(0);
        this.comicLevel = 0;
      } else if (perf < PANIC.comicEnd) {
        host.screenprint.setMotionCap(48);
        this.enterShockPanel(host, camera, distance, lens);
      } else {
        // Task 2: clean smooth release out of the comic panel (eliminated ugly 97/83/71 Hz camera twitching!).
        const release = clamp01((perf - PANIC.comicEnd) / 0.12);
        this.comicLevel = 1 - release;
        if (this.comicLevel > 0) host.screenprint.setComic(this.comicLevel, this.panel(this.comicDepth(distance), true, SHOT2.comicLine, SHOCK_PANEL, stagingAuthoredRealTime(this.time - this.launchAt) - COMIC.perfStart));
        else host.screenprint.setComic(0);
        host.screenprint.setFocus(distance + 0.15, 0.7, 1.2);
        host.screenprint.setCameraMotion(0);
      }
      updateCurve(toThree(host.route.position(0)), toThree(host.route.heading(0)).setY(0).normalize());
      return;
    }
    if (this.comicLevel > 0) { this.comicLevel = 0; host.screenprint.setComic(0); }

    // Escape (user): the lens stays where it stopped and only turns after the runner's head.
    this.shot2Pose(camera, perf);
    if (!this.hasFollow) { this.followLook.copy(this.revealLook); this.hasFollow = true; }
    this.followLook.lerp(this.face, 1 - Math.exp(-Math.max(0, dt) * SHOT2.followRate));
    const aim = this.followAim.copy(this.followLook);
    if (this.phoneFraming) {
      // Round 3: authored lead room for the look-back and crouch (the hood trails to screen left),
      // on top of the lagging follow so its timing is exact; gone by the top of the jump.
      const lead = smooth((perf - PANIC.nod) / 0.25) * (1 - smooth((perf - PANIC.coilHold) / 0.3));
      if (lead > 0) aim.addScaledVector(this.followSide.set(-1, 0, 0).applyQuaternion(camera.quaternion), SHOT2.phoneCrouchLead * lead);
    }
    camera.lookAt(aim);
    this.lensRest.copy(camera.quaternion);
    this.lensRestPosition.copy(camera.position);
    host.screenprint.setLens(0);
    host.screenprint.setMotionCap(48);
    host.screenprint.setCameraMotion(0.45);
    // Depth of field on the selected actor only.
    host.screenprint.setFocus(camera.position.distanceTo(this.face), 0.55, 1.1);
    updateCurve(toThree(host.route.position(0)), toThree(host.route.heading(0)).setY(0).normalize());
  }

  /** Backdrop split: just past the back-row actors. */
  private comicDepth(distance: number): number {
    return distance + 0.14 + this.trioBack + SHOT2.comicMargin;
  }

  /** Hard cut into the three-shot comic panel: decor drawn round the real heads. */
  private enterShockPanel(host: GameApp, camera: PerspectiveCamera, distance: number, lens: number, key = 'shock'): void {
    camera.updateMatrixWorld();
    if (this.comicDecorDrawn !== key) {
      const heads: ComicHead[] = [];
      const faces = [this.face.clone(), ...this.companions.map((c) => this.companionFocus(c, new Vector3()))];
      // Where the heads really land on screen: through the bubble lens.
      const onScreen = (point: Vector3) => {
        const ndc = point.clone().project(camera);
        return lensForward(new Vector2((ndc.x + 1) / 2, (ndc.y + 1) / 2), lens, camera.aspect);
      };
      for (const [index, face] of faces.entries()) {
        const centre = onScreen(face);
        if (centre.x < -0.1 || centre.y < -0.1 || centre.x > 1.1 || centre.y > 1.1) continue;
        // The phone heads are staged very near the lens at a smaller world
        // scale. The old fixed 30 cm radius inflated the balloon to a white
        // screen. Measure its matching presentation radius instead.
        const radiusScale = this.phoneFraming && index > 0 ? this.companionDisplayScale(this.companions[index - 1]) : 1;
        const top = onScreen(face.clone().addScaledVector(UP, 0.3 * radiusScale));
        heads.push({ x: centre.x, y: centre.y, r: Math.max(0.03, Math.abs(top.y - centre.y)) });
      }
      const cx = heads.length ? heads.reduce((s, h) => s + h.x, 0) / heads.length : 0.5;
      const cy = heads.length ? heads.reduce((s, h) => s + h.y, 0) / heads.length : 0.55;
      this.comicCenter.set(cx, cy);
      this.decor.draw('shock', Math.max(0.2, camera.aspect), heads, 5);
      this.comicDecorDrawn = key;
      host.screenprint.setCameraMotion(0, true);
    }
    this.comicLevel = 1;
    host.screenprint.setFocus(null);
    host.screenprint.setCameraMotion(0);
    const real = stagingAuthoredRealTime(this.time - this.launchAt) - COMIC.perfStart;
    host.screenprint.setComic(1, this.panel(this.comicDepth(distance), true, SHOT2.comicLine, SHOCK_PANEL, real));
  }

  // ------------------------------------------------------------------ companions

  /** Performance time at which a side actor ducks back out of its frame edge (round 3). */
  private companionExitAt(companion: Companion): number {
    return PANIC.companionBolt + (companion.side > 0 ? OPENING_PANIC.fling.exitLag : 0);
  }

  /**
   * Side actors (round 3, user: 两人物从画框左右露头，不要露出悬空身体，只要体现两人探头效果):
   * in their slots for the wide, carried off-frame under the crash blur, each peeks in from its
   * own frame edge with a look-around sweep (the right one `sideLag` later), holds the curious
   * peek, and on the realisation ducks back out of the same edge and is gone. No bolt through
   * the frame any more (r3/s2-before: the flailing dash showed a whole body in mid-air).
   */
  private updateCompanions(perf: number, dt: number): void {
    const step = Math.max(0, dt);
    for (const companion of this.companions) {
      const { actor, rig, slot, pivot, owned, side } = companion;
      const group = rig.group;
      // Each side actor runs the shared companion clock `lag` behind (the right one peeks later).
      const t = Math.max(0, perf - companion.lag);
      const exitAge = perf - this.companionExitAt(companion);
      group.userData.openingCompanionRunning = false;
      group.userData.openingCompanionTime = 0;
      actor.heldProp.visible = false;
      if (exitAge >= EXIT.antic + EXIT.zip) companion.gone = true;
      if (companion.gone || this.phase !== 'launch') { group.visible = false; rig.setFaceShock(0); continue; }
      // Carried off under the crash blur, then out of every frame until its own peek; still
      // posed for the eye solve.
      group.visible = !(perf >= PANIC.crashEnd && t < OPENING_PANIC.fling.start);
      const lensYaw = this.companionLensYaw(companion);
      // Squared to the lens as it is flung in.
      const flung = smooth((t - (PANIC.fling - 0.02)) / 0.08);
      const yawOffset = panicCurve('yawCompanion', Math.min(t, OPENING_PANIC.duration)) * (1 - flung);
      // 撞击时的顶歪 / 被推开由软体模拟加在根节点上（applyCompanionBends → CompanionSquash）。
      const roll = flingAngle(t, perf, exitAge, this.trioMarks.roll)
        * smooth((perf - (PANIC.crashEnd - 0.04)) / 0.04);
      rig.setFaceShock(panicCurve('faceCompanion', Math.min(t, OPENING_PANIC.duration)));
      const tPose = Math.min(t, OPENING_PANIC.companionDuration);
      // Slot during the wide; carried off-frame to the peek pivot under the crash's motion
      // blur; closing in from further out with the spring; zipped back out along the same line.
      const carry = smooth((perf - PANIC.crash) / (PANIC.crashEnd - PANIC.crash));
      const displayScale = 1 + (this.companionDisplayScale(companion) - 1) * carry;
      if (!owned) group.scale.copy(companion.scale).multiplyScalar(displayScale);
      const entry = companion.slide * (1 - clamp01(panicFling(t, OPENING_PANIC.fling.start)));
      const target = pivot.clone().addScaledVector(companion.slideDir, entry);
      const lensSide = this.scrambleSide.set(1, 0, 0);
      if (this.closeLens) lensSide.applyQuaternion(this.closeLens.quaternion).setY(0).normalize();
      // 镜头冲过来之前先被推开：0.14 s 加速甩向两侧（不用缩回的预备拍）。
      const pushT = clamp01((perf - PANIC.companionBolt) / 0.2);
      target.addScaledVector(lensSide, side * (1 - (1 - pushT) ** 2) * SCRAMBLE.pushOut);
      const spot = slot.clone().lerp(target, carry);
      const yaw = lensYaw + yawOffset;
      const orientation = this.sideOrientation(yaw, side, roll);
      if (owned) {
        rig.posePanic(spot, yaw, tPose, panicCurve('stretchCompanion', tPose), 0, step,
          { companion: true, baseScale: SHOT2.heroScale * displayScale, orientation });
      } else {
        // 特特's menu rig: restore exact original scare lean (no high-freq jitter).
        group.position.copy(spot);
        group.quaternion.copy(orientation);
        group.userData.openingCompanionScare = 0.74 * clamp01(panicCurve('lean', tPose));
        group.userData.openingCompanionHead = { yaw: panicCurve('headTurnCompanion', tPose), roll: 0, axis: LENS_AXIS };
        rig.poseThrowLoop(0, actor.phase, 0, 0);
        (rig as unknown as { syncPresentation?: (dt: number) => void }).syncPresentation?.(step);
      }
      // Through the carry and the peek, re-solve the feet from this rig's own eye offset
      // (its pose changes as it is flung), so the eyes land on their mark.
      if (!companion.aimed && perf >= PANIC.crash) {
        group.updateWorldMatrix(true, true);
        const eyes = group.worldToLocal(this.companionFocus(companion, new Vector3())).multiply(group.scale);
        this.aimCompanion(companion, eyes);
        // The off-frame start, from the same offset, until it is flung.
        if (this.closeLens && t < OPENING_PANIC.fling.start) this.hideCompanion(companion, this.closeLens, eyes);
        // Locked once both springs have settled.
        if (perf >= PANIC.comic) companion.aimed = true;
      }
    }
  }

  /**
   * Round 3 (user: 不要露出悬空身体): from its peek on, a side actor rides with the lens. Its pose
   * is solved against the settled pull-back `closeLens`, then moved by this frame's lens offset
   * (the look-around sweeps, the escape's follow pan), so no camera move ever turns more of its
   * body into the frame. The impact jolts are left out: they shake the whole picture.
   */
  private attachCompanions(perf: number): void {
    const base = this.closeLens;
    if (!base) return;
    // 第六轮：冲镜开始时把两人钉在当时的镜头位置（世界里），镜头再从他们中间冲过去、把他们推出画面。
    if (perf < PANIC.companionBolt) { this.rushFromQ.copy(this.lensRest); this.rushFromP.copy(this.lensRestPosition); }
    const restQ = perf < PANIC.companionBolt ? this.lensRest : this.rushFromQ;
    const restP = perf < PANIC.companionBolt ? this.lensRestPosition : this.rushFromP;
    const turn = this.attachTurn.copy(base.quaternion).invert().premultiply(restQ);
    for (const companion of this.companions) {
      const group = companion.rig.group;
      if (!group.visible || companion.gone) continue;
      // Still standing in its slot for the wide and the crash.
      if (perf - companion.lag < OPENING_PANIC.fling.start - 0.02) continue;
      group.position.sub(base.position).applyQuaternion(turn).add(restP);
      group.quaternion.premultiply(turn);
      group.updateWorldMatrix(true, true);
    }
  }

  private releaseCompanions(): void {
    this.signalRig?.dispose();
    this.signalRig = null;
    this.introCards?.dispose();
    this.introCards = null;
    this.panicFx?.dispose();
    this.panicFx = null;
    this.squash.dispose();
    this.restoreCompanionBends();
    for (const item of this.companions) {
      const { actor, rig, owned, parent, position, rotation, scale } = item;
      item.framePose.dispose();
      rig.cancelOpening();
      rig.setFaceShock(0);
      if (owned) { rig.group.removeFromParent(); rig.dispose(); continue; }
      parent.attach(rig.group);
      rig.group.position.copy(position);
      rig.group.rotation.copy(rotation);
      rig.group.scale.copy(scale);
      rig.group.visible = true;
      delete rig.group.userData.openingCompanion;
      delete rig.group.userData.openingCompanionRunning;
      delete rig.group.userData.openingCompanionTime;
      delete rig.group.userData.openingCompanionScare;
      delete rig.group.userData.openingCompanionHead;
      actor.wheel.restore(); actor.gaze.reset(0);
    }
    this.companions.length = 0;
  }

  // ------------------------------------------------------------------ glass bay and hand-off

  private applyWindow(
    camera: PerspectiveCamera,
    playerPosition: Vector3,
    host: GameApp,
    dt: number,
  ): void {
    camera.position.copy(this.windowPosition);
    camera.lookAt(this.windowLook);
    camera.fov = OPENING_CAMERA.windowFieldOfView;
    camera.updateProjectionMatrix();
    updateCurve(this.windowAnchor, this.windowForward);
    host.screenprint.setFocus(null);

    const sample = this.face.clone();
    const visible = this.headVisible(host, camera);
    this.windowActorVisible = visible;
    this.windowEverVisible ||= visible;
    const viewX = (sample.project(camera).x + 1) / 2;
    if (visible && this.time - this.windowEnteredAt > 0.05) {
      this.windowVisibleTime += dt;
    }
    const passTime =
      (2 * OPENING_CAMERA.windowDistance * Math.tan((OPENING_CAMERA.windowFieldOfView * Math.PI) / 360) *
        camera.aspect) /
      Math.max(1, OPENING.cartoonBurstSpeed);
    const appearance = Math.min(OPENING_CAMERA.appearanceHold, WINDOW_APPEARANCE_HOLD, passTime * 0.7);
    const ready =
      visible &&
      this.windowVisibleTime >= appearance &&
      viewX >= OPENING_CAMERA.approachScreenThreshold;
    // A timer must never skip this shot before the lead really appears through
    // the glass. The forward bay changes the framing, never route time/speed.
    const corridorReady = host.route.distance > 0.5 && host.chaser.distance > 0;
    const expired = corridorReady && visible && this.windowVisibleTime >= appearance &&
      this.time - this.windowEnteredAt >= WINDOW_EMPTY_HOLD_LIMIT;
    if (ready || expired) {
      this.phase = 'approach';
      this.approachStartedAt = this.time;
      this.stageTime = 0;
      this.applyApproach(camera, playerPosition, host);
    }
  }

  private applyApproach(
    camera: PerspectiveCamera,
    playerPosition: Vector3,
    host: GameApp,
  ): void {
    const progress = clamp01(
      (this.time - this.approachStartedAt) / Math.max(0.05, OPENING_CAMERA.approachDuration),
    );
    const blend = approachEase(progress);
    const follow = host.runCamera.followPose(host.runner);
    camera.position.lerpVectors(this.windowPosition, follow.position, blend);
    const look = this.windowLook.clone().lerp(follow.look, blend);
    camera.lookAt(look);
    camera.fov =
      OPENING_CAMERA.windowFieldOfView +
      (host.runCamera.gameplayFov - OPENING_CAMERA.windowFieldOfView) * blend;
    camera.updateProjectionMatrix();
    const anchor = this.windowAnchor.clone().lerp(playerPosition, blend);
    const forward = this.windowForward.clone().lerp(
      toThree(host.route.heading(host.route.distance)).setY(0).normalize(),
      blend,
    );
    updateCurve(anchor, forward.lengthSq() > 1e-6 ? forward.normalize() : this.windowForward);
    host.screenprint.setFocus(null);
  }

  private visibleInCamera(camera: PerspectiveCamera, point: Vector3): boolean {
    camera.updateMatrixWorld();
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (forward.dot(point.clone().sub(camera.position)) <= 0) return false;
    const ndc = point.clone().project(camera);
    return ndc.z <= 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
  }

  private opaque(material: Material): boolean {
    return material.visible && !material.transparent && material.opacity>=.98 && !/glass/i.test(material.name);
  }

  private collectOccluders(host: GameApp): void {
    if(this.occluders.length)return;
    for(const root of host.scene.children) {
      if(!/^(hall-|corridor-)/.test(root.name))continue;
      // Exterior isolation changes vertices only in the shader. Restrict the
      // hall to its real interior, excluding separately attached city kits.
      const interior=root.name==='hall-NativeHallMobile'?root.children.find(c=>c.name==='NativeHallMobile')??root:root;
      interior.updateWorldMatrix(true,true);
      interior.traverseVisible(object=>{
        if(!(object instanceof Mesh)||(object as Mesh & {isSkinnedMesh?:boolean}).isSkinnedMesh)return;
        const materials=Array.isArray(object.material)?object.material:[object.material];
        if(materials.some(material=>this.opaque(material)))this.occluders.push(object);
      });
    }
  }

  private curvePoint(point: Vector3,inverse=false): Vector3 {
    const ahead=point.clone().sub(curveUniforms.origin.value).dot(curveUniforms.forward.value);
    const distance=Math.max(0,ahead-curveUniforms.start.value);
    return point.clone().addScaledVector(UP,(inverse?1:-1)*distance*distance*curveUniforms.curvature.value);
  }

  private unobstructed(camera: PerspectiveCamera,point: Vector3): boolean {
    const rendered=this.curvePoint(point);
    if(!this.visibleInCamera(camera,rendered))return false;
    const cameraDrop=this.curvePoint(camera.position).y-camera.position.y;
    const targetDrop=rendered.y-point.y;
    const segments=Math.max(Math.abs(cameraDrop),Math.abs(targetDrop))>.005?8:1;
    let from=this.curvePoint(camera.position,true);
    for(let i=1;i<=segments;i++) {
      // Invert the same global bend along the screen ray. Its inverse is a
      // curved line in the original CPU mesh space, sampled in short spans.
      const to=this.curvePoint(camera.position.clone().lerp(rendered,i/segments),true);
      const direction=to.clone().sub(from),length=direction.length();
      this.visibilityRay.set(from,direction.normalize());
      this.visibilityRay.near=.005;
      this.visibilityRay.far=Math.max(.005,length-(i===segments?.08:0));
      const hits=this.visibilityRay.intersectObjects(this.occluders,false);
      if(hits.some(hit=>{
        const mesh=hit.object as Mesh;
        for(let parent: Object3D|null=mesh;parent;parent=parent.parent)if(!parent.visible)return false;
        const material=Array.isArray(mesh.material)?mesh.material[hit.face?.materialIndex??0]:mesh.material;
        return material&&this.opaque(material);
      }))return false;
      from=to;
    }
    return true;
  }

  private headVisible(host: GameApp,camera: PerspectiveCamera): boolean {
    this.collectOccluders(host);
    const right=new Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const probes=[this.face.clone().addScaledVector(UP,.12),this.face.clone().addScaledVector(right,.14),this.face.clone().addScaledVector(right,-.14)];
    return probes.some(point=>this.unobstructed(camera,point));
  }

  /**
   * `PresidentRouteWorld.LateUpdate` chase spring: 26 m behind at the start of
   * shot 2, closing to `chaserGap` by the run beat, at 1.15× the current
   * gameplay speed, never closer than 4 m.
   */
  private updateChaser(
    host: GameApp,
    perf: number,
    travelled: number,
    dt: number,
  ): void {
    const runStart = OPENING_PERFORMANCE.runAt;
    const progress = clamp01(perf / Math.max(0.01, runStart));
    const gap = 26 + (ROUTE.chaserGap - 26) * progress;
    const distance = -host.route.openingLength + travelled;
    host.chaser.group.visible = true;
    host.chaser.update(host.route, distance, gap, host.session.speed, dt, false);
    // Keep the placeholder cube out of the hall shots (it trails behind the lens there).
    if (this.phase === 'launch') {
      const camera = host.camera;
      const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const ahead = host.chaser.group.getWorldPosition(new Vector3()).sub(camera.position).dot(forward);
      if (ahead < 8) host.chaser.group.visible = false;
    }
  }

  private finish(host: GameApp): void {
    host.screenprint.panelSlide.clear();
    host.screenprint.setPoster(0);
    this.active = false;
    host.screenprint.setCameraMotion(0,true);
    host.screenprint.setComic(0);
    host.screenprint.setLens(0);
    host.screenprint.setMotionCap();
    this.releaseCompanions();
    host.enterFollowing();
  }
}

/** Horizontal displacement since the last frame (chase direction). */
function heroPositionFrom(now: Vector3, before: Vector3): Vector3 {
  return now.clone().sub(before).setY(0);
}

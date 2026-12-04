import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { MENU_SELECTION, NATIVE_MENU } from '../config/menu';
import { adjustLobbyCamera } from '../config/lobby-wheel';
import { CAMERA, PLAYER, ROUTE } from '../config/rules';
import { isMobileBrowser, runView, type RunViewSpec } from '../config/run-view';
import { LANE_CAMERA, stepLaneCamera } from '../config/lane-camera';
import type { Runner } from './runner';
import type { RouteWorld } from './route';
import { shortestAngle, toThree } from '../render/coords';

const UP = new Vector3(0, 1, 0);

type MenuCameraMode = 'lobby' | 'select';

interface MenuShot {
  position: Vector3;
  look: Vector3;
  fov: number;
  roll: number;
}

/**
 * Camera rig with two personalities:
 *  - gameplay: the original CameraFollow corridor chase rules;
 *  - menu: the exact NativeCorner staging, plus hero close-ups the camera
 *    finds after the lobby. Actor placements never move.
 *
 * The camera flight is a quadratic arc with a launch-first time curve: a short
 * wind-up, a hard acceleration away from the lobby, then a long deceleration
 * into rest. The pose clock uses a different warp and reaches its held frame
 * before the camera does, so the lens stops a beat after the character.
 */
export class RunCamera {
  private readonly mobileView = isMobileBrowser();
  private get gameplayView(): RunViewSpec { return runView(this.mobileView); }
  get gameplayFov(): number { return this.gameplayView.fov; }
  private runYaw = 0;
  private smoothedLane = 0;
  private laneVelocity = 0;
  private groundY = 0;
  private actionHeight = 0;
  private jumpLookLift = 0;
  private landingElapsed = 1;
  private actionWasAirborne = false;
  private reducedMotion = false;

  private menuMode: MenuCameraMode = 'lobby';
  private selectedIndex = 0;
  private selectEntered = false;
  private flightActive = false;
  private flightElapsed = 0;
  private flightDuration: number = MENU_SELECTION.duration;
  private currentRoll = 0;
  private flightFromRoll = 0;
  private flightFromFov: number = MENU_SELECTION.fov;
  private flightTargetFov: number = MENU_SELECTION.fov;
  private flightTargetRoll = 0;
  /** Title-page attract camera: a slow drift that keeps the lobby alive. */
  private attract = false;
  private attractTime = 0;
  /** Freeze beat: a short physical jolt of the lens, never a screen flash. */
  private punchTime = 1;
  private punchStrength = 0;
  private slamTime = 1;
  private slamStrength = 0;
  private nearMissTime = 1;
  private nearMissStrength = 0;
  private nearMissSide = 0;
  private readonly flightFromPosition = new Vector3();
  private readonly flightFromLook = new Vector3();
  private readonly flightControl = new Vector3();
  private readonly flightTargetPosition = new Vector3();
  private readonly flightTargetLook = new Vector3();
  /** Actor-to-actor switches orbit `flightPivot` (polar lerp) instead of the Bezier. */
  private flightOrbit = false;
  private readonly flightPivot = new Vector3();
  private flightFromAngle = 0;
  private flightAngleDelta = 0;
  private flightFromRadius = 0;
  private flightTargetRadius = 0;
  private readonly menuLook = new Vector3();
  private readonly scratchForward = new Vector3();
  private readonly scratchAim = new Vector3();
  private readonly scratchBase = new Vector3();
  private readonly scratchRight = new Vector3();
  private readonly rageHandTarget = new Vector3();
  private ragePassSide = 0;

  private readonly lookMatrix = new Matrix4();
  private readonly lobbyPosition = new Vector3(
    NATIVE_MENU.cameraPosition.x,
    NATIVE_MENU.cameraPosition.y,
    NATIVE_MENU.cameraPosition.z,
  );
  private readonly lobbyCenter = new Vector3();
  private readonly lobbyQuaternion = new Quaternion();
  private readonly baseFacing = new Vector3(
    -NATIVE_MENU.cameraForward.x,
    -NATIVE_MENU.cameraForward.y,
    -NATIVE_MENU.cameraForward.z,
  ).normalize();

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly route: RouteWorld,
  ) {}

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.punchTime = 1;
      this.punchStrength = 0;
      this.slamTime = 1;
      this.slamStrength = 0;
      this.nearMissTime = 1;
      this.nearMissStrength = 0;
      this.speedIntensitySmoothed = 0;
      this.speedRumbleTime = 0;
      if (this.flightActive) this.finishFlight();
    }
  }

  /** Title page loop: a slow, optional drift over the live lobby pose. */
  setAttract(enabled: boolean): void {
    this.attract = enabled;
    if (enabled) this.attractTime = 0;
  }

  /**
   * Physical camera feedback for the freeze beat: a decaying lateral jolt and
   * a hair of roll, sized to read on a phone but never enough to break framing.
   */
  punch(strength = 1): void {
    if (this.reducedMotion) return;
    this.punchTime = 0;
    this.punchStrength = Math.max(this.punchStrength, strength);
  }

  /** 空中急坠翻滚触地时的垂向微震屏：干脆下沉再迅速回弹，不晃偏跑道视线。 */
  slamPunch(strength = 1): void {
    if (this.reducedMotion) return;
    this.slamTime = 0;
    this.slamStrength = Math.max(this.slamStrength, strength);
  }

  /** 极限闪避擦肩瞬间：极轻盈的方向微倾与前冲律动，增强擦身爽感且不偏离跑道视界。 */
  nearMissKick(side: number, strength = 1): void {
    if (this.reducedMotion) return;
    this.nearMissTime = 0;
    this.nearMissStrength = Math.max(this.nearMissStrength, strength);
    this.nearMissSide = side;
  }

  get menuSelectionIndex(): number {
    return this.menuMode === 'select' ? this.selectedIndex : -1;
  }

  /** Linear progress of the current menu flight (0..1). */
  get selectionTime(): number {
    if (!this.flightActive) return this.menuMode === 'select' ? 1 : 0;
    return Math.min(1, this.flightElapsed / Math.max(0.001, this.flightDuration));
  }

  /**
   * Spatial ease actually used for the camera. The first slice is a wind-up
   * that barely moves, then the rig launches and spends the rest of the flight
   * bleeding speed. This is deliberately not an ease-out: an ease-out starts
   * at maximum velocity, which reads as a cut on a phone.
   */
  get selectionProgress(): number {
    return this.menuFlightEase(this.selectionTime);
  }

  /**
   * Pose clock. It reaches the authored held frame at `poseArrival` (86% of the
   * flight) with zero slope, then stays frozen while the camera finishes its
   * last 0.2 s of travel: the lens stops after the pose.
   */
  get selectionPoseProgress(): number {
    const travel = Math.min(1, this.selectionTime / MENU_SELECTION.poseArrival);
    return 1 - Math.pow(1 - travel, 1.7);
  }

  /** True once the pose has landed, which is before the camera settles. */
  get selectionPoseArrived(): boolean {
    return this.menuMode === 'select'
      && (!this.flightActive || this.selectionTime >= MENU_SELECTION.poseArrival - 1e-4);
  }

  get selectionFlying(): boolean {
    return this.flightActive;
  }

  get selectionArrived(): boolean {
    return this.menuMode === 'select' && !this.flightActive;
  }

  get selectionDuration(): number {
    return this.flightDuration;
  }

  // --------------------------------------------------------------- gameplay

  snap(runner: Runner): void {
    this.ragePassSide = 0;
    const view = this.gameplayView;
    this.actionHeight = 0;
    this.jumpLookLift = 0;
    this.landingElapsed = 1;
    this.actionWasAirborne = false;
    const distance = this.route.distance;
    const centre = toThree(this.route.position(distance));
    this.groundY = centre.y + runner.feetY;
    this.smoothedLane = runner.lateral * ROUTE.laneScale * LANE_CAMERA.followFraction;
    this.laneVelocity = 0;
    const heading = toThree(this.route.heading(distance - view.distance * 0.35));
    this.runYaw = Math.atan2(heading.x, heading.z);
    const forward = new Vector3(Math.sin(this.runYaw), 0, Math.cos(this.runYaw));
    const left = toThree(this.route.left);
    centre.addScaledVector(left, this.smoothedLane);
    centre.y = this.groundY;
    this.camera.position
      .copy(centre)
      .addScaledVector(forward, -view.distance)
      .addScaledVector(UP, view.height);
    this.camera.lookAt(centre.x, centre.y + view.lookHeight, centre.z);
    this.camera.fov = view.fov;
    if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.menuMode = 'lobby';
    this.selectEntered = false;
    this.flightActive = false;
    this.currentRoll = 0;
    this.punchTime = 1;
    this.punchStrength = 0;
    this.slamTime = 1;
    this.slamStrength = 0;
    this.nearMissTime = 1;
    this.nearMissStrength = 0;
    this.nearMissSide = 0;
    this.speedIntensity = 0;
    this.speedIntensitySmoothed = 0;
    this.speedRumbleTime = 0;
    this.attract = false;
  }

  /** 金玫瑰等增益拉高的视角（度）；`update` 里平滑跟随。 */
  fovBoost = 0;
  private fovBoostSmoothed = 0;
  /** 高速阶段镜头与屏幕边缘速度线共享的联动强度（0 = 巡航，1 = 满速，1.35 = 极速/金玫瑰）。 */
  speedIntensity = 0;
  private speedIntensitySmoothed = 0;
  private speedRumbleTime = 0;

  update(dt: number, runner: Runner): void {
    this.ragePassSide = 0;
    const view = this.gameplayView;
    const distance = this.route.distance;
    const centre = toThree(this.route.position(distance));
    const playerY = centre.y + runner.feetY;
    if (!runner.isAirborne) this.groundY = playerY;
    // Source CameraFollow.LateUpdate: action offsets are presentation only.
    if (this.actionWasAirborne && !runner.isAirborne) this.landingElapsed = 0;
    this.actionWasAirborne = runner.isAirborne;
    this.landingElapsed += dt;
    let lower = runner.isRolling ? -CAMERA.slideFollowDrop
      : runner.isRecovering ? -CAMERA.slideFollowDrop * runner.recoveryRemaining / Math.max(0.01, PLAYER.standUpDuration)
        : 0;
    if (this.landingElapsed < 0.24 && !runner.isRolling) {
      lower -= CAMERA.landingFollowDip * Math.sin(Math.PI * this.landingElapsed / 0.24);
    }
    this.actionHeight += (lower - this.actionHeight) * (1 - Math.exp(-dt / 0.09));
    const rawAnchorY = this.groundY + (playerY - this.groundY) * view.jumpFollowWeight + this.actionHeight;
    const maxCameraY = this.groundY + view.maxHeightAboveGround;
    const uncappedCameraY = rawAnchorY + view.height;
    const excessJumpY = Math.max(0, uncappedCameraY - maxCameraY);
    this.jumpLookLift += (excessJumpY * 0.45 - this.jumpLookLift) * (1 - Math.exp(-dt / 0.08));

    const targetLane = runner.lateral * ROUTE.laneScale * LANE_CAMERA.followFraction;
    const lane = stepLaneCamera(this.smoothedLane, this.laneVelocity, targetLane, dt);
    this.smoothedLane = lane.position;
    this.laneVelocity = lane.velocity;
    const left = toThree(this.route.left);
    centre.addScaledVector(left, this.smoothedLane);
    centre.y = rawAnchorY;

    const heading = toThree(this.route.heading(distance - view.distance * 0.35));
    const targetYaw = Math.atan2(heading.x, heading.z);
    this.runYaw +=
      shortestAngle(this.runYaw, targetYaw) *
      (1 - Math.exp(-dt / Math.max(0.01, CAMERA.turnResponse)));
    const forward = new Vector3(Math.sin(this.runYaw), 0, Math.cos(this.runYaw));

    const speedRate = this.speedIntensity > this.speedIntensitySmoothed ? 2.6 : 4.4;
    this.speedIntensitySmoothed += (this.speedIntensity - this.speedIntensitySmoothed) * (1 - Math.exp(-dt * speedRate));
    if (this.speedIntensity <= 0 && this.speedIntensitySmoothed < 0.002) this.speedIntensitySmoothed = 0;
    const speedActive = !this.reducedMotion && this.speedIntensitySmoothed > 0;
    const speedLinear = speedActive ? Math.min(1, this.speedIntensitySmoothed) : 0;
    const speedOver = speedActive ? Math.max(0, this.speedIntensitySmoothed - 1) : 0;
    const speedPull = 0.24 * speedLinear + 0.12 * speedOver;
    const speedDip = 0.06 * speedLinear;
    const speedLookAhead = 0.35 * speedLinear;

    const desired = centre
      .clone()
      .addScaledVector(left, CAMERA.offset[0])
      .addScaledVector(forward, -(view.distance - speedPull))
      .addScaledVector(UP, view.height - speedDip);
    const targetY = Math.min(desired.y, maxCameraY);
    const ySmooth = runner.isAirborne && targetY > this.camera.position.y
      ? view.jumpRiseSmooth
      : CAMERA.smooth;
    desired.y = Math.min(
      maxCameraY,
      this.camera.position.y + (targetY - this.camera.position.y) * (1 - Math.pow(1 - ySmooth, dt * 60)),
    );

    this.camera.position.copy(desired);
    // Source FollowStableRun derives aim from the smoothed position as well.
    // This keeps landing/slide follow from adding an unapproved pitch jerk.
    const look = desired.clone()
      .addScaledVector(left, -CAMERA.offset[0])
      .addScaledVector(forward, view.distance + speedLookAhead)
      .addScaledVector(UP, view.lookHeight - view.height + this.jumpLookLift);
    this.camera.lookAt(look);
    this.fovBoostSmoothed += (this.fovBoost - this.fovBoostSmoothed) * (1 - Math.exp(-dt * 3.2));
    if (Math.abs(this.fovBoost - this.fovBoostSmoothed) < .01) this.fovBoostSmoothed = this.fovBoost;
    const speedFov = speedLinear * 2.0;
    const fov = view.fov + Math.min(16.0, this.fovBoostSmoothed + speedFov);
    const hadViewOffset = Boolean(this.camera.view?.enabled);
    if (hadViewOffset) this.camera.clearViewOffset();
    if (this.camera.fov !== fov || hadViewOffset) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.applyPunch(dt);
  }

  /**
   * Gameplay chase pose for the current runner, without mutating the camera.
   * `OpeningCameraSequence` blends into exactly this framing at the corridor.
   */
  followPose(runner: Runner): { position: Vector3; look: Vector3 } {
    const view = this.gameplayView;
    const distance = this.route.distance;
    const centre = toThree(this.route.position(distance));
    const groundY = centre.y;
    centre.y += runner.feetY;
    const heading = toThree(this.route.heading(distance - view.distance * 0.35));
    const forward = new Vector3(heading.x, 0, heading.z).normalize();
    const left = toThree(this.route.left);
    centre.addScaledVector(left, runner.lateral * ROUTE.laneScale * LANE_CAMERA.followFraction);
    const position = centre
      .clone()
      .addScaledVector(left, CAMERA.offset[0])
      .addScaledVector(forward, -view.distance)
      .addScaledVector(UP, view.height);
    position.y = Math.min(position.y, groundY + view.maxHeightAboveGround);
    const look = new Vector3(centre.x, centre.y + view.lookHeight, centre.z);
    return { position, look };
  }

  /** Orbit from Nannan's center-right up to her front-right-angled overhead perch with Dutch tilt & fisheye tension. */
  applyRageOverride(
    runner: Runner,
    route: RouteWorld,
    progress: number,
    rawDt: number,
    exiting = false,
    zoomSurge = 0,
  ): { target: Vector3; worldWidth: number } {
    const t = Math.max(0, Math.min(1, progress));
    const follow = this.followPose(runner);
    const center = toThree(route.position(route.distance));
    const forward = toThree(route.forward).setY(0).normalize();
    const left = toThree(route.left).setY(0).normalize();
    const lateral = runner.lateral * ROUTE.laneScale;

    const offset = this.scratchBase.copy(follow.position).sub(center);
    const startAlong = offset.dot(forward);
    const startAcross = offset.dot(left);
    const startHeight = follow.position.y - center.y;

    // EXACT unified landscape camera pose & 3D hand staging across ALL aspect ratios.
    // Portrait keeps the 100% identical 3D camera position, diagonal corridor angle, 3/4 view on
    // Nannan, and 3D hand/forearm geometry as landscape, simply widening vertical FOV (pure pinhole
    // zoom-out) with a 2D film-gate shift so the exact same composition fits cleanly inside portrait.
    const REF_ASPECT = 16 / 9;
    const aspect = Math.max(0.35, this.camera.aspect);
    const baseTargetFov = 72 + zoomSurge * 6.5;
    const refHalfH = Math.tan((baseTargetFov * Math.PI) / 360);
    const refHalfW = refHalfH * Math.max(aspect, REF_ASPECT);
    const narrow = Math.max(0, Math.min(1, (1.15 - aspect) / (1.15 - 0.46)));
    const targetFov = aspect < 1.15
      ? Math.min(122, (2 * Math.atan((refHalfW * 0.59) / Math.max(0.38, aspect)) * 180) / Math.PI)
      : baseTargetFov;

    const desiredLeftOffset = 1.62;
    const endAlong = 1.28;
    const endAcross = Math.max(-2.62, Math.min(2.62, lateral + desiredLeftOffset));
    const endHeight = runner.feetY + 3.16;

    const actualLeftOffset = endAcross - lateral;
    const wallPanCompensation = Math.max(0, desiredLeftOffset - actualLeftOffset);
    const aimAlongEnd = -1.38;
    const aimAcrossEnd = endAcross - 0.72 + wallPanCompensation * 0.74;
    const aimYEnd = runner.feetY + 0.16;

    // Enter (Option 1A): climb closely along Nannan's center-right (-left) and sweep smoothly
    // overhead to her front-overhead perch. Exit (Option 10B): crisp direct short-arc pull-back.
    const alongT = exiting ? t : Math.pow(t, 0.72);
    const lateralArc = exiting
      ? Math.sin(t * Math.PI) * 0.65
      : -Math.sin(t * Math.PI) * (1 - 0.35 * t) * 1.32;
    const climbArc = Math.sin(t * Math.PI) * (exiting ? 0.28 : 0.42);
    const along = startAlong + (endAlong - startAlong) * alongT;
    const across = Math.max(-2.62, Math.min(2.62, startAcross + (endAcross - startAcross) * t + lateralArc));
    const height = startHeight + (endHeight - startHeight) * (exiting ? t : Math.pow(t, 0.78)) + climbArc;

    const sample = route.sample(route.distance + along);
    const lensCenter = toThree(sample.position);
    const lensLeft = this.scratchRight.crossVectors(UP, toThree(sample.forward)).normalize();
    this.camera.position.copy(lensCenter).addScaledVector(lensLeft, across);
    this.camera.position.y += height;

    const endAim = this.scratchAim
      .copy(center)
      .addScaledVector(forward, aimAlongEnd)
      .addScaledVector(left, aimAcrossEnd);
    endAim.y += aimYEnd;

    const midAim = this.scratchBase
      .copy(center)
      .addScaledVector(left, lateral);
    midAim.y += runner.feetY + 0.82;
    const omt = 1 - t;
    endAim.multiplyScalar(t * t)
      .addScaledVector(midAim, 2 * omt * t)
      .addScaledVector(follow.look, omt * omt);
    this.camera.lookAt(endAim);

    // Stylish Dutch tilt leaning the floor tiles diagonally along the giant middle finger's surge.
    const dutchRoll = 0.105 * t;
    if (dutchRoll !== 0) this.camera.rotateZ(dutchRoll);

    const baseFov = this.gameplayFov + this.fovBoostSmoothed;
    this.camera.fov = baseFov + (targetFov - baseFov) * t;
    if (narrow > 0.001 && t > 0.001) {
      // Shift the 2D film gate slightly left so Landscape's [21%..73%] cluster sits centered in portrait
      // with zero 3D rotation or perspective change.
      // CRITICAL: fullWidth / fullHeight MUST equal `aspect`, because Three.js setViewOffset overwrites camera.aspect!
      const fullH = 1000;
      const fullW = fullH * aspect;
      this.camera.setViewOffset(fullW, fullH, -0.055 * fullW * narrow * t, 0, fullW, fullH);
    } else if (this.camera.view?.enabled) {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
    this.applyPunch(rawDt);

    // Place the giant fingertip at the 100% exact same 3D world point & physical scale as landscape.
    const tipDepth = 0.82;
    const tipX = refHalfW * 0.36 * tipDepth;
    const tipY = refHalfH * 0.71 * tipDepth;
    this.rageHandTarget.set(tipX, tipY, -tipDepth);
    const worldWidth = Math.hypot(tipX, tipY, tipDepth) * 0.74;
    return { target: this.camera.localToWorld(this.rageHandTarget), worldWidth };
  }

  /**
   * Source `MainMenuPresentation.FitPortraitLobby` camera: the doorway
   * position with the rotation that keeps the three-person blocking framed.
   */
  openingLobbyPose(): { position: Vector3; quaternion: Quaternion } {
    this.computeLobbyTarget();
    return { position: this.lobbyPosition.clone(), quaternion: this.lobbyQuaternion.clone() };
  }

  get yaw(): number {
    return this.runYaw;
  }

  // ------------------------------------------------------------------- menu

  showLobby(snap = false): void {
    this.menuMode = 'lobby';
    this.selectEntered = false;
    const target = this.lobbyShot();
    if (snap || this.reducedMotion) {
      this.flightActive = false;
      this.applyShot(target);
      return;
    }
    this.beginFlight(target, MENU_SELECTION.backDuration);
  }

  showSelect(index: number, snap = false): void {
    const wasSelect = this.menuMode === 'select' && this.selectEntered;
    this.menuMode = 'select';
    this.selectedIndex = Math.max(0, Math.min(NATIVE_MENU.actors.length - 1, index));
    this.selectEntered = true;
    const target = this.selectionShot(this.selectedIndex);
    if (snap || this.reducedMotion) {
      this.flightActive = false;
      this.applyShot(target);
      return;
    }
    this.beginFlight(target, wasSelect ? MENU_SELECTION.switchDuration : MENU_SELECTION.duration, wasSelect);
  }

  setSelectTarget(index: number): void {
    this.showSelect(index, false);
  }

  /** Advances the menu camera. Call once per frame in lobby/select. */
  updateMenu(dt: number): void {
    if (this.camera.view?.enabled) {
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
    }
    if (!this.flightActive) {
      // Re-apply on idle so resize/aspect changes and post-freeze framing stay
      // exact without rerunning any entrance animation.
      if (this.menuMode === 'select') this.applyShot(this.selectionShot(this.selectedIndex));
      else this.applyShot(this.lobbyShot());
      if (this.attract && this.menuMode === 'lobby' && !this.reducedMotion) {
        this.applyAttract(dt);
      }
      this.applyPunch(dt);
      return;
    }
    this.flightElapsed = Math.min(this.flightDuration, this.flightElapsed + dt);
    const time = this.flightElapsed / Math.max(0.001, this.flightDuration);
    const ease = this.menuFlightEase(time);
    const inverse = 1 - ease;
    if (this.flightOrbit) {
      // Swing round the trio: angle and radius ease together, height eases
      // with a small lift at mid-arc, so the lens travels a curve, not a chord.
      const angle = this.flightFromAngle + this.flightAngleDelta * ease;
      const chord = this.flightFromPosition.distanceTo(this.flightTargetPosition);
      const radius = this.flightFromRadius + (this.flightTargetRadius - this.flightFromRadius) * ease
        + NATIVE_MENU.switchArcOut * chord * 4 * ease * inverse;
      this.camera.position.set(
        this.flightPivot.x + Math.cos(angle) * radius,
        this.flightFromPosition.y + (this.flightTargetPosition.y - this.flightFromPosition.y) * ease
          + NATIVE_MENU.switchArcLift * 4 * ease * inverse,
        this.flightPivot.z + Math.sin(angle) * radius,
      );
    } else {
      this.camera.position
        .copy(this.flightFromPosition)
        .multiplyScalar(inverse * inverse)
        .addScaledVector(this.flightControl, 2 * inverse * ease)
        .addScaledVector(this.flightTargetPosition, ease * ease);
    }
    this.menuLook.lerpVectors(this.flightFromLook, this.flightTargetLook, ease);
    this.currentRoll = this.flightFromRoll + (this.flightTargetRoll - this.flightFromRoll) * ease;
    this.camera.lookAt(this.menuLook);
    if (Math.abs(this.currentRoll) > 1e-6) this.camera.rotateZ(this.currentRoll);
    this.camera.fov = this.flightFromFov + (this.flightTargetFov - this.flightFromFov) * ease;
    this.camera.updateProjectionMatrix();
    if (time >= 1) this.finishFlight();
    this.applyPunch(dt);
  }

  /**
   * Attract loop for the loading-complete title page. The live lobby acts as
   * the stage; the lens sways, breathes and slowly dollies so the blurred
   * silhouettes behind the wordmark keep moving. A full cycle is 20–40 s, slow
   * enough to read as a camera breathing, never as handheld shake.
   */
  private applyAttract(dt: number): void {
    this.attractTime += dt;
    const time = this.attractTime;
    this.camera.getWorldDirection(this.scratchForward);
    this.scratchRight.crossVectors(this.scratchForward, UP).normalize();
    const sway = Math.sin(time * 0.16) * 0.20 + Math.sin(time * 0.31 + 1.2) * 0.06;
    const breath = Math.sin(time * 0.11 + 0.7) * 0.05;
    const dolly = Math.sin(time * 0.09 + 2.1) * 0.30;
    this.camera.position.addScaledVector(this.scratchRight, sway);
    this.camera.position.y += breath;
    this.camera.position.addScaledVector(this.scratchForward, dolly);
    this.menuLook
      .copy(this.lobbyCenter)
      .addScaledVector(this.scratchRight, sway * 0.24)
      .addScaledVector(UP, breath * 0.3);
    this.camera.lookAt(this.menuLook);
    if (Math.abs(this.punchStrength) < 1e-4) {
      this.camera.rotateZ(Math.sin(time * 0.093) * 0.0036);
    }
  }

  /** Applies and decays the freeze jolt on top of the freshly solved pose. */
  private applyPunch(dt: number): void {
    if (!this.reducedMotion && this.speedIntensitySmoothed > 0.65) {
      this.speedRumbleTime += dt;
      const rumble = Math.min(1, (this.speedIntensitySmoothed - 0.65) / 0.7);
      this.camera.getWorldDirection(this.scratchForward);
      this.scratchRight.crossVectors(this.scratchForward, UP).normalize();
      this.camera.position.addScaledVector(this.scratchRight, Math.sin(this.speedRumbleTime * 31) * 0.0042 * rumble);
      this.camera.position.y += Math.cos(this.speedRumbleTime * 27) * 0.0036 * rumble;
      this.camera.rotateZ(Math.sin(this.speedRumbleTime * 23) * 0.0011 * rumble);
    }
    if (this.nearMissStrength > 0 && this.nearMissTime < 0.22) {
      this.nearMissTime += dt;
      if (this.nearMissTime >= 0.22) {
        this.nearMissStrength = 0;
      } else {
        const u = this.nearMissTime / 0.22;
        const wave = Math.sin(u * Math.PI) * Math.pow(1 - u, 1.45) * this.nearMissStrength;
        if (this.nearMissSide !== 0) {
          this.camera.rotateZ(-this.nearMissSide * wave * 0.014);
        } else {
          this.camera.rotateX(wave * 0.008);
        }
      }
    }
    if (this.slamStrength > 0 && this.slamTime < 0.24) {
      this.slamTime += dt;
      if (this.slamTime >= 0.24) {
        this.slamStrength = 0;
      } else {
        const u = this.slamTime / 0.24;
        const thump = Math.sin(u * Math.PI) * Math.pow(1 - u, 1.6) * this.slamStrength;
        this.camera.position.y -= thump * 0.16;
        this.camera.rotateX(-thump * 0.012);
      }
    }
    if (this.punchStrength <= 0 || this.punchTime >= 0.46) return;
    this.punchTime += dt;
    if (this.punchTime >= 0.46) {
      this.punchStrength = 0;
      return;
    }
    const decay = Math.pow(1 - this.punchTime / 0.46, 2) * this.punchStrength;
    this.camera.getWorldDirection(this.scratchForward);
    this.scratchRight.crossVectors(this.scratchForward, UP).normalize();
    const side = Math.sin(this.punchTime * 58) * 0.021 * decay;
    const rise = Math.cos(this.punchTime * 47) * 0.014 * decay;
    this.camera.position.addScaledVector(this.scratchRight, side);
    this.camera.position.y += rise;
    this.camera.rotateZ(Math.sin(this.punchTime * 51) * 0.0065 * decay);
  }

  /** Camera distance to the selected aim point, used as the DOF focus hint. */
  selectedFocus(index = this.selectedIndex): Vector3 {
    return this.selectionShot(index).look.clone();
  }

  private finishFlight(): void {
    if (this.flightActive) {
      this.camera.position.copy(this.flightTargetPosition);
      this.menuLook.copy(this.flightTargetLook);
      this.currentRoll = this.flightTargetRoll;
      this.camera.lookAt(this.menuLook);
      if (Math.abs(this.currentRoll) > 1e-6) this.camera.rotateZ(this.currentRoll);
      this.camera.fov = this.flightTargetFov;
      this.camera.updateProjectionMatrix();
    }
    this.flightActive = false;
    this.flightElapsed = this.flightDuration;
  }

  /**
   * Two-piece flight clock: a slow wind-up that covers almost no ground, then
   * a launch into a cubic deceleration. The velocity jump at the seam is
   * intentional; it is what makes the move read as a physical launch rather
   * than a teleport or a generic ease-out.
   */
  private menuFlightEase(time: number): number {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    const launch = MENU_SELECTION.launchFraction;
    const initial = MENU_SELECTION.launchDistance;
    if (time < launch) {
      const windup = time / launch;
      return initial * windup * windup;
    }
    const rest = (time - launch) / (1 - launch);
    return initial + (1 - initial) * (1 - Math.pow(1 - rest, 3));
  }

  private beginFlight(target: MenuShot, duration: number, orbit = false): void {
    this.flightOrbit = orbit;
    if (orbit) {
      // Pivot: the triangle's centroid, pushed back along the lobby lens axis.
      this.computeLobbyTarget();
      this.flightPivot.set(0, 0, 0);
      for (const actor of NATIVE_MENU.actors) {
        this.flightPivot.x += actor.position.x / NATIVE_MENU.actors.length;
        this.flightPivot.z += actor.position.z / NATIVE_MENU.actors.length;
      }
      this.scratchForward.copy(this.lobbyCenter).sub(this.lobbyPosition).setY(0).normalize();
      this.flightPivot.addScaledVector(this.scratchForward, NATIVE_MENU.switchPivotBehind);
      const fromX = this.camera.position.x - this.flightPivot.x;
      const fromZ = this.camera.position.z - this.flightPivot.z;
      const toX = target.position.x - this.flightPivot.x;
      const toZ = target.position.z - this.flightPivot.z;
      this.flightFromAngle = Math.atan2(fromZ, fromX);
      const toAngle = Math.atan2(toZ, toX);
      this.flightAngleDelta = Math.atan2(Math.sin(toAngle - this.flightFromAngle), Math.cos(toAngle - this.flightFromAngle));
      this.flightFromRadius = Math.hypot(fromX, fromZ);
      this.flightTargetRadius = Math.hypot(toX, toZ);
    }
    this.flightFromPosition.copy(this.camera.position);
    this.camera.getWorldDirection(this.scratchForward);
    this.flightFromLook.copy(this.camera.position).addScaledVector(this.scratchForward, 4.2);
    this.flightTargetPosition.copy(target.position);
    this.flightTargetLook.copy(target.look);
    this.flightTargetFov = target.fov;
    this.flightTargetRoll = target.roll;
    this.flightFromRoll = this.currentRoll;
    this.flightFromFov = this.camera.fov;
    this.flightDuration = Math.max(0.08, duration);
    this.flightElapsed = 0;

    this.flightControl
      .copy(this.flightFromPosition)
      .add(this.flightTargetPosition)
      .multiplyScalar(0.5);
    const dx = this.flightTargetPosition.x - this.flightFromPosition.x;
    const dz = this.flightTargetPosition.z - this.flightFromPosition.z;
    const length = Math.hypot(dx, dz);
    if (length > 0.001) {
      // Swing slightly outside the straight line, like a camera operator
      // leading the subject with the outside shoulder.
      this.flightControl.x += (dz / length) * Math.min(0.42, length * 0.16);
      this.flightControl.z += (-dx / length) * Math.min(0.42, length * 0.16);
    }
    this.flightControl.y += Math.min(0.24, 0.06 + length * 0.025);
    this.flightActive = true;
  }

  private applyShot(shot: MenuShot): void {
    this.camera.position.copy(shot.position);
    this.camera.lookAt(shot.look);
    this.currentRoll = shot.roll;
    if (Math.abs(shot.roll) > 1e-6) this.camera.rotateZ(shot.roll);
    if (this.camera.fov !== shot.fov) {
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private lobbyShot(): MenuShot {
    this.computeLobbyTarget();
    return {
      position: this.lobbyPosition.clone(),
      look: this.lobbyCenter.clone(),
      fov: this.computeLobbyFov(),
      roll: 0,
    };
  }

  private selectionShot(index: number): MenuShot {
    const placement = NATIVE_MENU.actors[index] ?? NATIVE_MENU.actors[0];
    const shot = MENU_SELECTION.shots[index] ?? MENU_SELECTION.shots[0];
    // Aim at the centre of gravity, not the head. `aimHeight` is a fraction of
    // the 1.75 m display actor, giving the requested full-body portrait with
    // the body mass in the middle of a 430 x 932 frame.
    const aimHeight = shot.aimHeight * NATIVE_MENU.actorScale;
    this.scratchAim.set(
      placement.position.x,
      placement.position.y + aimHeight + shot.aimLift,
      placement.position.z,
    );
    this.scratchBase.set(this.baseFacing.x, 0, this.baseFacing.z);
    if (this.scratchBase.lengthSq() < 1e-6) this.scratchBase.set(-1, 0, 0);
    this.scratchBase.normalize();
    if (shot.yawDeg) this.scratchBase.applyAxisAngle(UP, (shot.yawDeg * Math.PI) / 180);
    this.scratchRight.set(this.scratchBase.z, 0, -this.scratchBase.x);
    const position = this.scratchAim.clone()
      .addScaledVector(this.scratchBase, shot.distance)
      .addScaledVector(this.scratchRight, shot.side)
      .addScaledVector(UP, shot.lift);
    return {
      position,
      look: this.scratchAim.clone(),
      fov: MENU_SELECTION.fov,
      roll: (shot.rollDeg * Math.PI) / 180,
    };
  }

  private computeLobbyTarget(): void {
    this.lobbyPosition.set(NATIVE_MENU.cameraPosition.x, NATIVE_MENU.cameraPosition.y, NATIVE_MENU.cameraPosition.z);
    const height = NATIVE_MENU.actorScale;
    this.lobbyCenter.set(0, 0, 0);
    // Frame the authored layout, not the tightened triangle: the user asked
    // for the trio to sit tighter and further left in the same lobby frame.
    for (const actor of NATIVE_MENU.actors) {
      this.lobbyCenter.x += actor.sourcePosition.x;
      this.lobbyCenter.y += actor.sourcePosition.y + height * 0.5;
      this.lobbyCenter.z += actor.sourcePosition.z;
    }
    this.lobbyCenter.multiplyScalar(1 / NATIVE_MENU.actors.length);
    this.lookMatrix.lookAt(this.lobbyPosition, this.lobbyCenter, UP);
    this.lobbyQuaternion.setFromRotationMatrix(this.lookMatrix);
    adjustLobbyCamera(this.lobbyPosition, this.lobbyCenter, this.lobbyQuaternion);
  }

  /**
   * Source FitPortraitLobby: keep the authored doorway camera, fit the full
   * silhouettes to the safe portrait rectangle and derive a vertical FOV.
   */
  private computeLobbyFov(): number {
    const aspect = Math.max(0.2, this.camera.aspect);
    const height = NATIVE_MENU.actorScale;
    const horizontal =
      Math.min(0.5 - MENU_SELECTION.safeHorizontal, MENU_SELECTION.safeHorizontalRight - 0.5) *
      2;
    const inverse = this.lobbyQuaternion.clone().invert();
    let tan = 0.1;
    const local = new Vector3();
    const point = new Vector3();
    for (const actor of NATIVE_MENU.actors) {
      const radius = height * 0.22;
      for (let k = 0; k < 8; k += 1) {
        point.set(
          actor.sourcePosition.x + ((k & 1) === 0 ? -radius : radius),
          actor.sourcePosition.y + ((k & 2) === 0 ? -0.035 : height * 1.04),
          actor.sourcePosition.z + ((k & 4) === 0 ? -radius : radius),
        );
        local.copy(point).sub(this.lobbyPosition).applyQuaternion(inverse);
        const depth = Math.max(0.1, -local.z);
        tan = Math.max(tan, Math.abs(local.x) / (aspect * horizontal * depth));
        tan = Math.max(tan, Math.abs(local.y) / (MENU_SELECTION.fitVerticalHalf * depth));
      }
    }
    return (2 * Math.atan(tan) * 180) / Math.PI;
  }
}

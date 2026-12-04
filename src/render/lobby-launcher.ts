import {
  Group, Matrix4, Object3D, Quaternion, Sprite, Vector3,
  type Texture,
} from 'three';
import { createLauncherProp, launcherAnchors } from './prop-models';
import { createHalo } from './prop-glow';
import { LOBBY_WHEEL } from '../config/lobby-wheel';

const UP = new Vector3(0, 1, 0);
const DRAW_END = 0.54;
const FIRST_SHOT = 0.76;
const BURST_SHOTS = 5;
const SHOT_INTERVAL = LOBBY_WHEEL.cycleSeconds;
const STOW_AT = FIRST_SHOT + (BURST_SHOTS - 1) * SHOT_INTERVAL + 0.28;
const END_AT = STOW_AT + 0.64;
export const LOBBY_SHELL_SECONDS = 0.57;
export const LOBBY_SHELL_GRAVITY = 12;
export const LOBBY_SHELL_SLOTS = Math.ceil(LOBBY_SHELL_SECONDS / SHOT_INTERVAL) + 1;

function smooth(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/** Fast hit, controlled return, and a smaller counter-motion before settling. */
function spring(time: number, peak: number, cross: number, rebound: number, end: number): number {
  if (time <= 0 || time >= end) return 0;
  if (time < peak) return smooth(time / peak);
  if (time < cross) return 1 - smooth((time - peak) / (cross - peak));
  if (time < rebound) return -0.36 * smooth((time - cross) / (rebound - cross));
  return -0.36 * (1 - smooth((time - rebound) / (end - rebound)));
}

/** A readable cartoon key pose with a short moving hold before release. */
function brace(time: number, peak: number, hold: number, end: number): number {
  return smooth(time / peak) * (1 - smooth((time - hold) / (end - hold)));
}

/** Two segments and a palm anchor on the displayed character's rig. */
export class LauncherArm {
  private readonly shoulder = new Vector3();
  private readonly elbow = new Vector3();
  private readonly wrist = new Vector3();
  private readonly palmOffset = new Vector3();
  private readonly wristTarget = new Vector3();
  private readonly direction = new Vector3();
  private readonly elbowDirection = new Vector3();
  private readonly elbowTarget = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly world = new Quaternion();
  private readonly parent = new Quaternion();

  constructor(
    readonly upper: Object3D,
    readonly lower: Object3D,
    readonly hand: Object3D,
    readonly palm: Object3D,
  ) {}

  static find(rig: Group, side: 'R' | 'L'): LauncherArm | null {
    const upper = rig.getObjectByName(`upper_arm${side}`);
    const lower = rig.getObjectByName(`lower_arm${side}`);
    const hand = rig.getObjectByName(`hand${side}`);
    const palm = rig.getObjectByName(`LuluGrip${side}`);
    return upper && lower && hand && palm ? new LauncherArm(upper, lower, hand, palm) : null;
  }

  /** Max stable palm reach from the shoulder, with room for a bent elbow. */
  reach(): number {
    this.upper.getWorldPosition(this.shoulder);
    this.lower.getWorldPosition(this.elbow);
    this.hand.getWorldPosition(this.wrist);
    return (this.shoulder.distanceTo(this.elbow) + this.elbow.distanceTo(this.wrist)) * 0.94;
  }

  movePalm(target: Vector3, pole: Vector3, weight: number): void {
    this.upper.getWorldPosition(this.shoulder);
    this.lower.getWorldPosition(this.elbow);
    this.hand.getWorldPosition(this.wrist);
    this.palm.getWorldPosition(this.palmOffset).sub(this.wrist);
    this.wristTarget.copy(target).sub(this.palmOffset);
    this.direction.subVectors(this.wristTarget, this.shoulder);
    const first = this.shoulder.distanceTo(this.elbow);
    const second = this.elbow.distanceTo(this.wrist);
    const distance = Math.min(first + second - 0.001, Math.max(Math.abs(first - second) + 0.001, this.direction.length()));
    if (this.direction.lengthSq() < 1e-8 || distance <= 0) return;
    this.direction.normalize();
    const along = (first * first - second * second + distance * distance) / (2 * distance);
    const offset = Math.sqrt(Math.max(0, first * first - along * along));
    this.elbowDirection.copy(pole).addScaledVector(this.direction, -pole.dot(this.direction)).normalize();
    this.elbowTarget.copy(this.shoulder).addScaledVector(this.direction, along).addScaledVector(this.elbowDirection, offset);
    this.wristTarget.copy(this.shoulder).addScaledVector(this.direction, distance);
    this.hand.getWorldQuaternion(this.world);
    this.turnBone(this.upper, this.from.subVectors(this.elbow, this.shoulder),
      this.to.subVectors(this.elbowTarget, this.shoulder), weight);
    this.lower.getWorldPosition(this.elbow);
    this.hand.getWorldPosition(this.wrist);
    this.turnBone(this.lower, this.from.subVectors(this.wrist, this.elbow),
      this.to.subVectors(this.wristTarget, this.elbow), weight);
    // Preserve the baseline palm orientation as the elbow turns. The same
    // palm offset was used to solve the wrist target above.
    this.hand.quaternion.slerp(this.hand.parent!.getWorldQuaternion(this.parent).invert().multiply(this.world), weight);
    this.hand.updateWorldMatrix(false, true);
  }

  private turnBone(bone: Object3D, from: Vector3, to: Vector3, weight: number): void {
    if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
    this.rotation.setFromUnitVectors(from.normalize(), to.normalize());
    const world = bone.getWorldQuaternion(this.parent);
    this.rotation.multiply(world);
    bone.parent!.getWorldQuaternion(this.parent).invert();
    bone.quaternion.slerp(this.parent.multiply(this.rotation), weight);
    bone.updateWorldMatrix(false, true);
  }
}

/** Lobby-only draw, support grip, fire and stow. All anchors use +Z muzzle space. */
export class LobbyLauncher {
  readonly group = new Group();
  readonly muzzle = new Vector3();
  readonly aimTarget = new Vector3();
  readonly lastLaunch = new Vector3();
  lastAimError = 0;
  supportGap = 0;
  nextDraw = Infinity;
  shots = 0;
  age = -1;
  burstShots = 0;
  lastShotAt = -Infinity;
  recoil = 0;
  readonly size: number;
  readonly shellGravity: number;
  readonly shellDrop: number;
  private readonly anchors: ReturnType<typeof launcherAnchors>;
  private readonly right: LauncherArm;
  private readonly left: LauncherArm;
  private readonly spine: Object3D | undefined;
  private readonly chest: Object3D | undefined;
  private readonly head: Object3D | undefined;
  private readonly kick: number;
  private readonly flash: Sprite;
  private readonly flashCore: Sprite;
  private readonly direction = new Vector3();
  private readonly side = new Vector3();
  private readonly vertical = new Vector3();
  private readonly rightShoulder = new Vector3();
  private readonly leftShoulder = new Vector3();
  private readonly grip = new Vector3();
  private readonly support = new Vector3();
  private readonly supportDelta = new Vector3();
  private readonly localGrip = new Vector3();
  private readonly muzzleOffset = new Vector3();
  private readonly reachDelta = new Vector3();
  private readonly rightPole = new Vector3();
  private readonly leftPole = new Vector3();
  private readonly basis = new Matrix4();
  private readonly aim = new Quaternion();
  private readonly localAxis = new Vector3();
  private readonly bodyRotation = new Quaternion();
  private readonly twist = new Quaternion();

  static create(id: string, rig: Group, target: Vector3, glowTexture: Texture, glow: number): LobbyLauncher | null {
    if (id !== 'nannan' && id !== 'lulu') return null;
    const right = LauncherArm.find(rig, 'R');
    const left = LauncherArm.find(rig, 'L');
    const anchors = launcherAnchors(id);
    const size = id === 'nannan' ? 1.24 : 1.19;
    const model = createLauncherProp(id, size);
    if (!right || !left || !anchors || !model) return null;
    return new LobbyLauncher(id, rig, right, left, model, anchors, size, target, glowTexture, glow);
  }

  private constructor(
    id: string, private readonly rig: Group, right: LauncherArm, left: LauncherArm, model: Group,
    anchors: ReturnType<typeof launcherAnchors>, size: number, target: Vector3, glowTexture: Texture, glow: number,
  ) {
    this.right = right;
    this.left = left;
    this.spine = rig.getObjectByName('spine');
    this.chest = rig.getObjectByName('chest');
    this.head = rig.getObjectByName('head');
    this.kick = id === 'lulu' ? 1.18 : 0.94;
    // These short, round hands grasp the frame above the trigger and support
    // the nearby body, keeping the receiver below the large head. The support
    // points were checked against the installed models' actual triangles.
    this.anchors = { ...anchors,
      grip: new Vector3(id === 'nannan' ? 0.128 : 0.090, id === 'nannan' ? 0.056 : 0.010, anchors.grip.z),
      support: id === 'nannan' ? new Vector3(0.105, 0.010, 0.095) : new Vector3(0.065, 0.005, 0.070),
    };
    this.size = size;
    // Use the measured hand-throw heights, with separate lanes through the
    // passage so each barrel has a clear line past the other characters.
    this.shellDrop = id === 'lulu' ? 6.81 : 6.71;
    this.shellGravity = 2 * this.shellDrop / LOBBY_SHELL_SECONDS ** 2;
    this.aimTarget.set(id === 'lulu' ? 26.3 : 24.1, 1.2, target.z - 0.634);
    this.muzzleOffset.subVectors(this.anchors.muzzle, this.anchors.grip).multiplyScalar(size);
    this.group.name = `prop-launcher-${id}`;
    this.group.add(model);
    this.flash = createHalo(glowTexture, glow, 0.57);
    this.flashCore = createHalo(glowTexture, 0xffffff, 0.29);
    for (const sprite of [this.flash, this.flashCore]) {
      sprite.position.copy(anchors.muzzle).multiplyScalar(size).addScaledVector(new Vector3(0, 0, 1), 0.04);
      this.group.add(sprite);
    }
    this.reset();
  }

  get active(): boolean { return this.age >= 0; }

  get fired(): boolean { return this.burstShots > 0; }

  get nextShotAt(): number {
    return this.burstShots < BURST_SHOTS ? FIRST_SHOT + this.burstShots * SHOT_INTERVAL : Infinity;
  }

  get weight(): number {
    return this.active ? smooth(this.age / DRAW_END) * (1 - smooth((this.age - STOW_AT) / (END_AT - STOW_AT))) : 0;
  }

  get phase(): string {
    if (!this.active) return 'waiting';
    if (this.age < DRAW_END) return 'draw';
    if (this.age < FIRST_SHOT - 0.16) return 'aim';
    if (this.age < FIRST_SHOT) return 'raise';
    return this.age < STOW_AT ? 'fire' : 'stow';
  }

  reset(nextDraw = Infinity): void {
    if (this.active) this.rig.scale.setScalar(1);
    this.age = -1;
    this.burstShots = 0;
    this.lastShotAt = -Infinity;
    this.recoil = 0;
    this.nextDraw = nextDraw;
    this.group.visible = false;
    this.flash.visible = this.flashCore.visible = false;
  }

  advance(dt: number, time: number): void {
    if (!this.active) return;
    this.age += dt;
    if (this.age >= END_AT) this.reset(time + 3.4 + Math.random() * 4.1);
  }

  get shotDue(): boolean { return this.active && this.age >= this.nextShotAt; }

  markFired(): number {
    this.lastShotAt = this.nextShotAt;
    this.burstShots += 1;
    this.shots += 1;
    this.lastLaunch.copy(this.muzzle);
    this.lastAimError = new Vector3(0, 0, 1).applyQuaternion(this.group.quaternion)
      .angleTo(new Vector3().subVectors(this.aimTarget, this.muzzle).addScaledVector(UP, this.shellDrop)) * 180 / Math.PI;
    return this.age - this.lastShotAt;
  }

  prepareBody(reducedMotion: boolean, age = this.age): void {
    if (!this.active) return;
    const timeSinceShot = age - this.lastShotAt;
    const drawBrace = brace(age, 0.12, 0.19, 0.30);
    const drawRelease = brace(age - 0.21, 0.095, 0.112, 0.46 - 0.21);
    const impact = spring(timeSinceShot - 0.012, 0.055, 0.111, 0.162, 0.232);
    const stowSettle = spring(age - STOW_AT - 0.13, 0.10, 0.18, 0.255, 0.38);
    const motion = reducedMotion ? 0.26 : 1;
    const height = 1 + motion * (-0.098 * drawBrace + 0.078 * drawRelease
      - this.kick * 0.093 * impact - 0.063 * stowSettle);
    // The same volume-preserving squash as the opening's spring off the feet.
    const width = 1 / Math.sqrt(height);
    this.rig.scale.set(width, height, width);
  }

  pose(reducedMotion: boolean, age = this.age): void {
    if (!this.active) return;
    const draw = smooth((age - 0.055) / (DRAW_END - 0.055));
    const stowTime = age - STOW_AT;
    const stow = smooth(stowTime / (END_AT - STOW_AT));
    const rightWeight = smooth(age / 0.23) * (1 - smooth((stowTime - 0.39) / 0.25));
    const leftWeight = smooth((age - 0.12) / 0.26) * (1 - smooth((stowTime - 0.33) / 0.28));
    const anticipation = spring(age, 0.12, 0.25, 0.36, DRAW_END);
    const settle = spring(stowTime, 0.17, 0.34, 0.47, END_AT - STOW_AT);
    const fireTime = age - this.lastShotAt;
    const nextRaise = smooth((age - this.nextShotAt + 0.18) / 0.18);
    const raise = Math.max(nextRaise, 1 - smooth(fireTime / 0.14));
    const motion = reducedMotion ? 0.38 : 1;
    const accent = this.burstShots === 1 ? 1.12 : this.burstShots === BURST_SHOTS ? 1.22 : 0.96;
    const strength = accent * this.kick * motion;
    const gunKick = spring(fireTime, 0.044, 0.106, 0.157, 0.23) * strength;
    const chestKick = spring(fireTime - 0.017, 0.050, 0.113, 0.158, 0.22) * strength;
    const headKick = spring(fireTime - 0.035, 0.056, 0.108, 0.15, 0.21) * strength;
    this.recoil = gunKick;
    // The gun leads. The planted torso takes the hit, then the head catches up.
    this.right.upper.getWorldPosition(this.rightShoulder);
    this.direction.subVectors(this.aimTarget, this.rightShoulder).setY(0).normalize();
    this.side.crossVectors(UP, this.direction).normalize();
    this.rotateBody(this.spine, -chestKick * 0.041 + (anticipation * 0.043 + settle * 0.026) * motion);
    this.rotateBody(this.chest, -chestKick * 0.072 + anticipation * 0.075 * motion);
    this.rotateBody(this.head, -headKick * 0.076 + chestKick * 0.051 + settle * 0.036 * motion);
    this.right.upper.getWorldPosition(this.rightShoulder);
    this.left.upper.getWorldPosition(this.leftShoulder);
    const rightReach = this.right.reach() + 0.035;
    const leftReach = this.left.reach() + 0.035;
    this.grip.copy(this.rightShoulder).lerp(this.leftShoulder, 0.28);
    this.direction.subVectors(this.aimTarget, this.grip).setY(0).normalize();
    this.side.crossVectors(UP, this.direction).normalize();
    const carry = (1 - draw) + stow;
    const preload = Math.sin(Math.PI * raise) * 0.018;
    const tilt = -0.56 * carry - 0.11 * anticipation - 0.09 * settle + gunKick * 0.077;
    const roll = (-0.23 * (1 - draw) + 0.18 * stow + 0.08 * anticipation + 0.07 * gunKick) * motion;
    this.grip.addScaledVector(this.direction, 0.08 - gunKick * 0.094 - carry * 0.057)
      .addScaledVector(this.side, -0.44 - carry * 0.069 - Math.max(0, gunKick) * 0.041)
      .addScaledVector(UP, -0.29 + raise * 0.025 - carry * 0.155 - preload + gunKick * 0.035);
    this.rightPole.subVectors(this.rightShoulder, this.leftShoulder).normalize().multiplyScalar(0.58).addScaledVector(UP, -1);
    this.leftPole.subVectors(this.leftShoulder, this.rightShoulder).normalize().multiplyScalar(0.58).addScaledVector(UP, -1);

    // Fit both contact points inside the arms' reach without stretching bones.
    this.setAim(tilt, roll, raise);
    this.supportDelta.subVectors(this.anchors.support, this.anchors.grip).multiplyScalar(this.size).applyQuaternion(this.aim);
    for (let i = 0; i < 3; i += 1) {
      this.reachDelta.subVectors(this.grip, this.rightShoulder);
      if (this.reachDelta.length() > rightReach) this.grip.copy(this.rightShoulder).add(this.reachDelta.setLength(rightReach));
      this.reachDelta.copy(this.grip).add(this.supportDelta).sub(this.leftShoulder);
      if (this.reachDelta.length() > leftReach) this.grip.copy(this.leftShoulder).add(this.reachDelta.setLength(leftReach)).sub(this.supportDelta);
    }
    this.right.movePalm(this.grip, this.rightPole, rightWeight);
    this.right.palm.getWorldPosition(this.grip);
    this.setAim(tilt, roll, raise);
    this.group.quaternion.copy(this.aim);
    this.localGrip.copy(this.anchors.grip).multiplyScalar(this.size).applyQuaternion(this.aim);
    this.group.position.copy(this.grip).sub(this.localGrip);
    this.support.copy(this.anchors.support).multiplyScalar(this.size).applyQuaternion(this.aim).add(this.group.position);
    this.left.movePalm(this.support, this.leftPole, leftWeight);
    this.supportGap = this.left.palm.getWorldPosition(this.reachDelta).distanceTo(this.support);
    this.muzzle.copy(this.anchors.muzzle).multiplyScalar(this.size).applyQuaternion(this.aim).add(this.group.position);
    this.group.visible = draw > 0.18 && stow < 0.82;

    const flash = this.fired ? 1 - smooth(fireTime / 0.18) : 0;
    const core = this.fired ? 1 - smooth(fireTime / 0.086) : 0;
    this.flash.visible = flash > 0;
    this.flashCore.visible = core > 0;
    this.flash.material.opacity = (reducedMotion ? 0.38 : 0.83) * flash;
    this.flashCore.material.opacity = (reducedMotion ? 0.56 : 0.92) * core;
    this.flash.scale.setScalar(0.47 + (1 - flash) * 0.32);
    this.flashCore.scale.setScalar(0.17 + (1 - core) * 0.10);
  }

  private rotateBody(bone: Object3D | undefined, angle: number): void {
    if (!bone?.parent || !angle) return;
    bone.parent.getWorldQuaternion(this.bodyRotation).invert();
    this.localAxis.copy(this.side).applyQuaternion(this.bodyRotation);
    bone.quaternion.premultiply(this.bodyRotation.setFromAxisAngle(this.localAxis, angle));
    bone.updateWorldMatrix(false, false);
  }

  private setAim(lift: number, roll: number, raise: number): void {
    const dropCompensation = this.shellDrop * raise;
    this.direction.subVectors(this.aimTarget, this.grip).addScaledVector(UP, dropCompensation).normalize();
    this.direction.y += lift;
    this.direction.normalize();
    this.aimFromDirection(roll);
    // The muzzle is offset above the palm. Aim from that point so the shell
    // leaves along the barrel axis even on the actor nearest the passage.
    for (let pass = 0; pass < 3; pass += 1) {
      this.direction.copy(this.muzzleOffset).applyQuaternion(this.aim).add(this.grip);
      this.direction.subVectors(this.aimTarget, this.direction).addScaledVector(UP, dropCompensation).normalize();
      this.direction.y += lift;
      this.direction.normalize();
      this.aimFromDirection(roll);
    }
  }

  private aimFromDirection(roll: number): void {
    this.side.crossVectors(UP, this.direction).normalize();
    this.vertical.crossVectors(this.direction, this.side);
    this.aim.setFromRotationMatrix(this.basis.makeBasis(this.side, this.vertical, this.direction));
    this.aim.premultiply(this.twist.setFromAxisAngle(this.direction, roll));
  }
}

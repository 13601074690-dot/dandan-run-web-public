import { Quaternion, Vector3, type Object3D } from 'three';
import { gadgetRelease, type GadgetUse, type RunGadgetId } from '../config/run-gadgets';
import { LauncherArm } from './lobby-launcher';

/**
 * 跑局道具的上半身叠加层（2026-11-11 v2）。
 *
 * 跑步片段照常播放，本层只在其上加：右臂两段 IK（按身体坐标系的关键帧）+ 脊柱 / 胸的俯仰、扭转、侧倾。
 * 节拍按卡通投掷的“预备 → 出手 → 随挥 → 回收”四段，出手点与 `gadgetRelease()` 一致，
 * 道具在出手帧离开手部挂点。头部不回头：胸扭转时颈部反向补偿，视线保持朝前。
 *
 * 关键帧：[时刻 s, 侧向, 上下, 前后]，单位为手臂长度，相对肩关节；
 * 脊柱帧：[时刻 s, 前俯°, 扭转°（正 = 右肩向后）, 侧倾°]。
 */
type ArmKey = readonly [number, number, number, number];
type SpineKey = readonly [number, number, number, number];
interface Clip { arm: readonly ArmKey[]; spine: readonly SpineKey[]; end: number; pole: readonly [number, number, number] }

// 氮氮 / 鲁鲁 拦截：不回头，反手把罐子从胯边甩到身后。
const BACK: Clip = {
  end: .6,
  pole: [.9, -.5, -.3],
  arm: [
    [0, .55, -.75, .12], [.08, .42, -.25, .55], [.14, .55, -.55, .25],
    [.21, .62, -.7, -.62], [.3, .45, -.25, -.9], [.42, .5, -.5, -.55], [.6, .55, -.75, .12],
  ],
  spine: [[0, 0, 0, 0], [.08, 10, -16, -5], [.21, 20, 38, 10], [.3, 16, 44, 12], [.45, 6, 12, 3], [.6, 0, 0, 0]],
};
// 鲁鲁主动：举过肩向前上方抛。
const FORWARD: Clip = {
  end: .62,
  pole: [.8, -.6, -.2],
  arm: [
    [0, .55, -.75, .12], [.1, .5, .45, -.55], [.16, .42, .62, -.45],
    [.22, .3, .6, .7], [.3, .25, .05, .9], [.42, .45, -.45, .55], [.62, .55, -.75, .12],
  ],
  spine: [[0, 0, 0, 0], [.1, -20, 36, -9], [.16, -24, 42, -10], [.22, 16, -26, 5], [.32, 28, -34, 7], [.46, 8, -8, 2], [.62, 0, 0, 0]],
};
// 特特：边跑边从腰后掏出母巢，弯腰拍在脚边地上。
const SLAM: Clip = {
  end: .66,
  pole: [.9, .1, -.6],
  arm: [
    [0, .55, -.75, .12], [.08, .45, -.6, -.45], [.15, .5, .35, .1],
    [.2, .45, .1, .55], [.25, .2, -1.2, .75], [.34, .22, -1.15, .65], [.46, .5, -.6, .3], [.66, .55, -.75, .12],
  ],
  // 特特手臂短（肩高约 0.70 m、臂展约 0.35 m）：靠深弯腰 + 手里母巢自身的高度够到地面。
  spine: [[0, 0, 0, 0], [.08, 4, 26, 0], [.15, -16, 6, -6], [.2, 22, -8, 6], [.25, 68, -14, 16], [.36, 62, -12, 14], [.5, 18, -3, 4], [.66, 0, 0, 0]],
};

function smooth(t: number): number {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}

/** Catmull-Rom 风格的分段 smoothstep 插值：每一段缓入缓出，关键帧处速度为零形成卡通“定格”。 */
function sample<T extends readonly number[]>(keys: readonly T[], age: number, i: number): number {
  const at = keys.findIndex(k => k[0] > age);
  if (at < 0) return keys[keys.length - 1][i];
  if (at === 0) return keys[0][i];
  const a = keys[at - 1], b = keys[at];
  return a[i] + (b[i] - a[i]) * smooth((age - a[0]) / (b[0] - a[0]));
}

const DEG = Math.PI / 180;

export class RunGadgetPose {
  private root: Object3D | null = null;
  private arm: LauncherArm | null = null;
  private spine: Object3D[] = [];
  private neck: Object3D | null = null;
  private frame: Object3D | null = null;
  private readonly saveArm = [new Quaternion(), new Quaternion(), new Quaternion()];
  private saveSpine: Quaternion[] = [];
  private readonly saveNeck = new Quaternion();
  private readonly side = new Vector3();
  private readonly front = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly pole = new Vector3();
  private readonly target = new Vector3();
  private readonly frameOrigin = new Vector3();
  private readonly turn = new Quaternion();
  private readonly world = new Quaternion();
  private readonly parent = new Quaternion();
  private readonly axis = new Vector3();
  private applied = false;
  private sideSign = 1;

  get isActive(): boolean {
    return this.applied;
  }

  restore(): void {
    if (!this.applied) return;
    if (this.arm) {
      this.arm.upper.quaternion.copy(this.saveArm[0]);
      this.arm.lower.quaternion.copy(this.saveArm[1]);
      this.arm.hand.quaternion.copy(this.saveArm[2]);
    }
    this.spine.forEach((bone, i) => bone.quaternion.copy(this.saveSpine[i]));
    if (this.neck) this.neck.quaternion.copy(this.saveNeck);
    (this.spine[0] ?? this.arm?.upper)?.updateWorldMatrix(false, true);
    this.applied = false;
  }

  private bind(model: Object3D, frame: Object3D): void {
    this.root = model;
    this.frame = frame;
    const find = (...names: string[]) => names.map(n => model.getObjectByName(n)).find(Boolean) ?? null;
    const upper = find('R_Upperarm', 'upper_armR');
    const lower = find('R_Forearm', 'lower_armR');
    const hand = find('R_Hand', 'handR');
    this.arm = upper && lower && hand ? new LauncherArm(upper, lower, hand, hand) : null;
    this.spine = [find('Spine01', 'spine'), find('Spine02', 'chest')].filter((b): b is Object3D => !!b);
    this.saveSpine = this.spine.map(() => new Quaternion());
    this.neck = find('NeckTwist01', 'Neck', 'neck');
  }

  /** 绕世界轴给骨骼叠加旋转（父空间换算），weight 已含在角度里。 */
  private rotateWorld(bone: Object3D, axis: Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-5) return;
    this.turn.setFromAxisAngle(axis, angle);
    bone.getWorldQuaternion(this.world);
    this.world.premultiply(this.turn);
    bone.parent!.getWorldQuaternion(this.parent).invert();
    bone.quaternion.copy(this.parent.multiply(this.world));
    bone.updateWorldMatrix(false, true);
  }

  apply(model: Object3D, frame: Object3D, kind: RunGadgetId, mode: GadgetUse, age: number): boolean {
    if (this.root !== model || this.frame !== frame) this.bind(model, frame);
    const arm = this.arm;
    if (!arm) return false;
    const clip = kind === 'tete' ? SLAM : mode === 'active' ? FORWARD : BACK;
    if (age <= 0 || age >= clip.end) return false;
    // 进入 70 ms、退出 160 ms 的权重包络，衔接跑步摆臂。
    const w = smooth(age / .07) * (1 - smooth((age - (clip.end - .16)) / .16));
    if (w <= 0) return false;
    this.saveArm[0].copy(arm.upper.quaternion);
    this.saveArm[1].copy(arm.lower.quaternion);
    this.saveArm[2].copy(arm.hand.quaternion);
    this.spine.forEach((bone, i) => this.saveSpine[i].copy(bone.quaternion));
    if (this.neck) this.saveNeck.copy(this.neck.quaternion);
    this.applied = true;

    this.front.set(0, 0, 1).transformDirection(frame.matrixWorld);
    this.side.set(1, 0, 0).transformDirection(frame.matrixWorld);
    arm.upper.getWorldPosition(this.target);
    frame.getWorldPosition(this.frameOrigin);
    const shoulderOffset = this.target.clone().sub(this.frameOrigin).dot(this.side);
    if (Math.abs(shoulderOffset) > .02) this.sideSign = Math.sign(shoulderOffset);
    this.side.multiplyScalar(this.sideSign);

    // 1 · 脊柱：俯仰绕身体侧轴，扭转绕竖轴（右肩向后为正），侧倾绕前轴。两节平分。
    const pitch = sample(clip.spine, age, 1) * DEG * w;
    const yaw = sample(clip.spine, age, 2) * DEG * w;
    const roll = sample(clip.spine, age, 3) * DEG * w;
    const share = 1 / Math.max(1, this.spine.length);
    for (const bone of this.spine) {
      this.rotateWorld(bone, this.axis.copy(this.side), pitch * share * this.sideSign);
      // 绕竖轴：右肩在 sideSign 一侧，正角度让它向后（实测校正：之前符号反了，肩反而前送）。
      this.rotateWorld(bone, this.up, yaw * share * this.sideSign);
      this.rotateWorld(bone, this.axis.copy(this.front), roll * share * this.sideSign);
    }
    // 不回头：颈部抵消胸部扭转的 85%，前俯只抵消一半（低头看地面是自然的）。
    if (this.neck) {
      this.rotateWorld(this.neck, this.up, -yaw * .85 * this.sideSign);
      this.rotateWorld(this.neck, this.axis.copy(this.side), -pitch * .5 * this.sideSign);
    }

    // 2 · 手臂：肩位在脊柱变换之后重新读取。
    arm.upper.getWorldPosition(this.target);
    const reach = arm.reach();
    this.target
      .addScaledVector(this.side, sample(clip.arm, age, 1) * reach)
      .addScaledVector(this.front, sample(clip.arm, age, 3) * reach);
    this.target.y += sample(clip.arm, age, 2) * reach;
    this.pole.copy(this.side).multiplyScalar(clip.pole[0]).addScaledVector(this.front, clip.pole[2]);
    this.pole.y += clip.pole[1];
    arm.movePalm(this.target, this.pole.normalize(), w);
    return true;
  }
}

/** 出手时刻：外部（道具飞行、玩法拦截生效）与本层共用。 */
export function poseRelease(kind: RunGadgetId, mode: GadgetUse): number { return gadgetRelease(kind, mode); }

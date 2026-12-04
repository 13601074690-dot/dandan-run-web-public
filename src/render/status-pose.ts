import { Group, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three';
import type { RunnerStatusKind } from '../game/pursuit-state';
import type { RunGadgetId } from '../config/run-gadgets';
import { ULTIMATE } from '../config/chase-rules';
import { LauncherArm } from './lobby-launcher';

/**
 * 受击 / 大招的全身叠加层（2026-11-13），作用在三人共用的原生骨架上（Root / Hip / Spine01 / Head …）。
 * 鲁鲁的展示模型与特特的 VRM 都从这副骨架重定向，所以一处改动三人都生效；整身倒地用 `modelHolder`
 * 绕脚底转，鲁鲁展示根和特特的 wrap 都挂在它下面。每帧先 `restore()` 回到原生驱动的结果再叠加。
 *
 * 节拍参考卡通“被炸晕”惯例：晃悠两圈 → 后仰倒地（小回弹）→ 仰躺 → 最后 1 s 醒来甩头、扶地起身。
 */
export interface StatusPoseInput {
  kind: RunnerStatusKind | 'captured' | null;
  age: number;
  total: number;
  /** 大招动作：种类与开始后的秒数。 */
  ult: { kind: RunGadgetId; age: number } | null;
  reduced: boolean;
}

const DEG = Math.PI / 180;
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const window01 = (t: number, a: number, b: number, fadeIn = .12, fadeOut = .15) => smooth((t - a) / fadeIn) * (1 - smooth((t - (b - fadeOut)) / fadeOut));

type Saved = { bone: Object3D; q: Quaternion; p: Vector3 };
const FLAT = ['Hip', 'Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'Head', 'L_Clavicle', 'R_Clavicle',
  'L_Upperarm', 'L_Forearm', 'L_Hand', 'R_Upperarm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'];

export class StatusPose {
  private root: Object3D | null = null;
  private bones: Record<string, Object3D | null> = {};
  private rest = new Map<Object3D, Quaternion>();
  private restReady = false;
  private armR: LauncherArm | null = null;
  private armL: LauncherArm | null = null;
  private saved: Saved[] = [];
  private holder: Group | null = null;
  private readonly side = new Vector3();
  private readonly front = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly turn = new Quaternion();
  private readonly world = new Quaternion();
  private readonly parent = new Quaternion();
  private readonly target = new Vector3();
  private readonly pole = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tmpQ = new Quaternion();
  /** 本帧是否做了全身动作（特特据此改用“重定向原生骨架”模式）。 */
  active = false;

  private bind(model: Object3D): void {
    this.root = model;
    const names = ['Hip', 'Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'Head',
      'L_Upperarm', 'L_Forearm', 'L_Hand', 'R_Upperarm', 'R_Forearm', 'R_Hand',
      'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot', 'L_Clavicle', 'R_Clavicle'];
    this.bones = Object.fromEntries(names.map(n => [n, model.getObjectByName(n) ?? null]));
    const b = this.bones;
    this.armR = b.R_Upperarm && b.R_Forearm && b.R_Hand ? new LauncherArm(b.R_Upperarm, b.R_Forearm, b.R_Hand, b.R_Hand) : null;
    this.armL = b.L_Upperarm && b.L_Forearm && b.L_Hand ? new LauncherArm(b.L_Upperarm, b.L_Forearm, b.L_Hand, b.L_Hand) : null;
    this.rest.clear();
    this.restReady = false;
  }

  /** 绑定姿势（仰躺时腿回到它，而不是停在跑步的半步里）。只在第一次倒地时算一次。 */
  private ensureRest(): void {
    if (this.restReady || !this.root) return;
    this.restReady = true;
    const model = this.root;
    let skinned: SkinnedMesh | null = null;
    model.traverse(o => { if (!skinned && (o as SkinnedMesh).isSkinnedMesh) skinned = o as SkinnedMesh; });
    const skeleton = (skinned as SkinnedMesh | null)?.skeleton;
    if (skeleton) {
      // skeleton.pose() 会改写局部位置 / 旋转 / 缩放和世界矩阵：三样都要还原（漏了缩放会让鲁鲁的展示模型消失）。
      const keep = skeleton.bones.map(bone => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone(), s: bone.scale.clone() }));
      skeleton.pose();
      for (const bone of skeleton.bones) this.rest.set(bone, bone.quaternion.clone());
      for (const k of keep) { k.bone.quaternion.copy(k.q); k.bone.position.copy(k.p); k.bone.scale.copy(k.s); }
      model.updateMatrixWorld(true);
    }
  }

  restore(): void {
    for (const s of this.saved) { s.bone.quaternion.copy(s.q); s.bone.position.copy(s.p); }
    this.saved.length = 0;
    if (this.holder) { this.holder.rotation.set(0, 0, 0, 'XYZ'); this.holder.position.set(0, 0, 0); }
    this.active = false;
  }

  private save(bone: Object3D | null): Object3D | null {
    if (!bone) return null;
    if (!this.saved.some(s => s.bone === bone)) this.saved.push({ bone, q: bone.quaternion.clone(), p: bone.position.clone() });
    return bone;
  }

  private rotateWorld(bone: Object3D | null, axis: Vector3, angle: number): void {
    if (!bone || Math.abs(angle) < 1e-5) return;
    this.save(bone);
    this.turn.setFromAxisAngle(axis, angle);
    bone.getWorldQuaternion(this.world);
    this.world.premultiply(this.turn);
    bone.parent!.getWorldQuaternion(this.parent).invert();
    bone.quaternion.copy(this.parent.multiply(this.world));
    bone.updateWorldMatrix(false, true);
  }

  /** 把骨骼往绑定姿势混 weight（仰躺时腿伸直）。 */
  private toRest(names: string[], weight: number): void {
    if (weight <= 0) return;
    this.ensureRest();
    for (const name of names) {
      const bone = this.bones[name];
      const rest = bone && this.rest.get(bone);
      if (!bone || !rest) continue;
      this.save(bone);
      bone.quaternion.slerp(rest, weight);
    }
    this.root?.updateMatrixWorld(true);
  }

  private hand(arm: LauncherArm | null, sideSign: number, s: number, u: number, f: number, weight: number, pole: [number, number, number]): void {
    if (!arm || weight <= 0) return;
    this.save(arm.upper); this.save(arm.lower); this.save(arm.hand);
    arm.upper.getWorldPosition(this.target);
    const reach = arm.reach();
    this.target.addScaledVector(this.side, s * sideSign * reach).addScaledVector(this.front, f * reach);
    this.target.y += u * reach;
    this.pole.copy(this.side).multiplyScalar(pole[0] * sideSign).addScaledVector(this.front, pole[2]);
    this.pole.y += pole[1];
    arm.movePalm(this.target, this.pole.normalize(), weight);
  }

  /** @returns 是否改动了姿势。 */
  apply(model: Object3D, frame: Object3D, holder: Group, input: StatusPoseInput): boolean {
    if (this.root !== model) this.bind(model);
    this.holder = holder;
    const { kind, age, total, ult, reduced } = input;
    if (!kind && !ult) return false;
    this.active = true;
    frame.updateWorldMatrix(true, false);
    this.front.set(0, 0, 1).transformDirection(frame.matrixWorld);
    this.side.set(1, 0, 0).transformDirection(frame.matrixWorld);
    // 右肩在哪一侧（模型可能镜像）
    let sideSign = 1;
    if (this.bones.R_Upperarm) {
      frame.getWorldPosition(this.tmp);
      const off = this.bones.R_Upperarm.getWorldPosition(new Vector3()).sub(this.tmp).dot(this.side);
      if (Math.abs(off) > .02) sideSign = Math.sign(off);
    }
    const b = this.bones;
    const spine = [b.Spine01, b.Spine02];
    const wobble = reduced ? .35 : 1;

    if (ult && kind !== 'captured') {
      this.poseUlt(ult.kind, ult.age, sideSign, spine, holder);
      model.updateMatrixWorld(true);
      return true;
    }

    if (kind === 'captured') {
      // —— 被疾风按住：手脚乱蹬挣扎，接触后才开始，溶解前收住 ——
      const env = window01(age, .95, 1.9, .15, .25);
      this.rotateWorld(b.L_Upperarm, this.front, Math.sin(age * 11) * .38 * env * wobble);
      this.rotateWorld(b.R_Upperarm, this.front, Math.sin(age * 11 + 2) * .38 * env * wobble);
      this.rotateWorld(b.L_Forearm, this.side, Math.sin(age * 14 + 1) * .4 * env * wobble);
      this.rotateWorld(b.R_Forearm, this.side, Math.sin(age * 14 + 3) * .4 * env * wobble);
      this.rotateWorld(b.L_Thigh, this.side, Math.sin(age * 9) * .22 * env * wobble);
      this.rotateWorld(b.R_Thigh, this.side, Math.sin(age * 9 + 3.1) * .22 * env * wobble);
      this.rotateWorld(b.Head, this.up, Math.sin(age * 7) * .25 * env * wobble);
      model.updateMatrixWorld(true);
      return true;
    }
    if (kind === 'knockC4' || kind === 'knockGrenade' || kind === 'stunChariot') {
      // —— 晕倒全过程 ——
      const sway = kind === 'stunChariot' ? .38 : Math.min(.55, total * .18);
      const fall = kind === 'stunChariot' ? .36 : .4;
      const wake = kind === 'stunChariot' ? .9 : Math.min(1, total * .33);
      const lieEnd = total - wake;
      if (age < sway) {
        const t = age / sway, env = Math.sin(t * Math.PI);
        this.toRest(['L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'], smooth(t * 2) * .7);
        holder.rotation.z = Math.sin(t * Math.PI * 4) * .2 * env * wobble;
        holder.rotation.x = -Math.sin(t * Math.PI * 2) * .08 * env;
        this.rotateWorld(b.Head, this.front, Math.sin(t * Math.PI * 6) * .35 * wobble);
        this.rotateWorld(b.NeckTwist01, this.side, .25 * env);
        this.hand(this.armR, sideSign, .9, -.4, .1, env * .8, [.6, -.3, -.4]);
        this.hand(this.armL, -sideSign, .9, -.4, .1, env * .8, [.6, -.3, -.4]);
      } else if (age < lieEnd) {
        const fallT = Math.min(1, (age - sway) / fall);
        // 重力感：先慢后快，触地后一次小回弹。
        const drop = fallT * fallT;
        const bounceT = Math.max(0, (age - sway - fall) / .3);
        const bounce = bounceT < 1 ? Math.sin(bounceT * Math.PI) * .12 * (1 - bounceT) : 0;
        const pitch = -88 * DEG * drop + bounce;
        this.layDown(holder, pitch, drop);
        // 第二轮（用户 1g）：平躺，不再带跑步动作——倒下过程中整身回到绑定姿势，躺平后完全静止。
        const lying = smooth((age - sway) / (fall * .8));
        this.toRest(FLAT, lying);
        // 双臂摊开
        this.hand(this.armR, sideSign, .95, .05, .15, lying, [.2, -.8, .2]);
        this.hand(this.armL, -sideSign, .95, .05, .15, lying, [.2, -.8, .2]);
        // 躺着时胸口起伏、头偏向一边
        const breathe = Math.sin(age * 3) * .015;
        this.rotateWorld(b.Spine02, this.side, breathe * sideSign);
        this.rotateWorld(b.Head, this.front, .35 * lying * sideSign);
      } else {
        // 最后一秒：醒来晃脑袋 → 扶地起身 → 接着跑
        const t = (age - lieEnd) / wake;
        const shake = window01(t, 0, .42, .06, .1);
        const rise = smooth((t - .38) / .55);
        this.layDown(holder, -88 * DEG * (1 - rise), 1 - rise);
        this.toRest(FLAT, 1 - rise * .9);
        this.rotateWorld(b.Head, this.up, Math.sin(t * Math.PI * 14) * .5 * shake * wobble);
        // 扶地：手撑在身体两侧后方
        const push = window01(t, .3, 1, .12, .25);
        this.hand(this.armR, sideSign, .45, -.85, -.35, push, [.5, .2, -.8]);
        this.hand(this.armL, -sideSign, .45, -.85, -.35, push, [.5, .2, -.8]);
        this.rotateWorld(spine[0], this.side, 18 * DEG * push * sideSign);
      }
    } else if (kind === 'stumble') {
      // —— 踉跄：冒金星、头转圈晃一会 → 扶额左右快速甩头 → 恢复 ——
      const t = age / Math.max(.5, total);
      const dizzy = window01(t, 0, .58, .06, .12);
      const circle = age * 9;
      this.rotateWorld(b.Head, this.front, Math.sin(circle) * .28 * dizzy * wobble);
      this.rotateWorld(b.Head, this.side, Math.cos(circle) * .2 * dizzy * wobble * sideSign);
      holder.rotation.z += Math.sin(age * 5.5) * .07 * dizzy * wobble;
      this.rotateWorld(spine[1], this.front, Math.sin(age * 5.5 + .6) * .12 * dizzy);
      const palm = window01(t, .5, .86, .08, .1);
      if (palm > 0 && this.armR && b.Head) {
        // 右手扶额
        this.save(this.armR.upper); this.save(this.armR.lower); this.save(this.armR.hand);
        b.Head.getWorldPosition(this.target).addScaledVector(this.front, .16).addScaledVector(this.side, .04 * sideSign);
        this.target.y += .1;
        this.pole.copy(this.side).multiplyScalar(sideSign).addScaledVector(this.up, -.6).normalize();
        this.armR.movePalm(this.target, this.pole, palm);
        this.rotateWorld(b.Head, this.up, Math.sin(age * 44) * .42 * window01(t, .6, .86, .03, .06) * wobble);
      }
    } else if (kind === 'shock') {
      // —— 电击抽搐：手臂僵直张开、全身高频抖动 ——
      const env = window01(age, 0, total, .05, .2);
      const j = (seed: number) => Math.sin(age * 63 + seed) * Math.sin(age * 41 + seed * 2.3);
      this.hand(this.armR, sideSign, .8, .35, .05, env * .9, [.2, -.6, -.4]);
      this.hand(this.armL, -sideSign, .8, .35, .05, env * .9, [.2, -.6, -.4]);
      this.rotateWorld(spine[0], this.side, (j(1) * .12 - .1) * env * wobble);
      this.rotateWorld(spine[1], this.front, j(2) * .14 * env * wobble);
      this.rotateWorld(b.Head, this.side, (j(3) * .22 - .15) * env * wobble);
      this.rotateWorld(b.Head, this.up, j(4) * .2 * env * wobble);
      holder.position.x += j(5) * .03 * env * wobble;
      holder.position.y += Math.abs(j(6)) * .05 * env * wobble;
    } else if (kind === 'web') {
      // —— 电网缠身：前倾硬拖、双手轮流往前扒 ——
      const env = window01(age, 0, total, .12, .3);
      this.rotateWorld(spine[0], this.side, 24 * DEG * env * sideSign);
      const pull = Math.sin(age * 7);
      this.hand(this.armR, sideSign, .35, .2 + pull * .2, .7 + pull * .2, env * .8, [.6, -.5, -.2]);
      this.hand(this.armL, -sideSign, .35, .2 - pull * .2, .7 - pull * .2, env * .8, [.6, -.5, -.2]);
      this.rotateWorld(b.Head, this.side, -12 * DEG * env * sideSign);
    } else if (kind === 'emp') {
      // —— EMP：动作迟缓、低头、手臂耷拉 ——
      const env = window01(age, 0, total, .1, .3);
      this.rotateWorld(b.Head, this.side, 26 * DEG * env * sideSign);
      this.rotateWorld(spine[1], this.side, 12 * DEG * env * sideSign);
      this.hand(this.armR, sideSign, .25, -.95, .05, env * .7, [.5, 0, -.4]);
      this.hand(this.armL, -sideSign, .25, -.95, .05, env * .7, [.5, 0, -.4]);
      holder.rotation.z += Math.sin(age * 2.2) * .04 * env;
    }
    model.updateMatrixWorld(true);
    return true;
  }

  /** 绕脚底向后倒（仰躺）：旋转 modelHolder，再把身体抬离地面一个厚度。 */
  private layDown(holder: Group, pitch: number, amount: number): void {
    holder.rotation.x = pitch;
    holder.position.y = .16 * amount;
    holder.position.z = -.05 * amount;
  }

  private poseUlt(kind: RunGadgetId, age: number, sideSign: number, spine: Array<Object3D | null>, holder: Group): void {
    const b = this.bones;
    if (kind !== 'tete') {
      const { castSeconds, releaseAt } = ULTIMATE[kind];
      const hopT = Math.max(0, Math.min(1, (age - .03) / (castSeconds - .11)));
      const hop = 4 * hopT * (1 - hopT);
      const turnIn = smooth(age / .33), turnOut = smooth((age - .56) / .31);
      const recoil = window01(age, releaseAt, releaseAt + .20, .032, .16);
      holder.position.y = (kind === 'nannan' ? .58 : .44) * hop;
      holder.rotation.order = 'YXZ';
      holder.rotation.y = Math.PI * (turnIn - turnOut);
      holder.rotation.x = -(kind === 'nannan' ? 16 : 20) * DEG * recoil;
      holder.updateWorldMatrix(true, true);

      // Draw the knees under the jump and release into the running stride.
      this.toRest(['L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'], .86 * hop);
      this.side.set(1, 0, 0).transformDirection(holder.matrixWorld);
      this.rotateWorld(b.L_Thigh, this.side, -19 * DEG * hop);
      this.rotateWorld(b.R_Thigh, this.side, -32 * DEG * hop);
      this.rotateWorld(b.L_Calf, this.side, 33 * DEG * hop);
      this.rotateWorld(b.R_Calf, this.side, 37 * DEG * hop);
      this.rotateWorld(spine[1], this.side, -7 * DEG * recoil);
    } else {
      // 特特：回头看一眼，蜘蛛从肩头向后吐网。
      const end = .7;
      if (age > end) return;
      const look = window01(age, 0, end, .1, .18);
      this.rotateWorld(spine[1], this.up, 40 * DEG * look * sideSign);
      this.rotateWorld(b.Head, this.up, 50 * DEG * look * sideSign);
      this.hand(this.armR, sideSign, .55, .5, -.2, look * .7, [.6, -.5, .3]);
    }
  }
}

import { Box3, CatmullRomCurve3, Group, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { applyCurvedWorld } from './curved-world';
import { LauncherArm } from './lobby-launcher';
import { SHOT1_BEATS } from '../config/shot1-command';

const SIGNAL_HEIGHT = 2;
let source: Group | undefined;
let pending: Promise<void> | undefined;

export function preloadOpeningLuna(): Promise<void> {
  pending ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(new URL('./assets/characters/luna/opening.glb', location.href).href)
    .then(({ scene }) => {
      const bounds = new Box3().setFromObject(scene);
      const height = bounds.max.y - bounds.min.y;
      if (!Number.isFinite(height) || height <= 0) throw new Error('露娜开场模型尺寸无效');
      // The Blender model faces +X. Align its front with the staging group's +Z.
      scene.rotation.y = -Math.PI / 2;
      scene.scale.setScalar(SIGNAL_HEIGHT / height);
      scene.position.y = -bounds.min.y * scene.scale.y;
      scene.traverse((object) => {
        if (!(object instanceof SkinnedMesh)) return;
        object.frustumCulled = false;
        object.castShadow = true;
        object.receiveShadow = true;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          applyCurvedWorld(material);
        }
      });
      source = scene;
    });
  return pending;
}

export function getOpeningLunaModel(): Group {
  if (!source) throw new Error('露娜开场资源尚未预载');
  return source;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
/** Slow start, fast middle, long braking into the apex (the lens brakes with it). */
const sweepEase = (x: number) => { const t = clamp01(x); return 1 - (1 - t ** 1.6) ** 3; };
/** Ease-out with overshoot (the arm snaps straight past its mark and settles). */
function backOut(x: number, overshoot = 1.9): number {
  const t = clamp01(x) - 1;
  return 1 + (overshoot + 1) * t ** 3 + overshoot * t ** 2;
}

/**
 * Wrist marks in 露娜's own frame (x = her left, y = up, z = forward; m,
 * display scale). Her chibi arm is short (≈0.36 m) under a ≈0.42 m head,
 * so the semicircle runs in front of the belly and out round the side of
 * the head instead of across the face: rest → a small pull back
 * (anticipation) → low in front, across the belly → up and out → the high,
 * bent apex beside the head. The final mark is solved from the point target.
 */
const SWEEP_LOCAL: ReadonlyArray<readonly [number, number, number]> = [
  [0.42, 0.36, -0.12],
  [0.24, 0.37, 0.19],
  [0.18, 0.52, 0.27],
  [0.4, 0.62, 0.28],
  [0.5, 0.8, 0.22],
  // Apex: raised high beside the head, in front of its plane (the wind-up,
  // clear of the mask for the close lens); the point then chops forward and
  // down onto the line.
  [0.46, 0.93, 0.2],
];

/**
 * Independent signal actor for the first opening shot: 露娜's own left arm
 * (the 总裁厅 side) sweeps a semicircle, holds at its highest point, then
 * snaps straight up-left-forward at the doorway; the head follows the
 * point. The right hand keeps its bow at rest.
 */
export class OpeningLuna {
  readonly group = new Group();
  private readonly arm: LauncherArm;
  private readonly rest: ReadonlyArray<readonly [Object3D, Quaternion]>;
  private readonly head: Object3D;
  private readonly neck: Object3D;
  private readonly spine: Object3D;
  private readonly sweep = new CatmullRomCurve3(SWEEP_LOCAL.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal');
  private readonly restWrist = new Vector3();
  private readonly finalWrist = new Vector3();
  private readonly pointDirection = new Vector3();
  private readonly pointTarget = new Vector3();
  private readonly shoulderLocal = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tmpQ = new Quaternion();
  private readonly tmpQ2 = new Quaternion();
  private staged = false;

  constructor() {
    const model = clone(getOpeningLunaModel());
    this.group.name = 'Opening_Luna_Signal';
    this.group.add(model);
    const upper = model.getObjectByName('L_Upperarm');
    const forearm = model.getObjectByName('L_Forearm');
    const hand = model.getObjectByName('L_Hand');
    const head = model.getObjectByName('Head');
    const neck = model.getObjectByName('Neck');
    const spine = model.getObjectByName('Spine02');
    if (!upper || !forearm || !hand || !head || !neck || !spine) throw new Error('露娜开场骨架缺少左臂或头颈关节');
    this.arm = new LauncherArm(upper, forearm, hand, hand);
    this.head = head;
    this.neck = neck;
    this.spine = spine;
    const bones: Object3D[] = [];
    model.traverse((o) => { if ((o as { isBone?: boolean }).isBone) bones.push(o); });
    this.rest = bones.map((bone) => [bone, bone.quaternion.clone()] as const);
  }

  /** World front (+Z of the group) and left (+X). */
  private axes(front: Vector3, left: Vector3): void {
    front.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    left.set(1, 0, 0).applyQuaternion(this.group.quaternion);
  }

  /**
   * Face `faceTarget`; the point runs `leftDeg` to her own left and `upDeg`
   * up (左上前方 from her body). Solves the final straight-arm mark and a far
   * look point along the same line.
   */
  stage(position: Vector3, faceTarget: Vector3, leftDeg: number, upDeg: number): void {
    this.group.position.copy(position);
    const flat = faceTarget.clone().sub(position).setY(0).normalize();
    this.group.rotation.set(0, Math.atan2(flat.x, flat.z), 0);
    this.resetPose();
    this.group.updateWorldMatrix(true, true);
    this.arm.upper.getWorldPosition(this.tmp);
    this.group.worldToLocal(this.shoulderLocal.copy(this.tmp));
    this.arm.hand.getWorldPosition(this.tmp);
    this.group.worldToLocal(this.restWrist.copy(this.tmp));
    const reach = this.arm.reach() / 0.94 * 0.985;
    const l = leftDeg * Math.PI / 180, u = upDeg * Math.PI / 180;
    this.pointDirection.set(Math.sin(l) * Math.cos(u), Math.sin(u), Math.cos(l) * Math.cos(u));
    this.finalWrist.copy(this.shoulderLocal).addScaledVector(this.pointDirection, reach);
    this.pointTarget.copy(this.shoulderLocal).addScaledVector(this.pointDirection, 12);
    this.group.localToWorld(this.pointTarget);
    this.staged = true;
  }

  private resetPose(): void {
    for (const [bone, rest] of this.rest) bone.quaternion.copy(rest);
  }

  /** Wrist mark (local) at real shot-1 time t (the arm is not slowed: the slow motion starts once it is straight). */
  wristLocal(t: number, out: Vector3): Vector3 {
    const b = SHOT1_BEATS;
    if (t <= b.restHold) return out.copy(this.restWrist);
    if (t < b.sweepAntic) return out.copy(this.restWrist).lerp(this.sweep.points[0], smooth((t - b.restHold) / (b.sweepAntic - b.restHold)));
    if (t < b.sweepApex) return this.sweep.getPoint(sweepEase((t - b.sweepAntic) / (b.sweepApex - b.sweepAntic)), out);
    const apex = this.sweep.points[this.sweep.points.length - 1];
    if (t < b.pointAt) {
      // Moving hold at the top: a breath further up and out.
      const k = smooth((t - b.sweepApex) / (b.pointAt - b.sweepApex));
      return out.copy(apex).add(this.tmp.set(0.012 * k, 0.014 * k, -0.006 * k));
    }
    const held = this.tmp.copy(apex).add(new Vector3(0.012, 0.014, -0.006));
    return out.copy(held).lerp(this.finalWrist, backOut((t - b.pointAt) / (b.pointEnd - b.pointAt + 0.1)));
  }

  /** World position of the wrist mark (the lens follows this, not the solved bone). */
  wristWorld(t: number, out: Vector3): Vector3 {
    this.group.updateWorldMatrix(true, false);
    return this.group.localToWorld(this.wristLocal(t, out));
  }

  /** Pose for real shot-1 time t (τ = scene time, for the slowed secondary motion). */
  perform(t: number, tau: number): void {
    if (!this.staged) return;
    const b = SHOT1_BEATS;
    this.resetPose();
    this.group.updateWorldMatrix(true, true);
    const front = new Vector3(), left = new Vector3();
    this.axes(front, left);
    // Torso (user: the body keeps its facing): only a few degrees of coil
    // through the sweep and of give on the point; a lean back on the chop.
    const open = backOut((t - b.pointAt) / 0.2, 1.2);
    const coil = smooth((t - b.restHold) / (b.sweepApex - b.restHold)) * (1 - smooth((t - b.pointAt) / 0.08));
    const breathe = Math.sin(tau * 5.2) * 0.012;
    this.twist(this.spine, (-4 * coil + 5 * open) * Math.PI / 180, (-2 * coil - 5 * open) * Math.PI / 180 + breathe);
    this.group.updateWorldMatrix(true, true);
    // Arm (IK on the left chain). Elbow down, out and back.
    const wrist = this.wristWorld(t, new Vector3());
    const pole = new Vector3().addScaledVector(left, 0.7).addScaledVector(front, -0.35).add(new Vector3(0, -1, 0)).normalize();
    this.arm.movePalm(wrist, pole, 1);
    // Head: half an eye on the hand during the sweep, then whips to the point (follows the arm by a beat).
    this.head.getWorldPosition(this.tmp);
    const toHand = wrist.clone().sub(this.tmp).normalize();
    const toPoint = this.pointTarget.clone().sub(this.tmp).normalize();
    const look = front.clone().lerp(toHand, 0.28 * smooth((t - b.restHold) / 0.3) * (1 - smooth((t - b.lookAt) / 0.06)));
    const whip = backOut((t - b.lookAt) / (b.lookEnd - b.lookAt), 1.4);
    look.lerp(toPoint, clamp01(whip) + Math.max(0, whip - 1)).normalize();
    // Neck + head share the whole turn (≈95° onto the point), the body stays put.
    this.aim(this.neck, front, look, 0.4);
    this.aim(this.head, front, look, 0.62);
  }

  /** Yaw (about world up) and pitch (about her left axis, + = back) on a bone, world space. */
  private twist(bone: Object3D, yaw: number, pitch: number): void {
    const left = new Vector3(1, 0, 0).applyQuaternion(this.group.quaternion);
    const delta = this.tmpQ.setFromAxisAngle(new Vector3(0, 1, 0), yaw)
      .multiply(this.tmpQ2.setFromAxisAngle(left, -pitch));
    this.applyWorld(bone, delta);
  }

  /** Rotate a bone so the body's `from` direction turns onto `to`, by `weight`. */
  private aim(bone: Object3D, from: Vector3, to: Vector3, weight: number): void {
    const delta = new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
    this.applyWorld(bone, new Quaternion().slerp(delta, weight));
  }

  private applyWorld(bone: Object3D, delta: Quaternion): void {
    const world = bone.getWorldQuaternion(new Quaternion());
    const parent = bone.parent!.getWorldQuaternion(new Quaternion()).invert();
    bone.quaternion.copy(parent.multiply(delta.clone().multiply(world)));
    bone.updateWorldMatrix(false, true);
  }

  /** Solved hand bone (for checks). */
  handWorld(out: Vector3): Vector3 {
    return this.arm.hand.getWorldPosition(out);
  }

  headWorld(out: Vector3): Vector3 {
    return this.head.getWorldPosition(out);
  }

  dispose(): void {
    this.group.traverse((object) => {
      if (object instanceof SkinnedMesh) object.skeleton.dispose();
    });
    this.group.removeFromParent();
  }
}

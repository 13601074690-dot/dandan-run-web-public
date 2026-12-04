import { Object3D, Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
const TURN_IN = 0.24;
const TURN_OUT = 0.30;

function smooth(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function signedAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

interface LookBone {
  object: Object3D;
  saved: Quaternion;
  savedValid: boolean;
}

/**
 * Menu-only additive gaze, evaluated after the unchanged native throw clip.
 * Restoring its inputs before the next mixer update also protects constant
 * animation tracks from accumulating the previous frame's gaze correction.
 */
export class MenuHeadLook {
  private readonly head: Object3D | null;
  private readonly bones: Array<LookBone | null>;
  private readonly headPosition = new Vector3();
  private readonly faceDirection = new Vector3();
  private readonly headRotation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly desiredRotation = new Quaternion();
  private readonly yawRotation = new Quaternion();
  private state: number;
  private nextLook = 0;
  private lookStarted = -1;
  private lookHold = 1.2;
  private weight = 0;
  private restored = true;

  constructor(private readonly root: Object3D, seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
    this.head = root.getObjectByName('Head') ?? null;
    this.bones = ['Waist', 'NeckTwist01', 'NeckTwist02', 'Head'].map(name => {
      const object = root.getObjectByName(name);
      return object ? { object, saved: new Quaternion(), savedValid: false } : null;
    });
    this.reset(0);
  }

  get glanceWeight(): number { return this.weight; }

  reset(time: number): void {
    this.restore();
    this.weight = 0;
    this.lookStarted = -1;
    this.nextLook = time + 3.8 + this.random() * 3.6;
  }

  restore(): void {
    if (this.restored) return;
    for (const bone of this.bones) {
      if (bone?.savedValid) bone.object.quaternion.copy(bone.saved);
    }
    this.restored = true;
  }

  update(
    time: number,
    phase: number,
    allowGlance: boolean,
    corridorTarget: Vector3,
    cameraPosition: Vector3,
  ): void {
    if (!this.head) return;
    if (!allowGlance) {
      this.lookStarted = -1;
      this.weight = 0;
      this.nextLook = time + 3.8 + this.random() * 3.6;
    } else {
      // Start near the throw's recovery, keeping the release accent readable.
      if (this.lookStarted < 0 && time >= this.nextLook && phase >= 0.82) {
        this.lookStarted = time;
        this.lookHold = 1.1 + this.random() * 0.55;
      }
      if (this.lookStarted >= 0) {
        const elapsed = time - this.lookStarted;
        if (elapsed < TURN_IN) this.weight = smooth(elapsed / TURN_IN);
        else if (elapsed < TURN_IN + this.lookHold) this.weight = 1;
        else this.weight = 1 - smooth((elapsed - TURN_IN - this.lookHold) / TURN_OUT);
        if (elapsed >= TURN_IN + this.lookHold + TURN_OUT) {
          this.lookStarted = -1;
          this.weight = 0;
          this.nextLook = time + 4.2 + this.random() * 3.6;
        }
      }
    }

    for (const bone of this.bones) {
      if (!bone) continue;
      bone.saved.copy(bone.object.quaternion);
      bone.savedValid = true;
    }
    this.restored = false;
    this.root.updateWorldMatrix(true, true);
    this.head.getWorldPosition(this.headPosition);
    this.head.getWorldQuaternion(this.headRotation);
    // Actual atlas-face normals on all three shipped menu rigs confirm -Z.
    this.faceDirection.set(0, 0, -1).applyQuaternion(this.headRotation);
    const current = Math.atan2(this.faceDirection.x, this.faceDirection.z);
    const corridor = Math.atan2(
      corridorTarget.x - this.headPosition.x,
      corridorTarget.z - this.headPosition.z,
    );
    const camera = Math.atan2(
      cameraPosition.x - this.headPosition.x,
      cameraPosition.z - this.headPosition.z,
    );
    const target = corridor + signedAngle(corridor, camera) * this.weight;
    const delta = signedAngle(current, target);

    // A camera glance is behind the flipped torso. Share that turn through
    // waist and neck instead of rotating a single head bone by nearly 180°.
    // The feet, character root, placement and authored clip stay untouched.
    const waistShare = 0.22 * this.weight;
    const shares = [waistShare, 0.18, 0.18, 0.64 - waistShare];
    let missing = 0;
    for (let i = 0; i < this.bones.length; i += 1) {
      if (!this.bones[i]) missing += shares[i];
    }
    for (let i = 0; i < this.bones.length; i += 1) {
      const bone = this.bones[i];
      if (!bone) continue;
      this.rotateWorldYaw(bone.object, delta * (shares[i] + (i === 3 ? missing : 0)));
    }
    this.root.updateWorldMatrix(true, true);
  }

  private rotateWorldYaw(bone: Object3D, angle: number): void {
    if (Math.abs(angle) < 1e-7) return;
    bone.updateWorldMatrix(true, false);
    bone.getWorldQuaternion(this.desiredRotation);
    this.yawRotation.setFromAxisAngle(UP, angle);
    this.desiredRotation.premultiply(this.yawRotation);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(this.parentRotation).invert();
      bone.quaternion.copy(this.parentRotation).multiply(this.desiredRotation);
    } else bone.quaternion.copy(this.desiredRotation);
    bone.updateWorldMatrix(false, true);
  }

  private random(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

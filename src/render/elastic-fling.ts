import { Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';

const LENS_AXIS = new Vector3(1, 0, 0);
const RAD = Math.PI / 180;
const smooth = (value: number): number => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

type BendRole = 'spine' | 'chest' | 'neck' | 'head';
type BendBone = { bone: Object3D; role: BendRole; depth: number };
type BasePose = { bone: Object3D; quaternion: Quaternion };

export interface ElasticFlingFrame {
  /** Seconds since this companion starts its fling, including its side delay. */
  elapsed: number;
  /** Screen side: -1 left, +1 right. */
  side: number;
  /** 1 is the authored overlay; 0 disables it. Does not affect the base clip. */
  strength?: number;
  /**
   * 0…1 weight of the held C-curve (round 2): the trunk bends back towards upright against the
   * whole-body lean, so the body runs out of the frame while the neck and head hook in.
   */
  hold?: number;
  /** 0…1 weight of the drag / follow-through wave and the curious sway (default 1). */
  dynamic?: number;
}

const ROLE_NAMES: Readonly<Record<BendRole, readonly string[]>> = {
  spine: ['spine', 'Waist', 'Spine', 'Spine01'],
  chest: ['chest', 'Spine02', 'Chest', 'upper_chest', 'UpperChest'],
  neck: ['neck', 'NeckTwist02', 'Neck', 'NeckTwist01'],
  head: ['head', 'Head'],
};

// 2026-11-12 round 2 (user): 身体软软的像橡皮糖一样弯曲甩进来，头跟随、不要单独的旋转角度.
// One continuous trunk curve: each section bends about the lens axis on its own delay, the
// lower ones first (drag), then they whip through (follow-through) and settle on the held C.
// The head bone gets nothing of its own — it rides the neck, so it always follows the body.
// r2b (s2f, fling-chain probe): the full-strength drag lobe (≈44° summed) held the head upright
// while the body leant in, so it slid in standing and then toppled. The drag now builds over
// `attack` (about half the first lobe) and the wobble is a little smaller but decays slower.
const BEND: Readonly<Record<BendRole, { degrees: number; hold: number; delay: number; sway: number }>> = {
  spine: { degrees: 14, hold: 8, delay: 0, sway: 1.6 },
  chest: { degrees: 18, hold: 10, delay: 0.05, sway: 2.2 },
  neck: { degrees: 12, hold: 7, delay: 0.1, sway: 1.4 },
  head: { degrees: 0, hold: 0, delay: 0, sway: 0 },
};
/** Drag / follow-through: a soft, low wobble (Hz, 1/s, s). */
const WAVE = { frequency: 2.3, decay: 2.8, attack: 0.24 };
/** Curious sway once the wobble has settled (Hz, s). */
const SWAY = { frequency: 0.75, from: 0.7, fadeIn: 0.5 };

function visibleMesh(mesh: Object3D, root: Object3D): boolean {
  if (mesh.layers.mask === 0) return false;
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === root) return true;
  }
  return false;
}

function depth(object: Object3D): number {
  let count = 0;
  for (let parent = object.parent; parent; parent = parent.parent) count++;
  return count;
}

/**
 * Reversible opening-only bone overlay, one instance per companion.
 *
 * Order: restore() BEFORE sampling the next original animation; synchronize
 * any visible replacement; apply() AFTER that synchronization; then solve the
 * eye/pivot layers. Any later retarget/sync pass overwrites this layer, so the
 * final render must keep that ordering too. No mesh, material, bind pose,
 * animation clip, or root transform is edited here.
 */
export class ElasticFling {
  private root: Object3D | null = null;
  private readonly pending: BasePose[] = [];
  private bones: BendBone[] = [];
  private visibleMeshCount = 0;
  private readonly parentRotation = new Quaternion();
  private readonly axis = new Vector3();
  private readonly rotation = new Quaternion();
  private elapsed = -1;
  private angles: Array<{ bone: string; role: BendRole; degrees: number }> = [];

  /** Remove only the additive pose, without resetting the animator's base pose. */
  restore(): void {
    for (const pose of this.pending) pose.bone.quaternion.copy(pose.quaternion);
    this.pending.length = 0;
    this.root?.updateWorldMatrix(true, true);
    this.angles = [];
  }

  /** Call if a live presentation/skeleton was replaced under the same group. */
  invalidate(): void {
    this.restore();
    this.root = null;
    this.bones = [];
    this.visibleMeshCount = 0;
  }

  /** Bend (deg, + = back towards upright for `side`) of one section at `elapsed`. */
  static sectionAngle(role: BendRole, elapsed: number, hold: number, dynamic: number): number {
    const { degrees, hold: held, delay, sway } = BEND[role];
    const time = elapsed - delay;
    if (time <= 0) return 0;
    const wave = smooth(time / WAVE.attack) * Math.exp(-WAVE.decay * time) * Math.sin(2 * Math.PI * WAVE.frequency * time);
    const curious = sway * smooth((time - SWAY.from) / SWAY.fadeIn) * Math.sin(2 * Math.PI * SWAY.frequency * (time - SWAY.from));
    return held * hold + (degrees * wave + curious) * dynamic;
  }

  apply(root: Object3D, frame: ElasticFlingFrame): void {
    // Idempotent for a render repeated without resampling the original clip.
    this.restore();
    if (this.root !== root) this.resolve(root);
    this.elapsed = frame.elapsed;
    const strength = Math.min(2, Math.max(0, frame.strength ?? 1));
    const hold = Math.min(1, Math.max(0, frame.hold ?? 0));
    const dynamic = Math.min(1, Math.max(0, frame.dynamic ?? 1));
    if (frame.elapsed <= 0 || strength === 0) return;
    const side = frame.side < 0 ? -1 : 1;
    root.updateWorldMatrix(true, true);
    for (const { bone, role } of this.bones) {
      if (!bone.parent) continue;
      // At the start the trunk bows against the incoming roll (drag); the upper sections
      // catch up later and whip through; the held part keeps the hook.
      const angle = side * ElasticFling.sectionAngle(role, frame.elapsed, hold, dynamic) * strength;
      if (Math.abs(angle) < 1e-5) continue;
      this.pending.push({ bone, quaternion: bone.quaternion.clone() });
      this.parentRotation.copy(bone.parent.getWorldQuaternion(this.parentRotation)).invert();
      this.axis.copy(LENS_AXIS).applyQuaternion(this.parentRotation).normalize();
      this.rotation.setFromAxisAngle(this.axis, angle * RAD);
      bone.quaternion.premultiply(this.rotation);
      // Parents precede their children, and every delta uses the posed
      // parent's actual world rotation (including the whole-body roll).
      bone.updateWorldMatrix(false, true);
      this.angles.push({ bone: bone.name, role, degrees: angle });
    }
    root.updateWorldMatrix(true, true);
  }

  info(): {
    visibleMeshes: number;
    bones: Array<{ bone: string; role: BendRole }>;
    elapsed: number;
    angles: Array<{ bone: string; role: BendRole; degrees: number }>;
  } {
    return {
      visibleMeshes: this.visibleMeshCount,
      bones: this.bones.map(({ bone, role }) => ({ bone: bone.name, role })),
      elapsed: this.elapsed,
      angles: this.angles.map(angle => ({ ...angle })),
    };
  }

  private resolve(root: Object3D): void {
    this.root = root;
    this.bones = [];
    this.visibleMeshCount = 0;
    // A raw bone can be shared by the body, face, clothing and outline
    // skeletons. De-duplicate it, and use only bones referenced by actually
    // visible skins: this excludes hidden native drivers and VRM normalized
    // helper chains, which would otherwise double the rotation.
    const weighted = new Set<Object3D>();
    root.traverse(object => {
      if (!(object instanceof SkinnedMesh) || !visibleMesh(object, root)) return;
      this.visibleMeshCount++;
      for (const bone of object.skeleton.bones) weighted.add(bone);
    });
    const byRole = new Map<BendRole, Object3D[]>();
    for (const role of Object.keys(ROLE_NAMES) as BendRole[]) {
      // Prefer the principal bone name over alternate twist helpers.
      for (const name of ROLE_NAMES[role]) {
        const matches = [...weighted].filter(bone => bone.name === name);
        if (matches.length) { byRole.set(role, matches); break; }
      }
    }
    const added = new Set<Object3D>();
    for (const [role, matches] of byRole) {
      for (const bone of matches) {
        if (added.has(bone)) continue;
        added.add(bone);
        this.bones.push({ bone, role, depth: depth(bone) });
      }
    }
    this.bones.sort((a, b) => a.depth - b.depth);
  }
}

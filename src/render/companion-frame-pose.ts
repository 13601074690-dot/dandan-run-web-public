import { Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';

const LENS_AXIS = new Vector3(1, 0, 0);
const RAD = Math.PI / 180;

type HeadPose = {
  bone: Object3D;
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
  matrix: Matrix4;
  matrixAutoUpdate: boolean;
  world: Matrix4;
};
type RootPose = {
  root: Object3D;
  position: Vector3;
  quaternion: Quaternion;
  matrix: Matrix4;
};

function renderedSkin(mesh: SkinnedMesh, root: Object3D): boolean {
  // Exclude the hidden native animation drivers behind the visible VRMs.
  if (!(mesh.layers.mask & root.layers.mask)) return false;
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === root) return true;
  }
  return false;
}

function hierarchyDepth(object: Object3D): number {
  let depth = 0;
  for (let node = object.parent; node; node = node.parent) depth++;
  return depth;
}

/**
 * Place the complete companion's body beyond its side of the frame while
 * preserving the presented head in world space. Only reversible transforms
 * are changed: no mesh, index, material, visibility, layer or clipping state.
 *
 * Restore before the animator samples its next pose; apply after presentation
 * synchronization and the original elastic fling. The head's full affine
 * transform is preserved, including the root's nonuniform jelly scale. A
 * quaternion-only counterrotation would shear/stretch the face in that case.
 */
export class CompanionFramePose {
  private rootPose: RootPose | null = null;
  private readonly heads: HeadPose[] = [];
  private angle = 0;
  private headMatrixError = 0;
  private readonly turn = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly oldHead = new Vector3();
  private readonly movedHead = new Vector3();
  private readonly translation = new Vector3();
  private readonly rootPosition = new Vector3();
  private readonly inverseParent = new Matrix4();

  restore(): void {
    if (!this.rootPose) return;
    const { root, position, quaternion, matrix } = this.rootPose;
    root.position.copy(position);
    root.quaternion.copy(quaternion);
    root.matrix.copy(matrix);
    root.matrixWorldNeedsUpdate = true;
    for (const pose of this.heads) {
      pose.bone.position.copy(pose.position);
      pose.bone.quaternion.copy(pose.quaternion);
      pose.bone.scale.copy(pose.scale);
      pose.bone.matrix.copy(pose.matrix);
      pose.bone.matrixAutoUpdate = pose.matrixAutoUpdate;
      pose.bone.matrixWorldNeedsUpdate = true;
    }
    root.updateWorldMatrix(true, true);
    this.rootPose = null;
    this.heads.length = 0;
    this.angle = 0;
    this.headMatrixError = 0;
  }

  apply(root: Object3D, frame: { side: number; angle: number }): void {
    this.restore();
    if (!Number.isFinite(frame.angle) || Math.abs(frame.angle) < 1e-6) return;
    const headBones = new Set<Object3D>();
    root.traverse(object => {
      if (!(object instanceof SkinnedMesh) || !renderedSkin(object, root)) return;
      for (const bone of object.skeleton.bones) {
        if (/^(?:head|head[._-]?bone)$/i.test(bone.name)) headBones.add(bone);
      }
    });
    if (!headBones.size) return;
    root.updateWorldMatrix(true, true);
    this.rootPose = { root, position: root.position.clone(), quaternion: root.quaternion.clone(), matrix: root.matrix.clone() };
    for (const bone of [...headBones].sort((a, b) => hierarchyDepth(a) - hierarchyDepth(b))) {
      this.heads.push({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone(),
        matrix: bone.matrix.clone(), matrixAutoUpdate: bone.matrixAutoUpdate, world: bone.matrixWorld.clone() });
    }

    this.angle = frame.angle;
    this.oldHead.setFromMatrixPosition(this.heads[0].world);
    this.turn.setFromAxisAngle(LENS_AXIS, -(frame.side < 0 ? -1 : 1) * frame.angle * RAD);
    this.rotation.copy(root.getWorldQuaternion(this.rotation)).premultiply(this.turn);
    if (root.parent) {
      root.parent.getWorldQuaternion(this.parentRotation).invert();
      root.quaternion.copy(this.parentRotation.multiply(this.rotation));
    } else root.quaternion.copy(this.rotation);
    root.updateMatrix();
    root.updateWorldMatrix(true, true);

    // Move the complete character by the head pivot displacement. Its neck
    // stays joined to the body; no head is detached or translated on its own.
    this.heads[0].bone.getWorldPosition(this.movedHead);
    this.translation.copy(this.oldHead).sub(this.movedHead);
    root.getWorldPosition(this.rootPosition).add(this.translation);
    root.position.copy(root.parent ? root.parent.worldToLocal(this.rootPosition) : this.rootPosition);
    root.updateMatrix();
    root.updateWorldMatrix(true, true);

    for (const pose of this.heads) {
      if (!pose.bone.parent) continue;
      this.inverseParent.copy(pose.bone.parent.matrixWorld).invert();
      pose.bone.matrix.multiplyMatrices(this.inverseParent, pose.world);
      // Preserve the exact affine compensation through the render. Decompose
      // for transform readers, but avoid re-composing away the shear needed
      // to cancel the root's nonuniform squash/stretch. The animator receives
      // its original TRS and auto-update setting on the next restore().
      pose.bone.matrix.decompose(pose.bone.position, pose.bone.quaternion, pose.bone.scale);
      pose.bone.matrixAutoUpdate = false;
      pose.bone.matrixWorldNeedsUpdate = true;
      pose.bone.updateWorldMatrix(false, true);
    }
    root.updateWorldMatrix(true, true);
    for (const pose of this.heads) {
      for (let i = 0; i < 16; i++) this.headMatrixError = Math.max(this.headMatrixError,
        Math.abs(pose.bone.matrixWorld.elements[i] - pose.world.elements[i]));
    }
  }

  dispose(): void { this.restore(); }

  info(): { active: boolean; angle: number; heads: string[]; headMatrixError: number } {
    return { active: this.rootPose !== null, angle: this.angle, heads: this.heads.map(p => p.bone.name),
      headMatrixError: this.headMatrixError };
  }
}

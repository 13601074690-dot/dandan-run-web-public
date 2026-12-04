import {
  AnimationClip,
  Interpolant,
  KeyframeTrack,
  Object3D,
  PropertyBinding,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';

interface BoneNode {
  object: Object3D;
  parent: number;
  restPosition: Vector3;
  restQuaternion: Quaternion;
  tracks: Map<string, Interpolant>;
}

const PATH_ROTATION = 'quaternion';
const PATH_POSITION = 'position';

function mapBones(root: Object3D): { ordered: BoneNode[]; byName: Map<string, number> } {
  const ordered: BoneNode[] = [];
  const byName = new Map<string, number>();
  const visit = (object: Object3D, parent: number): void => {
    const index = ordered.length;
    ordered.push({
      object,
      parent,
      restPosition: object.position.clone(),
      restQuaternion: object.quaternion.clone(),
      tracks: new Map(),
    });
    if (object.name) byName.set(object.name, index);
    for (const child of object.children) visit(child, index);
  };
  visit(root, -1);
  return { ordered, byName };
}

function trackInterpolants(
  clip: AnimationClip,
  byName: Map<string, number>,
  ordered: BoneNode[],
): Set<number> {
  const times = new Set<number>();
  for (const track of clip.tracks) {
    const parsed = PropertyBinding.parseTrackName(track.name);
    const boneIndex = parsed.nodeName ? byName.get(parsed.nodeName) : undefined;
    if (boneIndex === undefined || !parsed.propertyName) continue;
    // `createInterpolant` exists at runtime (assigned per interpolation mode)
    // but is missing from the published typings for the base class.
    const factory = track as unknown as { createInterpolant: () => Interpolant };
    ordered[boneIndex].tracks.set(parsed.propertyName, factory.createInterpolant());
    for (let i = 0; i < track.times.length; i += 1) {
      times.add(Math.round(track.times[i] * 100000) / 100000);
    }
  }
  return times;
}

/**
 * Retargets the native cartoon clip onto the gameplay rig.
 *
 * The source FBX skeleton and the exported gameplay GLB share bone names but
 * not bone rest orientations (the Head alone differs by 117°). Binding the
 * source local rotations directly therefore folds the whole body. Instead we
 * transfer the *world-space* rotation each bone applies away from its bind
 * pose — D = Wsource(t) · WsourceRest⁻¹ — onto the target bind pose. Joint
 * translations are converted into the target parent's frame and scaled by the
 * skeleton height ratio so the cartoon squash/stretch survives without
 * stretching the target limbs to the source proportions.
 */
export function retargetClip(
  sourceClip: AnimationClip,
  sourceRoot: Object3D,
  targetRoot: Object3D,
): AnimationClip {
  sourceRoot.updateWorldMatrix(true, true);
  targetRoot.updateWorldMatrix(true, true);

  const source = mapBones(sourceRoot);
  const target = mapBones(targetRoot);
  const sampleTimes = trackInterpolants(sourceClip, source.byName, source.ordered);
  sampleTimes.add(0);
  sampleTimes.add(Math.round(sourceClip.duration * 100000) / 100000);
  const times = [...sampleTimes].sort((a, b) => a - b);

  // Bind-pose world orientations. The opening GLB has no skin, so the node
  // rest pose *is* the bind pose; the gameplay GLB's inverse bind matrices
  // match its node rest pose within 0.1°.
  const sourceRestWorld: Quaternion[] = [];
  for (const bone of source.ordered) {
    sourceRestWorld.push(bone.object.getWorldQuaternion(new Quaternion()));
  }
  const targetRestWorld: Quaternion[] = [];
  for (const bone of target.ordered) {
    targetRestWorld.push(bone.object.getWorldQuaternion(new Quaternion()));
  }

  const targetParentWorldRest: Quaternion[] = target.ordered.map((bone) =>
    bone.parent < 0 ? new Quaternion() : targetRestWorld[bone.parent],
  );
  const sourceParentWorldRest: Quaternion[] = source.ordered.map((bone) =>
    bone.parent < 0 ? new Quaternion() : sourceRestWorld[bone.parent],
  );
  const sourceToTargetIndex = target.ordered.map((bone) =>
    bone.object.name ? (source.byName.get(bone.object.name) ?? -1) : -1,
  );

  // Height ratio between the two skeletons (root origin to head).
  const sourceHead = source.byName.get('Head');
  const targetHead = target.byName.get('Head');
  let translationScale = 1;
  if (sourceHead !== undefined && targetHead !== undefined) {
    const sourceY = source.ordered[sourceHead].object.getWorldPosition(new Vector3()).y;
    const targetY = target.ordered[targetHead].object.getWorldPosition(new Vector3()).y;
    if (Math.abs(sourceY) > 0.01) {
      translationScale = Math.min(1.5, Math.max(0.5, targetY / sourceY));
    }
  }

  const animatedPosition = source.ordered
    .map((bone, index) => (bone.tracks.has(PATH_POSITION) ? index : -1))
    .filter((index) => index >= 0);

  const rotationValues = new Map<number, number[]>();
  const positionValues = new Map<number, number[]>();
  const maxPositionByBone = new Map<number, number>();

  const sourceWorld = source.ordered.map(() => new Quaternion());
  const targetWorld = target.ordered.map(() => new Quaternion());
  const localQuat = new Quaternion();
  const inverseWorld = new Quaternion();
  const inverseParent = new Quaternion();
  const delta = new Quaternion();
  const position = new Vector3();
  const previousQuat = new Map<number, Quaternion>();

  for (const time of times) {
    // Sample the source pose top-down. The Root twist the clip carries is
    // included: the outer actor heading is a separate transform, exactly as
    // in the native PlayerMotionAnimator.
    for (let i = 0; i < source.ordered.length; i += 1) {
      const bone = source.ordered[i];
      localQuat.copy(bone.restQuaternion);
      const interpolation = bone.tracks.get(PATH_ROTATION);
      if (interpolation) {
        interpolation.evaluate(time);
        const buffer = interpolation.resultBuffer as Float32Array;
        localQuat.set(buffer[0], buffer[1], buffer[2], buffer[3]).normalize();
      }
      if (bone.parent < 0) sourceWorld[i].copy(localQuat);
      else sourceWorld[i].copy(sourceWorld[bone.parent]).multiply(localQuat);
    }

    for (let i = 0; i < target.ordered.length; i += 1) {
      const bone = target.ordered[i];
      const sourceIndex = sourceToTargetIndex[i];
      if (sourceIndex >= 0) {
        inverseWorld.copy(sourceRestWorld[sourceIndex]).invert();
        delta.copy(sourceWorld[sourceIndex]).multiply(inverseWorld);
        targetWorld[i].copy(delta).multiply(targetRestWorld[i]);
      } else {
        targetWorld[i].copy(targetRestWorld[i]);
      }
      if (bone.parent < 0) {
        localQuat.copy(targetWorld[i]);
      } else {
        inverseParent.copy(targetWorld[bone.parent]).invert();
        localQuat.copy(inverseParent).multiply(targetWorld[i]);
      }
      const prev = previousQuat.get(i);
      if (prev && prev.dot(localQuat) < 0) {
        localQuat.set(-localQuat.x, -localQuat.y, -localQuat.z, -localQuat.w);
      }
      previousQuat.set(i, localQuat.clone());
      if (sourceIndex >= 0 && bone.object.name !== 'NannanRig') {
        let values = rotationValues.get(i);
        if (!values) {
          values = [];
          rotationValues.set(i, values);
        }
        values.push(localQuat.x, localQuat.y, localQuat.z, localQuat.w);
      }
    }

    // Joint translation deltas: convert source-parent-space vectors into the
    // target parent frame, then scale for the shorter target proportions.
    for (const sourceIndex of animatedPosition) {
      const sourceBone = source.ordered[sourceIndex];
      const targetIndex = sourceBone.object.name
        ? target.byName.get(sourceBone.object.name)
        : undefined;
      if (targetIndex === undefined) continue;
      const interpolation = sourceBone.tracks.get(PATH_POSITION);
      if (!interpolation) continue;
      interpolation.evaluate(time);
      const buffer = interpolation.resultBuffer as Float32Array;
      position.set(buffer[0], buffer[1], buffer[2]).sub(sourceBone.restPosition);
      const distance = position.length() * translationScale;
      maxPositionByBone.set(
        sourceIndex,
        Math.max(maxPositionByBone.get(sourceIndex) ?? 0, distance),
      );
      const convert = targetParentWorldRest[targetIndex].clone().invert()
        .multiply(sourceParentWorldRest[sourceIndex]);
      position.applyQuaternion(convert).multiplyScalar(translationScale);
      position.add(target.ordered[targetIndex].restPosition);
      let values = positionValues.get(targetIndex);
      if (!values) {
        values = [];
        positionValues.set(targetIndex, values);
      }
      values.push(position.x, position.y, position.z);
    }
  }

  const tracks: KeyframeTrack[] = [];
  for (const [index, values] of rotationValues) {
    const name = target.ordered[index].object.name;
    tracks.push(new QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
  }
  for (const [index, values] of positionValues) {
    const sourceIndex = target.ordered[index].object.name
      ? source.byName.get(target.ordered[index].object.name as string)
      : undefined;
    // Skip channels that are effectively static; the bind pose already holds.
    if (sourceIndex === undefined || (maxPositionByBone.get(sourceIndex) ?? 0) < 0.002) continue;
    const name = target.ordered[index].object.name;
    tracks.push(new VectorKeyframeTrack(`${name}.position`, times, values));
  }

  return new AnimationClip(sourceClip.name, sourceClip.duration, tracks);
}

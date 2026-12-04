import { Object3D, PropertyBinding, Quaternion, Vector3, type Mesh } from 'three';

export interface TeteMotionTrack {
  name: string;
  rotations: number[][];
  positions?: number[][];
  scales?: number[][];
}

export interface TeteMotionData {
  name: string;
  duration: number;
  fps: number;
  frames: number;
  loop?: boolean;
  tracks: TeteMotionTrack[];
  morphTracks?: Array<{ target: string; weights: number[] }>;
  expressionTracks?: Array<{ target: string; weights: number[] }>;
  /** Authored presentation-only vertical offset; gameplay physics stay separate. */
  rootY?: number[];
}

export interface TetePerformanceData {
  schemaVersion: number;
  clips: Record<string, TeteMotionData>;
}

/** Bake constraints in Blender; replay absolute raw-node poses in the Web rig. */
export function compileTeteClip(
  root: Object3D,
  data: TeteMotionData,
  expressions?: { setValue(name: string, weight: number): void },
) {
  if (!(data.duration > 0) || data.frames < 2) throw new Error(`特特动作无效：${data.name}`);
  const bindings = data.tracks.map(track => {
    const bone = root.getObjectByName(PropertyBinding.sanitizeNodeName(track.name));
    if (!bone || track.rotations.length !== data.frames) {
      throw new Error(`特特动作绑定不完整：${data.name}/${track.name}`);
    }
    return { bone, track };
  });
  const morphBindings: Array<{ mesh: Mesh; index: number; weights: number[] }> = [];
  for (const track of data.morphTracks ?? []) {
    let found = false;
    root.traverse(object => {
      const mesh = object as Mesh;
      const index = mesh.morphTargetDictionary?.[track.target];
      if (index != null && mesh.morphTargetInfluences) {
        found = true;
        morphBindings.push({ mesh, index, weights: track.weights });
      }
    });
    if (!found) throw new Error(`特特表情目标缺失：${track.target}`);
  }
  const first = new Quaternion();
  const second = new Quaternion();
  const vector = new Vector3();
  return (time: number, loop = data.loop ?? false): void => {
    const phase = loop
      ? (((time % data.duration) + data.duration) % data.duration) / data.duration
      : Math.min(1, Math.max(0, time / data.duration));
    const at = phase * (data.frames - 1);
    const a = Math.floor(at);
    const b = Math.min(a + 1, data.frames - 1);
    const u = at - a;
    for (const { bone, track } of bindings) {
      bone.quaternion.slerpQuaternions(first.fromArray(track.rotations[a]), second.fromArray(track.rotations[b]), u);
      if (track.positions) bone.position.fromArray(track.positions[a]).lerp(vector.fromArray(track.positions[b]), u);
      if (track.scales) bone.scale.fromArray(track.scales[a]).lerp(vector.fromArray(track.scales[b]), u);
    }
    for (const { mesh, index, weights } of morphBindings) {
      mesh.morphTargetInfluences![index] = weights[a] + (weights[b] - weights[a]) * u;
    }
    for (const track of data.expressionTracks ?? []) {
      if (!expressions || track.weights.length !== data.frames) {
        throw new Error(`特特表情曲线不完整：${data.name}/${track.target}`);
      }
      expressions.setValue(track.target, track.weights[a] + (track.weights[b] - track.weights[a]) * u);
    }
  };
}

/** Exact up/down phase follows gameplay physics, including the second impulse. */
export function teteJumpPhase(runner: {
  jumpElapsed: number;
  jumpAnimationDuration: number;
  verticalSpeed: number;
}): number {
  const duration = Math.max(0.08, runner.jumpAnimationDuration);
  return Math.min(0.999, Math.max(0, runner.jumpElapsed / duration));
}

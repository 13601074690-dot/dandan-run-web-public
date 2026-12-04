import { Matrix4, Quaternion, Vector3 } from 'three';
import { originalObstacleRegistry, type OriginalCollapseInstance } from './native-obstacles';

interface BakedBody {
  node: number; path: string; mass: number; drag: number; angularDrag: number;
  centerOfMass: number[]; inertiaTensor: number[]; inertiaTensorRotation: number[];
}
interface BakedCollider { node: number; path: string; body: number; type: string; convex: boolean; sourceMesh: string }
interface BakedClipHeader {
  id: string; sourceLane: number; targetLane: number; style: number; sampleRate: number;
  frameCount: number; duration: number; isJumpable: boolean; jumpableAt: number;
  jumpableFrameIndex: number; finalMaximumColliderY: number;
  bodies: BakedBody[]; colliders: BakedCollider[];
  posMin: number[]; posMax: number[]; aabbMin: number[]; aabbMax: number[];
  positionsOffset: number; quatIndicesOffset: number; quatComponentsOffset: number; aabbsOffset: number;
}
interface BakedBinaryHeader {
  schemaVersion: number; sourcePrefab: string; defaultPhysicsSimulated: boolean;
  fixedStepRestored: boolean; clips: BakedClipHeader[];
}
export interface OriginalCollapseBake {
  id: string; sourceLane: number; targetLane: number; style: number; sampleRate: number;
  frameCount: number; duration: number; isJumpable: boolean; jumpableAt: number;
  finalMaximumColliderY: number; bodies: BakedBody[]; colliders: BakedCollider[];
  poses: Float32Array; aabbs: Float32Array; jumpableFrames: number[];
}
export interface OriginalCollapseSample {
  time: number; isJumpable: boolean; ended: boolean;
  /** Original Unity prefab-root axes, for existing virtual route physics.
   * These conservative AABBs are broad-phase bounds, NOT convex narrow phase. */
  colliders: Array<{ node: number; body: number; path: string; min: number[]; max: number[] }>;
  /** Source convex-mesh inputs. Apply the sampled original body/root TRS in
   * narrow phase; never use the complete fall envelope as one solid box. */
  bodies: Array<{ node: number; path: string; position: number[]; rotation: number[]; scale: number[] }>;
}

const EXPECTED_PREFAB = 'Assets/Art/Obstacles/DarkCrateStack/DarkCratePhysics.prefab';
const QUAT_MAX_COMP = Math.SQRT1_2;
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

const clips = new Map<string, OriginalCollapseBake>();
let pending: Promise<void> | null = null;
function decode(encoded: string): Float32Array {
  const raw = atob(encoded), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
function key(sourceLane: number, targetLane: number, style: number): string { return `${sourceLane}:${targetLane}:${style}`; }

function readUint16View(buffer: ArrayBuffer, view: DataView, byteOffset: number, length: number): Uint16Array {
  if (IS_LITTLE_ENDIAN && (byteOffset & 1) === 0) return new Uint16Array(buffer, byteOffset, length);
  const out = new Uint16Array(length);
  for (let i = 0; i < length; i++) out[i] = view.getUint16(byteOffset + i * 2, true);
  return out;
}

function readInt16View(buffer: ArrayBuffer, view: DataView, byteOffset: number, length: number): Int16Array {
  if (IS_LITTLE_ENDIAN && (byteOffset & 1) === 0) return new Int16Array(buffer, byteOffset, length);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) out[i] = view.getInt16(byteOffset + i * 2, true);
  return out;
}

function decodeBinaryClip(
  buffer: ArrayBuffer, view: DataView, payloadBase: number, input: BakedClipHeader,
): OriginalCollapseBake {
  if (input.bodies.length !== 3 || input.colliders.length !== 3) {
    throw new Error(`${input.id}: expected the original 3 bodies and 3 convex colliders.`);
  }
  if (!input.isJumpable || input.jumpableAt < 0) {
    throw new Error(`${input.id}: source physics did not become jumpable within the recorded duration; review, do not force a low state.`);
  }
  if (!Number.isInteger(input.frameCount) || input.frameCount <= 0
    || !Number.isInteger(input.jumpableFrameIndex)
    || input.jumpableFrameIndex < 0 || input.jumpableFrameIndex >= input.frameCount
    || input.posMin?.length !== 3 || input.posMax?.length !== 3
    || input.aabbMin?.length !== 3 || input.aabbMax?.length !== 3) {
    throw new Error(`${input.id}: invalid frame payload length.`);
  }

  const bodyCount = input.bodies.length;
  const colliderCount = input.colliders.length;
  const nBodies = input.frameCount * bodyCount;
  const nCols = input.frameCount * colliderCount;

  const posOff = payloadBase + input.positionsOffset;
  const idxOff = payloadBase + input.quatIndicesOffset;
  const qcOff = payloadBase + input.quatComponentsOffset;
  const aabbOff = payloadBase + input.aabbsOffset;
  if (posOff < payloadBase || posOff + nBodies * 6 > buffer.byteLength
    || idxOff < payloadBase || idxOff + nBodies > buffer.byteLength
    || qcOff < payloadBase || qcOff + nBodies * 6 > buffer.byteLength
    || aabbOff < payloadBase || aabbOff + nCols * 12 > buffer.byteLength) {
    throw new Error(`${input.id}: invalid frame payload length.`);
  }

  const posQ = readUint16View(buffer, view, posOff, nBodies * 3);
  const quatIdx = new Uint8Array(buffer, idxOff, nBodies);
  const quatComp = readInt16View(buffer, view, qcOff, nBodies * 3);
  const aabbQ = readUint16View(buffer, view, aabbOff, nCols * 6);

  const poses = new Float32Array(nBodies * 10);
  const posSpanX = input.posMax[0] - input.posMin[0];
  const posSpanY = input.posMax[1] - input.posMin[1];
  const posSpanZ = input.posMax[2] - input.posMin[2];
  const posMinX = input.posMin[0], posMinY = input.posMin[1], posMinZ = input.posMin[2];

  for (let i = 0; i < nBodies; i++) {
    const p3 = i * 3;
    const o = i * 10;
    poses[o] = posMinX + (posQ[p3] / 65535) * posSpanX;
    poses[o + 1] = posMinY + (posQ[p3 + 1] / 65535) * posSpanY;
    poses[o + 2] = posMinZ + (posQ[p3 + 2] / 65535) * posSpanZ;

    const li = quatIdx[i];
    if (li > 3) throw new Error(`${input.id}: invalid quaternion index ${li}.`);
    const c0 = (quatComp[p3] / 32767) * QUAT_MAX_COMP;
    const c1 = (quatComp[p3 + 1] / 32767) * QUAT_MAX_COMP;
    const c2 = (quatComp[p3 + 2] / 32767) * QUAT_MAX_COMP;
    const largest = Math.sqrt(Math.max(0, 1 - (c0 * c0 + c1 * c1 + c2 * c2)));

    let qx: number, qy: number, qz: number, qw: number;
    if (li === 0) { qx = largest; qy = c0; qz = c1; qw = c2; }
    else if (li === 1) { qx = c0; qy = largest; qz = c1; qw = c2; }
    else if (li === 2) { qx = c0; qy = c1; qz = largest; qw = c2; }
    else { qx = c0; qy = c1; qz = c2; qw = largest; }

    const invLen = 1 / (Math.hypot(qx, qy, qz, qw) || 1);
    poses[o + 3] = qx * invLen;
    poses[o + 4] = qy * invLen;
    poses[o + 5] = qz * invLen;
    poses[o + 6] = qw * invLen;
    poses[o + 7] = 1;
    poses[o + 8] = 1;
    poses[o + 9] = 1;
  }

  const aabbs = new Float32Array(nCols * 6);
  const aSpanX = input.aabbMax[0] - input.aabbMin[0];
  const aSpanY = input.aabbMax[1] - input.aabbMin[1];
  const aSpanZ = input.aabbMax[2] - input.aabbMin[2];
  const aMinX = input.aabbMin[0], aMinY = input.aabbMin[1], aMinZ = input.aabbMin[2];

  for (let i = 0; i < nCols; i++) {
    const o = i * 6;
    aabbs[o] = aMinX + (aabbQ[o] / 65535) * aSpanX;
    aabbs[o + 1] = aMinY + (aabbQ[o + 1] / 65535) * aSpanY;
    aabbs[o + 2] = aMinZ + (aabbQ[o + 2] / 65535) * aSpanZ;
    aabbs[o + 3] = aMinX + (aabbQ[o + 3] / 65535) * aSpanX;
    aabbs[o + 4] = aMinY + (aabbQ[o + 4] / 65535) * aSpanY;
    aabbs[o + 5] = aMinZ + (aabbQ[o + 5] / 65535) * aSpanZ;
  }

  const jumpableFrames = new Array<number>(input.frameCount);
  for (let f = 0; f < input.frameCount; f++) {
    jumpableFrames[f] = f >= input.jumpableFrameIndex ? 1 : 0;
  }

  return {
    id: input.id,
    sourceLane: input.sourceLane,
    targetLane: input.targetLane,
    style: input.style,
    sampleRate: input.sampleRate,
    frameCount: input.frameCount,
    duration: input.duration,
    isJumpable: input.isJumpable,
    jumpableAt: input.jumpableAt,
    finalMaximumColliderY: input.finalMaximumColliderY,
    bodies: input.bodies,
    colliders: input.colliders,
    poses,
    aabbs,
    jumpableFrames,
  };
}

export function preloadOriginalCollapseBakes(url = './assets/fidelity/obstacles/collapse-bakes.bin'): Promise<void> {
  if (pending) return pending;
  pending = (async () => {
    const response = await fetch(new URL(url, location.href));
    if (!response.ok) throw new Error(`Original collapse bake unavailable: ${response.status} ${url}`);
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < 12) throw new Error('Original collapse bake binary header truncated.');
    const view = new DataView(buffer);
    if (view.getUint8(0) !== 0x44 || view.getUint8(1) !== 0x4b
      || view.getUint8(2) !== 0x43 || view.getUint8(3) !== 0x42) {
      throw new Error('Original collapse bake binary magic mismatch.');
    }
    const version = view.getUint32(4, true);
    if (version !== 1) throw new Error(`Unsupported collapse bake binary version: ${version}`);
    const headerLength = view.getUint32(8, true);
    const payloadBase = 12 + ((headerLength + 3) & ~3);
    if (headerLength === 0 || payloadBase > buffer.byteLength) {
      throw new Error('Original collapse bake binary header length out of bounds.');
    }
    const headerJson = new TextDecoder().decode(new Uint8Array(buffer, 12, headerLength));
    const payload = JSON.parse(headerJson) as BakedBinaryHeader;
    if (payload.schemaVersion !== 1 || payload.defaultPhysicsSimulated || !payload.fixedStepRestored)
      throw new Error('Original collapse bake provenance/cleanup check failed.');
    if (payload.sourcePrefab !== EXPECTED_PREFAB)
      throw new Error('Collapse bake does not use the original DarkCratePhysics prefab.');
    const loaded = new Map<string, OriginalCollapseBake>();
    for (const input of payload.clips) {
      const baked = decodeBinaryClip(buffer, view, payloadBase, input);
      loaded.set(key(baked.sourceLane, baked.targetLane, baked.style), baked);
    }
    for (const [source, target] of [[0, 1], [2, 1], [1, 0], [1, 2]]) for (let style = 0; style < 3; style++) {
      if (!loaded.has(key(source, target, style))) throw new Error(`Missing original collapse template ${source}->${target}, style ${style}`);
    }
    clips.clear(); for (const [id, clip] of loaded) clips.set(id, clip);
  })().catch(error => { pending = null; throw error; });
  return pending;
}

/** The source script's default tumbleStyle is 1. Do not invent a new style
 * probability here; callers may select another approved fixed template. */
export function originalCollapseBake(sourceLane: number, targetLane: number, style = 1): OriginalCollapseBake {
  const clip = clips.get(key(sourceLane, targetLane, style));
  if (!clip) throw new Error(`Original collapse template was not preloaded: ${sourceLane}->${targetLane}, ${style}`);
  return clip;
}

/** A fixed original-physics template is allowed for this migration. The
 * source-0 -> centre style-1 tumble overshoots the nominal escape lane;
 * original style-2 keeps that lane clear throughout the encounter window.
 * Spawn probabilities, source/target lanes and the 3.8s warning stay intact. */
export function selectedOriginalCollapseBake(sourceLane: number, targetLane: number): OriginalCollapseBake {
  return originalCollapseBake(sourceLane, targetLane, sourceLane === 0 && targetLane === 1 ? 2 : 1);
}

const p = new Vector3(), q = new Quaternion(), nextQ = new Quaternion(), scale = new Vector3();
const local = new Matrix4(), inverseParent = new Matrix4();

export function sampleOriginalCollapse(
  instance: OriginalCollapseInstance, clip: OriginalCollapseBake, elapsed: number,
): OriginalCollapseSample {
  const result = sampleOriginalCollapsePose(clip, elapsed);
  const sourceRoot = instance.group.children[0];
  sourceRoot.updateWorldMatrix(true, true);
  for (const body of result.bodies) {
    const target = instance.nodes.get(body.node);
    if (!target || target.userData.originalPath !== body.path) throw new Error(`Original collapse node mismatch: ${body.path}`);
    p.set(body.position[0], body.position[1], -body.position[2]);
    q.set(-body.rotation[0], -body.rotation[1], body.rotation[2], body.rotation[3]);
    scale.fromArray(body.scale); local.compose(p, q, scale);
    if (target.parent !== sourceRoot) {
      target.parent!.updateWorldMatrix(true, false);
      inverseParent.copy(target.parent!.matrixWorld).invert();
      local.premultiply(sourceRoot.matrixWorld).premultiply(inverseParent);
    }
    local.decompose(target.position, target.quaternion, target.scale);
  }
  sourceRoot.updateWorldMatrix(true, true);
  return result;
}

function sampleFrameStep(clip: OriginalCollapseBake, elapsed: number): { time: number; a: number; b: number; u: number } {
  const time = Math.min(clip.duration, Math.max(0, elapsed));
  const frame = Math.min(clip.frameCount - 1, time * clip.sampleRate);
  const a = Math.floor(frame);
  return { time, a, b: Math.min(a + 1, clip.frameCount - 1), u: frame - a };
}

/** Zero-allocation pose sampler for a single body (used by physics narrow phase). */
export function sampleOriginalCollapseBodyTransform(
  clip: OriginalCollapseBake, bodyIndex: number, elapsed: number,
  outPosition: Vector3, outRotation: Quaternion, outScale: Vector3,
): void {
  const time = Math.min(clip.duration, Math.max(0, elapsed));
  const frame = Math.min(clip.frameCount - 1, time * clip.sampleRate);
  const a = Math.floor(frame), b = Math.min(a + 1, clip.frameCount - 1), u = frame - a;
  const bodyCount = clip.bodies.length;
  const first = (a * bodyCount + bodyIndex) * 10;
  const second = (b * bodyCount + bodyIndex) * 10;
  const poses = clip.poses;
  outPosition.set(
    poses[first] + (poses[second] - poses[first]) * u,
    poses[first + 1] + (poses[second + 1] - poses[first + 1]) * u,
    poses[first + 2] + (poses[second + 2] - poses[first + 2]) * u,
  );
  outRotation.fromArray(poses, first + 3);
  nextQ.fromArray(poses, second + 3);
  outRotation.slerp(nextQ, u);
  outScale.set(
    poses[first + 7] + (poses[second + 7] - poses[first + 7]) * u,
    poses[first + 8] + (poses[second + 8] - poses[first + 8]) * u,
    poses[first + 9] + (poses[second + 9] - poses[first + 9]) * u,
  );
}

/** Zero-allocation AABB sampler for a single collider (conservative union of neighbouring frames). */
export function sampleOriginalCollapseColliderAabb(
  clip: OriginalCollapseBake, colliderIndex: number, elapsed: number,
  outMin: Vector3, outMax: Vector3,
): void {
  const time = Math.min(clip.duration, Math.max(0, elapsed));
  const frame = Math.min(clip.frameCount - 1, time * clip.sampleRate);
  const a = Math.floor(frame), b = Math.min(a + 1, clip.frameCount - 1);
  const count = clip.colliders.length;
  const first = (a * count + colliderIndex) * 6;
  const second = (b * count + colliderIndex) * 6;
  const aabbs = clip.aabbs;
  outMin.set(
    Math.min(aabbs[first], aabbs[second]),
    Math.min(aabbs[first + 1], aabbs[second + 1]),
    Math.min(aabbs[first + 2], aabbs[second + 2]),
  );
  outMax.set(
    Math.max(aabbs[first + 3], aabbs[second + 3]),
    Math.max(aabbs[first + 4], aabbs[second + 4]),
    Math.max(aabbs[first + 5], aabbs[second + 5]),
  );
}

/** Physics and renderer consume the same original template without depending
 * on a rendered mesh instance or the timing of the scene sync. */
export function sampleOriginalCollapsePose(clip: OriginalCollapseBake, elapsed: number): OriginalCollapseSample {
  const { time, a, b, u } = sampleFrameStep(clip, elapsed);
  const bodyCount = clip.bodies.length;
  const colliderCount = clip.colliders.length;
  const result: OriginalCollapseSample = {
    time, isJumpable: clip.jumpableAt >= 0 && elapsed >= clip.jumpableAt,
    ended: elapsed >= clip.duration, colliders: [], bodies: [],
  };
  const poses = clip.poses;
  for (let body = 0; body < bodyCount; body++) {
    const info = clip.bodies[body];
    const first = (a * bodyCount + body) * 10, second = (b * bodyCount + body) * 10;
    q.fromArray(poses, first + 3);
    nextQ.fromArray(poses, second + 3);
    q.slerp(nextQ, u);
    result.bodies.push({
      node: info.node,
      path: info.path,
      position: [
        poses[first] + (poses[second] - poses[first]) * u,
        poses[first + 1] + (poses[second + 1] - poses[first + 1]) * u,
        poses[first + 2] + (poses[second + 2] - poses[first + 2]) * u,
      ],
      rotation: [q.x, q.y, q.z, q.w],
      scale: [
        poses[first + 7] + (poses[second + 7] - poses[first + 7]) * u,
        poses[first + 8] + (poses[second + 8] - poses[first + 8]) * u,
        poses[first + 9] + (poses[second + 9] - poses[first + 9]) * u,
      ],
    });
  }
  const aabbs = clip.aabbs;
  for (let collider = 0; collider < colliderCount; collider++) {
    const info = clip.colliders[collider];
    const first = (a * colliderCount + collider) * 6, second = (b * colliderCount + collider) * 6;
    // Union both neighbouring samples so the broad phase cannot shrink across
    // an interpolated rotation. Narrow phase uses the body pose + original hull.
    result.colliders.push({
      node: info.node,
      body: info.body,
      path: info.path,
      min: [
        Math.min(aabbs[first], aabbs[second]),
        Math.min(aabbs[first + 1], aabbs[second + 1]),
        Math.min(aabbs[first + 2], aabbs[second + 2]),
      ],
      max: [
        Math.max(aabbs[first + 3], aabbs[second + 3]),
        Math.max(aabbs[first + 4], aabbs[second + 4]),
        Math.max(aabbs[first + 5], aabbs[second + 5]),
      ],
    });
  }
  return result;
}

/** Original local-space convex source geometry; no proxy rebuilding. The
 * caller pairs this with sample.bodies and its route placement transform. */
export function originalCollapseColliderGeometry(instance: OriginalCollapseInstance): Array<{
  node: number; positions: Float32Array; submeshes: Array<{ topology: string; baseVertex: number; indices: number[] }>;
}> {
  const registry = originalObstacleRegistry();
  return instance.source.colliders.filter(c => c.enabled && !c.isTrigger && c.type === 'MeshCollider').map(collider => {
    if (!collider.mesh || !collider.convex) throw new Error('Original collapse convex MeshCollider data is missing.');
    const mesh = registry.manifest.meshes[collider.mesh];
    if (!mesh) throw new Error(`Original collider mesh missing: ${collider.mesh}`);
    return { node: collider.node, positions: decode(mesh.positions), submeshes: mesh.submeshes };
  });
}

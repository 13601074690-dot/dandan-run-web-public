import { Box3, Matrix4, Plane, Quaternion, Ray, Triangle, Vector3 } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { originalObstacleRegistry } from '../render/native-obstacles';
import {
  selectedOriginalCollapseBake,
  sampleOriginalCollapseBodyTransform,
  sampleOriginalCollapseColliderAabb,
  type OriginalCollapseBake,
} from '../render/native-collapse-bakes';
import type { ColliderBox, ObstacleEntity } from './model';

export interface ConvexCollider {
  bounds: Box3;
  triangles: Triangle[];
  planes: Plane[];
}
interface LocalHull { node: number; triangles: Triangle[] }
let localHulls: LocalHull[] | null = null;
const hullByNode = new Map<number, LocalHull>();
const convexPoolBySource = new WeakMap<Triangle[], ConvexCollider>();
const convexListPool: ConvexCollider[] = [];
const broadPhaseBoxes: ColliderBox[] = [];
const broadPhaseMask: number[] = [];
const BROADPHASE_PAD = 0.005;

const matrix = new Matrix4(), position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
const minVec = new Vector3(), maxVec = new Vector3(), boxCenter = new Vector3(), queryBox = new Box3();

/** Build the same convex envelope as the original convex MeshCollider, from
 * its own source vertices. Render mesh bounds are never used for contacts. */
export function convexTriangles(points: Vector3[]): Triangle[] {
  const hull = new ConvexHull().setFromPoints(points);
  return hull.faces.map(face => {
    const first = face.edge, second = first.next, third = second.next;
    return new Triangle(first.head().point.clone(), second.head().point.clone(), third.head().point.clone());
  });
}

function getConvexPool(triangles: Triangle[]): ConvexCollider {
  let pooled = convexPoolBySource.get(triangles);
  if (!pooled || pooled.triangles.length !== triangles.length) {
    const worldTris = new Array<Triangle>(triangles.length);
    const planes = new Array<Plane>(triangles.length);
    for (let i = 0; i < triangles.length; i++) {
      worldTris[i] = new Triangle();
      planes[i] = new Plane();
    }
    pooled = { bounds: new Box3(), triangles: worldTris, planes };
    convexPoolBySource.set(triangles, pooled);
  }
  return pooled;
}

function originalHulls(): LocalHull[] {
  if (localHulls) return localHulls;
  const registry = originalObstacleRegistry();
  const asset = registry.manifest.assets.find(a => a.field === 'collapsingCrateVisual');
  if (!asset) throw new Error('Original collapse collider source was not loaded.');
  hullByNode.clear();
  localHulls = asset.colliders.filter(c => c.enabled && !c.isTrigger).map(c => {
    if (c.type !== 'MeshCollider' || !c.convex || !c.mesh) throw new Error('Expected the original convex MeshCollider.');
    const input = registry.manifest.meshes[c.mesh];
    const bytes = Uint8Array.from(atob(input.positions), x => x.charCodeAt(0));
    const values = new Float32Array(bytes.buffer), points: Vector3[] = [];
    for (let i = 0; i < values.length; i += 3) points.push(new Vector3(values[i], values[i + 1], values[i + 2]));
    const triangles = convexTriangles(points);
    // Pre-allocate the per-hull Triangle/Plane/Box3 pool during asset prep so substeps allocate zero objects.
    getConvexPool(triangles);
    const hull: LocalHull = { node: c.node, triangles };
    hullByNode.set(c.node, hull);
    return hull;
  });
  return localHulls;
}

function findBodyIndex(clip: OriginalCollapseBake, node: number, hint = -1): number {
  const bodies = clip.bodies;
  if (hint >= 0 && hint < bodies.length && bodies[hint].node === node) return hint;
  for (let i = 0; i < bodies.length; i++) {
    if (bodies[i].node === node) return i;
  }
  throw new Error('Original collider/body correspondence changed.');
}

export function transformedConvex(triangles: Triangle[], transform: Matrix4): ConvexCollider {
  const pooled = getConvexPool(triangles);
  const { bounds, triangles: world, planes } = pooled;
  bounds.makeEmpty();
  for (let i = 0; i < triangles.length; i++) {
    const src = triangles[i];
    const dst = world[i];
    dst.a.copy(src.a).applyMatrix4(transform);
    dst.b.copy(src.b).applyMatrix4(transform);
    dst.c.copy(src.c).applyMatrix4(transform);
    bounds.expandByPoint(dst.a);
    bounds.expandByPoint(dst.b);
    bounds.expandByPoint(dst.c);
    dst.getPlane(planes[i]);
  }
  return pooled;
}

/** Pure sampled physics: original Unity root coordinates, independent of
 * render mirroring/curved-world. Returned array and collider pools are reused across calls. */
export function collapseConvexes(clip: OriginalCollapseBake, elapsed: number): ConvexCollider[] {
  const hulls = originalHulls();
  convexListPool.length = hulls.length;
  for (let i = 0; i < hulls.length; i++) {
    const hull = hulls[i];
    const bodyIndex = findBodyIndex(clip, hull.node, i);
    sampleOriginalCollapseBodyTransform(clip, bodyIndex, elapsed, position, rotation, scale);
    matrix.compose(position, rotation, scale);
    convexListPool[i] = transformedConvex(hull.triangles, matrix);
  }
  return convexListPool;
}

export function collapseBounds(clip: OriginalCollapseBake, elapsed: number, out?: ColliderBox[]): ColliderBox[] {
  const count = clip.colliders.length;
  const boxes = out ?? new Array<ColliderBox>(count);
  boxes.length = count;
  for (let i = 0; i < count; i++) {
    sampleOriginalCollapseColliderAabb(clip, i, elapsed, minVec, maxVec);
    const x = (minVec.x + maxVec.x) * .5;
    const y = (minVec.y + maxVec.y) * .5;
    const z = (minVec.z + maxVec.z) * .5;
    const hx = (maxVec.x - minVec.x) * .5 + .001;
    const hy = (maxVec.y - minVec.y) * .5 + .001;
    const hz = (maxVec.z - minVec.z) * .5 + .001;
    const existing = boxes[i];
    if (existing) {
      existing.x = x; existing.y = y; existing.z = z;
      existing.hx = hx; existing.hy = hy; existing.hz = hz;
    } else {
      boxes[i] = { x, y, z, hx, hy, hz };
    }
  }
  return boxes;
}

const placementEnvelopes = new WeakMap<OriginalCollapseBake, ColliderBox[]>();

export function collapsePlacementBoxes(clip: OriginalCollapseBake): readonly ColliderBox[] {
  const cached = placementEnvelopes.get(clip);
  if (cached) return cached;
  const count = clip.colliders.length;
  const boxes = Array.from({ length: count }, (_, collider) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = collider * 6; i < clip.aabbs.length; i += count * 6) {
      for (let axis = 0; axis < 3; axis++) {
        lo[axis] = Math.min(lo[axis], clip.aabbs[i + axis]);
        hi[axis] = Math.max(hi[axis], clip.aabbs[i + axis + 3]);
      }
    }
    return {
      x: (lo[0] + hi[0]) * .5, y: (lo[1] + hi[1]) * .5, z: (lo[2] + hi[2]) * .5,
      hx: (hi[0] - lo[0]) * .5 + .10, hy: (hi[1] - lo[1]) * .5 + .10, hz: (hi[2] - lo[2]) * .5 + .10,
    };
  });
  placementEnvelopes.set(clip, boxes);
  return boxes;
}

/** Cook once during resource preparation, never on the first encounter. */
export function prepareOriginalCollapseCollision(): void { originalHulls(); }

export function boxIntersectsConvex(box: Box3, collider: ConvexCollider): boolean {
  if (!box.intersectsBox(collider.bounds)) return false;
  const triangles = collider.triangles;
  for (let i = 0; i < triangles.length; i++) {
    if (triangles[i].intersectsBox(box)) return true;
  }
  box.getCenter(boxCenter);
  const planes = collider.planes;
  for (let i = 0; i < planes.length; i++) {
    if (planes[i].distanceToPoint(boxCenter) > 1e-8) return false;
  }
  return true;
}

/** Match PlayerController.CanStand's original OverlapBox upper volume. */
export function upperBoxHitsOriginalCollapse(
  obstacle: ObstacleEntity, lateral: number, distance: number, feet: number,
  lowerHeight: number, upperHeight: number, radius: number, ahead: number,
): boolean {
  const state = obstacle.collapse;
  if (!state) return false;
  const clip = selectedOriginalCollapseBake(state.sourceLane, state.targetLane);
  const elapsed = state.phase === 'stacked' ? 0 : state.sampledElapsed;
  const cx = lateral - obstacle.x, cz = obstacle.distance - distance;
  const qMinX = cx - radius, qMinY = feet + lowerHeight, qMinZ = cz - ahead - radius;
  const qMaxX = cx + radius, qMaxY = feet + upperHeight, qMaxZ = cz + radius;

  // Broad-phase AABB guard before transforming or testing 676 convex triangles.
  const bounds = collapseBounds(clip, elapsed, broadPhaseBoxes);
  broadPhaseMask.length = bounds.length;
  let anyCandidate = false;
  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i];
    const px = b.hx + BROADPHASE_PAD, py = b.hy + BROADPHASE_PAD, pz = b.hz + BROADPHASE_PAD;
    if (qMaxX < b.x - px || qMinX > b.x + px
      || qMaxY < b.y - py || qMinY > b.y + py
      || qMaxZ < b.z - pz || qMinZ > b.z + pz) {
      broadPhaseMask[i] = 0;
    } else {
      broadPhaseMask[i] = 1;
      anyCandidate = true;
    }
  }
  if (!anyCandidate) return false;

  queryBox.min.set(qMinX, qMinY, qMinZ);
  queryBox.max.set(qMaxX, qMaxY, qMaxZ);
  originalHulls();
  for (let i = 0; i < bounds.length; i++) {
    if (!broadPhaseMask[i]) continue;
    const colInfo = clip.colliders[i];
    const hull = hullByNode.get(colInfo.node);
    if (!hull) throw new Error('Original collider/body correspondence changed.');
    const bodyIndex = findBodyIndex(clip, hull.node, colInfo.body);
    sampleOriginalCollapseBodyTransform(clip, bodyIndex, elapsed, position, rotation, scale);
    matrix.compose(position, rotation, scale);
    const collider = transformedConvex(hull.triangles, matrix);
    if (boxIntersectsConvex(queryBox, collider)) return true;
  }
  return false;
}

const edge1 = new Vector3(), edge2 = new Vector3(), delta = new Vector3();
/** Squared distance between two closed segments, including zero-length ones. */
export function segmentDistanceSquared(a: Vector3, b: Vector3, c: Vector3, d: Vector3): number {
  edge1.subVectors(b, a); edge2.subVectors(d, c); delta.subVectors(a, c);
  const aa = edge1.lengthSq(), ee = edge2.lengthSq(), ff = edge2.dot(delta), epsilon = 1e-14;
  let s: number, t: number;
  if (aa <= epsilon && ee <= epsilon) return delta.lengthSq();
  if (aa <= epsilon) { s = 0; t = Math.max(0, Math.min(1, ff / ee)); }
  else {
    const cc = edge1.dot(delta);
    if (ee <= epsilon) { t = 0; s = Math.max(0, Math.min(1, -cc / aa)); }
    else {
      const bb = edge1.dot(edge2), denominator = aa * ee - bb * bb;
      s = denominator > epsilon ? Math.max(0, Math.min(1, (bb * ff - cc * ee) / denominator)) : 0;
      t = (bb * s + ff) / ee;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -cc / aa)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (bb - cc) / aa)); }
    }
  }
  return delta.addScaledVector(edge1, s).addScaledVector(edge2, -t).lengthSq();
}

const ray = new Ray(), direction = new Vector3(), hit = new Vector3(), nearest = new Vector3();
export function capsuleIntersectsConvex(a: Vector3, b: Vector3, radius: number, collider: ConvexCollider): boolean {
  const box = collider.bounds, r2 = radius * radius;
  const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  // Axis is vertical in the route frame. Its radius is not added twice.
  const dx = Math.max(box.min.x - a.x, a.x - box.max.x, 0);
  const dz = Math.max(box.min.z - a.z, a.z - box.max.z, 0);
  const dy = Math.max(box.min.y - maxY, minY - box.max.y, 0);
  if (dx * dx + dy * dy + dz * dz >= r2) return false;
  const planes = collider.planes;
  let aInside = true, bInside = true;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    if (aInside && p.distanceToPoint(a) > 1e-8) aInside = false;
    if (bInside && p.distanceToPoint(b) > 1e-8) bInside = false;
    if (!aInside && !bInside) break;
  }
  if (aInside || bInside) return true;
  const length = direction.subVectors(b, a).length();
  if (length > 1e-12) ray.set(a, direction.multiplyScalar(1 / length));
  const triangles = collider.triangles;
  for (let i = 0; i < triangles.length; i++) {
    const t = triangles[i];
    if (length > 1e-12 && ray.intersectTriangle(t.a, t.b, t.c, false, hit)
      && hit.distanceToSquared(a) <= length * length + 1e-10) return true;
    if (t.closestPointToPoint(a, nearest).distanceToSquared(a) < r2
      || t.closestPointToPoint(b, nearest).distanceToSquared(b) < r2
      || segmentDistanceSquared(a, b, t.a, t.b) < r2
      || segmentDistanceSquared(a, b, t.b, t.c) < r2
      || segmentDistanceSquared(a, b, t.c, t.a) < r2) return true;
  }
  return false;
}

const low = new Vector3(), high = new Vector3();
/** Preserve virtual-route coordinates: +local Z is ahead of the obstacle,
 * therefore localZ = obstacle.distance - runner.distance. */
export function capsuleHitsOriginalCollapse(
  obstacle: ObstacleEntity, lateral: number, distance: number, feet: number, height: number,
  radius: number, substepSeconds = 0,
): boolean {
  const state = obstacle.collapse;
  if (!state) return false;
  const clip = selectedOriginalCollapseBake(state.sourceLane, state.targetLane);
  const elapsed = state.phase === 'stacked' ? 0 : state.sampledElapsed + substepSeconds;
  low.set(lateral - obstacle.x, feet + radius, obstacle.distance - distance);
  high.copy(low); high.y = Math.max(low.y, feet + height - radius);

  // Broad-phase AABB guard before transforming or testing 676 convex triangles.
  const bounds = collapseBounds(clip, elapsed, broadPhaseBoxes);
  broadPhaseMask.length = bounds.length;
  const r2 = radius * radius;
  let anyCandidate = false;
  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i];
    const px = b.hx + BROADPHASE_PAD, py = b.hy + BROADPHASE_PAD, pz = b.hz + BROADPHASE_PAD;
    const dx = Math.max((b.x - px) - low.x, low.x - (b.x + px), 0);
    const dz = Math.max((b.z - pz) - low.z, low.z - (b.z + pz), 0);
    const dy = Math.max((b.y - py) - high.y, low.y - (b.y + py), 0);
    if (dx * dx + dy * dy + dz * dz >= r2) {
      broadPhaseMask[i] = 0;
    } else {
      broadPhaseMask[i] = 1;
      anyCandidate = true;
    }
  }
  if (!anyCandidate) return false;

  originalHulls();
  for (let i = 0; i < bounds.length; i++) {
    if (!broadPhaseMask[i]) continue;
    const colInfo = clip.colliders[i];
    const hull = hullByNode.get(colInfo.node);
    if (!hull) throw new Error('Original collider/body correspondence changed.');
    const bodyIndex = findBodyIndex(clip, hull.node, colInfo.body);
    sampleOriginalCollapseBodyTransform(clip, bodyIndex, elapsed, position, rotation, scale);
    matrix.compose(position, rotation, scale);
    const collider = transformedConvex(hull.triangles, matrix);
    if (capsuleIntersectsConvex(low, high, radius, collider)) return true;
  }
  return false;
}

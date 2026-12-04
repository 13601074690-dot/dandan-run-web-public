import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { MeshBVH, CENTER, type HitPointInfo } from 'three-mesh-bvh';

/** Posed vertices in one coordinate frame. The source buffers are never changed. */
export interface CaptureSurfacePart {
  name?: string;
  positions: ArrayLike<number>;
  indices?: ArrayLike<number> | null;
  regions?: readonly string[];
}

export interface CaptureSurfaceFilter {
  excludeRegions?: readonly string[];
  /** Default false: preserve triangles shared with a protected body region. */
  excludeIfAny?: boolean;
}

type Surface = {
  name: string;
  sourcePartIndex: number;
  geometry: BufferGeometry;
  tree: MeshBVH;
  bounds: Box3;
  samples: Vector3[];
  sampleIndices: number[];
};

export interface CaptureSurfaceResult {
  intersects: boolean;
  surfaceIntersection: boolean;
  contained: boolean;
  partName: string | null;
  probePartName: string | null;
}

const IDENTITY = new Matrix4();
const DIRECTIONS = [new Vector3(1, .371, .183).normalize(), new Vector3(.271, 1, .419).normalize(), new Vector3(.213, .347, 1).normalize()];

function makeSurfaces(parts: readonly CaptureSurfacePart[], origin: Vector3, options: CaptureSurfaceFilter): Surface[] {
  const excluded = new Set(options.excludeRegions ?? []);
  const result: Surface[] = [];
  for (const [partIndex, part] of parts.entries()) {
    const vertices = Math.floor(part.positions.length / 3), input = part.indices;
    const count = input?.length ?? vertices;
    const index: number[] = [];
    const used = new Set<number>();
    const representatives = new Map<string, number>();
    for (let at = 0; at + 2 < count; at += 3) {
      const a = input ? input[at] : at, b = input ? input[at + 1] : at + 1, c = input ? input[at + 2] : at + 2;
      const flags = [a, b, c].map(v => excluded.has(part.regions?.[v] ?? ''));
      if (options.excludeIfAny ? flags.some(Boolean) : flags.every(Boolean)) continue;
      if (a >= vertices || b >= vertices || c >= vertices) throw Error('抓捕表面索引越界');
      index.push(a, b, c);
      for (const v of [a, b, c]) {
        used.add(v);
        const region = part.regions?.[v] ?? 'surface';
        if (!representatives.has(region)) representatives.set(region, v);
      }
    }
    if (!index.length) continue;
    const positions = new Float32Array(vertices * 3);
    for (let v = 0; v < vertices; v++) {
      positions[v * 3] = part.positions[v * 3] - origin.x;
      positions[v * 3 + 1] = part.positions[v * 3 + 1] - origin.y;
      positions[v * 3 + 2] = part.positions[v * 3 + 2] - origin.z;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const tree = new MeshBVH(geometry, { strategy: CENTER, targetLeafSize: 10, indirect: true });
    geometry.boundsTree = tree;
    const bounds = tree.getBoundingBox(new Box3());
    // Surface intersection is exhaustive. These additional samples catch a
    // closed component wholly inside another without crossing its boundary.
    const sampleIndices = new Set(representatives.values());
    const usedIndices = Array.from(used), stride = Math.max(1, Math.floor(usedIndices.length / 16));
    for (let i = 0; i < usedIndices.length && sampleIndices.size < 32; i += stride) sampleIndices.add(usedIndices[i]);
    const sampleIndexList = Array.from(sampleIndices);
    const samples = sampleIndexList.map(v => new Vector3().fromArray(positions, v * 3));
    result.push({ name: part.name ?? `part-${partIndex}`, sourcePartIndex: partIndex, geometry, tree, bounds, samples, sampleIndices: sampleIndexList });
  }
  return result;
}

function centre(parts: readonly CaptureSurfacePart[]): Vector3 {
  const bounds = new Box3(), point = new Vector3();
  for (const part of parts) for (let at = 0; at + 2 < part.positions.length; at += 3) bounds.expandByPoint(point.fromArray(part.positions, at));
  return bounds.isEmpty() ? new Vector3() : bounds.getCenter(point);
}

function inside(surface: Surface, point: Vector3, boundaryTolerance = .0005): boolean {
  if (!surface.bounds.containsPoint(point)) return false;
  const closest: HitPointInfo = { point: new Vector3(), distance: Infinity, faceIndex: -1 };
  const nearest = surface.tree.closestPointToPoint(point, closest, 0, boundaryTolerance);
  if (nearest && nearest.distance <= boundaryTolerance) return false;
  let oddVotes = 0;
  for (const direction of DIRECTIONS) {
    const hits = surface.tree.raycast(new Ray(point, direction), DoubleSide, boundaryTolerance, Infinity);
    hits.sort((a, b) => a.distance - b.distance);
    let count = 0, last = -Infinity;
    for (const hit of hits) if (hit.distance - last > .0001) { count++; last = hit.distance; }
    if (count % 2) oddVotes++;
  }
  return oddVotes >= 2;
}

/** One fixed NPC pose. Reuse it for all candidate root transforms. */
export class CaptureSurfaceProbe {
  readonly origin: Vector3;
  readonly surfaces: Surface[];
  constructor(parts: readonly CaptureSurfacePart[], filter: CaptureSurfaceFilter = {}) {
    this.origin = centre(parts);
    this.surfaces = makeSurfaces(parts, this.origin, filter);
  }
  /** Update an IK-modified pose with exactly the same part order, topology and
   * region filter as construction. The local origin stays fixed, so the root
   * transform supplied to check() retains the same meaning. */
  update(parts: readonly CaptureSurfacePart[]): void {
    for (const surface of this.surfaces) {
      const input = parts[surface.sourcePartIndex];
      const positions = surface.geometry.getAttribute('position');
      if (!input || input.positions.length !== positions.count * 3) throw Error('抓捕探针姿态拓扑发生变化');
      for (let vertex = 0; vertex < positions.count; vertex++) {
        positions.setXYZ(vertex, input.positions[vertex * 3] - this.origin.x,
          input.positions[vertex * 3 + 1] - this.origin.y, input.positions[vertex * 3 + 2] - this.origin.z);
      }
      positions.needsUpdate = true;
      surface.tree.refit();
      surface.tree.getBoundingBox(surface.bounds);
      surface.geometry.boundingBox = surface.bounds.clone();
      for (let i = 0; i < surface.samples.length; i++) surface.samples[i].fromBufferAttribute(positions, surface.sampleIndices[i]);
    }
  }
  dispose(): void { for (const surface of this.surfaces) surface.geometry.dispose(); }
}

/** Actual posed triangle queries via three-mesh-bvh, independent of runtime skins.
 * Avatar vertices are supplied in world coordinates. Probe vertices can be in
 * any common local frame; probeToWorld maps that frame into the same world.
 * Geometry and BVHs are built once per capture preparation, never per frame.
 */
export class CaptureSurfaceCollision {
  readonly origin: Vector3;
  private readonly surfaces: Surface[];
  private readonly transform = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly toOrigin = new Matrix4();
  private readonly fromProbeOrigin = new Matrix4();
  private readonly bounds = new Box3();
  private readonly point = new Vector3();

  constructor(avatarParts: readonly CaptureSurfacePart[]) {
    this.origin = centre(avatarParts);
    this.surfaces = makeSurfaces(avatarParts, this.origin, {});
    this.toOrigin.makeTranslation(-this.origin.x, -this.origin.y, -this.origin.z);
  }

  createProbe(parts: readonly CaptureSurfacePart[], filter: CaptureSurfaceFilter = {}): CaptureSurfaceProbe {
    return new CaptureSurfaceProbe(parts, filter);
  }

  check(probe: CaptureSurfaceProbe, probeToWorld: Matrix4 = IDENTITY, containment = true): CaptureSurfaceResult {
    this.fromProbeOrigin.makeTranslation(probe.origin.x, probe.origin.y, probe.origin.z);
    this.transform.copy(this.toOrigin).multiply(probeToWorld).multiply(this.fromProbeOrigin);
    this.inverse.copy(this.transform).invert();
    for (const own of probe.surfaces) {
      this.bounds.copy(own.bounds).applyMatrix4(this.transform);
      for (const target of this.surfaces) {
        if (!target.bounds.intersectsBox(this.bounds)) continue;
        if (target.tree.intersectsGeometry(own.geometry, this.transform)) {
          return { intersects: true, surfaceIntersection: true, contained: false, partName: target.name, probePartName: own.name };
        }
        if (!containment) continue;
        for (const sample of own.samples) if (inside(target, this.point.copy(sample).applyMatrix4(this.transform))) {
          return { intersects: true, surfaceIntersection: false, contained: true, partName: target.name, probePartName: own.name };
        }
        for (const sample of target.samples) if (inside(own, this.point.copy(sample).applyMatrix4(this.inverse))) {
          return { intersects: true, surfaceIntersection: false, contained: true, partName: target.name, probePartName: own.name };
        }
      }
    }
    return { intersects: false, surfaceIntersection: false, contained: false, partName: null, probePartName: null };
  }

  containsPoint(worldPoint: Vector3): boolean {
    this.point.copy(worldPoint).sub(this.origin);
    return this.surfaces.some(surface => inside(surface, this.point));
  }

  /** Nearest physical skin support along a world ray. Returned triangle and
   * point are in world space; normal faces against the incoming ray. */
  raycast(origin: Vector3, direction: Vector3): { point: Vector3; normal: Vector3; triangle: Triangle } | null {
    if (direction.lengthSq() < 1e-16) return null;
    const ray = new Ray(origin.clone().sub(this.origin), direction.clone().normalize());
    let nearest = Infinity;
    let result: { point: Vector3; normal: Vector3; triangle: Triangle } | null = null;
    for (const surface of this.surfaces) {
      const hit = surface.tree.raycastFirst(ray, DoubleSide, 0, nearest);
      if (!hit || hit.distance >= nearest) continue;
      const position = surface.geometry.getAttribute('position');
      const index = surface.geometry.index;
      const faceOffset = (hit.faceIndex ?? 0) * 3;
      const a = hit.face?.a ?? (index ? index.getX(faceOffset) : faceOffset);
      const b = hit.face?.b ?? (index ? index.getX(faceOffset + 1) : faceOffset + 1);
      const c = hit.face?.c ?? (index ? index.getX(faceOffset + 2) : faceOffset + 2);
      const triangle = new Triangle(new Vector3().fromBufferAttribute(position, a).add(this.origin),
        new Vector3().fromBufferAttribute(position, b).add(this.origin), new Vector3().fromBufferAttribute(position, c).add(this.origin));
      const normal = triangle.getNormal(new Vector3());
      if (normal.dot(ray.direction) > 0) normal.negate();
      nearest = hit.distance;
      result = { point: hit.point.clone().add(this.origin), normal, triangle };
    }
    return result;
  }

  dispose(): void { for (const surface of this.surfaces) surface.geometry.dispose(); }
}

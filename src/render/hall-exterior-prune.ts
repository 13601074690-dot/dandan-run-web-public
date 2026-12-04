import { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Mesh, Vector3 } from 'three';

// Interior + curtain-wall envelope of NativeHallMobile / NativeHallMatched in hall-local
// Three.js coordinates (before uniform loop-hall scaling).
// - Interior floor sits at y = 0.0 (slab underside ~ -0.10).
// - Everything below y = -0.10 (piers, curved highways, submerged ruins, HAAVK water sign)
//   is stripped non-destructively at load time while preserving the hall's exterior curtain
//   walls, side rooms, and wall-breach backdrop above y = -0.10.
// - Triangles straddling y = -0.10 are clipped cleanly onto the floor plane so bottom edges
//   stay razor-straight instead of showing jagged sawtooth bites.
const HALL_ROOTS = new Set(['NativeHallMobile', 'NativeHallMatched']);
const EXTERIOR_ONLY_MATERIALS = new Set([
  'M_EFX_NewBlockArea',
  'MI_H_Industrial_Container_Decal_01',
]);

const FLOOR_CLIP_Y = -0.10;
const CENTRAL_FLOOR_CLIP_Y = -0.65;
const CENTRAL_ABS_X = 22.8;
const CENTRAL_MIN_Z_CUT = -10.5;
const CENTRAL_MAX_Z_CUT = 13.5;

function clipYFor(x: number, z: number): number {
  if (Math.abs(x) < CENTRAL_ABS_X && z >= CENTRAL_MIN_Z_CUT && z <= CENTRAL_MAX_Z_CUT) {
    return CENTRAL_FLOOR_CLIP_Y;
  }
  return FLOOR_CLIP_Y;
}

function isOutsideMessySouthNorth(x: number, z: number): boolean {
  return Math.abs(x) < CENTRAL_ABS_X && (z < CENTRAL_MIN_Z_CUT || z > CENTRAL_MAX_Z_CUT);
}

interface AttrWriter {
  name: string;
  src: BufferAttribute | InterleavedBufferAttribute;
  itemSize: number;
  normalized: boolean;
  out: number[];
}

function pushLerpedVertex(writers: AttrWriter[], a: number, b: number, t: number): void {
  for (const w of writers) {
    const { src, itemSize, out } = w;
    if (itemSize === 1) {
      out.push(src.getX(a) + (src.getX(b) - src.getX(a)) * t);
    } else if (itemSize === 2) {
      out.push(
        src.getX(a) + (src.getX(b) - src.getX(a)) * t,
        src.getY(a) + (src.getY(b) - src.getY(a)) * t,
      );
    } else if (itemSize === 3) {
      out.push(
        src.getX(a) + (src.getX(b) - src.getX(a)) * t,
        src.getY(a) + (src.getY(b) - src.getY(a)) * t,
        src.getZ(a) + (src.getZ(b) - src.getZ(a)) * t,
      );
    } else {
      out.push(
        src.getX(a) + (src.getX(b) - src.getX(a)) * t,
        src.getY(a) + (src.getY(b) - src.getY(a)) * t,
        src.getZ(a) + (src.getZ(b) - src.getZ(a)) * t,
        src.getW(a) + (src.getW(b) - src.getW(a)) * t,
      );
    }
  }
}

/**
 * Strip all exterior & below-hall geometry from NativeHallMobile & NativeHallMatched,
 * cleanly plane-clipping triangles straddling the floor slab (`y = -0.10`).
 */
export function pruneHallExteriorGeometry(mesh: Mesh): number {
  if (!HALL_ROOTS.has(mesh.parent?.name ?? '')) return 0;

  const material = mesh.material;
  const matName = Array.isArray(material) ? (material[0]?.name ?? '') : (material?.name ?? '');
  if (EXTERIOR_ONLY_MATERIALS.has(matName)) {
    const index = mesh.geometry.getIndex();
    const removed = index ? Math.floor(index.count / 3) : 0;
    mesh.visible = false;
    mesh.userData.prunedExteriorTriangles = removed;
    return removed;
  }

  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined;
  if (!index || !position) return 0;

  const p0 = new Vector3();
  const p1 = new Vector3();
  const p2 = new Vector3();
  const keptIndices: number[] = [];
  const clippedTris: Array<[number, number, number, number, number, number, number]> = []; // [i0, i1, i2, y0, y1, y2, clipY]
  let removed = 0;

  for (let offset = 0; offset < index.count; offset += 3) {
    const i0 = index.getX(offset);
    const i1 = index.getX(offset + 1);
    const i2 = index.getX(offset + 2);
    p0.fromBufferAttribute(position, i0).applyMatrix4(mesh.matrixWorld);
    p1.fromBufferAttribute(position, i1).applyMatrix4(mesh.matrixWorld);
    p2.fromBufferAttribute(position, i2).applyMatrix4(mesh.matrixWorld);

    const cx = (p0.x + p1.x + p2.x) / 3;
    const cz = (p0.z + p1.z + p2.z) / 3;
    if (
      isOutsideMessySouthNorth(cx, cz)
      || (isOutsideMessySouthNorth(p0.x, p0.z) && isOutsideMessySouthNorth(p1.x, p1.z) && isOutsideMessySouthNorth(p2.x, p2.z))
    ) {
      removed++;
      continue;
    }

    const clipY = clipYFor(cx, cz);
    const maxY = Math.max(p0.y, p1.y, p2.y);
    const minY = Math.min(p0.y, p1.y, p2.y);
    if (maxY < clipY) {
      removed++;
      continue;
    }

    if (minY < clipY) {
      // Straddles the floor plane: queue for clean plane-clipping onto y = clipY!
      clippedTris.push([i0, i1, i2, p0.y, p1.y, p2.y, clipY]);
      continue;
    }

    keptIndices.push(i0, i1, i2);
  }

  if (removed === 0 && clippedTris.length === 0) return 0;

  if (keptIndices.length === 0 && clippedTris.length === 0) {
    mesh.visible = false;
    mesh.userData.prunedExteriorTriangles = removed;
    return removed;
  }

  if (clippedTris.length === 0) {
    geometry.setIndex(new BufferAttribute(new Uint32Array(keptIndices), 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    mesh.userData.prunedExteriorTriangles = removed;
    return removed;
  }

  // Append newly clipped vertices onto cloned attribute buffers so kept triangles stay indexed
  // AND straddling triangles get razor-straight edges at y = FLOOR_CLIP_Y!
  const writers: AttrWriter[] = [];
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    if (!(attr instanceof BufferAttribute) && !(attr instanceof InterleavedBufferAttribute)) continue;
    writers.push({
      name,
      src: attr,
      itemSize: attr.itemSize,
      normalized: attr.normalized,
      out: [],
    });
  }

  const baseVertexCount = position.count;
  let nextVertex = baseVertexCount;

  for (const [i0, i1, i2, y0, y1, y2, clipY] of clippedTris) {
    const verts: Array<{ idx: number; y: number; above: boolean }> = [
      { idx: i0, y: y0, above: y0 >= clipY },
      { idx: i1, y: y1, above: y1 >= clipY },
      { idx: i2, y: y2, above: y2 >= clipY },
    ];
    // Sutherland-Hodgman polygon clip against y >= clipY
    const poly: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = verts[e];
      const b = verts[(e + 1) % 3];
      if (a.above) poly.push(a.idx);
      if (a.above !== b.above) {
        const denom = b.y - a.y;
        const t = Math.abs(denom) > 1e-6 ? (clipY - a.y) / denom : 0.5;
        pushLerpedVertex(writers, a.idx, b.idx, t);
        poly.push(nextVertex++);
      }
    }
    if (poly.length === 3) {
      keptIndices.push(poly[0], poly[1], poly[2]);
    } else if (poly.length === 4) {
      keptIndices.push(poly[0], poly[1], poly[2], poly[0], poly[2], poly[3]);
    }
  }

  const rebuilt = new BufferGeometry();
  const addedCount = nextVertex - baseVertexCount;
  for (const w of writers) {
    const totalFloats = (baseVertexCount + addedCount) * w.itemSize;
    const merged = new Float32Array(totalFloats);
    // Copy existing attribute values as float32 (converting normalized integers cleanly)
    let cursor = 0;
    for (let i = 0; i < baseVertexCount; i++) {
      merged[cursor++] = w.src.getX(i);
      if (w.itemSize >= 2) merged[cursor++] = w.src.getY(i);
      if (w.itemSize >= 3) merged[cursor++] = w.src.getZ(i);
      if (w.itemSize >= 4) merged[cursor++] = w.src.getW(i);
    }
    for (let i = 0; i < w.out.length; i++) merged[cursor++] = w.out[i];
    rebuilt.setAttribute(w.name, new BufferAttribute(merged, w.itemSize));
  }
  rebuilt.setIndex(new BufferAttribute(new Uint32Array(keptIndices), 1));
  rebuilt.computeBoundingBox();
  rebuilt.computeBoundingSphere();
  geometry.dispose();
  mesh.geometry = rebuilt;
  mesh.userData.prunedExteriorTriangles = removed;
  return removed;
}

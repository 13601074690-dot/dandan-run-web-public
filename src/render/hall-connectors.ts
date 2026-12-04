import { BoxGeometry, Float32BufferAttribute, Group, Material, Mesh } from 'three';
import { CORRIDOR_CEILING_LIFT } from './corridor';

// Source prefab port coordinates, after the Unity -> Three.js X reflection.
const PORT_X = 25.5357475;
const PORT_Z = 10.273984;
const NATIVE_CEILING = 5.468;
const WALKWAY_SOFFIT = 5.32 + CORRIDOR_CEILING_LIFT;

/** Close the height step at the two hall mouths, without moving the hall. */
export function repairHallConnectors(hall: Group, entry: number, scale: number, far = PORT_Z): void {
  let wall: Material | undefined;
  hall.traverse(object => {
    if (!(object as Mesh).isMesh || wall) return;
    const materials = Array.isArray((object as Mesh).material) ? (object as Mesh).material as Material[] : [(object as Mesh).material as Material];
    wall = materials.find(material => material.name === 'MI_NRMAC_ATLAS_000SC2');
  });
  if (!wall) throw new Error('Native hall wall material is required for connector closure');
  const repairs = new Group();
  repairs.name = 'hall-connector-repairs';
  const panel = (name: string, width: number, height: number, depth: number, x: number, y: number, z: number): void => {
    const geometry = new BoxGeometry(width, height, depth, Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale)), 1);
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
    // Use the same concrete wall tile as the source corridor (column 0,
    // row 12 of its 16x16 atlas), including the source 4px tile padding.
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (4 + uv.getX(i) * 120) / 2048, (1540 + uv.getY(i) * 120) / 2048);
    const mesh = new Mesh(geometry, wall);
    mesh.name = name;
    mesh.position.set(x, y, z);
    repairs.add(mesh);
  };
  const low = WALKWAY_SOFFIT / scale;
  const high = NATIVE_CEILING + 0.04;
  for (const side of [-1, 1]) {
    // The source hall is uniformly scaled, so its roof sits at 11.69m while
    // the straight walkway roof stays at 5.48m. This bulkhead closes the
    // vertical opening above the passage; the original high roof is retained.
    panel(`hall-port-${side}-upper-closure`, 9.5 / scale, high - low, 0.48 / scale,
      side * PORT_X, (low + high) / 2, side * far);
  }
  // Only the entry has reversed wall/glass handedness. Infill the exact flat
  // glass bay on its left with the native wall finish. The opposite (exit)
  // window, the corner beyond this bay and every furniture instance stay put.
  const side = entry === 0 ? -1 : 1;
  if (far === PORT_Z) {
    const zMin = side < 0 ? -10.273984 : 5.519;
    const zMax = side < 0 ? -5.499 : 10.293;
    panel('hall-entry-solid-wall', 0.032, 5.147, zMax - zMin,
      side * (23.524 + 0.018), 2.672, (zMin + zMax) / 2);
  } else {
    // The incoming native glass is on the opposite side to the generic kit.
    // A short closed link outside the original section resolves that change.
    const depth = 2.4 / scale;
    panel('hall-entry-closed-link', 0.08 / scale, low, depth,
      side * (PORT_X + 2.012), low / 2, side * (far + depth / 2));
  }
  hall.add(repairs);
  // The narrow side door leads to an authored enclosed storage room.
  // Preserve all native room walls, ceiling, floor and crates behind it.
}

/** These added geometries are per instance; their source wall material is shared. */
export function disposeHallConnectors(hall: Group): void {
  const repairs = hall.getObjectByName('hall-connector-repairs');
  if (!repairs) return;
  repairs.traverse(object => { if ((object as Mesh).isMesh) (object as Mesh).geometry.dispose(); });
  repairs.removeFromParent();
}

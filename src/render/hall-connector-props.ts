import { BufferAttribute, Mesh, Vector3 } from 'three';

// The source export clipped this one vending machine at the connector seam:
// SM-H-Government-Office-CoffeeMachine-01-ATLASSC2.046, 113 triangles.
// Its name was lost when the GLB merged furniture by material. These bounds
// identify that instance in the hall's Three.js coordinates, before hall
// placement/scaling. Other vending machines and the archival GLB stay intact.
const MIN = new Vector3(-27.53, -0.01, -10.285);
const MAX = new Vector3(-26.45, 2.42, -9.13);
const FRAGMENT_TRIANGLES = 113;

export function removeHallConnectorVendingFragment(mesh: Mesh): number {
  if (!['NativeHallMobile', 'NativeHallMatched'].includes(mesh.parent?.name ?? '')) return 0;
  const material = mesh.material;
  if (Array.isArray(material) || material.name !== 'MI_Emission_ATLAS_000SC2') return 0;

  const geometry = mesh.geometry;
  const index = geometry.getIndex();
  const position = geometry.getAttribute('position');
  if (!index || !position) return 0;

  const point = new Vector3();
  const inside = (vertex: number): boolean => {
    point.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld);
    return point.x >= MIN.x && point.x <= MAX.x
      && point.y >= MIN.y && point.y <= MAX.y
      && point.z >= MIN.z && point.z <= MAX.z;
  };
  const faces = new Set<number>();
  for (let offset = 0; offset < index.count; offset += 3) {
    if (inside(index.getX(offset)) && inside(index.getX(offset + 1)) && inside(index.getX(offset + 2))) {
      faces.add(offset);
    }
  }
  // Refuse to broaden the removal if a future asset changes this region.
  if (faces.size !== FRAGMENT_TRIANGLES) return 0;

  const kept = new Uint32Array(index.count - FRAGMENT_TRIANGLES * 3);
  let cursor = 0;
  for (let offset = 0; offset < index.count; offset += 3) {
    if (faces.has(offset)) continue;
    kept[cursor++] = index.getX(offset);
    kept[cursor++] = index.getX(offset + 1);
    kept[cursor++] = index.getX(offset + 2);
  }
  const cleaned = geometry.clone();
  cleaned.setIndex(new BufferAttribute(kept, 1));
  mesh.geometry = cleaned;
  mesh.userData.removedConnectorVendingTriangles = FRAGMENT_TRIANGLES;
  return FRAGMENT_TRIANGLES;
}

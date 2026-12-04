import { BufferAttribute, Mesh, MeshStandardMaterial, type Group } from 'three';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

// Eight source props at the opening hall's left wall: the .032 vending
// machine, six box meshes/decals and their laptop. The exported hall groups
// them into three indexed primitives by material. Ranges are [start, end).
const OLD_CLUSTER = [
  {
    material: 'MI_NRMAC_ATLAS_000SC2',
    triangleCount: 225949,
    ranges: [[33530, 33542], [35292, 35316], [76796, 76808], [90032, 91354], [189845, 189857], [193535, 193547]],
  },
  { material: 'MI_Emission_ATLAS_000SC2', triangleCount: 1907, ranges: [[742, 885]] },
  { material: 'MI_Decal_ATLAS_000SC2', triangleCount: 3292, ranges: [[880, 932]] },
] as const;

export function replaceOpeningVending(hall: Group, cluster: Group, anisotropy: number): void {
  if (!hall.userData?.openingVendingStripped) {
    const meshes = hall.children.filter((child): child is Mesh => child instanceof Mesh);
    const patches = OLD_CLUSTER.map(({ material, triangleCount, ranges }) => {
      const matches = meshes.filter(mesh => !Array.isArray(mesh.material) && mesh.material.name === material
        && mesh.geometry.getIndex()?.count === triangleCount * 3);
      if (matches.length !== 1) throw new Error(`Opening vending cluster source changed: ${material}`);
      const mesh = matches[0];
      const source = mesh.geometry.getIndex()!.array;
      const removed = ranges.reduce((sum, [start, end]) => sum + (end - start) * 3, 0);
      const kept = new Uint32Array(source.length - removed);
      let read = 0;
      let write = 0;
      for (const [start, end] of ranges) {
        const slice = source.subarray(read, start * 3);
        kept.set(slice, write);
        read = end * 3;
        write += slice.length;
      }
      kept.set(source.subarray(read), write);
      return { mesh, index: new BufferAttribute(kept, 1) };
    });
    // These indexed primitives belong to the loaded opening template. The
    // matched hall uses separate indices and never enters this replacement.
    for (const { mesh, index } of patches) mesh.geometry.setIndex(index);
  }

  cluster.name = 'OpeningLobbyVendingCluster';
  // The cabinet is centred at the old wall position. The shallow setback from
  // the trim keeps the full imported cluster clear of the existing skirting.
  cluster.position.set(22.895, 0.01035, -2.675);
  cluster.rotation.y = Math.PI;
  const mobile = detectMobileGpuDevice();
  cluster.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.castShadow = !mobile;
    object.receiveShadow = true;
    if (object.castShadow) object.customDepthMaterial = getCurvedDepthMaterial();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial) {
        if (material.map) material.map.anisotropy = Math.min(8, anisotropy);
        if (material.normalMap) material.normalMap.anisotropy = Math.min(8, anisotropy);
      }
      applyCurvedWorld(material);
    }
  });
}

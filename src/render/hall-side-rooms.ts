import { Group, Material, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** The enclosed F side room, separate from the open shelf alcove beyond it. */
export function isOriginalSideRoomPoint(x: number, y: number, z: number): boolean {
  return x >= 27.75 && x <= 32.39 && z >= 1.08 && z <= 10.25 && y >= -0.1 && y <= 5.6;
}

export function sideRoomVolumeGlsl(point: string, unity = false): string {
  const x = unity ? `(-${point}.x)` : `${point}.x`;
  return `(${x} >= 27.75 && ${x} <= 32.39 && ${point}.z >= 1.08 && ${point}.z <= 10.25 && ${point}.y >= -0.1 && ${point}.y <= 5.6)`;
}

export async function loadHallSideRooms(url: string): Promise<Group> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return (await loader.loadAsync(url)).scene;
}

/** Retain the native room and its crates; close only its unused second doorway. */
export function attachHallSideRooms(hall: Group, template: Group): void {
  const native = hall.children.find(child => /^NativeHall(Mobile|Matched)$/.test(child.name));
  if (!native) throw new Error('Native hall is required for the side-room door');
  const sourceMaterials = new Map<string, Material>();
  native.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) sourceMaterials.set(material.name, material);
  });
  const door = template.clone(true);
  door.name = 'OriginalSideRoomClosedDoor';
  door.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    const material = sourceMaterials.get(mesh.userData.sourceMaterial) ?? sourceMaterials.get(mesh.userData.runtimeMaterialHint);
    if (!material) throw new Error(`Original room door material unavailable: ${mesh.userData.sourceMaterial}`);
    mesh.material = material;
  });
  hall.add(door);
}

/** Door geometries and materials belong to the shared templates. */
export function disposeHallSideRooms(hall: Group): void {
  hall.getObjectByName('OriginalSideRoomClosedDoor')?.removeFromParent();
}
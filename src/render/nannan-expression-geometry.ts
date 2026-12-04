import { BufferAttribute, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** Read the authored coordinate frame, including any node transform added by mesh compression. */
export async function loadExpressionGeometry(url: string) {
  const asset = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const meshes = asset.scene.getObjectsByProperty('isMesh', true);
  const [mesh] = meshes;
  if (meshes.length !== 1 || !(mesh instanceof Mesh)) throw new Error(`角色表情资源需要单一网格 ${url}`);
  const geometry = mesh.geometry;
  for (const name of ['position', 'normal']) {
    const attribute = geometry.getAttribute(name);
    if (attribute.array instanceof Float32Array) continue;
    const expanded = new BufferAttribute(new Float32Array(attribute.count * 3), 3);
    for (let i = 0; i < attribute.count; i++) expanded.setXYZ(i, attribute.getX(i), attribute.getY(i), attribute.getZ(i));
    geometry.setAttribute(name, expanded);
  }
  mesh.updateWorldMatrix(true, false);
  return geometry.applyMatrix4(mesh.matrixWorld);
}

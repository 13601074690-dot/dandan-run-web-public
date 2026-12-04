import {
  BufferGeometry, ClampToEdgeWrapping, Color, DoubleSide, Float32BufferAttribute,
  Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  MirroredRepeatWrapping, NearestFilter, NoColorSpace, Object3D, Quaternion,
  RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, Vector3,
} from 'three';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';
import { applyOriginalObstacleAtlas, type OriginalMaterialSource } from './native-obstacle-atlas';
import type { ObstacleVisual } from '../game/model';
import type { ImportedObstacleVisual } from '../config/imported-obstacles';
import type { SafeVisual } from '../config/safe-obstacles';

export type OriginalObstacleField =
  | 'lowVisual' | 'nativeLowVisual' | 'highVisual' | 'rackVisual' | 'fullVisual'
  | 'dodgeVisual' | 'coffeeDodgeVisual' | 'nativeDodgeVisual' | 'collapsingCrateVisual' | 'coinVisualPrefab';
interface SourceUv { channel: number; dimension: number; values: string }
interface SourceMesh {
  name: string; source: string; vertexCount: number; positions: string; normals: string;
  tangents: string; colors: string; uv: SourceUv[];
  submeshes: Array<{ topology: string; baseVertex: number; indices: number[] }>;
}
interface SourceNode {
  index: number; name: string; path: string; parent: number;
  position: number[]; rotation: number[]; scale: number[]; activeSelf: boolean;
}
export interface OriginalObstacleAsset {
  field: OriginalObstacleField; name: string; sourcePrefab: string; sourcePrefabSha256: string;
  nodes: SourceNode[];
  renderers: Array<{ node: number; mesh: string; materials: string[]; enabled: boolean; castShadows: string; receiveShadows: boolean }>;
  colliders: Array<{ node: number; type: string; enabled: boolean; isTrigger: boolean;
    mesh?: string; convex?: boolean; center?: number[]; size?: number[]; radius?: number; height?: number; direction?: number;
    physicsMaterial?: Record<string, unknown> }>;
  rigidBodies: Array<{ node: number; mass: number; centerOfMass: number[]; inertiaTensor: number[];
    inertiaTensorRotation: number[]; automaticCenterOfMass: boolean; automaticInertiaTensor: boolean }>;
  renderedTriangles: number; bounds: { min: number[]; max: number[]; size: number[] };
}
interface TextureSource {
  file: string; scale: number[]; offset: number[]; srgb: boolean; wrapU: string; wrapV: string; filter: string;
}
interface MaterialSource extends OriginalMaterialSource { textures: Record<string, TextureSource> }
export interface OriginalObstacleManifest {
  schemaVersion: number; sourceScene: string; sourceSceneSha256: string;
  assets: OriginalObstacleAsset[]; meshes: Record<string, SourceMesh>; materials: Record<string, MaterialSource>;
  sourceRuntime: { highVisualLift: number; rackLeftRotationDegreesY: number; coinDiameter: number;
    coinThicknessMultiplier: number; coinPhaseStep: number; coinVisualRotationEuler: number[] };
}
export interface OriginalObstacleRegistry {
  manifest: OriginalObstacleManifest;
  templates: Map<OriginalObstacleField, Group>;
  geometries: Map<string, BufferGeometry>;
  materials: Map<string, MeshStandardMaterial>;
  textures: Texture[];
  textureLoads: Map<string, Promise<Texture>>;
}
export interface OriginalCollapseInstance {
  group: Group;
  nodes: Map<number, Object3D>;
  source: OriginalObstacleAsset;
  bodies: Object3D[];
}

let ready: OriginalObstacleRegistry | null = null;
let pending: Promise<OriginalObstacleRegistry> | null = null;

function floats(encoded: string): Float32Array {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
function twoComponents(input?: SourceUv, vertexCount = 0): Float32Array {
  if (!input) return new Float32Array(vertexCount * 2);
  const raw = floats(input.values), output = new Float32Array(vertexCount * 2);
  for (let i = 0; i < vertexCount; i++) {
    output[i * 2] = raw[i * input.dimension] ?? 0;
    output[i * 2 + 1] = input.dimension > 1 ? raw[i * input.dimension + 1] : 0;
  }
  return output;
}

/** Local Z reflection matches native-character and placeOnRoute's visual yaw.
 * Vertex order, raw UV channels, source colours and internal node TRS survive. */
function geometryFromSource(source: SourceMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  const position = floats(source.positions), normal = floats(source.normals), tangent = floats(source.tangents);
  for (let i = 2; i < position.length; i += 3) position[i] *= -1;
  for (let i = 2; i < normal.length; i += 3) normal[i] *= -1;
  for (let i = 0; i < tangent.length; i += 4) { tangent[i + 2] *= -1; tangent[i + 3] *= -1; }
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  if (normal.length) geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  if (tangent.length) geometry.setAttribute('tangent', new Float32BufferAttribute(tangent, 4));
  for (const input of source.uv) {
    const name = input.channel === 0 ? 'uv' : input.channel <= 3 ? `uv${input.channel}` : `nativeUv${input.channel}`;
    geometry.setAttribute(name, new Float32BufferAttribute(floats(input.values), input.dimension));
  }
  geometry.setAttribute('nativeUv0', new Float32BufferAttribute(twoComponents(source.uv.find(u => u.channel === 0), source.vertexCount), 2));
  geometry.setAttribute('nativeUv1', new Float32BufferAttribute(twoComponents(source.uv.find(u => u.channel === 1), source.vertexCount), 2));
  let color = floats(source.colors);
  if (!color.length) { color = new Float32Array(source.vertexCount * 4); color.fill(1); }
  geometry.setAttribute('nativeColor', new Float32BufferAttribute(color, 4));
  // Keep source alpha as atlas metadata; never let it become surface opacity.
  geometry.userData.originalColorAttribute = 'nativeColor';
  const indices: number[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (let part = 0; part < source.submeshes.length; part++) {
    const sub = source.submeshes[part];
    if (sub.topology !== 'Triangles') throw new Error(`Unsupported original prop topology: ${source.name}/${sub.topology}`);
    const sourceIndices = sub.indices.map(i => i + sub.baseVertex);
    let orientation = 0;
    if (normal.length) for (let i = 0; i < sourceIndices.length; i += 3) {
      a.fromArray(position, sourceIndices[i] * 3); b.fromArray(position, sourceIndices[i + 1] * 3);
      c.fromArray(position, sourceIndices[i + 2] * 3); n.fromArray(normal, sourceIndices[i] * 3);
      orientation += b.sub(a).cross(c.sub(a)).dot(n);
    }
    const start = indices.length;
    const reverse = normal.length ? orientation < 0 : true;
    for (let i = 0; i < sourceIndices.length; i += 3) {
      indices.push(sourceIndices[i], sourceIndices[i + (reverse ? 2 : 1)], sourceIndices[i + (reverse ? 1 : 2)]);
    }
    geometry.addGroup(start, sourceIndices.length, part);
  }
  geometry.setIndex(indices);
  if (!normal.length) geometry.computeVertexNormals();
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  geometry.userData.originalMesh = { name: source.name, source: source.source, vertexCount: source.vertexCount };
  return geometry;
}

function wrapping(value: string): typeof RepeatWrapping | typeof ClampToEdgeWrapping | typeof MirroredRepeatWrapping {
  return value === 'Clamp' ? ClampToEdgeWrapping : value === 'Mirror' ? MirroredRepeatWrapping : RepeatWrapping;
}

async function materialFromSource(source: MaterialSource, base: URL, registry: OriginalObstacleRegistry, useSceneAmbient = false): Promise<MeshStandardMaterial> {
  const color = source.colors._Color ?? [1, 1, 1, 1];
  const glossiness = source.floats._Glossiness ?? 0.45;
  const smoothnessScale = source.floats._SmoothnessScale ?? 1;
  const material = new MeshStandardMaterial({
    name: source.name, color: new Color(color[0], color[1], color[2]),
    roughness: source.floats._Roughness ?? 1 - glossiness * smoothnessScale,
    metalness: source.floats._Metallic ?? 0,
    opacity: color[3] ?? 1,
  });
  material.userData.nativeMaterial = source;
  if (source.shader.includes('NativeCornerAtlas') || source.floats._Cull === 0) material.side = DoubleSide;
  const mode = source.floats._Mode ?? 0;
  material.transparent = mode >= 2 || source.renderQueue >= 3000;
  material.alphaTest = mode === 1 ? source.floats._Cutoff ?? 0.5 : 0;
  material.depthWrite = !material.transparent;
  if (source.colors._EmissionColor) material.emissive.fromArray(source.colors._EmissionColor);
  const maps = new Map<string, Texture>();
  await Promise.all(Object.entries(source.textures).map(async ([slot, info]) => {
    const channel = slot === '_OcclusionMap' ? 1 : 0;
    const key = JSON.stringify({ ...info, channel });
    let load = registry.textureLoads.get(key);
    if (!load) {
      load = new TextureLoader().loadAsync(new URL(info.file, base).href).then(texture => {
        texture.flipY = true;
        texture.colorSpace = info.srgb ? SRGBColorSpace : NoColorSpace;
        texture.wrapS = wrapping(info.wrapU); texture.wrapT = wrapping(info.wrapV);
        texture.repeat.fromArray(info.scale); texture.offset.fromArray(info.offset); texture.channel = channel;
        if (info.filter === 'Point') { texture.magFilter = NearestFilter; texture.minFilter = NearestFilter; }
        else { texture.magFilter = LinearFilter; texture.minFilter = info.filter === 'Bilinear' ? LinearFilter : LinearMipmapLinearFilter; }
        registry.textures.push(texture);
        return texture;
      });
      registry.textureLoads.set(key, load);
    }
    maps.set(slot, await load);
  }));
  material.map = maps.get('_MainTex') ?? null;
  material.normalMap = maps.get('_BumpMap') ?? null;
  if (material.normalMap) material.normalScale.setScalar(source.floats._BumpScale ?? 1);
  material.emissiveMap = maps.get('_EmissionMap') ?? null;
  material.aoMap = maps.get('_OcclusionMap') ?? null;
  if (material.aoMap) { material.aoMap.channel = 1; material.aoMapIntensity = source.floats._OcclusionStrength ?? 1; }
  const packedMetal = maps.get('_MetallicGlossMap');
  const usePackedMetal = packedMetal && (source.floats._UseMetallicMap ?? 1) > 0.5;
  if (usePackedMetal) { material.metalnessMap = packedMetal; material.roughnessMap = packedMetal; }
  applyCurvedWorld(material);
  if (usePackedMetal) {
    const before = material.onBeforeCompile;
    const beforeKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <metalnessmap_fragment>', `
float metalnessFactor = texture2D(metalnessMap, vMetalnessMapUv).r;`)
        .replace('#include <roughnessmap_fragment>', `
float roughnessFactor = 1.0 - texture2D(roughnessMap, vRoughnessMapUv).a * ${smoothnessScale.toFixed(8)};`);
    };
    material.customProgramCacheKey = () => `original-metal-r-a-v1|${smoothnessScale}|${beforeKey.call(material)}`;
  }
  applyOriginalObstacleAtlas(material, source, maps, useSceneAmbient);
  return material;
}

function obstacleMaterialKey(asset: OriginalObstacleAsset, materialId: string): string {
  return asset.field === 'nativeDodgeVisual' ? `nativeDodgeVisual:${materialId}` : materialId;
}

function buildTemplate(asset: OriginalObstacleAsset, registry: OriginalObstacleRegistry): Group {
  const nodes = new Map<number, Group>();
  for (const node of asset.nodes) {
    const object = new Group(); object.name = node.name;
    object.position.set(node.position[0], node.position[1], -node.position[2]);
    object.quaternion.set(-node.rotation[0], -node.rotation[1], node.rotation[2], node.rotation[3]);
    object.scale.fromArray(node.scale); object.visible = node.activeSelf;
    object.userData.originalNode = node.index; object.userData.originalPath = node.path;
    nodes.set(node.index, object);
  }
  const rootNode = asset.nodes.find(n => n.parent < 0);
  if (!rootNode) throw new Error(`Original obstacle root missing: ${asset.sourcePrefab}`);
  const root = nodes.get(rootNode.index)!;
  for (const node of asset.nodes) if (node.parent >= 0) {
    const parent = nodes.get(node.parent);
    if (!parent) throw new Error(`Original obstacle parent missing: ${asset.sourcePrefab}/${node.path}`);
    parent.add(nodes.get(node.index)!);
  }
  for (const renderer of asset.renderers) {
    const geometry = registry.geometries.get(renderer.mesh);
    if (!geometry) throw new Error(`Original obstacle geometry missing: ${renderer.mesh}`);
    const materials = renderer.materials.map(id => {
      const material = registry.materials.get(obstacleMaterialKey(asset, id));
      if (!material) throw new Error(`Original obstacle material missing: ${id}`);
      return material;
    });
    if (!materials.length) throw new Error(`Original obstacle has no material: ${asset.sourcePrefab}`);
    while (materials.length < geometry.groups.length) materials.push(materials[materials.length - 1]);
    const mesh = new Mesh(geometry, materials);
    mesh.name = `${nodes.get(renderer.node)!.name} [original mesh]`;
    mesh.visible = renderer.enabled; mesh.frustumCulled = false;
    mesh.castShadow = renderer.castShadows !== 'Off'; mesh.receiveShadow = true;
    if (mesh.castShadow) mesh.customDepthMaterial = getCurvedDepthMaterial();
    nodes.get(renderer.node)!.add(mesh);
  }
  root.userData.originalObstacleField = asset.field;
  root.userData.sourcePrefab = asset.sourcePrefab;
  root.updateMatrixWorld(true);
  return root;
}

export function preloadOriginalObstacleAssets(
  onProgress?: (loaded: number, total: number) => void,
  url = './assets/fidelity/obstacles/obstacles.json',
): Promise<OriginalObstacleRegistry> {
  if (pending) return pending;
  pending = (async () => {
    const base = new URL(url, location.href), response = await fetch(base);
    if (!response.ok) throw new Error(`Original obstacle export unavailable: ${response.status} ${base.href}`);
    const manifest = await response.json() as OriginalObstacleManifest;
    if (manifest.schemaVersion !== 1) throw new Error(`Unsupported original obstacle schema ${manifest.schemaVersion}`);
    const registry: OriginalObstacleRegistry = {
      manifest, templates: new Map(), geometries: new Map(), materials: new Map(), textures: [], textureLoads: new Map(),
    };
    let loaded = 0;
    const materials = new Map<string, { source: MaterialSource; useSceneAmbient: boolean }>();
    for (const asset of manifest.assets) for (const renderer of asset.renderers) for (const id of renderer.materials) {
      const source = manifest.materials[id];
      if (!source) throw new Error(`Original obstacle material missing: ${id}`);
      // The wall prop's original UV2 stores the lighting at its fixed scene
      // position. The spawned cabinet needs indirect light at its new pose.
      materials.set(obstacleMaterialKey(asset, id), { source, useSceneAmbient: asset.field === 'nativeDodgeVisual' });
    }
    const total = materials.size + manifest.assets.length;
    await Promise.all([...materials].map(async ([id, { source, useSceneAmbient }]) => {
      registry.materials.set(id, await materialFromSource(source, base, registry, useSceneAmbient));
      onProgress?.(++loaded, total);
    }));
    for (const [id, source] of Object.entries(manifest.meshes)) registry.geometries.set(id, geometryFromSource(source));
    for (const asset of manifest.assets) {
      registry.templates.set(asset.field, buildTemplate(asset, registry)); onProgress?.(++loaded, total);
    }
    const required: OriginalObstacleField[] = ['lowVisual', 'nativeLowVisual', 'highVisual', 'rackVisual',
      'fullVisual', 'dodgeVisual', 'coffeeDodgeVisual', 'nativeDodgeVisual', 'collapsingCrateVisual', 'coinVisualPrefab'];
    for (const field of required) if (!registry.templates.has(field)) throw new Error(`Original Spawner asset missing: ${field}`);
    ready = registry;
    return registry;
  })().catch(error => { pending = null; throw error; });
  return pending;
}

function registry(): OriginalObstacleRegistry {
  if (!ready) throw new Error('Original obstacles were not preloaded; procedural substitutes are not permitted.');
  return ready;
}
export function originalObstacleRegistry(): OriginalObstacleRegistry { return registry(); }

function instance(field: OriginalObstacleField): Group {
  const model = registry().templates.get(field);
  if (!model) throw new Error(`Original obstacle prefab missing: ${field}`);
  const wrapper = new Group(); wrapper.name = `Original ${field}`;
  wrapper.add(model.clone(true));
  return wrapper;
}

type OriginalObstacleVisual = Exclude<ObstacleVisual, 'collapse' | 'demulanChariot' | ImportedObstacleVisual | SafeVisual>;

const VISUAL_FIELDS: Record<OriginalObstacleVisual, OriginalObstacleField> = {
  lowCase: 'lowVisual', highFrame: 'highVisual',
  cargoStack: 'fullVisual', coffeeMachine: 'coffeeDodgeVisual', nativeDodge: 'nativeDodgeVisual', rack: 'rackVisual',
};
export function createOriginalObstacleVisual(visual: OriginalObstacleVisual, onLeft = false): Group {
  const group = instance(VISUAL_FIELDS[visual]);
  if (visual === 'highFrame') group.position.y += registry().manifest.sourceRuntime.highVisualLift;
  if (visual === 'rack' && onLeft) group.rotation.y = Math.PI;
  // GameVisuals places this wrapper on the route; offsets must be on its child.
  const placed = new Group(); placed.name = `Original visual ${visual}`; placed.add(group);
  return placed;
}

export function createOriginalCoinVisual(): Group {
  const group = instance('coinVisualPrefab');
  const sourceRoot = group.children[0];
  const config = registry().manifest.sourceRuntime;
  // Coin.CreateCoin overwrites the instantiated visual's local scale, and
  // Coin.UpdateVisual overwrites its rotation. Preserve all descendants.
  sourceRoot.scale.set(config.coinDiameter, config.coinDiameter * config.coinThicknessMultiplier, config.coinDiameter);
  sourceRoot.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  group.userData.originalCoin = true;
  return group;
}

/** Apply to the factory group's child, leaving its placeOnRoute parent intact. */
export function sampleOriginalCoin(group: Group, ageSeconds: number, phaseSeconds: number): void {
  const visual = group.children[0];
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -(ageSeconds - phaseSeconds) * Math.PI);
  turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
  visual.quaternion.copy(turn);
}

export function createOriginalCollapseCrates(): OriginalCollapseInstance {
  const group = instance('collapsingCrateVisual');
  const asset = registry().manifest.assets.find(a => a.field === 'collapsingCrateVisual')!;
  const nodes = new Map<number, Object3D>();
  group.traverse(object => {
    if (typeof object.userData.originalNode === 'number') nodes.set(object.userData.originalNode, object);
  });
  return { group, source: asset, nodes, bodies: asset.rigidBodies.map(b => nodes.get(b.node)!) };
}

/** Only call after all live instances have been removed. Geometry/materials
 * are shared by clones. No original source asset is modified or disposed. */
export function disposeOriginalObstacleAssets(): void {
  if (ready) {
    for (const geometry of ready.geometries.values()) geometry.dispose();
    for (const material of ready.materials.values()) material.dispose();
    for (const texture of ready.textures) texture.dispose();
  }
  ready = null; pending = null;
}

import {
  AnimationClip, Bone, BufferGeometry, Color, Float32BufferAttribute, Group,
  Matrix4, Mesh, MeshStandardMaterial, PropertyBinding, QuaternionKeyframeTrack,
  Skeleton, SkinnedMesh, SRGBColorSpace, TextureLoader, Uint16BufferAttribute,
  Vector3, VectorKeyframeTrack, type AnimationMixer, type Material, type Texture,
} from 'three';

export interface NativeNode {
  name: string; path: string; parent: string | null;
  position: number[]; rotation: number[]; scale: number[];
}
export interface NativeSegment {
  name: string; start: number[]; direction: number[]; baseOffset: number[];
  airPath: string; basePath: string; tipPath: string;
}
export interface NativeContinuousData {
  baseIndices: number[]; baseWeights: string; airIndices: number[]; airWeights: string;
  canonicalVertex: number[]; airDelta: string; airNormalDelta: string;
  segments: NativeSegment[]; groundClearance: number; maximumGroundCorrection: number;
}
export interface NativeMaterial {
  name: string; shader: string; floats: Record<string, number>; colors: Record<string, number[]>;
  textures: Record<string, {file: string; scale: number[]; offset: number[]}>;
}
export interface NativeGeometry {
  positions: string; normals: string; uv: string; submeshes: number[][];
  /** Linear vertex RGB, required by the source Tongue Expression Rim shader. */
  colors?: string;
  skinIndices?: number[]; skinWeights?: string;
}
export interface NativeRoundData {
  segments: Array<{basePath: string; tipPath: string; length: number}>;
  spinePath: string; torso: NativeGeometry; arm: NativeGeometry; leg: NativeGeometry; joint: NativeGeometry;
  material: NativeMaterial; openingTorso: NativeGeometry; openingCapsule: NativeGeometry;
  openingJoint: NativeGeometry; openingMaterial: NativeMaterial;
}
export interface NativeCharacterData {
  schemaVersion: number; name: string; sourcePrefab: string; nodes: NativeNode[];
  body: {
    name: string; vertexCount: number; positions: string; normals: string; uv: string;
    colors?: string;
    skinIndices: number[]; skinWeights: string; submeshes: number[][];
    bonePaths: string[]; inverseBindRootMatrices: number[][]; materials: NativeMaterial[];
  };
  animationDataUrl?: string;
  animationBuffer?: ArrayBuffer;
  clips: Array<{name: string; animatorState?: string; duration: number; fps: number; frames: number;
    tracks: Array<{path: string; constant: boolean; trs?: string; binary?: {offset: number; count: number}}>}>;
  approvedClips: {split: string; open: string; landing: string; slideRoll: string};
  transitions?: {split: string; open: string; land: string; rollExit: string; runEntryPhase: number};
  continuous?: NativeContinuousData;
  round?: NativeRoundData;
  tongue?: {
    checkInterval: number; triggerChance: number; cooldown: number;
    headPath: string; spinePath: string; tonguePaths: string[];
    duration: number; sampleRate: number; tongueBoneCount: number;
    runs: Array<{state: string; cycleSeconds: number; headPositionDelta: string;
      headRotationDelta: string; spineRotationDelta: string; tongueRotations: string}>;
    masked: NativeCharacterData['body']; expression: NativeCharacterData['body'][];
    staticMeshes: Array<{path: string; geometry: NativeGeometry; materials: NativeMaterial[]}>;
  };
}

/** Exact float payloads from the source editor, with no mesh quantisation. */
export function nativeFloats(encoded: string): Float32Array {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

// Model-local Unity -> glTF conversion. The existing route visual yaw supplies
// the remaining 180 degrees, equivalent to the world's Unity X reflection.
export function nativeVector(values: number[]): Vector3 {
  return new Vector3(values[0], values[1], -values[2]);
}
const REFLECT_Z = new Matrix4().makeScale(1, 1, -1);
function nativeMatrix(values: number[]): Matrix4 {
  return REFLECT_Z.clone().multiply(new Matrix4().fromArray(values)).multiply(REFLECT_Z);
}
export function nativeNodeName(data: NativeCharacterData, path: string): string {
  const node = data.nodes.find(n => n.path === path);
  if (!node) throw new Error(`Missing native node ${data.name}:${path}`);
  return PropertyBinding.sanitizeNodeName(node.name);
}
export function nativeNode(root: Group, data: NativeCharacterData, path: string) {
  const name = nativeNodeName(data, path);
  const result = path === '' ? root : root.getObjectByName(name);
  if (!result) throw new Error(`Missing instantiated source node ${data.name}:${path}`);
  return result;
}

export function createNativeClips(data: NativeCharacterData): AnimationClip[] {
  return data.clips.map(clip => {
    const tracks = [];
    for (const input of clip.tracks) {
      const values = input.binary && data.animationBuffer
        ? new Float32Array(data.animationBuffer, input.binary.offset, input.binary.count)
        : nativeFloats(input.trs!);
      const frames = input.constant ? 1 : clip.frames;
      const times = new Float32Array(frames);
      const positions = new Float32Array(frames * 3);
      const rotations = new Float32Array(frames * 4);
      const scales = new Float32Array(frames * 3);
      for (let i = 0; i < frames; i++) {
        times[i] = Math.min(clip.duration, i / clip.fps);
        const offset = i * 10;
        positions.set([values[offset], values[offset + 1], -values[offset + 2]], i * 3);
        rotations.set([-values[offset + 3], -values[offset + 4], values[offset + 5], values[offset + 6]], i * 4);
        scales.set(values.subarray(offset + 7, offset + 10), i * 3);
      }
      const target = nativeNodeName(data, input.path);
      tracks.push(new VectorKeyframeTrack(`${target}.position`, times, positions));
      tracks.push(new QuaternionKeyframeTrack(`${target}.quaternion`, times, rotations));
      tracks.push(new VectorKeyframeTrack(`${target}.scale`, times, scales));
    }
    return new AnimationClip(clip.name, clip.duration, tracks);
  });
}

export function createNativeGeometry(input: NativeGeometry): BufferGeometry {
  const positions = nativeFloats(input.positions);
  const normals = nativeFloats(input.normals);
  for (let i = 2; i < positions.length; i += 3) { positions[i] *= -1; normals[i] *= -1; }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  if (input.colors) geometry.setAttribute('color', new Float32BufferAttribute(nativeFloats(input.colors), 3));
  if (input.uv.length) geometry.setAttribute('uv', new Float32BufferAttribute(nativeFloats(input.uv), 2));
  if (input.skinIndices && input.skinWeights) {
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(input.skinIndices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(nativeFloats(input.skinWeights), 4));
  }
  // Determine winding against the exported normals after handedness conversion.
  // This avoids assumptions about FBX import winding or negative source scales.
  let orientation = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (const indices of input.submeshes) for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(positions, indices[i] * 3); b.fromArray(positions, indices[i + 1] * 3); c.fromArray(positions, indices[i + 2] * 3);
    n.fromArray(normals, indices[i] * 3);
    orientation += b.sub(a).cross(c.sub(a)).dot(n);
  }
  const indices: number[] = [];
  for (let submesh = 0; submesh < input.submeshes.length; submesh++) {
    const source = input.submeshes[submesh];
    const offset = indices.length;
    for (let i = 0; i < source.length; i += 3) {
      indices.push(source[i], source[i + (orientation < 0 ? 2 : 1)], source[i + (orientation < 0 ? 1 : 2)]);
    }
    geometry.addGroup(offset, source.length, submesh);
  }
  geometry.setIndex(indices);
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

export function createNativeModel(data: NativeCharacterData, materials: Material[]): Group {
  const paths = new Map<string, Group | Bone>();
  const bonePaths = new Set(data.body.bonePaths);
  for (const skin of data.tongue ? [data.tongue.masked, ...data.tongue.expression] : []) for (const path of skin.bonePaths) bonePaths.add(path);
  let root: Group | undefined;
  for (const node of data.nodes) {
    const object = bonePaths.has(node.path) ? new Bone() : new Group();
    object.name = nativeNodeName(data, node.path);
    object.position.copy(nativeVector(node.position));
    object.quaternion.set(-node.rotation[0], -node.rotation[1], node.rotation[2], node.rotation[3]);
    object.scale.fromArray(node.scale);
    paths.set(node.path, object);
    if (node.path === '') root = object as Group;
  }
  if (!root) throw new Error(`Native prefab root missing: ${data.name}`);
  for (const node of data.nodes) if (node.path !== '') {
    const parent = paths.get(node.parent ?? '');
    if (!parent) throw new Error(`Native parent missing: ${node.parent}`);
    parent.add(paths.get(node.path)!);
  }
  const geometry = createNativeGeometry(data.body);
  if (data.continuous) {
    const delta = nativeFloats(data.continuous.airDelta);
    const normalDelta = nativeFloats(data.continuous.airNormalDelta);
    for (let i = 2; i < delta.length; i += 3) { delta[i] *= -1; normalDelta[i] *= -1; }
    geometry.morphTargetsRelative = true;
    const shape = new Float32BufferAttribute(delta, 3); shape.name = 'AirStraight';
    geometry.morphAttributes.position = [shape];
    geometry.morphAttributes.normal = [new Float32BufferAttribute(normalDelta, 3)];
  }
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const body = new SkinnedMesh(geometry, materials);
  body.name = 'NativeContinuousBody'; body.frustumCulled = false;
  root.add(body); root.updateMatrixWorld(true);
  const skeleton = new Skeleton(data.body.bonePaths.map(p => paths.get(p) as Bone), data.body.inverseBindRootMatrices.map(nativeMatrix));
  body.bind(skeleton, new Matrix4());
  if (data.round) {
    const round = data.round;
    const limbMaterial = materials[data.body.materials.length] ?? materials[0];
    const openingMaterial = materials[data.body.materials.length + 1] ?? materials[0];
    for (const [name, input, mats] of [
      ['NativeApprovedAirTorso', round.torso, [...materials.slice(0, data.body.materials.length), limbMaterial]],
      ['NativeOpeningAirTorso', round.openingTorso, materials.slice(0, data.body.materials.length)],
    ] as const) {
      const mesh = new SkinnedMesh(createNativeGeometry(input), mats.slice());
      mesh.name = name; mesh.frustumCulled = false; mesh.visible = false;
      root.add(mesh); mesh.bind(skeleton, new Matrix4());
    }
    const helper = (name: string, input: NativeGeometry, material: Material) => {
      const mesh = new Mesh(createNativeGeometry(input), material);
      mesh.name = name; mesh.visible = false; root!.add(mesh);
    };
    for (let i = 0; i < 4; i++) {
      helper(`Air straight limb ${['L_Upperarm','R_Upperarm','L_Thigh','R_Thigh'][i]}`, i < 2 ? round.arm : round.leg, limbMaterial);
      helper(`Air soft junction ${['L_Upperarm','R_Upperarm','L_Thigh','R_Thigh'][i]}`, round.joint, limbMaterial);
      helper(`NativeOpeningLimb${i}`, round.openingCapsule, openingMaterial);
      helper(`NativeOpeningJoint${i}`, round.openingJoint, openingMaterial);
    }
    helper('Air pelvis closure', round.joint, limbMaterial);
  }
  if (data.tongue) {
    let materialOffset = data.body.materials.length + (data.round ? 2 : 0);
    const takeMaterials = (count: number) => {
      const result = materials.slice(materialOffset, materialOffset + count); materialOffset += count;
      return result.length ? result : [materials[0]];
    };
    for (const [i, input] of [data.tongue.masked, ...data.tongue.expression].entries()) {
      const mesh = new SkinnedMesh(createNativeGeometry(input), takeMaterials(input.materials.length));
      mesh.name = i === 0 ? 'NativeLookbackMaskedBody' : `NativeLookbackExpression${i - 1}`;
      mesh.frustumCulled = false; mesh.visible = false; root.add(mesh);
      mesh.bind(new Skeleton(input.bonePaths.map(p => paths.get(p) as Bone), input.inverseBindRootMatrices.map(nativeMatrix)), new Matrix4());
    }
    for (const [i, input] of data.tongue.staticMeshes.entries()) {
      const mesh = new Mesh(createNativeGeometry(input.geometry), takeMaterials(input.materials.length));
      mesh.name = `NativeLookbackStatic${i}`; mesh.visible = false;
      paths.get(input.path)!.add(mesh);
    }
  }
  root.userData.nativeCharacter = true;
  root.updateMatrixWorld(true);
  return root;
}

let sharedAnimationBuffer: Promise<ArrayBuffer> | null = null;
const nativeTextures = new Map<string, Promise<Texture>>();
const nativeTextureImages = new Map<string, Promise<Texture>>();

function loadNativeTexture(loader: TextureLoader, url: string, slot: string, info: {scale: number[]; offset: number[]}): Promise<Texture> {
  const colorSpace = slot === '_MainTex' || slot === '_EmissionMap' ? SRGBColorSpace : '';
  const key = JSON.stringify([url, colorSpace, info.scale, info.offset]);
  let pending = nativeTextures.get(key);
  if (!pending) {
    const imageKey = JSON.stringify([url, colorSpace]);
    let image = nativeTextureImages.get(imageKey);
    if (!image) {
      image = loader.loadAsync(url).then(texture => {
        texture.flipY = true; texture.colorSpace = colorSpace; return texture;
      });
      nativeTextureImages.set(imageKey, image);
    }
    pending = image.then(source => {
      // Tete's round limbs sample one source texel; keep their UV transform
      // separate while sharing the decoded image and Three Texture Source.
      const texture = source.clone();
      texture.repeat.fromArray(info.scale); texture.offset.fromArray(info.offset);
      return texture;
    });
    nativeTextures.set(key, pending);
  }
  return pending;
}

export async function loadNativeCharacter(name: string): Promise<{scene: Group; animations: AnimationClip[]; data: NativeCharacterData}> {
  const url = new URL(`./assets/fidelity/characters/${name}.json`, location.href);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Native source export unavailable: ${url}`);
  const data = await response.json() as NativeCharacterData;
  // Authored in the non-destructive Blender transition project. Source clips
  // remain available for the original opening and source verification.
  const transitionResponse = await fetch(new URL(`transitions/${name}.json`, url));
  if (!transitionResponse.ok) throw new Error(`Blender transition payload unavailable: ${name}`);
  const transition = await transitionResponse.json() as {
    actor: string; runEntryPhase: number; clips: NativeCharacterData['clips'];
  };
  if (transition.actor !== name) throw new Error(`Transition actor mismatch: ${name}`);
  data.clips.push(...transition.clips);
  data.transitions = {
    split: `R1_${name}_split`, open: `R1_${name}_open`,
    land: `R1_${name}_land`, rollExit: `R1_${name}_rollExit`, runEntryPhase: transition.runEntryPhase,
  };
  if (data.animationDataUrl) {
    sharedAnimationBuffer ??= fetch(new URL(data.animationDataUrl, url)).then(result => {
      if (!result.ok) throw new Error('Native animation payload unavailable');
      return result.arrayBuffer();
    });
    data.animationBuffer = await sharedAnimationBuffer;
  }
  const loader = new TextureLoader();
  const sources = [...data.body.materials];
  if (data.round) sources.push(data.round.material, data.round.openingMaterial);
  if (data.tongue) for (const skin of [data.tongue.masked, ...data.tongue.expression, ...data.tongue.staticMeshes]) sources.push(...skin.materials);
  const materialList = await Promise.all(sources.map(async source => {
    const color = source.colors._Color ?? [1, 1, 1, 1];
    const material = new MeshStandardMaterial({
      color: new Color(color[0], color[1], color[2]),
      metalness: source.floats._Metallic ?? 0,
      roughness: 1 - (source.floats._Glossiness ?? 0),
    });
    material.name = source.name;
    material.vertexColors = source.shader === 'DandanRun/Tongue Expression Rim';
    material.userData.nativeMaterial = source;
    const maps = new Map<string, Texture>();
    for (const [slot, info] of Object.entries(source.textures)) {
      const texture = await loadNativeTexture(loader, new URL(info.file, url).href, slot, info);
      // Source Unity UVs use lower-left image origin; Three's default flipY
      // handles that directly. Source image bytes and UVs remain unchanged.
      maps.set(slot, texture);
    }
    material.map = maps.get('_MainTex') ?? null;
    material.userData.nativeSuitMask = maps.get('_SuitMask') ?? null;
    return material;
  }));
  return {scene: createNativeModel(data, materialList), animations: createNativeClips(data), data};
}

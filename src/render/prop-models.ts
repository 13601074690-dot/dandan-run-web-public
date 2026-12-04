import {
  BackSide,
  Box3,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DodecahedronGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  OctahedronGeometry,
  RedFormat,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { applyCurvedWorld } from './curved-world';
import { COMIC_INK } from './comic-fx-textures';
import { capMobileObjectTextures } from './mobile-memory';

/**
 * Prop models shared by the lobby throw (main renderer) and the select-screen
 * discs (badge renderer). Every template is centred on the origin with its
 * longest edge normalised to 1. Throwables stand on +Y and launchers point +Z.
 *
 * - 特特's selection and throw views share the supplied low-poly hive.
 * - 氮氮 / 鲁鲁 use the Rodin models prepared for Web. Their original luminous
 *   cans now serve as the launcher projectiles.
 */
export type PropModelKey =
  | 'tete-hive-closed'
  | 'tete-hive'
  | 'tete-spider'
  | 'nannan-launcher'
  | 'nannan-dewar'
  | 'lulu-launcher'
  | 'lulu-incendiary'
  | 'frost-grenade'
  | 'fire-grenade'
  | 'ice-crystal'
  | 'flame-core'
  | 'hazard-c4'
  | 'hazard-grenade'
  | 'hazard-emp'
  | 'hazard-cannon'
  | 'reward-stim'
  | 'reward-rose'
  | 'reward-toy'
  | 'reward-drone';

const PBR_PROP_KEYS = new Set<string>([
  'nannan-launcher',
  'nannan-dewar',
  'lulu-launcher',
  'lulu-incendiary',
  'hazard-cannon',
  'reward-stim',
  'reward-rose',
  'reward-toy',
  'reward-drone',
]);
// 2026-11-15 盒子阻碍道具换用户模型；2026-12-02 新增四大奖励道具模型（红狼手炮渲染至定位针图标）。
export const HAZARD_GLB_KEYS = ['hazard-c4', 'hazard-grenade', 'hazard-emp'] as const;
export const REWARD_GLB_KEYS = ['reward-stim', 'reward-rose', 'reward-toy', 'reward-drone'] as const;
const GLB_KEYS = new Set<string>([
  'tete-hive',
  'tete-spider',
  ...PBR_PROP_KEYS,
  'hazard-c4',
  'hazard-grenade',
  'hazard-emp',
]);
const THROWABLES: Record<string, PropModelKey> = {
  tete: 'tete-hive-closed',
  nannan: 'nannan-dewar',
  lulu: 'lulu-incendiary',
};
const SHELLS: Record<string, PropModelKey> = { nannan: 'frost-grenade', lulu: 'fire-grenade' };
const LAUNCHERS: Record<string, PropModelKey> = { nannan: 'nannan-launcher', lulu: 'lulu-launcher' };

/** Same four-step ink ramp as the characters (runner-visual TOON_STEPS). */
const RAMP_STEPS = new Uint8Array([64, 148, 222, 255]);
export const PROP_RAMP = new DataTexture(RAMP_STEPS, RAMP_STEPS.length, 1, RedFormat);
PROP_RAMP.minFilter = NearestFilter;
PROP_RAMP.magFilter = NearestFilter;
PROP_RAMP.generateMipmaps = false;
PROP_RAMP.needsUpdate = true;

/**
 * The Bit textures are near-black gun-metal. A flat lift keeps the panel
 * pattern readable at hand size and against the dark disc wells.
 */
export const GLB_TEXTURE_LIFT = 1.75;

/** 疾风的实物和 HUD 转台共用这组部件，钻尖沿 +Z。 */
export function createJifengSpike(curved = true): { model: Group; dispose: () => void } {
  const model = new Group();
  const geometries: BufferGeometry[] = [];
  const ink = new MeshBasicMaterial({ color: COMIC_INK, side: BackSide });
  const steel = new MeshToonMaterial({ color: 0x9fb2c8, gradientMap: PROP_RAMP, emissive: new Color(0x1a2c44) });
  const dark = new MeshToonMaterial({ color: 0x2c3850, gradientMap: PROP_RAMP });
  const coil = new MeshBasicMaterial({ color: 0x58d6ff, toneMapped: false });
  const core = new MeshBasicMaterial({ color: 0xeaffff, toneMapped: false });
  const materials = [ink, steel, dark, coil, core];
  if (curved) for (const material of materials) applyCurvedWorld(material);
  const add = (geometry: BufferGeometry, material: Material, z: number, outline = true): void => {
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    model.add(mesh);
    if (curved && outline) {
      const hull = new Mesh(geometry, ink);
      hull.quaternion.copy(mesh.quaternion);
      hull.position.copy(mesh.position);
      hull.scale.setScalar(1.14);
      model.add(hull);
    }
  };

  const drill = new ConeGeometry(.13, .5, 10, 6);
  const position = drill.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), angle = (y / .5 + .5) * 1.3 * Math.PI * 2;
    const x = position.getX(i), z = position.getZ(i);
    position.setXYZ(i, x * Math.cos(angle) - z * Math.sin(angle), y, x * Math.sin(angle) + z * Math.cos(angle));
  }
  drill.computeVertexNormals();
  add(drill, steel, .2);
  add(new CylinderGeometry(.15, .15, .1, 12), dark, -.08);
  add(new TorusGeometry(.13, .028, 6, 14), coil, -.17, false);
  add(new TorusGeometry(.12, .028, 6, 14), coil, -.25, false);
  add(new CylinderGeometry(.1, .065, .2, 10), dark, -.33);
  add(new SphereGeometry(.07, 12, 8), core, -.46, false);

  model.name = '钻墙电刺';
  return { model, dispose: () => {
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  } };
}

const templates = new Map<string, Promise<Group>>();
let gltfLoader: GLTFLoader | null = null;

function loader(): GLTFLoader {
  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return gltfLoader;
}

function normalise(root: Object3D): void {
  root.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(root);
  const size = box.getSize(new Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  const centre = box.getCenter(new Vector3());
  const holder = new Group();
  while (root.children.length) holder.add(root.children[0]);
  holder.position.copy(centre).multiplyScalar(-1 / longest);
  holder.scale.multiplyScalar(1 / longest);
  root.add(holder);
  root.updateWorldMatrix(true, true);
}

function toon(color: number, emissive = 0x000000, emissiveIntensity = 0): MeshToonMaterial {
  return new MeshToonMaterial({
    color,
    emissive,
    emissiveIntensity,
    gradientMap: PROP_RAMP,
  });
}

function mesh(geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh {
  const part = new Mesh(geometry, material);
  part.position.set(x, y, z);
  return part;
}

/**
 * Teardrop flame profile for LatheGeometry (bottom → pointed tip), closed at
 * both ends within `height`. The v0.15 draft closed at 65 % and ran a
 * zero-width needle up to `height`: invisible in the lobby, but the badge
 * outline dilated its stray AA pixels into dotted rings above the flame.
 */
function flameProfile(radius: number, height: number): Vector2[] {
  const points: Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    // Round belly peaking at ~40 % (normalised to `radius`), concave tongue into the tip.
    const bulge = 1.344 * Math.sin(Math.PI * t) ** 0.8 * (1 - t) ** 0.5;
    points.push(new Vector2(Math.max(0.0001, radius * bulge), t * height));
  }
  return points;
}

function buildCanister(bodyColor: number, glow: number, glowCore: number, stripe: number): Group {
  const group = new Group();
  group.add(mesh(new CapsuleGeometry(0.24, 0.3, 6, 18), toon(bodyColor), 0, -0.11, 0));
  const band = mesh(new TorusGeometry(0.243, 0.046, 10, 32), toon(glowCore, glow, 1.6), 0, -0.05, 0);
  band.rotation.x = Math.PI / 2;
  group.add(band);
  const lower = mesh(new CylinderGeometry(0.247, 0.247, 0.06, 24, 1), toon(stripe), 0, -0.3, 0);
  group.add(lower);
  group.add(mesh(new CylinderGeometry(0.12, 0.15, 0.09, 16, 1), toon(0x1b1d26), 0, 0.29, 0));
  return group;
}

function buildFrostGrenade(): Group {
  const group = buildCanister(0x1d43a8, 0x52dcff, 0xa8f6ff, 0x101c3a);
  const crystal = toon(0xd2f8ff, 0x52dcff, 0.55);
  const tilt = [
    [0, 0.47, 0, 0, 0],
    [0.09, 0.4, 0.03, 0.42, 0.1],
    [-0.08, 0.41, 0.05, -0.38, 0.2],
    [0.01, 0.4, -0.09, 0.1, -0.45],
  ];
  for (const [x, y, z, rz, rx] of tilt) {
    const shard = mesh(new OctahedronGeometry(1, 0), crystal, x, y, z);
    shard.scale.set(0.07, 0.19, 0.07);
    shard.rotation.set(rx, 0, rz);
    group.add(shard);
  }
  return group;
}

function buildFireGrenade(): Group {
  const group = buildCanister(0x5a1a12, 0xff6a14, 0xffc04a, 0xffd23f);
  const outer = new Mesh(new LatheGeometry(flameProfile(0.15, 0.3), 18), toon(0xff5a1f, 0xff4a12, 1.1));
  outer.position.y = 0.33;
  const inner = new Mesh(new LatheGeometry(flameProfile(0.08, 0.19), 14), toon(0xfff07a, 0xffd23a, 1.6));
  inner.position.set(0.01, 0.34, 0.02);
  group.add(outer, inner);
  return group;
}

function buildIceCrystal(): Group {
  const group = new Group();
  const rock = mesh(new DodecahedronGeometry(0.27, 0), toon(0x2c4f8f), 0, -0.36, 0);
  rock.scale.set(1.25, 0.55, 1.1);
  group.add(rock);
  const crystal = toon(0xc4f4ff, 0x4fd6ff, 0.4);
  const deep = toon(0x7fd8ff, 0x2f9dff, 0.35);
  const shards: Array<[number, number, number, number, number, number, boolean]> = [
    // x, z, radius, height, tilt-x, tilt-z, deep tint
    [0, 0, 0.11, 0.62, 0, 0, false],
    [0.15, 0.04, 0.075, 0.42, 0.1, -0.42, true],
    [-0.15, 0.06, 0.08, 0.46, 0.18, 0.4, false],
    [0.04, -0.14, 0.065, 0.36, -0.42, -0.08, true],
    [-0.05, 0.16, 0.06, 0.32, 0.46, 0.14, false],
  ];
  for (const [x, z, r, h, tx, tz, tinted] of shards) {
    const shard = new Group();
    const material = tinted ? deep : crystal;
    shard.add(mesh(new CylinderGeometry(r, r * 1.08, h, 6, 1), material, 0, h / 2, 0));
    shard.add(mesh(new ConeGeometry(r, r * 1.9, 6, 1), material, 0, h + r * 0.95, 0));
    shard.position.set(x, -0.3, z);
    shard.rotation.set(tx, 0, tz);
    group.add(shard);
  }
  return group;
}

function buildFlameCore(): Group {
  const group = new Group();
  const stone = mesh(new DodecahedronGeometry(0.26, 0), toon(0x3d1a12, 0xff4a12, 0.22), 0, -0.34, 0);
  stone.scale.set(1.2, 0.62, 1.1);
  group.add(stone);
  // A small campfire: tall red tongue, two orange tongues leaning out and a
  // yellow heart tipped forward, so every turntable pose shows all three hues.
  const tongues: Array<[number, number, number, number, number, number, number, number, number]> = [
    // x, z, radius, height, tilt-z, tilt-x, colour, emissive, intensity
    [0, 0, 0.21, 0.74, 0, 0, 0xff3d1a, 0xff2a0a, 0.9],
    [0.12, 0.04, 0.14, 0.46, -0.48, 0.06, 0xff9b1f, 0xff7a10, 1.2],
    [-0.11, -0.05, 0.13, 0.42, 0.5, -0.1, 0xff9b1f, 0xff7a10, 1.2],
    [0.02, 0.1, 0.1, 0.32, 0.08, 0.5, 0xfff06a, 0xffd23a, 1.7],
  ];
  for (const [x, z, radius, height, tiltZ, tiltX, color, emissive, intensity] of tongues) {
    const flame = new Mesh(new LatheGeometry(flameProfile(radius, height), 18), toon(color, emissive, intensity));
    flame.position.set(x, -0.27, z);
    flame.rotation.set(tiltX, 0, tiltZ);
    group.add(flame);
  }
  return group;
}

/** 2026-11-13：其他模块登记的程序化道具（盒子奖励的占位模型），给选角 / 跑局转台用。 */
export const PROCEDURAL_PROPS = new Map<string, () => Group>();
function buildProcedural(key: string): Group {
  const registered = PROCEDURAL_PROPS.get(key);
  if (registered) return registered();
  switch (key) {
    case 'jifeng-spike': {
      const badge = new Group();
      const { model } = createJifengSpike(false);
      model.rotation.set(-.70, .38, 0, 'YXZ');
      badge.add(model);
      return badge;
    }
    case 'frost-grenade': return buildFrostGrenade();
    case 'fire-grenade': return buildFireGrenade();
    case 'ice-crystal': return buildIceCrystal();
    case 'flame-core': return buildFlameCore();
    default: {
      // Unknown key or a GLB that failed to load: a plain ink cube.
      const group = new Group();
      group.add(new Mesh(new CylinderGeometry(0.32, 0.32, 0.9, 6, 1), toon(0x2a2f3a, 0xc4ff6a, 0.25)));
      return group;
    }
  }
}

/**
 * Template for a key, normalised to a unit longest edge. GLB failures fall
 * back to the plain placeholder so the lobby never loses a can.
 */
export function loadPropTemplate(key: string): Promise<Group> {
  if (key === 'tete-hive-closed') return loadPropTemplate('tete-hive');
  let pending = templates.get(key);
  if (pending) return pending;
  if (GLB_KEYS.has(key)) {
    const url = new URL(`./assets/props/${key}.glb`, location.href).href;
    pending = loader().loadAsync(url).then((gltf) => {
      const root = new Group();
      root.name = `prop-template-${key}`;
      root.add(gltf.scene);
      capMobileObjectTextures(root, { colorMax: 512, dataMax: 512 });
      if (PBR_PROP_KEYS.has(key)) {
        gltf.scene.traverse((object) => {
          const mesh = object as Mesh;
          if (!mesh.isMesh) return;
          for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
            material.userData.preservePropMaterial = true;
          }
        });
      }
      normalise(root);
      return root;
    }).catch((error: unknown) => {
      console.warn(`[props] ${key}.glb failed, using placeholder`, error);
      const fallback = key === 'nannan-dewar' ? 'frost-grenade' : key === 'lulu-incendiary' ? 'fire-grenade' : 'fallback';
      const root = buildProcedural(fallback);
      root.userData.propLoadFailed = true;
      normalise(root);
      return root;
    });
  } else {
    const root = buildProcedural(key);
    root.name = `prop-template-${key}`;
    normalise(root);
    pending = Promise.resolve(root);
  }
  templates.set(key, pending);
  return pending;
}

const resolved = new Map<string, Group>();

/** Boot preload for the lobby actors, shared with the roster turntables. */
export function preloadLobbyProps(): Promise<void> {
  const keys = [...Object.values(THROWABLES), ...Object.values(SHELLS), ...Object.values(LAUNCHERS)];
  return Promise.all(keys.map((key) => loadPropTemplate(key).then((template) => {
    resolved.set(key, template);
  }))).then(() => undefined);
}

/** 盒子阻碍道具（C4 / 手雷 / EMP / 红狼手炮）与奖励道具（激素枪 / 金玫瑰 / 露娜玩偶 / 医疗无人机）预载。 */
export function preloadHazardProps(): Promise<void> {
  return Promise.all([...HAZARD_GLB_KEYS, ...REWARD_GLB_KEYS].map((key) => loadPropTemplate(key).then((template) => {
    if (!template.userData.propLoadFailed) resolved.set(key, template);
  }))).then(() => undefined);
}

/** Synchronous access after `preloadLobbyProps` (null if still pending). */
export function resolvedPropTemplate(key: string): Group | null {
  return resolved.get(key) ?? null;
}

const lobbyMaterials = new WeakMap<Material, Material>();

function lobbyMaterial(source: Material): Material {
  let material = lobbyMaterials.get(source);
  if (material) return material;
  if (source instanceof MeshStandardMaterial && source.userData.preservePropMaterial) {
    const lit = source.clone();
    if (!lit.emissiveMap && lit.emissive.getHex() === 0) {
      if (lit.map) {
        // Subtle albedo fill keeps textured PBR details bright in shadows & HUD wells.
        lit.emissiveMap = lit.map;
        lit.emissive.set(0xffffff);
        lit.emissiveIntensity = 0.28;
      } else {
        // Untextured segmented PBR materials (e.g. cannon / drone) also get a gentle albedo lift.
        lit.emissive.copy(lit.color);
        lit.emissiveIntensity = 0.22;
      }
    }
    applyCurvedWorld(lit);
    lobbyMaterials.set(source, lit);
    return lit;
  }
  const standard = source as MeshStandardMaterial & MeshToonMaterial;
  material = source instanceof MeshToonMaterial ? source.clone() : new MeshToonMaterial({
    map: standard.map ?? null,
    color: standard.map ? new Color(GLB_TEXTURE_LIFT, GLB_TEXTURE_LIFT, GLB_TEXTURE_LIFT) : standard.color.clone(),
    emissive: standard.emissive ? standard.emissive.clone() : new Color(0),
    emissiveMap: standard.emissiveMap ?? null,
    emissiveIntensity: standard.emissiveIntensity ?? 1,
    gradientMap: PROP_RAMP,
  });
  applyCurvedWorld(material);
  lobbyMaterials.set(source, material);
  return material;
}

/**
 * Lobby instances share geometry and use curved-world variants of their materials.
 */
export function instantiateLobbyProp(template: Group, size: number): Group {
  const root = template.clone(true);
  root.traverse((object) => {
    const part = object as Mesh;
    if (!part.isMesh) return;
    part.material = Array.isArray(part.material)
      ? part.material.map((material) => lobbyMaterial(material))
      : lobbyMaterial(part.material);
    part.castShadow = false;
    part.receiveShadow = false;
  });
  root.scale.setScalar(size);
  return root;
}

function makeLobbyProp(key: string | undefined, size: number, requireModel = false): Group | null {
  if (!key) return null;
  const template = resolvedPropTemplate(key);
  if (!template || (requireModel && template.userData.propLoadFailed)) return null;
  return instantiateLobbyProp(template, size);
}

export function createThrowableProp(id: string, size: number): Group | null {
  return makeLobbyProp(THROWABLES[id], size);
}

export function createShellProp(id: string, size: number): Group | null {
  return makeLobbyProp(SHELLS[id], size);
}

export function createLauncherProp(id: string, size: number): Group | null {
  return makeLobbyProp(LAUNCHERS[id], size, true);
}

/** Grip and muzzle locations in the unit-sized, centred launcher model. */
export function launcherAnchors(id: string): { grip: Vector3; muzzle: Vector3; support: Vector3 } {
  return id === 'nannan' ? {
    grip: new Vector3(-0.064, -0.090, -0.141),
    muzzle: new Vector3(0.007, 0.076, 0.5),
    support: new Vector3(-0.029, -0.052, 0.393),
  } : {
    grip: new Vector3(0, -0.128, -0.148),
    muzzle: new Vector3(0, 0.088, 0.5),
    support: new Vector3(0.044, 0.001, 0.211),
  };
}

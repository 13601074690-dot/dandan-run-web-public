import {
  Box3,
  CanvasTexture,
  ClampToEdgeWrapping,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { detectMobileGpuDevice } from '../config/space-city-lighting';
import { readBakeRuntimeConfig, tuneMaterial, type BakedLightingMode } from './corridor';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';
import { attachObstacleOutlines } from './obstacle-ink';
export { APPROACH_NEAR, APPROACH_FAR, APPROACH_LENGTH } from '../config/native-corridors';

interface ApproachBakeBundle {
  enabled: boolean;
  mode: BakedLightingMode;
  anisotropy: number;
  eLm: Texture | null;
  eAo: Texture | null;
  fLm: Texture | null;
  fAo: Texture | null;
  clonedMaterials: Map<string, Material>;
}

const approachBakeBundles = new WeakMap<Group, ApproachBakeBundle>();

function configureBakedTexture(tex: Texture | null, srgb: boolean, maxAnisotropy: number): Texture | null {
  if (!tex) return null;
  tex.channel = 1;
  tex.flipY = false;
  tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function findApproachKey(object: Object3D): 'E' | 'F' | null {
  let cur: Object3D | null = object;
  while (cur) {
    if (cur.name === 'OriginalApproachE') return 'E';
    if (cur.name === 'OriginalApproachF') return 'F';
    cur = cur.parent;
  }
  return null;
}

const CLIP_HANDLE = 'originalApproachModuleClip';

export function incomingCorridor(entry: number): '浮力走廊' | '黑室走廊' {
  return entry === 1 ? '浮力走廊' : '黑室走廊';
}

export function isOriginalApproachPoint(x: number, y: number, z: number): boolean {
  if (y < -0.1 || y > 5.65) return false;
  const az = Math.abs(z);
  return (Math.abs(Math.abs(x) - 25.5357475) <= 2.3 && az >= 10.1 && az <= 32.55) ||
    (x >= 27.4 && x <= 32.4 && z >= 10.1 && z <= 22.1) ||
    (x >= -32.4 && x <= -27.4 && z >= -22.1 && z <= -10.1);
}

export function approachVolumeGlsl(point: string, unity = false): string {
  const x = unity ? `(-${point}.x)` : `${point}.x`;
  return `(${point}.y >= -0.1 && ${point}.y <= 5.65 && (
    (abs(abs(${x}) - 25.5357475) <= 2.3 && abs(${point}.z) >= 10.1 && abs(${point}.z) <= 32.55) ||
    (${x} >= 27.4 && ${x} <= 32.4 && ${point}.z >= 10.1 && ${point}.z <= 22.1) ||
    (${x} >= -32.4 && ${x} <= -27.4 && ${point}.z >= -22.1 && ${point}.z <= -10.1)))`;
}

const APPROACH_COFFEE_MACHINE = /^SM-H-Government-Office-CoffeeMachine-01/i;

function replaceApproachVendingMachines(approachesScene: Group, vendorScene: Group, anisotropy: number): void {
  vendorScene.updateMatrixWorld(true);
  const vendorBox = new Box3().setFromObject(vendorScene);
  const vendorSize = vendorBox.getSize(new Vector3());
  const vendorCenter = vendorBox.getCenter(new Vector3());

  vendorScene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.userData.replacedApproachVending = true;
    object.frustumCulled = false;
    object.castShadow = true;
    object.receiveShadow = true;
    object.customDepthMaterial = getCurvedDepthMaterial();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial) {
        if (material.map) material.map.anisotropy = Math.min(8, anisotropy);
        if (material.normalMap) material.normalMap.anisotropy = Math.min(8, anisotropy);
      }
      applyCurvedWorld(material);
    }
  });

  approachesScene.updateMatrixWorld(true);
  const placeholders: Mesh[] = [];
  approachesScene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const sourceName = String(object.userData?.sourceObject || object.name || '');
    if (APPROACH_COFFEE_MACHINE.test(sourceName)) placeholders.push(object);
  });

  for (const placeholder of placeholders) {
    const parent = placeholder.parent;
    if (!parent) continue;
    const oldBox = new Box3().setFromObject(placeholder);
    const targetSize = oldBox.getSize(new Vector3());
    const targetCenter = oldBox.getCenter(new Vector3());

    // OriginalApproachE (x < 0) sits on the right side of the entry ramp and
    // leaves a huge floating vending machine sticking into the runway; remove it.
    if (targetCenter.x < 0) {
      placeholder.visible = false;
      continue;
    }

    const wrapper = new Group();
    wrapper.name = `${placeholder.name}-juice-vendor`;
    wrapper.userData.replacedApproachVending = true;
    wrapper.userData.originalBounds = {
      min: oldBox.min.toArray(),
      max: oldBox.max.toArray(),
    };
    wrapper.position.set(targetCenter.x, oldBox.min.y, targetCenter.z);
    // OriginalApproachF (x > 0, wall at +27.47, walkway at +25.54) faces -X;
    // OriginalApproachE (x < 0, side room at -29.12, walkway at -25.54) faces +X.
    wrapper.rotation.y = targetCenter.x > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

    const pivot = new Group();
    // Pre-rotation local X maps to corridor Z (width), Y to height, Z to wall depth (X),
    // matching the original obstacle Box3 1:1 so zero geometry encroaches onto the runway.
    pivot.scale.set(
      targetSize.z / Math.max(vendorSize.x, 1e-4),
      targetSize.y / Math.max(vendorSize.y, 1e-4),
      targetSize.x / Math.max(vendorSize.z, 1e-4),
    );

    const clone = vendorScene.clone(true);
    clone.position.set(-vendorCenter.x, -vendorBox.min.y, -vendorCenter.z);
    pivot.add(clone);
    wrapper.add(pivot);
    parent.add(wrapper);
    wrapper.updateMatrixWorld(true);
    attachObstacleOutlines(wrapper, 0.022);

    placeholder.geometry.dispose();
    parent.remove(placeholder);
  }
}

export async function loadHallApproaches(url: string, anisotropy = 8): Promise<Group> {
  const mobile = detectMobileGpuDevice();
  const bakeConfig = readBakeRuntimeConfig();
  const res = mobile ? 512 : 1024;
  const baseDir = url.replace(/[^/\\]+$/, '');
  const texLoader = new TextureLoader();
  const loadTex = (filename: string, srgb: boolean): Promise<Texture | null> =>
    texLoader
      .loadAsync(`${baseDir}lightmaps/${filename}`)
      .then((t) => configureBakedTexture(t, srgb, anisotropy))
      .catch(() => null);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const vendorUrl = new URL('../obstacles/juice-vendor.glb', new URL(url, document.baseURI)).href;

  let approaches;
  let juiceVendor;
  let eLm: Texture | null = null;
  let eAo: Texture | null = null;
  let fLm: Texture | null = null;
  let fAo: Texture | null = null;

  if (bakeConfig.enabled && !mobile) {
    [approaches, juiceVendor, eLm, eAo, fLm, fAo] = await Promise.all([
      loader.loadAsync(url),
      loader.loadAsync(vendorUrl),
      loadTex(`approach-e-lm-${res}.webp`, true),
      loadTex(`approach-e-ao-${res}.webp`, false),
      loadTex(`approach-f-lm-${res}.webp`, true),
      loadTex(`approach-f-ao-${res}.webp`, false),
    ]);
  } else {
    [approaches, juiceVendor] = await Promise.all([
      loader.loadAsync(url),
      loader.loadAsync(vendorUrl),
    ]);
    if (bakeConfig.enabled) {
      eLm = await loadTex(`approach-e-lm-${res}.webp`, true);
      eAo = await loadTex(`approach-e-ao-${res}.webp`, false);
      fLm = await loadTex(`approach-f-lm-${res}.webp`, true);
      fAo = await loadTex(`approach-f-ao-${res}.webp`, false);
    }
  }

  replaceApproachVendingMachines(approaches.scene, juiceVendor.scene, anisotropy);
  approachBakeBundles.set(approaches.scene, {
    enabled: bakeConfig.enabled,
    mode: bakeConfig.mode,
    anisotropy,
    eLm,
    eAo,
    fLm,
    fAo,
    clonedMaterials: new Map(),
  });
  return approaches.scene;
}

export function attachHallApproaches(hall: Group, template: Group, entry: number): void {
  const native = hall.getObjectByName('NativeHallMatched');
  if (!native) throw new Error('Matched hall required for original approaches');
  const materials = new Map<string, Material>();
  native.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.set(material.name, material);
  });
  const bundle = approachBakeBundles.get(template);
  const approaches = template.clone(true);
  approaches.name = 'OriginalHallApproaches';
  approaches.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    if (mesh.userData.replacedApproachVending || mesh.userData.obstacleInk) return;
    const sourceMaterial = materials.get(mesh.userData.sourceMaterial) ?? materials.get(mesh.userData.runtimeMaterialHint);
    if (!sourceMaterial) throw new Error(`Original approach material unavailable: ${mesh.userData.sourceMaterial}`);
    const matName = sourceMaterial.name || '';
    const srcMatName = String(mesh.userData.sourceMaterial || '');
    const isGlass = /glass/i.test(matName);
    const isEmission = /emission/i.test(matName) || /emission/i.test(srcMatName);
    const isDecal = /decal|nativecorneratlas|opacitymask/i.test(matName) || /decal/i.test(srcMatName);
    const isOpaqueArch = !isGlass && !isEmission && !isDecal && !((sourceMaterial as MeshStandardMaterial).alphaTest > 0);
    const approachKey = findApproachKey(mesh);
    const lm = approachKey === 'E' ? bundle?.eLm : approachKey === 'F' ? bundle?.fLm : null;
    const ao = approachKey === 'E' ? bundle?.eAo : approachKey === 'F' ? bundle?.fAo : null;

    if (bundle?.enabled && lm != null && isOpaqueArch && approachKey != null && Boolean(mesh.geometry.getAttribute('uv1'))) {
      const cacheKey = `${approachKey}:${sourceMaterial.uuid}`;
      let bakedMat = bundle.clonedMaterials.get(cacheKey);
      if (!bakedMat) {
        bakedMat = sourceMaterial.clone();
        bakedMat.name = `${sourceMaterial.name || 'mat'}_Approach${approachKey}Baked`;
        tuneMaterial(bakedMat, bundle.anisotropy, {
          interior: true,
          bakedLightMap: lm,
          bakedAoMap: ao,
          bakedMode: bundle.mode,
        });
        bundle.clonedMaterials.set(cacheKey, bakedMat);
      }
      mesh.material = bakedMat;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      return;
    }

    mesh.material = sourceMaterial;
    mesh.receiveShadow = !isGlass;
  });
  hall.add(approaches);
  const fSide = approaches.getObjectByName('OriginalApproachF');
  if (fSide) addPatternedGlassBacking(fSide as Group);
  hall.userData.corridorConnection = {
    incoming: incomingCorridor(entry),
    entrySide: entry === 1 ? '左侧' : '右侧',
    outgoing: incomingCorridor(1 - entry),
  };
}

let cachedPatternGlassMaterial: MeshStandardMaterial | null = null;

function patternedGlassMaterial(): MeshStandardMaterial {
  if (cachedPatternGlassMaterial) return cachedPatternGlassMaterial;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#728698');
    grad.addColorStop(0.55, '#596a7a');
    grad.addColorStop(1, '#3c4956');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    // Frosted diagonal sheen bands
    ctx.fillStyle = 'rgba(220, 236, 250, 0.14)';
    for (let x = -256; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 0);
      ctx.lineTo(x - 100, 256);
      ctx.lineTo(x - 128, 256);
      ctx.closePath();
      ctx.fill();
    }
    // Subtle vertical & horizontal mullion pattern matching p2's patterned glass
    ctx.fillStyle = 'rgba(24, 32, 40, 0.45)';
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 4, 256);
    ctx.fillRect(0, 126, 256, 4);
    ctx.fillStyle = 'rgba(225, 240, 255, 0.22)';
    for (let x = 4; x < 256; x += 64) ctx.fillRect(x, 0, 2, 256);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 1);
  const mat = new MeshStandardMaterial({
    map: tex,
    roughness: 0.22,
    metalness: 0.14,
    envMapIntensity: 1.3,
    side: DoubleSide,
  });
  applyCurvedWorld(mat, undefined, 'glass');
  cachedPatternGlassMaterial = mat;
  return mat;
}

/** Cover the broken outer wall breach on OriginalApproachF with patterned glass so zero sky leaks through. */
function addPatternedGlassBacking(fSide: Group): void {
  const geom = new PlaneGeometry(16, 7.0, 12, 2);
  const mesh = new Mesh(geom, patternedGlassMaterial());
  mesh.name = 'ApproachFPatternedGlassBacking';
  mesh.rotation.y = -Math.PI * 0.5;
  mesh.position.set(32.52, 3.2, 16.5);
  fSide.add(mesh);
}

interface ClipHandle {
  materials: Material[];
  meshes: Array<{ mesh: Mesh; material: Material | Material[]; beforeRender: Mesh['onBeforeRender'] }>;
}

/** Clip only the generic module's overlap, leaving its original buffers intact. */
export function clipCorridorModule(group: Group, minZ: number, maxZ: number): void {
  const worldToModule = new Matrix4();
  const range = new Vector2(minZ, maxZ);
  const copies = new Map<Material, Material>();
  const handle: ClipHandle = { materials: [], meshes: [] };
  let updatedFrame = -1;
  group.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh, original = mesh.material;
    const derive = (source: Material): Material => {
      const existing = copies.get(source);
      if (existing) return existing;
      const material = source.clone();
      const previousCompile = source.onBeforeCompile;
      const previousKey = source.customProgramCacheKey();
      material.name = `${source.name} (original approach junction)`;
      material.onBeforeCompile = (shader, renderer) => {
        previousCompile.call(material, shader, renderer);
        shader.uniforms.uModuleWorldToLocal = { value: worldToModule };
        shader.uniforms.uModuleVisibleRange = { value: range };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform mat4 uModuleWorldToLocal;\nvarying float vModuleLocalZ;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvModuleLocalZ = (uModuleWorldToLocal * modelMatrix * vec4(transformed, 1.0)).z;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec2 uModuleVisibleRange;\nvarying float vModuleLocalZ;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vModuleLocalZ < uModuleVisibleRange.x || vModuleLocalZ > uModuleVisibleRange.y) discard;');
      };
      material.customProgramCacheKey = () => `${previousKey}|original-approach-module-junction-v1`;
      copies.set(source, material);
      handle.materials.push(material);
      return material;
    };
    mesh.material = Array.isArray(original) ? original.map(derive) : derive(original);
    const beforeRender = mesh.onBeforeRender;
    mesh.onBeforeRender = (...args) => {
      const frame = args[0].info.render.frame;
      if (frame !== updatedFrame) { worldToModule.copy(group.matrixWorld).invert(); updatedFrame = frame; }
      beforeRender.apply(mesh, args);
    };
    handle.meshes.push({ mesh, material: original, beforeRender });
  });
  group.userData[CLIP_HANDLE] = handle;
  group.userData.visibleLocalZ = [minZ, maxZ];
}

export function disposeApproachModule(group: Group): void {
  const handle = group.userData[CLIP_HANDLE] as ClipHandle | undefined;
  if (handle) {
    for (const item of handle.meshes) { item.mesh.material = item.material; item.mesh.onBeforeRender = item.beforeRender; }
    for (const material of handle.materials) material.dispose();
    delete group.userData[CLIP_HANDLE];
  }
  // Frames are per-instance; corridor geometry and source textures are shared.
  const materials = new Set<Material>();
  for (const child of group.children) if (child.name === 'canopy-collar') child.traverse(object => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  for (const material of materials) material.dispose();
}

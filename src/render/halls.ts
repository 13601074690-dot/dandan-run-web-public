import {
  BufferGeometry,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Material,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { corridorBakeUniforms, readBakeRuntimeConfig, tuneMaterial, type BakedLightingMode } from './corridor';
import { removeHallConnectorVendingFragment } from './hall-connector-props';
import { pruneHallExteriorGeometry } from './hall-exterior-prune';
import { replaceOpeningVending } from './opening-vending';
import { detectMobileGpuDevice } from '../config/space-city-lighting';
import { capMobileObjectTextures } from './mobile-memory';

export interface HallTemplate {
  parts: Map<string, Group>;
  openingVending?: Group;
  triangles: number;
  sourceMeshes: number;
}

export const HALL_VARIANTS = ['NativeHallMobile', 'NativeHallMatched'];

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

function isInsideVariant(object: Object3D, targetName: string): boolean {
  let cur: Object3D | null = object;
  while (cur) {
    if (cur.name === targetName) return true;
    cur = cur.parent;
  }
  return false;
}

function applyBakeUniforms(mode: BakedLightingMode): void {
  if (mode === 'indirect') {
    corridorBakeUniforms.uBakedDirectDiffuseKeep.value = 1.0;
    corridorBakeUniforms.uBakedHemiKeep.value = 0.55;
    corridorBakeUniforms.uBakedIblDiffuseKeep.value = 0.55;
    corridorBakeUniforms.uBakedProcGiScale.value = 0.35;
    corridorBakeUniforms.uBakedFloorIndirectScale.value = 0.62;
    corridorBakeUniforms.uBakedShadowStrength.value = 0.0;
  } else {
    corridorBakeUniforms.uBakedDirectDiffuseKeep.value = 0.0;
    corridorBakeUniforms.uBakedHemiKeep.value = 0.12;
    corridorBakeUniforms.uBakedIblDiffuseKeep.value = 0.16;
    corridorBakeUniforms.uBakedProcGiScale.value = 0.12;
    corridorBakeUniforms.uBakedFloorIndirectScale.value = 0.94;
    corridorBakeUniforms.uBakedShadowStrength.value = 1.0;
  }
}

export async function loadHallTemplate(
  url: string,
  maxAnisotropy: number,
  onProgress?: (loaded: number, total: number) => void,
): Promise<HallTemplate> {
  const mobile = detectMobileGpuDevice();
  const bakeConfig = readBakeRuntimeConfig();
  const matchedRes = mobile ? 1024 : 2048;
  const mobileRes = mobile ? 512 : 1024;
  const baseDir = url.replace(/[^/\\]+$/, '');
  const texLoader = new TextureLoader();
  const loadTex = (filename: string, srgb: boolean): Promise<Texture | null> =>
    texLoader
      .loadAsync(`${baseDir}lightmaps/${filename}`)
      .then((t) => configureBakedTexture(t, srgb, maxAnisotropy))
      .catch(() => null);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const vendingUrl = new URL('lobby-vending-cluster.glb', new URL(url, document.baseURI)).href;
  let gltf;
  let vending;
  let matchedLm: Texture | null = null;
  let matchedAo: Texture | null = null;
  let mobileLm: Texture | null = null;
  let mobileAo: Texture | null = null;

  if (mobile) {
    gltf = await loader.loadAsync(url, (event) => {
      if (onProgress) onProgress(event.loaded, event.total || 0);
    });
    capMobileObjectTextures(gltf.scene, { colorMax: 1024, dataMax: 512 });
    vending = await loader.loadAsync(vendingUrl);
    capMobileObjectTextures(vending.scene, { colorMax: 512, dataMax: 512 });
    if (bakeConfig.enabled) {
      matchedLm = await loadTex(`hall-matched-lm-${matchedRes}.webp`, true);
      matchedAo = await loadTex(`hall-matched-ao-${matchedRes}.webp`, false);
      mobileLm = await loadTex(`hall-mobile-lm-${mobileRes}.webp`, true);
      mobileAo = await loadTex(`hall-mobile-ao-${mobileRes}.webp`, false);
    }
  } else if (bakeConfig.enabled) {
    [gltf, vending, matchedLm, matchedAo, mobileLm, mobileAo] = await Promise.all([
      loader.loadAsync(url, (event) => {
        if (onProgress) onProgress(event.loaded, event.total || 0);
      }),
      loader.loadAsync(vendingUrl),
      loadTex(`hall-matched-lm-${matchedRes}.webp`, true),
      loadTex(`hall-matched-ao-${matchedRes}.webp`, false),
      loadTex(`hall-mobile-lm-${mobileRes}.webp`, true),
      loadTex(`hall-mobile-ao-${mobileRes}.webp`, false),
    ]);
  } else {
    [gltf, vending] = await Promise.all([
      loader.loadAsync(url, (event) => {
        if (onProgress) onProgress(event.loaded, event.total || 0);
      }),
      loader.loadAsync(vendingUrl),
    ]);
  }

  if (bakeConfig.enabled) {
    applyBakeUniforms(bakeConfig.mode);
  }

  gltf.scene.updateMatrixWorld(true);
  const opening = gltf.scene.getObjectByName('NativeHallMobile') as Group | undefined;
  if (opening) replaceOpeningVending(opening, vending.scene, maxAnisotropy);

  let sourceMeshes = 0;
  let triangles = 0;
  const tuned = new Set<Material>();
  const matchedBakedClones = new Map<Material, Material>();
  const mobileBakedClones = new Map<Material, Material>();
  const unbakedSourceByVariant = new Map<string, Set<Material>>();

  gltf.scene.traverse((object) => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    removeHallConnectorVendingFragment(mesh);
    pruneHallExteriorGeometry(mesh);
    if (!mesh.visible) return;
    sourceMeshes++;
    const index = mesh.geometry.getIndex();
    triangles += index ? index.count / 3 : mesh.geometry.getAttribute('position').count / 3;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const firstName = materials[0]?.name || '';
    const isGlass = /glass/i.test(firstName);
    const isRefCalib = /Reference color calibration/.test(firstName);
    const isDecalOrEmissive = /decal|emission|opacitymask|newblockarea/i.test(firstName);
    const isOpaqueArch =
      !isGlass &&
      !isRefCalib &&
      !isDecalOrEmissive &&
      !((materials[0] as MeshStandardMaterial)?.alphaTest > 0);

    // 封闭总裁厅外壳接收角色/陈设软阴影，自身不挡顶光，确保大厅内角色与陈设投出清晰斜向光影
    mesh.receiveShadow = !isGlass && !isRefCalib;
    mesh.castShadow = false;

    for (const material of materials) {
      // The prefabs ship flat "Reference color calibration" swatch quads
      // (NativeHallMobile_11/13/14/15: blue diamond zone, amber chevron pair,
      // ink wordmark band). The shipped runtime draws the real signage artwork
      // through a decal shader; the player never sees solid rectangles there
      // (see the approved mobile capture), so the swatches stay hidden. The
      // lobby stage redraws the artwork on the exact same zones.
      if (/Reference color calibration/.test(material.name || '')) {
        mesh.visible = false;
      }
      if (!tuned.has(material)) {
        tuned.add(material);
        tuneMaterial(material, maxAnisotropy);
      }
    }

    const hasUv1 = Boolean(mesh.geometry.getAttribute('uv1'));
    if (bakeConfig.enabled && isOpaqueArch && hasUv1) {
      const inMatched = isInsideVariant(mesh, 'NativeHallMatched');
      const inMobile = !inMatched && isInsideVariant(mesh, 'NativeHallMobile');
      const lm = inMatched ? matchedLm : inMobile ? mobileLm : null;
      const ao = inMatched ? matchedAo : inMobile ? mobileAo : null;
      const clones = inMatched ? matchedBakedClones : inMobile ? mobileBakedClones : null;
      const variantName = inMatched ? 'NativeHallMatched' : inMobile ? 'NativeHallMobile' : '';

      if (lm && clones && variantName) {
        let keepSet = unbakedSourceByVariant.get(variantName);
        if (!keepSet) {
          keepSet = new Set<Material>();
          unbakedSourceByVariant.set(variantName, keepSet);
        }
        const nextMats = materials.map((material) => {
          keepSet!.add(material);
          let cloned = clones.get(material);
          if (!cloned) {
            cloned = material.clone();
            cloned.name = `${material.name || 'mat'}_${variantName}Baked`;
            clones.set(material, cloned);
            tuneMaterial(cloned, maxAnisotropy, {
              interior: true,
              bakedLightMap: lm,
              bakedAoMap: ao,
              bakedMode: bakeConfig.mode,
            });
          }
          return cloned;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    }
  });

  const parts = new Map<string, Group>();
  for (const name of HALL_VARIANTS) {
    const node = gltf.scene.getObjectByName(name) as Group | undefined;
    if (node) {
      // Preserve tuned unbaked source materials for non-UV1 attachments (hall-connectors / original-approaches)
      // without exposing any renderable geometry to raycasters or traverseVisible.
      const keepSet = unbakedSourceByVariant.get(name);
      if (keepSet && keepSet.size > 0) {
        const refGeo = new BufferGeometry();
        refGeo.setAttribute('position', new Float32BufferAttribute([], 3));
        const refMesh = new Mesh(refGeo, Array.from(keepSet));
        refMesh.name = '__UnbakedHallMaterialsRef';
        refMesh.visible = false;
        refMesh.frustumCulled = false;
        node.add(refMesh);
      }
      parts.set(name, node);
    }
  }
  if (!parts.size) throw new Error('hall GLB has no named hall roots');

  return { parts, openingVending: opening ? vending.scene : undefined, triangles, sourceMeshes };
}

export function instantiateHall(template: HallTemplate, variant: string): Group | null {
  if (!template.parts.has(variant)) return null;
  const group = new Group();
  group.name = `hall-${variant}`;
  group.add(template.parts.get(variant)!.clone(true));
  if (variant === 'NativeHallMobile' && template.openingVending) group.add(template.openingVending.clone(true));
  return group;
}

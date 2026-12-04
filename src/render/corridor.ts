import {
  BufferGeometry,
  ClampToEdgeWrapping,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';
import { spaceCityBakedShadowUniforms } from './lighting';
import { attachObstacleOutlines } from './obstacle-ink';
import { ARCH_FLOOR_MARK, ARCH_WALL_MARK, detectMobileGpuDevice } from '../config/space-city-lighting';

export const archGiUniforms = {
  uArchGiStrength: { value: 1.0 },
};

export type BakedLightingMode = 'subtractive' | 'indirect';

export const corridorBakeUniforms = {
  uBakedDirectDiffuseKeep: { value: 0.0 },
  uBakedHemiKeep: { value: 0.15 },
  uBakedIblDiffuseKeep: { value: 0.18 },
  uBakedProcGiScale: { value: 0.12 },
  uBakedFloorIndirectScale: { value: 0.92 },
  uBakedShadowStrength: { value: 1.0 },
  uBakedShadowTint: spaceCityBakedShadowUniforms.uBakedShadowTint,
  uBakedShadowFloor: spaceCityBakedShadowUniforms.uBakedShadowFloor,
};

/** Architecture uses the original real-time lighting by default. Bake previews opt in. */
export function readBakeRuntimeConfig(): { enabled: boolean; mode: BakedLightingMode } {
  if (typeof window === 'undefined') return { enabled: false, mode: 'subtractive' };
  const params = new URLSearchParams(window.location.search);
  const baked = params.get('bakedLighting');
  const mode = params.get('bakedMode') === 'indirect' ? 'indirect' : 'subtractive';
  const enabled = baked === '1' || (baked === null && mode === 'indirect');
  return { enabled, mode };
}

function findVariantName(object: Object3D): string | null {
  let cur: Object3D | null = object;
  while (cur) {
    if (VARIANTS.includes(cur.name)) return cur.name;
    cur = cur.parent;
  }
  return null;
}

export interface CorridorPart {
  name: string;
  node: Group;
}

export interface CorridorTemplate {
  parts: Map<string, CorridorPart>;
  variantNames: string[];
  rightProps: string[];
  triangles: number;
  sourceMeshes: number;
}

export interface CorridorArrangement {
  variant: string;
  props: boolean[];
}

const VARIANTS = ['NativeWideStraight', 'NativeCompleteAlcove', 'NativeWidenEntry', 'NativeNarrowExit'];
const VARIANT_LIGHTMAP_SLUGS: Record<string, string> = {
  NativeWideStraight: 'wide-straight',
  NativeCompleteAlcove: 'complete-alcove',
  NativeWidenEntry: 'widen-entry',
  NativeNarrowExit: 'narrow-exit',
};
/** 方案 A：直廊天花板与上段墙/玻璃整体抬升高度（m），屋顶由 5.47m → 7.27m，最低顶框 5.10m → 6.90m。 */
export const CORRIDOR_CEILING_LIFT = 1.8;
const CEILING_LOCK_Y = 3.45;
const CEILING_RIGID_Y = 4.95;

function smoothstep01(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * 按模块世界 Y 分段抬升走廊外壳顶点（加载期一次性执行，零每帧开销）：
 * - y ≤ 3.45m（地面、侧门洞 0~3.22m、踢脚与护栏）保持 1:1 原始比例；
 * - 3.45m < y < 4.95m（上段墙面、立柱与落地玻璃上段）线性平滑向上延长；
 * - y ≥ 4.95m（吊顶、灯带与外屋顶）刚性上移，不拉厚、不畸变；
 * - 首段 `NativeWidenEntry` 沿 +Z(开场大厅 5.47m 口) → -Z(直廊 7.27m 口) 平滑斜坡过渡。
 */
function raiseCorridorShell(part: Group, variantName: string, rootInverse: Matrix4): void {
  const rampOpening = variantName === 'NativeWidenEntry';
  const toModule = new Matrix4();
  const fromModule = new Matrix4();
  const v = new Vector3();
  const span = Math.max(0.001, CEILING_RIGID_Y - CEILING_LOCK_Y);

  part.traverse((object) => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    const geometry = mesh.geometry as BufferGeometry;
    const pos = geometry.getAttribute('position');
    if (!pos) return;
    toModule.multiplyMatrices(rootInverse, mesh.matrixWorld);
    fromModule.copy(toModule).invert();
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(toModule);
      if (v.y > CEILING_LOCK_Y) {
        const yFactor = v.y >= CEILING_RIGID_Y ? 1 : (v.y - CEILING_LOCK_Y) / span;
        const zFactor = rampOpening ? smoothstep01((13.5 - v.z) / (13.5 - 3.0)) : 1;
        v.y += CORRIDOR_CEILING_LIFT * yFactor * zFactor;
      }
      v.applyMatrix4(fromModule);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
    }
    geometry.setAttribute('position', new Float32BufferAttribute(out, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
const MRIG = 2147483647;
const MSEED = 161803398;

// System.Random's legacy subtractive generator. Native corridor props use a
// seeded System.Random instance, so matching the sequence preserves the
// authored prop rhythm instead of approximating it.
class DotNetRandom {
  private readonly seedArray = new Int32Array(56);
  private inext = 0;
  private inextp = 21;

  constructor(seed: number) {
    const subtraction = Math.min(Math.abs(seed | 0), MRIG);
    let mj = MSEED - subtraction;
    this.seedArray[55] = mj;
    let mk = 1;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      this.seedArray[ii] = mk;
      mk = mj - mk;
      if (mk < 0) mk += MRIG;
      mj = this.seedArray[ii];
    }
    for (let k = 1; k < 5; k++) {
      for (let i = 1; i < 56; i++) {
        this.seedArray[i] -= this.seedArray[1 + ((i + 30) % 55)];
        if (this.seedArray[i] < 0) this.seedArray[i] += MRIG;
      }
    }
  }

  nextDouble(): number {
    let locInext = this.inext + 1;
    if (locInext >= 56) locInext = 1;
    let locInextp = this.inextp + 1;
    if (locInextp >= 56) locInextp = 1;
    let result = this.seedArray[locInext] - this.seedArray[locInextp];
    if (result === MRIG) result--;
    if (result < 0) result += MRIG;
    this.seedArray[locInext] = result;
    this.inext = locInext;
    this.inextp = locInextp;
    return result * (1 / MRIG);
  }
}

export function tuneMaterial(
  material: Material,
  maxAnisotropy: number,
  options: {
    interior?: boolean;
    bakedLightMap?: Texture | null;
    bakedAoMap?: Texture | null;
    bakedMode?: BakedLightingMode;
  } = {},
): void {
  const interior = options.interior !== false;
  const standard = material as MeshStandardMaterial;
  const name = material.name || '';
  const glass = /glass/i.test(name);
  const emission = /emission/i.test(name);
  const decal = /decal|nativecorneratlas|opacitymask/i.test(name);

  if (standard.map) standard.map.anisotropy = Math.min(8, maxAnisotropy);
  if (standard.normalMap) standard.normalMap.anisotropy = Math.min(8, maxAnisotropy);

  if (glass) {
    standard.transparent = true;
    standard.opacity = Math.max(0.10, standard.opacity) * 0.76;
    standard.roughness = 0.04;
    standard.metalness = 0.08;
    standard.envMapIntensity = 1.65;
    standard.depthWrite = false;
    standard.side = DoubleSide;
    standard.dithering = true;
    applyCurvedWorld(standard, undefined, 'glass');
    return;
  }

  if (emission) {
    // 激活原场景顶部嵌入式线性冷白 LED 灯带与自发光标识（再增强一档 HDR 辐射度，配合 Bloom 形成饱满光晕）
    standard.emissive.setRGB(0.90, 0.97, 1.0);
    if (standard.map) standard.emissiveMap = standard.map;
    standard.emissiveIntensity = 3.72;
    standard.roughness = 0.20;
    standard.metalness = 0.1;
    standard.envMapIntensity = 0.72;
  } else if (standard.alphaTest > 0) {
    standard.transparent = false;
    standard.depthWrite = true;
    standard.side = DoubleSide;
    standard.roughness = 0.42;
    standard.envMapIntensity = 0.85;
  } else {
    standard.roughness = 0.42;
    standard.metalness = 0.08;
    standard.envMapIntensity = interior ? 0.82 : 0.62;
    standard.side = decal ? DoubleSide : FrontSide;
    standard.shadowSide = DoubleSide;
  }

  const allowFloorSsr = interior && !emission && !decal && !(standard.alphaTest > 0);
  const hasBakedLm = !glass && !emission && !decal && !(standard.alphaTest > 0) && Boolean(options.bakedLightMap);
  const bakedMode = options.bakedMode ?? 'subtractive';
  if (hasBakedLm && options.bakedLightMap) {
    standard.lightMap = options.bakedLightMap;
    standard.lightMapIntensity = bakedMode === 'indirect' ? 0.72 : 3.85;
  }
  if (hasBakedLm && options.bakedAoMap) {
    standard.aoMap = options.bakedAoMap;
    standard.aoMapIntensity = 0.65;
  }
  standard.needsUpdate = true;

  const cacheSuffix = `sc-arch-${allowFloorSsr ? 'in' : 'ext'}-${emission ? 'em' : 'std'}${
    hasBakedLm ? `-baked-${bakedMode}` : ''
  }`;

  applyCurvedWorld(
    standard,
    (shader) => {
      shader.uniforms.uArchGiStrength = archGiUniforms.uArchGiStrength;
      if (hasBakedLm) {
        shader.uniforms.uBakedDirectDiffuseKeep = corridorBakeUniforms.uBakedDirectDiffuseKeep;
        shader.uniforms.uBakedHemiKeep = corridorBakeUniforms.uBakedHemiKeep;
        shader.uniforms.uBakedIblDiffuseKeep = corridorBakeUniforms.uBakedIblDiffuseKeep;
        shader.uniforms.uBakedProcGiScale = corridorBakeUniforms.uBakedProcGiScale;
        shader.uniforms.uBakedFloorIndirectScale = corridorBakeUniforms.uBakedFloorIndirectScale;
        shader.uniforms.uBakedShadowStrength = corridorBakeUniforms.uBakedShadowStrength;
        shader.uniforms.uBakedShadowTint = corridorBakeUniforms.uBakedShadowTint;
        shader.uniforms.uBakedShadowFloor = corridorBakeUniforms.uBakedShadowFloor;
      }

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vScUnbentWorld;\nvarying vec3 vScWorldNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvScUnbentWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvScWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      const bakedUniformDecls = hasBakedLm
        ? `\nuniform float uBakedDirectDiffuseKeep;\nuniform float uBakedHemiKeep;\nuniform float uBakedIblDiffuseKeep;\nuniform float uBakedProcGiScale;\nuniform float uBakedFloorIndirectScale;\nuniform float uBakedShadowStrength;\nuniform vec3 uBakedShadowTint;\nuniform vec3 uBakedShadowFloor;`
        : '';

      let frag = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uArchGiStrength;${bakedUniformDecls}\nvarying vec3 vScUnbentWorld;\nvarying vec3 vScWorldNormal;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float scAlbedoLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          float scFloorMask = ${allowFloorSsr ? 'step(0.84, vScWorldNormal.y) * (1.0 - smoothstep(0.12, 0.28, abs(vScUnbentWorld.y)))' : '0.0'};
          float scMetalTrim = (1.0 - scFloorMask) * (1.0 - smoothstep(0.15, 0.36, scAlbedoLuma)) * (1.0 - step(0.78, abs(vScWorldNormal.y)));
          if (scFloorMask > 0.5) {
            roughnessFactor = clamp(0.14 + (1.0 - scAlbedoLuma) * 0.22, 0.11, 0.30);
          } else if (scMetalTrim > 0.5) {
            roughnessFactor = 0.26;
          } else if (vScWorldNormal.y < -0.72) {
            roughnessFactor = 0.35;
          } else {
            roughnessFactor = ${emission ? '0.24' : '0.43'};
          }`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          if (scFloorMask > 0.5) {
            metalnessFactor = 0.05;
          } else if (scMetalTrim > 0.5) {
            metalnessFactor = 0.68;
          } else if (vScWorldNormal.y < -0.72) {
            metalnessFactor = 0.22;
          } else {
            metalnessFactor = 0.08;
          }`,
        );

      if (hasBakedLm) {
        frag = frag
          .replace(
            '#include <lights_fragment_begin>',
            `#include <lights_fragment_begin>
            float scDynShadow = 1.0;
            #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
            if ( receiveShadow ) {
              DirectionalLightShadow scSunShadow = directionalLightShadows[ 0 ];
              scDynShadow = getShadow(
                directionalShadowMap[ 0 ],
                scSunShadow.shadowMapSize,
                scSunShadow.shadowIntensity,
                scSunShadow.shadowBias,
                scSunShadow.shadowRadius,
                vDirectionalShadowCoord[ 0 ]
              );
            }
            #endif
            float scSunDotNL = 0.0;
            #if NUM_DIR_LIGHTS > 0
            scSunDotNL = saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) );
            #endif
            reflectedLight.directDiffuse *= uBakedDirectDiffuseKeep;
            #if defined( RE_IndirectDiffuse )
            irradiance *= uBakedHemiKeep;
            vec3 scPreLmIrradiance = irradiance;
            #endif`,
          )
          .replace(
            '#include <lights_fragment_maps>',
            `#include <lights_fragment_maps>
            #if defined( RE_IndirectDiffuse )
            {
              vec3 scLmIrradiance = irradiance - scPreLmIrradiance;
              float scSunFacing = smoothstep( 0.0, 0.22, scSunDotNL );
              vec3 scShadowTarget = min( scLmIrradiance, max( scLmIrradiance * uBakedShadowTint, uBakedShadowFloor ) );
              vec3 scModulatedLm = mix( scShadowTarget, scLmIrradiance, mix( 1.0, scDynShadow, scSunFacing * uBakedShadowStrength ) );
              irradiance = scPreLmIrradiance + scModulatedLm;
              iblIrradiance *= uBakedIblDiffuseKeep;
            }
            #endif`,
          );
      }

      const floorScaleExpr = hasBakedLm ? 'uBakedFloorIndirectScale' : '0.62';
      const procGiScaleExpr = hasBakedLm ? ' * uBakedProcGiScale' : '';
      frag = frag
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            // 压深微晶石地面暗部环境光（使窗框斜向投影与大厅角色阴影再深邃一档），同时保持墙面与吊顶顺滑多跳 GI！
            reflectedLight.indirectDiffuse *= mix(1.0, ${floorScaleExpr}, scFloorMask);
            reflectedLight.indirectSpecular *= mix(1.0, 0.74, scFloorMask);
            float nonFloor = 1.0 - scFloorMask * 0.92;
            float floorBounceH = exp(-max(0.0, vScUnbentWorld.y) * 0.58);
            float wallOrCeil = clamp(1.0 - vScWorldNormal.y * 0.94, 0.0, 1.25);
            vec3 warmFloorBounce = vec3(1.0, 0.89, 0.74) * floorBounceH * wallOrCeil * 0.14 * nonFloor;
            float skyLift = smoothstep(0.35, 5.8, vScUnbentWorld.y);
            vec3 coolSkyGi = vec3(0.50, 0.73, 0.98) * (0.042 + 0.082 * skyLift) * nonFloor;
            float ledWash = smoothstep(3.4, 6.8, vScUnbentWorld.y) * 0.12;
            reflectedLight.indirectDiffuse += diffuseColor.rgb * (warmFloorBounce + coolSkyGi + vec3(0.84, 0.93, 1.0) * ledWash) * uArchGiStrength${procGiScaleExpr};
          }`,
        )
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          if (!gl_FrontFacing && scFloorMask < 0.5) {
            gl_FragColor.a = ${ARCH_WALL_MARK.toFixed(3)};
          } else {
            gl_FragColor.a = scFloorMask > 0.5 ? ${ARCH_FLOOR_MARK.toFixed(3)} : ${ARCH_WALL_MARK.toFixed(3)};
          }`,
        );
      shader.fragmentShader = frag;
    },
    cacheSuffix,
  );
}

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

export async function loadCorridorTemplate(
  url: string,
  maxAnisotropy: number,
  onProgress?: (loaded: number, total: number) => void,
): Promise<CorridorTemplate> {
  const mobile = detectMobileGpuDevice();
  const bakeConfig = readBakeRuntimeConfig();
  const res = mobile ? 512 : 1024;
  const baseDir = url.replace(/[^/\\]+$/, '');
  const texLoader = new TextureLoader();
  const loadTex = (filename: string, srgb: boolean): Promise<Texture | null> =>
    texLoader
      .loadAsync(`${baseDir}lightmaps/${filename}`)
      .then((t) => configureBakedTexture(t, srgb, maxAnisotropy))
      .catch(() => null);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const variantBakedMaps = new Map<string, { lm: Texture | null; ao: Texture | null }>();
  const loadAllVariantTextures = async (): Promise<void> => {
    await Promise.all(
      Object.entries(VARIANT_LIGHTMAP_SLUGS).map(async ([variantName, slug]) => {
        const [lm, ao] = await Promise.all([
          loadTex(`${slug}-lm-${res}.webp`, true),
          loadTex(`${slug}-ao-${res}.webp`, false),
        ]);
        variantBakedMaps.set(variantName, { lm, ao });
      }),
    );
  };

  let gltf;
  if (bakeConfig.enabled && !mobile) {
    [gltf] = await Promise.all([
      loader.loadAsync(url, (event) => {
        if (onProgress) onProgress(event.loaded, event.total || 0);
      }),
      loadAllVariantTextures(),
    ]);
  } else {
    gltf = await loader.loadAsync(url, (event) => {
      if (onProgress) onProgress(event.loaded, event.total || 0);
    });
    if (bakeConfig.enabled) {
      await loadAllVariantTextures();
    }
  }

  if (bakeConfig.enabled) {
    if (bakeConfig.mode === 'indirect') {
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

  gltf.scene.updateMatrixWorld(true);

  const parts = new Map<string, CorridorPart>();
  let sourceMeshes = 0;
  let triangles = 0;
  const tuned = new Set<Material>();
  const bakedClonesByVariant = new Map<string, Map<Material, Material>>();
  const rightProps = ['DarkCaseStack', 'LightCaseStack', 'TripoCoffeeWall', 'HAAVK_Feature'];
  gltf.scene.traverse((object) => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    sourceMeshes++;
    const geometry = mesh.geometry;
    const index = geometry.getIndex();
    triangles += index ? index.count / 3 : geometry.getAttribute('position').count / 3;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const firstName = materials[0]?.name || '';
    const isGlass = /glass/i.test(firstName);
    const isDecalOrEmissive = /decal|emission/i.test(firstName);
    const isOpaqueArch = !isGlass && !isDecalOrEmissive && !((materials[0] as MeshStandardMaterial)?.alphaTest > 0);
    const variantName = findVariantName(mesh);
    const variantMaps = variantName ? variantBakedMaps.get(variantName) : undefined;
    const isBaked =
      bakeConfig.enabled &&
      Boolean(variantMaps?.lm) &&
      isOpaqueArch &&
      Boolean(geometry.getAttribute('uv1'));

    const isMobileFrame = /frame|pillar|support|mullion|beam|rail/i.test(`${mesh.name} ${firstName}`);
    mesh.receiveShadow = !isGlass;
    mesh.castShadow = !isBaked && !isGlass && !isDecalOrEmissive && (!mobile || isMobileFrame);
    if (mesh.castShadow) mesh.customDepthMaterial = getCurvedDepthMaterial();

    if (isBaked && variantName && variantMaps) {
      let variantClones = bakedClonesByVariant.get(variantName);
      if (!variantClones) {
        variantClones = new Map<Material, Material>();
        bakedClonesByVariant.set(variantName, variantClones);
      }
      const nextMats = materials.map((material) => {
        let cloned = variantClones!.get(material);
        if (!cloned) {
          cloned = material.clone();
          cloned.name = `${material.name || 'mat'}_${variantName}_Baked`;
          variantClones!.set(material, cloned);
          tuneMaterial(cloned, maxAnisotropy, {
            interior: true,
            bakedLightMap: variantMaps.lm,
            bakedAoMap: variantMaps.ao,
            bakedMode: bakeConfig.mode,
          });
        }
        return cloned;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    } else {
      for (const material of materials) {
        if (tuned.has(material)) continue;
        tuned.add(material);
        tuneMaterial(material, maxAnisotropy);
      }
    }
  });

  const reference = gltf.scene.getObjectByName(VARIANTS[0]);
  const root = reference?.parent;
  if (!root) throw new Error('corridor GLB has no NativeCompleteCorridor root');
  const rootInverse = root.matrixWorld.clone().invert();
  for (const child of [...root.children]) {
    if (!child.name) continue;
    if (VARIANTS.includes(child.name)) {
      raiseCorridorShell(child as Group, child.name, rootInverse);
      parts.set(child.name, { name: child.name, node: child as Group });
    } else if (rightProps.includes(child.name)) {
      attachObstacleOutlines(child, 0.020);
      parts.set(child.name, { name: child.name, node: child as Group });
    }
  }

  return {
    parts,
    variantNames: VARIANTS.slice(),
    rightProps,
    triangles,
    sourceMeshes,
  };
}

export function corridorArrangement(
  seed: number,
  moduleIndex: number,
  moduleCount: number,
): CorridorArrangement {
  const boundary = moduleIndex === 0 || moduleIndex === moduleCount - 1;
  let block = (seed + Math.floor(moduleIndex / 4) * 7919) >>> 0;
  block = (block ^ (block >>> 16)) >>> 0;
  block = Math.imul(block, 2246822519) >>> 0;
  block = (block ^ (block >>> 13)) >>> 0;
  const useAlcove = !boundary && moduleIndex % 4 === 1 + (block % 2);
  // The authored widen/narrow collars deform the walkway between 4.3 m and
  // 9.07 m. Hall mouths are matched to the wide section, so every module is
  // built straight; no taper adapter is ever selected.
  const variant = useAlcove ? 'NativeCompleteAlcove' : 'NativeWideStraight';

  const random = new DotNetRandom((seed + moduleIndex * 3571) | 0);
  const props: boolean[] = [];
  for (let i = 0; i < 4; i++) {
    // NativeCorridorVariant.solidSideProps == true: side props are never
    // authored into section boundaries or the complete alcove modules.
    const safe = !boundary && !useAlcove;
    props.push(safe && random.nextDouble() < 0.7);
  }
  return { variant, props };
}

export function instantiateCorridorModule(template: CorridorTemplate, arrangement: CorridorArrangement): Group {
  const group = new Group();
  group.name = `corridor-${arrangement.variant}`;
  const variant = template.parts.get(arrangement.variant);
  if (variant) group.add(variant.node.clone(true));
  template.rightProps.forEach((name, index) => {
    if (!arrangement.props[index]) return;
    const part = template.parts.get(name);
    if (!part) return;
    const clone = part.node.clone(true);
    clone.position.z = 28.5 * 0.5 - (3 + index * 6.6);
    group.add(clone);
  });
  return group;
}

export function countCorridorTriangles(group: Group): number {
  let count = 0;
  group.traverse((object) => {
    if (!(object as Mesh).isMesh) return;
    const geometry = (object as Mesh).geometry as BufferGeometry;
    const index = geometry.getIndex();
    count += index ? index.count / 3 : geometry.getAttribute('position').count / 3;
  });
  return count;
}

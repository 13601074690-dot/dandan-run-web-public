import { Color, MeshStandardMaterial, Texture, Vector2 } from 'three';

export interface OriginalMaterialSource {
  name: string; source: string; shader: string; renderQueue: number; keywords: string[];
  floats: Record<string, number>; colors: Record<string, number[]>;
  textures: Record<string, { file: string; scale: number[]; offset: number[] }>;
}

/** Rebuild the source NativeCornerAtlas fragment mapping, retaining raw UVs
 * and vertex alpha tile IDs. Do not bake fract() into the mesh vertices. */
export function applyOriginalObstacleAtlas(
  material: MeshStandardMaterial,
  source: OriginalMaterialSource,
  maps: Map<string, Texture>,
  useSceneAmbient = false,
): void {
  if (!source.shader.includes('NativeCornerAtlas')) return;
  const f = source.floats;
  const transform = source.textures._MainTex;
  const colors = source.colors._Color ?? [1, 1, 1, 1];
  const packedNormal = maps.get('_NRMap');
  const lightMap = useSceneAmbient ? null : maps.get('_LightMap');
  // The source has its own vertex tint and constant-colour branch. Let neither
  // Three's vertex alpha handling nor the material colour multiply it again.
  material.vertexColors = false;
  material.color.setRGB(1, 1, 1);
  material.opacity = 1;
  material.transparent = false;
  material.roughness = f._Roughness ?? 0.55;
  material.envMapIntensity = 0;
  if (packedNormal && (f._HasNormal ?? 0) > 0.5) material.normalMap = packedNormal;
  const uniforms = {
    uOriginalAtlas: { value: f._Atlas ?? 0 },
    uOriginalAtlasSize: { value: f._AtlasSize ?? 2048 },
    uOriginalTileSize: { value: f._TileSize ?? 128 },
    uOriginalPadding: { value: f._Padding ?? 4 },
    uOriginalSpecial: { value: f._SpecPosCount ?? 0 },
    uOriginalScale: { value: new Vector2().fromArray(transform?.scale ?? [1, 1]) },
    uOriginalOffset: { value: new Vector2().fromArray(transform?.offset ?? [0, 0]) },
    uOriginalConstant: { value: f._Constant ?? 0 },
    uOriginalConstantColor: { value: new Color(colors[0], colors[1], colors[2]) },
    uOriginalAlphaClip: { value: f._AlphaClip ?? 0 },
    uOriginalLightMap: { value: lightMap ?? null },
  };
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 nativeUv0;
attribute vec2 nativeUv1;
attribute vec4 nativeColor;
varying vec2 vOriginalUv0;
varying vec2 vOriginalUv1;
varying vec4 vOriginalColor;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vOriginalUv0 = nativeUv0;
vOriginalUv1 = nativeUv1;
vOriginalColor = nativeColor;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vOriginalUv0;
varying vec2 vOriginalUv1;
varying vec4 vOriginalColor;
uniform float uOriginalAtlas;
uniform float uOriginalAtlasSize;
uniform float uOriginalTileSize;
uniform float uOriginalPadding;
uniform float uOriginalSpecial;
uniform vec2 uOriginalScale;
uniform vec2 uOriginalOffset;
uniform float uOriginalConstant;
uniform vec3 uOriginalConstantColor;
uniform float uOriginalAlphaClip;
uniform sampler2D uOriginalLightMap;
vec2 originalObstacleUv() {
  vec2 uv = vOriginalUv0 * uOriginalScale + uOriginalOffset;
  if (uOriginalAtlas > 0.5) {
    float tile = floor(vOriginalColor.a * 255.0 + 0.5);
    float count = uOriginalAtlasSize / uOriginalTileSize;
    vec2 origin = vec2(mod(tile, count), floor(tile / count)) / count;
    float special = tile < uOriginalSpecial ? 1.0 : 0.0;
    float padding = uOriginalPadding - special;
    vec2 scale = vec2(uOriginalTileSize - 2.0 * padding,
      mix(uOriginalTileSize, 4.0 * uOriginalTileSize, special) - 2.0 * padding) / uOriginalAtlasSize;
    vec2 mapped = origin + fract(vec2(uv.x, -uv.y)) * scale
      + mix(uOriginalPadding / uOriginalAtlasSize, 0.0, special);
    uv = vec2(mapped.x, 1.0 - mapped.y);
  }
  return uv;
}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
vec4 originalDiffuse = vec4(1.0);
#ifdef USE_MAP
  originalDiffuse = texture2D(map, originalObstacleUv());
#endif
if (uOriginalAlphaClip > 0.5 && originalDiffuse.a < 0.2) discard;
vec3 originalTint = dot(vOriginalColor.rgb, vec3(1.0)) >= 0.02 ? vOriginalColor.rgb : vec3(1.0);
diffuseColor.rgb = mix(originalDiffuse.rgb * originalTint, uOriginalConstantColor, uOriginalConstant);
`);
    if (packedNormal && (f._HasNormal ?? 0) > 0.5) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec4 originalPacked = texture2D(normalMap, originalObstacleUv());
  vec2 originalXY = originalPacked.rg * 2.0 - 1.0;
  float originalZ = 1.0 - abs(originalXY.x) - abs(originalXY.y);
  if (originalZ < 0.0) originalXY = (1.0 - abs(originalXY.yx))
    * vec2(originalXY.x >= 0.0 ? 1.0 : -1.0, originalXY.y >= 0.0 ? 1.0 : -1.0);
  vec3 originalNormal = normalize(vec3(originalXY, originalZ));
  originalNormal = normalize(vec3(originalNormal.xy * 0.18, mix(1.0, originalNormal.z, 0.18)));
  normal = normalize(tbn * originalNormal);
#endif
`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = max(0.42, texture2D(normalMap, originalObstacleUv()).a);`);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>',
      useSceneAmbient
        ? '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.72;'
        : '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse = vec3(0.0);');
    if (lightMap) shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * texture2D(uOriginalLightMap, vOriginalUv1).rgb;');
  };
  material.customProgramCacheKey = () =>
    `original-obstacle-atlas-v1|${source.shader}|${Boolean(packedNormal)}|${Boolean(lightMap)}|${useSceneAmbient}|${beforeKey.call(material)}`;
  material.needsUpdate = true;
}

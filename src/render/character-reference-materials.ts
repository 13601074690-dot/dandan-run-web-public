import { FrontSide, Material, Mesh, MeshPhysicalMaterial, SkinnedMesh, Texture } from 'three';
import { applyCurvedWorld } from './curved-world';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

type CharacterId = 'nannan' | 'lulu' | 'tete';
const FACE_NAMES: Record<CharacterId, string> = {
  nannan: 'Material_head', lulu: 'MAT_FaceBoundary.002', tete: 'Material.003',
};

// Values and sRGB masks from the accepted 2026-11-10 material preview.
// Only materials are changed; geometry, skin weights and bone transforms stay intact.
const REFERENCE_SKIN = /* glsl */ `
vec3 referenceSkin(vec3 linearColor) {
 vec3 c = sRGBTransferOETF(vec4(linearColor,1.)).rgb;
 float l=dot(c,vec3(.2126,.7152,.0722));
 float chroma=c.r-c.b;
 float hue=(c.g-c.b)/max(chroma,.001);
 float skin=smoothstep(.035,.12,chroma)*(1.-smoothstep(.60,.78,hue))
  *smoothstep(.12,.25,l)*(1.-smoothstep(.80,.95,l))
  *smoothstep(.01,.06,c.r-c.g);
 vec3 soft=(c-vec3(.52))*.80+vec3(.52);
 soft+=vec3(.005,.008,.010)*(1.-smoothstep(.35,.70,l));
 return sRGBTransferEOTF(vec4(mix(c,soft,skin),1.)).rgb;
}
float referenceRed(vec3 linearColor) {
 vec3 c=sRGBTransferOETF(vec4(linearColor,1.)).rgb;
 float saturation=(c.r-max(c.g,c.b))/max(c.r,.02);
 return smoothstep(.50,.65,saturation)*smoothstep(.18,.35,c.r);
}
`;

/** Call after the existing face skin/expression patches, as in the accepted preview. */
export function applyReferenceFaceFinish(material: Material, id: CharacterId): void {
  if (material.name !== FACE_NAMES[id]) return;
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.fragmentShader = REFERENCE_SKIN + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('diffuseColor *= sampledDiffuseColor;', `
      ${id === 'lulu' ? 'if(referenceRed(sampledDiffuseColor.rgb)>.5) discard;' : ''}
      sampledDiffuseColor.rgb=referenceSkin(sampledDiffuseColor.rgb);
      diffuseColor *= sampledDiffuseColor;`);
    shader.fragmentShader = shader.fragmentShader.replace(/material\.shadeColor \*= ([^;]+);/,
      'material.shadeColor *= referenceSkin($1);');
  };
  material.customProgramCacheKey = () => `${key()}|reference-face-${id}-20261110`;
  material.needsUpdate = true;
}

function curvePhysical(material: MeshPhysicalMaterial): MeshPhysicalMaterial {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  applyCurvedWorld(material);
  const curve = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    curve.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${key()}|reference-suit-curved-20261110`;
  return material;
}

function suitMaterial(id: 'nannan' | 'lulu', hood = false, map?: Texture | null): MeshPhysicalMaterial {
  const mobile = detectMobileGpuDevice();
  const material = id === 'nannan'
    ? new MeshPhysicalMaterial({ name: 'Reference_Nannan_BlueSatin', color: hood ? '#2168b7' : '#1960ae', metalness: 0,
      roughness: .43, clearcoat: .2, clearcoatRoughness: .34,
      ior: 1.43, specularIntensity: .65, envMapIntensity: .6 })
    : mobile
      // 移动端关闭 transmission（会触发 Three.js 4× MSAA HalfFloat 41MB 离屏缓冲 + 整场景二次重绘，极易引发 iOS Safari Jetsam 闪退），
      // 用高清漆果冻红保持接近质感。
      ? new MeshPhysicalMaterial({ name: 'Reference_Lulu_RedGel', color: hood ? '#c42706' : '#a81d03', metalness: 0,
        roughness: .20, clearcoat: hood ? .82 : .68, clearcoatRoughness: .16, ior: 1.45, specularIntensity: 1,
        specularColor: '#ffe2bc', envMapIntensity: hood ? .72 : .45 })
      : new MeshPhysicalMaterial({ name: 'Reference_Lulu_RedGel', color: hood ? '#b52605' : '#9b1a02', metalness: 0,
        roughness: .235, clearcoat: hood ? .55 : .4, clearcoatRoughness: .19, ior: 1.4, specularIntensity: 1,
        transmission: .55, thickness: .14, attenuationColor: '#f01801', attenuationDistance: .20,
        specularColor: '#ffe2bc', envMapIntensity: hood ? .65 : .35 });
  material.side = FrontSide;
  if (map) {
    material.map = map;
    const color = material.color.clone();
    material.color.set(0xffffff);
    material.onBeforeCompile = shader => {
      shader.uniforms.uReferenceRedColor = { value: color };
      shader.fragmentShader = 'uniform vec3 uReferenceRedColor;\n' + REFERENCE_SKIN + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        if(referenceRed(diffuseColor.rgb)<.5) discard;
        diffuseColor.rgb=uReferenceRedColor;
      `);
    };
    material.customProgramCacheKey = () => 'reference-lulu-gel-red-mask-20261110';
  }
  return curvePhysical(material);
}

export function referenceSuitFor(source: Material, id: 'nannan' | 'lulu'): MeshPhysicalMaterial | null {
  if (id === 'nannan' && ['Nannan_upper_body_Continuous', 'Nannan_lower_body_Continuous', 'MAT_Refinement_NeutralClay.002'].includes(source.name)) {
    const material = suitMaterial(id, source.name === 'MAT_Refinement_NeutralClay.002');
    material.name = source.name; // Keep the existing costume-outline classification.
    return material;
  }
  if (id === 'lulu' && ['MAT_LowerBoundary.001', 'MAT_UpperBoundary.001'].includes(source.name)) {
    const material = suitMaterial(id); material.name = source.name; return material;
  }
  return null;
}

/** The original shared atlas needs a separate red-only material pass. Mesh data is shared. */
export function luluHoodGelOverlay(mesh: Mesh, source: Material): Mesh | null {
  const map = (source as Material & { map?: Texture | null }).map;
  if (source.name !== FACE_NAMES.lulu || !map) return null;
  const material = suitMaterial('lulu', true, map);
  let overlay: Mesh;
  if (mesh instanceof SkinnedMesh) {
    const skin = new SkinnedMesh(mesh.geometry, material);
    skin.bindMode = mesh.bindMode;
    skin.bind(mesh.skeleton, mesh.bindMatrix);
    skin.bindMatrixInverse.copy(mesh.bindMatrixInverse);
    overlay = skin;
  } else overlay = new Mesh(mesh.geometry, material);
  overlay.name = 'Lulu_ReferenceHoodGel';
  overlay.morphTargetDictionary = mesh.morphTargetDictionary;
  overlay.morphTargetInfluences = mesh.morphTargetInfluences;
  overlay.position.copy(mesh.position); overlay.quaternion.copy(mesh.quaternion); overlay.scale.copy(mesh.scale);
  overlay.layers.mask = mesh.layers.mask;
  overlay.castShadow = mesh.castShadow; overlay.receiveShadow = mesh.receiveShadow;
  overlay.frustumCulled = false;
  return overlay;
}

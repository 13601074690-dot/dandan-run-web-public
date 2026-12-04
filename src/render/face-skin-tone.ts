import type { Material } from 'three';

const FACE_MATERIAL = {
  nannan: 'Material_head',
  lulu: 'MAT_FaceBoundary.002',
  tete: 'Material.003',
};

const SKIN_HUE = {
  nannan: ['0.22', '0.34', '0.38', '0.43'], // Protect warm ivory teeth.
  lulu: ['0.16', '0.29', '0.34', '0.42'], // Protect the baked amber lens color.
  tete: ['0.22', '0.34', '0.43', '0.52'],
};

// These landmarks are in Nannan's head mesh bind space, across the atlas seams.
const NANNAN_DETAILS = /* glsl */ `
varying vec3 vNannanFacePosition;

float faceRegion(vec2 point, vec2 center, vec2 radius) {
  return 1.0 - smoothstep(0.34, 1.0, length((point - center) / radius));
}

vec3 balanceNannanDetails(vec3 source, vec3 graded, float lightness, float hue) {
  vec3 p = vNannanFacePosition;
  float front = smoothstep(0.10, 0.22, p.z);
  float eyes = max(
    faceRegion(p.xy, vec2(-0.124, 1.552), vec2(0.108, 0.075)),
    faceRegion(p.xy, vec2(0.119, 1.569), vec2(0.104, 0.078))
  );
  float folds = max(
    faceRegion(p.xy, vec2(-0.106, 1.366), vec2(0.068, 0.061)),
    faceRegion(p.xy, vec2(0.119, 1.384), vec2(0.067, 0.070))
  );
  float softShadow = max(eyes, 0.7 * folds)
    * smoothstep(0.11, 0.29, lightness) * (1.0 - smoothstep(0.43, 0.57, lightness));
  graded += vec3(0.003, 0.030, 0.043) * softShadow * front;

  // Follow the smile in bind space and separate lip pigment from ivory.
  vec2 mouthPoint = vec2(p.x, p.y - 0.11 * p.x - 0.65 * p.x * p.x);
  float mouth = faceRegion(mouthPoint, vec2(0.002, 1.313), vec2(0.136, 0.074)) * front;
  float lip = (1.0 - smoothstep(0.18, 0.34, hue)) * smoothstep(0.13, 0.31, lightness);
  float tooth = smoothstep(0.38, 0.48, hue) * smoothstep(0.43, 0.62, lightness)
    * faceRegion(mouthPoint, vec2(0.001, 1.315), vec2(0.117, 0.042)) * front;
  vec3 lipTone = mix(source, vec3(lightness), 0.18) + vec3(0.008, 0.035, 0.050);
  graded = mix(graded, lipTone, mouth * lip * 0.82);
  return graded + vec3(0.013, 0.034, 0.053) * tooth;
}
`;

const SKIN_TONE = /* glsl */ `
vec3 brightenFaceSkin(vec3 linearColor) {
  vec3 color = sRGBTransferOETF(vec4(linearColor, 1.0)).rgb;
  float chroma = color.r - color.b;
  float hue = (color.g - color.b) / max(chroma, 0.001);
  float lightness = dot(color, vec3(0.2126, 0.7152, 0.0722));
  // Feather the warm skin range to preserve eyes, teeth, lips, and facial hair.
  float skin = smoothstep(0.07, 0.17, chroma)
    * (1.0 - smoothstep(0.44, 0.64, chroma))
    * smoothstep(FACE_SKIN_HUE_MIN, FACE_SKIN_HUE_START, hue)
    * (1.0 - smoothstep(FACE_SKIN_HUE_END, FACE_SKIN_HUE_MAX, hue))
    * smoothstep(0.28, 0.47, lightness);
  float headroom = 1.0 - smoothstep(0.81, 0.99, color.r);
  vec3 brightened = color + vec3(0.078, 0.125, 0.174) * headroom;
  vec3 graded = mix(linearColor, sRGBTransferEOTF(vec4(brightened, 1.0)).rgb, skin);
  #ifdef NANNAN_FACE_DETAILS
    vec3 localTone = sRGBTransferOETF(vec4(graded, 1.0)).rgb;
    vec3 corrected = balanceNannanDetails(color, localTone, lightness, hue);
    return graded + (sRGBTransferEOTF(vec4(corrected, 1.0)).rgb
      - sRGBTransferEOTF(vec4(localTone, 1.0)).rgb);
  #else
    return graded;
  #endif
}
`;

export function applyFaceSkinTone(material: Material, id: keyof typeof FACE_MATERIAL): void {
  if (material.name !== FACE_MATERIAL[id]) return;
  const details = id === 'nannan';
  const [min, start, end, max] = SKIN_HUE[id];
  const skinTone = `
#define FACE_SKIN_HUE_MIN ${min}
#define FACE_SKIN_HUE_START ${start}
#define FACE_SKIN_HUE_END ${end}
#define FACE_SKIN_HUE_MAX ${max}
${details ? `#define NANNAN_FACE_DETAILS\n${NANNAN_DETAILS}` : ''}
${SKIN_TONE}`;
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    if (details) {
      shader.vertexShader = 'varying vec3 vNannanFacePosition;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vNannanFacePosition = position;');
    }
    // Work on both MToon color samples, after any projected expression.
    shader.fragmentShader = skinTone + shader.fragmentShader
      .replace('diffuseColor *= sampledDiffuseColor;', 'sampledDiffuseColor.rgb = brightenFaceSkin(sampledDiffuseColor.rgb);\n    diffuseColor *= sampledDiffuseColor;')
      .replace(/material\.shadeColor \*= ([^;]+);/, 'material.shadeColor *= brightenFaceSkin($1);');
  };
  material.customProgramCacheKey = () => `${key()}|face-skin-tone-${id}`;
  material.needsUpdate = true;
}

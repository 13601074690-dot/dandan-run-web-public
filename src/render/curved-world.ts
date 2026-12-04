import { MeshDepthMaterial, RGBADepthPacking, Vector3, type Material } from 'three';
import { ROUTE } from '../config/rules';

export const curveUniforms = {
  origin: { value: new Vector3() },
  forward: { value: new Vector3(0, 0, 1) },
  curvature: { value: ROUTE.curvature },
  start: { value: ROUTE.straightNearDistance },
};

const VERTEX_HEADER = /* glsl */ `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
`;

const NORMAL_INJECTION = /* glsl */ `
#include <skinnormal_vertex>
vec3 curveWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
`;

const NORMAL_BEND = /* glsl */ `
#include <defaultnormal_vertex>
{
  vec4 curveNormalProbe = modelMatrix * vec4(position, 1.0);
  float curveNormalAhead = dot(curveNormalProbe.xyz - uCurveOrigin, uCurveForward);
  float curveNormalDistance = max(0.0, curveNormalAhead - uCurveStart);
  vec3 curveNormalAdjust = vec3(
    2.0 * uCurveCurvature * curveNormalDistance * curveWorldNormal.y * uCurveForward.x,
    0.0,
    2.0 * uCurveCurvature * curveNormalDistance * curveWorldNormal.y * uCurveForward.z
  );
  transformedNormal += mat3(viewMatrix) * curveNormalAdjust;
}
`;

const POSITION_BEND = /* glsl */ `
vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);
float curvePositionAhead = dot(curveWorldPosition.xyz - uCurveOrigin, uCurveForward);
float curveDrop = max(0.0, curvePositionAhead - uCurveStart);
curveWorldPosition.y -= curveDrop * curveDrop * uCurveCurvature;
vec4 mvPosition = viewMatrix * curveWorldPosition;
gl_Position = projectionMatrix * mvPosition;
`;

export interface CompilableShader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

export type ShaderAugment = (shader: CompilableShader) => void;

export function applyCurvedWorld(
  material: Material,
  augment?: ShaderAugment,
  cacheSuffix = '',
): void {
  material.onBeforeCompile = (shader: CompilableShader) => {
    shader.uniforms.uCurveOrigin = curveUniforms.origin;
    shader.uniforms.uCurveForward = curveUniforms.forward;
    shader.uniforms.uCurveCurvature = curveUniforms.curvature;
    shader.uniforms.uCurveStart = curveUniforms.start;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEADER}`)
      .replace('#include <skinnormal_vertex>', NORMAL_INJECTION)
      .replace('#include <defaultnormal_vertex>', NORMAL_BEND)
      .replace('#include <project_vertex>', POSITION_BEND);
    if (augment) augment(shader);
  };
  const withProgram = material as Material & { customProgramCacheKey?: () => string };
  withProgram.customProgramCacheKey = () => `curved-world-v2${cacheSuffix ? `-${cacheSuffix}` : ''}`;
  material.needsUpdate = true;
}

let sharedCurvedDepth: MeshDepthMaterial | null = null;
let sharedSkinnedCurvedDepth: MeshDepthMaterial | null = null;

/** 供非蒙皮曲面世界网格投射与真实弯道完全贴合的实时阴影。 */
export function getCurvedDepthMaterial(skinned = false): MeshDepthMaterial {
  if (skinned) {
    if (!sharedSkinnedCurvedDepth) {
      sharedSkinnedCurvedDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
      applyCurvedWorld(sharedSkinnedCurvedDepth, undefined, 'depth-skinned');
    }
    return sharedSkinnedCurvedDepth;
  }
  if (!sharedCurvedDepth) {
    sharedCurvedDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    applyCurvedWorld(sharedCurvedDepth, undefined, 'depth');
  }
  return sharedCurvedDepth;
}

export function updateCurve(playerPosition: Vector3, forward: Vector3): void {
  curveUniforms.origin.value.copy(playerPosition);
  curveUniforms.forward.value.copy(forward);
}

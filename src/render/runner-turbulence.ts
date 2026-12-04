import { Material, Vector3 } from 'three';

/**
 * 角色换道背风侧热湍流（Leeward Heat-Turbulence）全局 Uniforms。
 * 仅在左右换道瞬间激活（持续约 0.24s 快速弹性回落），同时作用于角色本体材质与黑描边材质，
 * 使背风侧（例如向左换道时的身体右侧）产生空气撕裂般的高频波纹拉扯与描边同步微颤。
 */
export const runnerTurbulenceUniforms = {
  anchor: { value: new Vector3() },
  dir: { value: new Vector3(1, 0, 0) },
  strength: { value: 0 },
  time: { value: 0 },
};

const TURB_HEADER = /* glsl */ `
uniform vec3 uTurbAnchor;
uniform vec3 uTurbDir;
uniform float uTurbStrength;
uniform float uTurbTime;
uniform float uTurbEdgeBoost;
`;

const TURB_DISPLACE_CURVED = /* glsl */ `
if (uTurbStrength > 0.001) {
  vec3 turbRel = curveWorldPosition.xyz - uTurbAnchor;
  float turbSide = dot(turbRel, uTurbDir);
  float turbDist = length(turbRel);
  float turbMask = smoothstep(0.015, 0.28, turbSide) * (1.0 - smoothstep(1.55, 2.25, turbDist));
  if (turbMask > 0.001) {
    float turbH = turbRel.y;
    float turbW1 = sin(turbH * 19.0 - uTurbTime * 48.0);
    float turbW2 = cos(turbH * 33.0 + turbSide * 22.0 - uTurbTime * 64.0);
    float turbW3 = sin(turbH * 11.0 + turbSide * 14.0 - uTurbTime * 34.0);
    float turbRipple = 0.58 + 0.42 * (0.55 * turbW1 + 0.30 * turbW2 + 0.15 * turbW3);
    float turbPull = uTurbStrength * turbMask * uTurbEdgeBoost * 0.165 * turbRipple;
    float turbLift = uTurbStrength * turbMask * uTurbEdgeBoost * 0.026 * turbW2;
    curveWorldPosition.xyz += uTurbDir * turbPull;
    curveWorldPosition.y += turbLift;
  }
}
`;

const TURB_DISPLACE_STANDARD = /* glsl */ `
vec4 turbWorldPos = modelMatrix * vec4(transformed, 1.0);
if (uTurbStrength > 0.001) {
  vec3 turbRel = turbWorldPos.xyz - uTurbAnchor;
  float turbSide = dot(turbRel, uTurbDir);
  float turbDist = length(turbRel);
  float turbMask = smoothstep(0.015, 0.28, turbSide) * (1.0 - smoothstep(1.55, 2.25, turbDist));
  if (turbMask > 0.001) {
    float turbH = turbRel.y;
    float turbW1 = sin(turbH * 19.0 - uTurbTime * 48.0);
    float turbW2 = cos(turbH * 33.0 + turbSide * 22.0 - uTurbTime * 64.0);
    float turbW3 = sin(turbH * 11.0 + turbSide * 14.0 - uTurbTime * 34.0);
    float turbRipple = 0.58 + 0.42 * (0.55 * turbW1 + 0.30 * turbW2 + 0.15 * turbW3);
    float turbPull = uTurbStrength * turbMask * uTurbEdgeBoost * 0.165 * turbRipple;
    float turbLift = uTurbStrength * turbMask * uTurbEdgeBoost * 0.026 * turbW2;
    turbWorldPos.xyz += uTurbDir * turbPull;
    turbWorldPos.y += turbLift;
  }
}
vec4 mvPosition = viewMatrix * turbWorldPos;
gl_Position = projectionMatrix * mvPosition;
`;

interface CompilableShader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
}

/**
 * 为角色本体或角色黑描边材质注入背风侧热湍流顶点位移（幂等，自动兼容 CurvedWorld 与普通材质）。
 * `edgeBoost > 1` 用于黑描边层，使描边在背风侧略微向外热浪微颤，强化漫画湍流轮廓感。
 */
export function applyRunnerTurbulence(material: Material, edgeBoost = 1.0): void {
  if (material.userData.__runnerTurbulenceApplied) return;
  material.userData.__runnerTurbulenceApplied = true;

  const baseCompile = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey?.bind(material);
  const boostUniform = { value: edgeBoost };

  material.onBeforeCompile = (shader: CompilableShader, renderer) => {
    baseCompile?.call(material, shader as never, renderer);
    shader.uniforms.uTurbAnchor = runnerTurbulenceUniforms.anchor;
    shader.uniforms.uTurbDir = runnerTurbulenceUniforms.dir;
    shader.uniforms.uTurbStrength = runnerTurbulenceUniforms.strength;
    shader.uniforms.uTurbTime = runnerTurbulenceUniforms.time;
    shader.uniforms.uTurbEdgeBoost = boostUniform;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>\n${TURB_HEADER}`,
    );

    if (shader.vertexShader.includes('vec4 mvPosition = viewMatrix * curveWorldPosition;')) {
      shader.vertexShader = shader.vertexShader.replace(
        'vec4 mvPosition = viewMatrix * curveWorldPosition;',
        `${TURB_DISPLACE_CURVED}\nvec4 mvPosition = viewMatrix * curveWorldPosition;`,
      );
    } else if (shader.vertexShader.includes('#include <project_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        TURB_DISPLACE_STANDARD,
      );
    }
  };

  material.customProgramCacheKey = () =>
    `${baseKey ? baseKey() : material.type}|runner-turb-v1-${edgeBoost > 1.05 ? 'ink' : 'body'}`;
  material.needsUpdate = true;
}

export function setRunnerTurbulenceState(
  anchor: Vector3,
  leewardDir: Vector3,
  strength: number,
  time: number,
): void {
  runnerTurbulenceUniforms.anchor.value.copy(anchor);
  runnerTurbulenceUniforms.dir.value.copy(leewardDir);
  runnerTurbulenceUniforms.strength.value = strength;
  runnerTurbulenceUniforms.time.value = time;
}

export function clearRunnerTurbulence(): void {
  runnerTurbulenceUniforms.strength.value = 0;
}

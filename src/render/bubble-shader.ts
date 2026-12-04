import { Color, ShaderMaterial, type ColorRepresentation } from 'three';
import { curveUniforms } from './curved-world';

/**
 * 角色可拾取专属道具同款泡泡着色器（薄膜干涉余弦色板 + 漫画墨边 + 双高光 + 果冻摆动）。
 * 供 `RunGadgetVisuals` 与 `SafeCollectibleVisuals` 共用。
 */
export const BUBBLE_FILM_VERTEX = /* glsl */ `
uniform vec3 origin, forward;
uniform float curvature, bendStart, uTime, uSeed, uSquash;
varying vec3 vN, vV, vObj;
void main() {
  vec3 p = position;
  float wob = sin(p.y * 3.1 + uTime * 3.4 + uSeed) * .028 + sin(p.x * 2.7 - uTime * 2.6 + uSeed * 1.7) * .022;
  p += normal * wob;
  p.y *= 1. - uSquash; p.xz *= 1. + uSquash * .6;
  vObj = normalize(position);
  vec4 world = modelMatrix * vec4(p, 1.);
  float d = max(0., dot(world.xyz - origin, forward) - bendStart);
  world.y -= d * d * curvature;
  vec4 view = viewMatrix * world;
  vN = normalize(normalMatrix * normal);
  vV = -view.xyz;
  gl_Position = projectionMatrix * view;
}
`;

export const BUBBLE_FILM_FRAGMENT = /* glsl */ `
uniform vec3 tint;
uniform float uTime, uSeed, uFade;
varying vec3 vN, vV, vObj;
vec3 film(float t) { return .5 + .5 * cos(6.28318 * (t + vec3(0., .33, .67))); }
void main() {
  vec3 n = normalize(vN), v = normalize(vV);
  float facing = max(0., dot(n, v));
  float edge = 1. - facing;
  float thick = .55 + .25 * sin(vObj.y * 4. + uTime * .9 + uSeed) + .15 * sin(vObj.x * 6. - uTime * 1.3);
  vec3 irid = film(thick * 1.6 + edge * 1.1);
  vec3 col = mix(tint, irid, .58);
  vec3 l1 = normalize(vec3(-.5, .62, .6)), l2 = normalize(vec3(.55, -.4, .73));
  float h1 = pow(max(0., dot(n, l1)), 22.), h2 = pow(max(0., dot(n, l2)), 60.);
  float hi = step(.55, h1) + step(.6, h2) * .9;
  float rim = smoothstep(.72, .86, edge);
  float glint = smoothstep(.38, .52, edge) * (1. - smoothstep(.6, .72, edge));
  vec3 ink = vec3(.05, .06, .09);
  col = mix(col, ink, rim * .92);
  col = mix(col, vec3(1.), min(1., hi));
  float alpha = .08 + .44 * glint + .9 * rim + .95 * min(1., hi);
  gl_FragColor = vec4(col, min(.95, alpha) * uFade);
  #include <colorspace_fragment>
}
`;

export function createBubbleFilmMaterial(tint: ColorRepresentation, seed = 0): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      tint: { value: new Color(tint) },
      origin: curveUniforms.origin,
      forward: curveUniforms.forward,
      curvature: curveUniforms.curvature,
      bendStart: curveUniforms.start,
      uTime: { value: 0 },
      uSeed: { value: seed },
      uSquash: { value: 0 },
      uFade: { value: 1 },
    },
    vertexShader: BUBBLE_FILM_VERTEX,
    fragmentShader: BUBBLE_FILM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

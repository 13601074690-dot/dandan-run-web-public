import {
  Color,
  DataTexture,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector4,
  Vector3,
  type Object3D,
  type Texture,
  WebGLRenderTarget,
  WebGLRenderer,
  type Camera,
} from 'three';
import { FaceReadability, type FaceGuardOptions } from './face-readability';
import { REFINED_FACE_MARK, refinedFaceAlpha } from './nannan-refined-face';
import { RAGE_HAND_MARK, rageHandAlpha } from './nannan-rage-hand';
import { ARCH_FLOOR_MARK } from '../config/space-city-lighting';
import { curveUniforms } from './curved-world';
import { PanelSlide } from './panel-slide';

/** One frame of the opening comic panel (see ScreenprintPipeline.setComic). */
export interface ComicPanel {
  depth: number;
  floor: boolean;
  center: Vector2;
  line: number;
  decor: Texture | null;
  rayA: Color;
  rayB: Color;
  dots: Color;
  /** Hard offset drop shadow of the actors on the backdrop. */
  shadow: Color;
  /** Seconds since the panel opened (drives every animated layer). */
  time: number;
}

const COMIC_DECOR_PLACEHOLDER = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat);
COMIC_DECOR_PLACEHOLDER.needsUpdate = true;

/**
 * Screenprint post pipeline: the 3D scene is rendered to an offscreen target,
 * then flattened into a limited print palette with halftone dots, ink edges,
 * paper grain and a slight registration drift. DOM UI stays crisp above it.
 *
 * The shader works in display space: ACES tone mapping and sRGB conversion are
 * applied here because three disables renderer tone mapping for render targets.
 * A depth-of-field pass is mixed in for the selection close-up, keeping the
 * chosen actor sharp while the hall and teammates fall into a Gaussian blur.
 */

export interface ScreenprintSettings {
  enabled: boolean;
  exposure: number;
  saturation: number;
  contrast: number;
  halftone: number;
  dotCell: number;
  ink: number;
  grain: number;
  misregistration: number;
  vignette: number;
  paperWarmth: number;
  neutralTint: number;
  warp: number;
  dofStrength: number;
  focusSharp: number;
  focusFalloff: number;
  blurPixels: number;
  focusDistance: number;
  style2d: number;
}

export type ScreenprintProfile = 'run' | 'lobby' | 'select';

const PROFILE_VALUES: Record<ScreenprintProfile, Omit<ScreenprintSettings, 'enabled'>> = {
  // Full-scene cel-shading (三渲二) in run mode: crisp stepped toon ramps,
  // clean ink keylines, vibrant readable colors, and minimal grain/drift noise.
  run: {
    exposure: 1.07,
    saturation: 1.24,
    contrast: 1.09,
    halftone: 0.07,
    dotCell: 5.0,
    ink: 0.80,
    grain: 0.02,
    misregistration: 0.02,
    vignette: 0.05,
    paperWarmth: 0.07,
    neutralTint: 0.06,
    warp: 0,
    dofStrength: 0,
    focusSharp: 1.2,
    focusFalloff: 2.2,
    blurPixels: 10,
    focusDistance: 5,
    style2d: 0.56,
  },
  // The hero menu keeps its stronger print accents in the shadows.
  lobby: {
    exposure: 1.1,
    saturation: 1.25,
    contrast: 1.11,
    halftone: 0.32,
    dotCell: 5.4,
    ink: 0.40,
    grain: 0.15,
    misregistration: 0.18,
    vignette: 0.11,
    paperWarmth: 0.28,
    neutralTint: 0.15,
    warp: 0,
    dofStrength: 0,
    focusSharp: 1.1,
    focusFalloff: 2.1,
    blurPixels: 10,
    focusDistance: 5,
    style2d: 0.12,
  },
  // The close-up: a clean daylight grade plus the depth-of-field slice. The
  // 2D poster freeze is intentionally off (v0.7); only the blurred hall and
  // the ink art word behind the actor carry the print language.
  select: {
    exposure: 1.08,
    saturation: 1.18,
    contrast: 1.06,
    halftone: 0.17,
    dotCell: 4.6,
    ink: 0.30,
    grain: 0.10,
    misregistration: 0.08,
    vignette: 0.10,
    paperWarmth: 0.12,
    neutralTint: 0.04,
    warp: 0,
    dofStrength: 1,
    focusSharp: 0.6,
    focusFalloff: 1.5,
    blurPixels: 18,
    focusDistance: 3.6,
    style2d: 0,
  },
};

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;

varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tComicActors;
uniform float uComicActorsOnly;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform float uHalftone;
uniform float uDotCell;
uniform float uInk;
uniform float uGrain;
uniform float uMisregistration;
uniform float uVignette;
uniform float uRageDim;
uniform float uRageVignette;
uniform float uPaperWarmth;
uniform float uNeutralTint;
uniform float uDofStrength;
uniform float uFocusSharp;
uniform float uFocusFalloff;
uniform float uBlurPixels;
uniform float uFocusDistance;
uniform float uStyle2D;
uniform float uTime;
uniform vec4 uFaceGuards[3];
uniform vec4 uFaceDepths[3];
uniform float uFaceShock[3];
uniform mat4 uPreviousViewProjection;
uniform mat4 uViewProjection;
uniform mat4 uInverseViewProjection;
uniform vec3 uCameraWorldPos;
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
uniform float uSsrStrength;
uniform float uSsaoStrength;
uniform float uBloomStrength;
uniform float uVolumetricStrength;
uniform vec2 uSunScreenDir;
uniform float uArchRealistic;
uniform float uMobileOpt;
uniform sampler2D tHalfLight;
uniform sampler2D tHalfSsr;
uniform float uHalfLightingOn;
uniform float uHalfSsrOn;
uniform float uCameraMotion;
uniform vec3 uFlashColor;
uniform vec2 uFlashCenter;
uniform float uFlashStrength;
uniform float uFlashRadius;
uniform float uFlashAmbient;
// 2026-11-01 opening comic panels (American comic: heavy ink, flat cels,
// Ben-Day dots, burst backdrop with decor behind the actors).
uniform float uComic;
uniform float uComicDepth;
uniform float uComicFloor;
uniform vec2 uComicCenter;
uniform float uComicLine;
uniform sampler2D uComicDecor;
uniform float uComicDecorOn;
uniform float uComicDecorOverscan;
uniform vec3 uComicRayA;
uniform vec3 uComicRayB;
uniform vec3 uComicDots;
uniform vec3 uComicShadow;
uniform float uComicTime;
uniform float uPursuerIntro;
uniform sampler2D tIntroPlate;
uniform sampler2D tIntroRibbon;
uniform sampler2D tIntroTitle;
uniform vec2 uIntroTitleReveal;
uniform float uIntroReveal;
uniform float uIntroBlur;
uniform vec2 uIntroCenter;
// Bubble (fisheye-like) lens: the centre swells, the rim is pulled in.
uniform float uLens;
uniform vec2 uLensCenter;
// Camera-motion blur length cap (drawing-buffer px).
uniform float uMotionCap;
// Shutter multiplier: affects moving-camera trails, not the still-image DOF.
uniform float uMotionShutter;
// 2026-11-12 shot-1 freeze (user round 2: “风格一定要鲜明”): red/black
// screen-print poster. uPosterHit = the negative impact frame on the hit.
uniform float uPoster;
uniform float uPosterHit;
uniform float uPosterTime;
uniform vec2 uPosterCenter;
uniform float uPosterLine;

const vec3 PAPER = vec3(0.980, 0.925, 0.800);
const vec3 INK = vec3(0.055, 0.070, 0.105);
const vec3 SHADOW_INK = vec3(0.095, 0.145, 0.220);
const vec3 HIGHLIGHT = vec3(1.000, 0.972, 0.890);
const vec3 PALETTE_LOW = vec3(0.045, 0.090, 0.205);
const vec3 PALETTE_COOL = vec3(0.135, 0.265, 0.430);
const vec3 PALETTE_WARM = vec3(0.865, 0.455, 0.305);
const vec3 PALETTE_GOLD = vec3(0.940, 0.720, 0.400);
const vec3 PALETTE_HIGH = vec3(0.985, 0.915, 0.760);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 linearToSRGB(vec3 value) {
  vec3 low = value * 12.92;
  vec3 high = 1.055 * pow(max(value, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  vec3 mask = step(vec3(0.0031308), value);
  return mix(low, high, mask);
}

vec3 acesFilm(vec3 color) {
  color *= 0.90;
  color = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
  return clamp(color, 0.0, 1.0);
}

float luma(vec3 color) {
  return dot(color, vec3(0.299, 0.587, 0.114));
}

vec2 rotate(vec2 p, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return mat2(c, -s, s, c) * p;
}

float dotField(vec2 fragCoord, float angle, float cell) {
  vec2 p = rotate(fragCoord, angle) / cell;
  vec2 grid = fract(p) - 0.5;
  return length(grid);
}

float linearizeDepth(float depth) {
  float ndc = depth * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
}

float viewDistance(vec2 uv) {
  return linearizeDepth(texture2D(tDepth, uv).x);
}

vec3 reconstructWorldPos(vec2 pUv, float rawDepth) {
  vec4 clip = vec4(pUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
  vec4 world = uInverseViewProjection * clip;
  return world.xyz / max(abs(world.w), 1e-6);
}

// 屏幕空间环境光遮蔽（SSAO/GTAO）：PC 8 向 / 手机端 4 向随机旋转采样（省 50% 深度读取）
float computeSSAO(vec2 uv, float centerDist, vec2 texel) {
  float maxAoDist = uMobileOpt > 0.5 ? 42.0 : 88.0;
  if (uSsaoStrength <= 0.001 || centerDist > maxAoDist) return 0.0;
  float rot = hash12(floor(gl_FragCoord.xy)) * 6.2831853;
  float radiusPx = clamp(24.0 / max(centerDist, 1.6), 2.2, 20.0);
  float occ = 0.0;
  if (uMobileOpt > 0.5) {
    for (int i = 0; i < 4; i++) {
      float ang = rot + float(i) * 1.5707963;
      vec2 dir = vec2(cos(ang), sin(ang));
      float ringScale = (i < 2) ? 0.48 : 1.0;
      vec2 sUv = uv + dir * (radiusPx * ringScale) * texel;
      if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;
      float diff = centerDist - viewDistance(sUv);
      occ += smoothstep(0.02, 0.11, diff) * (1.0 - smoothstep(0.55, 1.75, diff));
    }
    occ *= 2.0;
  } else {
    for (int i = 0; i < 8; i++) {
      float ang = rot + float(i) * 0.78539816;
      vec2 dir = vec2(cos(ang), sin(ang));
      float ringScale = (i < 4) ? 0.45 : 1.0;
      vec2 sUv = uv + dir * (radiusPx * ringScale) * texel;
      if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;
      float diff = centerDist - viewDistance(sUv);
      occ += smoothstep(0.02, 0.11, diff) * (1.0 - smoothstep(0.55, 1.75, diff));
    }
  }
  float distFade = 1.0 - smoothstep(maxAoDist * 0.58, maxAoDist, centerDist);
  return clamp((occ / 8.0) * 1.45, 0.0, 0.85) * distFade;
}

// 抛光微晶石走廊/大厅地面屏幕空间光线追踪反射（零重复深度采样 + 零读取解析割线精修 + 移动端自适应 5 步内核，带宽降低 78%）
vec4 computeFloorSSR(vec2 uv, float rawDepth, float centerDist, vec2 texel) {
  float maxSsrDist = uMobileOpt > 0.5 ? 36.0 : 74.0;
  if (uSsrStrength <= 0.001 || centerDist > maxSsrDist) return vec4(0.0);
  vec3 P = reconstructWorldPos(uv, rawDepth);
  float ahead = max(0.0, dot(P - uCurveOrigin, uCurveForward) - uCurveStart);
  vec3 N = normalize(vec3(
    -2.0 * uCurveCurvature * ahead * uCurveForward.x,
    1.0,
    -2.0 * uCurveCurvature * ahead * uCurveForward.z
  ));
  vec3 V = normalize(uCameraWorldPos - P);
  vec3 R = reflect(-V, N);
  if (R.y <= 0.015) return vec4(0.0);

  float ndv = clamp(dot(V, N), 0.0, 1.0);
  float fresnel = 0.16 + 0.66 * pow(1.0 - ndv, 3.4);
  float rnd = hash12(floor(gl_FragCoord.xy));
  float jitter = (rnd - 0.5) * 0.14;

  float prevT = 0.12;
  float prevPen = -0.25;
  vec2 prevUv = uv;
  float hitT = -1.0;
  vec2 hitUv = vec2(0.0);
  bool isMobile = uMobileOpt > 0.5;
  float invSteps = isMobile ? 0.25 : (1.0 / 9.0);
  float maxRayLen = isMobile ? 12.6 : 15.8;

  for (int stepIdx = 0; stepIdx < 9; stepIdx++) {
    if (isMobile && stepIdx >= 4) break;
    float fi = clamp((float(stepIdx) + 0.5 + jitter) * invSteps, 0.02, 1.0);
    float t = 0.16 + fi * fi * maxRayLen;
    vec4 clip = uViewProjection * vec4(P + R * t, 1.0);
    if (clip.w <= 0.08) break;
    vec2 pUv = clip.xy / clip.w * 0.5 + 0.5;
    if (pUv.x < 0.01 || pUv.x > 0.99 || pUv.y < 0.01 || pUv.y > 0.99) break;
    // 单次深度读取并直接线性化（消除旧版二次 tDepth 采样！）
    float sDepth = texture2D(tDepth, pUv).x;
    float pen = -1.0;
    if (sDepth < 0.9996) {
      float sDist = linearizeDepth(sDepth);
      pen = clip.w - sDist;
      if (pen > 0.015 && pen < (0.36 + t * 0.16)) {
        // 解析线性割线插值精修命中点（0 次额外纹理读取替代 3 步二分搜索！）
        float hitFrac = clamp((0.015 - prevPen) / max(pen - prevPen, 1e-4), 0.0, 1.0);
        hitT = mix(prevT, t, hitFrac);
        hitUv = mix(prevUv, pUv, hitFrac);
        break;
      }
    }
    prevT = t;
    prevPen = pen;
    prevUv = pUv;
  }

  if (hitT < 0.0) return vec4(0.0);

  // 近处倒影锐利（1 次采样），远处按粗糙度使用随机旋转核柔化（手机 1 次双线性采样省带宽 / PC 3 采样）
  float blurPx = clamp(0.55 + hitT * 0.42, 0.55, 3.3);
  vec3 refl = texture2D(tScene, hitUv).rgb;
  if (!isMobile && blurPx > 0.85) {
    float ang = rnd * 6.2831853;
    vec2 dir = vec2(cos(ang), sin(ang)) * (texel * blurPx);
    vec2 dir2 = vec2(-dir.y, dir.x);
    refl = refl * 0.46
         + texture2D(tScene, clamp(hitUv + dir, 0.002, 0.998)).rgb * 0.27
         + texture2D(tScene, clamp(hitUv - dir2, 0.002, 0.998)).rgb * 0.27;
  }
  float maxC = max(refl.r, max(refl.g, refl.b));
  if (maxC > 4.0) refl *= 4.0 / maxC;

  float borderFade = smoothstep(0.01, 0.10, hitUv.x) * smoothstep(0.99, 0.90, hitUv.x)
                   * smoothstep(0.01, 0.09, hitUv.y) * smoothstep(0.99, 0.86, hitUv.y);
  float rayFade = 1.0 - smoothstep(9.2, maxRayLen, hitT);
  float distFade = 1.0 - smoothstep(maxSsrDist * 0.62, maxSsrDist, centerDist);
  float weight = clamp(fresnel * borderFade * rayFade * distFade * uSsrStrength, 0.0, 0.62);
  return vec4(refl, weight);
}

vec3 extractHdrBloomSample(vec2 pUv) {
  vec3 c = texture2D(tScene, clamp(pUv, vec2(0.002), vec2(0.998))).rgb;
  float br = max(c.r, max(c.g, c.b));
  float knee = smoothstep(0.68, 1.50, br);
  float cap = min(1.0, 4.2 / max(br, 0.01));
  return c * (knee * cap);
}

// 屏幕空间无穷远平行日光穿窗丁达尔散射（UE5 Light Shaft Occlusion 同源算法）：
// 直接采样走廊真实落地窗外的连续无穷远天空（tDepth >= 0.9995），由真实 3D 窗框自然切出全走廊一致的平行柔光，
// 彻底消除离散 3D 假光片的“近处聚光灯感”，且 0 几何体、0 透明叠绘、手机端仅 5 次 L1 深度缓存读取！
vec3 computeWindowTyndall(vec2 uv, float isGeo, float centerDist) {
  if (uVolumetricStrength <= 0.001) return vec3(0.0);
  bool isMobile = uMobileOpt > 0.5;
  if (isMobile && (isGeo < 0.5 || centerDist > 64.0)) return vec3(0.0);
  float dirLen = length(uSunScreenDir);
  if (dirLen < 1e-4) return vec3(0.0);
  vec2 stepDir = uSunScreenDir / dirLen;

  float rnd = hash12(floor(gl_FragCoord.xy));
  float invSteps = isMobile ? (1.0 / 3.0) : 0.125;
  vec2 maxSpan = stepDir * vec2(uResolution.y / max(uResolution.x, 1.0), 1.0) * 0.36;

  float accum = 0.0;
  float normW = 0.0;
  for (int i = 0; i < 8; i++) {
    if (isMobile && i >= 3) break;
    float fi = (float(i) + 0.22 + rnd * 0.68) * invSteps;
    vec2 sUv = uv + maxSpan * fi;
    float w = exp(-fi * 2.45) * (1.0 - fi);
    normW += w;
    if (sUv.x < 0.004 || sUv.x > 0.996 || sUv.y < 0.004 || sUv.y > 0.996) continue;
    float sDepth = texture2D(tDepth, sUv).x;
    if (sDepth >= 0.9995) {
      accum += w * (0.80 + 0.20 * sUv.y);
    }
  }
  float shaft = accum / max(normW, 1e-4);
  if (shaft <= 0.002) return vec3(0.0);
  float indoorWeight = mix(0.06, 1.0, isGeo) * (1.0 - smoothstep(52.0, 92.0, centerDist));
  float mobileScale = isMobile ? 0.16 : 0.24;
  return vec3(1.0, 0.95, 0.84) * (shaft * indoorWeight * uVolumetricStrength * mobileScale);
}

// 物理级双环 HalfFloat HDR 柔光辉光（再增强一档溢光，手机端自适应 5 采样旋转核省 62% 带宽）
vec3 computeHdrBloom(vec2 uv, vec2 texel) {
  if (uBloomStrength <= 0.001) return vec3(0.0);
  vec2 r1 = texel * 6.8;
  vec2 r2 = texel * 22.5;
  if (uMobileOpt > 0.5) {
    float rot = hash12(floor(gl_FragCoord.xy)) * 3.14159265;
    vec2 d = vec2(cos(rot), sin(rot));
    vec2 dOrtho = vec2(-d.y, d.x);
    return extractHdrBloomSample(uv) * 0.24
         + extractHdrBloomSample(uv + d * r1) * 0.22
         + extractHdrBloomSample(uv - d * r1) * 0.22
         + extractHdrBloomSample(uv + dOrtho * r2) * 0.16
         + extractHdrBloomSample(uv - dOrtho * r2) * 0.16;
  }
  vec3 acc = extractHdrBloomSample(uv) * 0.20;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5707963 + 0.3926991;
    vec2 d = vec2(cos(a), sin(a));
    acc += extractHdrBloomSample(uv + d * r1) * 0.12;
    acc += extractHdrBloomSample(uv + vec2(d.x * 0.7071 - d.y * 0.7071, d.x * 0.7071 + d.y * 0.7071) * r2) * 0.08;
  }
  return acc;
}

// The original scene remains available underneath the comic dissolve. Inside
// actor pixels use the actors' own beauty pass, so a near wall cannot become
// a white patch on a character even when it was in front in the scene pass.
vec3 readPrintSource(vec2 uv) {
  vec3 scene = texture2D(tScene, uv).rgb;
  if (uComicActorsOnly > 0.5) {
    vec4 actor = texture2D(tComicActors, uv);
    if (actor.a > 0.001) {
      vec3 actorColor = actor.rgb / max(actor.a, 0.001);
      scene = mix(scene, actorColor, actor.a * clamp(uComic, 0.0, 1.0));
    }
  }
  return scene;
}

// Face masks follow the real head/atlas geometry. Depth and facing guards
// stop a close-up ellipse from weakening the print on walls or the head back.
// Close-up guards have depths.w = 1, or 2 for Nannan's face.
float faceCloseUp = 0.0;
float nannanFace = 0.0;
float refinedFace = 0.0;
// 2026-11-14 震惊脸第二版：贴花脸下面还是原模型的嘴 / 牙 / 鼻翼，深度描边会把它们画成细黑线。
// 震惊脸显示时（uFaceShock 每个槽一个权重），该脸椭圆内不描深度线。
float shockFaceEdge = 0.0;
float faceProtection(vec2 uv, float distance) {
  float strength = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 bounds = uFaceGuards[i];
    vec4 depths = uFaceDepths[i];
    if (bounds.z <= 0.0 || bounds.w <= 0.0 || depths.z <= 0.0) continue;
    vec2 delta = (uv - bounds.xy) / bounds.zw;
    float ellipse = 1.0 - smoothstep(0.58, 1.08, length(delta));
    float depthMatch = smoothstep(depths.x - 0.04, depths.x, distance)
      * (1.0 - smoothstep(depths.y, depths.y + 0.04, distance));
    float guard = ellipse * depthMatch * depths.z;
    strength = max(strength, guard);
    shockFaceEdge = max(shockFaceEdge, smoothstep(0.0, 0.35, guard) * uFaceShock[i]);
    faceCloseUp = max(faceCloseUp, guard * min(depths.w, 1.0));
    nannanFace = max(nannanFace, guard * step(1.5, depths.w));
    // The replacement photo face keeps its own unlit color and detail.
    // Its measured rectangle is further restricted by depth and blue exclusion below.
    refinedFace = max(refinedFace, step(2.5, depths.w) * depthMatch * depths.z
      * (1.0 - smoothstep(1.0, 1.04, max(abs(delta.x), abs(delta.y)))));
  }
  return clamp(strength, 0.0, 1.0);
}

float depthEdgeWithCenter(vec2 uv, float center, vec2 texel) {
  float left = viewDistance(uv - vec2(texel.x, 0.0));
  float right = viewDistance(uv + vec2(texel.x, 0.0));
  float up = viewDistance(uv + vec2(0.0, texel.y));
  float down = viewDistance(uv - vec2(0.0, texel.y));
  float delta = abs(left - center) + abs(right - center) + abs(up - center) + abs(down - center);
  float distanceFade = 1.0 - smoothstep(8.0, 60.0, center);
  // Silhouettes are a large absolute jump; folds and facial relief are only
  // a small fraction of the viewing distance. Requiring both keeps the ink on
  // object contours instead of scribbling over eyes, noses and fabric folds.
  float silhouette = smoothstep(0.40, 1.15, delta);
  float relative = delta / max(center, 1.0);
  float contour = smoothstep(0.065, 0.17, relative);
  return max(silhouette, contour) * mix(0.55, 1.0, distanceFade) * (1.0 - shockFaceEdge);
}

float depthEdge(vec2 uv, vec2 texel) {
  return depthEdgeWithCenter(uv, viewDistance(uv), texel);
}

vec3 sampleScene(vec2 uv, vec3 center) {
  vec2 texel = 1.0 / uResolution;
  // Keep the source pixel dominant so texture detail and silhouettes stay
  // sharp. A small cross filter smooths subpixel edges before the ink pass.
  vec3 color = center * 0.64;
  color += readPrintSource(uv + vec2(1.15, 0.0) * texel) * 0.09;
  color += readPrintSource(uv - vec2(1.15, 0.0) * texel) * 0.09;
  color += readPrintSource(uv + vec2(0.0, 1.15) * texel) * 0.09;
  color += readPrintSource(uv - vec2(0.0, 1.15) * texel) * 0.09;
  return color;
}

vec3 sampleBlurred(vec2 uv, float radiusPixels) {
  vec2 texel = 1.0 / uResolution;
  vec3 color = readPrintSource(uv) * 0.14;
  float total = 0.14;
  bool isMobile = uMobileOpt > 0.5;
  float countF = isMobile ? 8.0 : 20.0;
  // Vogel disc with a soft radial falloff: 20 taps (8 on mobile) behave like a wide
  // Gaussian at phone pixel densities without a second render target.
  for (int i = 0; i < 20; i++) {
    if (isMobile && i >= 8) break;
    float t = (float(i) + 0.5) / countF;
    float angle = float(i) * 2.39996323;
    float radius = sqrt(t) * radiusPixels;
    vec2 offset = vec2(cos(angle), sin(angle)) * radius * texel;
    float weight = 1.0 - t * 0.55;
    color += readPrintSource(uv + offset) * weight;
    total += weight;
  }
  return color / total;
}

// Camera-only velocity from depth reprojection. Sampling is bounded and
// depth-gated so the wall cannot smear through the actor's silhouette.
vec3 sampleCameraMotion(vec2 uv, float centerDistance, float blurPixels) {
  vec4 world = uInverseViewProjection * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  world /= max(0.00001, world.w);
  vec4 previous = uPreviousViewProjection * world;
  vec2 previousUV = previous.xy / max(0.00001, previous.w) * 0.5 + 0.5;
  vec2 pixels = (uv - previousUV) * uResolution * (0.55 * uMotionShutter);
  float speed = length(pixels);
  pixels *= min(1.0, uMotionCap / max(0.001, speed));
  vec2 velocity = pixels / uResolution;
  vec3 total = vec3(0.0);
  float weight = 0.0;
  for (int i = 0; i < 9; i++) {
    float offset = float(i) / 8.0 - 0.5;
    // Keep the existing Vogel-disc defocus when a fast camera move is also
    // active. Otherwise a full-strength motion sample would replace DOF
    // with raw sharp teammates for the duration of the push/pull.
    float angle = float(i) * 2.39996323;
    float radius = sqrt((float(i) + 0.5) / 9.0) * blurPixels;
    vec2 defocus = vec2(cos(angle), sin(angle)) * radius / uResolution;
    vec2 sampleUV = clamp(uv + velocity * offset + defocus, vec2(0.001), vec2(0.999));
    float delta = abs(viewDistance(sampleUV) - centerDistance);
    float gate = 1.0 - smoothstep(max(0.10, centerDistance * 0.025), max(0.30, centerDistance * 0.08), delta);
    float w = (1.0 - abs(offset) * 0.8) * gate;
    total += readPrintSource(sampleUV) * w;
    weight += w;
  }
  return total / max(0.001, weight);
}

// --- comic panel helpers -------------------------------------------------
// 1 = foreground (actors / the near set), 0 = backdrop. Beyond uComicDepth,
// and (optionally) the floor, the panel shows the comic backdrop instead.
float comicFore(vec2 uv) {
  // A depth cutoff cannot distinguish a nearby white wall from an actor.
  // The three-shot supplies an identity mask made by the actual actor skins.
  if (uComicActorsOnly > 0.5) return texture2D(tComicActors, uv).a;
  float depth = texture2D(tDepth, uv).x;
  float d = viewDistance(uv);
  float fore = 1.0 - smoothstep(uComicDepth - 0.04, uComicDepth + 0.04, d);
  if (uComicFloor > 0.5) {
    vec4 world = uInverseViewProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    fore *= smoothstep(0.022, 0.04, world.y / max(0.00001, world.w));
  }
  return fore;
}

// Flat cels: three value bands keeping the hue, pushed hard towards pop-art inks.
vec3 comicCel(vec3 c, float face) {
  float l = luma(c);
  vec3 hue = clamp(c / max(l, 0.045), 0.0, 2.6);
  // Low split sits under saturated suit blues (luma ≈ 0.15–0.2) so they stay a mid ink.
  float lo = smoothstep(0.11, 0.14, l);
  float hi = smoothstep(0.5, 0.53, l);
  float band = mix(0.1, mix(0.52, 0.96, hi), lo);
  vec3 cel = clamp(hue * band, 0.0, 1.0);
  cel = clamp(mix(vec3(luma(cel)), cel, 1.9), 0.0, 1.0);
  // Faces keep most of their own modelling (photo faces as flat bands read as paint);
  // opening close-up faces (faceCloseUp) keep nearly all of it and their own saturation.
  vec3 photo = clamp(mix(vec3(luma(c)), c, 1.12 - faceCloseUp * 0.17) * 1.04, 0.0, 1.0);
  return mix(cel, photo, face * (0.78 + faceCloseUp * 0.16));
}

// The decor atlas is 2 × 2 cells: row 0 = balloon + shock lines, row 1 = marks;
// columns are two hand-jittered drawings, swapped ~11× a second ("line boil").
vec4 comicDecorCell(vec2 p, float row, float col) {
  float overscan = max(1.0, uComicDecorOverscan);
  vec2 padded = (p + vec2((overscan - 1.0) * 0.5)) / overscan;
  if (padded.x <= 0.0 || padded.y <= 0.0 || padded.x >= 1.0 || padded.y >= 1.0) return vec4(0.0);
  vec2 inset = clamp(padded, vec2(0.002), vec2(0.998));
  return texture2D(uComicDecor, vec2((col + inset.x) * 0.5, (row + inset.y) * 0.5));
}

vec3 comicBackdrop(vec2 uv, vec2 fragCoord) {
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = (uv - uComicCenter) * aspect;
  float r = length(p);
  float t = uComicTime;
  float angle = atan(p.y, p.x) + t * 0.32;
  // Pop-art burst: 36 wedges in two inks with a thin ink seam, anti-aliased.
  float wedge = sin(angle * 18.0 + sin(r * 9.0 - t * 5.0) * 0.18);
  float aa = 18.0 * 1.6 / max(1.0, r * uResolution.y);
  vec3 color = mix(uComicRayA, uComicRayB, smoothstep(-aa, aa, wedge));
  color = mix(color, vec3(0.03, 0.03, 0.05), (1.0 - smoothstep(0.0, aa * 2.2, abs(wedge))) * 0.55 * smoothstep(0.12, 0.3, r));
  // Shock rings racing outwards from the actors.
  float ringPhase = fract(r * 4.2 - t * 2.4);
  float ring = (1.0 - smoothstep(0.0, 0.06, abs(ringPhase - 0.5))) * smoothstep(0.1, 0.25, r);
  color = mix(color, vec3(1.0, 0.98, 0.9), ring * 0.55);
  // Focus lines converge on the actors and boil (re-drawn ~12× a second).
  float boil = floor(t * 12.0);
  float lineId = floor(angle / 6.2831853 * 72.0 + 0.5);
  float lineStart = 0.3 + 0.2 * hash12(vec2(lineId, 3.7 + boil));
  float lineCore = abs(fract(angle / 6.2831853 * 72.0 + 0.5) - 0.5) * 2.0;
  float lineWidth = 0.16 + 0.26 * hash12(vec2(lineId, 9.1 + boil));
  float focusLine = (1.0 - smoothstep(lineWidth * 0.55, lineWidth, lineCore)) * smoothstep(lineStart, lineStart + 0.06, r);
  color = mix(color, vec3(0.03, 0.03, 0.05), focusLine * 0.95);
  // Ben-Day halftone growing towards the panel edge, drifting slowly.
  float cell = max(5.0, uResolution.y / 90.0);
  float dotR = smoothstep(0.16, 0.9, r) * 0.5;
  float dots = 1.0 - smoothstep(dotR - 0.05, dotR + 0.05, dotField(fragCoord + vec2(t * 14.0, 0.0), 0.785, cell));
  color = mix(color, uComicDots, dots * 0.85);
  if (uComicDecorOn > 0.5) {
    float col = mod(boil, 2.0);
    // Balloon + shock lines pulse with the heartbeat of the shock.
    float pulse = 1.0 + 0.03 * sin(t * 17.0) + 0.02 * sin(t * 7.0);
    vec4 lines = comicDecorCell(uComicCenter + (uv - uComicCenter) / pulse, 0.0, col);
    color = mix(color, lines.rgb, lines.a);
    // Marks pop in with an elastic overshoot, then wobble.
    float pop = 1.0 - 0.72 * exp(-7.5 * t) * cos(17.0 * t);
    float wob = 0.06 * sin(t * 6.5) + 0.03 * sin(t * 15.0);
    vec2 q = (uv - uComicCenter) * aspect;
    q = mat2(cos(wob), -sin(wob), sin(wob), cos(wob)) * q / max(0.2, pop);
    vec4 marks = comicDecorCell(uComicCenter + q / aspect, 1.0, col);
    color = mix(color, marks.rgb, marks.a);
  }
  return color;
}

// --- shot-1 poster freeze --------------------------------------------------
const vec3 POSTER_RED = vec3(0.835, 0.067, 0.118);
const vec3 POSTER_RED_LIGHT = vec3(0.945, 0.255, 0.235);
const vec3 POSTER_INK = vec3(0.050, 0.032, 0.040);
const vec3 POSTER_CREAM = vec3(0.975, 0.925, 0.820);
// Round 3 (user: 多加几层颜色，白色黄色边): a white and a yellow plate on top of red + black.
const vec3 POSTER_WHITE = vec3(0.995, 0.985, 0.955);
const vec3 POSTER_YELLOW = vec3(1.0, 0.824, 0.102);

float posterMask(vec2 p) {
  return texture2D(tComicActors, clamp(p, vec2(0.001), vec2(0.999))).a;
}

// Manga focus lines converging on uPosterCenter, re-drawn 12× a second
// (line boil). x = ink spokes, y = light spokes (z: 1 = yellow, 0 = white).
// Each spoke has its own width and clear radius.
vec3 posterFocusLines(vec2 uv, float t) {
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = (uv - uPosterCenter) * aspect;
  float r = length(p);
  float bins = 132.0;
  float cell = (atan(p.y, p.x) / 6.2831853 + 0.5) * bins;
  float id = floor(cell);
  float boil = floor(t * 12.0);
  float h = hash12(vec2(id * 1.37 + 0.5, boil * 7.13 + 1.0));
  float h2 = hash12(vec2(id * 2.11 + 3.1, boil * 3.71 + 9.0));
  float inner = 0.24 + h2 * 0.26;
  float taper = smoothstep(inner, inner + 0.35, r);
  float w = mix(0.06, 0.5, h * h) * taper;
  float f = abs(fract(cell) - 0.5) * 2.0;
  float binPx = max(1.0, r * uResolution.y * 6.2831853 / bins);
  float aaF = 1.4 / binPx;
  float line = 1.0 - smoothstep(w - aaF, w + aaF, f);
  float mask = line * step(0.32, h2) * smoothstep(inner, inner + 0.04, r);
  float h3 = hash12(vec2(id * 0.73 + 5.0, boil * 1.9 + 2.0));
  float light = step(0.8, h3);
  return vec3(mask * (1.0 - light), mask * light, step(0.9, h3));
}

vec3 posterActorInk(vec3 beauty) {
  float v = luma(beauty);
  vec3 sat = clamp(mix(vec3(v), beauty, 1.45), 0.0, 1.0);
  vec3 mid = clamp(sat * (0.56 / max(v, 0.06)), 0.0, 1.0);
  vec3 light = mix(clamp(sat * (0.86 / max(v, 0.06)), 0.0, 1.0), POSTER_CREAM, 0.4);
  vec3 ink = mix(POSTER_INK, mid, smoothstep(0.22, 0.27, v));
  // Round 3: the top highlights print as a fourth, white plate.
  return mix(mix(ink, light, smoothstep(0.6, 0.65, v)), POSTER_WHITE, smoothstep(0.86, 0.9, v));
}

vec2 lensWarp(vec2 p) {
  if (uLens <= 0.0001) return p;
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 d = (p - uLensCenter) * aspect;
  vec2 far = (vec2(0.5) + abs(uLensCenter - 0.5)) * aspect;
  float s = 1.0 - uLens + uLens * dot(d, d) / max(dot(far, far), 1e-4);
  return uLensCenter + d * s / aspect;
}

// Independent paper-type sheets whip in from opposing screen edges.
vec4 introLetter(vec2 uv, float row, float progress) {
  float phone = 1.0 - step(1.0, uResolution.x / uResolution.y);
  vec2 center = vec2(mix(mix(.71, .87, row), mix(.67, .84, row), phone), .50);
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 q = (uv - center) * aspect;
  q = rotate(q, (1.0 - progress) * mix(-.36, .32, row));
  // Inverse projection of a yawed plane: the outer edge comes towards the lens.
  float yaw = mix(-.32, -.48, row);
  q.x /= max(.45, cos(yaw) + q.x * sin(yaw) / 1.5);
  q.y *= 1.0 - q.x * sin(yaw) / 1.5;
  q /= aspect;
  q.x /= max(.35, 1.0 + (1.0 - progress) * .18);
  q += center - vec2(mix(.012, .022, row), .008) + vec2((1.0 - progress) * mix(.62, -.48, row), (1.0 - progress) * mix(-.08, .08, row));
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  vec4 glyph = texture2D(tIntroTitle, vec2(clamp(q.x, .001, .999), (clamp(q.y, .001, .999) + 1.0 - row) * .5));
  glyph.a *= inside * smoothstep(0.0, .12, progress);
  return glyph;
}

void main() {
  // Every scene/depth read goes through the lens; print dots and the comic
  // backdrop stay in flat screen space.
  vec2 uv = lensWarp(vUv);
  vec2 texel = 1.0 / uResolution;

  float rawDepth = texture2D(tDepth, uv).x;
  float sceneAlpha = texture2D(tScene, uv).a;
  float isGeo = step(rawDepth, 0.9996);
  float isSkyBg = 1.0 - isGeo;
  // 天空与海洋背景同样走写实 HDR 光影通道，绝不叠加漫画网点、色阶断层或泛黄纸纹，保证「水天一色」通透顺滑
  float archMask = max((1.0 - smoothstep(0.30, 0.40, sceneAlpha)) * isGeo, isSkyBg);
  float floorMask = (1.0 - smoothstep(0.05, 0.09, abs(sceneAlpha - ${ARCH_FLOOR_MARK.toFixed(3)}))) * isGeo;
  float archPbr = archMask * uArchRealistic;

  float centerDepth = linearizeDepth(rawDepth);
  float faceMask = faceProtection(uv, centerDepth);
  float faceDotStrength = 1.0 - faceMask * 0.32 - faceCloseUp * 0.4;
  float focusDelta = abs(centerDepth - uFocusDistance);
  float coc = smoothstep(uFocusSharp, uFocusSharp + uFocusFalloff, focusDelta);
  float dofMask = coc * uDofStrength;
  float blurPixels = dofMask * uBlurPixels;

  vec3 source;
  if (blurPixels > 0.65) {
    source = sampleBlurred(uv, blurPixels);
  } else {
    // Off-register plates: red and blue separations drift on comic actors only when archPbr = 1.
    vec2 drift = vec2(0.85, 0.35) * uMisregistration * (1.0 - faceMask * 0.55) * (1.0 - archPbr * 0.88) * texel;
    vec3 original = readPrintSource(uv);
    // 移动端写实建筑直接取原像素（彻底避免 4 次额外采样造成的微糊与带宽消耗）
    source = (uMobileOpt > 0.5 && archPbr > 0.85)
      ? original
      : mix(sampleScene(uv, original), original, archPbr * 0.65);
    if (uMobileOpt < 0.5 || archPbr < 0.85) {
      source.r += (readPrintSource(uv + drift).r - original.r) * 0.35;
      source.b += (readPrintSource(uv - drift * 0.85).b - original.b) * 0.35;
    }
  }

  // 次世代光影层（在线性 HDR 空间、ACES 色调映射之前执行）：
  float sharpView = 1.0 - smoothstep(0.15, 0.75, dofMask);
  if (uHalfLightingOn > 0.5) {
    // 移动端半分辨率光影通道（4x 像素降载 + 硬件双线性平滑）：完整保留 SSAO / SSR 倒影 / 穿窗丁达尔 / HDR Bloom
    vec4 hl = texture2D(tHalfLight, uv);
    if (sharpView > 0.01 && isGeo > 0.5 && uSsaoStrength > 0.001) {
      float ao = hl.a * sharpView * (1.0 - faceMask * 0.9);
      source *= mix(vec3(1.0), vec3(0.38, 0.45, 0.56), ao * uSsaoStrength);
    }
    if (uHalfSsrOn > 0.5 && floorMask > 0.2 && sharpView > 0.05) {
      vec4 hs = texture2D(tHalfSsr, uv);
      if (hs.a > 0.001) {
        vec3 ssrRgb = hs.rgb / max(vec3(0.02), vec3(1.0) - hs.rgb);
        source = mix(source, ssrRgb * 0.90 + source * 0.36, hs.a * floorMask * sharpView);
      }
    }
    vec3 lightAdd = hl.rgb / max(vec3(0.02), vec3(1.0) - hl.rgb);
    source += lightAdd * (1.0 - faceMask * 0.74);
  } else {
    // 1) 屏幕空间环境光遮蔽（SSAO/GTAO）——压实墙角、天花板凹槽与箱体底接缝立体感
    if (sharpView > 0.01 && isGeo > 0.5) {
      float ao = computeSSAO(uv, centerDepth, texel) * sharpView * (1.0 - faceMask * 0.9);
      source *= mix(vec3(1.0), vec3(0.38, 0.45, 0.56), ao * uSsaoStrength);
    }
    // 2) 抛光微晶石地面屏幕空间光线追踪反射（SSR）——实时倒映落地窗天光、顶部发光灯带与角色/障碍物
    if (floorMask > 0.2 && sharpView > 0.05) {
      vec4 ssr = computeFloorSSR(uv, rawDepth, centerDepth, texel);
      if (ssr.a > 0.001) {
        source = mix(source, ssr.rgb * 0.90 + source * 0.36, ssr.a * floorMask * sharpView);
      }
    }
    // 3) 无穷远平行天光穿窗丁达尔散射（仅在真实落地窗框与前景暗部边缘产生连续平行柔光，零聚光灯突兀感）
    if (uVolumetricStrength > 0.001) {
      source += computeWindowTyndall(uv, isGeo, centerDepth) * (1.0 - faceMask * 0.75);
    }
    // 4) 物理级双环 HalfFloat HDR 柔光辉光（Bloom）——饱满溢光于落地窗烈日高光、顶棚灯带与宝箱
    if (uBloomStrength > 0.001) {
      vec3 hdrBloom = computeHdrBloom(uv, texel);
      source += hdrBloom * (uBloomStrength * 0.60 * (1.0 - faceMask * 0.74));
    }
  }

  if (uCameraMotion > 0.001) {
    source = mix(source, sampleCameraMotion(uv, centerDepth, blurPixels), uCameraMotion * (1.0 - faceMask * 0.55));
  }

  vec3 color = acesFilm(source * uExposure);
  color = linearToSRGB(color);

  float luminance = clamp(luma(color), 0.0, 1.0);

  // Warm paper stock plus a small ink lift in the shadows (kept subtle on realistic architecture).
  float comicSurface = 1.0 - archPbr;
  color = mix(color, color * mix(vec3(1.0), PAPER, 0.55), 0.35 * uPaperWarmth * mix(0.22, 1.0, comicSurface));
  color = mix(color, color + SHADOW_INK * 0.12, (1.0 - smoothstep(0.0, 0.32, luminance)) * 0.55 * mix(0.25, 1.0, comicSurface));

  // Posterize toward broad screenprinted tone bands on comic actors only; architecture keeps smooth GI gradients.
  float bands = 5.0;
  float banded = floor(luminance * bands + 0.5) / bands;
  float bandRatio = banded / max(luminance, 0.08);
  color *= mix(1.0, bandRatio, 0.18 * (1.0 - faceCloseUp * 0.8) * comicSurface);

  // Print-friendly contrast and saturation.
  color = mix(vec3(luma(color)), color, mix(1.08, uSaturation, comicSurface));
  color = clamp((color - 0.5) * mix(1.05, uContrast, comicSurface) + 0.5, 0.0, 1.0);
  luminance = clamp(luma(color), 0.0, 1.0);

  float faceGuard = faceMask * clamp(uStyle2D, 0.0, 1.0);
  float faceShadow = faceGuard * (1.0 - smoothstep(0.20, 0.52, luma(color)));
  color = mix(color, mix(vec3(luma(color)), PAPER, 0.12), faceShadow * 0.85);

  float maxChannel = max(max(color.r, color.g), color.b);
  float minChannel = min(min(color.r, color.g), color.b);
  float chroma = maxChannel - minChannel;
  float neutralMask = 1.0 - smoothstep(0.10, 0.30, chroma);
  float bandLuma = mix(luminance, floor(luminance * 7.0 + 0.5) / 7.0, 0.72 * comicSurface);
  vec3 posterPalette = mix(PALETTE_LOW, PALETTE_COOL, smoothstep(0.02, 0.28, bandLuma));
  posterPalette = mix(posterPalette, PALETTE_WARM, smoothstep(0.30, 0.55, bandLuma));
  posterPalette = mix(posterPalette, PALETTE_GOLD, smoothstep(0.56, 0.78, bandLuma));
  posterPalette = mix(posterPalette, PALETTE_HIGH, smoothstep(0.80, 0.97, bandLuma));
  color = mix(color, posterPalette, neutralMask * uNeutralTint * mix(0.12, 1.0, comicSurface));

  float paperK = smoothstep(0.62, 1.0, luminance) * 0.24 * uPaperWarmth * mix(0.18, 1.0, comicSurface);
  color = mix(color, HIGHLIGHT, paperK);
  float shadowK = (1.0 - smoothstep(0.02, 0.22, luminance)) * 0.42 * mix(0.28, 1.0, comicSurface);
  color = mix(color, SHADOW_INK, shadowK);

  // v0.15 lobby: element light spilling out of the glass-corridor passage.
  // Screen-blended after the tone bands: added before them, a decaying pulse
  // dragged band edges across the marble floor and left white blotches
  // (fx1 probe). Lit surfaces pick up most of it, so it reads as light on
  // the walls and floor rather than a coloured fog; the centre may sit
  // off-screen. The halftone below then opens up where the light lands.
  if (uFlashStrength > 0.0005) {
    vec2 flashDelta = (uv - uFlashCenter) * vec2(uResolution.x / uResolution.y, 1.0);
    float flashFall = exp(-dot(flashDelta, flashDelta) / max(0.0001, uFlashRadius * uFlashRadius));
    float flashWash = uFlashAmbient + (1.0 - uFlashAmbient) * flashFall;
    float flashLit = 0.35 + 0.65 * smoothstep(0.06, 0.70, luma(color));
    vec3 flashLight = clamp(uFlashColor * (uFlashStrength * flashWash * flashLit * 0.72), 0.0, 0.88);
    color = 1.0 - (1.0 - color) * (1.0 - flashLight);
  }

  // Halftone: skip trig & dot-grid math on pure realistic architecture pixels (comicSurface == 0).
  if (comicSurface > 0.01 && uHalftone > 0.001) {
    float dark = 1.0 - smoothstep(0.14, 0.90, luma(color));
    float radius = pow(clamp(dark, 0.0, 1.0), 0.9) * 0.44;
    float aa = 1.3 / max(uDotCell, 1.0);
    float dotDistance = dotField(gl_FragCoord.xy, 0.4712, max(2.0, uDotCell));
    float dots = 1.0 - smoothstep(radius - aa, radius + aa, dotDistance);
    float dotFade = smoothstep(0.12, 0.38, dark) * (1.0 - smoothstep(0.64, 0.95, luma(color)));
    vec3 dotInk = mix(color * 0.52, INK, 0.18 + (1.0 - smoothstep(0.02, 0.28, luma(color))) * 0.50);
    color = mix(color, dotInk, dots * dotFade * uHalftone * 0.88 * faceDotStrength * comicSurface);

    // A lighter colored screen at a second angle keeps flat areas from going
    // muddy and gives the print its warm risograph shimmer.
    float colorScreen = dotField(gl_FragCoord.xy, 1.2566, max(3.0, uDotCell * 1.65));
    float colorRadius = sqrt(clamp(0.62 - luma(color) * 0.25, 0.0, 1.0)) * 0.33;
    float colorDots = 1.0 - smoothstep(colorRadius - aa, colorRadius + aa, colorScreen);
    color = mix(color, PAPER * 0.96, colorDots * uHalftone * faceDotStrength * comicSurface * 0.12 * smoothstep(0.2, 0.8, luma(color)) * (1.0 - dofMask * 0.55));
  }

  // Ink keyline: full strength on character/obstacle silhouettes, subtle on architecture.
  // Gate neighbor alpha & crease fetches so non-edge / architecture pixels skip 8 wasted HalfFloat reads.
  float edge = depthEdgeWithCenter(uv, centerDepth, texel * 1.25);
  float actorBoundary = 0.0;
  float archEdgeScale = 1.0;
  if (edge > 0.005 && uArchRealistic > 0.001) {
    float maxActorNeighbor = max(
      max(sceneAlpha, texture2D(tScene, uv + vec2(texel.x * 1.6, 0.0)).a),
      max(
        max(texture2D(tScene, uv - vec2(texel.x * 1.6, 0.0)).a, texture2D(tScene, uv + vec2(0.0, texel.y * 1.6)).a),
        texture2D(tScene, uv - vec2(0.0, texel.y * 1.6)).a
      )
    );
    actorBoundary = smoothstep(0.32, 0.44, maxActorNeighbor);
    archEdgeScale = mix(1.0, mix(0.18, 1.0, actorBoundary), uArchRealistic);
  } else if (edge > 0.005) {
    actorBoundary = smoothstep(0.32, 0.44, sceneAlpha);
  }
  float crease = 0.0;
  if (comicSurface > 0.01 && centerDepth < 42.0) {
    float cL = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + vec2(-texel.x, 0.0)).rgb * uExposure)));
    float cR = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + vec2(texel.x, 0.0)).rgb * uExposure)));
    float cD = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + vec2(0.0, -texel.y)).rgb * uExposure)));
    float cU = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + vec2(0.0, texel.y)).rgb * uExposure)));
    float lumaGrad = length(vec2(cR - cL, cU - cD));
    float creaseDistFade = 1.0 - smoothstep(14.0, 42.0, centerDepth);
    crease = smoothstep(0.14, 0.34, lumaGrad) * creaseDistFade * (1.0 - faceMask * 0.85) * 0.42 * comicSurface;
  }
  float totalEdge = clamp(max(edge * archEdgeScale, crease), 0.0, 1.0);
  color = mix(color, INK, totalEdge * uInk * 0.88 * (1.0 - dofMask * 0.92));

  // Cel-shading (三渲二) applies strictly to characters/props when uArchRealistic = 1,
  // keeping architectural GI, sun-mullion shadows & SSR floor reflections silky smooth!
  float style = clamp(uStyle2D, 0.0, 1.0) * comicSurface;
  if (style > 0.001) {
    float sl = clamp(luma(color), 0.0, 1.0);
    float b1 = smoothstep(0.18, 0.24, sl);
    float b2 = smoothstep(0.44, 0.51, sl);
    float b3 = smoothstep(0.74, 0.81, sl);
    float celLuma = 0.13 + b1 * 0.27 + b2 * 0.31 + b3 * 0.25;
    vec3 celColor = color * (celLuma / max(sl, 0.06));
    vec3 shadowTint = mix(vec3(0.76, 0.82, 0.96), vec3(1.0), b1 * 0.55 + b2 * 0.45);
    celColor *= shadowTint;
    celColor = clamp(celColor, 0.0, 1.0);
    float celBlend = style * 0.58 * (1.0 - faceCloseUp * 0.85);
    color = mix(color, celColor, celBlend);
    color = mix(vec3(luma(color)), color, 1.0 + style * 0.09);
    color = mix(color, INK, edge * actorBoundary * style * 0.28 * (1.0 - dofMask * 0.9));
    color = mix(color, HIGHLIGHT, smoothstep(0.88, 1.0, luma(color)) * style * 0.05);
  }

  // Opening comic panel. Entered on a hard cut, released by a short dissolve.
  float comic = clamp(uComic, 0.0, 1.0);
  if (comic > 0.001) {
    float fore = comicFore(uv);
    // Heavy outer ink: the dilated boundary of the foreground silhouettes.
    float ring = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.78539816;
      vec2 o = vec2(cos(a), sin(a)) * uComicLine * texel;
      ring = max(ring, abs(comicFore(uv + o) - fore));
    }
    // Inner contours: the print keyline, thickened.
    float inner = edge;
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 1.5707963 + 0.78539816;
      inner = max(inner, depthEdge(uv + vec2(cos(a), sin(a)) * uComicLine * 0.42 * texel, texel * 1.35));
    }
    vec3 cel = comicCel(color, faceMask);
    // Ben-Day dots in the mid band, ink dots in the shadow band.
    float celLuma = luma(cel);
    float cellSize = max(4.0, uResolution.y / 150.0);
    float mid = smoothstep(0.2, 0.3, celLuma) * (1.0 - smoothstep(0.62, 0.72, celLuma));
    float benDay = 1.0 - smoothstep(0.26, 0.32, dotField(gl_FragCoord.xy, 0.785, cellSize));
    cel = mix(cel, clamp(cel * 1.38 + 0.05, 0.0, 1.0), benDay * mid * 0.65 * (1.0 - faceMask * 0.7));
    float shade = 1.0 - smoothstep(0.1, 0.2, celLuma);
    float inkDots = 1.0 - smoothstep(0.30, 0.36, dotField(gl_FragCoord.xy, 0.4712, cellSize * 0.85));
    cel = mix(cel, vec3(0.03, 0.03, 0.05), inkDots * shade * 0.7 * (1.0 - faceCloseUp * 0.8));
    // Backdrop in flat screen space, with a hard offset "sticker" shadow of the actors.
    vec3 backdrop = comicBackdrop(vUv, gl_FragCoord.xy);
    float dropFore = comicFore(uv - vec2(1.0, -1.0) * uComicLine * 1.6 * texel);
    backdrop = mix(backdrop, uComicShadow, dropFore * (1.0 - fore) * 0.92);
    vec3 panel = mix(backdrop, cel, fore);
    panel = mix(panel, vec3(0.02, 0.02, 0.035), max(ring, inner * fore * (1.0 - faceMask * 0.5 - faceCloseUp * 0.35)));
    color = mix(color, panel, comic);
  }

  // Shot-1 poster freeze. The world goes to red stock printed in black ink
  // (solid shadows, halftone, keylines, focus lines on 疾风); the actors are
  // pasted on top as cut-outs from their own beauty pass: three flat inks,
  // black contour, cream border, hard drop shadow. The hit is a negative.
  float poster = clamp(uPoster, 0.0, 1.0);
  if (poster > 0.001 && uComicActorsOnly > 0.5) {
    vec3 world = linearToSRGB(acesFilm(source * uExposure));
    float wv = luma(world);
    float wDark = 1.0 - smoothstep(0.30, 0.86, wv);
    float cellPx = max(5.0, uResolution.y / 115.0);
    float dotAa = 1.2 / cellPx;
    float dotR = sqrt(wDark) * 0.66;
    float wDots = 1.0 - smoothstep(dotR - dotAa, dotR + dotAa, dotField(gl_FragCoord.xy, 0.785398, cellPx));
    float keyline = clamp(depthEdge(uv, texel * 1.8) * 1.4, 0.0, 1.0);
    // The yellow plate is printed a little off register (up-left), so every black keyline gets a yellow echo.
    float keyYellow = clamp(depthEdge(uv + vec2(-2.6, 2.6) * texel * uPosterLine / 3.5, texel * 1.8) * 1.4, 0.0, 1.0);
    vec3 focus = posterFocusLines(vUv, uPosterTime);
    float lines = focus.x;
    vec3 lightInk = mix(POSTER_WHITE, POSTER_YELLOW, focus.z);
    vec3 bg = mix(POSTER_RED, POSTER_RED_LIGHT, smoothstep(0.84, 0.98, wv) * 0.55);
    // Ink texture: the red stock is not perfectly flat.
    float mottleInk = hash12(floor(gl_FragCoord.xy * 0.5)) * 0.06 + sin(vUv.x * 41.0 + sin(vUv.y * 17.0) * 2.0) * 0.02;
    bg *= 1.0 - mottleInk;
    bg = mix(bg, POSTER_INK, wDots * smoothstep(0.12, 0.3, wDark));
    bg = mix(bg, POSTER_INK, 1.0 - smoothstep(0.16, 0.24, wv));
    // The brightest bits of the room are left as bare white stock.
    bg = mix(bg, POSTER_WHITE, smoothstep(0.93, 0.985, wv) * 0.85);
    bg = mix(bg, POSTER_YELLOW, keyYellow * (1.0 - keyline) * 0.9);
    bg = mix(bg, POSTER_INK, keyline);
    bg = mix(bg, lightInk, focus.y);
    bg = mix(bg, POSTER_INK, lines);

    vec4 actorTap = texture2D(tComicActors, uv);
    float m = smoothstep(0.35, 0.65, actorTap.a);
    vec3 actorBeauty = linearToSRGB(acesFilm(actorTap.rgb / max(actorTap.a, 0.001) * uExposure));
    vec3 cut = posterActorInk(actorBeauty);
    float av = luma(actorBeauty);
    float actorDots = 1.0 - smoothstep(0.3 - dotAa, 0.3 + dotAa, dotField(gl_FragCoord.xy, 0.4712, cellPx * 0.8));
    cut = mix(cut, POSTER_INK, actorDots * smoothstep(0.27, 0.33, av) * (1.0 - smoothstep(0.38, 0.46, av)) * 0.8);
    // Do not stamp main-scene room doorway depth edges onto foreground comic cut-outs or intro cards.

    // Cut-out rims, inside out: black contour, white, yellow, then the hard black drop shadow.
    float r1 = uPosterLine;
    float r2 = uPosterLine * 2.2;
    float r3 = uPosterLine * 3.5;
    float d1 = actorTap.a;
    float d2 = actorTap.a;
    float d3 = actorTap.a;
    for (int i = 0; i < 12; i++) {
      float ang = float(i) * 0.5235988;
      vec2 o = vec2(cos(ang), sin(ang)) * texel;
      d1 = max(d1, posterMask(uv + o * r1));
      d2 = max(d2, posterMask(uv + o * r2));
      d3 = max(d3, posterMask(uv + o * r3));
    }
    d1 = smoothstep(0.3, 0.6, d1);
    d2 = smoothstep(0.3, 0.6, d2);
    d3 = smoothstep(0.3, 0.6, d3);
    float drop = smoothstep(0.3, 0.6, posterMask(uv - vec2(1.0, -1.0) * r3 * 1.25 * texel));

    vec3 sheet = mix(bg, POSTER_INK, drop * (1.0 - d3) * 0.92);
    sheet = mix(sheet, POSTER_YELLOW, d3 * (1.0 - d2));
    sheet = mix(sheet, POSTER_WHITE, d2 * (1.0 - d1));
    sheet = mix(sheet, POSTER_INK, d1 * (1.0 - m));
    sheet = mix(sheet, cut, m);

    // Impact frame: black world, white focus lines, cream silhouettes shaded in red, red contour.
    vec3 hit = mix(POSTER_INK, POSTER_CREAM, max(lines + focus.y, keyline * 0.6));
    hit = mix(hit, POSTER_RED, d1 * (1.0 - m));
    vec3 hitActor = mix(POSTER_RED, POSTER_CREAM, smoothstep(0.3, 0.42, av));
    hit = mix(hit, mix(hitActor, POSTER_INK, keyline), m);
    sheet = mix(sheet, hit, clamp(uPosterHit, 0.0, 1.0));
    color = mix(color, sheet, poster);
  }

  // Paper fibers: static screen-space grain, subtle low-frequency mottling.
  float grain = hash12(floor(gl_FragCoord.xy * 0.72)) - 0.5;
  float mottle = sin(uv.x * 37.0 + sin(uv.y * 23.0)) * sin(uv.y * 29.0 - uv.x * 11.0);
  color += grain * (0.045 * uGrain) + mottle * (0.007 * uGrain);
  color = mix(color, color * PAPER, 0.10 * uPaperWarmth);

  // Pre-compute foreground actor masks (replacement face, giant rage hand + ink outline, and
  // close-range blue suit) so dark vignettes and bubble-lens rims sit strictly BEHIND the 3D hand
  // and suit, occluded by them for a crisp pseudo-3D pop-out effect.
  float refinedMark = 1.0 - smoothstep(0.08, 0.14, abs(sceneAlpha - ${REFINED_FACE_MARK.toFixed(3)}));
  float rageHandMark = 1.0 - smoothstep(0.08, 0.14, abs(sceneAlpha - ${RAGE_HAND_MARK.toFixed(3)}));
  // Saturated foreground character suit mask (excluding neutral gray corridor walls & cyan floor stripes b ≈ g):
  // - Nannan cobalt blue: b >> max(r, g * 1.18)
  // - Lulu crimson red:   r >> max(g * 1.18, b * 1.30)
  // - Tete lime-yellow:   min(r * 1.12, g) >> b * 1.48 with strong yellow-green chroma
  float nearActor = 1.0 - smoothstep(6.8, 8.2, centerDepth);
  float nannanSuit = smoothstep(.025, .11, source.b - max(source.r, source.g * 1.18));
  float luluSuit = smoothstep(.06, .18, source.r - max(source.g * 1.18, source.b * 1.30));
  float teteSuit = smoothstep(.04, .14, min(source.r * 1.12, source.g) - source.b * 1.48) * smoothstep(.10, .20, source.g);
  float actorSuit = max(nannanSuit, max(luluSuit, teteSuit)) * nearActor;
  float rageActive = clamp(uRageDim / .52, 0.0, 1.0);
  float actorForeground = max(max(refinedMark, rageHandMark), actorSuit);
  float behindActors = 1.0 - actorForeground * rageActive;

  // A barely-there print vignette (kept behind foreground actors during rage).
  vec2 centered = uv - 0.5;
  float vignette = 1.0 - smoothstep(0.12, 0.48, length(centered * vec2(1.0, 0.82)));
  color = mix(color, color * mix(vec3(1.0), SHADOW_INK * 1.7, 0.35), (1.0 - vignette) * uVignette * behindActors);
  color *= 1.0 - (1.0 - vignette) * uVignette * 0.42 * behindActors;

  // Bubble lens rim: the swollen frame darkens towards its edge behind the giant hand and blue suit.
  if (uLens > 0.0001) {
    vec2 lensD = (vUv - uLensCenter) * vec2(uResolution.x / uResolution.y, 1.0);
    vec2 lensFar = (vec2(0.5) + abs(uLensCenter - 0.5)) * vec2(uResolution.x / uResolution.y, 1.0);
    float lensR = length(lensD) / max(length(lensFar), 1e-4);
    color *= 1.0 - uLens * 0.52 * smoothstep(0.48, 1.0, lensR) * (1.0 - actorForeground);
  }

  // Hairline ink border brings back the printed poster edge without touching UI.
  float border = 1.0 - smoothstep(0.0, 2.0, min(min(vUv.x, 1.0 - vUv.x) * uResolution.x, min(vUv.y, 1.0 - vUv.y) * uResolution.y));
  color = mix(color, INK, border * 0.35);

  // The print's color separations can leave green at high-contrast tooth edges.
  // Limit the cleanup to warm, depth-matched pixels on Nannan's face.
  float greenFringe = max(0.0, color.g - max(color.r, color.b));
  color.g -= greenFringe * nannanFace * smoothstep(0.0, 0.04, color.r - color.b);

  if (uPursuerIntro > 0.001) {
    // Preserve the same architectural image and depth; only its print treatment changes.
    vec3 stock = texture2D(tIntroPlate, vUv).rgb;
    vec3 sceneBeauty = linearToSRGB(acesFilm(source * 1.04));
    float sceneValue = luma(sceneBeauty);
    vec3 plate = mix(stock, vec3(.12, .105, .09), pow(1.0 - sceneValue, 1.15) * .86);
    float sketchEdge = depthEdge(uv, texel * 1.15);
    float valueRight = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + texel * vec2(1.4, 0.0)).rgb * 1.04)));
    float valueUp = luma(linearToSRGB(acesFilm(texture2D(tScene, uv + texel * vec2(0.0, 1.4)).rgb * 1.04)));
    float drawing = clamp(sketchEdge * .8 + (abs(valueRight - sceneValue) + abs(valueUp - sceneValue)) * 1.6, 0.0, .85) * (1.0 - dofMask * .7);
    vec2 paperPixel = vUv * uResolution;
    float hatchA = 1.0 - smoothstep(.07, .19, abs(fract((paperPixel.x + paperPixel.y * .83) / 8.0) - .5));
    float hatchB = 1.0 - smoothstep(.06, .17, abs(fract((paperPixel.x - paperPixel.y * .68) / 9.5) - .5));
    float hatch = hatchA * (1.0 - smoothstep(.30, .80, sceneValue)) * .21
      + hatchB * (1.0 - smoothstep(.10, .46, sceneValue)) * .17;
    plate = mix(plate, vec3(.12, .10, .085), clamp(drawing + hatch, 0.0, .9));
    vec2 ribbonUV = vUv + vec2((1.0 - uIntroReveal) * .68, (1.0 - uIntroReveal) * .07);
    vec4 ribbon = texture2D(tIntroRibbon, clamp(ribbonUV, vec2(.001), vec2(.999)));
    ribbon.a *= step(0.0, ribbonUV.x) * step(ribbonUV.x, 1.0) * step(0.0, ribbonUV.y) * step(ribbonUV.y, 1.0);
    float edgeX = mix(0.18, 1.03, clamp(uIntroReveal, 0.0, 1.03));
    float reveal = (1.0 - smoothstep(edgeX - .004, edgeX + .004, vUv.x)) * smoothstep(0.0, .06, uIntroReveal);
    plate = mix(plate, ribbon.rgb, ribbon.a * reveal);
    vec4 letterA = introLetter(vUv, 0.0, uIntroTitleReveal.x);
    vec4 letterB = introLetter(vUv, 1.0, uIntroTitleReveal.y);
    plate = mix(plate, letterA.rgb, letterA.a);
    plate = mix(plate, letterB.rgb, letterB.a);
    // A restrained radial shutter follows the crash zoom. The frozen frame
    // returns to a single sharp beauty sample; typography is never blurred.
    vec4 actor = texture2D(tComicActors, vUv);
    if (uIntroBlur > .0001) {
      actor = vec4(0.0);
      for (int i = 0; i < 9; i++) {
        float offset = float(i) / 8.0 - .5;
        vec2 q = vUv + (vUv - uIntroCenter) * offset * uIntroBlur;
        actor += texture2D(tComicActors, clamp(q, vec2(.001), vec2(.999))) / 9.0;
      }
    }
    float alpha = clamp(actor.a, 0.0, 1.0);
    vec3 beauty = linearToSRGB(acesFilm(actor.rgb / max(.001, alpha) * 1.04));
    float shadow = texture2D(tComicActors, vUv - vec2(5.0, -7.0) * texel).a;
    plate = mix(plate, vec3(.055, .035, .10), shadow * (1.0 - alpha) * .22);
    float keyline = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .78539816;
      keyline = max(keyline, texture2D(tComicActors, vUv + vec2(cos(a), sin(a)) * 1.7 * texel).a);
    }
    plate = mix(plate, vec3(1.0, .974, .91), max(0.0, keyline - alpha) * .8);
    vec3 intro = mix(plate, beauty, alpha);
    float sweep = smoothstep(-.045, .045, uPursuerIntro * 1.6 - (vUv.x * .9 + (1.0 - vUv.y) * .35));
    color = mix(color, intro, sweep);
  }
  vec3 refinedSource = readPrintSource(uv);
  // Round 3: only the replacement face's own pixels (its alpha mark in the scene pass), never
  // a floor or wall that sits inside the guard rectangle at the face's depth.
  float refinedPixel = refinedFace * refinedMark * (1.0 - smoothstep(.005, .018, refinedSource.b - refinedSource.r));
  color = mix(color, linearToSRGB(refinedSource), refinedPixel);
  // Grade in display space: dark backdrop and peripheral vignette sit strictly BEHIND the 3D
  // giant hand, Nannan's blue suit, and Nannan's face so they pop out cleanly in pseudo-3D.
  vec2 rageRadius = (vUv - vec2(.5)) * 2.0;
  float peripheral = smoothstep(.28, 1.32, length(rageRadius));
  vec3 rageLight = mix(vec3(.16, .20, .31), vec3(1.0, 1.0, 1.0), actorForeground);
  color *= mix(vec3(1.0), rageLight, rageActive);
  color *= 1.0 - peripheral * uRageVignette * (1.0 - actorForeground);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

// 移动端半分辨率光影预通道 1（w/2 × h/2，RGBA8）：计算 SSAO + 平行穿窗丁达尔 + HDR Bloom，
// 降低 75% 片元算力并借助硬件双线性放大消除采样颗粒感，完整保留全部场景光影层次。
const HALF_LIGHT_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
uniform float uSsaoStrength;
uniform float uBloomStrength;
uniform float uVolumetricStrength;
uniform vec2 uSunScreenDir;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float linearizeDepth(float depth) {
  float ndc = depth * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
}

float viewDistance(vec2 uv) {
  return linearizeDepth(texture2D(tDepth, uv).x);
}

vec3 extractHdrBloomSample(vec2 pUv) {
  vec3 c = texture2D(tScene, clamp(pUv, vec2(0.002), vec2(0.998))).rgb;
  float br = max(c.r, max(c.g, c.b));
  float knee = smoothstep(0.68, 1.50, br);
  float cap = min(1.0, 4.2 / max(br, 0.01));
  return c * (knee * cap);
}

void main() {
  vec2 texel = 1.0 / uResolution;
  float rawDepth = texture2D(tDepth, vUv).x;
  float isGeo = step(rawDepth, 0.9996);
  float centerDist = linearizeDepth(rawDepth);
  float rnd = hash12(floor(gl_FragCoord.xy));

  // 1) Half-res 4-tap rotated SSAO
  float ao = 0.0;
  if (isGeo > 0.5 && uSsaoStrength > 0.001 && centerDist <= 42.0) {
    float rot = rnd * 6.2831853;
    float radiusPx = clamp(24.0 / max(centerDist, 1.6), 2.2, 20.0);
    float occ = 0.0;
    for (int i = 0; i < 4; i++) {
      float ang = rot + float(i) * 1.5707963;
      vec2 dir = vec2(cos(ang), sin(ang));
      float ringScale = (i < 2) ? 0.48 : 1.0;
      vec2 sUv = vUv + dir * (radiusPx * ringScale) * texel;
      if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;
      float diff = centerDist - viewDistance(sUv);
      occ += smoothstep(0.02, 0.11, diff) * (1.0 - smoothstep(0.55, 1.75, diff));
    }
    float distFade = 1.0 - smoothstep(42.0 * 0.58, 42.0, centerDist);
    ao = clamp((occ * 2.0 / 8.0) * 1.45, 0.0, 0.85) * distFade;
  }

  // 2) Half-res 3-tap Window Tyndall shafts
  vec3 lightAdd = vec3(0.0);
  if (uVolumetricStrength > 0.001 && isGeo > 0.5 && centerDist <= 64.0) {
    float dirLen = length(uSunScreenDir);
    if (dirLen >= 1e-4) {
      vec2 stepDir = uSunScreenDir / dirLen;
      vec2 maxSpan = stepDir * vec2(uResolution.y / max(uResolution.x, 1.0), 1.0) * 0.36;
      float accum = 0.0;
      float normW = 0.0;
      for (int i = 0; i < 3; i++) {
        float fi = (float(i) + 0.22 + rnd * 0.68) * (1.0 / 3.0);
        vec2 sUv = vUv + maxSpan * fi;
        float w = exp(-fi * 2.45) * (1.0 - fi);
        normW += w;
        if (sUv.x < 0.004 || sUv.x > 0.996 || sUv.y < 0.004 || sUv.y > 0.996) continue;
        float sDepth = texture2D(tDepth, sUv).x;
        if (sDepth >= 0.9995) {
          accum += w * (0.80 + 0.20 * sUv.y);
        }
      }
      float shaft = accum / max(normW, 1e-4);
      if (shaft > 0.002) {
        float indoorWeight = 1.0 - smoothstep(52.0, 92.0, centerDist);
        lightAdd += vec3(1.0, 0.95, 0.84) * (shaft * indoorWeight * uVolumetricStrength * 0.16);
      }
    }
  }

  // 3) Half-res 5-tap HDR Bloom
  if (uBloomStrength > 0.001) {
    float r1 = 3.2;
    float r2 = 6.6;
    float rot = rnd * 6.2831853;
    vec2 d = vec2(cos(rot), sin(rot)) * texel;
    vec2 dOrtho = vec2(-d.y, d.x);
    vec3 bloom = extractHdrBloomSample(vUv) * 0.24
               + extractHdrBloomSample(vUv + d * r1) * 0.22
               + extractHdrBloomSample(vUv - d * r1) * 0.22
               + extractHdrBloomSample(vUv + dOrtho * r2) * 0.16
               + extractHdrBloomSample(vUv - dOrtho * r2) * 0.16;
    lightAdd += bloom * (uBloomStrength * 0.60);
  }

  vec3 packed = lightAdd / (vec3(1.0) + max(lightAdd, vec3(0.0)));
  gl_FragColor = vec4(packed, clamp(ao, 0.0, 1.0));
}
`;

// 移动端半分辨率 SSR 地面反射预通道（w/2 × h/2，RGBA8）：非地面像素 2 指令早退，
// 地面像素执行 4 步光线追踪 + 解析割线精修，双线性放大让倒影更丝滑且提速 4 倍。
const HALF_SSR_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform mat4 uViewProjection;
uniform mat4 uInverseViewProjection;
uniform vec3 uCameraWorldPos;
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
uniform float uSsrStrength;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float linearizeDepth(float depth) {
  float ndc = depth * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - ndc * (uFar - uNear));
}

vec3 reconstructWorldPos(vec2 pUv, float rawDepth) {
  vec4 clip = vec4(pUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
  vec4 world = uInverseViewProjection * clip;
  return world.xyz / max(abs(world.w), 1e-6);
}

void main() {
  if (uSsrStrength <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float rawDepth = texture2D(tDepth, vUv).x;
  float isGeo = step(rawDepth, 0.9996);
  float sceneAlpha = texture2D(tScene, vUv).a;
  float floorMask = (1.0 - smoothstep(0.05, 0.09, abs(sceneAlpha - ${ARCH_FLOOR_MARK.toFixed(3)}))) * isGeo;
  if (floorMask < 0.12) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float centerDist = linearizeDepth(rawDepth);
  if (centerDist > 36.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 P = reconstructWorldPos(vUv, rawDepth);
  float ahead = max(0.0, dot(P - uCurveOrigin, uCurveForward) - uCurveStart);
  vec3 N = normalize(vec3(
    -2.0 * uCurveCurvature * ahead * uCurveForward.x,
    1.0,
    -2.0 * uCurveCurvature * ahead * uCurveForward.z
  ));
  vec3 V = normalize(uCameraWorldPos - P);
  vec3 R = reflect(-V, N);
  if (R.y <= 0.015) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float ndv = clamp(dot(V, N), 0.0, 1.0);
  float fresnel = 0.16 + 0.66 * pow(1.0 - ndv, 3.4);
  float rnd = hash12(floor(gl_FragCoord.xy));
  float jitter = (rnd - 0.5) * 0.14;

  float prevT = 0.12;
  float prevPen = -0.25;
  vec2 prevUv = vUv;
  float hitT = -1.0;
  vec2 hitUv = vec2(0.0);
  float maxRayLen = 12.6;

  for (int stepIdx = 0; stepIdx < 4; stepIdx++) {
    float fi = clamp((float(stepIdx) + 0.5 + jitter) * 0.25, 0.02, 1.0);
    float t = 0.16 + fi * fi * maxRayLen;
    vec4 clip = uViewProjection * vec4(P + R * t, 1.0);
    if (clip.w <= 0.08) break;
    vec2 pUv = clip.xy / clip.w * 0.5 + 0.5;
    if (pUv.x < 0.01 || pUv.x > 0.99 || pUv.y < 0.01 || pUv.y > 0.99) break;
    float sDepth = texture2D(tDepth, pUv).x;
    float pen = -1.0;
    if (sDepth < 0.9996) {
      float sDist = linearizeDepth(sDepth);
      pen = clip.w - sDist;
      if (pen > 0.015 && pen < (0.36 + t * 0.16)) {
        float hitFrac = clamp((0.015 - prevPen) / max(pen - prevPen, 1e-4), 0.0, 1.0);
        hitT = mix(prevT, t, hitFrac);
        hitUv = mix(prevUv, pUv, hitFrac);
        break;
      }
    }
    prevT = t;
    prevPen = pen;
    prevUv = pUv;
  }

  if (hitT < 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 refl = texture2D(tScene, hitUv).rgb;
  float maxC = max(refl.r, max(refl.g, refl.b));
  if (maxC > 4.0) refl *= 4.0 / maxC;
  float borderFade = smoothstep(0.01, 0.10, hitUv.x) * smoothstep(0.99, 0.90, hitUv.x)
                   * smoothstep(0.01, 0.09, hitUv.y) * smoothstep(0.99, 0.86, hitUv.y);
  float rayFade = 1.0 - smoothstep(9.2, maxRayLen, hitT);
  float distFade = 1.0 - smoothstep(36.0 * 0.62, 36.0, centerDist);
  float weight = clamp(fresnel * borderFade * rayFade * distFade * uSsrStrength, 0.0, 0.62);
  vec3 packed = refl / (vec3(1.0) + max(refl, vec3(0.0)));
  gl_FragColor = vec4(packed, weight);
}
`;

export class ScreenprintPipeline {
  readonly settings: ScreenprintSettings = {
    enabled: true,
    ...PROFILE_VALUES.run,
  };

  private readonly targetScene = new Scene();
  private readonly targetCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly halfLightScene = new Scene();
  private readonly halfLightMaterial: ShaderMaterial;
  private readonly halfSsrScene = new Scene();
  private readonly halfSsrMaterial: ShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private halfLightTarget: WebGLRenderTarget | null = null;
  private halfSsrTarget: WebGLRenderTarget | null = null;
  private selectFastMode = false;
  private comicActorTarget: WebGLRenderTarget | null = null;
  private readonly comicActors: Object3D[] = [];
  private comicActorsActive = false;
  private readonly comicClearColor = new Color();
  private readonly comicShadowNormal = new Vector3();
  private width = 0;
  private height = 0;
  private readonly resolution = new Vector2();
  private readonly faceReadability = new FaceReadability();
  private readonly faceGuards = [new Vector4(), new Vector4(), new Vector4()];
  private readonly faceDepths = [new Vector4(), new Vector4(), new Vector4()];
  /** 每个脸槽的震惊脸权重（shock-face-decal.ts 写在 root.userData.shockFaceWeight）。 */
  private readonly faceShock = [0, 0, 0];
  private cameraMotion = 0;
  private comicLineCss = 3;
  private posterLineCss = 3.5;
  private motionCapCss = 48;
  private motionShutterScale = 1;
  private hasCameraHistory = false;
  private readonly previousViewProjection = new Matrix4();
  private readonly viewProjection = new Matrix4();
  private readonly sunWorldDir = new Vector3(0.58, 0.76, -0.30).normalize();
  private readonly tmpSunView = new Vector3();
  /** Shot-1 freeze ? comic panel sliding down into shot 2. */
  readonly panelSlide: PanelSlide;

  constructor(private readonly renderer: WebGLRenderer) {
    this.panelSlide = new PanelSlide(renderer);
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tComicActors: { value: COMIC_DECOR_PLACEHOLDER },
        uComicActorsOnly: { value: 0 },
        uResolution: { value: new Vector2(1, 1) },
        uNear: { value: 0.06 },
        uFar: { value: 520 },
        uExposure: { value: this.settings.exposure },
        uSaturation: { value: this.settings.saturation },
        uContrast: { value: this.settings.contrast },
        uHalftone: { value: this.settings.halftone },
        uDotCell: { value: this.settings.dotCell },
        uInk: { value: this.settings.ink },
        uGrain: { value: this.settings.grain },
        uMisregistration: { value: this.settings.misregistration },
        uVignette: { value: this.settings.vignette },
        uRageDim: { value: 0 },
        uRageVignette: { value: 0 },
        uPaperWarmth: { value: this.settings.paperWarmth },
        uNeutralTint: { value: this.settings.neutralTint },
        uWarp: { value: 0 },
        uDofStrength: { value: 0 },
        uFocusSharp: { value: this.settings.focusSharp },
        uFocusFalloff: { value: this.settings.focusFalloff },
        uBlurPixels: { value: this.settings.blurPixels },
        uFocusDistance: { value: this.settings.focusDistance },
        uStyle2D: { value: this.settings.style2d },
        uTime: { value: 0 },
        uFaceGuards: { value: this.faceGuards },
        uFaceDepths: { value: this.faceDepths },
      uFaceShock: { value: this.faceShock },
        uPreviousViewProjection: { value: new Matrix4() },
        uViewProjection: { value: new Matrix4() },
        uInverseViewProjection: { value: new Matrix4() },
        uCameraWorldPos: { value: new Vector3() },
        uCurveOrigin: curveUniforms.origin,
        uCurveForward: curveUniforms.forward,
        uCurveCurvature: curveUniforms.curvature,
        uCurveStart: curveUniforms.start,
        uSsrStrength: { value: 0.72 },
        uSsaoStrength: { value: 0.78 },
        uBloomStrength: { value: 1.02 },
        uVolumetricStrength: { value: 0.68 },
        uSunScreenDir: { value: new Vector2(0.88, 0.42) },
        uArchRealistic: { value: 1.0 },
        uMobileOpt: { value: 0.0 },
        tHalfLight: { value: COMIC_DECOR_PLACEHOLDER },
        tHalfSsr: { value: COMIC_DECOR_PLACEHOLDER },
        uHalfLightingOn: { value: 0.0 },
        uHalfSsrOn: { value: 0.0 },
        uCameraMotion: { value: 0 },
        uFlashColor: { value: new Color(0, 0, 0) },
        uFlashCenter: { value: new Vector2(1.2, 0.5) },
        uFlashStrength: { value: 0 },
        uFlashRadius: { value: 1 },
        uFlashAmbient: { value: 0 },
        uComic: { value: 0 },
        uComicDepth: { value: 4 },
        uComicFloor: { value: 0 },
        uComicCenter: { value: new Vector2(0.5, 0.55) },
        uComicLine: { value: 3 },
        uComicDecor: { value: COMIC_DECOR_PLACEHOLDER },
        uComicDecorOn: { value: 0 },
        uComicDecorOverscan: { value: 1 },
        uComicRayA: { value: new Color(1, 0.82, 0.25) },
        uComicRayB: { value: new Color(1, 0.48, 0.1) },
        uComicDots: { value: new Color(0.88, 0.13, 0.54) },
        uComicShadow: { value: new Color(0.1, 0.05, 0.35) },
        uComicTime: { value: 0 },
        uPursuerIntro: { value: 0 },
        tIntroPlate: { value: COMIC_DECOR_PLACEHOLDER },
        tIntroRibbon: { value: COMIC_DECOR_PLACEHOLDER },
        tIntroTitle: { value: COMIC_DECOR_PLACEHOLDER },
        uIntroTitleReveal: { value: new Vector2() },
        uIntroReveal: { value: 0 },
        uIntroBlur: { value: 0 },
        uIntroCenter: { value: new Vector2(.34, .57) },
        uLens: { value: 0 },
        uLensCenter: { value: new Vector2(0.5, 0.5) },
        uMotionCap: { value: 48 },
        uMotionShutter: { value: 1 },
        uPoster: { value: 0 },
        uPosterHit: { value: 0 },
        uPosterTime: { value: 0 },
        uPosterCenter: { value: new Vector2(0.4, 0.6) },
        uPosterLine: { value: 4 },
      },
    });

    const quadGeo = new PlaneGeometry(2, 2);
    const quad = new Mesh(quadGeo, this.material);
    quad.frustumCulled = false;
    this.targetScene.add(quad);

    this.halfLightMaterial = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: HALF_LIGHT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uResolution: { value: new Vector2(1, 1) },
        uNear: { value: 0.06 },
        uFar: { value: 520 },
        uSsaoStrength: { value: 0.78 },
        uBloomStrength: { value: 1.02 },
        uVolumetricStrength: { value: 0.68 },
        uSunScreenDir: { value: new Vector2(0.88, 0.42) },
      },
    });
    const halfLightQuad = new Mesh(quadGeo, this.halfLightMaterial);
    halfLightQuad.frustumCulled = false;
    this.halfLightScene.add(halfLightQuad);

    this.halfSsrMaterial = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: HALF_SSR_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uNear: { value: 0.06 },
        uFar: { value: 520 },
        uViewProjection: { value: new Matrix4() },
        uInverseViewProjection: { value: new Matrix4() },
        uCameraWorldPos: { value: new Vector3() },
        uCurveOrigin: curveUniforms.origin,
        uCurveForward: curveUniforms.forward,
        uCurveCurvature: curveUniforms.curvature,
        uCurveStart: curveUniforms.start,
        uSsrStrength: { value: 0.72 },
      },
    });
    const halfSsrQuad = new Mesh(quadGeo, this.halfSsrMaterial);
    halfSsrQuad.frustumCulled = false;
    this.halfSsrScene.add(halfSsrQuad);
  }

  /** 选角页背景被漫画圆框遮挡且无抛光地面倒影，移动端可跳过 SSR 与丁达尔预通道以大幅提帧。 */
  setSelectFastMode(active: boolean): void {
    this.selectFastMode = active;
  }

  applyProfile(profile: ScreenprintProfile): void {
    Object.assign(this.settings, PROFILE_VALUES[profile]);
  }

  setRageMood(dim: number, vignette: number): void {
    this.material.uniforms.uRageDim.value = Math.max(0, Math.min(1, dim));
    this.material.uniforms.uRageVignette.value = Math.max(0, Math.min(1, vignette));
  }

  /** 0 = lit 3D print, 1 = fully unified flat poster after the pose freeze. */
  setStyle2D(value: number): void {
    this.settings.style2d = Math.min(1, Math.max(0, value));
  }

  /** 动态配置航天基地次世代后处理光影参数（SSR 地面反射 / SSAO 暗角 / 平行穿窗丁达尔 / HDR Bloom / 移动端精简内核）。 */
  setSpaceCityLighting(params: {
    ssrStrength: number;
    ssaoStrength: number;
    bloomStrength: number;
    volumetricStrength?: number;
    archRealistic: number;
    mobileOpt?: boolean;
  }): void {
    const u = this.material.uniforms;
    u.uSsrStrength.value = params.ssrStrength;
    u.uSsaoStrength.value = params.ssaoStrength;
    u.uBloomStrength.value = params.bloomStrength;
    if (params.volumetricStrength !== undefined) {
      u.uVolumetricStrength.value = params.volumetricStrength;
    }
    u.uArchRealistic.value = params.archRealistic;
    u.uMobileOpt.value = params.mobileOpt ? 1.0 : 0.0;
  }

  /** 同步世界空间平行太阳光方向，用于计算屏幕空间真实穿窗平行丁达尔散射方向。 */
  setSunDirection(worldDir: Vector3): void {
    this.sunWorldDir.copy(worldDir);
  }

  /**
   * Coloured light spill (linear RGB) centred at `center` in screen UV, with
   * a Gaussian `radius` in screen heights and a room-wide `ambient` share.
   * Strength 0 disables it; every profile starts dark.
   */
  setFlash(color: Color | null, strength: number, center?: Vector2, radius = 1, ambient = 0): void {
    const uniforms = this.material.uniforms;
    uniforms.uFlashStrength.value = color ? Math.max(0, strength) : 0;
    if (!color || strength <= 0) return;
    uniforms.uFlashColor.value.copy(color);
    if (center) uniforms.uFlashCenter.value.copy(center);
    uniforms.uFlashRadius.value = radius;
    uniforms.uFlashAmbient.value = ambient;
  }

  /**
   * 2026-11-01 opening comic panel. `amount` 0 disables it. `depth` (view
   * distance, m) splits the actors / near set from the burst backdrop;
   * `floor` also sends the floor plane to the backdrop; `center` (screen UV)
   * is where the burst and focus lines converge; `line` the outer ink width
   * in CSS px; `decor` an RGBA overlay drawn only on backdrop pixels.
   */
  setComic(amount: number, panel?: ComicPanel): void {
    const uniforms = this.material.uniforms;
    uniforms.uComic.value = Math.min(1, Math.max(0, amount));
    if (!panel || amount <= 0) return;
    uniforms.uComicDepth.value = panel.depth;
    uniforms.uComicFloor.value = panel.floor ? 1 : 0;
    uniforms.uComicCenter.value.copy(panel.center);
    this.comicLineCss = panel.line;
    uniforms.uComicDecor.value = panel.decor ?? COMIC_DECOR_PLACEHOLDER;
    uniforms.uComicDecorOn.value = panel.decor ? 1 : 0;
    const overscan = panel.decor?.userData.comicDecorOverscan;
    uniforms.uComicDecorOverscan.value = typeof overscan === 'number' ? Math.max(1, overscan) : 1;
    uniforms.uComicRayA.value.copy(panel.rayA);
    uniforms.uComicRayB.value.copy(panel.rayB);
    uniforms.uComicDots.value.copy(panel.dots);
    uniforms.uComicShadow.value.copy(panel.shadow);
    uniforms.uComicTime.value = panel.time;
  }

  /**
   * 2026-11-12 shot-1 freeze: red/black screen-print poster over the frozen
   * frame (needs `setComicActors` for the cut-outs). `amount` 0 disables it;
   * `hit` 0…1 the negative impact frame; `time` (s since the hit) boils the
   * focus lines that converge on `center` (screen UV); `line` = contour (CSS px).
   */
  setPoster(amount: number, hit = 0, time = 0, center?: Vector2, line = 3.5): void {
    const u = this.material.uniforms;
    u.uPoster.value = Math.min(1, Math.max(0, amount));
    u.uPosterHit.value = Math.min(1, Math.max(0, hit));
    u.uPosterTime.value = time;
    if (center) u.uPosterCenter.value.copy(center);
    this.posterLineCss = line;
  }

  posterState(): { amount: number; hit: number; time: number; center: number[] } {
    const u = this.material.uniforms;
    return { amount: u.uPoster.value, hit: u.uPosterHit.value, time: u.uPosterTime.value, center: u.uPosterCenter.value.toArray() };
  }

  setPursuerIntro(amount: number, plate?: Texture, ribbon?: Texture, reveal = 0, blur = 0, title?: Texture, titleA = 0, titleB = 0): void {
    const u = this.material.uniforms;
    u.uPursuerIntro.value = Math.max(0, Math.min(1, amount));
    if (plate) u.tIntroPlate.value = plate;
    if (ribbon) u.tIntroRibbon.value = ribbon;
    if (title) u.tIntroTitle.value = title;
    u.uIntroTitleReveal.value.set(titleA, titleB);
    u.uIntroReveal.value = reveal;
    u.uIntroBlur.value = Math.max(0, blur);
  }

  pursuerIntroState(): { amount: number; reveal: number; blur: number; title: number[] } {
    const u = this.material.uniforms;
    return { amount: u.uPursuerIntro.value, reveal: u.uIntroReveal.value, blur: u.uIntroBlur.value, title: u.uIntroTitleReveal.value.toArray() };
  }

  /** Three-shot foreground identities. Empty roots keep the original shot-1
   * depth split; this never tags scene geometry or changes source materials. */
  setComicActors(roots: readonly Object3D[]): void {
    this.comicActors.length = 0;
    for (const root of roots) {
      if (!this.comicActors.includes(root)) this.comicActors.push(root);
    }
    if (!this.comicActors.length) {
      this.comicActorsActive = false;
      this.material.uniforms.uComicActorsOnly.value = 0;
    }
  }

  /** Inspection aid for the actor-only compositing pass. */
  comicActorState(): { active: boolean; roots: number; width: number; height: number } {
    return {
      active: this.comicActorsActive,
      roots: this.comicActors.length,
      width: this.comicActorTarget?.width ?? 0,
      height: this.comicActorTarget?.height ?? 0,
    };
  }

  /**
   * 2026-11-01 bubble lens for the shot-2 crash zoom: 0 = off; `strength`
   * (0..0.6) magnifies the centre by 1 / (1 - strength) and pulls the rim in.
   * `center` is in screen UV.
   */
  setLens(strength: number, center?: Vector2): void {
    const uniforms = this.material.uniforms;
    uniforms.uLens.value = Math.min(0.7, Math.max(0, strength));
    if (center) uniforms.uLensCenter.value.copy(center);
  }

  /** Camera-motion trail cap in CSS px and shutter multiplier. Defaults restore
   * the ordinary lens after an accented push/pull; stationary velocity stays zero. */
  setMotionCap(cssPixels = 48, shutterScale = 1): void {
    this.motionCapCss = Math.max(4, cssPixels);
    this.motionShutterScale = Math.min(3, Math.max(0.25, shutterScale));
  }

  /** Only directed fast camera moves opt in. Hard cuts reset the history. */
  setCameraMotion(value: number, resetHistory = false): void {
    this.cameraMotion = Math.min(1, Math.max(0, value));
    if (resetHistory) this.hasCameraHistory = false;
  }

  /** Focus pull for the character close-up. Pass null to disable DOF. */
  setFocus(distance: number | null, sharp = 0.85, falloff = 1.65): void {
    if (distance == null) {
      this.settings.dofStrength = 0;
      return;
    }
    this.settings.dofStrength = 1;
    this.settings.focusDistance = distance;
    this.settings.focusSharp = sharp;
    this.settings.focusFalloff = falloff;
  }

  /** Clear at the start of every frame, before supplying the visible actors. */
  clearFaceProtection(): void {
    for (let slot = 0; slot < this.faceGuards.length; slot += 1) {
      this.faceGuards[slot].set(0, 0, 0, 0);
      this.faceDepths[slot].set(0, 0, 0, 0);
      this.faceShock[slot] = 0;
    }
  }

  /** Protect readable faces only; every other surface keeps the current style. */
  protectFace(root: Object3D, camera: Camera, slot = 0, options?: FaceGuardOptions): void {
    if (slot < 0 || slot >= this.faceGuards.length) return;
    this.faceReadability.project(
      root, camera, Math.max(1, this.renderer.domElement.clientHeight),
      this.faceGuards[slot], this.faceDepths[slot], options,
    );
    const shock = root.userData.shockFaceWeight;
    this.faceShock[slot] = typeof shock === 'number' ? Math.min(1, Math.max(0, shock)) : 0;
  }

  /** Inspection aid; not called from the frame loop. */
  faceProtectionState(): number[][] {
    return this.faceGuards.map((bounds, index) => [...bounds.toArray(), this.faceDepths[index].z]);
  }

  render(scene: Scene, camera: Camera, time: number): void {
    this.comicActorsActive = false;
    this.material.uniforms.uComicActorsOnly.value = 0;
    const size = this.renderer.getDrawingBufferSize(this.resolution);
    const width = Math.max(2, Math.floor(size.x));
    const height = Math.max(2, Math.floor(size.y));
    this.ensureTarget(width, height);

    if (!this.settings.enabled || !this.target) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    camera.updateMatrixWorld();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    // Replacement face (`REFINED_FACE_MARK`) and giant rage hand (`RAGE_HAND_MARK`) mark their
    // own pixels in this pass only; every other render writes alpha = 1.
    refinedFaceAlpha.value = REFINED_FACE_MARK;
    rageHandAlpha.value = RAGE_HAND_MARK;
    try {
      this.renderer.render(scene, camera);
    } finally {
      refinedFaceAlpha.value = 1;
      rageHandAlpha.value = 1;
    }
    this.renderer.setRenderTarget(null);

    const uniformsNow = this.material.uniforms;
    if ((uniformsNow.uComic.value > 0.001 || uniformsNow.uPursuerIntro.value > .001 || uniformsNow.uPoster.value > .001) && this.comicActors.length) {
      this.renderComicActors(scene, camera, width, height);
      this.comicActorsActive = true;
    }

    const perspective = camera as Camera & { near: number; far: number };
    const uniforms = this.material.uniforms;
    uniforms.tScene.value = this.target.texture;
    uniforms.tDepth.value = this.target.depthTexture;
    uniforms.tComicActors.value = this.comicActorTarget?.texture ?? COMIC_DECOR_PLACEHOLDER;
    uniforms.uComicActorsOnly.value = this.comicActorsActive ? 1 : 0;
    uniforms.uResolution.value.set(width, height);
    uniforms.uNear.value = perspective.near;
    uniforms.uFar.value = perspective.far;
    uniforms.uExposure.value = this.settings.exposure;
    uniforms.uSaturation.value = this.settings.saturation;
    uniforms.uContrast.value = this.settings.contrast;
    uniforms.uHalftone.value = this.settings.halftone;
    uniforms.uDotCell.value = this.settings.dotCell;
    uniforms.uInk.value = this.settings.ink;
    uniforms.uGrain.value = this.settings.grain;
    uniforms.uMisregistration.value = this.settings.misregistration;
    uniforms.uVignette.value = this.settings.vignette;
    uniforms.uPaperWarmth.value = this.settings.paperWarmth;
    uniforms.uNeutralTint.value = this.settings.neutralTint;
    uniforms.uDofStrength.value = this.settings.dofStrength;
    uniforms.uFocusSharp.value = this.settings.focusSharp;
    uniforms.uFocusFalloff.value = this.settings.focusFalloff;
    uniforms.uBlurPixels.value = this.settings.blurPixels;
    uniforms.uFocusDistance.value = this.settings.focusDistance;
    uniforms.uStyle2D.value = this.settings.style2d;
    uniforms.uTime.value = time;
    // Outer comic ink and the motion-blur cap in CSS px → drawing-buffer px (DPR aware).
    const cssToBuffer = height / Math.max(1, this.renderer.domElement.clientHeight || height);
    uniforms.uComicLine.value = this.comicLineCss * cssToBuffer;
    uniforms.uPosterLine.value = this.posterLineCss * cssToBuffer;
    uniforms.uMotionCap.value = this.motionCapCss * cssToBuffer;
    uniforms.uMotionShutter.value = this.motionShutterScale;
    uniforms.uCameraMotion.value = this.hasCameraHistory ? this.cameraMotion : 0;
    uniforms.uPreviousViewProjection.value.copy(this.previousViewProjection);
    uniforms.uViewProjection.value.copy(this.viewProjection);
    uniforms.uInverseViewProjection.value.copy(this.viewProjection).invert();
    camera.getWorldPosition(uniforms.uCameraWorldPos.value);
    this.tmpSunView.copy(this.sunWorldDir).transformDirection(camera.matrixWorldInverse);
    uniforms.uSunScreenDir.value.set(this.tmpSunView.x, this.tmpSunView.y);

    // 移动端半分辨率光影预通道：将最耗带宽的 SSAO / 丁达尔 / Bloom 与 SSR 降为 1/4 像素渲染，
    // 完整保留全部场景光影与地面倒影，大幅降低 Adreno/Apple 移动 GPU 填充率与寄存器压力。
    const useHalfLighting =
      uniforms.uMobileOpt.value > 0.5 && this.halfLightTarget != null && this.halfSsrTarget != null;
    if (useHalfLighting) {
      const hlu = this.halfLightMaterial.uniforms;
      hlu.tScene.value = this.target.texture;
      hlu.tDepth.value = this.target.depthTexture;
      hlu.uResolution.value.set(width, height);
      hlu.uNear.value = perspective.near;
      hlu.uFar.value = perspective.far;
      hlu.uSsaoStrength.value = uniforms.uSsaoStrength.value;
      hlu.uBloomStrength.value = uniforms.uBloomStrength.value;
      hlu.uVolumetricStrength.value = this.selectFastMode ? 0 : uniforms.uVolumetricStrength.value;
      hlu.uSunScreenDir.value.copy(uniforms.uSunScreenDir.value);
      this.renderer.setRenderTarget(this.halfLightTarget);
      this.renderer.render(this.halfLightScene, this.targetCamera);

      const runHalfSsr = !this.selectFastMode && uniforms.uSsrStrength.value > 0.001;
      if (runHalfSsr) {
        const hsu = this.halfSsrMaterial.uniforms;
        hsu.tScene.value = this.target.texture;
        hsu.tDepth.value = this.target.depthTexture;
        hsu.uNear.value = perspective.near;
        hsu.uFar.value = perspective.far;
        hsu.uViewProjection.value.copy(this.viewProjection);
        hsu.uInverseViewProjection.value.copy(uniforms.uInverseViewProjection.value);
        hsu.uCameraWorldPos.value.copy(uniforms.uCameraWorldPos.value);
        hsu.uSsrStrength.value = uniforms.uSsrStrength.value;
        this.renderer.setRenderTarget(this.halfSsrTarget);
        this.renderer.render(this.halfSsrScene, this.targetCamera);
      }

      uniforms.tHalfLight.value = this.halfLightTarget!.texture;
      uniforms.tHalfSsr.value = runHalfSsr ? this.halfSsrTarget!.texture : COMIC_DECOR_PLACEHOLDER;
      uniforms.uHalfLightingOn.value = 1.0;
      uniforms.uHalfSsrOn.value = runHalfSsr ? 1.0 : 0.0;
    } else {
      uniforms.uHalfLightingOn.value = 0.0;
      uniforms.uHalfSsrOn.value = 0.0;
    }

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.targetScene, this.targetCamera);
    this.panelSlide.afterComposite(this.targetScene, this.targetCamera, width, height, cssToBuffer);
    this.previousViewProjection.copy(this.viewProjection);
    this.hasCameraHistory = true;
  }

  /** Query against the just-rendered world depth, preserving the final image. */
  probeSceneDepth(probe: () => void): void {
    const previous=this.renderer.getRenderTarget();
    const autoClear=this.renderer.autoClear;
    try {
      this.renderer.setRenderTarget(this.settings.enabled ? this.target : null);
      this.renderer.autoClear=false;
      probe();
    } finally {
      this.renderer.setRenderTarget(previous);
      this.renderer.autoClear=autoClear;
    }
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    this.halfLightTarget?.dispose();
    this.halfLightTarget = null;
    this.halfSsrTarget?.dispose();
    this.halfSsrTarget = null;
    this.comicActorTarget?.dispose();
    this.comicActorTarget = null;
    this.comicActors.length = 0;
    this.material.dispose();
    this.halfLightMaterial.dispose();
    this.halfSsrMaterial.dispose();
    this.targetScene.traverse((object) => {
      if (object instanceof Mesh) object.geometry.dispose();
    });
  }

  /**
   * Boot warm-up: compile every program `scene` (plus `extras`, rendered
   * later into this scene) can draw, against the same render-target state
   * the real frames use: the scene renders into `target`, so its programs
   * are the linear, untone-mapped variants. Then force each program's
   * first-use link check and uniform fetch, so no frame pays for it later
   * (v0.15 opening probe, SwiftShader: 2.5 s of first-use compile between
   * the run tap and the window cut).
   */
  async warm(scene: Scene, camera: Camera, extras: readonly Object3D[] = []): Promise<void> {
    const size = this.renderer.getDrawingBufferSize(this.resolution);
    this.ensureTarget(Math.max(2, Math.floor(size.x)), Math.max(2, Math.floor(size.y)));
    const previous = this.renderer.getRenderTarget();
    const jobs: Promise<unknown>[] = [];
    this.renderer.setRenderTarget(this.settings.enabled ? this.target : null);
    jobs.push(this.renderer.compileAsync(scene, camera));
    for (const extra of extras) jobs.push(this.renderer.compileAsync(extra, camera, scene));
    this.renderer.setRenderTarget(null);
    jobs.push(this.renderer.compileAsync(this.targetScene, this.targetCamera));
    if (this.halfLightTarget) {
      this.renderer.setRenderTarget(this.halfLightTarget);
      jobs.push(this.renderer.compileAsync(this.halfLightScene, this.targetCamera));
    }
    if (this.halfSsrTarget) {
      this.renderer.setRenderTarget(this.halfSsrTarget);
      jobs.push(this.renderer.compileAsync(this.halfSsrScene, this.targetCamera));
    }
    this.renderer.setRenderTarget(previous);
    await Promise.all(jobs);
    for (const program of this.renderer.info.programs ?? []) {
      program.getUniforms();
      program.getAttributes();
    }
  }

  private ensureTarget(width: number, height: number): void {
    if (this.target && width === this.width && height === this.height) return;
    this.target?.dispose();
    this.halfLightTarget?.dispose();
    this.halfSsrTarget?.dispose();
    this.comicActorTarget?.dispose();
    this.comicActorTarget = null;
    this.width = width;
    this.height = height;
    const supportsHalfFloat =
      this.renderer.capabilities.isWebGL2
        ? this.renderer.extensions.has('EXT_color_buffer_float') ||
          this.renderer.extensions.has('EXT_color_buffer_half_float')
        : this.renderer.extensions.has('EXT_color_buffer_half_float');
    const target = new WebGLRenderTarget(width, height, {
      type: supportsHalfFloat ? HalfFloatType : UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    target.texture.generateMipmaps = false;
    target.depthTexture = new DepthTexture(width, height);
    this.target = target;

    const halfW = Math.max(2, Math.floor(width * 0.5));
    const halfH = Math.max(2, Math.floor(height * 0.5));
    this.halfLightTarget = new WebGLRenderTarget(halfW, halfH, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.halfLightTarget.texture.generateMipmaps = false;
    this.halfSsrTarget = new WebGLRenderTarget(halfW, halfH, {
      format: RGBAFormat,
      type: UnsignedByteType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.halfSsrTarget.texture.generateMipmaps = false;
  }

  /** Render the same posed, curved and alpha-tested actor materials, with
   * all non-actor drawables excluded. Lights and environment lighting stay.
   * The alpha channel is the identity mask, not a depth-distance heuristic. */
  private renderComicActors(scene: Scene, camera: Camera, width: number, height: number): void {
    if (!this.comicActorTarget || this.comicActorTarget.width !== width || this.comicActorTarget.height !== height) {
      this.comicActorTarget?.dispose();
      this.comicActorTarget = new WebGLRenderTarget(width, height, {
        format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter,
        depthBuffer: true, stencilBuffer: false,
      });
      this.comicActorTarget.texture.generateMipmaps = false;
    }
    const actors = new Set<Object3D>();
    for (const root of this.comicActors) root.traverse(object => actors.add(object));
    const hidden: Object3D[] = [];
    const previousBackground = scene.background;
    const previousTarget = this.renderer.getRenderTarget();
    const clearAlpha = this.renderer.getClearAlpha();
    this.renderer.getClearColor(this.comicClearColor);
    const shadowAutoUpdate = this.renderer.shadowMap.autoUpdate;
    const shadowNeedsUpdate = this.renderer.shadowMap.needsUpdate;
    try {
      // Hide drawables individually, preserving ancestors and all lighting.
      // Original camera layers still exclude native hidden animation drivers.
      scene.traverse(object => {
        const drawable = object as Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
        if (!object.visible || !(drawable.isMesh || drawable.isLine || drawable.isPoints || drawable.isSprite)) return;
        const mesh = object as Mesh;
        let shadow = /shadow/i.test(object.name);
        if (drawable.isMesh && /^(Circle|Plane)Geometry$/.test(mesh.geometry.type)) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          this.comicShadowNormal.set(0, 0, 1).transformDirection(mesh.matrixWorld);
          shadow ||= Math.abs(this.comicShadowNormal.y) > 0.98
            && materials.every(material => material.transparent && !material.depthWrite);
        }
        if (!actors.has(object) || shadow) {
          hidden.push(object);
          object.visible = false;
        }
      });
      scene.background = null;
      // Do not replace the main scene's shadow maps with a map of the
      // temporary actor-only visibility set.
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = false;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(this.comicActorTarget);
      this.renderer.clear(true, true, true);
      this.renderer.render(scene, camera);
    } finally {
      for (const object of hidden) object.visible = true;
      scene.background = previousBackground;
      this.renderer.shadowMap.autoUpdate = shadowAutoUpdate;
      this.renderer.shadowMap.needsUpdate = shadowNeedsUpdate;
      this.renderer.setClearColor(this.comicClearColor, clearAlpha);
      this.renderer.setRenderTarget(previousTarget);
    }
  }
}

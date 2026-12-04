import {
  AdditiveBlending,
  AnimationClip,
  AnimationMixer,
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LoopOnce,
  MathUtils,
  Matrix4,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Blending,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SAFE_LAYOUT, type SafeQuality, type SafeVisual } from '../config/safe-obstacles';
import samples from '../config/safe-colliders.json';
import { applyCurvedWorld, curveUniforms, getCurvedDepthMaterial } from './curved-world';

const ASSETS = { safeSmall: 'safe-small', safeLarge: 'safe-large' } as const;
const templates = new Map<SafeVisual, { model: Group; opening: AnimationClip }>();

export async function preloadSafeObstacles(): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all((Object.keys(ASSETS) as SafeVisual[]).map(async visual => {
    const { scene, animations } = await loader.loadAsync(`./assets/obstacles/${ASSETS[visual]}.glb`);
    const opening = animations.find(clip => clip.name === 'Open');
    if (!opening || !scene.getObjectByName('DoorHinge')) throw new Error(`Missing opening animation in ${ASSETS[visual]}`);
    const materials = new Set<Material>();
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      object.frustumCulled = false;
      object.castShadow = true;
      object.receiveShadow = true;
      object.customDepthMaterial = getCurvedDepthMaterial();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const material of materials) applyCurvedWorld(material);
    templates.set(visual, { model: scene, opening });
  }));
}

export function safeObstacleTemplates(): Group[] {
  return [...templates.values()].map(template => template.model);
}

const CURVE_GLSL = /* glsl */ `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveStart;
uniform float uCurveCurvature;
vec4 bendWorld(vec4 world) {
  float d = max(0.0, dot(world.xyz - uCurveOrigin, uCurveForward) - uCurveStart);
  world.y -= d * d * uCurveCurvature;
  return world;
}
`;

const QUALITY_GLSL = /* glsl */ `
uniform float uQuality;
// 与盒子一致：发光口为干净的白色，向外逸散少量对应品质颜色（克制无光污染）。
void qualityPalette(float phase, float x, float y, out vec3 pureWhite, out vec3 accent, out vec3 deep) {
  pureWhite = vec3(1.0, 0.996, 0.985);
  if (uQuality < 0.5) {
    // 紫色品质
    accent = vec3(0.70, 0.28, 1.0);
    deep = vec3(0.46, 0.12, 0.88);
  } else if (uQuality < 1.5) {
    // 金色品质
    accent = vec3(1.0, 0.72, 0.12);
    deep = vec3(0.95, 0.48, 0.05);
  } else {
    // 红色品质（带极克制的红金层次）
    float shimmer = 0.5 + 0.5 * sin(phase + 3.6 * x - 2.2 * y);
    accent = mix(vec3(1.0, 0.20, 0.22), vec3(1.0, 0.38, 0.26), shimmer * 0.22);
    deep = vec3(0.86, 0.08, 0.14);
  }
}
`;

const SAFE_APERTURE_VERTEX = /* glsl */ `
uniform mat4 uWorldToSafe;
uniform mat4 uWorldToDoor;
varying vec3 vSafePos;
varying vec3 vDoorPos;
`;

const SAFE_APERTURE_FRAGMENT = /* glsl */ `
uniform mat4 uWorldToSafe;
uniform mat4 uWorldToDoor;
uniform vec3 uCabMin;
uniform vec3 uCabMax;
uniform vec3 uDoorMin;
uniform vec3 uDoorMax;
uniform vec3 uMouth;
uniform vec2 uMouthHalf;
uniform vec3 uMouthDoor;
varying vec3 vSafePos;
varying vec3 vDoorPos;

bool segmentHitsBox(vec3 a, vec3 b, vec3 bMin, vec3 bMax, out float hitDist) {
  hitDist = 0.0;
  if (all(greaterThanEqual(b, bMin)) && all(lessThanEqual(b, bMax))) return true;
  vec3 d = b - a;
  vec3 invD = (step(vec3(0.0), d) * 2.0 - 1.0) / max(abs(d), vec3(0.00001));
  vec3 t0 = (bMin - a) * invD;
  vec3 t1 = (bMax - a) * invD;
  vec3 lo = min(t0, t1);
  vec3 hi = max(t0, t1);
  float entry = max(max(lo.x, lo.y), lo.z);
  float leave = min(min(hi.x, hi.y), hi.z);
  if (leave < max(entry, 0.001) || entry >= 1.0) return false;
  hitDist = max(entry, 0.0);
  return true;
}

bool cabinetMasksView(vec3 p) {
  vec3 eye = (uWorldToSafe * vec4(cameraPosition, 1.0)).xyz;
  float hitT;
  if (!segmentHitsBox(eye, p, uCabMin, uCabMax, hitT)) return false;
  vec3 hit = eye + (p - eye) * hitT;
  // 只有从正面开口门洞进入箱体的视线才放行；撞到侧面/顶面/背面/门框金属外壳的一律遮罩。
  bool enteredDoorway = hit.z >= uCabMax.z - 0.035
    && abs(hit.x - uMouth.x) <= uMouthHalf.x
    && abs(hit.y - uMouth.y) <= uMouthHalf.y;
  return !enteredDoorway;
}

bool doorMasksView(vec3 pDoor) {
  vec3 eyeDoor = (uWorldToDoor * vec4(cameraPosition, 1.0)).xyz;
  float hitT;
  return segmentHitsBox(eyeDoor, pDoor, uDoorMin - vec3(0.018), uDoorMax + vec3(0.018), hitT);
}

bool doorCastsShadow(vec3 pDoor) {
  float hitT;
  return segmentHitsBox(uMouthDoor, pDoor, uDoorMin - vec3(0.012), uDoorMax + vec3(0.012), hitT);
}

float safeAperture(vec3 pSafe, vec3 pDoor) {
  if (cabinetMasksView(pSafe) || doorMasksView(pDoor) || doorCastsShadow(pDoor)) return 0.0;
  float frontMask = smoothstep(-0.16, 0.08, pSafe.z - uMouth.z);
  float floorMask = smoothstep(0.0, 0.10, pSafe.y);
  return frontMask * floorMask;
}
`;

/** 门洞内纯白发光口（贴合容器开口，与盒子口部白光同语汇，同样受打开箱门遮挡）。 */
const MOUTH_VERTEX = /* glsl */ `
${CURVE_GLSL}
${SAFE_APERTURE_VERTEX}
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vSafePos = (uWorldToSafe * world).xyz;
  vDoorPos = (uWorldToDoor * world).xyz;
  gl_Position = projectionMatrix * viewMatrix * bendWorld(world);
}
`;

const MOUTH_FRAGMENT = /* glsl */ `
${QUALITY_GLSL}
${SAFE_APERTURE_FRAGMENT}
uniform float uAge;
uniform float uStrength;
varying vec2 vUv;
void main() {
  if (doorMasksView(vDoorPos)) discard;
  vec2 p = vUv * 2.0 - 1.0;
  float edge = length(max(abs(p) - vec2(0.76, 0.78), 0.0)) - 0.18;
  float mask = 1.0 - smoothstep(-0.06, 0.03, edge);
  float rim = smoothstep(0.48, 0.98, max(abs(p.x), abs(p.y)));
  vec3 pureWhite, accent, deep;
  qualityPalette(uAge * 3.0, p.x, p.y, pureWhite, accent, deep);
  // 容器发光口保持干净白色，仅最外缘微染少量品质色。
  vec3 col = mix(pureWhite, accent, rim * 0.18);
  float a = mask * uStrength * 0.98;
  if (a < 0.005) discard;
  gl_FragColor = vec4(col * 1.25, a);
}
`;

/** 从纯白门洞向对侧（远离箱门的一侧）前方逸散的品质光柱。 */
const DOOR_BEAM_VERTEX = /* glsl */ `
${CURVE_GLSL}
${SAFE_APERTURE_VERTEX}
uniform float uOpenSide;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 beamPosition = position + vec3(position.y * 0.56 * uOpenSide, 0.0, position.y * 0.36);
  vec4 world = modelMatrix * vec4(beamPosition, 1.0);
  vSafePos = (uWorldToSafe * world).xyz;
  vDoorPos = (uWorldToDoor * world).xyz;
  gl_Position = projectionMatrix * viewMatrix * bendWorld(world);
}
`;

const DOOR_BEAM_FRAGMENT = /* glsl */ `
${QUALITY_GLSL}
${SAFE_APERTURE_FRAGMENT}
uniform float uAge;
uniform float uStrength;
uniform float uBurst;
uniform float uOpenSide;
varying vec2 vUv;

float beam(float x, float y, float slope, float width) {
  return 1.0 - smoothstep(0.0, width + y * 0.09, abs(x - slope * y));
}

void main() {
  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y;
  float phase = uAge * 3.4;
  float drift = 0.04 * sin(phase);
  float taper = pow(1.0 - y, 1.50);
  float sx = x - uOpenSide * (0.14 + y * 0.22);
  float core = (1.0 - smoothstep(0.0, 0.22 + y * 0.36, abs(sx))) * taper;
  float veil = (1.0 - smoothstep(0.0, 0.54 + y * 0.36, abs(sx))) * taper;
  float rays = beam(x, y, (-0.06 + drift) * uOpenSide, 0.045) * 0.28
             + beam(x, y, (0.20 - drift) * uOpenSide, 0.05) * 0.42
             + beam(x, y, (0.46 + drift) * uOpenSide, 0.06) * 0.50
             + beam(x, y, (0.72 - drift) * uOpenSide, 0.05) * 0.42
             + beam(x, y, (0.96 + drift) * uOpenSide, 0.05) * 0.32;
  float edge = smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.76, 1.0, abs(x)));
  float pulse = 0.94 + 0.06 * sin(phase);
  float strength = edge * pulse * uStrength * (0.64 + uBurst * 0.36);
  vec3 pureWhite, accent, deep;
  qualityPalette(phase, x, y, pureWhite, accent, deep);
  float alpha = clamp(strength * (veil * 0.44 + rays * taper * 0.56 + core * 0.54), 0.0, 0.84) * safeAperture(vSafePos, vDoorPos);
  if (alpha < 0.003) discard;
  // 近口部保持白色，越向对侧向外逸散越呈对应品质色。
  vec3 tint = mix(pureWhite, accent, smoothstep(0.10, 0.68, y) * 0.85);
  gl_FragColor = vec4(tint * (1.14 + 0.25 * uBurst), alpha);
}
`;

const BILLBOARD_VERTEX = /* glsl */ `
${CURVE_GLSL}
${SAFE_APERTURE_VERTEX}
uniform float uBillboard;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  if (uBillboard > 0.5) {
    world = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    world.xyz += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * size.x;
    world.xyz += vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y * size.y;
  }
  vSafePos = (uWorldToSafe * world).xyz;
  vDoorPos = (uWorldToDoor * world).xyz;
  gl_Position = projectionMatrix * viewMatrix * bendWorld(world);
}
`;

const BURST_FRAGMENT = /* glsl */ `
${QUALITY_GLSL}
${SAFE_APERTURE_FRAGMENT}
uniform float uAge;
uniform float uOpacity;
uniform float uKind;
varying vec2 vUv;

float hash(float p) { return fract(sin(p * 127.1 + 17.7) * 43758.5453); }

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  vec3 pureWhite, accent, deep;
  qualityPalette(uAge * 3.6, p.x, p.y, pureWhite, accent, deep);

  float a = 0.0;
  vec3 col = accent;
  float energy = 1.05;

  if (uKind < 0.5) {
    // 0: 柔和品质色外溢薄雾（与盒子 goldenMist 同语法，普通混合避免白底发灰）
    a = exp(-r * r * 2.5) * (1.0 - smoothstep(0.68, 1.0, r)) * 0.64;
    col = mix(pureWhite, accent, smoothstep(0.12, 0.58, r));
    energy = 1.04;
  } else if (uKind < 1.5) {
    // 1: 克制的条纹射线光环（口心纯白，外端轻染对应品质色，同盒子 TreasureStripeHalo）
    float angle = atan(p.y, p.x) + uAge * 0.14;
    float sector = (angle + 3.14159265) * 18.0 / 6.2831853;
    float id = mod(floor(sector), 18.0);
    float side = abs(fract(sector) - 0.5) * 2.0;
    float seed = hash(id);
    float longRay = step(0.5, mod(id + 36.0, 2.0));
    float pulse = 0.5 + 0.5 * sin(uAge * 2.4 + seed * 6.2831853);
    float outer = mix(0.66, 0.96, longRay) * (0.93 + 0.07 * pulse);
    float width = mix(0.36, 0.64, hash(id + 29.0));
    float stripe = 1.0 - smoothstep(width - 0.10, width, side);
    float body = smoothstep(0.10, 0.26, r) * (1.0 - smoothstep(outer - 0.26, outer, r));
    a = stripe * body * (0.58 + 0.12 * pulse);
    col = mix(pureWhite, accent, smoothstep(0.18, 0.66, r));
    energy = 1.10;
  } else if (uKind < 2.5) {
    // 2: 弹开瞬间克制的白色星芒闪光（外缘微带品质色）
    float angle = atan(p.y, p.x);
    float star = pow(0.5 + 0.5 * cos(angle * 8.0), 7.0) * pow(max(0.0, 1.0 - r), 1.6);
    float flareH = exp(-abs(p.y) * 46.0) * pow(max(0.0, 1.0 - abs(p.x)), 1.8);
    float core = exp(-r * r * 11.0);
    a = core + flareH * 0.48 + star * 0.52;
    col = mix(accent, pureWhite, clamp(core * 1.15 + 0.35, 0.0, 1.0));
    energy = 1.32;
  } else if (uKind < 3.5) {
    // 3: 轻盈外扩光环
    float outerRing = exp(-pow((r - 0.78) * 16.0, 2.0)) * 0.68;
    float innerRing = exp(-pow((r - 0.54) * 20.0, 2.0)) * 0.38;
    a = outerRing + innerRing;
    col = mix(accent, pureWhite, 0.45 + innerRing * 0.45);
    energy = 1.24;
  } else {
    // 4: 细长柔和的 3D 扇形逸散光束（根部白、外端染品质色）
    float across = pow(max(0.0, 1.0 - abs(p.x)), 1.85);
    float lengthFade = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.15);
    float shimmer = 0.86 + 0.14 * sin(vUv.y * 11.0 - uAge * 3.0);
    a = across * lengthFade * shimmer;
    col = mix(pureWhite, accent, smoothstep(0.10, 0.72, vUv.y));
    energy = 1.14;
  }

  a *= uOpacity * safeAperture(vSafePos, vDoorPos);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * energy, clamp(a, 0.0, 0.85));
}
`;

const SPARK_VERTEX = /* glsl */ `
${CURVE_GLSL}
${SAFE_APERTURE_VERTEX}
attribute vec4 aSeed;
uniform float uAge;
uniform float uViewport;
uniform float uOpenSide;
varying float vAlpha;
varying float vSeed;
void main() {
  float burst = step(aSeed.w, 0.5);
  float life = mix(1.4 + aSeed.z * 1.1, 0.72 + aSeed.z * 0.5, burst);
  float age = mix(mod(max(0.0, uAge) + aSeed.y * life, life), max(0.0, uAge), burst);
  float t = age / life;
  float angle = aSeed.x * 6.283185;
  float spread = mix(0.24 + aSeed.y * 0.28, (0.8 + aSeed.y * 1.55) * pow(age, 0.85), burst);
  vec3 p = vec3(
    cos(angle) * spread * mix(0.42, 0.62, burst) + uOpenSide * spread * mix(0.36, 0.82, burst),
    mix(age * (0.48 + aSeed.z * 0.72), (1.75 + aSeed.z * 2.1) * age - 1.6 * age * age, burst),
    mix(0.20 + abs(sin(angle)) * spread * 0.42, 0.24 + (0.65 + aSeed.y * 1.35) * age + abs(sin(angle)) * spread * 0.36, burst)
  );
  vec4 world = modelMatrix * vec4(p, 1.0);
  vSafePos = (uWorldToSafe * world).xyz;
  vDoorPos = (uWorldToDoor * world).xyz;
  vec4 view = viewMatrix * bendWorld(world);
  gl_Position = projectionMatrix * view;
  float size = mix(0.045 + aSeed.y * 0.045, 0.068 + aSeed.y * 0.065, burst);
  gl_PointSize = clamp(size * uViewport * projectionMatrix[1][1] * 0.5 / max(0.1, -view.z), 1.5, 38.0);
  vAlpha = (1.0 - smoothstep(0.54, 1.0, t)) * smoothstep(0.0, 0.08, t) * step(0.0, uAge);
  vAlpha *= step(t, 1.0) * (0.65 + 0.35 * sin(age * 14.0 + angle));
  vSeed = aSeed.x;
}
`;

const SPARK_FRAGMENT = /* glsl */ `
${QUALITY_GLSL}
${SAFE_APERTURE_FRAGMENT}
uniform float uAge;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r * r * 20.0);
  float star = exp(-min(abs(p.x), abs(p.y)) * 30.0) * pow(max(0.0, 1.0 - r), 2.0);
  float a = (core + star * 0.75) * vAlpha * 0.88 * safeAperture(vSafePos, vDoorPos);
  if (a < 0.008) discard;
  vec3 pureWhite, accent, deep;
  qualityPalette(uAge * 3.2 + vSeed * 6.0, p.x, p.y, pureWhite, accent, deep);
  vec3 col = mix(accent, pureWhite, clamp(core * 0.8 + 0.25, 0.0, 1.0));
  gl_FragColor = vec4(col * 1.48, a);
}
`;

const QUALITY_INDEX = { purple: 0, gold: 1, red: 2 } as const;

function baseCurveUniforms() {
  return {
    uCurveOrigin: curveUniforms.origin,
    uCurveForward: curveUniforms.forward,
    uCurveStart: curveUniforms.start,
    uCurveCurvature: curveUniforms.curvature,
  };
}

export class SafeObstacleVisual {
  readonly group = new Group();
  readonly model: Group;
  readonly glow: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly visibilityProxy: Matrix4;
  private readonly pose = new Group();
  private readonly doorHinge: Object3D;
  private readonly mouthLocalPos = new Vector3();
  private readonly mouthWorld = new Vector3();
  private readonly apertureUniforms: {
    uWorldToSafe: { value: Matrix4 };
    uWorldToDoor: { value: Matrix4 };
    uCabMin: { value: Vector3 };
    uCabMax: { value: Vector3 };
    uDoorMin: { value: Vector3 };
    uDoorMax: { value: Vector3 };
    uMouth: { value: Vector3 };
    uMouthHalf: { value: Vector2 };
    uMouthDoor: { value: Vector3 };
  };
  private readonly mouthCore: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly fxRoot = new Group();
  private readonly mist: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly stripeHalo: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly flash: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly ring: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly rays: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly particles: Points<BufferGeometry, ShaderMaterial>;
  private readonly viewport = new Vector2();
  private readonly fxScale: number;
  private readonly mixer: AnimationMixer;
  private readonly clip: AnimationClip;
  private lastTime = -1;

  constructor(visual: SafeVisual) {
    const template = templates.get(visual);
    if (!template) throw new Error(`Safe asset was not preloaded: ${visual}`);
    this.model = template.model.clone(true);
    this.clip = template.opening;
    this.mixer = new AnimationMixer(this.model);
    const action = this.mixer.clipAction(this.clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();

    const { cabinet, glow, glowWidth } = samples[visual];
    const { scale, yaw } = SAFE_LAYOUT[visual];
    this.fxScale = visual === 'safeLarge' ? 0.90 : 0.78;

    const pose = this.pose;
    pose.rotation.y = Math.PI + yaw;
    pose.scale.setScalar(scale);

    this.doorHinge = this.model.getObjectByName('DoorHinge')!;
    this.mixer.setTime(0);
    pose.updateWorldMatrix(true, true);
    const invHinge = new Matrix4().copy(this.doorHinge.matrixWorld).invert();
    const doorBox = new Box3();
    const corner = new Vector3();
    this.doorHinge.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox;
      if (!bb) return;
      for (let k = 0; k < 8; k++) {
        corner.set(
          k & 1 ? bb.max.x : bb.min.x,
          k & 2 ? bb.max.y : bb.min.y,
          k & 4 ? bb.max.z : bb.min.z,
        ).applyMatrix4(obj.matrixWorld).applyMatrix4(invHinge);
        doorBox.expandByPoint(corner);
      }
    });
    const openSide = this.doorHinge.position.x > 0 ? -1 : 1;
    this.mouthLocalPos.set(glow[0], glow[1], glow[2]);

    this.apertureUniforms = {
      uWorldToSafe: { value: new Matrix4() },
      uWorldToDoor: { value: new Matrix4() },
      uCabMin: { value: new Vector3(cabinet.x - cabinet.hx, cabinet.y - cabinet.hy, cabinet.z - cabinet.hz) },
      uCabMax: { value: new Vector3(cabinet.x + cabinet.hx, cabinet.y + cabinet.hy, cabinet.z + cabinet.hz) },
      uDoorMin: { value: doorBox.min.clone() },
      uDoorMax: { value: doorBox.max.clone() },
      uMouth: { value: new Vector3(glow[0], glow[1], glow[2]) },
      uMouthHalf: { value: new Vector2(glowWidth * 0.48, cabinet.hy * 0.78) },
      uMouthDoor: { value: new Vector3() },
    };
    const syncAperture = () => {
      this.pose.updateWorldMatrix(true, true);
      this.apertureUniforms.uWorldToSafe.value.copy(this.pose.matrixWorld).invert();
      this.apertureUniforms.uWorldToDoor.value.copy(this.doorHinge.matrixWorld).invert();
      this.mouthWorld.copy(this.mouthLocalPos).applyMatrix4(this.pose.matrixWorld);
      this.apertureUniforms.uMouthDoor.value.copy(this.mouthWorld).applyMatrix4(this.apertureUniforms.uWorldToDoor.value);
    };

    // 1. 容器发光口：纯白色开口核心，贴合保险箱门洞内部（同盒子白口），同步受门遮挡
    const mouthH = cabinet.hy * 1.56;
    const mouthW = glowWidth * 0.98;
    this.mouthCore = new Mesh(
      new PlaneGeometry(mouthW, mouthH),
      new ShaderMaterial({
        vertexShader: MOUTH_VERTEX,
        fragmentShader: MOUTH_FRAGMENT,
        uniforms: { ...baseCurveUniforms(), ...this.apertureUniforms, uAge: { value: 0 }, uStrength: { value: 0 }, uQuality: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: NormalBlending,
        toneMapped: false,
      }),
    );
    this.mouthCore.name = 'SafeWhiteMouthCore';
    this.mouthCore.position.set(glow[0], glow[1], glow[2] + 0.06);
    this.mouthCore.frustumCulled = false;
    this.mouthCore.renderOrder = 3;
    this.mouthCore.onBeforeRender = syncAperture;
    this.mouthCore.visible = false;

    // 2. 门内向对侧前方逸散的白→品质色光柱
    const height = cabinet.hy * 2 * 1.15 + 0.42;
    const geometry = new PlaneGeometry(glowWidth * 1.75, height).translate(0, height / 2, 0);
    const material = new ShaderMaterial({
      vertexShader: DOOR_BEAM_VERTEX,
      fragmentShader: DOOR_BEAM_FRAGMENT,
      uniforms: {
        ...baseCurveUniforms(),
        ...this.apertureUniforms,
        uAge: { value: 0 },
        uStrength: { value: 0 },
        uBurst: { value: 0 },
        uQuality: { value: 0 },
        uOpenSide: { value: openSide },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.glow = new Mesh(geometry, material);
    this.glow.name = 'SafeQualityGlow';
    this.glow.position.set(glow[0] + openSide * glowWidth * 0.12, glow[1], glow[2] + 0.04);
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 3;
    this.glow.onBeforeRender = syncAperture;
    pose.add(this.model, this.mouthCore, this.glow);
    this.group.add(pose);

    // 3. 向对侧放射的品质光效（箱体金属外壳 + 打开箱门双遮罩）
    this.fxRoot.name = 'SafeOpeningBurstFx';
    this.fxRoot.rotation.y = pose.rotation.y;
    const mouthLocal = new Vector3((glow[0] + openSide * glowWidth * 0.20) * scale, glow[1] * scale + 0.12, (glow[2] + 0.34) * scale);
    mouthLocal.applyAxisAngle(new Vector3(0, 1, 0), pose.rotation.y);
    this.fxRoot.position.copy(mouthLocal);
    this.fxRoot.visible = false;

    const makeBurstMat = (kind: number, billboard: boolean, blending: Blending = AdditiveBlending) => new ShaderMaterial({
      uniforms: {
        ...baseCurveUniforms(),
        ...this.apertureUniforms,
        uBillboard: { value: billboard ? 1 : 0 },
        uAge: { value: 0 },
        uOpacity: { value: 0 },
        uKind: { value: kind },
        uQuality: { value: 0 },
      },
      vertexShader: BILLBOARD_VERTEX,
      fragmentShader: BURST_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide,
      blending,
      toneMapped: false,
    });

    this.mist = new Mesh(new PlaneGeometry(1, 1), makeBurstMat(0, true, NormalBlending));
    this.mist.name = 'SafeQualityMist';
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 4;
    this.mist.onBeforeRender = syncAperture;
    this.fxRoot.add(this.mist);

    this.stripeHalo = new Mesh(new PlaneGeometry(1, 1), makeBurstMat(1, true, NormalBlending));
    this.stripeHalo.name = 'SafeStripeHalo';
    this.stripeHalo.frustumCulled = false;
    this.stripeHalo.renderOrder = 5;
    this.stripeHalo.onBeforeRender = syncAperture;
    this.fxRoot.add(this.stripeHalo);

    this.flash = new Mesh(new PlaneGeometry(1, 1), makeBurstMat(2, true, AdditiveBlending));
    this.flash.name = 'SafeOpeningFlash';
    this.flash.frustumCulled = false;
    this.flash.renderOrder = 5;
    this.flash.onBeforeRender = syncAperture;
    this.fxRoot.add(this.flash);

    this.ring = new Mesh(new PlaneGeometry(1, 1), makeBurstMat(3, false, AdditiveBlending));
    this.ring.name = 'SafeOpeningShockRing';
    this.ring.rotation.set(-0.32, openSide * 0.46, 0);
    this.ring.position.set(openSide * 0.16, 0.14, 0.20);
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 4;
    this.ring.onBeforeRender = syncAperture;
    this.fxRoot.add(this.ring);

    const rayPositions: number[] = [];
    const rayUvs: number[] = [];
    const rayCount = 12;
    for (let i = 0; i < rayCount; i++) {
      const u = i / (rayCount - 1);
      const a = openSide * (-0.04 + u * 1.24);
      const elev = 0.16 + ((i * 37) % 10) / 10 * 0.62;
      const len = (1.75 + (i % 3) * 0.55) * (0.82 + 0.36 * Math.sin(u * Math.PI));
      const w = 0.24 + (i % 2) * 0.10;
      const dirX = Math.sin(a) * Math.cos(elev);
      const dirY = Math.sin(elev) + 0.34;
      const dirZ = Math.cos(a) * Math.cos(elev) * 0.8 + 0.34;
      const d = new Vector3(dirX, dirY, dirZ).normalize();
      const side = new Vector3().crossVectors(d, new Vector3(0, 1, 0));
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      side.normalize();
      const rox = openSide * 0.08;
      const roy = 0;
      const roz = 0.06;
      const bx = side.x * 0.14;
      const by = side.y * 0.14;
      const bz = side.z * 0.14;
      const tx = rox + d.x * len;
      const ty = roy + d.y * len;
      const tz = roz + d.z * len;
      const sx = side.x * w;
      const sy = side.y * w;
      const sz = side.z * w;
      const verts = [
        [rox - bx, roy - by, roz - bz],
        [rox + bx, roy + by, roz + bz],
        [tx - sx, ty - sy, tz - sz],
        [tx + sx, ty + sy, tz + sz],
      ];
      const coords = [[0, 0], [1, 0], [0, 1], [1, 1]];
      for (const k of [0, 1, 2, 2, 1, 3]) {
        rayPositions.push(...verts[k]);
        rayUvs.push(...coords[k]);
      }
    }
    const rayGeo = new BufferGeometry();
    rayGeo.setAttribute('position', new Float32BufferAttribute(rayPositions, 3));
    rayGeo.setAttribute('uv', new Float32BufferAttribute(rayUvs, 2));
    this.rays = new Mesh(rayGeo, makeBurstMat(4, false, AdditiveBlending));
    this.rays.name = 'SafeOutwardFanBeams';
    this.rays.frustumCulled = false;
    this.rays.renderOrder = 4;
    this.rays.onBeforeRender = syncAperture;
    this.fxRoot.add(this.rays);

    const particleCount = 52;
    const seeds: number[] = [];
    for (let i = 0; i < particleCount; i++) {
      seeds.push((i * 0.618034) % 1, (i * 0.414214 + 0.13) % 1, (i * 0.732051 + 0.31) % 1, i < 30 ? 0 : 1);
    }
    const particleGeo = new BufferGeometry();
    particleGeo.setAttribute('position', new Float32BufferAttribute(new Float32Array(particleCount * 3), 3));
    particleGeo.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
    this.particles = new Points(particleGeo, new ShaderMaterial({
      uniforms: {
        ...baseCurveUniforms(),
        ...this.apertureUniforms,
        uAge: { value: -1 },
        uViewport: { value: 720 },
        uQuality: { value: 0 },
        uOpenSide: { value: openSide },
      },
      vertexShader: SPARK_VERTEX,
      fragmentShader: SPARK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
      toneMapped: false,
    }));
    this.particles.name = 'SafeBurstSparks';
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 5;
    this.particles.onBeforeRender = (renderer) => {
      syncAperture();
      this.particles.material.uniforms.uViewport.value = renderer.getDrawingBufferSize(this.viewport).y;
    };
    this.fxRoot.add(this.particles);
    this.group.add(this.fxRoot);

    this.visibilityProxy = new Matrix4().makeRotationY(pose.rotation.y);
    const probeCenter = new Vector3(cabinet.x * scale, 0.25, cabinet.z * scale)
      .applyMatrix4(this.visibilityProxy);
    this.visibilityProxy.scale(new Vector3(
      (2 * cabinet.hx * scale + 0.06) / 1.35, 1, (2 * cabinet.hz * scale + 0.10) / 0.96,
    )).setPosition(probeCenter);
    this.sample(-1, undefined, 0);
  }

  sample(elapsed: number, quality: SafeQuality | undefined, ahead: number): void {
    const time = MathUtils.clamp(elapsed, 0, this.clip.duration);
    if (time !== this.lastTime) {
      this.mixer.setTime(time);
      this.lastTime = time;
    }
    const burstAge = elapsed - 0.08;
    const fadeBehind = MathUtils.smoothstep(ahead, -1.3, -0.2);
    const openReveal = MathUtils.smoothstep(elapsed, 0.08, 0.34) * fadeBehind;
    const pop = burstAge > 0
      ? Math.exp(-Math.max(0, burstAge - 0.05) * 5.8) * Math.min(1, burstAge / 0.045) * fadeBehind
      : 0;
    const erupt = burstAge > 0 ? Math.min(1, burstAge / 0.18) : 0;

    const active = quality !== undefined && openReveal > 0.004;
    this.mouthCore.visible = active;
    this.glow.visible = active;
    this.fxRoot.visible = active;
    if (!active || quality === undefined) return;

    const qIdx = QUALITY_INDEX[quality];
    this.mouthCore.material.uniforms.uQuality.value = qIdx;
    this.mouthCore.material.uniforms.uAge.value = elapsed;
    this.mouthCore.material.uniforms.uStrength.value = openReveal;

    this.glow.material.uniforms.uQuality.value = qIdx;
    this.glow.material.uniforms.uAge.value = elapsed;
    this.glow.material.uniforms.uStrength.value = openReveal;
    this.glow.material.uniforms.uBurst.value = pop;

    const s = this.fxScale;
    this.mist.material.uniforms.uQuality.value = qIdx;
    this.mist.material.uniforms.uAge.value = elapsed;
    this.mist.material.uniforms.uOpacity.value = openReveal * (0.72 + pop * 0.24);
    this.mist.scale.setScalar((2.75 + pop * 0.55) * s);

    const haloScale = (0.52 + 0.48 * erupt) * (1 + pop * 0.22) * s;
    this.stripeHalo.material.uniforms.uQuality.value = qIdx;
    this.stripeHalo.material.uniforms.uAge.value = elapsed;
    this.stripeHalo.material.uniforms.uOpacity.value = openReveal * (0.86 + pop * 0.30);
    this.stripeHalo.scale.setScalar(3.45 * haloScale);

    this.flash.visible = burstAge > 0 && burstAge < 0.62;
    if (this.flash.visible) {
      this.flash.material.uniforms.uQuality.value = qIdx;
      this.flash.material.uniforms.uAge.value = burstAge;
      this.flash.material.uniforms.uOpacity.value = pop * 1.0;
      const fs = (1.85 + burstAge * 2.3) * s;
      this.flash.scale.set(fs * 1.1, fs, 1);
    }

    this.ring.visible = burstAge > 0 && burstAge < 0.56;
    if (this.ring.visible) {
      this.ring.material.uniforms.uQuality.value = qIdx;
      this.ring.material.uniforms.uAge.value = burstAge;
      this.ring.material.uniforms.uOpacity.value = Math.max(0, 1 - burstAge / 0.56) * fadeBehind * 0.66;
      this.ring.scale.setScalar((0.72 + burstAge * 3.3) * s);
    }

    this.rays.material.uniforms.uQuality.value = qIdx;
    this.rays.material.uniforms.uAge.value = elapsed;
    this.rays.material.uniforms.uOpacity.value = openReveal * (0.64 + pop * 0.38);
    const rayS = (0.62 + 0.46 * erupt) * (1 + pop * 0.20) * s;
    this.rays.scale.set(rayS, rayS, rayS);

    this.particles.material.uniforms.uQuality.value = qIdx;
    this.particles.material.uniforms.uAge.value = burstAge;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.mouthCore.geometry.dispose();
    this.mouthCore.material.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    for (const mesh of [this.mist, this.stripeHalo, this.flash, this.ring, this.rays, this.particles]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

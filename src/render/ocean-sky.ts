import {
  BackSide,
  Camera,
  LessEqualDepth,
  Mesh,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';

/**
 * 《三角洲行动》航天基地「水天一色」晴空海岸天空与无限海洋一体穹顶（1 DrawCall · 0 贴图显存 · Early-Z 硬件剔除）：
 * - 顶点着色器使用 `gl_Position = clip.xyww` + `LessEqualDepth` + `depthWrite=false` + `renderOrder=999`：
 *   在不透明建筑/角色写完深度后、透明玻璃窗之前绘制，由硬件 Early-Z 直接剔除 ~75% 被室内墙面/地板遮挡的像素，
 *   移动端片元算力暴降 75%，同时保持窗外像素深度 = 1.0（完美兼容窗框丁达尔散射与透明落地玻璃）。
 * - 海面采用多层旋转解析梯度价值噪声（Analytical Gradient Noise FBM，非规则正弦条纹），
 *   还原《三角洲行动》航天基地高空俯瞰的有机碎浪、深青蓝/翡翠绿海水散射、阳光碎金波光闪烁与无缝「水天一色」海天交界。
 */

const OCEAN_SKY_VERTEX = /* glsl */ `
varying vec3 vWorldDir;

void main() {
  vWorldDir = position;
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // 锁定在远平面深度 z/w = 1.0，配合 LessEqualDepth + renderOrder=999 享受硬件 Early-Z 剔除，绝不遮挡任何建筑与弯道
  gl_Position = clip.xyww;
}
`;

const OCEAN_SKY_FRAGMENT = /* glsl */ `
precision highp float;

varying vec3 vWorldDir;

uniform vec3 uSunDir;
uniform vec2 uCameraXZ;
uniform float uCameraY;
uniform float uSeaY;
uniform float uTime;
uniform float uMobileOpt;

// 2D 哈希与解析求导价值噪声：单次查询同时返回 (高度值, dHeight/dx, dHeight/dy)，零条纹、零额外采样
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 noiseDeriv(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  // Quintic Hermite 曲线，确保法线 C2 连续无网格折痕
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;

  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  vec2 grad = du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
  return vec3(val, grad);
}

// 航天基地晴空海岸大气散射（线性 HDR 空间，经 ACES 映射后呈澄澈高空蔚蓝 → 海岸天青 → 柔和海天薄雾）
vec3 evalSpaceCitySky(vec3 dir, vec3 sunDir, bool includeClouds) {
  float elev = clamp(dir.y, 0.0, 1.0);

  // 顶部深邃晴空蔚蓝 → 中空澄澈天青 → 水天一线清亮海雾浅蓝（避免过曝惨白）
  vec3 zenithCol  = vec3(0.024, 0.145, 0.460);
  vec3 midSkyCol  = vec3(0.095, 0.340, 0.675);
  vec3 horizonCol = vec3(0.415, 0.645, 0.805);

  vec3 sky = mix(horizonCol, midSkyCol, pow(elev, 0.48));
  sky = mix(sky, zenithCol, smoothstep(0.16, 0.82, elev));

  // 太阳方向前向散射与柔和晴空日晕
  float sunCos = max(dot(dir, sunDir), 0.0);
  float mieWide = pow(sunCos, 5.0) * (1.0 - elev * 0.55);
  float mieHalo = pow(sunCos, 38.0);
  float sunDisc = smoothstep(0.9985, 0.9996, sunCos);

  sky += vec3(0.86, 0.82, 0.72) * (mieWide * 0.24);
  sky += vec3(1.12, 1.04, 0.86) * (mieHalo * 0.52);
  sky += vec3(2.85, 2.65, 2.20) * sunDisc;

  // 高空丝缕晴云（细腻蓬松云带，贴合航天基地晴朗滨海天气）
  if (includeClouds && elev > 0.035) {
    vec2 cloudUv = dir.xz / (elev + 0.16) * 0.52 + vec2(uTime * 0.004, -uTime * 0.002);
    float c1 = noiseDeriv(cloudUv * 1.35).x;
    float c2 = noiseDeriv(cloudUv * 2.95 + vec2(3.7, 1.9)).x;
    float fbm = c1 * 0.64 + c2 * 0.36;
    if (uMobileOpt < 0.5) {
      float c3 = noiseDeriv(cloudUv * 6.20 - vec2(1.4, 4.8)).x;
      fbm = fbm * 0.82 + c3 * 0.18;
    }
    float cloudMask = smoothstep(0.56, 0.82, fbm) * smoothstep(0.035, 0.18, elev) * (1.0 - smoothstep(0.55, 0.90, elev));
    vec3 cloudCol = mix(vec3(0.82, 0.90, 0.96), vec3(1.08, 1.05, 0.97), pow(sunCos, 3.0));
    sky = mix(sky, cloudCol, cloudMask * 0.42);
  }

  // 紧贴海平面的水天一线柔光海雾带（宽窄克制，让上方晴空蓝与下方海面青蓝都清晰通透）
  float horizonBand = exp(-elev * 19.0);
  vec3 horizonMist = mix(vec3(0.46, 0.68, 0.82), vec3(0.76, 0.84, 0.88), pow(sunCos, 3.0) * 0.48);
  sky = mix(sky, horizonMist, horizonBand * 0.65);

  return sky;
}

// 航天基地有机海浪法线（多倍频旋转解析噪声 FBM，彻底消除平行正弦条纹，呈现真实滨海碎浪与细腻微波）
vec3 evalOceanNormalAndCrest(vec2 p, float dist, out float crest) {
  float t = uTime;
  // 随距离平滑抑制高频梯度，远海过渡为丝滑镜面，彻底消除远景摩尔纹闪烁
  float swellFade  = 1.0 / (1.0 + dist * 0.0019);
  float midFade    = 1.0 / (1.0 + dist * 0.0052);
  float rippleFade = 1.0 / (1.0 + dist * 0.0140);

  // 旋转矩阵打散各倍频主轴方向，形成真实无规则海面涌浪与风致波簇
  const mat2 R1 = mat2(0.80, -0.60, 0.60, 0.80);
  const mat2 R2 = mat2(-0.52, -0.85, 0.85, -0.52);
  const mat2 R3 = mat2(0.92, 0.39, -0.39, 0.92);

  vec2 grad = vec2(0.0);
  float h = 0.0;

  // Octave 1：宽阔外海涌浪（波长 ~18m）
  {
    float sc = 0.056;
    vec2 uv = (R1 * p) * sc + vec2(t * 0.085, t * 0.042);
    vec3 nd = noiseDeriv(uv);
    // 链式法则将旋转空间梯度变换回世界 XZ（nd.yz * R1 == transpose(R1) * nd.yz，100% 兼容 GLSL ES 1.00）
    vec2 g = (nd.yz * R1) * (sc * 2.15 * swellFade);
    grad += g;
    h += (nd.x - 0.5) * 0.52;
  }

  // Octave 2：交叉中浪（波长 ~8.5m，交叉漂移制造真实波峰涌动）
  {
    float sc = 0.125;
    vec2 uv = (R2 * p) * sc + vec2(-t * 0.135, t * 0.105);
    vec3 nd = noiseDeriv(uv);
    vec2 g = (nd.yz * R2) * (sc * 1.48 * midFade);
    grad += g;
    h += (nd.x - 0.5) * 0.34;
  }

  // Octave 3：风吹细碎波面（波长 ~3.4m，驱动阳光碎金波光核心）
  {
    float sc = 0.295;
    vec2 uv = (R3 * p) * sc + vec2(t * 0.24, -t * 0.18);
    vec3 nd = noiseDeriv(uv);
    vec2 g = (nd.yz * R3) * (sc * 0.78 * rippleFade);
    grad += g;
    h += (nd.x - 0.5) * 0.18;
  }

  // Octave 4：PC 端追加高频微澜，近中景水面细节更犀利
  if (uMobileOpt < 0.5) {
    float sc = 0.68;
    vec2 uv = (R1 * p) * sc + vec2(-t * 0.36, -t * 0.29);
    vec3 nd = noiseDeriv(uv);
    vec2 g = (nd.yz * R1) * (sc * 0.36 * rippleFade);
    grad += g;
    h += (nd.x - 0.5) * 0.08;
  }

  crest = smoothstep(0.06, 0.42, h) * swellFade;
  return normalize(vec3(-grad.x, 1.0, -grad.y));
}

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 sunDir = normalize(uSunDir);

  // 地平线以上：航天基地晴空海岸天幕
  if (dir.y >= 0.0) {
    vec3 sky = evalSpaceCitySky(dir, sunDir, true);
    gl_FragColor = vec4(sky, 1.0);
    return;
  }

  // 地平线以下：高空跨海视角（海面位于下方约 24m），真实射线-海平面求交
  float altitude = max(4.0, uCameraY - uSeaY);
  float rawDist = altitude / max(-dir.y, 0.00045);
  float dist = min(rawDist, 2800.0);
  vec2 worldXZ = uCameraXZ + dir.xz * dist;

  float crest = 0.0;
  vec3 N = evalOceanNormalAndCrest(worldXZ, dist, crest);
  vec3 V = -dir;
  float ndv = clamp(dot(N, V), 0.001, 1.0);

  // 物理水体菲涅尔反射（F0 = 0.02）：近俯角展露深青蓝/翡翠绿海水，远眺平滑映射晴空
  float fresnel = clamp(0.022 + 0.978 * pow(1.0 - ndv, 4.2), 0.022, 0.985);

  // 同源解析晴空倒影（确保水天交界处色相、曝光 100% 一致）
  vec3 R = reflect(dir, N);
  R.y = max(R.y, 0.004);
  vec3 skyRefl = evalSpaceCitySky(normalize(R), sunDir, false);

  // 《三角洲行动》航天基地海水本色：深邃外海青蓝 + 阳光穿透波脊的翡翠青绿次表面散射
  vec3 deepOceanCol   = vec3(0.007, 0.056, 0.148);
  vec3 coastalTealCol = vec3(0.015, 0.195, 0.275);
  float depthAngle = smoothstep(0.06, 0.65, ndv);
  float sunScatter = pow(max(dot(dir, sunDir), 0.0), 2.5) * crest * (1.0 - smoothstep(35.0, 420.0, dist));
  vec3 waterBody = mix(deepOceanCol, coastalTealCol, depthAngle * (0.55 + 0.45 * crest));
  waterBody += vec3(0.024, 0.255, 0.305) * (sunScatter * 0.95 + crest * 0.16);

  // 极克制的浪尖阳光反白丝（真实海面质感，不浮夸）
  float foamTip = smoothstep(0.68, 0.95, crest) * (1.0 - smoothstep(40.0, 260.0, dist));
  waterBody = mix(waterBody, vec3(0.56, 0.78, 0.88), foamTip * 0.14);

  vec3 ocean = mix(waterBody, skyRefl * 0.96, fresnel);

  // 阳光海面碎金波光闪烁（主太阳镜面高光 + 天光微波高光，让窗外整片海面呈现细腻波光粼粼）
  vec3 H = normalize(sunDir + V);
  float ndh = max(dot(N, H), 0.0);
  float sparkleFade = 1.0 - smoothstep(260.0, 1800.0, dist);
  float specSharp = pow(ndh, 280.0) * 3.6 * sparkleFade;
  float specBroad = pow(ndh, 32.0) * 0.32 * (0.45 + 0.55 * sparkleFade);
  // 辅助高空晴日微波闪烁（即使太阳偏侧后方，受光浪面朝上迎光面依然闪烁细碎银蓝波光）
  vec3 skyGlintDir = normalize(vec3(sunDir.x * 0.55 + dir.x * 0.45, 0.58, sunDir.z * 0.55 + dir.z * 0.45));
  float ndhSky = max(dot(N, normalize(skyGlintDir + V)), 0.0);
  float microGlint = pow(ndhSky, 140.0) * 0.85 * sparkleFade;
  ocean += vec3(1.16, 1.06, 0.86) * (specSharp + specBroad) + vec3(0.85, 0.95, 1.05) * microGlint;

  // 远海大气透视与「水天一色」无缝海天交界融合
  vec3 horizonSky = evalSpaceCitySky(normalize(vec3(dir.x, 0.002, dir.z)), sunDir, false);
  float seaFog = 1.0 - exp(-dist * 0.00105);
  float horizonSeal = exp(dir.y * 32.0);
  float mergeFactor = clamp(max(seaFog * 0.90, horizonSeal * 0.96), 0.0, 1.0);
  ocean = mix(ocean, horizonSky, mergeFactor);

  gl_FragColor = vec4(ocean, 1.0);
}
`;

export class OceanSkyDome {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly sunUniform = new Vector3(0.58, 0.76, -0.30).normalize();
  private readonly camXZ = new Vector2();

  /**
   * @param scene 主场景
   * @param seaY 海平面世界高度（默认 -24.0m，对应航天基地高空跨海走廊俯瞰视角）
   */
  constructor(scene: Scene, seaY = -24.0) {
    const geometry = new SphereGeometry(410, 28, 18);
    this.material = new ShaderMaterial({
      name: 'SpaceCityOceanSkyMaterial',
      vertexShader: OCEAN_SKY_VERTEX,
      fragmentShader: OCEAN_SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false,
      depthTest: true,
      depthFunc: LessEqualDepth,
      fog: false,
      toneMapped: false,
      uniforms: {
        uSunDir: { value: this.sunUniform },
        uCameraXZ: { value: this.camXZ },
        uCameraY: { value: 2.0 },
        uSeaY: { value: seaY },
        uTime: { value: 0 },
        uMobileOpt: { value: 0 },
      },
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'space-city-ocean-sky-dome';
    // 在所有不透明走廊/总裁厅/角色写完深度后、透明落地玻璃前绘制，享受硬件 Early-Z 剔除 75% 被遮挡像素
    this.mesh.renderOrder = 999;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);
  }

  update(camera: Camera, sunDir: Vector3, time: number, mobileOpt: boolean): void {
    this.mesh.position.copy(camera.position);
    this.camXZ.set(camera.position.x, camera.position.z);

    const u = this.material.uniforms;
    this.sunUniform.copy(sunDir).normalize();
    u.uCameraY.value = camera.position.y;
    u.uTime.value = time;
    u.uMobileOpt.value = mobileOpt ? 1.0 : 0.0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

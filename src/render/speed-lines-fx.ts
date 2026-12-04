/**
 * 金玫瑰加速阶段屏幕边缘黑白漫画集中线（Radial Manga Speed Lines）。
 *
 * 与 GadgetScreenFx 同源的全屏正交后置叠层，在丝网印之后绘制：
 * - 仅在使用道具“金玫瑰”期间激活，平时巡航与普通高速不出现；
 * - 以跑道消失点为放射中心，仅在屏幕左右边缘向内收敛生成黑白锐利集中线，中央跑道视野完全无遮挡；
 * - 奇偶相邻针线呈反相“相间长短缓动”（平滑呼吸式伸长与回缩交替），兼具漫画张力与灵动节奏；
 * - 强度接近 0 或处于 reduce-motion 时跳过渲染零开销，暂停时时间冻结。
 */
import {
  Mesh,
  NormalBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';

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
uniform vec2 uRes;
uniform float uTime;
uniform float uIntensity;

float hash1(float p) {
  return fract(sin(p * 127.1 + 31.7) * 43758.5453123);
}

// 计算单层径向漫画针线遮罩（返回 [针线权重, 墨黑/纯白切换]）
// 相邻扇区通过奇偶反相 (parity = mod(id, 2.0) * PI) 实现连续平滑的“相间长短缓动”。
vec2 speedLayer(
  float ang,
  float distPx,
  float reachMetric,
  float sectors,
  float startLong,
  float startShort,
  float densityThreshold,
  float minHalfPx,
  float maxHalfPx,
  float time,
  float freq,
  float seedOffset
) {
  float sectorCoord = (ang + 3.14159265) * sectors / 6.2831853;
  float id = mod(floor(sectorCoord), sectors);
  float local = abs(fract(sectorCoord) - 0.5);
  float angleDelta = local * (6.2831853 / sectors);
  float pxFromRay = angleDelta * distPx;

  float r1 = hash1(id + seedOffset);
  float r2 = hash1(id * 1.73 + seedOffset + 19.3);
  if (r1 > densityThreshold) return vec2(0.0);

  // 相邻奇偶针线反相（相差 PI），叠加少量个体微相位差，形成明显的“一长一短交替缓动”
  float parity = mod(id, 2.0) * 3.14159265;
  float individualOffset = (r2 - 0.5) * 0.85;
  float phase = time * freq + parity + individualOffset;
  // 非对称弹性正弦波 + 三次 Hermite 缓动（伸出干脆、回缩柔顺）
  float rawWave = 0.5 + 0.5 * sin(phase + 0.24 * sin(phase));
  float easeLong = rawWave * rawWave * (3.0 - 2.0 * rawWave);

  // 个别主刺额外带一点峰顶延伸，增强漫画长短错落感
  float heroBonus = step(0.76, r2) * 0.045 * easeLong;
  float startT = mix(startShort, startLong, easeLong) - heroBonus;
  float reachT = clamp((reachMetric - startT) / max(0.05, 1.08 - startT), 0.0, 1.0);
  if (reachT <= 0.0) return vec2(0.0);

  // 伸长时针线根部同步略微加粗、提亮；回缩变短时随之收细
  float widthRand = mix(0.74, 1.28, fract(r1 * 7.13)) * mix(0.72, 1.24, easeLong);
  float halfPx = mix(minHalfPx, maxHalfPx, pow(reachT, 1.22)) * widthRand;
  float tipFade = smoothstep(0.0, 0.20, reachT);
  float pulseAlong = 0.90 + 0.10 * sin(reachT * 6.0 - time * (freq * 1.5) + parity);
  float needle = (1.0 - smoothstep(max(0.0, halfPx - 0.85), halfPx + 0.85, pxFromRay))
    * tipFade
    * mix(0.62, 1.0, easeLong)
    * pulseAlong;
  return vec2(needle, r2);
}

void main() {
  float normI = clamp(uIntensity, 0.0, 1.0);
  if (normI < 0.004) discard;

  vec2 center = vec2(0.5, 0.56);
  vec2 deltaUv = vUv - center;
  vec2 dPx = deltaUv * uRes;
  float distPx = length(dPx);
  if (distPx < 8.0) discard;

  float ang = atan(dPx.y, dPx.x);

  // 左右侧边缘权重：仅在屏幕两侧生效，顶部天花板与底部角色/进度条区间干净留白
  vec2 uvDir = normalize(deltaUv * vec2(1.0, 0.86));
  float sideMask = smoothstep(0.30, 0.76, abs(uvDir.x));
  if (sideMask < 0.01) discard;

  // 椭圆形中央跑道保护度量：严格保证画面中部跑道清晰无遮挡
  float edgeX = abs(vUv.x - 0.5) * 2.0;
  float radialEl = length(deltaUv * vec2(1.0, 0.56)) * 2.0;
  float reachMetric = mix(radialEl, edgeX, 0.58);

  // 金玫瑰渐入时从外缘平滑伸入；稳定期在 startLong (长线尖端) 与 startShort (短线尖端) 之间相间缓动
  float enterShift = (1.0 - normI) * 0.18;
  float mainLong = 0.61 + enterShift;
  float mainShort = 0.88 + enterShift * 0.5;
  float fineLong = 0.64 + enterShift;
  float fineShort = 0.90 + enterShift * 0.5;

  // 主层：72 扇区锐利墨黑主集中线（奇偶相间长短缓动）
  vec2 inkLayer = speedLayer(
    ang, distPx, reachMetric,
    72.0, mainLong, mainShort,
    0.88,
    0.34, 2.85,
    uTime, 7.2, 3.1
  );

  // 副层：120 扇区黑白交替细集中线（与主层不同缓动频率，丰富相间层次）
  vec2 accentLayer = speedLayer(
    ang, distPx, reachMetric,
    120.0, fineLong, fineShort,
    0.84,
    0.24, 1.75,
    uTime, 9.0, 47.9
  );

  float inkWeight = inkLayer.x + accentLayer.x * step(0.60, accentLayer.y) * 0.80;
  float whiteWeight = accentLayer.x * (1.0 - step(0.60, accentLayer.y)) * 0.88;
  float combined = clamp(max(inkWeight, whiteWeight), 0.0, 1.0);
  if (combined < 0.01) discard;

  vec3 inkCol = vec3(0.067, 0.063, 0.094);
  vec3 whiteCol = vec3(0.992, 0.992, 1.0);
  float whiteRatio = whiteWeight / max(inkWeight + whiteWeight, 0.001);
  vec3 col = mix(inkCol, whiteCol, whiteRatio);

  float edgePresence = smoothstep(0.54, 0.95, edgeX);
  float alpha = combined * sideMask * edgePresence * (0.66 * normI);
  alpha = clamp(alpha, 0.0, 0.72);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export class SpeedLinesFx {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly material: ShaderMaterial;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly size = new Vector2(1, 1);
  private intensity = 0;
  private clock = 0;

  constructor() {
    this.material = new ShaderMaterial({
      uniforms: {
        uRes: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        uIntensity: { value: 0 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: NormalBlending,
      toneMapped: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.name = 'ScreenSpeedLinesFx';
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  get currentIntensity(): number {
    return this.intensity;
  }

  get active(): boolean {
    return this.intensity >= 0.005;
  }

  reset(): void {
    this.intensity = 0;
    this.clock = 0;
    this.material.uniforms.uIntensity.value = 0;
    this.material.uniforms.uTime.value = 0;
  }

  update(dt: number, targetIntensity: number, reducedMotion: boolean): void {
    const goal = reducedMotion ? 0 : Math.max(0, Math.min(1, targetIntensity));
    const rate = goal > this.intensity ? 4.2 : 5.5;
    this.intensity += (goal - this.intensity) * (1 - Math.exp(-dt * rate));
    if (Math.abs(goal - this.intensity) < 0.003) this.intensity = goal;
    if (this.intensity >= 0.005) {
      this.clock += dt;
    }
    this.material.uniforms.uIntensity.value = this.intensity;
    this.material.uniforms.uTime.value = this.clock;
  }

  render(renderer: WebGLRenderer): void {
    if (!this.active) return;
    renderer.getDrawingBufferSize(this.size);
    this.material.uniforms.uRes.value.copy(this.size);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}

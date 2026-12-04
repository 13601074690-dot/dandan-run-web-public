import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three';
import { curveUniforms } from './curved-world';

/**
 * 掷出障碍道具的盒子专属特效：打开后从盒口涌出的美式漫画厚黑描边「暗黑能量黑烟」。
 * 全程按 `burstAge` 确定性采样，与 `TreasureBoxFx` 共享同一套曲面世界坐标变换。
 */

const BILLBOARD_VERTEX = /* glsl */ `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
uniform float uSpin;
varying vec2 vUv;
void main() {
  vUv = uv;
  float c = cos(uSpin), s = sin(uSpin);
  vec2 rot = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vec4 world = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  world.xyz += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * rot.x * size.x;
  world.xyz += vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * rot.y * size.y;
  float d = max(0.0, dot(world.xyz - uCurveOrigin, uCurveForward) - uCurveStart);
  world.y -= d * d * uCurveCurvature;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const BILLBOARD_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv);
  float a = tex.a * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(tex.rgb, a);
}
`;

const MOUTH_VERTEX = /* glsl */ `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  float d = max(0.0, dot(world.xyz - uCurveOrigin, uCurveForward) - uCurveStart);
  world.y -= d * d * uCurveCurvature;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const MOUTH_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float edge = length(max(abs(p) - vec2(0.76, 0.72), 0.0)) - 0.20;
  float mask = 1.0 - smoothstep(-0.06, 0.02, edge);
  float swirl = 0.5 + 0.5 * sin(atan(p.y, p.x) * 4.0 + length(p) * 7.0 - uTime * 4.2);
  float rim = smoothstep(0.35, 0.92, max(abs(p.x), abs(p.y)));
  vec3 abyss = vec3(0.055, 0.045, 0.085);
  vec3 aura = vec3(0.22, 0.16, 0.32);
  vec3 col = mix(abyss, aura, rim * (0.35 + 0.45 * swirl));
  float a = mask * uOpacity * 0.95;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}
`;

function makeCanvas(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** 美式漫画厚黑描边暗黑能量烟团（三款不同轮廓变体）。 */
export function createComicDarkSmokeTexture(seed: number): CanvasTexture {
  return makeCanvas(256, (ctx) => {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    ctx.translate(128, 130);

    const lobes = 7 + Math.floor(rnd() * 3);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + rnd() * 0.34;
      const dist = 48 + rnd() * 18;
      pts.push([Math.cos(a) * dist, Math.sin(a) * dist * 0.88, 28 + rnd() * 16]);
    }
    const cloudPath = () => {
      ctx.beginPath();
      for (const [x, y, r] of pts) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
    };

    // 1. 偏移硬墨影 + 超粗黑描边外轮廓
    ctx.save();
    ctx.translate(5, 8);
    ctx.fillStyle = '#07060b';
    cloudPath();
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = 22;
    ctx.strokeStyle = '#07060b';
    ctx.lineJoin = 'round';
    cloudPath();
    ctx.stroke();

    // 2. 深邃炭黑主体（保留一点冷烟灰层次，避免变成死黑剪影）
    ctx.fillStyle = '#252030';
    cloudPath();
    ctx.fill();

    // 3. 下半部浓墨暗影（裁进云体内部）
    ctx.save();
    cloudPath();
    ctx.clip();
    ctx.fillStyle = '#13101b';
    ctx.beginPath();
    ctx.ellipse(8, 30, 118, 86, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // 4. 漫画半调网点（左上受光边缘）
    ctx.fillStyle = 'rgba(130, 114, 162, 0.35)';
    for (let gx = -90; gx <= 90; gx += 12) {
      for (let gy = -95; gy <= 10; gy += 12) {
        const d = Math.hypot(gx + 22, gy + 34);
        if (d < 56) {
          ctx.beginPath();
          ctx.arc(gx, gy, Math.max(1.3, 3.2 - d * 0.032), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 5. 暗黑能量烟灰亮弧（左上高光月牙）
    ctx.strokeStyle = '#6f628c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-22, -26, 30, Math.PI * 1.05, Math.PI * 1.65);
    ctx.stroke();

    ctx.strokeStyle = '#a89ac8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-26, -30, 24, Math.PI * 1.12, Math.PI * 1.52);
    ctx.stroke();

    // 6. 漫画内部粗墨回勾涡旋线
    ctx.strokeStyle = '#07060b';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(-10, -4, 24, Math.PI * 0.95, Math.PI * 1.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(24, 14, 19, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
    ctx.restore();
  });
}

/** 美式漫画厚黑描边暗黑能量丝缕 / 裂纹火花。 */
export function createDarkEnergyWispTexture(seed: number): CanvasTexture {
  return makeCanvas(128, (ctx) => {
    let s = seed;
    const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    ctx.translate(64, 64);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = -46 + t * 92;
      const y = (i === 0 || i === 6 ? 0 : (rnd() - 0.5) * 44);
      pts.push([x, y]);
    }
    const draw = (w: number, color: string) => {
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    draw(17, '#07060b');
    draw(9, '#312842');
    draw(3, '#8f80b2');
  });
}

let sharedSmokeTextures: CanvasTexture[] | null = null;
let sharedWispTexture: CanvasTexture | null = null;
let sharedPlane: PlaneGeometry | null = null;

function smokeTextures(): CanvasTexture[] {
  if (!sharedSmokeTextures) {
    sharedSmokeTextures = [
      createComicDarkSmokeTexture(17),
      createComicDarkSmokeTexture(89),
      createComicDarkSmokeTexture(313),
    ];
  }
  return sharedSmokeTextures;
}

function wispTexture(): CanvasTexture {
  if (!sharedWispTexture) sharedWispTexture = createDarkEnergyWispTexture(43);
  return sharedWispTexture;
}

function unitPlane(): PlaneGeometry {
  if (!sharedPlane) sharedPlane = new PlaneGeometry(1, 1);
  return sharedPlane;
}

interface PuffSpec {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  angle: number;
  radialSpeed: number;
  riseSpeed: number;
  baseSize: number;
  spinRate: number;
  phase: number;
  life: number;
  burst: boolean;
}

function makeBillboardMaterial(map: CanvasTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uCurveOrigin: curveUniforms.origin,
      uCurveForward: curveUniforms.forward,
      uCurveCurvature: curveUniforms.curvature,
      uCurveStart: curveUniforms.start,
      uMap: { value: map },
      uOpacity: { value: 0 },
      uSpin: { value: 0 },
    },
    vertexShader: BILLBOARD_VERTEX,
    fragmentShader: BILLBOARD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    blending: NormalBlending,
    toneMapped: false,
  });
}

export class TreasureDarkSmoke {
  readonly group = new Group();
  private readonly mouth: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly puffs: PuffSpec[] = [];
  private readonly wisps: PuffSpec[] = [];

  constructor() {
    this.group.name = 'GTI hazard comic dark-energy smoke';
    this.mouth = new Mesh(unitPlane(), new ShaderMaterial({
      uniforms: {
        uCurveOrigin: curveUniforms.origin,
        uCurveForward: curveUniforms.forward,
        uCurveCurvature: curveUniforms.curvature,
        uCurveStart: curveUniforms.start,
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: MOUTH_VERTEX,
      fragmentShader: MOUTH_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide,
      blending: NormalBlending,
      toneMapped: false,
    }));
    this.mouth.rotation.x = -Math.PI / 2;
    this.mouth.position.y = 0.308;
    this.mouth.scale.set(1.24, 0.84, 1);
    this.mouth.frustumCulled = false;
    this.mouth.renderOrder = 3;
    this.group.add(this.mouth);

    const textures = smokeTextures();
    // 6 团初始涌出的厚黑描边黑烟 + 4 团后续轻散的黑烟（总雾量更克制，持续时间有限）
    for (let i = 0; i < 10; i++) {
      const burst = i < 6;
      const mesh = new Mesh(unitPlane(), makeBillboardMaterial(textures[i % textures.length]));
      mesh.frustumCulled = false;
      mesh.renderOrder = burst ? 5 : 4;
      this.group.add(mesh);
      const frac = burst ? i / 6 : (i - 6) / 4;
      this.puffs.push({
        mesh,
        angle: frac * Math.PI * 2 + (i % 3) * 0.35,
        radialSpeed: burst ? 0.92 + (i % 3) * 0.32 : 0.45 + (i % 3) * 0.16,
        riseSpeed: burst ? 1.45 + (i % 4) * 0.28 : 1.0 + (i % 3) * 0.22,
        baseSize: burst ? 0.64 + (i % 3) * 0.14 : 0.54 + (i % 2) * 0.12,
        spinRate: (i % 2 ? 1 : -1) * (0.9 + (i % 3) * 0.45),
        phase: burst ? (i % 3) * 0.03 : 0.14 + (i - 6) * 0.11,
        life: burst ? 0.68 + (i % 3) * 0.12 : 0.72 + (i % 2) * 0.14,
        burst,
      });
    }

    // 4 道外散的暗黑能量漫画丝缕
    const wispMap = wispTexture();
    for (let i = 0; i < 4; i++) {
      const mesh = new Mesh(unitPlane(), makeBillboardMaterial(wispMap));
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.wisps.push({
        mesh,
        angle: (i / 4) * Math.PI * 2 + 0.45,
        radialSpeed: 1.35 + (i % 2) * 0.35,
        riseSpeed: 1.65 + (i % 3) * 0.25,
        baseSize: 0.48 + (i % 2) * 0.12,
        spinRate: (i % 2 ? 1 : -1) * 2.2,
        phase: (i % 2) * 0.04,
        life: 0.46 + (i % 2) * 0.10,
        burst: true,
      });
    }

    this.group.visible = false;
  }

  sample(age: number, reveal: number): void {
    const active = age > 0 && age < 1.55 && reveal > 0.02;
    this.group.visible = active;
    if (!active) return;

    const mouthFade = 1 - Math.max(0, (age - 0.55) / 0.85);
    this.mouth.material.uniforms.uOpacity.value = reveal * (0.18 + 0.58 * mouthFade);
    this.mouth.material.uniforms.uTime.value = age;

    for (const p of this.puffs) {
      const localAge = age - p.phase;
      if (localAge <= 0 || localAge >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const t = localAge / p.life;
      const spread = p.burst ? Math.pow(t, 0.72) * p.radialSpeed : t * p.radialSpeed;
      const sway = Math.sin(localAge * 3.4 + p.angle * 2) * 0.12;
      const x = Math.cos(p.angle) * (0.24 + spread) + sway;
      const z = Math.sin(p.angle) * (0.18 + spread * 0.78);
      const y = 0.34 + localAge * p.riseSpeed - (p.burst ? 0.34 * localAge * localAge : 0);

      // 漫画 Q 弹鼓胀 → 轻薄散去
      const popIn = Math.min(1, t / 0.16);
      const swell = 0.38 + 0.82 * (1 - Math.pow(1 - popIn, 3)) + t * 0.28;
      const fadeOut = 1 - Math.max(0, (t - 0.38) / 0.62);
      const scale = p.baseSize * swell * (0.68 + 0.32 * fadeOut);

      p.mesh.visible = fadeOut > 0.01;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(scale);
      p.mesh.material.uniforms.uSpin.value = p.angle * 0.5 + localAge * p.spinRate;
      p.mesh.material.uniforms.uOpacity.value = Math.min(1, popIn * 1.4) * fadeOut * reveal * (p.burst ? 0.62 : 0.44);
    }

    for (const w of this.wisps) {
      const localAge = age - w.phase;
      if (localAge <= 0 || localAge >= w.life) {
        w.mesh.visible = false;
        continue;
      }
      const t = localAge / w.life;
      const r = 0.25 + Math.pow(t, 0.68) * w.radialSpeed;
      w.mesh.visible = true;
      w.mesh.position.set(
        Math.cos(w.angle) * r,
        0.42 + localAge * w.riseSpeed - 0.45 * localAge * localAge,
        Math.sin(w.angle) * r * 0.8,
      );
      w.mesh.scale.setScalar(w.baseSize * (0.5 + 0.85 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5)));
      w.mesh.material.uniforms.uSpin.value = w.angle + localAge * w.spinRate;
      w.mesh.material.uniforms.uOpacity.value = (1 - Math.max(0, (t - 0.3) / 0.7)) * reveal * 0.68;
    }
  }

  dispose(): void {
    this.mouth.material.dispose();
    for (const p of [...this.puffs, ...this.wisps]) p.mesh.material.dispose();
  }
}

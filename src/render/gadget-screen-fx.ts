/**
 * 跑局道具的屏幕层特效（2026-11-11 v2）。
 *
 * 用主渲染器在丝网印后期之后再画一层正交场景，不另开 WebGL 上下文：
 *   - 边框：结霜 / 燃烧 / 淤泥从屏幕下边框向内生长，Fever 时淤泥爬满四边并蠕动。
 *     做法参考 Andrea Riccardi 的冻屏效果（单一 amount 参数驱动噪声阈值从边缘向内推进），
 *     改成三阶平涂 + 生长前沿一圈墨线的漫画画法，和大厅爆炸同一种语言。
 *   - 爆炸：屏幕下方中央复用大厅的漫画爆炸贴图、冲击环和拟声字，弹性放大后淡出。
 * 只在有效果时绘制；所有时间由跑局时钟驱动，暂停即冻结。
 */
import {
  CanvasTexture, Mesh, MeshBasicMaterial, NormalBlending, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, Vector2, type WebGLRenderer,
} from 'three';
import { CORROSION, ELEMENT_PALETTES, type ElementPalette } from '../config/lobby-fx';
import { createBurstTexture, createGooSplatTexture, createRingTexture, createSparkTexture, createWordTexture } from './comic-fx-textures';

export type EdgeKind = 'ice' | 'fire' | 'goo';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime, uIce, uFire, uGoo, uFever, uFeverPulse;
const vec3 INK = vec3(.047,.055,.075);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n + 19.19)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return v; }
// 返回 (到最近晶胞中心距离, 到晶胞边界距离)
vec2 voronoi(vec2 p) {
  vec2 n = floor(p), f = fract(p), mg, mr; float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + hash2(n + g) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float edge = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(i, j), r = g + hash2(n + g) - f;
    if (dot(mr - r, mr - r) > 1e-5) edge = min(edge, dot(.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(sqrt(md), edge);
}

// 场 f>0 为覆盖区；返回 rgba（预乘前）。aa 为一像素在 ref 单位下的宽度。
vec4 inkBand(float f, float line, float aa, vec3 fill, float alpha) {
  float cover = smoothstep(-aa, aa, f);
  float ink = 1. - smoothstep(line - aa, line + aa, f);
  return vec4(mix(fill, INK, ink), cover * mix(alpha, 1., ink));
}

vec4 frost(vec2 q, float yb, float aa, float amt, float w) {
  float reach = amt * .25;
  // 两个下角结得更厚，像寒气从边角爬进来
  float corner = pow(abs(q.x / w - .5) * 2., 3.);
  vec2 v = voronoi(q * 8.);
  // 冰凌：沿底边每隔一段竖起一根尖刺（三角波），高低错落
  float col_ = floor(q.x * 11.), fx = fract(q.x * 11.);
  float icicle = (1. - abs(fx - .5) * 2.) * (.05 + hash(vec2(col_, 4.)) * .09) * step(.35, hash(vec2(col_, 8.)));
  float spikes = v.y * .06 + fbm(q * 5.5) * .07 + icicle;
  float f = reach + spikes * amt - yb - .02 * (1. - amt) + corner * reach * .7;
  if (f < -aa * 2.) return vec4(0.);
  float depth = clamp(f / max(reach * .9, .001), 0., 1.);
  // 三阶平涂：深蓝冰 → 青 → 近白霜，前沿最白（霜最薄最亮）
  vec3 c = depth > .62 ? vec3(.16,.52,.86) : depth > .26 ? vec3(.45,.82,1.) : vec3(.86,.97,1.);
  float crack = 1. - smoothstep(.0, .03, v.y);
  c = mix(c, vec3(1.), crack * .9 * step(.2, depth));
  float glint = step(.982, hash(floor(q * 46.))) * (.5 + .5 * sin(uTime * 9. + hash(floor(q * 46.)) * 40.));
  c = mix(c, vec3(1.), glint);
  return inkBand(f, .009, aa, c, mix(.97, .9, 1. - depth));
}

vec4 fire(vec2 q, float yb, float aa, float amt) {
  float reach = amt * .24;
  float t = uTime;
  float tongue = fbm(vec2(q.x * 4.2, q.y * 2.6 - t * 3.1)) * .16 + pow(abs(sin(q.x * 11. + t * 2.3 + fbm(q * 3. + t))), 3.) * .08;
  float f = reach * (.62 + tongue * 4.2) - yb;
  float embers = 0.;
  vec2 cell = vec2(q.x * 18., (q.y - t * .22) * 18.);
  vec2 id = floor(cell);
  vec2 local = fract(cell) - .5 - (hash2(id) - .5) * .6;
  float e = step(.86, hash(id)) * (1. - smoothstep(.08, .14, length(local))) * step(yb, reach * 2.4) * amt;
  embers = e;
  if (f < -aa * 2. && embers <= 0.) return vec4(0.);
  float depth = clamp(yb / max(reach * (.62 + tongue * 4.2), .001), 0., 1.);
  vec3 c = depth < .4 ? vec3(.86,.18,.15) : depth < .72 ? vec3(1.,.50,.14) : vec3(1.,.86,.36);
  vec4 body = inkBand(f, .010, aa, c, .96);
  vec4 ember = vec4(mix(vec3(1.,.9,.45), INK, step(.1, length(local))), e);
  return body.a > 0.01 ? body : ember;
}

// 淤泥场：沿边坐标 s、离边距离 d；返回场值与用于高光的梯度近似
float gooField(float s, float d, float reach, float t, float wobble) {
  float lobes = fbm(vec2(s * 3.4 + t * .35, t * .2)) * .55 + .55 * sin(s * 7.3 - t * 1.6) * .25 + .25 * sin(s * 13.1 + t * 2.4) * .2;
  float bubble = 0.;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float cs = floor(s * 2.2 + fk * .37) + fk * 11.;
    float cx = (cs - fk * 11. + .5 + (hash(vec2(cs, fk)) - .5) * .6) / 2.2;
    float phase = fract(t * (.23 + hash(vec2(fk, cs)) * .18) + hash(vec2(cs, 3.1)));
    float r = .045 * smoothstep(0., .6, phase) * (1. - smoothstep(.85, 1., phase)) * wobble;
    bubble = max(bubble, r - length(vec2(s - cx, d - reach * .9)));
  }
  return reach * (.74 + lobes * .5) - d + bubble * 1.6;
}

vec4 goo(float s, float d, float aa, float reach, float wobble) {
  float f = gooField(s, d, reach, uTime, wobble);
  if (f < -aa * 2.) return vec4(0.);
  float e = .004;
  float fx = gooField(s + e, d, reach, uTime, wobble) - f;
  float fy = gooField(s, d + e, reach, uTime, wobble) - f;
  vec3 n = normalize(vec3(-fx, -fy, e * .55));
  float spec = pow(max(0., dot(n, normalize(vec3(-.4, .6, .7)))), 18.);
  float depth = clamp(f / max(reach, .001), 0., 1.);
  vec3 c = depth < .18 ? vec3(.40,.22,.50) : depth < .55 ? vec3(.24,.12,.32) : vec3(.13,.07,.19);
  c = mix(c, vec3(.86,.62,.95), step(.55, spec) * .9);
  c = mix(c, vec3(.62,.38,.72), (1. - smoothstep(.0, .01, abs(f - reach * .12))) * .6);
  return inkBand(f, .012, aa, c, .97);
}

vec4 over(vec4 top, vec4 base) { return vec4(mix(base.rgb, top.rgb, top.a), top.a + base.a * (1. - top.a)); }

void main() {
  float ref = min(uRes.x, uRes.y);
  vec2 px = vUv * uRes;
  vec2 q = px / ref;
  float aa = 1.2 / ref;
  float yb = q.y;
  float w = uRes.x / ref, h = uRes.y / ref;
  vec4 col = vec4(0.);
  if (uFever > .001) {
    float dl = q.x, dr = w - q.x, dt = h - q.y, db = q.y;
    float d = min(min(dl, dr), min(dt, db));
    float s = d == db ? q.x : d == dt ? w + (w - q.x) : d == dl ? 2. * w + q.y : 2. * w + h + (h - q.y);
    float reach = .085 * uFever * (1. + uFeverPulse * .18);
    // 顶边垂下的淤泥滴：按列随机长度并缓慢伸缩
    float col_ = floor(q.x * 7.);
    float dripLen = (.04 + hash(vec2(col_, 2.)) * .12) * (.7 + .3 * sin(uTime * (.8 + hash(vec2(col_, 5.))) + col_));
    float dx = abs(fract(q.x * 7.) - .5) / 7.;
    float drip = step(.45, hash(vec2(col_, 9.))) * (reach * .5 + dripLen * uFever - dt) - dx * 2.6 + .016;
    vec4 g = goo(s, d, aa, reach, 1.);
    if (drip > -aa * 2. && dt < reach + dripLen + .03) g = over(g, inkBand(drip, .010, aa, vec3(.24,.12,.32), .97));
    col = over(g, col);
  }
  if (uGoo > .001 && yb < .45) col = over(goo(q.x, yb, aa, .21 * uGoo, 1.), col);
  if (uFire > .001 && yb < .7) col = over(fire(q, yb, aa, uFire), col);
  if (uIce > .001 && yb < .6) col = over(frost(q, yb, aa, uIce, w), col);
  if (col.a <= .002) discard;
  gl_FragColor = vec4(col.rgb, col.a);
  #include <colorspace_fragment>
}
`;

type Plate = { mesh: Mesh; material: MeshBasicMaterial; age: number; life: number; kind: 'burst' | 'ring' | 'word' | 'spark'; spin: number; size: number; x: number; y: number; vx: number; vy: number; delay: number };

/** 弹性过冲（easeOutBack）。 */
function back(t: number, s = 2.1): number { t = Math.min(1, Math.max(0, t)) - 1; return 1 + (s + 1) * t * t * t + s * t * t; }
function smooth(t: number): number { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

const EDGE_TIMING = {
  /** 边框总时长（用户要求约 1.5–2 s 后褪去）。 */
  ice: { grow: .34, hold: 1.0, fade: .7 },
  fire: { grow: .22, hold: 1.05, fade: .65 },
  goo: { grow: .3, hold: 1.0, fade: .62 },
} as const;

export class GadgetScreenFx {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly material: ShaderMaterial;
  private readonly quad: Mesh;
  private readonly plates: Plate[] = [];
  private readonly textures: Record<EdgeKind, { burst: CanvasTexture; words: CanvasTexture[]; spark: CanvasTexture }>;
  private readonly ring = createRingTexture();
  private readonly edges: Record<EdgeKind, number> = { ice: -1, fire: -1, goo: -1 };
  private fever = 0;
  private feverTarget = 0;
  private clock = 0;
  private wordCursor = 0;
  private readonly size = new Vector2();

  constructor() {
    this.material = new ShaderMaterial({
      uniforms: {
        uRes: { value: new Vector2(1, 1) }, uTime: { value: 0 },
        uIce: { value: 0 }, uFire: { value: 0 }, uGoo: { value: 0 }, uFever: { value: 0 }, uFeverPulse: { value: 0 },
      },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthTest: false, depthWrite: false, blending: NormalBlending, toneMapped: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.quad.renderOrder = 0;
    this.scene.add(this.quad);
    // 与大厅特特拟声字同一配色：爆炸面 + 淤泥墨挤出
    const tete: ElementPalette = { ...ELEMENT_PALETTES.blast, dark: CORROSION.inks.mid };
    this.textures = {
      ice: { burst: createBurstTexture('ice', ELEMENT_PALETTES.ice, 41), words: ['咔嚓!', '冻住!'].map((w, i) => createWordTexture(w, ELEMENT_PALETTES.ice, -.1 + i * .16)), spark: createSparkTexture('star', ELEMENT_PALETTES.ice) },
      fire: { burst: createBurstTexture('fire', ELEMENT_PALETTES.fire, 57), words: ['轰!!', '烧起来!'].map((w, i) => createWordTexture(w, ELEMENT_PALETTES.fire, -.12 + i * .2)), spark: createSparkTexture('ember', ELEMENT_PALETTES.fire) },
      goo: { burst: createGooSplatTexture(CORROSION.inks, 0x51a3), words: ['啪叽!', '吼~~!'].map((w, i) => createWordTexture(w, tete, -.14 + i * .22)), spark: createSparkTexture('bolt', ELEMENT_PALETTES.blast) },
    };
    for (let i = 0; i < 18; i++) {
      const material = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      const mesh = new Mesh(new PlaneGeometry(1, 1), material);
      mesh.visible = false;
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.plates.push({ mesh, material, age: 0, life: 0, kind: 'burst', spin: 0, size: 0, x: 0, y: 0, vx: 0, vy: 0, delay: 0 });
    }
  }

  /** 字体加载后重画拟声字（KN Bobohei 子集）。 */
  redrawWords(): void { for (const t of Object.values(this.textures)) for (const w of t.words) w.needsUpdate = true; }

  get active(): boolean {
    return this.fever > .001 || this.feverTarget > 0 || Object.values(this.edges).some(t => t >= 0) || this.plates.some(p => p.age < p.life);
  }

  /** 冷罐 / 燃烧弹 / 母巢爆开：下边框效果 + 底部中央爆炸。 */
  burst(kind: EdgeKind, reduced: boolean): void {
    this.edges[kind] = 0;
    const t = this.textures[kind];
    const take = () => this.plates.find(p => p.age >= p.life) ?? this.plates[0];
    const base = (p: Plate, kindOf: Plate['kind'], map: CanvasTexture, size: number, life: number, x: number, y: number, delay = 0) => {
      p.kind = kindOf; p.material.map = map; p.material.needsUpdate = true; p.size = size; p.life = life; p.age = 0;
      p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.delay = delay; p.spin = (Math.random() - .5) * .5;
      p.mesh.rotation.z = (Math.random() - .5) * .35;
    };
    base(take(), 'burst', t.burst, kind === 'goo' ? .92 : .86, .62, 0, -.02);
    base(take(), 'ring', this.ring, 1.08, .42, 0, .0, .03);
    const word = t.words[this.wordCursor++ % t.words.length];
    base(take(), 'word', word, .62 * ((word.userData.widthScale as number | undefined) ?? 1), .9, (Math.random() - .5) * .1, .2, .06);
    if (reduced) return;
    for (let i = 0; i < 7; i++) {
      const p = take();
      base(p, 'spark', t.spark, .1 + Math.random() * .06, .55 + Math.random() * .25, 0, .02, .02 + i * .012);
      const a = Math.PI * (.12 + .76 * (i / 6)) + (Math.random() - .5) * .2;
      const speed = .9 + Math.random() * .6;
      p.vx = Math.cos(a) * speed; p.vy = Math.sin(a) * speed;
    }
  }

  setFever(on: boolean): void { this.feverTarget = on ? 1 : 0; }

  reset(): void {
    for (const k of Object.keys(this.edges) as EdgeKind[]) this.edges[k] = -1;
    this.fever = this.feverTarget = 0;
    for (const p of this.plates) { p.age = p.life = 0; p.mesh.visible = false; }
  }

  update(dt: number): void {
    this.clock += dt;
    for (const k of Object.keys(this.edges) as EdgeKind[]) {
      if (this.edges[k] < 0) continue;
      this.edges[k] += dt;
      const e = EDGE_TIMING[k];
      if (this.edges[k] > e.grow + e.hold + e.fade) this.edges[k] = -1;
    }
    const rate = this.feverTarget > this.fever ? 3.2 : 2.4;
    this.fever += Math.sign(this.feverTarget - this.fever) * Math.min(Math.abs(this.feverTarget - this.fever), rate * dt);
    for (const p of this.plates) if (p.age < p.life) p.age += dt;
  }

  private edgeAmount(k: EdgeKind): number {
    const t = this.edges[k];
    if (t < 0) return 0;
    const e = EDGE_TIMING[k];
    if (t < e.grow) return back(t / e.grow, 1.4);
    if (t < e.grow + e.hold) return 1 + Math.sin((t - e.grow) * 9) * .02 * (k === 'fire' ? 2 : 1);
    return 1 - smooth((t - e.grow - e.hold) / e.fade);
  }

  /** 在丝网印后期之后叠加（不清屏）。 */
  render(renderer: WebGLRenderer): void {
    if (!this.active) return;
    renderer.getDrawingBufferSize(this.size);
    const u = this.material.uniforms;
    u.uRes.value.copy(this.size);
    u.uTime.value = this.clock;
    u.uIce.value = this.edgeAmount('ice');
    u.uFire.value = this.edgeAmount('fire');
    u.uGoo.value = this.edgeAmount('goo');
    u.uFever.value = smooth(this.fever);
    u.uFeverPulse.value = .5 + .5 * Math.sin(this.clock * 3.1);
    this.quad.visible = u.uIce.value + u.uFire.value + u.uGoo.value + u.uFever.value > .001;
    const aspect = this.size.x / Math.max(1, this.size.y);
    // 爆炸板以屏幕短边为单位、贴底居中；竖屏和横屏都只占下方一块。
    const unit = Math.min(1, 1 / aspect);
    for (const p of this.plates) {
      const age = p.age - p.delay;
      if (p.age >= p.life || age < 0) { p.mesh.visible = false; continue; }
      const t = age / Math.max(.001, p.life - p.delay);
      let scale = p.size, opacity = 1, x = p.x, y = p.y;
      if (p.kind === 'burst') { scale *= .45 + .75 * back(Math.min(1, age / .2), 2.4); opacity = 1 - smooth((t - .55) / .45); }
      else if (p.kind === 'ring') { scale *= .3 + 1.1 * (1 - (1 - t) ** 3); opacity = 1 - t; }
      else if (p.kind === 'word') { scale *= back(Math.min(1, age / .18), 3); y += age * .06; opacity = 1 - smooth((t - .62) / .38); }
      else { x += p.vx * age; y += p.vy * age - 1.6 * age * age; scale *= 1 - t * .5; opacity = 1 - smooth((t - .5) / .5); p.mesh.rotation.z += p.spin * .2; }
      p.mesh.visible = true;
      p.material.opacity = opacity;
      // 单位 = 屏幕短边；NDC 的 x 跨度是宽、y 跨度是高，换算后横竖屏都不压扁。
      const sx = 2 * unit, sy = 2 * unit * aspect;
      let ratio = 1;
      if (p.material.map && p.kind === 'word') {
        const img = p.material.map.image as { width: number; height: number };
        ratio = img.height / img.width;
      }
      p.mesh.scale.set(scale * sx, scale * sy * ratio, 1);
      p.mesh.position.set(x * sx, -1 + (y + .16) * sy, 0);
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.material.dispose();
    (this.quad.geometry as PlaneGeometry).dispose();
    for (const p of this.plates) { p.material.dispose(); (p.mesh.geometry as PlaneGeometry).dispose(); }
    for (const t of Object.values(this.textures)) { t.burst.dispose(); t.spark.dispose(); for (const w of t.words) w.dispose(); }
    this.ring.dispose();
  }
}

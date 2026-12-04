import {
  AdditiveBlending, Box3, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, Scene,
  ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, Vector3, type Camera, type CanvasTexture, type Object3D,
} from 'three';
import { HAZARDS, HAZARD_SOUL, OPERATOR_SOULS, REWARDS, hazardDomeRadius, hazardFlightHeight, type HazardKind, type OperatorSoulId, type RewardKind } from '../config/box-loot';
import { ELEMENT_PALETTES, EMP_EXPLOSION_PALETTE } from '../config/lobby-fx';
import type { BoxLoot, HazardEntity, RewardBubble } from '../game/box-loot';
import type { ObstacleEntity } from '../game/model';
import type { RouteWorld } from '../game/route';
import { createBurstTexture, createGlowTexture, createRingTexture, createSparkTexture, createWordTexture } from './comic-fx-textures';
import { placeOnRoute } from './coords';
import { applyCurvedWorld, curveUniforms } from './curved-world';
import { HAZARD_PIN_ASPECT, bendPoint, createBadgeTexture, createHazardModel, createHazardPinTexture, createOperatorSoulTexture, createRewardModel, dangerRingTexture, disposeLootModel } from './loot-art';
import { createComicDarkSmokeTexture, createDarkEnergyWispTexture } from './treasure-dark-smoke';

/**
 * 盒子道具的 3D 表现（2026-11-13）。
 *
 * 阻碍道具：从盒子抛出 → 落地 → 地上危险区和头顶定位针 → 爆炸。
 * 冰封后罩一层冰壳、圈变蓝熄灭。奖励道具：金色小泡泡浮在盒子上方，内容物自转，拿到时金光爆开。
 */
type HazardView = {
  root: Group; model: Group; modelRadius: number; spinUnits: Object3D[];
  marker: Group; markerPlate: Mesh<PlaneGeometry, MeshBasicMaterial>;
  rings: Mesh[]; ice: Mesh | null; phase: number; blink: Mesh[]; exploded: boolean; dome: Mesh | null;
};

const PIN_HEIGHT = 1.92;
const SOUL_SIZE = 2.11;
const SOUL_LIFE = 1.1;
const SOUL_WINDUP_DURATION = 0.085;
const SOUL_FLING_END = 0.26;
const SOUL_START_Y = 0.88;
const SOUL_WINDUP_Y = 1.56;
const SOUL_PEAK_Y = 2.02;

/** 2D 干员灵魂着色器：曲面世界对齐 + 头部稳固/下半身波浪摆尾 + 淡白幽灵外发光描边 + 由尾到头向上拉丝渐隐。 */
const soulVertex = /* glsl */ `
uniform vec3 origin, forward;
uniform float curvature, bendStart;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  float d = max(0.0, dot(world.xyz - origin, forward) - bendStart);
  world.y -= d * d * curvature;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const soulFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uTime, uSeed, uOpacity, uDissolve, uWiggleAmp;
uniform vec3 uRimColor;
varying vec2 vUv;

vec4 sampleSprite(vec2 p) {
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return vec4(0.0);
  return texture2D(uMap, p);
}

void main() {
  // 下半身阿飘尾区域（vUv.y < 0.38）：头部严格为 0 保持清晰不形变，尾尖平滑增强摆幅
  float tailMask = smoothstep(0.38, 0.05, vUv.y);
  float wave = sin(uTime * 10.5 - vUv.y * 13.5 + uSeed) * 0.036
             + sin(uTime * 5.2 - vUv.y * 7.0 + uSeed * 1.7) * 0.012;
  float amp = uWiggleAmp * (1.0 + uDissolve * 0.7);
  vec2 uv = vUv;
  uv.x += wave * tailMask * tailMask * amp;
  // 消散期轻微向上拉丝拉伸（向下采 UV = 画面向上拉长）
  uv.y -= uDissolve * uDissolve * 0.14 * (0.28 + 0.72 * tailMask);

  vec4 base = sampleSprite(uv);

  // 8 方向采样生成柔和淡白色幽灵轮廓微光（暗色走廊顶也能一眼看清黑帽轮廓）
  float ring1 = 0.0;
  float ring2 = 0.0;
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.78539816;
    vec2 dir = vec2(cos(ang), sin(ang));
    ring1 = max(ring1, sampleSprite(uv + dir * 0.011).a);
    ring2 = max(ring2, sampleSprite(uv + dir * 0.021).a);
  }
  float halo = clamp(ring1 * 0.68 + ring2 * 0.34, 0.0, 1.0) * (1.0 - base.a * 0.92);
  halo *= (0.48 + 0.52 * (1.0 - tailMask));

  // 由尾到头向上扫过的幽灵渐隐线
  float wipeNoise = sin(vUv.x * 20.0 + uTime * 8.5 + uSeed) * 0.042;
  float wipeEdge = mix(-0.28, 1.38, uDissolve);
  float dissolveKeep = smoothstep(wipeEdge - 0.28, wipeEdge + 0.14, vUv.y + wipeNoise);

  vec3 spriteRgb = mix(base.rgb, uRimColor, uDissolve * (1.0 - dissolveKeep) * 0.55);
  float rimAlpha = halo * 0.58;
  float outAlpha = base.a + rimAlpha * (1.0 - base.a);
  vec3 outRgb = outAlpha > 0.001
    ? (spriteRgb * base.a + uRimColor * rimAlpha * (1.0 - base.a)) / outAlpha
    : uRimColor;

  outAlpha *= dissolveKeep * uOpacity;
  if (outAlpha < 0.004) discard;
  gl_FragColor = vec4(outRgb, outAlpha);
  #include <colorspace_fragment>
}`;

/** 第二轮：不能跳过的阻碍道具（C4 / 手雷 / EMP）用球形影响区提醒——半透明红球 + 菲涅尔亮边 + 扫描环，越快到引爆闪得越快。 */
const domeVertex = /* glsl */ `\nuniform vec3 origin, forward;\nuniform float curvature, bendStart;\nvarying vec3 vN, vV, vP;\nvoid main() {\n  vec4 world = modelMatrix * vec4(position, 1.0);\n  float d = max(0.0, dot(world.xyz - origin, forward) - bendStart);\n  world.y -= d * d * curvature;\n  vN = normalize(mat3(modelMatrix) * normal);\n  vV = normalize(cameraPosition - world.xyz);\n  vP = position;\n  gl_Position = projectionMatrix * viewMatrix * world;\n}`;
const domeFragment = /* glsl */ `\nuniform vec3 tint;\nuniform float uFlash, uTime, uOpacity;\nvarying vec3 vN, vV, vP;\nvoid main() {\n  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));\n  float rim = pow(f, 2.2);\n  float band = smoothstep(0.06, 0.0, abs(fract(vP.y * 2.2 - uTime * 1.6) - 0.5) - 0.42);\n  float a = (0.10 + rim * 0.75 + band * 0.18) * (0.55 + 0.45 * uFlash);\n  vec3 c = mix(tint, vec3(1.0, 0.92, 0.85), rim * 0.4 + uFlash * 0.25);\n  if (f > 0.965) { c = vec3(0.06); a = 0.85; }\n  gl_FragColor = vec4(c, a * uOpacity);\n}`;
type BubbleView = { root: Group; model: Group; film: Mesh; glow: Sprite; icon: Sprite; stars: Sprite[]; rotors: Object3D[] };
type Puff = { sprite: Sprite; origin: Vector3; velocity: Vector3; age: number; life: number; size: number; spin: number; grow: number; opacity: number };
type SoulPop = {
  root: Group;
  plate: Mesh<PlaneGeometry, ShaderMaterial>;
  glow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  active: boolean;
  soulId: OperatorSoulId | null;
  age: number;
  life: number;
  fromX: number;
  fromDistance: number;
  throwDir: number;
  seed: number;
};

const bubbleVertex = /* glsl */ `
uniform vec3 origin, forward;
uniform float curvature, bendStart;
varying vec3 vN, vV;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  float d = max(0.0, dot(world.xyz - origin, forward) - bendStart);
  world.y -= d * d * curvature;
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const bubbleFragment = /* glsl */ `
uniform vec3 tint;
uniform float uTime;
varying vec3 vN, vV;
void main() {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float rim = smoothstep(0.55, 1.0, f);
  float band = 0.5 + 0.5 * sin(f * 9.0 + uTime * 2.0);
  vec3 c = mix(tint * 0.9, vec3(1.0, 0.97, 0.82), band * 0.45);
  float a = 0.08 + rim * 0.75;
  // 墨边
  if (f > 0.93) { c = vec3(0.05); a = 0.9; }
  gl_FragColor = vec4(c * (1.0 + rim * 0.6), a);
}`;

export class BoxLootVisuals {
  readonly group = new Group();
  private readonly hazards = new Map<number, HazardView>();
  private readonly bubbles = new Map<number, BubbleView>();
  private readonly badges = new Map<string, CanvasTexture>();
  private readonly ringTextures = new Map<string, CanvasTexture>();
  private readonly ringGeometry = new PlaneGeometry(2, 2);
  private readonly pinGeometry = new PlaneGeometry(PIN_HEIGHT * HAZARD_PIN_ASPECT, PIN_HEIGHT);
  private readonly soulGeometry = new PlaneGeometry(SOUL_SIZE, SOUL_SIZE);
  private readonly soulGlowGeometry = new PlaneGeometry(SOUL_SIZE * 1.15, SOUL_SIZE * 1.15);
  private readonly iceGeometry = new SphereGeometry(.62, 12, 8);
  /** 上半球（略压扁），罩住爆炸覆盖范围。 */
  private readonly domeGeometry = new SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * .5);
  private readonly bubbleGeometry = new SphereGeometry(.62, 32, 20);
  private readonly iceMaterial = new MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: .55, depthWrite: false });
  private readonly bubbleMaterial: ShaderMaterial;
  private readonly glowTexture = createGlowTexture();
  private readonly ringTexture = createRingTexture();
  private readonly empRingTexture = createRingTexture(EMP_EXPLOSION_PALETTE.light);
  private readonly star = createSparkTexture('star', ELEMENT_PALETTES.fire);
  private readonly bolt = createSparkTexture('bolt', ELEMENT_PALETTES.ice);
  private readonly blast = createBurstTexture('blast', ELEMENT_PALETTES.blast, 47);
  private readonly fireBurst = createBurstTexture('fire', ELEMENT_PALETTES.fire, 13);
  private readonly iceBurst = createBurstTexture('ice', ELEMENT_PALETTES.ice, 23);
  private readonly empBurst = createBurstTexture('ice', EMP_EXPLOSION_PALETTE, 23);
  private readonly darkSmokes = [
    createComicDarkSmokeTexture(23),
    createComicDarkSmokeTexture(131),
  ];
  private readonly darkWisp = createDarkEnergyWispTexture(71);
  private readonly words = {
    ohno: createWordTexture('!?', { ...ELEMENT_PALETTES.blast, light: '#d7cde8', mid: '#3a304d', dark: '#0c0a12', glow: 0x20192d }, .12),
  };
  private readonly puffs: Puff[] = [];
  private readonly souls: SoulPop[] = [];
  private readonly soulTextures = new Map<OperatorSoulId, CanvasTexture>();
  private readonly tmp = new Vector3();
  private readonly anchor = new Group();

  constructor(scene: Scene, private readonly route: RouteWorld) {
    this.group.name = '盒子道具';
    scene.add(this.group);
    applyCurvedWorld(this.iceMaterial);
    this.bubbleMaterial = new ShaderMaterial({
      uniforms: {
        tint: { value: new Color(0xffc23a) }, uTime: { value: 0 },
        origin: curveUniforms.origin, forward: curveUniforms.forward, curvature: curveUniforms.curvature, bendStart: curveUniforms.start,
      },
      vertexShader: bubbleVertex, fragmentShader: bubbleFragment, transparent: true, depthWrite: false, toneMapped: false,
    });
    for (let i = 0; i < 48; i++) {
      const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 5;
      this.group.add(sprite);
      this.puffs.push({ sprite, origin: new Vector3(), velocity: new Vector3(), age: 1, life: 0, size: 1, spin: 0, grow: 1, opacity: 1 });
    }
    for (let i = 0; i < 6; i++) {
      const root = new Group();
      root.name = 'loot-soul-idle';
      root.visible = false;
      const glowMat = new MeshBasicMaterial({
        map: this.glowTexture, color: 0xffffff, transparent: true, depthWrite: false,
        blending: AdditiveBlending, fog: false, toneMapped: false, opacity: 0,
      });
      applyCurvedWorld(glowMat);
      const glow = new Mesh(this.soulGlowGeometry, glowMat);
      glow.position.z = -0.02;
      glow.renderOrder = 6;
      const plateMat = new ShaderMaterial({
        uniforms: {
          uMap: { value: this.glowTexture },
          uTime: { value: 0 },
          uSeed: { value: i * 1.73 },
          uOpacity: { value: 0 },
          uDissolve: { value: 0 },
          uWiggleAmp: { value: 1 },
          uRimColor: { value: new Color(0xebf4ff) },
          origin: curveUniforms.origin,
          forward: curveUniforms.forward,
          curvature: curveUniforms.curvature,
          bendStart: curveUniforms.start,
        },
        vertexShader: soulVertex,
        fragmentShader: soulFragment,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      const plate = new Mesh(this.soulGeometry, plateMat);
      plate.renderOrder = 7;
      root.add(glow, plate);
      this.group.add(root);
      this.souls.push({
        root, plate, glow, active: false, soulId: null,
        age: 1, life: 0, fromX: 0, fromDistance: 0, throwDir: 1, seed: i,
      });
    }
  }

  private readonly pins = new Map<string, CanvasTexture>();
  private pin(kind: HazardKind, frozen: boolean): CanvasTexture {
    const key = frozen ? `${kind}-frozen` : kind;
    let t = this.pins.get(key);
    if (!t) { t = createHazardPinTexture(kind, frozen); this.pins.set(key, t); }
    return t;
  }
  private badge(kind: HazardKind | RewardKind): CanvasTexture {
    let t = this.badges.get(kind);
    if (!t) { t = createBadgeTexture(kind); this.badges.set(kind, t); }
    return t;
  }

  private ringTex(color: string): CanvasTexture {
    let t = this.ringTextures.get(color);
    if (!t) { t = dangerRingTexture(color); this.ringTextures.set(color, t); }
    return t;
  }

  private soulTexture(id: OperatorSoulId): CanvasTexture {
    let t = this.soulTextures.get(id);
    if (!t) { t = createOperatorSoulTexture(id); this.soulTextures.set(id, t); }
    return t;
  }

  /** 启动预热：提前构建三位干员 2D 灵魂贴图并挂载到隐藏池槽位，首箱弹出零卡顿。 */
  warmSoulTextures(): CanvasTexture[] {
    const ids = Object.keys(OPERATOR_SOULS) as OperatorSoulId[];
    const list = ids.map(id => this.soulTexture(id));
    if (this.souls.length > 0 && list.length > 0 && this.souls[0].plate.material.uniforms.uMap.value === this.glowTexture) {
      this.souls[0].plate.material.uniforms.uMap.value = list[0];
    }
    return list;
  }

  private spawnOperatorSoul(h: HazardEntity): void {
    const soulId = HAZARD_SOUL[h.kind];
    if (!soulId) return;
    let slot = this.souls.find(s => !s.active);
    if (!slot) {
      slot = this.souls.reduce((oldest, curr) => (curr.age > oldest.age ? curr : oldest), this.souls[0]);
    }
    const dx = h.x - h.fromX;
    slot.active = true;
    slot.soulId = soulId;
    slot.age = 0;
    slot.life = SOUL_LIFE;
    slot.fromX = h.fromX;
    slot.fromDistance = h.fromDistance;
    slot.throwDir = Math.abs(dx) > 0.25 ? Math.sign(dx) : ((h.id & 1) ? 0.65 : -0.65);
    slot.seed = h.id * 1.73;
    const spec = OPERATOR_SOULS[soulId];
    const u = slot.plate.material.uniforms;
    u.uMap.value = this.soulTexture(soulId);
    u.uTime.value = 0;
    u.uSeed.value = slot.seed;
    u.uOpacity.value = 1;
    u.uDissolve.value = 0;
    u.uWiggleAmp.value = 1;
    slot.glow.material.color.set(spec.auraColor);
    slot.glow.material.opacity = 0.34;
    slot.root.name = `loot-soul-${soulId}`;
    slot.root.visible = true;
    placeOnRoute(slot.root, this.route, slot.fromX, slot.fromDistance, SOUL_START_Y);
    slot.plate.scale.setScalar(0.22);
    slot.plate.rotation.z = 0;
    slot.glow.scale.setScalar(0.32);
    const flash = this.emit(
      this.glowTexture,
      bendPoint(this.world(h.fromX, h.fromDistance, 1.38)),
      1.45,
      0.26,
      [0, 0.8, 0],
      true,
      1.22,
      0.66,
    );
    flash?.sprite.material.color.set(spec.auraColor);
  }

  private world(x: number, distance: number, y: number, out = new Vector3()): Vector3 {
    placeOnRoute(this.anchor, this.route, x, distance, y);
    return out.copy(this.anchor.position);
  }

  private emit(map: CanvasTexture, at: Vector3, size: number, life: number, velocity: [number, number, number] = [0, .4, 0], additive = false, grow = 1.3, opacity = 1): Puff | null {
    const puff = this.puffs.find(p => p.age >= p.life);
    if (!puff) return null;
    puff.age = 0; puff.life = life; puff.size = size; puff.spin = 0; puff.grow = grow; puff.opacity = opacity;
    puff.origin.copy(at);
    puff.velocity.set(...velocity);
    const m = puff.sprite.material;
    m.map = map; m.color.set(0xffffff); m.opacity = opacity; m.rotation = (Math.random() - .5) * .6;
    m.blending = additive ? AdditiveBlending : NormalBlending;
    m.needsUpdate = true;
    puff.sprite.position.copy(at);
    puff.sprite.scale.setScalar(size * .4);
    puff.sprite.visible = true;
    return puff;
  }

  boxOpened(box: ObstacleEntity, outcome: 'hazard' | 'reward' | 'empty' | 'cleared'): void {
    const at = this.world(box.x, box.distance, 1.45);
    if (outcome === 'hazard') {
      this.emit(this.words.ohno, at.clone().setY(at.y + .75), 1.25, .62, [0, .75, 0]);
      // 障碍盒子改为散出美式漫画厚黑描边暗黑能量黑烟（控制烟雾量、浓度与持续时长）。
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.35;
        const p = this.emit(
          this.darkSmokes[i % this.darkSmokes.length],
          at.clone().add(new Vector3(Math.cos(a) * 0.22, 0.08, Math.sin(a) * 0.22)),
          0.68 + (i % 2) * 0.16,
          0.54 + (i % 2) * 0.10,
          [Math.cos(a) * 1.25, 1.25 + (i % 2) * 0.24, Math.sin(a) * 1.1],
          false,
          1.22,
          0.56,
        );
        if (p) p.spin = (i % 2 ? 1 : -1) * 1.5;
      }
      for (let i = 0; i < 2; i++) {
        const a = (i / 2) * Math.PI * 2 + 0.8;
        const w = this.emit(this.darkWisp, at, 0.52, 0.38, [Math.cos(a) * 1.85, 1.6, Math.sin(a) * 1.6], false, 1.15, 0.65);
        if (w) w.spin = (i % 2 ? 1 : -1) * 3.0;
      }
    } else if (outcome === 'reward') {
      for (let i = 0; i < 5; i++) this.emit(this.star, at, .38, .62, [Math.cos(i) * 1.35, 1.25 + i * .08, Math.sin(i) * 1.35]);
    }
  }

  thrown(h: HazardEntity): void {
    const view = this.ensureHazard(h);
    view.root.visible = true;
    this.spawnOperatorSoul(h);
  }

  landed(h: HazardEntity): void {
    const view = this.ensureHazard(h);
    const at = this.world(h.x, h.distance, .2);
    this.emit(this.ringTexture, at, 2.2, .3, [0, 0, 0]);
    view.rings.forEach(r => { r.visible = true; });
  }

  exploded(h: HazardEntity): void {
    const view = this.hazards.get(h.id);
    const spec = HAZARDS[h.kind];
    if (h.kind === 'arrow') {
      const at = this.world(h.x, h.distance, .9);
      for (let i = 0; i < 5; i++) this.emit(this.bolt, at, .6, .4, [Math.cos(i * 1.3) * 2, 1.2, Math.sin(i * 1.3) * 2]);
      return;
    }
    if (view) view.exploded = true;
    for (const x of h.lanes) {
      const at = this.world(x, h.distance, .7);
      const burst = h.kind === 'emp' ? this.empBurst : h.kind === 'cannon' ? this.fireBurst : this.blast;
      const size = spec.cover === 'pair' ? 4.4 : spec.cover === 'lane' ? 2.8 : 1.9;
      this.emit(burst, at, size, .55, [0, .5, 0], false, 1.5);
      const glow = this.emit(this.glowTexture, at, size * 1.3, .3, [0, 0, 0], true);
      glow?.sprite.material.color.set(h.kind === 'emp' ? EMP_EXPLOSION_PALETTE.glow : 0xffa040);
      this.emit(h.kind === 'emp' ? this.empRingTexture : this.ringTexture, at.clone().setY(at.y - .5), size * 1.2, .35, [0, 0, 0]);
    }
  }

  frozen(h: HazardEntity): void {
    const view = this.ensureHazard(h);
    if (!view.ice) {
      view.ice = new Mesh(this.iceGeometry, this.iceMaterial);
      view.ice.scale.set(1, .9, 1);
      view.ice.position.y = .35;
      view.root.add(view.ice);
    }
    const at = this.world(h.x, h.distance, 1.2);
    this.emit(this.iceBurst, at, 1.6, .45, [0, .3, 0]);
  }

  /** 奖励泡泡破开：柔和金光 + 星星，返回世界坐标。 */
  rewardBurst(bubble: RewardBubble): Vector3 {
    const at = this.world(bubble.x, bubble.distance, bubble.y);
    const glow = this.emit(this.glowTexture, at, 1.75, .26, [0, 0, 0], true);
    glow?.sprite.material.color.set(0xffd25a);
    this.emit(this.ringTexture, at, 2.0, .28, [0, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.emit(this.star, at, .34, .48, [Math.cos(a) * 2.1, Math.sin(a) * 1.7 + .9, Math.sin(a * 1.7)]);
    }
    return at;
  }

  private ensureHazard(h: HazardEntity): HazardView {
    let view = this.hazards.get(h.id);
    if (view) return view;
    const spec = HAZARDS[h.kind];
    const root = new Group();
    root.name = `loot-hazard-${h.kind}-${h.id}`;
    const model = createHazardModel(h.kind);
    model.scale.setScalar(h.kind === 'arrow' ? 1.1 : 1.35);
    root.add(model);
    const spinUnits: Object3D[] = [];
    model.traverse(o => { if (o.name === 'cannon-unit') spinUnits.push(o); });
    const bounds = new Box3().setFromObject(model);
    const modelRadius = spinUnits.length > 0
      ? Math.max(.45, bounds.max.y - bounds.min.y)
      : Math.max(bounds.min.length(), bounds.max.length());
    const marker = new Group();
    marker.name = `loot-pin-${h.kind}-${h.id}`;
    const markerMaterial = new MeshBasicMaterial({ map: this.pin(h.kind, h.state === 'frozen'), alphaTest: .5, fog: false, toneMapped: false });
    applyCurvedWorld(markerMaterial);
    const markerPlate = new Mesh(this.pinGeometry, markerMaterial);
    markerPlate.position.y = PIN_HEIGHT * .5;
    marker.add(markerPlate);
    marker.visible = false;
    this.group.add(marker);
    const rings: Mesh[] = [];
    for (const _ of h.lanes) {
      const material = new MeshBasicMaterial({ map: this.ringTex(spec.color), transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
      applyCurvedWorld(material);
      const ring = new Mesh(this.ringGeometry, material);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 2;
      ring.visible = false;
      this.group.add(ring);
      rings.push(ring);
    }
    const blink: Mesh[] = [];
    model.traverse(o => { if (o.name === 'blink') blink.push(o as Mesh); });
    root.visible = false;
    this.group.add(root);
    let dome: Mesh | null = null;
    if (!spec.jumpable) {
      dome = new Mesh(this.domeGeometry, new ShaderMaterial({
        uniforms: { tint: { value: new Color(spec.color) }, uFlash: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 0 },
          origin: curveUniforms.origin, forward: curveUniforms.forward, curvature: curveUniforms.curvature, bendStart: curveUniforms.start },
        vertexShader: domeVertex, fragmentShader: domeFragment, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
      }));
      dome.renderOrder = 3;
      dome.visible = false;
      this.group.add(dome);
      for (const r of rings) r.scale.setScalar(0);
    }
    view = { root, model, modelRadius, spinUnits, marker, markerPlate, rings, ice: null, phase: 0, blink, exploded: false, dome };
    this.hazards.set(h.id, view);
    return view;
  }

  private dropHazard(id: number, view: HazardView): void {
    view.root.removeFromParent();
    view.marker.removeFromParent();
    view.markerPlate.material.dispose();
    for (const r of view.rings) { r.removeFromParent(); (r.material as MeshBasicMaterial).dispose(); }
    if (view.dome) { view.dome.removeFromParent(); (view.dome.material as ShaderMaterial).dispose(); }
    disposeLootModel(view.model);
    this.hazards.delete(id);
  }

  private ensureBubble(b: RewardBubble): BubbleView {
    let view = this.bubbles.get(b.id);
    if (view) return view;
    const root = new Group();
    root.name = `loot-reward-${b.kind}-${b.id}`;
    const model = createRewardModel(b.kind);
    model.scale.setScalar(1.45);
    const film = new Mesh(this.bubbleGeometry, this.bubbleMaterial);
    film.renderOrder = 4;
    const glow = new Sprite(new SpriteMaterial({ map: this.glowTexture, color: new Color(REWARDS[b.kind].color), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: .28, toneMapped: false }));
    glow.scale.setScalar(1.55);
    const icon = new Sprite(new SpriteMaterial({ map: this.badge(b.kind), transparent: true, depthWrite: false, toneMapped: false }));
    icon.scale.setScalar(.55);
    icon.position.y = 1.0;
    const stars = [0, 1, 2].map(() => { const s = new Sprite(new SpriteMaterial({ map: this.star, transparent: true, depthWrite: false, toneMapped: false })); root.add(s); return s; });
    const rotors: Object3D[] = [];
    model.traverse(o => { if (/^rotor/i.test(o.name)) rotors.push(o); });
    root.add(glow, model, film, icon);
    this.group.add(root);
    view = { root, model, film, glow, icon, stars, rotors };
    this.bubbles.set(b.id, view);
    return view;
  }

  private dropBubble(id: number, view: BubbleView): void {
    view.root.removeFromParent();
    view.glow.material.dispose();
    view.icon.material.dispose();
    for (const s of view.stars) s.material.dispose();
    disposeLootModel(view.model);
    this.bubbles.delete(id);
  }

  update(loot: BoxLoot, _freezeActive: boolean, dt: number, camera: Camera, reduced: boolean): void {
    const t = loot.clock;
    this.bubbleMaterial.uniforms.uTime.value = reduced ? 0 : t;
    const live = new Set<number>();
    for (const h of loot.hazards) {
      live.add(h.id);
      if (!Number.isFinite(h.launchedAt)) continue;
      const view = this.ensureHazard(h);
      const spec = HAZARDS[h.kind];
      view.root.visible = !view.exploded || h.kind === 'arrow';
      if (h.state === 'flying') {
        const p = Math.min(1, Math.max(0, (t - h.launchedAt) / spec.flight));
        const x = h.fromX + (h.x - h.fromX) * p;
        const d = h.fromDistance + (h.distance - h.fromDistance) * p;
        placeOnRoute(view.root, this.route, x, d, hazardFlightHeight(h.kind, p));
        if (view.spinUnits.length > 0) {
          const spread = Math.min(1, p * 1.15);
          view.model.rotation.set(0, 0, 0);
          for (const unit of view.spinUnits) {
            unit.position.x = (unit.userData.targetX as number) * spread;
            unit.rotation.set(p * 7, p * 4, p * 1.5);
          }
        } else {
          view.model.rotation.set(p * 9, p * 4, p * 2.5);
        }
      } else {
        placeOnRoute(view.root, this.route, h.x, h.distance, 0);
        if (view.spinUnits.length > 0) {
          view.model.rotation.set(0, 0, 0);
          for (const unit of view.spinUnits) {
            unit.position.x = unit.userData.targetX as number;
            unit.rotation.set(0, unit.rotation.y + dt * .8, 0);
          }
        } else {
          view.model.rotation.set(0, view.model.rotation.y, 0);
          if (h.kind !== 'arrow') view.model.rotation.y += dt * .8;
        }
      }
      // 危险圈：落地后出现，倒计时越近闪得越快（2 → 13 Hz），冻住变蓝熄灭。
      const armed = h.state === 'armed';
      const urgency = armed ? Math.min(1, Math.max(0, (t - h.landAt) / Math.max(.3, h.fuseTotal))) : 0;
      view.phase += dt * (2 + urgency * urgency * 11) * Math.PI * 2;
      const flash = reduced ? .8 : .45 + .55 * (Math.sin(view.phase) > 0 ? 1 : 0);
      h.lanes.forEach((x, i) => {
        const ring = view.rings[i];
        const material = ring.material as MeshBasicMaterial;
        ring.visible = (armed || h.state === 'frozen') && !view.exploded && !view.dome;
        placeOnRoute(ring, this.route, x, h.distance, .04);
        // 圆圈不需要朝向：直接平放（placeOnRoute 写进的偏航与 X 轴旋转叠起来会让圈立起来）。
        ring.rotation.set(-Math.PI / 2, 0, 0);
        const r = spec.cover === 'pair' ? spec.radius * 1.1 : spec.radius;
        ring.scale.set(r, r, 1);
        if (h.state === 'frozen') {
          material.color.set(0x9fe8ff);
          material.opacity = Math.max(0, material.opacity - dt * .8);
        } else {
          material.color.set(0xffffff);
          material.opacity = flash * (.55 + urgency * .45);
        }
      });
      if (view.dome) {
        const dome = view.dome, m = dome.material as ShaderMaterial;
        const on = (armed || h.state === 'frozen') && !view.exploded;
        dome.visible = on;
        if (on) {
          placeOnRoute(dome, this.route, h.x, h.distance, 0);
          // 覆盖：两条跑道之间 = 相邻两道；精确一道 = 一道宽
          const r = hazardDomeRadius(h.kind);
          const grow = Math.min(1, (t - h.landAt) / .25);
          const pop = grow < 1 ? 1 - Math.pow(1 - grow, 3) * Math.cos(grow * 6) : 1;
          dome.scale.set(r * pop, r * .78 * pop, r * pop);
          m.uniforms.uTime.value = t;
          m.uniforms.uFlash.value = h.state === 'frozen' ? 0 : (reduced ? .6 : (Math.sin(view.phase) > 0 ? 1 : 0)) * (.4 + urgency * .6);
          m.uniforms.uOpacity.value = h.state === 'frozen' ? Math.max(0, m.uniforms.uOpacity.value - dt) : .9;
          if (h.state === 'frozen') m.uniforms.tint.value.set(0x9fe8ff);
        }
      }
      for (const b of view.blink) b.visible = h.state === 'frozen' ? false : Math.sin(view.phase * 1.5) > -.2;
      // 头顶图标
      const showIcon = (armed || h.state === 'flying' || h.state === 'frozen') && !view.exploded;
      view.marker.visible = showIcon;
      if (showIcon) {
        view.root.getWorldPosition(this.tmp);
        // 针尖留出净空，落地时浮在危险区上方，飞行时跟随模型。
        const domeTop = view.dome && h.state !== 'flying'
          ? hazardDomeRadius(h.kind) * .78 : 0;
        this.tmp.y += Math.max(view.modelRadius, domeTop) + .69 + (reduced ? 0 : .09 * (1 + Math.sin(t * 3.8 + h.id)));
        view.marker.position.copy(this.tmp);
        camera.getWorldQuaternion(view.marker.quaternion);
        view.marker.scale.setScalar(h.state === 'flying' ? .92 : 1);
        view.markerPlate.material.map = this.pin(h.kind, h.state === 'frozen');
      }
      if (h.kind === 'arrow' && armed && !reduced && Math.random() < dt * 9) {
        const at = this.world(h.x + (Math.random() - .5) * 1.2, h.distance + (Math.random() - .5) * 1.2, .3 + Math.random() * .5);
        const spark = this.emit(this.bolt, bendPoint(at), .5, .18, [0, .2, 0]);
        if (spark) spark.spin = 6;
      }
    }
    for (const [id, view] of this.hazards) if (!live.has(id)) this.dropHazard(id, view);

    const liveBubbles = new Set<number>();
    for (const b of loot.bubbles) {
      liveBubbles.add(b.id);
      const view = this.ensureBubble(b);
      const age = t - b.born;
      // 从盒子里冒出来：0.35 s 弹出（过冲）再浮在半空。
      const rise = Math.min(1, age / .35);
      const pop = rise < 1 ? 1 - Math.pow(1 - rise, 3) * Math.cos(rise * 5) : 1;
      const bob = reduced ? 0 : Math.sin(t * 2.4 + b.id) * .12;
      placeOnRoute(view.root, this.route, b.x, b.distance, .6 + (b.y - .6) * pop + bob);
      view.root.scale.setScalar(Math.max(.05, pop));
      view.model.rotation.set(-.15, t * 1.6, .1);
      for (const r of view.rotors) r.rotation.y += dt * 30;
      view.glow.material.opacity = .22 + (reduced ? 0 : Math.sin(t * 5 + b.id) * .08);
      view.stars.forEach((s, i) => {
        const a = t * (1.4 + i * .3) + i * 2.1;
        s.position.set(Math.cos(a) * .75, Math.sin(a * 1.4) * .4, Math.sin(a) * .75);
        s.scale.setScalar(.12 + .12 * Math.abs(Math.sin(t * 3 + i)));
      });
    }
    for (const [id, view] of this.bubbles) if (!liveBubbles.has(id)) this.dropBubble(id, view);

    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const k = Math.min(1, p.age / p.life);
      p.sprite.visible = k < 1;
      p.sprite.position.copy(p.origin).addScaledVector(p.velocity, p.age);
      const scale = p.size * (.4 + (p.grow - .4) * (1 - (1 - Math.min(1, k * 2.4)) ** 3));
      p.sprite.scale.setScalar(scale);
      p.sprite.material.opacity = p.opacity * (1 - Math.max(0, (k - .55) / .45));
      if (p.spin) p.sprite.material.rotation += p.spin * dt;
    }

    for (const s of this.souls) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.soulId = null;
        s.root.visible = false;
        s.root.name = 'loot-soul-idle';
        continue;
      }
      const k = s.age / s.life;
      const dissolve = Math.max(0, Math.min(1, (k - 0.65) / 0.35));

      // Phase 1A (0 -> 0.085s): 快速探头微仰蓄力；Phase 1B (0.085 -> 0.26s): 朝落点方向前倾猛甩
      let riseY: number;
      let scaleX = 1;
      let scaleY = 1;
      let tiltZ = 0;
      let lateralShift = 0;
      let glowBoost = 0;

      if (s.age < SOUL_WINDUP_DURATION) {
        const w = s.age / SOUL_WINDUP_DURATION;
        const easeOut = 1 - Math.pow(1 - w, 2);
        const popScale = 0.22 + 0.74 * easeOut;
        const squash = reduced ? 0 : Math.sin(w * Math.PI);
        riseY = SOUL_START_Y + (SOUL_WINDUP_Y - SOUL_START_Y) * easeOut;
        scaleX = popScale * (1 + 0.14 * squash);
        scaleY = popScale * (1 - 0.12 * squash);
        tiltZ = reduced ? 0 : s.throwDir * 0.22 * Math.sin(w * Math.PI * 0.5);
        lateralShift = reduced ? 0 : -s.throwDir * 0.14 * Math.sin(w * Math.PI * 0.5);
        glowBoost = 0.12 * w;
      } else if (s.age < SOUL_FLING_END) {
        const f = (s.age - SOUL_WINDUP_DURATION) / (SOUL_FLING_END - SOUL_WINDUP_DURATION);
        const easeOut = 1 - Math.pow(1 - f, 3);
        const flingArc = Math.sin(f * Math.PI);
        const popScale = 0.96 + 0.04 * easeOut + (reduced ? 0 : 0.14 * flingArc * (1 - f * 0.35));
        riseY = SOUL_WINDUP_Y + (SOUL_PEAK_Y - SOUL_WINDUP_Y) * easeOut;
        scaleX = popScale * (1 - (reduced ? 0 : 0.14 * flingArc));
        scaleY = popScale * (1 + (reduced ? 0 : 0.16 * flingArc));
        const windBack = Math.pow(1 - f, 3) * 0.22;
        const whipFwd = -Math.sin(Math.pow(f, 0.65) * Math.PI) * 0.36;
        tiltZ = reduced ? 0 : s.throwDir * (windBack + whipFwd);
        lateralShift = reduced ? 0 : s.throwDir * (-0.14 * Math.pow(1 - f, 2) + 0.28 * flingArc);
        glowBoost = 0.2 * flingArc;
      } else {
        const hoverAge = s.age - SOUL_FLING_END;
        riseY = SOUL_PEAK_Y + hoverAge * 0.58 + dissolve * dissolve * 0.65;
        scaleX = 1 - dissolve * 0.1;
        scaleY = 1 + dissolve * 0.18;
        tiltZ = reduced ? 0 : Math.sin(s.age * 5.6 + s.seed) * 0.06 * (1 - dissolve);
      }

      const bobY = reduced ? 0 : Math.sin(s.age * 6.8 + s.seed) * 0.07 * (1 - dissolve);
      placeOnRoute(s.root, this.route, s.fromX + lateralShift, s.fromDistance, riseY + bobY);
      camera.getWorldQuaternion(s.root.quaternion);

      s.plate.scale.set(scaleX, scaleY, 1);
      s.plate.rotation.z = tiltZ;

      const u = s.plate.material.uniforms;
      u.uTime.value = reduced ? 0 : s.age;
      u.uDissolve.value = dissolve;
      u.uWiggleAmp.value = reduced ? 0 : 1;
      u.uOpacity.value = 1;

      const glowAlpha = 1 - dissolve * dissolve;
      const glowPulse = reduced ? 0.2 : 0.22 + 0.07 * Math.sin(s.age * 11 + s.seed);
      s.glow.scale.setScalar(((scaleX + scaleY) * 0.5) * (1.14 + glowBoost) * (1 + dissolve * 0.14));
      s.glow.material.opacity = glowAlpha * glowPulse;
    }
  }

  reset(): void {
    for (const [id, view] of this.hazards) this.dropHazard(id, view);
    for (const [id, view] of this.bubbles) this.dropBubble(id, view);
    for (const p of this.puffs) { p.age = p.life = 1; p.sprite.visible = false; }
    for (const s of this.souls) {
      s.active = false;
      s.soulId = null;
      s.age = 1;
      s.life = 0;
      s.root.visible = false;
      s.root.name = 'loot-soul-idle';
    }
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
    for (const t of [...this.pins.values(), ...this.badges.values(), ...this.ringTextures.values(), ...this.soulTextures.values(), this.glowTexture, this.ringTexture, this.empRingTexture, this.star, this.bolt, this.blast, this.fireBurst, this.iceBurst, this.empBurst, ...this.darkSmokes, this.darkWisp, ...Object.values(this.words)]) t.dispose();
    this.ringGeometry.dispose(); this.pinGeometry.dispose(); this.soulGeometry.dispose(); this.soulGlowGeometry.dispose(); this.iceGeometry.dispose(); this.domeGeometry.dispose(); this.bubbleGeometry.dispose();
    this.iceMaterial.dispose(); this.bubbleMaterial.dispose();
    for (const p of this.puffs) p.sprite.material.dispose();
    for (const s of this.souls) { s.plate.material.dispose(); s.glow.material.dispose(); }
  }
}


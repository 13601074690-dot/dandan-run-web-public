import {
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  OctahedronGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ELEMENT_PALETTES } from '../config/lobby-fx';
import {
  ALL_COLLECTIBLES,
  QUALITY_PALETTE,
  SAFE_COLLECTIBLE_RULES,
  type CollectibleSpec,
  type RedPlaceholderShape,
} from '../config/safe-collectibles';
import type { SafeQuality } from '../config/safe-obstacles';
import type { RouteWorld } from '../game/route';
import type { CollectibleBubble, SafeCollectibles } from '../game/safe-collectibles';
import { createBubbleFilmMaterial } from './bubble-shader';
import { COMIC_INK, createGlowTexture, createRingTexture, createSparkTexture } from './comic-fx-textures';
import { placeOnRoute } from './coords';
import { applyCurvedWorld } from './curved-world';
import { PROP_RAMP } from './prop-models';

/**
 * 保险箱收集品 3D 表现：
 * - 优先使用收集品 GLB，没有正式模型时使用占位几何。
 * - 所有道具统一使用卡通着色（MeshToonMaterial + 4 阶色阶）、略微增亮金属材质与法线外扩黑描边。
 * - 使用与角色专属道具同款的薄膜干涉泡泡包住，从保险箱由小变大浮出并悬停于上方，在泡泡中斜置缓慢自旋。
 */

const templates = new Map<string, Group>();
let preloadPromise: Promise<void> | null = null;
let sharedInkOutline: MeshBasicMaterial | null = null;

function inkOutlineMaterial(): MeshBasicMaterial {
  if (sharedInkOutline) return sharedInkOutline;
  const mat = new MeshBasicMaterial({
    color: COMIC_INK,
    side: BackSide,
    fog: false,
    toneMapped: false,
  });
  applyCurvedWorld(mat);
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed += normal * 0.024;',
    );
  };
  mat.customProgramCacheKey = () => 'collectible-ink-outline-v1';
  sharedInkOutline = mat;
  return mat;
}

function cartoonMetalMaterial(source: Material, quality: SafeQuality): MeshToonMaterial {
  const std = source as MeshStandardMaterial & MeshToonMaterial;
  const map = std.map ?? null;
  const lift = quality === 'gold' ? 1.24 : 1.18;
  const emissiveTint = quality === 'gold' ? 0xfff0c8 : 0xf4e8ff;
  const mat = new MeshToonMaterial({
    map,
    color: map ? new Color(lift, lift, lift) : std.color.clone().multiplyScalar(lift),
    emissive: new Color(emissiveTint),
    emissiveMap: map,
    emissiveIntensity: quality === 'gold' ? 0.28 : 0.22,
    gradientMap: PROP_RAMP,
  });
  applyCurvedWorld(mat);
  return mat;
}

function addOutlineHull(root: Group): void {
  const targets: Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof Mesh && !obj.userData.isOutline) targets.push(obj);
  });
  const outlineMat = inkOutlineMaterial();
  for (const mesh of targets) {
    const hull = new Mesh(mesh.geometry, outlineMat);
    hull.name = `${mesh.name}-ink`;
    hull.userData.isOutline = true;
    hull.frustumCulled = false;
    hull.renderOrder = 1;
    mesh.add(hull);
  }
}

function normalizeUnit(root: Group): void {
  root.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(root);
  const size = box.getSize(new Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  const center = box.getCenter(new Vector3());
  const holder = new Group();
  while (root.children.length) holder.add(root.children[0]);
  holder.position.copy(center).multiplyScalar(-1 / longest);
  holder.scale.multiplyScalar(1 / longest);
  root.add(holder);
  root.updateWorldMatrix(true, true);
}

/** 红色品质 8 档占位模型（卡通增亮红金金属质感 + 统一黑描边）。 */
function buildRedPlaceholder(shape: RedPlaceholderShape): Group {
  const g = new Group();
  g.name = `red-placeholder-${shape}`;
  const crimson = new MeshToonMaterial({
    color: 0xff3b4e,
    emissive: 0x8a0d1c,
    emissiveIntensity: 0.42,
    gradientMap: PROP_RAMP,
  });
  const brightGold = new MeshToonMaterial({
    color: 0xffdf6b,
    emissive: 0x996100,
    emissiveIntensity: 0.36,
    gradientMap: PROP_RAMP,
  });
  const coreGlow = new MeshBasicMaterial({ color: 0xfff0d4, toneMapped: false });
  applyCurvedWorld(crimson);
  applyCurvedWorld(brightGold);
  applyCurvedWorld(coreGlow);

  const put = (geo: BufferGeometry, mat: Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scl: [number, number, number] = [1, 1, 1]) => {
    const m = new Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.set(...scl);
    m.frustumCulled = false;
    g.add(m);
    return m;
  };

  switch (shape) {
    case 'gem':
      put(new OctahedronGeometry(0.46, 0), crimson, [0, 0, 0], [0, 0, 0], [0.88, 1.25, 0.88]);
      put(new TorusGeometry(0.42, 0.055, 8, 20), brightGold, [0, 0, 0], [Math.PI / 2, 0, 0]);
      break;
    case 'bar':
      put(new BoxGeometry(0.88, 0.32, 0.42), crimson);
      put(new BoxGeometry(0.94, 0.1, 0.48), brightGold, [0, -0.14, 0]);
      put(new BoxGeometry(0.28, 0.08, 0.22), coreGlow, [0, 0.18, 0]);
      break;
    case 'prism':
      put(new CylinderGeometry(0.32, 0.38, 0.86, 6), crimson);
      put(new ConeGeometry(0.32, 0.28, 6), brightGold, [0, 0.56, 0]);
      put(new ConeGeometry(0.38, 0.24, 6), brightGold, [0, -0.54, 0], [Math.PI, 0, 0]);
      break;
    case 'cube':
      put(new BoxGeometry(0.64, 0.64, 0.64), crimson);
      put(new BoxGeometry(0.7, 0.14, 0.7), brightGold, [0, 0, 0]);
      put(new BoxGeometry(0.14, 0.7, 0.7), brightGold, [0, 0, 0]);
      put(new OctahedronGeometry(0.22, 0), coreGlow, [0, 0.38, 0]);
      break;
    case 'relic':
      put(new DodecahedronGeometry(0.44, 0), crimson);
      put(new TorusGeometry(0.5, 0.06, 8, 24), brightGold, [0, 0, 0], [Math.PI / 3, 0.4, 0]);
      put(new TorusGeometry(0.5, 0.06, 8, 24), brightGold, [0, 0, 0], [-Math.PI / 3, -0.4, 0]);
      break;
    case 'core':
      put(new IcosahedronGeometry(0.42, 0), crimson);
      for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        put(new TorusGeometry(0.52, 0.048, 8, 24), brightGold, [0, 0, 0], [a, a * 0.7, 0]);
      }
      put(new SphereGeometry(0.18, 12, 10), coreGlow, [0, 0.46, 0]);
      break;
    case 'crown':
      put(new CylinderGeometry(0.48, 0.36, 0.38, 8), brightGold, [0, -0.1, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        put(new ConeGeometry(0.12, 0.32, 5), brightGold, [Math.cos(a) * 0.38, 0.22, Math.sin(a) * 0.38]);
      }
      put(new OctahedronGeometry(0.28, 0), crimson, [0, 0.08, 0], [0, 0, 0], [1, 1.25, 1]);
      break;
    case 'monolith':
      put(new BoxGeometry(0.56, 0.96, 0.36), crimson);
      put(new BoxGeometry(0.66, 0.14, 0.46), brightGold, [0, -0.46, 0]);
      put(new BoxGeometry(0.64, 0.12, 0.44), brightGold, [0, 0.46, 0]);
      put(new OctahedronGeometry(0.22, 0), coreGlow, [0, 0.06, 0.18]);
      break;
  }

  normalizeUnit(g);
  addOutlineHull(g);
  return g;
}

export function preloadSafeCollectibles(): Promise<void> {
  if (preloadPromise) return preloadPromise;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  preloadPromise = Promise.all(
    ALL_COLLECTIBLES.map(async (item) => {
      if (item.asset) {
        try {
          const url = new URL(`./assets/collectibles/${item.asset}.glb`, location.href).href;
          const { scene } = await loader.loadAsync(url);
          const root = new Group();
          root.name = `collectible-template-${item.id}`;
          root.add(scene);
          const materialCache = new WeakMap<Material, MeshToonMaterial>();
          scene.traverse((obj) => {
            if (!(obj instanceof Mesh)) return;
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = false;
            const convert = (m: Material): MeshToonMaterial => {
              let converted = materialCache.get(m);
              if (!converted) {
                converted = cartoonMetalMaterial(m, item.quality);
                materialCache.set(m, converted);
              }
              return converted;
            };
            obj.material = Array.isArray(obj.material) ? obj.material.map(convert) : convert(obj.material);
          });
          normalizeUnit(root);
          addOutlineHull(root);
          templates.set(item.id, root);
        } catch (error) {
          console.warn(`[collectibles] ${item.id} failed to load, using placeholder`, error);
          templates.set(item.id, buildRedPlaceholder(item.placeholder ?? 'gem'));
        }
      } else {
        templates.set(item.id, buildRedPlaceholder(item.placeholder ?? 'gem'));
      }
    }),
  ).then(() => undefined);
  return preloadPromise;
}

export function safeCollectibleTemplates(): Group[] {
  return [...templates.values()];
}

function createCollectibleModel(item: CollectibleSpec): Group {
  const tpl = templates.get(item.id);
  const model = tpl ? tpl.clone(true) : buildRedPlaceholder(item.placeholder ?? 'gem');
  model.scale.setScalar(SAFE_COLLECTIBLE_RULES.modelSize);
  return model;
}

type BubbleView = {
  root: Group;
  spin: Group;
  tilt: Group;
  bubble: Mesh;
  glow: Sprite;
  sparkles: Sprite[];
};
type Pop = { mesh: Mesh; age: number; material: ShaderMaterial };
type Puff = { sprite: Sprite; origin: Vector3; velocity: Vector3; age: number; life: number; size: number; spin: number };

function dropletTexture(fill: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = COMIC_INK;
  ctx.beginPath(); ctx.arc(32, 32, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(32, 32, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(26, 25, 6, 0, Math.PI * 2); ctx.fill();
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export class SafeCollectibleVisuals {
  readonly group = new Group();
  private readonly views = new Map<number, BubbleView>();
  private readonly filmGeometry = new SphereGeometry(0.92, 48, 28);
  private readonly filmMaterials: Record<SafeQuality, ShaderMaterial>;
  private readonly glowTexture = createGlowTexture();
  private readonly ringTexture = createRingTexture();
  private readonly sparkleTextures: Record<SafeQuality, CanvasTexture>;
  private readonly dropletTextures: Record<SafeQuality, CanvasTexture>;
  private readonly pops: Pop[] = [];
  private readonly puffs: Puff[] = [];
  private readonly anchor = new Group();

  constructor(scene: Scene, private readonly route: RouteWorld) {
    this.group.name = '保险箱收集品泡泡';
    scene.add(this.group);
    this.filmMaterials = {
      purple: createBubbleFilmMaterial(QUALITY_PALETTE.purple.color, 1.1),
      gold: createBubbleFilmMaterial(QUALITY_PALETTE.gold.color, 2.3),
      red: createBubbleFilmMaterial(QUALITY_PALETTE.red.color, 3.7),
    };
    this.sparkleTextures = {
      purple: createSparkTexture('star', { ...ELEMENT_PALETTES.blast, light: '#f6dfff', mid: '#c06bff', dark: '#3f116e' }),
      gold: createSparkTexture('star', { ...ELEMENT_PALETTES.fire, light: '#fff9cc', mid: '#ffd23a', dark: '#7a4500' }),
      red: createSparkTexture('star', { ...ELEMENT_PALETTES.fire, light: '#ffe3e6', mid: '#ff3b4e', dark: '#6d0815' }),
    };
    this.dropletTextures = {
      purple: dropletTexture('#f0d4ff'),
      gold: dropletTexture('#fff0b3'),
      red: dropletTexture('#ffd1d6'),
    };
    for (let i = 0; i < 40; i++) {
      const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 6;
      this.group.add(sprite);
      this.puffs.push({ sprite, origin: new Vector3(), velocity: new Vector3(), age: 1, life: 0, size: 1, spin: 0 });
    }
  }

  private ensureView(b: CollectibleBubble): BubbleView {
    let view = this.views.get(b.id);
    if (view) return view;
    const quality = b.item.quality;
    const palette = QUALITY_PALETTE[quality];
    const root = new Group();
    root.name = `safe-collectible-${b.item.id}-${b.id}`;

    // 外层旋转 + 内层斜置：道具在泡泡中斜置缓慢自旋，兼顾扁平类（桂冠/金币/八音盒）与立式道具的可读性。
    const spin = new Group();
    const tilt = new Group();
    tilt.rotation.set(0.62, 0, -0.32);
    const model = createCollectibleModel(b.item);
    tilt.add(model);
    spin.add(tilt);

    const bubble = new Mesh(this.filmGeometry, this.filmMaterials[quality]);
    bubble.renderOrder = 4;

    const glow = new Sprite(new SpriteMaterial({
      map: this.glowTexture,
      color: new Color(palette.glow),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      opacity: 0.28,
      toneMapped: false,
    }));
    glow.scale.setScalar(1.55);

    const sparkles = [0, 1, 2].map(() => {
      const s = new Sprite(new SpriteMaterial({
        map: this.sparkleTextures[quality],
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }));
      root.add(s);
      return s;
    });

    root.add(glow, spin, bubble);
    this.group.add(root);
    view = { root, spin, tilt, bubble, glow, sparkles };
    this.views.set(b.id, view);
    return view;
  }

  private dropView(id: number, view: BubbleView): void {
    view.root.removeFromParent();
    view.glow.material.dispose();
    for (const s of view.sparkles) s.material.dispose();
    this.views.delete(id);
  }

  private emit(map: CanvasTexture, at: Vector3, size: number, life: number, velocity: [number, number, number], color = 0xffffff, additive = false): Puff | null {
    const puff = this.puffs.find((p) => p.age >= p.life);
    if (!puff) return null;
    puff.age = 0;
    puff.life = life;
    puff.size = size;
    puff.spin = 0;
    puff.origin.copy(at);
    puff.velocity.set(...velocity);
    const m = puff.sprite.material;
    m.map = map;
    m.color.setHex(color);
    m.opacity = 1;
    m.rotation = (Math.random() - 0.5) * 0.6;
    m.blending = additive ? AdditiveBlending : 1;
    m.needsUpdate = true;
    puff.sprite.position.copy(at);
    puff.sprite.scale.setScalar(size * 0.45);
    puff.sprite.visible = true;
    return puff;
  }

  /** 跳起拾取破泡：薄膜鼓胀破裂 + 品质光环 + 水珠 + 星芒。 */
  collectBurst(bubble: CollectibleBubble, reduced: boolean): Vector3 {
    placeOnRoute(this.anchor, this.route, bubble.x, bubble.distance, bubble.y);
    const at = this.anchor.position.clone();
    const quality = bubble.item.quality;
    const palette = QUALITY_PALETTE[quality];

    const s = SAFE_COLLECTIBLE_RULES.bubbleScale;
    this.emit(this.glowTexture, at, 1.85 * s, 0.26, [0, 0.16, 0], palette.glow, true);
    this.emit(this.ringTexture, at, 2.2 * s, 0.28, [0, 0, 0], palette.color, false);

    const material = this.filmMaterials[quality].clone();
    const pop = new Mesh(this.filmGeometry, material);
    pop.position.copy(at);
    pop.scale.setScalar(s);
    pop.renderOrder = 4;
    this.group.add(pop);
    this.pops.push({ mesh: pop, age: 0, material });

    if (!reduced) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const speed = 2.4 + (i % 3) * 0.75;
        this.emit(
          this.dropletTextures[quality],
          at,
          (0.18 + (i % 3) * 0.04) * s,
          0.42 + (i % 3) * 0.05,
          [Math.cos(a) * speed * 0.8 * s, (Math.sin(a) * 2.0 + 1.4) * s, Math.sin(a * 1.7) * 1.4 * s],
          0xffffff,
          false,
        );
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const p = this.emit(
          this.sparkleTextures[quality],
          at,
          0.42 * s,
          0.52,
          [Math.cos(a) * 2.5 * s, (1.5 + (i % 2) * 0.6) * s, Math.sin(a) * 2.2 * s],
          0xffffff,
          false,
        );
        if (p) p.spin = (i % 2 ? 1 : -1) * 5;
      }
    }
    return at;
  }

  update(state: SafeCollectibles, dt: number, reduced: boolean): void {
    const t = state.clock;
    for (const mat of Object.values(this.filmMaterials)) mat.uniforms.uTime.value = reduced ? 0 : t;

    const live = new Set<number>();
    for (const b of state.bubbles) {
      live.add(b.id);
      const view = this.ensureView(b);
      const age = Math.max(0, t - b.born);
      const rise = Math.min(1, age / SAFE_COLLECTIBLE_RULES.riseSeconds);
      // 弹性浮出：由小变大冲出保险箱并略微过冲后回稳悬停。
      const easedRise = 1 - Math.pow(1 - rise, 3);
      const scalePop = rise < 1
        ? 0.06 + 0.94 * (1 - Math.pow(1 - rise, 3) * Math.cos(rise * 5.2))
        : 1;
      const bob = reduced ? 0 : Math.sin(t * 2.5 + b.id * 1.3) * 0.12 * easedRise;
      const currentY = b.startY + (b.y - b.startY) * easedRise + bob;
      placeOnRoute(view.root, this.route, b.x, b.distance, currentY);
      view.root.scale.setScalar(Math.max(0.05, scalePop) * SAFE_COLLECTIBLE_RULES.bubbleScale);
      view.spin.rotation.y = reduced ? 0.55 : 0.55 + t * SAFE_COLLECTIBLE_RULES.spinSpeed;
      view.glow.material.opacity = (0.24 + (reduced ? 0 : Math.sin(t * 4.4 + b.id) * 0.08)) * Math.min(1, age * 4);
      view.sparkles.forEach((s, i) => {
        const a = t * (1.35 + i * 0.22) + i * 2.09;
        const pulse = (t * 0.95 + i / 3) % 1;
        s.position.set(Math.cos(a) * 0.84, Math.sin(a * 1.3) * 0.48 + 0.06, Math.sin(a) * 0.84);
        s.scale.setScalar(((reduced ? 0.24 : 0.3 * Math.sin(Math.PI * pulse)) + 0.03) * easedRise);
        s.material.rotation = a;
      });
    }

    for (const [id, view] of this.views) {
      if (!live.has(id)) this.dropView(id, view);
    }

    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i];
      pop.age += dt;
      const p = pop.age / 0.22;
      pop.mesh.scale.setScalar((1 + 0.36 * Math.sin(Math.min(1, p) * Math.PI * 0.5)) * SAFE_COLLECTIBLE_RULES.bubbleScale);
      pop.material.uniforms.uFade.value = 1 - Math.min(1, p);
      pop.material.uniforms.uSquash.value = -0.1 * Math.sin(Math.min(1, p) * Math.PI);
      if (p >= 1) {
        pop.mesh.removeFromParent();
        pop.material.dispose();
        this.pops.splice(i, 1);
      }
    }

    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const k = Math.min(1, p.age / p.life);
      p.sprite.visible = k < 1;
      p.sprite.position.copy(p.origin).addScaledVector(p.velocity, p.age);
      p.velocity.y -= dt * 3.8;
      p.sprite.scale.setScalar(p.size * (0.48 + 0.78 * (1 - (1 - k) ** 3)));
      p.sprite.material.opacity = 1 - Math.max(0, (k - 0.3) / 0.7) ** 1.15;
      if (p.spin) p.sprite.material.rotation += p.spin * dt;
    }
  }

  reset(): void {
    for (const [id, view] of this.views) this.dropView(id, view);
    for (const pop of this.pops) {
      pop.mesh.removeFromParent();
      pop.material.dispose();
    }
    this.pops.length = 0;
    for (const p of this.puffs) {
      p.age = p.life = 1;
      p.sprite.visible = false;
    }
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
    this.filmGeometry.dispose();
    for (const m of Object.values(this.filmMaterials)) m.dispose();
    this.glowTexture.dispose();
    this.ringTexture.dispose();
    for (const t of Object.values(this.sparkleTextures)) t.dispose();
    for (const t of Object.values(this.dropletTextures)) t.dispose();
    for (const p of this.puffs) p.sprite.material.dispose();
  }
}

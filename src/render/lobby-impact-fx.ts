import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  Euler,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  OctahedronGeometry,
  Quaternion,
  Sprite,
  SRGBColorSpace,
  SpriteMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
  CanvasTexture,
  type PerspectiveCamera,
} from 'three';
import { CORROSION, ELEMENT_PALETTES, ELEMENT_WORDS, EMP_EXPLOSION_PALETTE, LOBBY_FX, sfxGlyphs, type ElementPalette, type PropElement } from '../config/lobby-fx';
import {
  COMIC_INK,
  createGooBubbleTexture,
  createGooDripTexture,
  createGooSplatTexture,
  createBurstTexture,
  createGlowTexture,
  createRingTexture,
  createSparkTexture,
  createWordTexture,
  drawWord,
  type SparkKind,
} from './comic-fx-textures';
import { PROP_RAMP } from './prop-models';

/**
 * Glass-corridor impact feedback for the lobby (v0.15).
 *
 * Every can lands round the corner, in the passage to the glass corridor, so
 * the hall only sees what spills out of the passage mouth (`LOBBY_FX.anchor`):
 * - a light spill in the element colour (read by the screenprint pass),
 * - toon smoke / fire / frost puffs, ice shards and debris with fat ink hulls,
 * - an extruded comic burst plate, a speed-line ring and an SFX word,
 * - a slight lens shake on the big beats (the DOM never shakes).
 * Small hits fire on every landing; big bursts rotate ice → fire → blast at
 * most once per `LOBBY_FX.bigInterval`.
 */
const ELEMENTS: readonly PropElement[] = ['ice', 'fire', 'blast'];

interface Puff {
  mesh: Mesh;
  material: MeshToonMaterial;
  active: boolean;
  age: number;
  life: number;
  delay: number;
  size: number;
  velocity: Vector3;
  drag: number;
  rise: number;
  glow: number;
  /** Constant self-light so the toon shadow band keeps the element hue instead of going grey. */
  base: number;
  ramp: readonly Color[];
}

interface Shard {
  mesh: Mesh;
  material: MeshToonMaterial;
  active: boolean;
  age: number;
  life: number;
  size: Vector3;
  velocity: Vector3;
  spin: Vector3;
  gravity: number;
}

interface Flake {
  sprite: Sprite;
  material: SpriteMaterial;
  active: boolean;
  age: number;
  life: number;
  delay: number;
  size: number;
  velocity: Vector3;
  spin: number;
  gravity: number;
}

interface Plate {
  sprite: Sprite;
  material: SpriteMaterial;
  active: boolean;
  age: number;
  size: number;
  spin: number;
}

/** 特特's corrosive goo left on the passage mouth (see `CORROSION`). */
interface Goo {
  sprite: Sprite;
  material: SpriteMaterial;
  kind: 'splat' | 'drip' | 'bubble' | 'drop';
  active: boolean;
  age: number;
  delay: number;
  /** Visible seconds, fade included. */
  life: number;
  /** Splat / bubble / drop diameter, drip width (m). */
  size: number;
  /** Drip: final length (m). Bubble: age at which it pops (s). */
  length: number;
  /** Splats fly from `from` to `home` as they land; drops start at `home` and fly on `velocity`. */
  home: Vector3;
  from: Vector3;
  velocity: Vector3;
  spin: number;
}

/** Second goo core, offset from the main one (burst diameters, screen right / up): lower-left of the burst. */
const SECOND_CORE = { side: 0.1, lift: -0.78 } as const;

/** 特特's word keeps the blast face but extrudes in the goo ink, tying it to the stain. */
const TETE_WORD_PALETTE: ElementPalette = { ...ELEMENT_PALETTES.blast, dark: CORROSION.inks.mid };

function wordPalette(element: PropElement): ElementPalette {
  return element === 'blast' ? TETE_WORD_PALETTE : ELEMENT_PALETTES[element];
}

function ramp(...hex: string[]): Color[] {
  return hex.map((value) => new Color(value));
}

const PUFF_RAMPS: Record<string, readonly Color[]> = {
  blast: ramp('#ffffff', '#fff07a', '#ffbf1f', '#ff6a1f', '#8b8590', '#57525e'),
  emp: ramp(EMP_EXPLOSION_PALETTE.core, EMP_EXPLOSION_PALETTE.light, EMP_EXPLOSION_PALETTE.mid, EMP_EXPLOSION_PALETTE.dark, '#6860a4', '#4c476e'),
  fire: ramp('#fff8c2', '#ffd43a', '#ff8a17', '#e0331c', '#5a2c2a', '#3a2828'),
  ice: ramp('#ffffff', '#dffbff', '#a8efff', '#6fd3ff', '#bdeaff'),
  smoke: ramp('#8f8a96', '#6f6a78', '#56525f', '#46424e'),
  // Corrosion sizzle off 特特's goo: the stain inks, lifting into a grey-mauve.
  goo: ramp(CORROSION.inks.sheen, CORROSION.inks.mid, '#56404f', '#4a3f48'),
};

/** Self-light per ramp (fx1: frost puffs read as grey snowballs without it). */
const PUFF_BASE = new Map<readonly Color[], number>([
  [PUFF_RAMPS.blast, 0.22],
  [PUFF_RAMPS.emp, 0.22],
  [PUFF_RAMPS.fire, 0.2],
  [PUFF_RAMPS.ice, 0.46],
  [PUFF_RAMPS.smoke, 0],
  [PUFF_RAMPS.goo, 0.12],
]);

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

function easeOutBack(t: number): number {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function sampleRamp(colors: readonly Color[], u: number, out: Color): Color {
  const scaled = Math.min(0.9999, Math.max(0, u)) * (colors.length - 1);
  const index = Math.floor(scaled);
  return out.copy(colors[index]).lerp(colors[index + 1], scaled - index);
}

export class LobbyImpactFx {
  readonly group = new Group();
  /** Where the bursts go off this frame (see `placeAnchor`). */
  private readonly anchor = new Vector3(LOBBY_FX.anchor.x, LOBBY_FX.anchor.y, LOBBY_FX.anchor.z);
  private readonly wideAnchor = new Vector3();
  private readonly jamb = new Vector3();
  private readonly flashSource = new Vector3(LOBBY_FX.flashSource.x, LOBBY_FX.flashSource.y, LOBBY_FX.flashSource.z);
  private readonly spill = new Vector3(LOBBY_FX.spill.x, LOBBY_FX.spill.y, LOBBY_FX.spill.z).normalize();
  // Detail 2 (320 faces): detail 1 left polygonal toon bands, so the big
  // blast lobes read as faceted rocks (fx1 desktop).
  private readonly puffGeometry: BufferGeometry = new IcosahedronGeometry(1, 2);
  private readonly shardGeometry: BufferGeometry = new OctahedronGeometry(1, 0);
  private readonly chunkGeometry: BufferGeometry = new BoxGeometry(1, 0.72, 0.84);
  private readonly hullMaterial = new MeshBasicMaterial({ color: COMIC_INK, side: BackSide });
  private readonly puffs: Puff[] = [];
  private readonly shards: Shard[] = [];
  private readonly flakes: Flake[] = [];
  private readonly bursts: Plate[] = [];
  private readonly rings: Plate[] = [];
  private readonly words: Plate[] = [];
  private readonly burstTextures: Record<PropElement, CanvasTexture>;
  private readonly wordTextures: Record<PropElement, CanvasTexture[]>;
  private readonly sparkTextures: Record<SparkKind, CanvasTexture>;
  private readonly ringTexture: CanvasTexture;
  private empTextures: { burst: CanvasTexture; ring: CanvasTexture; spark: CanvasTexture } | null = null;
  private readonly glowTexture: CanvasTexture;
  private readonly gooSplatTextures: CanvasTexture[];
  private readonly gooDripTexture: CanvasTexture;
  private readonly gooBubbleTexture: CanvasTexture;
  private readonly goo: Goo[] = [];
  private gooCursor = 0;
  private readonly glow: Sprite;
  private readonly wordAnchor = new Vector3();
  private readonly right = new Vector3(0, 0, 1);
  private readonly up = new Vector3(0, 1, 0);
  private readonly toward = new Vector3(-1, 0, 0);
  private readonly scratch = new Vector3();
  private readonly scratchColor = new Color();
  private readonly shakeEuler = new Euler();
  private readonly flashColorValue = new Color(0, 0, 0);
  private time = 0;
  private lastBig = -10;
  private lastSmall = -10;
  private rotation = 0;
  private wordCursor: Record<PropElement, number> = { ice: 0, fire: 0, blast: 0 };
  private burstDiameter = 2.2;
  private depth = 7.5;
  private flashStrengthValue = 0;
  private shakeAge = 1e3;
  private shakeAmplitude = 0;
  private reducedMotion = false;
  private enabled = true;
  private warmed = 0;
  /**
   * 2026-11-15 跑局模式（DANDAN-2 1.e：三人专属道具与障碍道具用大厅这套美式爆炸）：
   * 不再按大厅镜头找通道口，每次 `burstAt` 给出世界坐标与直径。
   */
  private world = false;

  constructor(options: { world?: boolean } = {}) {
    this.world = options.world ?? false;
    this.group.name = options.world ? 'run-impact-fx' : 'lobby-impact-fx';
    this.burstTextures = {
      ice: createBurstTexture('ice', ELEMENT_PALETTES.ice, 0x1ce),
      fire: createBurstTexture('fire', ELEMENT_PALETTES.fire, 0xf1e),
      blast: createBurstTexture('blast', ELEMENT_PALETTES.blast, 0xb0a),
    };
    this.wordTextures = {
      ice: ELEMENT_WORDS.ice.map((word, i) => createWordTexture(word, ELEMENT_PALETTES.ice, -0.08 + i * 0.12)),
      fire: ELEMENT_WORDS.fire.map((word, i) => createWordTexture(word, ELEMENT_PALETTES.fire, -0.1 + i * 0.14)),
      blast: ELEMENT_WORDS.blast.map((word, i) => createWordTexture(word, TETE_WORD_PALETTE, -0.12 + i * 0.16)),
    };
    this.gooSplatTextures = [createGooSplatTexture(CORROSION.inks, 0x6005), createGooSplatTexture(CORROSION.inks, 0x7ac1)];
    this.gooDripTexture = createGooDripTexture(CORROSION.inks);
    this.gooBubbleTexture = createGooBubbleTexture(CORROSION.inks);
    this.sparkTextures = {
      star: createSparkTexture('star', ELEMENT_PALETTES.ice),
      ember: createSparkTexture('ember', ELEMENT_PALETTES.fire),
      bolt: createSparkTexture('bolt', ELEMENT_PALETTES.blast),
    };
    this.ringTexture = createRingTexture();
    this.glowTexture = createGlowTexture();

    // The SFX face needs the KN Bobohei subset; redraw once it has loaded.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.load) {
      void fonts.load('200px "KN Bobohei"', sfxGlyphs()).then(() => this.redrawWords()).catch(() => undefined);
    }

    for (let i = 0; i < 36; i += 1) this.puffs.push(this.createPuff());
    for (let i = 0; i < 20; i += 1) this.shards.push(this.createShard());
    for (let i = 0; i < 36; i += 1) this.flakes.push(this.createFlake());
    for (let i = 0; i < 3; i += 1) {
      this.bursts.push(this.createPlate(this.burstTextures.blast, 4, false));
      this.rings.push(this.createPlate(this.ringTexture, 5, false));
      // The SFX word is lettering on the page: always on top of the puffs
      // (fx1 had the blast lobes swallow "嘭!").
      this.words.push(this.createPlate(this.wordTextures.blast[0], 8, false, true));
    }
    // One blast's worth of goo, twice over (a blast every ~3.75 s, each stain lives 2.6 s).
    const perBlast = 2 + CORROSION.satellites + CORROSION.drips + CORROSION.bubbles;
    // Plus loose drops flung by blasts and 特特's small landings (~0.6 s each).
    for (let i = 0; i < perBlast * 2 + 12; i += 1) this.goo.push(this.createGoo());
    // Soft additive bloom at the passage mouth, pulsing with the spill.
    this.glow = new Sprite(new SpriteMaterial({
      map: this.glowTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }));
    this.glow.renderOrder = 3;
    this.glow.visible = false;
    this.group.add(this.glow);
  }

  /** Current hall light spill (linear RGB, already scaled by strength). */
  get flashStrength(): number {
    return this.enabled ? this.flashStrengthValue : 0;
  }

  get flashColor(): Color {
    return this.flashColorValue;
  }

  /** Spill centre in screen UV (may sit outside 0..1: the light comes from off-screen). */
  flashCenter(camera: PerspectiveCamera, out: Vector2): Vector2 {
    this.scratch.copy(this.flashSource).project(camera);
    return out.set(this.scratch.x * 0.5 + 0.5, this.scratch.y * 0.5 + 0.5);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) this.shakeAge = 1e3;
  }

  /** Off while the select close-up or the attract title owns the frame. */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  clear(): void {
    for (const puff of this.puffs) { puff.active = false; puff.mesh.visible = false; }
    for (const shard of this.shards) { shard.active = false; shard.mesh.visible = false; }
    for (const flake of this.flakes) { flake.active = false; flake.sprite.visible = false; }
    for (const plate of [...this.bursts, ...this.rings, ...this.words]) {
      plate.active = false;
      plate.sprite.visible = false;
    }
    for (const goo of this.goo) { goo.active = false; goo.sprite.visible = false; }
    for (const m of this.mists) { m.active = false; m.sprite.visible = false; }
    this.glow.visible = false;
    this.flashStrengthValue = 0;
    this.shakeAge = 1e3;
  }

  /** One can landed in the corridor. */
  trigger(element: PropElement): void {
    if (!this.enabled) return;
    this.smallHit(element);
    const expected = ELEMENTS[this.rotation % ELEMENTS.length];
    const since = this.time - this.lastBig;
    if (since >= LOBBY_FX.bigInterval && (element === expected || since > LOBBY_FX.bigInterval + 0.6)) {
      this.lastBig = this.time;
      this.rotation = ELEMENTS.indexOf(element) + 1;
      this.bigBurst(element);
    }
  }

  /**
   * 跑局：在世界坐标 `at` 炸一个大爆（直径 `diameter` 米）。`goo` = 特特的黑紫腐蚀粘液，
   * `mist` = 额外的寒气团数量（氮氮：冷气向四周慢慢散开、上浮）。
   */
  burstAt(element: PropElement, at: Vector3, diameter: number, options: { goo?: boolean; mist?: number; shake?: boolean; palette?: 'emp' } = {}): void {
    if (!this.enabled) return;
    this.anchor.copy(at);
    this.flashSource.copy(at);
    this.burstDiameter = diameter;
    this.spill.set(0, 0.7, 0).addScaledVector(this.toward, 0.7).normalize();
    this.lastBig = this.time;
    this.bigBurst(element, options.goo ?? element === 'blast', options.shake ?? true, options.palette === 'emp');
    if (options.mist) this.spawnMist(options.mist);
  }

  /** 跑局：持续冒寒气（冻住的疾风、冻住的阻碍道具）。 */
  mist(at: Vector3, diameter: number, count = 2): void {
    if (!this.enabled) return;
    this.anchor.copy(at);
    this.burstDiameter = diameter;
    this.spawnMist(count);
  }

  /** 寒气：半透明白青色软雾团，向四周慢慢铺开、上浮、变大变淡（不是实心雪球）。 */
  private readonly mists: Array<{ sprite: Sprite; material: SpriteMaterial; active: boolean; age: number; life: number; delay: number; size: number; velocity: Vector3 }> = [];
  private mistTexture: CanvasTexture | null = null;
  private takeMist() {
    if (!this.mistTexture) {
      // 美式漫画寒气：淡青云团 + 蓝色描边 + 白高光 + 两道卷曲气流，白地面上也看得见
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const lobes: Array<[number, number, number]> = [[64, 74, 30], [40, 66, 22], [88, 64, 24], [62, 48, 24], [80, 84, 18], [46, 86, 17]];
      const blob = (pad: number) => { g.beginPath(); for (const [x, y, r] of lobes) { g.moveTo(x + r + pad, y); g.arc(x, y, r + pad, 0, Math.PI * 2); } };
      blob(4); g.fillStyle = 'rgba(46,130,196,.9)'; g.fill();
      blob(0); g.fillStyle = 'rgba(196,242,255,.95)'; g.fill();
      g.beginPath(); g.ellipse(54, 50, 14, 7, -.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill();
      g.strokeStyle = 'rgba(46,130,196,.85)'; g.lineWidth = 3.5; g.lineCap = 'round';
      g.beginPath(); g.arc(70, 70, 12, Math.PI * .1, Math.PI * 1.3); g.stroke();
      g.beginPath(); g.arc(44, 74, 8, Math.PI * 1.1, Math.PI * 2.2); g.stroke();      this.mistTexture = new CanvasTexture(c);
      this.mistTexture.colorSpace = SRGBColorSpace;
    }
    let m = this.mists.find((x) => !x.active);
    if (!m) {
      if (this.mists.length >= 40) m = this.mists.reduce((o, x) => (x.age > o.age ? x : o), this.mists[0]);
      else {
        const material = new SpriteMaterial({ map: this.mistTexture, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
        const sprite = new Sprite(material);
        sprite.renderOrder = 5;
        sprite.visible = false;
        this.group.add(sprite);
        m = { sprite, material, active: false, age: 0, life: 1, delay: 0, size: 1, velocity: new Vector3() };
        this.mists.push(m);
      }
    }
    return m;
  }

  private stepMists(dt: number): void {
    for (const m of this.mists) {
      if (!m.active) continue;
      if (m.delay > 0) { m.delay -= dt; continue; }
      m.age += dt;
      const u = m.age / m.life;
      if (u >= 1) { m.active = false; m.sprite.visible = false; continue; }
      m.sprite.visible = true;
      m.velocity.multiplyScalar(Math.exp(-1.4 * dt));
      m.sprite.position.addScaledVector(m.velocity, dt);
      m.sprite.position.y += dt * m.size * 0.25;
      m.sprite.scale.setScalar(m.size * (0.6 + u * 1.6));
      m.material.opacity = Math.min(1, u * 6) * Math.min(1, (1 - u) * 2.2) * 0.9;
      m.material.rotation += dt * 0.3;
    }
  }

  private spawnMist(count: number): void {
    const d = this.burstDiameter;
    for (let i = 0; i < count * 2; i += 1) {
      const m = this.takeMist();
      m.active = true; m.age = 0; m.delay = i * 0.03; m.life = 1.2 + Math.random() * 1.2; m.size = d * (0.22 + Math.random() * 0.2);
      this.around(m.sprite.position, (Math.random() - 0.5) * 0.5, (Math.random() - 0.7) * 0.2, (Math.random() - 0.5) * 0.3);
      m.velocity.set(Math.random() - 0.5, 0.05, Math.random() - 0.5).normalize().multiplyScalar(d * (0.5 + Math.random() * 0.6));
      m.material.rotation = Math.random() * 6.28;
      m.material.opacity = 0;
      m.sprite.visible = false;
    }
    for (let i = 0; i < Math.ceil(count / 2); i += 1) this.spawnFlake('ice', 0, 0.9, i * 0.05);
  }

  /** Inspection aid for probes: fire a big burst now, ignoring the cadence. */
  debugBurst(element: PropElement): void {
    if (!this.enabled) return;
    this.lastBig = this.time;
    this.rotation = ELEMENTS.indexOf(element) + 1;
    this.bigBurst(element);
  }

  debugState(): Record<string, unknown> {
    return {
      enabled: this.enabled,
      flash: +this.flashStrengthValue.toFixed(3),
      shake: this.shakeAge < LOBBY_FX.shakeSeconds,
      puffs: this.puffs.filter((puff) => puff.active).length,
      shards: this.shards.filter((shard) => shard.active).length,
      flakes: this.flakes.filter((flake) => flake.active).length,
      bursts: this.bursts.filter((plate) => plate.active).length,
      goo: this.goo.filter((goo) => goo.active && goo.delay <= 0).length,
      diameter: +this.burstDiameter.toFixed(3),
      depth: +this.depth.toFixed(3),
    };
  }

  /**
   * Lens shake for this frame, as a local rotation to post-multiply onto the
   * camera. Returns false when there is nothing to apply.
   */
  shakeRotation(out: Quaternion): boolean {
    if (!this.enabled || this.reducedMotion || this.shakeAge >= LOBBY_FX.shakeSeconds) return false;
    const envelope = (1 - this.shakeAge / LOBBY_FX.shakeSeconds) ** 2;
    const a = this.shakeAmplitude * envelope;
    const t = this.time;
    const yaw = a * (Math.sin(t * 53) * 0.62 + Math.sin(t * 91 + 1.7) * 0.38);
    const pitch = a * 0.75 * (Math.sin(t * 67 + 0.6) * 0.6 + Math.sin(t * 41 + 2.1) * 0.4);
    const roll = a * 0.45 * Math.sin(t * 47 + 1.1);
    out.setFromEuler(this.shakeEuler.set(pitch, yaw, roll, 'YXZ'));
    return true;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.time += dt;
    this.shakeAge += dt;
    this.flashStrengthValue *= Math.exp(-LOBBY_FX.flashDecay * dt);
    if (this.flashStrengthValue < 0.002) this.flashStrengthValue = 0;
    this.frame(camera);
    if (this.warmed < 2) this.prewarm();

    for (const puff of this.puffs) if (puff.active) this.stepPuff(puff, dt);
    for (const shard of this.shards) if (shard.active) this.stepShard(shard, dt);
    for (const flake of this.flakes) if (flake.active) this.stepFlake(flake, dt);
    for (const plate of this.bursts) if (plate.active) this.stepBurst(plate, dt);
    for (const plate of this.rings) if (plate.active) this.stepRing(plate, dt);
    for (const plate of this.words) if (plate.active) this.stepWord(plate, dt, camera);
    for (const goo of this.goo) if (goo.active) this.stepGoo(goo, dt);
    this.stepMists(dt);

    const strength = this.flashStrength;
    this.glow.visible = strength > 0.01;
    if (this.glow.visible) {
      const material = this.glow.material as SpriteMaterial;
      material.color.copy(this.flashColorValue);
      material.opacity = Math.min(1, strength * 1.1);
      this.glow.position.copy(this.anchor).addScaledVector(this.right, this.burstDiameter * 0.22);
      this.glow.scale.setScalar(this.burstDiameter * (1.1 + strength * 0.6));
    }
  }

  dispose(): void {
    this.puffGeometry.dispose();
    this.shardGeometry.dispose();
    this.chunkGeometry.dispose();
    this.hullMaterial.dispose();
    for (const puff of this.puffs) puff.material.dispose();
    for (const shard of this.shards) shard.material.dispose();
    for (const flake of this.flakes) flake.material.dispose();
    for (const plate of [...this.bursts, ...this.rings, ...this.words]) plate.material.dispose();
    for (const goo of this.goo) goo.material.dispose();
    for (const map of this.gooSplatTextures) map.dispose();
    this.gooDripTexture.dispose();
    this.gooBubbleTexture.dispose();
    (this.glow.material as SpriteMaterial).dispose();
    for (const element of ELEMENTS) {
      this.burstTextures[element].dispose();
      for (const map of this.wordTextures[element]) map.dispose();
    }
    for (const map of Object.values(this.sparkTextures)) map.dispose();
    this.ringTexture.dispose();
    if (this.empTextures) for (const texture of Object.values(this.empTextures)) texture.dispose();
    this.glowTexture.dispose();
  }

  /** Screen-relative axes and the burst size at the anchor depth. */
  private frame(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    this.right.set(e[0], e[1], e[2]).normalize();
    this.up.set(e[4], e[5], e[6]).normalize();
    this.toward.set(e[8], e[9], e[10]).normalize();
    if (this.world) return;
    this.placeAnchor(camera);
    // `toward` is the camera's local +Z (back towards the viewer), so the
    // anchor's view depth is the negated projection on it.
    this.scratch.copy(this.anchor).sub(camera.position);
    this.depth = Math.max(1, -this.scratch.dot(this.toward));
    const viewHeight = 2 * this.depth * Math.tan((camera.fov * Math.PI) / 360);
    const basis = Math.min(camera.aspect, LOBBY_FX.burstBasis);
    this.burstDiameter = LOBBY_FX.burstScreen * basis * viewHeight;
  }

  /**
   * Burst position for this lens: inside the passage behind its near jamb
   * when the lens sees the jamb (desktop: the wall hides part of the burst),
   * otherwise the passage mouth in the hall (`LOBBY_FX.anchor`, phone).
   */
  private placeAnchor(camera: PerspectiveCamera): void {
    const { jamb, inset, height, behind, wideFrom, wideTo } = LOBBY_FX.passage;
    this.anchor.set(LOBBY_FX.anchor.x, LOBBY_FX.anchor.y, LOBBY_FX.anchor.z);
    this.jamb.set(jamb.x + inset, height, jamb.z);
    const edge = this.scratch.copy(this.jamb).project(camera).x;
    const wide = 1 - smooth(wideFrom, wideTo, edge);
    if (wide <= 0) return;
    const sight = this.jamb.sub(camera.position);
    const reach = sight.length();
    this.wideAnchor.copy(camera.position).addScaledVector(sight.normalize(), reach + behind);
    this.anchor.lerp(this.wideAnchor, wide);
  }

  /**
   * Compile every FX program on the first two lobby frames (the attract
   * title already renders the hall): one piece of each kind is drawn at a
   * near-zero scale, then hidden again unless a real hit claimed it.
   */
  private prewarm(): void {
    this.warmed += 1;
    const pieces: Array<[{ visible: boolean; position: Vector3; scale: Vector3 }, () => boolean]> = [
      [this.puffs[0].mesh, () => this.puffs[0].active],
      [this.shards[0].mesh, () => this.shards[0].active],
      [this.flakes[0].sprite, () => this.flakes[0].active],
      [this.bursts[0].sprite, () => this.bursts[0].active],
      [this.glow, () => this.flashStrength > 0.01],
    ];
    for (const [piece, busy] of pieces) {
      if (busy()) continue;
      if (this.warmed === 1) {
        piece.position.copy(this.anchor);
        piece.scale.setScalar(1e-4);
        piece.visible = true;
      } else {
        piece.visible = false;
      }
    }
  }

  private createPuff(): Puff {
    const material = new MeshToonMaterial({ color: 0xffffff, gradientMap: PROP_RAMP, emissive: 0x000000 });
    const mesh = new Mesh(this.puffGeometry, material);
    const hull = new Mesh(this.puffGeometry, this.hullMaterial);
    hull.scale.setScalar(1.13);
    mesh.add(hull);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    this.group.add(mesh);
    return {
      mesh, material, active: false, age: 0, life: 1, delay: 0, size: 0.2,
      velocity: new Vector3(), drag: 2, rise: 0, glow: 0, base: 0, ramp: PUFF_RAMPS.blast,
    };
  }

  private createShard(): Shard {
    const material = new MeshToonMaterial({ color: 0xffffff, gradientMap: PROP_RAMP, emissive: 0x000000 });
    const mesh = new Mesh(this.shardGeometry, material);
    const hull = new Mesh(this.shardGeometry, this.hullMaterial);
    hull.scale.setScalar(1.28);
    mesh.add(hull);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return {
      mesh, material, active: false, age: 0, life: 1, size: new Vector3(1, 1, 1),
      velocity: new Vector3(), spin: new Vector3(), gravity: 8,
    };
  }

  private createFlake(): Flake {
    const material = new SpriteMaterial({
      map: this.sparkTextures.star,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new Sprite(material);
    sprite.visible = false;
    sprite.renderOrder = 6;
    this.group.add(sprite);
    return {
      sprite, material, active: false, age: 0, life: 1, delay: 0, size: 0.1,
      velocity: new Vector3(), spin: 0, gravity: 0,
    };
  }

  private createPlate(map: CanvasTexture, order: number, additive: boolean, overlay = false): Plate {
    const material = new SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      depthTest: !overlay,
      toneMapped: false,
    });
    if (additive) material.blending = AdditiveBlending;
    const sprite = new Sprite(material);
    sprite.visible = false;
    sprite.renderOrder = order;
    this.group.add(sprite);
    return { sprite, material, active: false, age: 0, size: 1, spin: 0 };
  }

  private redrawWords(): void {
    for (const element of ELEMENTS) {
      ELEMENT_WORDS[element].forEach((word, i) => {
        const map = this.wordTextures[element][i];
        const tilt = element === 'ice' ? -0.08 + i * 0.12 : element === 'fire' ? -0.1 + i * 0.14 : -0.12 + i * 0.16;
        drawWord(map.image as HTMLCanvasElement, word, wordPalette(element), tilt);
        map.needsUpdate = true;
      });
    }
  }

  private take<T extends { active: boolean; age: number }>(pool: T[]): T {
    let pick = pool.find((entry) => !entry.active);
    if (!pick) pick = pool.reduce((oldest, entry) => (entry.age > oldest.age ? entry : oldest), pool[0]);
    return pick;
  }

  private addFlash(element: PropElement, amount: number, emp = false): void {
    const [r, g, b] = (emp ? EMP_EXPLOSION_PALETTE : ELEMENT_PALETTES[element]).spill;
    this.scratchColor.setRGB(r, g, b);
    const total = this.flashStrengthValue + amount;
    if (this.flashStrengthValue <= 0.001) this.flashColorValue.copy(this.scratchColor);
    else this.flashColorValue.lerp(this.scratchColor, amount / total);
    this.flashStrengthValue = Math.min(1.25, total);
  }

  /** Point near the anchor: `side` along screen right, `lift` along screen up (in diameters). */
  private around(out: Vector3, side: number, lift: number, depth = 0): Vector3 {
    const d = this.burstDiameter;
    return out.copy(this.anchor)
      .addScaledVector(this.right, side * d)
      .addScaledVector(this.up, lift * d)
      .addScaledVector(this.toward, -depth * d);
  }

  private smallHit(element: PropElement): void {
    this.addFlash(element, LOBBY_FX.flashSmall);
    // ~9.6 cans a second: every can pulses the light, but the passage mouth
    // only coughs up a puff every `smallHitGap` so it does not boil.
    if (this.time - this.lastSmall < LOBBY_FX.smallHitGap) return;
    this.lastSmall = this.time;
    const d = this.burstDiameter;
    const puff = this.take(this.puffs);
    this.around(puff.mesh.position, 0.24 + Math.random() * 0.26, (Math.random() - 0.4) * 0.26, Math.random() * 0.2);
    this.launchPuff(puff, element === 'ice' ? PUFF_RAMPS.ice : element === 'fire' ? PUFF_RAMPS.fire : PUFF_RAMPS.blast,
      d * (0.05 + Math.random() * 0.04), 0.3 + Math.random() * 0.16, 0, element === 'ice' ? 0.6 : 1.1);
    puff.velocity.copy(this.spill).multiplyScalar(d * (0.5 + Math.random() * 0.6));
    const flakes = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < flakes; i += 1) this.spawnFlake(element, 0.26 + Math.random() * 0.22, 0.7, 0);
    // 特特's small landings cough up a little goo too, so the purple reads between big blasts.
    if (element === 'blast' && Math.random() < CORROSION.smallDrop) this.spawnGooDrop(0.02, 0.6);
  }

  private bigBurst(element: PropElement, goo = true, shake = true, emp = false): void {
    const d = this.burstDiameter;
    this.addFlash(element, LOBBY_FX.flashBig, emp);
    if (!this.reducedMotion && shake) {
      const amplitude = (LOBBY_FX.shakeDegrees[element] * Math.PI) / 180;
      if (this.shakeAge > LOBBY_FX.shakeSeconds * 0.5 || amplitude > this.shakeAmplitude) {
        this.shakeAmplitude = amplitude;
        this.shakeAge = 0;
      }
    }

    if (emp && !this.empTextures) {
      this.empTextures = {
        burst: createBurstTexture('blast', EMP_EXPLOSION_PALETTE, 0xb0a),
        ring: createRingTexture(EMP_EXPLOSION_PALETTE.light),
        spark: createSparkTexture('bolt', EMP_EXPLOSION_PALETTE),
      };
    }
    const burst = this.take(this.bursts);
    burst.material.map = emp && this.empTextures ? this.empTextures.burst : this.burstTextures[element];
    burst.material.rotation = (Math.random() - 0.5) * 0.5;
    burst.spin = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.2);
    burst.size = d;
    burst.age = 0;
    burst.active = true;
    this.around(burst.sprite.position, 0.04, 0.02, 0.18);
    burst.sprite.scale.setScalar(1e-3);
    burst.sprite.visible = true;

    const ring = this.take(this.rings);
    ring.material.map = emp && this.empTextures ? this.empTextures.ring : this.ringTexture;
    ring.size = d;
    ring.age = 0;
    ring.active = true;
    ring.material.rotation = Math.random() * Math.PI;
    this.around(ring.sprite.position, 0.04, 0.02, 0.1);
    ring.sprite.scale.setScalar(1e-3);
    ring.sprite.visible = true;

    if (this.world) return this.burstBody(element, d, goo, emp);
    const word = this.take(this.words);
    const list = this.wordTextures[element];
    const wordMap = list[this.wordCursor[element] % list.length];
    word.material.map = wordMap;
    this.wordCursor[element] += 1;
    // Longer copy sits on a wider plate; keep its glyphs the size of the short words'.
    word.size = d * LOBBY_FX.wordWidth * ((wordMap.userData.widthScale as number | undefined) ?? 1);
    word.age = 0;
    word.active = true;
    word.spin = (Math.random() - 0.5) * 0.16;
    word.sprite.scale.setScalar(1e-3);
    word.sprite.visible = true;
    this.burstBody(element, d, goo, emp);
  }

  /** 爆炸主体（烟团 / 碎片 / 火星 / 粘液）。跑局模式没有 SFX 大字：盒子道具与专属道具各有自己的字。 */
  private burstBody(element: PropElement, d: number, goo: boolean, emp: boolean): void {

    if (element === 'blast') {
      // More, smaller lobes: fx1's seven big ones fused into one yellow boulder.
      for (let i = 0; i < 9; i += 1) {
        const puff = this.take(this.puffs);
        this.around(puff.mesh.position, (Math.random() - 0.3) * 0.34, (Math.random() - 0.3) * 0.3, (Math.random() - 0.5) * 0.25);
        this.launchPuff(puff, emp ? PUFF_RAMPS.emp : PUFF_RAMPS.blast, d * (0.09 + Math.random() * 0.09), 0.56 + Math.random() * 0.34, i * 0.012, 1.3);
        this.spray(puff.velocity, d * (0.6 + Math.random() * 0.9), 0.6);
        puff.rise = d * 0.5;
      }
      for (let i = 0; i < 5; i += 1) this.spawnShard('blast', i, emp);
      for (let i = 0; i < 4; i += 1) this.spawnFlake('blast', 0, 1.6, i * 0.01, emp);
      // Corrosive goo flung out with the blast, then left on the wall.
      if (goo) {
        for (let i = 0; i < 4; i += 1) this.spawnGooDrop(i * 0.015);
        this.spawnCorrosion();
      }
    } else if (element === 'fire') {
      for (let i = 0; i < 9; i += 1) {
        const puff = this.take(this.puffs);
        this.around(puff.mesh.position, (Math.random() - 0.3) * 0.32, (Math.random() - 0.45) * 0.25, (Math.random() - 0.5) * 0.22);
        this.launchPuff(puff, PUFF_RAMPS.fire, d * (0.09 + Math.random() * 0.09), 0.48 + Math.random() * 0.32, i * 0.015, 1.7);
        this.spray(puff.velocity, d * (0.5 + Math.random() * 0.7), 0.7);
        puff.rise = d * 1.6;
      }
      for (let i = 0; i < 2; i += 1) {
        const puff = this.take(this.puffs);
        this.around(puff.mesh.position, 0.06 + Math.random() * 0.12, 0.12, 0);
        this.launchPuff(puff, PUFF_RAMPS.smoke, d * (0.1 + Math.random() * 0.05), 0.8, 0.18 + i * 0.08, 0);
        this.spray(puff.velocity, d * 0.35, 0.9);
        puff.rise = d * 0.9;
      }
      for (let i = 0; i < 12; i += 1) this.spawnFlake('fire', 0, 1.2, i * 0.012);
    } else {
      for (let i = 0; i < 8; i += 1) this.spawnShard('ice', i);
      for (let i = 0; i < 5; i += 1) {
        const puff = this.take(this.puffs);
        this.around(puff.mesh.position, (Math.random() - 0.3) * 0.3, (Math.random() - 0.4) * 0.24, (Math.random() - 0.5) * 0.2);
        this.launchPuff(puff, PUFF_RAMPS.ice, d * (0.09 + Math.random() * 0.07), 0.7 + Math.random() * 0.3, i * 0.02, 0.7);
        this.spray(puff.velocity, d * (0.35 + Math.random() * 0.4), 0.45);
        puff.rise = d * 0.15;
      }
      for (let i = 0; i < 9; i += 1) this.spawnFlake('ice', 0, 1.1, i * 0.014);
    }
  }

  /** Velocity out of the passage: the spill direction, spread by `spread`. */
  private spray(out: Vector3, speed: number, spread: number): Vector3 {
    out.copy(this.spill)
      .addScaledVector(this.right, (Math.random() - 0.5) * spread)
      .addScaledVector(this.up, (Math.random() - 0.25) * spread)
      .addScaledVector(this.toward, -(Math.random() - 0.5) * spread * 0.6)
      .normalize()
      .multiplyScalar(speed);
    return out;
  }

  private launchPuff(puff: Puff, colors: readonly Color[], size: number, life: number, delay: number, glow: number): void {
    puff.active = true;
    puff.age = 0;
    puff.delay = delay;
    puff.life = life;
    puff.size = size;
    puff.ramp = colors;
    puff.glow = glow;
    puff.base = PUFF_BASE.get(colors) ?? 0;
    puff.drag = 2.4;
    puff.rise = 0;
    puff.velocity.set(0, 0, 0);
    puff.mesh.rotation.set(Math.random() * 6.3, Math.random() * 6.3, 0);
    puff.mesh.scale.setScalar(1e-4);
    puff.mesh.visible = delay <= 0;
  }

  private stepPuff(puff: Puff, dt: number): void {
    if (puff.delay > 0) {
      puff.delay -= dt;
      if (puff.delay > 0) return;
      puff.mesh.visible = true;
    }
    puff.age += dt;
    const u = puff.age / puff.life;
    if (u >= 1) {
      puff.active = false;
      puff.mesh.visible = false;
      return;
    }
    puff.mesh.position.addScaledVector(puff.velocity, dt);
    puff.velocity.multiplyScalar(Math.exp(-puff.drag * dt));
    puff.velocity.addScaledVector(this.up, puff.rise * dt);
    const grow = easeOutCubic(Math.min(1, u / 0.22));
    const shrink = 1 - smooth(0.5, 1, u);
    puff.mesh.scale.setScalar(Math.max(1e-4, puff.size * (0.3 + 0.85 * grow) * shrink * (1 + 0.2 * u)));
    puff.mesh.rotation.y += dt * 0.8;
    sampleRamp(puff.ramp, u, puff.material.color);
    puff.material.emissive.copy(puff.material.color).multiplyScalar(puff.base + puff.glow * (1 - u) ** 2);
  }

  private spawnShard(element: 'ice' | 'blast', index: number, emp = false): void {
    const d = this.burstDiameter;
    const shard = this.take(this.shards);
    shard.active = true;
    shard.age = 0;
    shard.life = 0.62 + Math.random() * 0.3;
    this.around(shard.mesh.position, (Math.random() - 0.4) * 0.2, (Math.random() - 0.3) * 0.2, 0);
    this.spray(shard.velocity, d * (1.4 + Math.random() * 1.4), 0.95);
    shard.velocity.addScaledVector(this.up, d * (0.4 + Math.random() * 0.6));
    shard.gravity = d * 2.6;
    shard.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    shard.mesh.geometry = element === 'ice' ? this.shardGeometry : this.chunkGeometry;
    (shard.mesh.children[0] as Mesh).geometry = shard.mesh.geometry;
    if (element === 'ice') {
      const length = d * (0.07 + Math.random() * 0.06);
      shard.size.set(length * 0.34, length, length * 0.34);
      shard.material.color.set(index % 2 ? '#d6f9ff' : '#9fe8ff');
      shard.material.emissive.set('#3fc8ff').multiplyScalar(0.45);
    } else {
      const size = d * (0.03 + Math.random() * 0.03);
      shard.size.set(size, size, size);
      const chunkColors = emp ? ['#5a68ac', '#413879'] : ['#5a6070', '#3d4250'];
      shard.material.color.set(chunkColors[index % 2]);
      shard.material.emissive.set('#000000');
    }
    shard.mesh.rotation.set(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
    shard.mesh.scale.copy(shard.size);
    shard.mesh.visible = true;
  }

  private stepShard(shard: Shard, dt: number): void {
    shard.age += dt;
    const u = shard.age / shard.life;
    if (u >= 1) {
      shard.active = false;
      shard.mesh.visible = false;
      return;
    }
    shard.velocity.addScaledVector(this.up, -shard.gravity * dt);
    shard.mesh.position.addScaledVector(shard.velocity, dt);
    shard.mesh.rotation.x += shard.spin.x * dt;
    shard.mesh.rotation.y += shard.spin.y * dt;
    shard.mesh.rotation.z += shard.spin.z * dt;
    const pop = easeOutBack(Math.min(1, u / 0.18));
    const fade = 1 - smooth(0.68, 1, u);
    shard.mesh.scale.copy(shard.size).multiplyScalar(Math.max(1e-4, pop * fade));
  }

  private spawnFlake(element: PropElement, side: number, speed: number, delay: number, emp = false): void {
    const d = this.burstDiameter;
    const flake = this.take(this.flakes);
    flake.active = true;
    flake.age = 0;
    flake.delay = delay;
    flake.life = 0.42 + Math.random() * 0.36;
    flake.material.map = emp && this.empTextures ? this.empTextures.spark
      : element === 'ice' ? this.sparkTextures.star : element === 'fire' ? this.sparkTextures.ember : this.sparkTextures.bolt;
    flake.material.color.set(element === 'blast' && !emp ? ELEMENT_PALETTES.blast.glow : 0xffffff);
    flake.material.opacity = 1;
    flake.material.rotation = Math.random() * 6.3;
    flake.spin = (Math.random() - 0.5) * (element === 'ice' ? 5 : 2);
    flake.size = d * (element === 'fire' ? 0.035 + Math.random() * 0.03 : 0.05 + Math.random() * 0.04);
    flake.gravity = element === 'fire' ? -d * 0.7 : d * 1.1;
    this.around(flake.sprite.position, side + (Math.random() - 0.4) * 0.22, (Math.random() - 0.35) * 0.3, 0);
    this.spray(flake.velocity, d * speed * (0.7 + Math.random() * 0.8), 1.1);
    flake.sprite.scale.setScalar(1e-4);
    flake.sprite.visible = delay <= 0;
  }

  private stepFlake(flake: Flake, dt: number): void {
    if (flake.delay > 0) {
      flake.delay -= dt;
      if (flake.delay > 0) return;
      flake.sprite.visible = true;
    }
    flake.age += dt;
    const u = flake.age / flake.life;
    if (u >= 1) {
      flake.active = false;
      flake.sprite.visible = false;
      return;
    }
    flake.velocity.multiplyScalar(Math.exp(-1.6 * dt));
    flake.velocity.addScaledVector(this.up, -flake.gravity * dt);
    flake.sprite.position.addScaledVector(flake.velocity, dt);
    flake.material.rotation += flake.spin * dt;
    const pop = easeOutBack(Math.min(1, u / 0.2));
    flake.sprite.scale.setScalar(Math.max(1e-4, flake.size * pop * (1 - smooth(0.7, 1, u))));
  }

  private createGoo(): Goo {
    // Same program as the flakes (map + transparent sprite): no extra compile.
    const material = new SpriteMaterial({
      map: this.gooSplatTextures[0],
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new Sprite(material);
    sprite.visible = false;
    this.group.add(sprite);
    return {
      sprite, material, kind: 'splat', active: false, age: 0, delay: 0, life: 1, size: 0.1, length: 0,
      home: new Vector3(), from: new Vector3(), velocity: new Vector3(), spin: 0,
    };
  }

  private launchGoo(kind: Goo['kind'], map: CanvasTexture, delay: number, life: number, size: number, order: number): Goo {
    const goo = this.take(this.goo);
    goo.kind = kind;
    goo.active = true;
    goo.age = 0;
    goo.delay = delay;
    goo.life = life;
    goo.size = size;
    goo.length = 0;
    goo.spin = 0;
    goo.velocity.set(0, 0, 0);
    goo.material.map = map;
    goo.material.opacity = 1;
    goo.material.rotation = kind === 'drip' ? 0 : Math.random() * Math.PI * 2;
    // Drips hang from their top edge so growing the sprite lengthens them downward.
    goo.sprite.center.set(0.5, kind === 'drip' ? 1 : 0.5);
    goo.sprite.renderOrder = order;
    goo.sprite.scale.setScalar(1e-4);
    goo.sprite.visible = false;
    return goo;
  }

  /**
   * 特特's corrosive goo: two dark brown-purple core splats, satellite drops
   * flung round them, drips that ooze down and bubbles that pop, all gone
   * after `hold + fade`. In front of the burst and drawn after it, its ring
   * and the puffs (renderOrder 7 > 5; user: 污渍不要被爆炸图层遮挡), lower-left
   * of the burst centre: on the phone the burst is cut by the right edge and
   * on the desktop by the passage jamb, so that is where the stain stays in
   * frame.
   */
  private spawnCorrosion(): void {
    const d = this.burstDiameter;
    const size = d * CORROSION.splatSize;
    const life = CORROSION.hold + CORROSION.fade;
    // Upper-left of the burst, over its rim rather than its face (fx4a), clear of the SFX word.
    const side = -0.5;
    const lift = 0.36;
    const main = this.launchGoo('splat', this.gooSplatTextures[this.gooCursor % 2], CORROSION.splatAt, life, size, 7);
    this.around(main.home, side, lift, CORROSION.depth);
    main.from.copy(main.home);
    this.gooCursor += 1;
    // A second, smaller core below the SFX word (which is stamped at side −0.42, lift 0.1), landing a beat later.
    const secondSide = side + SECOND_CORE.side;
    const secondLift = lift + SECOND_CORE.lift;
    const second = this.launchGoo('splat', this.gooSplatTextures[this.gooCursor % 2], CORROSION.splatAt + 0.05, life - 0.1,
      d * CORROSION.secondSplat * (0.9 + Math.random() * 0.2), 7.05);
    this.around(second.home, secondSide, secondLift, CORROSION.depth - 0.01);
    second.from.copy(main.home);

    for (let i = 0; i < CORROSION.satellites; i += 1) {
      const goo = this.launchGoo('splat', this.gooSplatTextures[(this.gooCursor + i) % 2],
        CORROSION.splatAt + 0.02 + i * 0.018, life - 0.08 - i * 0.03, size * (0.16 + Math.random() * 0.16), 7.1);
      // Flung outwards from the cores, mostly sideways and down (screen angles 120°–350°).
      const angle = ((120 + (i / CORROSION.satellites) * 230 + Math.random() * 24) * Math.PI) / 180;
      const reach = CORROSION.splatSize * (0.58 + Math.random() * 0.5);
      this.around(goo.home, side + Math.cos(angle) * reach, lift + Math.sin(angle) * reach * 0.9, CORROSION.depth - 0.02);
      goo.from.copy(main.home);
    }

    for (let i = 0; i < CORROSION.drips; i += 1) {
      const delay = CORROSION.dripAt + i * 0.09 + Math.random() * 0.08;
      const goo = this.launchGoo('drip', this.gooDripTexture, delay, life - delay + CORROSION.splatAt, d * (0.05 + Math.random() * 0.035), 6.9);
      goo.length = d * (0.18 + Math.random() * 0.26);
      // Tucked under the cores' lower edges (rendered behind them); the last ones under the second core.
      const underSecond = i >= CORROSION.drips - 2;
      const across = ((i + 0.5) / CORROSION.drips - 0.5) * CORROSION.splatSize * 0.4 + (Math.random() - 0.5) * 0.03;
      if (underSecond) {
        this.around(goo.home, secondSide + across * 0.5, secondLift - CORROSION.secondSplat * 0.16, CORROSION.depth + 0.01);
      } else {
        this.around(goo.home, side + across, lift - CORROSION.splatSize * 0.14, CORROSION.depth + 0.01);
      }
    }

    for (let i = 0; i < CORROSION.bubbles; i += 1) {
      const delay = CORROSION.splatAt + 0.3 + (i / CORROSION.bubbles) * (CORROSION.hold - 0.5) + Math.random() * 0.2;
      const goo = this.launchGoo('bubble', this.gooBubbleTexture, delay, 0.48 + Math.random() * 0.34, d * (0.04 + Math.random() * 0.04), 7.2);
      goo.length = goo.life - 0.09;
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * CORROSION.splatSize * 0.2;
      // Every third bubble on the second core.
      const onSecond = i % 3 === 2;
      const cx = onSecond ? secondSide : side;
      const cy = onSecond ? secondLift : lift;
      this.around(goo.home, cx + Math.cos(angle) * radius * (onSecond ? 0.7 : 1), cy + Math.sin(angle) * radius * 0.9, CORROSION.depth - 0.03);
    }

    // Two thin sizzle wisps lifting off the stain.
    for (let i = 0; i < 2; i += 1) {
      const puff = this.take(this.puffs);
      this.around(puff.mesh.position, side + (Math.random() - 0.5) * 0.2, lift + 0.04, CORROSION.depth - 0.05);
      this.launchPuff(puff, PUFF_RAMPS.goo, d * (0.045 + Math.random() * 0.025), 0.9 + Math.random() * 0.3, 0.5 + i * 0.55, 0.12);
      puff.velocity.copy(this.up).multiplyScalar(d * 0.16);
      puff.rise = d * 0.22;
    }
  }

  /** A goo blob flung out with the blast, in front of the burst plate. */
  private spawnGooDrop(delay: number, scale = 1): void {
    const d = this.burstDiameter;
    const goo = this.launchGoo('drop', this.gooSplatTextures[Math.random() < 0.5 ? 0 : 1], delay,
      0.5 + Math.random() * 0.25, d * (0.07 + Math.random() * 0.05) * scale, 6);
    this.around(goo.home, (Math.random() - 0.4) * 0.2, (Math.random() - 0.3) * 0.2, 0);
    this.spray(goo.velocity, d * (1.1 + Math.random() * 1.0) * scale, 1.0);
    goo.velocity.addScaledVector(this.up, d * (0.3 + Math.random() * 0.5));
    goo.spin = (Math.random() - 0.5) * 9;
  }

  private stepGoo(goo: Goo, dt: number): void {
    if (goo.delay > 0) {
      goo.delay -= dt;
      if (goo.delay > 0) return;
      goo.sprite.visible = true;
      goo.sprite.position.copy(goo.kind === 'splat' ? goo.from : goo.home);
    }
    goo.age += dt;
    const t = goo.age;
    if (t >= goo.life) {
      goo.active = false;
      goo.sprite.visible = false;
      return;
    }
    const fadeSeconds = goo.kind === 'drop' ? 0.15 : goo.kind === 'bubble' ? goo.life - goo.length : CORROSION.fade;
    const fade = smooth(goo.life - fadeSeconds, goo.life, t);
    goo.material.opacity = 1 - fade;

    if (goo.kind === 'drop') {
      goo.velocity.multiplyScalar(Math.exp(-1.2 * dt));
      goo.velocity.addScaledVector(this.up, -this.burstDiameter * 2.6 * dt);
      goo.sprite.position.addScaledVector(goo.velocity, dt);
      goo.material.rotation += goo.spin * dt;
      const pop = easeOutBack(Math.min(1, t / 0.12));
      goo.sprite.scale.setScalar(Math.max(1e-4, goo.size * pop * (1 - fade * 0.5)));
    } else if (goo.kind === 'splat') {
      // Lands with a squash: overshoot, settle, then a slow wet spread; dries a touch smaller.
      goo.sprite.position.lerpVectors(goo.from, goo.home, easeOutCubic(Math.min(1, t / 0.12)));
      let scale: number;
      if (t < 0.1) scale = 1.16 * easeOutCubic(t / 0.1);
      else if (t < 0.22) scale = 1.16 - 0.2 * smooth(0.1, 0.22, t);
      else scale = 0.96 + 0.06 * smooth(0.22, 1.6, t);
      scale *= 1 - 0.06 * fade;
      const squash = 0.16 * Math.max(0, 1 - t / 0.24);
      goo.sprite.scale.set(Math.max(1e-4, goo.size * scale * (1 + squash)), Math.max(1e-4, goo.size * scale * (1 - squash * 0.7)), 1);
    } else if (goo.kind === 'drip') {
      // Fast first sag, then a slow creep with a slight stretch-wobble.
      const grow = easeOutCubic(Math.min(1, t / 1.1));
      const length = goo.length * (0.12 + 0.88 * grow) * (1 + 0.04 * Math.sin(t * 7));
      // Narrow while short so the bulb is not squashed flat.
      const width = Math.min(goo.size * (0.7 + 0.3 * grow), length * 0.4);
      goo.sprite.scale.set(Math.max(1e-4, width), Math.max(1e-4, length), 1);
    } else {
      // Bubble: swell, wobble, pop.
      let scale: number;
      if (t < 0.2) scale = easeOutBack(t / 0.2);
      else if (t < goo.length) scale = 1 + 0.06 * Math.sin((t - 0.2) * 22);
      else scale = 1 + 0.5 * smooth(goo.length, goo.life, t);
      goo.sprite.scale.setScalar(Math.max(1e-4, goo.size * scale));
    }
  }

  private stepBurst(plate: Plate, dt: number): void {
    plate.age += dt;
    const t = plate.age;
    if (t >= 0.64) {
      plate.active = false;
      plate.sprite.visible = false;
      return;
    }
    let scale: number;
    if (t < 0.09) scale = 1.18 * easeOutCubic(t / 0.09);
    else if (t < 0.17) scale = 1.18 - 0.18 * smooth(0.09, 0.17, t);
    else if (t < 0.44) scale = 1 + 0.04 * Math.sin((t - 0.17) * 24) * (1 - (t - 0.17) / 0.27);
    else scale = 1 - smooth(0.44, 0.64, t);
    plate.material.rotation += plate.spin * dt * (t > 0.44 ? 3 : 1);
    plate.sprite.scale.setScalar(Math.max(1e-4, plate.size * scale));
  }

  private stepRing(plate: Plate, dt: number): void {
    plate.age += dt;
    const u = plate.age / 0.34;
    if (u >= 1) {
      plate.active = false;
      plate.sprite.visible = false;
      return;
    }
    plate.sprite.scale.setScalar(plate.size * (0.7 + 1.25 * easeOutCubic(u)));
    plate.material.opacity = 1 - smooth(0.35, 1, u);
  }

  private stepWord(plate: Plate, dt: number, camera: PerspectiveCamera): void {
    plate.age += dt;
    const t = plate.age - 0.03;
    if (t >= 0.84) {
      plate.active = false;
      plate.sprite.visible = false;
      return;
    }
    let sx: number;
    let sy: number;
    if (t < 0) {
      sx = 1e-4;
      sy = 1e-4;
    } else if (t < 0.08) {
      sx = sy = 1.22 * easeOutCubic(t / 0.08);
    } else if (t < 0.17) {
      sx = sy = 1.22 - 0.22 * smooth(0.08, 0.17, t);
    } else if (t < 0.7) {
      sx = sy = 1;
    } else {
      const out = smooth(0.7, 0.84, t);
      sx = 1 + out * 0.25;
      sy = 1 - out;
    }
    plate.material.rotation = plate.spin + Math.sin(plate.age * 18) * 0.05 * (1 - Math.min(1, plate.age / 0.5));
    const width = plate.size;
    const aspect = (plate.material.map?.userData.aspect as number | undefined) ?? 0.5;
    plate.sprite.scale.set(Math.max(1e-4, width * sx), Math.max(1e-4, width * aspect * sy), 1);

    // Keep the whole word on screen: it is stamped over the left half of the
    // burst and clamped inside the frame even when the burst itself is cut.
    // Its top stays under `wordTop` so it never runs into the HUD buttons
    // (fx1 parked "冻住!" right under the phone's gear).
    this.around(this.wordAnchor, -0.42, 0.1, -0.3);
    const view = this.wordAnchor.applyMatrix4(camera.matrixWorldInverse);
    const depth = Math.max(0.5, -view.z);
    const halfH = depth * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * camera.aspect;
    const maxX = halfW * 0.95 - width * 0.5;
    const maxY = halfH * LOBBY_FX.wordTop - width * aspect * 0.5;
    view.x = Math.min(view.x, maxX);
    view.y = Math.min(view.y, maxY);
    plate.sprite.position.copy(view.applyMatrix4(camera.matrixWorld));
  }
}

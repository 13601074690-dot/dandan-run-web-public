import {
  AdditiveBlending, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  Quaternion, Scene, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  Vector3, type Camera,
} from 'three';
import { BADGE_STYLE, ELEMENT_PALETTES } from '../config/lobby-fx';
import { gadgetRelease, RUN_GADGETS, RUN_GADGET_RULES as R, type GadgetEffect, type GadgetUse, type RunGadgetId } from '../config/run-gadgets';
import type { CubeChaser } from '../game/chaser';
import type { GadgetPickup, RunGadgets } from '../game/run-gadgets';
import type { RouteWorld } from '../game/route';
import type { Runner } from '../game/runner';
import type { ObstacleEntity } from '../game/model';
import { COMIC_INK, createBurstTexture, createGlowTexture, createGooSplatTexture, createRingTexture, createSparkTexture } from './comic-fx-textures';
import { createBubbleFilmMaterial } from './bubble-shader';
import { CORROSION } from '../config/lobby-fx';
import { placeOnRoute, toThree } from './coords';
import { createJifengSpike, createThrowableProp } from './prop-models';
import type { RunnerVisual } from './runner-visual';

/**
 * 跑局道具的 3D 表现（2026-11-11 v2）。
 *
 * 拾取泡泡参考《马力欧卡丁车》道具箱与《Subway Surfers》悬浮道具的可读性做法：大、亮、上下浮动、
 * 内容物缓慢自转（同选角转台转速），外层薄膜随视角变色（薄膜干涉的余弦色板近似）+ 漫画墨边 + 双高光，
 * 顶点做果冻摆动；拾取时先鼓胀再破裂成水珠和冲击环。
 * 电刺：钻头锥（螺旋棱）+ 金属套环 + 发光线圈 + 三条闪烁电弧，墨色背面外壳描边。
 */

type PickupView = { root: Group; spin: Group; bubble: Mesh; glow: Sprite; sparkles: Sprite[]; shadow: Mesh };
type Puff = { sprite: Sprite; origin: Vector3; velocity: Vector3; age: number; life: number; size: number; pop: number; spin: number };
type Toss = {
  mesh: Group; kind: RunGadgetId; mode: GadgetUse; started: number; released: boolean;
  from: Vector3; to: Vector3; release: number;
};
type Pop = { mesh: Mesh; age: number; material: ShaderMaterial };

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 卡通烟团：一圈不等大的圆鼓包 + 粗墨边 + 内部两道回勾线，三个随机变体。 */
function smokeTexture(seed: number): CanvasTexture {
  return canvasTexture(192, (ctx) => {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    ctx.translate(96, 100);
    const lobes = 7 + Math.floor(rnd() * 3);
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + rnd() * .3;
      const r = 40 + rnd() * 12;
      pts.push([Math.cos(a) * r, Math.sin(a) * r * .86, 22 + rnd() * 12]);
    }
    const path = () => { ctx.beginPath(); for (const [x, y, r] of pts) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); } ctx.arc(0, 0, 44, 0, Math.PI * 2); };
    ctx.fillStyle = COMIC_INK;
    ctx.save(); ctx.translate(5, 7); path(); ctx.fill(); ctx.restore();
    ctx.lineWidth = 14; ctx.strokeStyle = COMIC_INK; path(); ctx.stroke();
    ctx.fillStyle = '#f6efe2'; path(); ctx.fill();
    ctx.fillStyle = '#cfc6b8';
    ctx.save(); ctx.beginPath(); ctx.rect(-96, 8, 192, 96); ctx.clip(); path(); ctx.fill(); ctx.restore();
    ctx.lineWidth = 5; ctx.strokeStyle = COMIC_INK; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-14, -6, 18, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke();
    ctx.beginPath(); ctx.arc(22, 10, 14, Math.PI * 1.1, Math.PI * 1.75); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-26, -24, 9, 6, -.5, 0, Math.PI * 2); ctx.fill();
  });
}

/** 一条锯齿闪电（白芯 + 青边 + 墨边），沿 x 方向。 */
function arcTexture(seed: number): CanvasTexture {
  return canvasTexture(128, (ctx, size) => {
    let s = seed;
    const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 7; i++) pts.push([8 + i * (size - 16) / 7, size / 2 + (i === 0 || i === 7 ? 0 : (rnd() - .5) * 52)]);
    const line = (w: number, c: string) => { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineJoin = 'miter'; ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
    line(13, COMIC_INK); line(8, '#46b8ff'); line(3.4, '#f2feff');
  });
}

const tmp = new Vector3();

export class RunGadgetVisuals {
  readonly group = new Group();
  private readonly pickupViews = new Map<number, PickupView>();
  private readonly filmGeometry = new SphereGeometry(.92, 48, 28);
  private readonly filmMaterials = new Map<RunGadgetId, ShaderMaterial>();
  private readonly shadowGeometry = new CylinderGeometry(.62, .62, .01, 28);
  private readonly shadowMaterial = new MeshBasicMaterial({ color: 0x0b0d14, transparent: true, opacity: .22, depthWrite: false });
  private readonly glow = createGlowTexture();
  private readonly smokes = [smokeTexture(7), smokeTexture(91), smokeTexture(2203)];
  private readonly ring = createRingTexture();
  private readonly droplet: CanvasTexture;
  private readonly sparkle = createSparkTexture('star', ELEMENT_PALETTES.ice);
  private readonly bolt = createSparkTexture('bolt', ELEMENT_PALETTES.ice);
  private readonly bursts = {
    ice: createBurstTexture('ice', ELEMENT_PALETTES.ice, 19),
    fire: createBurstTexture('fire', ELEMENT_PALETTES.fire, 29),
    goo: createGooSplatTexture(CORROSION.inks, 31),
  };
  private readonly puffs: Puff[] = [];
  private readonly pops: Pop[] = [];
  private readonly spikeModel = createJifengSpike();
  private readonly spike = this.spikeModel.model;
  private readonly arcs: Sprite[] = [];
  private readonly arcTextures = [arcTexture(11), arcTexture(271), arcTexture(4099)];
  private readonly spikeFrom = new Vector3();
  private readonly spikeTo = new Vector3();
  private readonly direction = new Vector3();
  private readonly tip = new Vector3();
  private readonly trail: Sprite[] = [];
  private readonly tossTrail: Sprite[] = [];
  private spikeLaunched = false;
  private arcFlicker = 0;
  private toss: Toss | null = null;
  private arm: Pick<Toss, 'kind' | 'mode' | 'started'> | null = null;
  private readonly handRotation = new Quaternion();

  constructor(scene: Scene, private readonly route: RouteWorld) {
    this.group.name = '跑局专属道具';
    scene.add(this.group);
    this.droplet = canvasTexture(64, (ctx) => {
      ctx.fillStyle = COMIC_INK; ctx.beginPath(); ctx.arc(32, 32, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dff8ff'; ctx.beginPath(); ctx.arc(32, 32, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(26, 25, 6, 0, Math.PI * 2); ctx.fill();
    });
    this.spike.visible = false;
    this.group.add(this.spike);
    for (const map of this.arcTextures) {
      const arc = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
      arc.visible = false;
      this.group.add(arc);
      this.arcs.push(arc);
    }
    for (let i = 0; i < 6; i++) {
      const sprite = new Sprite(new SpriteMaterial({
        map: this.glow, color: i === 0 ? 0xcaffff : 0x54aaff, depthWrite: false,
        transparent: true, blending: AdditiveBlending, toneMapped: false,
      }));
      sprite.visible = false;
      this.group.add(sprite);
      this.trail.push(sprite);
    }
    for (let i = 0; i < 5; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.glow, depthWrite: false, transparent: true, blending: AdditiveBlending, toneMapped: false }));
      sprite.visible = false;
      this.group.add(sprite);
      this.tossTrail.push(sprite);
    }
    for (let i = 0; i < 56; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.smokes[0], transparent: true, depthWrite: false, toneMapped: false }));
      sprite.visible = false;
      this.group.add(sprite);
      this.puffs.push({ sprite, origin: new Vector3(), velocity: new Vector3(), age: 0, life: 0, size: 0, pop: 0, spin: 0 });
    }
  }

  burstImage(effect: GadgetEffect): CanvasImageSource { return this.bursts[effect].image as HTMLCanvasElement; }

  private filmMaterial(kind: RunGadgetId): ShaderMaterial {
    let material = this.filmMaterials.get(kind);
    if (!material) {
      material = createBubbleFilmMaterial(RUN_GADGETS[kind].color);
      this.filmMaterials.set(kind, material);
    }
    return material;
  }

  private pickup(p: GadgetPickup): PickupView {
    const root = new Group();
    root.name = `gadget-pickup-${p.kind}-${p.id}`;
    const spin = new Group();
    const prop = createThrowableProp(p.kind, .9);
    if (prop) spin.add(prop);
    const bubble = new Mesh(this.filmGeometry, this.filmMaterial(p.kind));
    bubble.renderOrder = 3;
    const glow = new Sprite(new SpriteMaterial({ map: this.glow, color: new Color(RUN_GADGETS[p.kind].color), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: .55, toneMapped: false }));
    glow.scale.setScalar(1.7);
    const sparkles = [0, 1, 2].map(() => {
      const s = new Sprite(new SpriteMaterial({ map: this.sparkle, transparent: true, depthWrite: false, toneMapped: false }));
      root.add(s);
      return s;
    });
    const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
    root.add(glow, spin, bubble);
    this.group.add(root, shadow);
    return { root, spin, bubble, glow, sparkles, shadow };
  }

  beginUse(kind: RunGadgetId, mode: GadgetUse, clock: number): void {
    this.endUse();
    const mesh = createThrowableProp(kind, .44);
    if (!mesh) return;
    mesh.name = `run-gadget-${mode}-${kind}`;
    this.group.add(mesh);
    this.toss = { mesh, kind, mode, started: clock, released: false, from: new Vector3(), to: new Vector3(), release: gadgetRelease(kind, mode) };
    this.arm = this.toss;
    const color = new Color(RUN_GADGETS[kind].color);
    for (const s of this.tossTrail) s.material.color.copy(color);
  }

  endUse(): Vector3 | null {
    if (!this.toss) return null;
    const to = this.toss.released ? this.toss.mesh.position.clone() : null;
    this.toss.mesh.removeFromParent();
    this.toss = null;
    for (const s of this.tossTrail) s.visible = false;
    return to;
  }

  launchSpike(chaser: CubeChaser): void {
    this.spikeFrom.copy(chaser.actor.mouthWorld());
    chaser.recoilFromSpike();
    this.spikeLaunched = true;
  }

  /** 2026-11-13：电刺在空中被反制 / 冻住：原地炸成对应元素的爆团，然后消失。 */
  cancelSpike(effect: GadgetEffect): void {
    if (this.spike.visible) {
      const at = this.spike.position.clone();
      this.worldBurst(effect, at);
      this.emit(this.glow, at, 0, 2.2, .24, 0, effect === 'ice' ? 0xbff6ff : effect === 'fire' ? 0xffb45d : 0xdcb6ff, 0, true);
      for (let i = 0; i < 5; i++) {
        const puff = this.emit(this.bolt, at, (i / 5) * Math.PI * 2, .3, .32, 2.1, 0xffffff, 0);
        if (puff) puff.spin = (Math.random() - .5) * 8;
      }
    }
    this.spikeLaunched = false;
    this.spike.visible = false;
    for (const sprite of [...this.trail, ...this.arcs]) sprite.visible = false;
  }

  /** 破泡：薄膜鼓胀 → 破裂水珠 + 冲击环 + 闪光。返回世界坐标供 HUD 计算飞入道具栏的起点。 */
  pickupBurst(pickup: GadgetPickup, reduced: boolean): Vector3 {
    const point = new Group();
    placeOnRoute(point, this.route, pickup.x, pickup.distance, pickup.y);
    const at = point.position.clone();
    const color = new Color(RUN_GADGETS[pickup.kind].color).getHex();
    this.emit(this.glow, at, 0, 2.3, .26, 0, color, 0, true);
    this.emit(this.ring, at, 0, 2.6, .3, 0, 0xffffff, 0);
    const material = this.filmMaterial(pickup.kind).clone();
    const pop = new Mesh(this.filmGeometry, material);
    pop.position.copy(at);
    pop.renderOrder = 3;
    this.group.add(pop);
    this.pops.push({ mesh: pop, age: 0, material });
    if (!reduced) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const puff = this.emit(this.droplet, at, a, .16 + (i % 3) * .05, .42 + (i % 4) * .05, 2.6 + (i % 3) * .7, 0xffffff, 0);
        if (puff) puff.velocity.set(Math.cos(a) * puff.velocity.length() * .8, Math.sin(a) * 2.2 + 1.2, Math.sin(a * 1.7) * 1.4);
      }
    }
    return at;
  }

  /** 命中：电光闪 + 四散电火花；被保护期忽略时只有一小团火花。 */
  spikeImpact(actor: RunnerVisual, hit: boolean): void {
    actor.group.getWorldPosition(this.tip);
    this.tip.y += 1.0;
    this.emit(this.glow, this.tip, 0, hit ? 2.6 : 1.2, hit ? .28 : .16, 0, 0x69e7ff, 0, true);
    if (!hit) return;
    this.emit(this.ring, this.tip, 0, 2.2, .26, 0, 0xcaffff, 0);
    for (let i = 0; i < 6; i++) {
      const puff = this.emit(this.bolt, this.tip, (i / 6) * Math.PI * 2, .34, .36, 2.4, 0xffffff, 0);
      if (puff) puff.spin = (Math.random() - .5) * 8;
    }
  }

  /** 燃烧清场：烟团在同一帧以满尺寸盖住障碍，再鼓胀、上飘、缩散。 */
  smokeAt(obstacle: ObstacleEntity): void {
    let top = .65, width = .7;
    for (const b of obstacle.boxes) { top = Math.max(top, b.y + b.hy); width = Math.max(width, b.hx * 2); }
    const point = new Group();
    placeOnRoute(point, this.route, obstacle.x, obstacle.distance, 0);
    const base = point.position.clone();
    const left = toThree(this.route.left);
    const count = Math.min(9, 4 + Math.round(width * 1.6 + top));
    for (let j = 0; j < count; j++) {
      const u = count === 1 ? .5 : j / (count - 1);
      tmp.copy(base).addScaledVector(left, (u - .5) * width).setY(base.y + .35 + ((j * 37) % 10) / 10 * Math.max(.3, top - .3));
      const angle = (obstacle.id * .73 + j * 2.1) % (Math.PI * 2);
      const puff = this.emit(this.smokes[j % 3], tmp, angle, 1.15 + (j % 3) * .32, .7 + (j % 4) * .12, .55 + (j % 3) * .25, 0xffffff, .07);
      if (puff) puff.spin = (j % 2 ? 1 : -1) * (.6 + (j % 3) * .3);
    }
    tmp.copy(base).setY(base.y + top + .55);
    for (let i = 0; i < 4; i++) this.emit(this.sparkle, tmp, i * 1.7, .3, .45, 1.8, 0xffe3a0, 0);
  }

  worldBurst(effect: GadgetEffect, position: Vector3 | null): void {
    if (!position) return;
    this.emit(this.bursts[effect], position, .6, effect === 'goo' ? 2.4 : 2.1, .5, .12, 0xffffff, .08);
    this.emit(this.ring, position, 0, 2.6, .32, 0, 0xffffff, 0);
  }

  private emit(map: CanvasTexture, origin: Vector3, angle: number, size: number, life: number, drift: number, color: number, pop: number, additive = false): Puff | null {
    const puff = this.puffs.find(p => p.age >= p.life);
    if (!puff) return null;
    puff.age = 0; puff.life = life; puff.size = size; puff.pop = pop; puff.spin = 0;
    puff.origin.copy(origin);
    puff.velocity.set(Math.cos(angle) * drift, .34 + drift * .6, Math.sin(angle) * drift);
    const m = puff.sprite.material;
    m.map = map;
    m.color.setHex(color);
    m.blending = additive ? AdditiveBlending : 1;
    m.rotation = Math.sin(angle * 2.7) * .39;
    m.opacity = 1;
    m.needsUpdate = true;
    puff.sprite.position.copy(origin);
    puff.sprite.scale.setScalar(size * (pop > 0 ? 1 : .47));
    puff.sprite.visible = true;
    puff.sprite.renderOrder = 4;
    return puff;
  }

  update(state: RunGadgets, runner: Runner, actor: RunnerVisual, dt: number, speed: number, reduced: boolean, camera?: Camera): void {
    for (const [id, view] of this.pickupViews) {
      if (state.pickups.some(p => p.id === id)) continue;
      view.root.removeFromParent();
      view.shadow.removeFromParent();
      view.glow.material.dispose();
      for (const s of view.sparkles) s.material.dispose();
      this.pickupViews.delete(id);
    }
    const time = state.clock;
    for (const material of this.filmMaterials.values()) material.uniforms.uTime.value = reduced ? 0 : time;
    for (const p of state.pickups) {
      if (p.distance - this.route.distance > 62) continue;
      let view = this.pickupViews.get(p.id);
      if (!view) {
        view = this.pickup(p);
        this.pickupViews.set(p.id, view);
      }
      const bob = reduced ? 0 : Math.sin(time * 2.6 + p.id) * .12;
      placeOnRoute(view.root, this.route, p.x, p.distance, p.y + .1 + bob);
      placeOnRoute(view.shadow, this.route, p.x, p.distance, .02);
      const lift = .55 + bob;
      view.shadow.scale.set(1 - lift * .25, 1, 1 - lift * .25);
      view.spin.rotation.set(-.1, reduced ? .6 : .55 + time * BADGE_STYLE.spin, .12);
      view.glow.material.opacity = .42 + (reduced ? 0 : Math.sin(time * 4 + p.id) * .12);
      view.sparkles.forEach((s, i) => {
        const a = time * (1.3 + i * .2) + i * 2.09;
        const t = (time * .9 + i / 3) % 1;
        s.position.set(Math.cos(a) * .78, Math.sin(a * 1.3) * .45 + .1, Math.sin(a) * .78);
        s.scale.setScalar((reduced ? .22 : .28 * Math.sin(Math.PI * t)) + .02);
        s.material.rotation = a;
      });
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i];
      pop.age += dt;
      const t = pop.age / .2;
      pop.mesh.scale.setScalar(1 + .32 * Math.sin(Math.min(1, t) * Math.PI * .5));
      pop.material.uniforms.uFade.value = 1 - Math.min(1, t);
      pop.material.uniforms.uSquash.value = -.08 * Math.sin(Math.min(1, t) * Math.PI);
      if (t >= 1) { pop.mesh.removeFromParent(); pop.material.dispose(); this.pops.splice(i, 1); }
    }

    const flying = state.phase === 'flight' && this.spikeLaunched;
    this.spike.visible = flying;
    for (const sprite of this.trail) sprite.visible = flying;
    for (const arc of this.arcs) arc.visible = flying;
    if (flying) {
      const t = Math.min(1, Math.max(0, 1 - state.remaining / R.spikeFlightSeconds));
      actor.group.getWorldPosition(this.spikeTo);
      this.spikeTo.y += 1.0;
      const point = (p: number, out: Vector3) => {
        const u = Math.max(0, Math.min(1, p));
        return out.copy(this.spikeFrom).lerp(this.spikeTo, 1 - (1 - u) ** 2.6)
          .addScaledVector(this.direction, Math.sin(Math.PI * u) * -.63)
          .setY(this.spikeFrom.y * (1 - u) + this.spikeTo.y * u + Math.sin(Math.PI * u) * 1.56);
      };
      this.direction.copy(toThree(this.route.left));
      point(t, this.spike.position);
      point(t + .035, this.tip);
      this.spike.lookAt(this.tip);
      this.spike.rotateZ(state.clock * 14);
      const scale = .9 + .25 * Math.sin(state.clock * 30);
      this.trail.forEach((sprite, i) => {
        point(t - i * .02, sprite.position);
        sprite.scale.setScalar((.62 - i * .07) * scale);
        sprite.material.opacity = (.6 - i * .08) * Math.min(1, t * 8);
      });
      this.arcFlicker -= dt;
      if (this.arcFlicker <= 0) {
        this.arcFlicker = .045;
        this.arcs.forEach((arc, i) => {
          arc.material.map = this.arcTextures[(i + Math.floor(state.clock * 22)) % 3];
          arc.material.rotation = Math.random() * Math.PI * 2;
          arc.userData.offset = [(Math.random() - .5) * .4, (Math.random() - .5) * .4, (Math.random() - .5) * .3];
        });
      }
      this.arcs.forEach((arc) => {
        const o = (arc.userData.offset as number[] | undefined) ?? [0, 0, 0];
        arc.position.copy(this.spike.position).add(tmp.set(o[0], o[1], o[2]));
        arc.scale.setScalar(.55 + Math.random() * .2);
        arc.material.opacity = Math.random() > .18 ? 1 : 0;
      });
    } else {
      this.spikeLaunched = false;
    }

    const arm = this.arm;
    if (arm) {
      const age = Math.max(0, state.clock - arm.started);
      if (age >= .7) this.arm = null;
      else if (!runner.isRolling && runner.impactElapsed > .88) actor.poseRunGadget(arm.kind, arm.mode, age);
    }
    const toss = this.toss;
    if (toss) {
      const age = Math.max(0, state.clock - toss.started);
      if (!toss.released) {
        const hand = actor.throwAnchor(1);
        hand.getWorldPosition(toss.mesh.position);
        hand.getWorldQuaternion(this.handRotation);
        toss.mesh.quaternion.copy(this.handRotation);
        if (age >= toss.release) {
          toss.released = true;
          toss.from.copy(toss.mesh.position);
          // 冷罐 / 燃烧弹拦截：落在身后约 4.4 m；主动燃烧弹：落在前方（随速度）；母巢：拍在脚边。
          const offset = toss.kind === 'tete' ? speed * R.hiveFlightSeconds + .15 : toss.mode === 'active' ? speed * R.fireFlightSeconds + 5.2 : -4.4;
          let lane = runner.lateral;
          if (toss.kind === 'tete') {
            actor.group.getWorldPosition(this.spikeTo);
            lane += Math.max(-.6, Math.min(.6, this.spikeTo.subVectors(toss.from, this.spikeTo).dot(toThree(this.route.left))));
          }
          placeOnRoute(toss.mesh, this.route, lane, this.route.distance + offset, .09);
          toss.to.copy(toss.mesh.position);
        }
      }
      if (toss.released) {
        const span = toss.kind === 'lulu' ? R.fireFlightSeconds : toss.kind === 'tete' ? R.hiveFlightSeconds : R.frostFlightSeconds;
        const p = Math.min(1, (age - toss.release) / span);
        const ease = toss.kind === 'tete' ? p * p : p;
        toss.mesh.position.copy(toss.from).lerp(toss.to, ease);
        if (toss.kind !== 'tete') {
          const arc = Math.sin(p * Math.PI);
          toss.mesh.position.y += arc * (toss.mode === 'active' ? 1.55 : .9);
          if (toss.mode === 'active') toss.mesh.position.addScaledVector(toThree(this.route.left), -arc * .77);
          toss.mesh.rotation.set(p * 9.5, p * 3.9, p * 2.25);
        } else {
          // 拍地：落地瞬间压扁 → 回弹
          const squash = p >= 1 ? Math.max(0, 1 - (age - toss.release - span) / .12) : 0;
          toss.mesh.scale.set(.44 * (1 + squash * .35), .44 * (1 - squash * .4), .44 * (1 + squash * .35));
        }
        this.tossTrail.forEach((s, i) => {
          const q = Math.max(0, p - (i + 1) * .045);
          s.visible = toss.kind !== 'tete' && p < 1;
          s.position.copy(toss.from).lerp(toss.to, q);
          s.position.y += Math.sin(q * Math.PI) * (toss.mode === 'active' ? 1.55 : .9);
          s.scale.setScalar(.5 - i * .07);
          s.material.opacity = .55 - i * .1;
        });
      }
    }
    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const t = Math.min(1, p.age / p.life);
      p.sprite.visible = t < 1;
      p.sprite.position.copy(p.origin).addScaledVector(p.velocity, p.age);
      if (p.pop > 0) {
        // 卡通烟：先压一下（0→pop）再鼓胀到 1.25，随后边上飘边缩散
        const k = p.age < p.pop ? .9 + .1 * (p.age / p.pop) : 1 + .25 * Math.sin(Math.min(1, (p.age - p.pop) / .16) * Math.PI * .5) - .75 * Math.max(0, (t - .45) / .55) ** 1.6;
        p.sprite.scale.setScalar(p.size * Math.max(.05, k));
        p.sprite.material.opacity = 1 - Math.max(0, (t - .7) / .3);
      } else {
        p.velocity.y -= dt * 2.2 * (p.sprite.material.map === this.droplet ? 2.4 : 0);
        p.sprite.scale.setScalar(p.size * (.49 + .72 * (1 - (1 - t) ** 3)));
        p.sprite.material.opacity = 1 - Math.max(0, (t - .26) / .74) ** 1.15;
      }
      if (p.spin) p.sprite.material.rotation += p.spin * dt;
    }
    void camera;
  }

  reset(): void {
    for (const view of this.pickupViews.values()) { view.root.removeFromParent(); view.shadow.removeFromParent(); }
    this.pickupViews.clear();
    for (const pop of this.pops) { pop.mesh.removeFromParent(); pop.material.dispose(); }
    this.pops.length = 0;
    this.endUse();
    this.arm = null;
    this.spikeLaunched = this.spike.visible = false;
    for (const sprite of [...this.trail, ...this.arcs, ...this.tossTrail]) sprite.visible = false;
    for (const p of this.puffs) { p.age = p.life; p.sprite.visible = false; }
  }

  dispose(): void {
    this.reset();
    this.group.removeFromParent();
    this.filmGeometry.dispose(); this.shadowGeometry.dispose(); this.shadowMaterial.dispose();
    this.glow.dispose(); this.ring.dispose(); this.droplet.dispose(); this.sparkle.dispose(); this.bolt.dispose();
    for (const t of [...this.smokes, ...this.arcTextures]) t.dispose();
    this.spikeModel.dispose();
    for (const b of Object.values(this.bursts)) b.dispose();
    for (const mat of this.filmMaterials.values()) mat.dispose();
    for (const p of this.puffs) p.sprite.material.dispose();
    for (const s of [...this.trail, ...this.arcs, ...this.tossTrail]) s.material.dispose();
  }
}

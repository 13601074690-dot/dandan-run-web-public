import {
  AdditiveBlending, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry,
  Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Camera,
} from 'three';
import { ULTIMATE } from '../config/chase-rules';
import { ELEMENT_PALETTES } from '../config/lobby-fx';
import type { RunGadgetId } from '../config/run-gadgets';
import type { RewardKind } from '../config/box-loot';
import type { CubeChaser } from '../game/chaser';
import type { GameSession } from '../game/session';
import type { ChaseMarker, RunnerStatusKind } from '../game/pursuit-state';
import type { RouteWorld } from '../game/route';
import { COMIC_INK, createGlowTexture, createRingTexture, createSparkTexture, createWordTexture } from './comic-fx-textures';
import { placeOnRoute, toThree } from './coords';
import { applyCurvedWorld } from './curved-world';
import { bendPoint, createRewardModel, disposeLootModel } from './loot-art';
import { createLauncherProp, createShellProp, createThrowableProp } from './prop-models';
import type { RunnerVisual } from './runner-visual';
import { StatusPose, type StatusPoseInput } from './status-pose';

/**
 * 角色状态与大招的 3D 特效（2026-11-13）：头顶金星、转圈眼、吐舌、电弧、电网、EMP 静电、
 * 激素枪光环、医疗无人机环绕、金玫瑰花瓣、蓄力发射器，以及留在身后的冰霜 / 火焰 / 蛛网 / 玩偶标记
 * 和疾风被困时的冰块、蛛网、火焰、玩偶。全部是 2D 贴片 + 占位几何，之后可单独换美术。
 */
function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}
function spiralTexture(): CanvasTexture {
  return canvasTex(128, (ctx, s) => {
    ctx.translate(s / 2, s / 2);
    ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fillStyle = '#fffaf0'; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = COMIC_INK; ctx.stroke();
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 7; a += .1) { const r = 3 + a * 2.25; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.stroke();
  });
}
function tongueTexture(): CanvasTexture {
  return canvasTex(96, (ctx) => {
    ctx.beginPath(); ctx.moveTo(22, 10); ctx.lineTo(74, 10); ctx.quadraticCurveTo(80, 70, 48, 86); ctx.quadraticCurveTo(16, 70, 22, 10);
    ctx.fillStyle = '#ff6f8f'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = COMIC_INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(48, 22); ctx.lineTo(48, 58); ctx.lineWidth = 4; ctx.strokeStyle = '#c23a5a'; ctx.stroke();
  });
}
function webTexture(color = '#111318'): CanvasTexture {
  return canvasTex(256, (ctx, s) => {
    ctx.translate(s / 2, s / 2);
    ctx.strokeStyle = color; ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 120, Math.sin(a) * 120); ctx.stroke();
    }
    for (let r = 22; r < 120; r += 19) {
      ctx.lineWidth = 3.5; ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2, b = ((i - .5) / 10) * Math.PI * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (!i) ctx.moveTo(x, y); else ctx.quadraticCurveTo(Math.cos(b) * r * .82, Math.sin(b) * r * .82, x, y);
      }
      ctx.stroke();
    }
  });
}
function heartTexture(): CanvasTexture {
  return canvasTex(96, (ctx) => {
    ctx.translate(48, 52);
    ctx.beginPath();
    ctx.moveTo(0, 30); ctx.bezierCurveTo(-46, 0, -30, -40, 0, -16); ctx.bezierCurveTo(30, -40, 46, 0, 0, 30);
    ctx.fillStyle = '#ff5a8a'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = COMIC_INK; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-14, -12, 7, 4, -.7, 0, Math.PI * 2); ctx.fillStyle = '#ffd0de'; ctx.fill();
  });
}
function flameTexture(): CanvasTexture {
  return canvasTex(128, (ctx) => {
    const draw = (scale: number, color: string) => {
      ctx.save(); ctx.translate(64, 112); ctx.scale(scale, scale);
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-44, -10, -38, -60, -10, -96); ctx.bezierCurveTo(-8, -64, 14, -70, 6, -104);
      ctx.bezierCurveTo(40, -70, 46, -14, 0, 0);
      ctx.fillStyle = color; ctx.fill(); ctx.restore();
    };
    draw(1, COMIC_INK); draw(.9, '#ff6a1a'); draw(.62, '#ffd43a'); draw(.32, '#fff8c2');
  });
}
function snowTexture(): CanvasTexture {
  return canvasTex(128, (ctx, s) => {
    ctx.translate(s / 2, s / 2); ctx.lineCap = 'round';
    for (const [w, c] of [[14, COMIC_INK], [7, '#e8fbff']] as const) {
      ctx.lineWidth = w; ctx.strokeStyle = c;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x * 52, y * 52); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x * 30, y * 30); ctx.lineTo(x * 30 + Math.cos(a + .8) * 16, y * 30 + Math.sin(a + .8) * 16);
        ctx.moveTo(x * 30, y * 30); ctx.lineTo(x * 30 + Math.cos(a - .8) * 16, y * 30 + Math.sin(a - .8) * 16); ctx.stroke();
      }
    }
  });
}

type Puff = { sprite: Sprite; origin: Vector3; velocity: Vector3; age: number; life: number; size: number; gravity: number; spin: number };
type MarkerView = { marker: ChaseMarker; root: Group; sprites: Sprite[]; model: Group | null; plane: Mesh | null };
type Projectile = { mesh: Group; from: Vector3; to: Vector3; age: number; life: number; arc: number; kind: 'grenade' | 'web' | 'shell' };

export class StatusFx {
  readonly group = new Group();
  private readonly pose = new StatusPose();
  private attached: RunnerVisual | null = null;
  private readonly input: StatusPoseInput = { kind: null, age: 0, total: 0, ult: null, reduced: false };
  private readonly textures = {
    star: createSparkTexture('star', ELEMENT_PALETTES.fire),
    bolt: createSparkTexture('bolt', ELEMENT_PALETTES.ice),
    ember: createSparkTexture('ember', ELEMENT_PALETTES.fire),
    glow: createGlowTexture(),
    ring: createRingTexture(),
    spiral: spiralTexture(),
    tongue: tongueTexture(),
    web: webTexture(),
    webGround: webTexture('#0b0c10'),
    heart: heartTexture(),
    flame: flameTexture(),
    snow: snowTexture(),
    caught: createWordTexture('抓到了!', ELEMENT_PALETTES.blast, -.1),
  };
  private readonly stars: Sprite[] = [];
  private readonly eyes: Sprite[] = [];
  private readonly tongue: Sprite;
  private readonly arcs: Sprite[] = [];
  private readonly webWrap: Sprite;
  private readonly aura: Sprite;
  private readonly drones: Group[] = [];
  private readonly chaserFx: Sprite[] = [];
  private readonly iceBlock: Mesh;
  private readonly chaserWeb: Sprite;
  private readonly puffs: Puff[] = [];
  private readonly markers = new Map<number, MarkerView>();
  private readonly projectiles: Projectile[] = [];
  private readonly sharedProps = new WeakSet<Group>();
  private prop: Group | null = null;
  private propKind: RunGadgetId | null = null;
  private propAge = 0;
  private shell: { mesh: Group; from: Vector3; trailClock: number } | null = null;
  private spider: Group | null = null;
  private time = 0;
  private readonly head = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tmp2 = new Vector3();
  private readonly anchor = new Group();
  private readonly iceGeometry = new SphereGeometry(1, 14, 10);

  constructor(scene: Scene, private readonly route: RouteWorld) {
    this.group.name = '角色状态特效';
    scene.add(this.group);
    const sprite = (map: CanvasTexture, additive = false) => {
      const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }));
      s.visible = false; s.renderOrder = 6;
      this.group.add(s);
      return s;
    };
    for (let i = 0; i < 5; i++) this.stars.push(sprite(this.textures.star));
    for (let i = 0; i < 2; i++) this.eyes.push(sprite(this.textures.spiral));
    this.tongue = sprite(this.textures.tongue);
    for (let i = 0; i < 5; i++) this.arcs.push(sprite(this.textures.bolt));
    this.webWrap = sprite(this.textures.web);
    this.aura = sprite(this.textures.glow, true);
    for (let i = 0; i < 6; i++) this.chaserFx.push(sprite(this.textures.snow));
    this.chaserWeb = sprite(this.textures.web);
    const iceMaterial = new MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: .5, depthWrite: false });
    applyCurvedWorld(iceMaterial);
    this.iceBlock = new Mesh(this.iceGeometry, iceMaterial);
    this.iceBlock.visible = false;
    this.iceBlock.renderOrder = 5;
    this.group.add(this.iceBlock);
    for (let i = 0; i < 64; i++) {
      const s = sprite(this.textures.star);
      this.puffs.push({ sprite: s, origin: new Vector3(), velocity: new Vector3(), age: 1, life: 0, size: 1, gravity: 0, spin: 0 });
    }
  }

  private attach(actor: RunnerVisual): void {
    if (this.attached === actor) return;
    if (this.attached) this.attached.statusOverlay = null;
    this.attached = actor;
    actor.statusOverlay = {
      restore: () => this.pose.restore(),
      apply: (model, frame, holder) => this.pose.apply(model, frame, holder, this.input),
    };
  }

  private emit(map: CanvasTexture, at: Vector3, size: number, life: number, velocity: [number, number, number], gravity = 0, additive = false, color = 0xffffff): Puff | null {
    const p = this.puffs.find(q => q.age >= q.life);
    if (!p) return null;
    p.age = 0; p.life = life; p.size = size; p.gravity = gravity; p.spin = 0;
    p.origin.copy(at); p.velocity.set(...velocity);
    const m = p.sprite.material;
    m.map = map; m.color.setHex(color); m.opacity = 1; m.rotation = (Math.random() - .5) * .8;
    m.blending = additive ? AdditiveBlending : NormalBlending; m.needsUpdate = true;
    p.sprite.position.copy(at); p.sprite.scale.setScalar(size * .5); p.sprite.visible = true;
    return p;
  }

  private headOf(actor: RunnerVisual): Vector3 {
    return actor.headPoint(this.head);
  }

  // —— 事件 ——
  hit(kind: RunnerStatusKind, actor: RunnerVisual): void {
    const at = this.headOf(actor).clone();
    if (kind === 'shock') for (let i = 0; i < 6; i++) this.emit(this.textures.bolt, at, .5, .35, [Math.cos(i) * 2, 1, Math.sin(i) * 2]);
    if (kind === 'web') this.emit(this.textures.web, at.clone().setY(at.y - .6), 1.4, .4, [0, 0, 0]);
    if (kind === 'emp') for (let i = 0; i < 8; i++) this.emit(this.textures.bolt, at, .4, .5, [Math.cos(i) * 1.5, .6, Math.sin(i) * 1.5], 0, false, 0xb07bff);
    if (kind === 'stunChariot') {
      this.emit(this.textures.ring, at.clone().setY(at.y - .35), 2.6, .34, [0, 0, 0], 0, true, 0xff5a45);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.emit(this.textures.star, at, .42, .65, [Math.cos(a) * 2.6, 1.5 + (i % 2) * .7, Math.sin(a) * 2.6], -4.5);
      }
    }
  }

  blocked(actor: RunnerVisual): void {
    const at = this.headOf(actor).clone();
    at.y += .5;
    this.emit(this.textures.ring, at, 2.2, .3, [0, 0, 0]);
  }

  reward(kind: RewardKind, actor: RunnerVisual): void {
    const at = this.headOf(actor).clone();
    const color = kind === 'stim' ? 0x7dff8a : kind === 'rose' ? 0xffcc33 : kind === 'toy' ? 0xff9ad5 : 0x8fe8ff;
    this.emit(this.textures.glow, at, 2.4, .35, [0, 0, 0], 0, true, color);
    for (let i = 0; i < 7; i++) this.emit(this.textures.star, at, .35, .6, [Math.cos(i) * 2, 1.5, Math.sin(i) * 2], -3);
    if (kind === 'toy') {
      // 露娜玩偶向后抛
      const model = createRewardModel('toy');
      model.scale.setScalar(1.6);
      this.group.add(model);
      const to = this.tmp2.copy(at);
      const back = toThree(this.route.heading(this.route.distance)).multiplyScalar(-6);
      to.add(back).setY(at.y - 1.3);
      this.projectiles.push({ mesh: model, from: at.clone(), to: to.clone(), age: 0, life: .6, arc: 1.4, kind: 'shell' });
    }
  }

  beginUltimate(kind: RunGadgetId): void {
    this.dropProp();
    this.propKind = kind;
    this.propAge = 0;
    if (kind === 'tete') {
      // 寻猎蜘蛛：占位小蜘蛛趴在肩上（黑身体 + 八条腿）
      const spider = new Group();
      const ink = new MeshBasicMaterial({ color: 0x0e0f14 });
      applyCurvedWorld(ink);
      const body = new Mesh(new SphereGeometry(.13, 12, 8), ink);
      const head = new Mesh(new SphereGeometry(.08, 10, 8), ink);
      head.position.z = .15;
      spider.add(body, head);
      for (let i = 0; i < 8; i++) {
        const leg = new Mesh(new PlaneGeometry(.26, .025), ink);
        leg.material.side = DoubleSide;
        const side = i < 4 ? 1 : -1, k = i % 4;
        leg.position.set(side * .15, -.02, -.09 + k * .07);
        leg.rotation.set(0, side * (.4 + k * .25), side * -.5);
        spider.add(leg);
      }
      const eye = new Mesh(new SphereGeometry(.025, 6, 4), new MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }));
      eye.position.set(0, .04, .22);
      spider.add(eye);
      this.spider = spider;
      this.group.add(spider);
      return;
    }
    const launcher = createLauncherProp(kind, kind === 'nannan' ? .91 : .94);
    if (!launcher) return;
    launcher.name = `run-launcher-${kind}`;
    this.prop = launcher;
    this.group.add(launcher);
  }

  private dropProp(): void {
    this.attached?.setUltimateLauncher(null);
    if (this.prop) { this.prop.removeFromParent(); this.prop = null; }
    if (this.spider) { this.spider.removeFromParent(); disposeLootModel(this.spider); this.spider = null; }
    this.propKind = null;
  }

  launcherShot(kind: 'lulu' | 'nannan', actor: RunnerVisual, marker: ChaseMarker | null): Vector3 {
    actor.syncPresentation();
    const muzzle = new Vector3();
    if (!actor.launcherMuzzle(muzzle)) muzzle.copy(this.headOf(actor)).y -= .32;
    if (kind === 'nannan' && marker) {
      const model = createThrowableProp('nannan', .48);
      if (model) {
        placeOnRoute(this.anchor, this.route, 0, marker.distance, .18);
        model.name = 'run-round-dewar';
        this.sharedProps.add(model);
        model.position.copy(muzzle);
        this.group.add(model);
        this.projectiles.push({ mesh: model, from: muzzle.clone(), to: this.anchor.position.clone(), age: 0, life: .32, arc: .26, kind: 'grenade' });
      }
    } else if (kind === 'lulu') {
      const mesh = createShellProp('lulu', .61);
      if (mesh) {
        this.shell?.mesh.removeFromParent();
        mesh.name = 'run-round-lulu';
        this.shell = { mesh, from: muzzle.clone(), trailClock: 0 };
        mesh.position.copy(muzzle);
        this.group.add(mesh);
      }
      for (let i = 0; i < 8; i++) this.emit(this.textures.ember, muzzle, .45, .4, [Math.cos(i) * 2.5, .5, Math.sin(i) * 2.5], -2, true);
    }
    return bendPoint(muzzle);
  }

  /** 身后留下的标记（冰霜 / 火 / 网 / 玩偶）。 */
  placeMarker(marker: ChaseMarker, route: RouteWorld): void {
    const root = new Group();
    root.name = `chase-marker-${marker.kind}`;
    placeOnRoute(root, route, 0, marker.distance, 0);
    const sprites: Sprite[] = [];
    let model: Group | null = null;
    let plane: Mesh | null = null;
    const add = (map: CanvasTexture, x: number, y: number, z: number, size: number) => {
      const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
      s.position.set(x, y, z); s.scale.setScalar(size);
      root.add(s); sprites.push(s);
    };
    if (marker.kind === 'fire') for (let i = 0; i < 9; i++) add(this.textures.flame, (i % 3 - 1) * 2.2 + Math.sin(i) * .5, .7, (Math.floor(i / 3) - 1) * 1.6, 1.4 + (i % 2) * .4);
    else if (marker.kind === 'frost') for (let i = 0; i < 6; i++) add(this.textures.snow, (i % 3 - 1) * 2, 1 + (i % 2) * .6, (i < 3 ? -.6 : .6), 1.1);
    else if (marker.kind === 'web' || marker.kind === 'toy') {
      if (marker.kind === 'web') {
        const material = new MeshBasicMaterial({ map: this.textures.webGround, transparent: true, depthWrite: false, side: DoubleSide });
        applyCurvedWorld(material);
        plane = new Mesh(new PlaneGeometry(7.5, 7.5), material);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = .05;
        root.add(plane);
      } else {
        model = createRewardModel('toy');
        model.scale.setScalar(2.0);
        model.position.y = .68;
        root.add(model);
        add(this.textures.heart, .6, 1.4, 0, .5);
      }
    }
    this.group.add(root);
    this.markers.set(marker.id, { marker, root, sprites, model, plane });
    // 大招发射物：从角色身上飞向标记
    if (this.attached && marker.kind === 'web') {
      const from = this.headOf(this.attached).clone();
      const to = root.position.clone();
      const mesh = new Group();
      const material = new MeshBasicMaterial({ color: 0x15161c, toneMapped: false });
      applyCurvedWorld(material);
      const ball = new Mesh(new SphereGeometry(.26, 12, 8), material);
      mesh.add(ball);
      this.group.add(mesh);
      this.projectiles.push({ mesh, from, to, age: 0, life: .45, arc: 1.6, kind: 'web' });
    }
  }

  private dropMarker(id: number): void {
    const view = this.markers.get(id);
    if (!view) return;
    view.root.removeFromParent();
    for (const s of view.sprites) s.material.dispose();
    if (view.model) disposeLootModel(view.model);
    if (view.plane) { view.plane.geometry.dispose(); (view.plane.material as MeshBasicMaterial).dispose(); }
    this.markers.delete(id);
  }

  markerHit(marker: ChaseMarker): void {
    this.dropMarker(marker.id);
  }

  /** 疾风扑中的一瞬：漫画字“抓到了!” + 冲击圈 + 星星。 */
  captureBurst(actor: RunnerVisual): void {
    const at = this.headOf(actor).clone();
    at.y += .75;
    // 抓捕镜头离得很近（约 2.8 m 侧拍）：字和冲击圈都要小，别盖住两人。
    this.emit(this.textures.caught, at, .95, .9, [0, .35, 0]);
    this.emit(this.textures.ring, at, 1.5, .3, [0, 0, 0]);
    for (let i = 0; i < 8; i++) this.emit(this.textures.star, at, .22, .6, [Math.cos(i * .8) * 1.6, 1.2, Math.sin(i * .8) * 1.6], -4);
  }

  revive(chaser: CubeChaser): void {
    chaser.group.getWorldPosition(this.tmp);
    this.tmp.y += 1;
    for (let i = 0; i < 3; i++) this.emit(this.textures.web, this.tmp, 2.2 + i * .6, .6 + i * .15, [0, 0, 0]);
  }

  preparePose(session: GameSession, actor: RunnerVisual, reduced: boolean): void {
    this.attach(actor);
    const pursuit = session.pursuit;
    const gadgets = session.gadgets;
    const d = pursuit.dominant;
    const captureTime = actor.group.userData.captureTime as number | undefined;
    this.input.kind = captureTime !== undefined ? 'captured' : d?.kind ?? null;
    this.input.age = captureTime ?? d?.age ?? 0;
    this.input.total = d?.total ?? 0;
    const spec = ULTIMATE[gadgets.kind];
    this.input.ult = gadgets.ultAge < spec.castSeconds && captureTime === undefined && !pursuit.captured
      ? { kind: gadgets.kind, age: gadgets.ultAge } : null;
    this.input.reduced = reduced;
    if (this.propKind && !this.input.ult) this.dropProp();
    if (this.prop && this.input.ult) {
      const age = this.input.ult.age;
      const aim = Math.min(1, Math.max(0, age / .16), Math.max(0, (spec.castSeconds - age) / .17));
      const recoil = Math.min(1, Math.max(0, (age - spec.releaseAt) / .035), Math.max(0, (spec.releaseAt + .19 - age) / .15));
      this.prop.visible = aim > .2;
      actor.setUltimateLauncher({ prop: this.prop, aim, recoil });
    }
  }

  update(session: GameSession, actor: RunnerVisual, chaser: CubeChaser, dt: number, camera: Camera, reduced: boolean): void {
    this.time += dt;
    const pursuit = session.pursuit;
    const d = pursuit.dominant;
    const head = this.headOf(actor);
    camera.getWorldPosition(this.tmp2);
    const toCamera = this.tmp2.sub(head).normalize();
    const knocked = d && (d.kind === 'knockC4' || d.kind === 'knockGrenade' || d.kind === 'stunChariot');
    const lying = !!knocked && d!.age > (d!.kind === 'stunChariot' ? .62 : .75) && d!.age < d!.total - .45;
    // 局内受击 / 电刺 / 电网 / EMP / 击飞倒地前 / 被抓时同步替换氮氮 O 型嘴震惊脸
    if (actor.characterId === 'nannan') {
      const shockKind = d?.kind;
      const inRunShock =
        (shockKind === 'stumble' || shockKind === 'shock' || shockKind === 'web' || shockKind === 'emp' ||
          ((shockKind === 'knockC4' || shockKind === 'knockGrenade' || shockKind === 'stunChariot') && !lying))
          ? d : null;
      if (pursuit.captured) {
        actor.setFaceShock(1);
      } else if (inRunShock && inRunShock.total > 0) {
        const remain = Math.max(0, inRunShock.total - inRunShock.age);
        const fadeOut = Math.min(1, remain / 0.16);
        const fadeIn = Math.min(1, inRunShock.age / 0.04);
        actor.setFaceShock(fadeIn * fadeOut);
      } else {
        actor.setFaceShock(0);
      }
    }
    // 金星：晕倒全程（醒来最后 0.3 s 消散）、踉跄前六成
    const starsOn = !!d && ((knocked && d.age < d.total - .3) || (d.kind === 'stumble' && d.age < d.total * .62));
    this.stars.forEach((s, i) => {
      s.visible = starsOn;
      if (!starsOn) return;
      const a = this.time * 5.2 + (i / this.stars.length) * Math.PI * 2;
      s.position.copy(head).add(this.tmp.set(Math.cos(a) * .5, .48 + Math.sin(a * 2) * .06, Math.sin(a) * .5));
      s.scale.setScalar(.34 + .08 * Math.sin(this.time * 9 + i));
      s.material.rotation = a;
    });
    // 转圈眼 + 吐舌头：仰躺时脸朝上，摄像机从后上方能看到脸
    const right = this.tmp.crossVectors(toCamera, new Vector3(0, 1, 0)).normalize();
    this.eyes.forEach((e, i) => {
      e.visible = lying;
      if (!lying) return;
      e.position.copy(head).addScaledVector(toCamera, .3).addScaledVector(right, (i ? 1 : -1) * .11);
      e.position.y += .02;
      e.scale.setScalar(.15);
      e.material.rotation = (i ? 1 : -1) * this.time * 8;
    });
    this.tongue.visible = lying;
    if (lying) {
      this.tongue.position.copy(head).addScaledVector(toCamera, .32);
      this.tongue.position.y -= .14;
      this.tongue.scale.set(.12, .14 + .02 * Math.sin(this.time * 6), 1);
    }
    // 电击：身上乱窜的电弧
    const shocked = d?.kind === 'shock';
    this.arcs.forEach((a, i) => {
      a.visible = shocked && Math.random() > .25;
      if (!a.visible) return;
      a.position.copy(head).add(this.tmp.set((Math.random() - .5) * .8, -.3 - Math.random() * 1.1, (Math.random() - .5) * .6));
      a.scale.setScalar(.35 + Math.random() * .3);
      a.material.rotation = Math.random() * Math.PI * 2;
      a.material.color.set(i % 2 ? 0x9ff4ff : 0xffffff);
    });
    // 电网缠身 / EMP 静电
    const webbed = d?.kind === 'web';
    this.webWrap.visible = webbed;
    if (webbed) {
      this.webWrap.position.copy(head);
      this.webWrap.position.y -= .9;
      this.webWrap.scale.setScalar(1.3 + .05 * Math.sin(this.time * 7));
      this.webWrap.material.color.set(0x5fe1ff);
      this.webWrap.material.rotation = Math.sin(this.time * 3) * .2;
    }
    if ((d?.kind === 'emp' || pursuit.gadgetLockRemaining > 0) && !reduced && Math.random() < dt * (d?.kind === 'emp' ? 14 : 3)) {
      this.emit(this.textures.bolt, head.clone().add(this.tmp.set((Math.random() - .5) * .9, -Math.random() * 1.2, (Math.random() - .5) * .6)), .3, .16, [0, .3, 0], 0, false, 0xb07bff);
    }
    // 激素枪光环 / 金玫瑰 / 飞行
    const immune = pursuit.immuneRemaining > 0;
    const rose = pursuit.roseRemaining > 0;
    this.aura.visible = immune || rose;
    if (this.aura.visible) {
      this.aura.position.copy(head); this.aura.position.y -= .6;
      this.aura.scale.setScalar(2.4 + .25 * Math.sin(this.time * 6));
      this.aura.material.color.set(immune ? 0x5dff7a : 0xffc23a);
      this.aura.material.opacity = .5 * Math.min(1, (immune ? pursuit.immuneRemaining : pursuit.roseRemaining) / .6);
    }
    if (rose && !reduced && Math.random() < dt * 10) {
      this.emit(this.textures.star, head.clone().add(this.tmp.set((Math.random() - .5) * 1.2, -Math.random() * 1.4, -.4)), .22, .5, [0, .4, -3], -1, false, 0xffd25a);
    }
    // 医疗无人机：叠几层就绕几架（最多显示 3 架）
    const shown = Math.min(3, pursuit.shields);
    while (this.drones.length < shown) {
      const drone = createRewardModel('drone');
      drone.scale.setScalar(1.3);
      this.group.add(drone);
      this.drones.push(drone);
    }
    while (this.drones.length > shown) { const drone = this.drones.pop()!; drone.removeFromParent(); disposeLootModel(drone); }
    this.drones.forEach((drone, i) => {
      const a = this.time * 2.1 + (i / Math.max(1, shown)) * Math.PI * 2;
      drone.position.copy(head).add(this.tmp.set(Math.cos(a) * .75, .45 + Math.sin(this.time * 4 + i) * .08, Math.sin(a) * .75));
      drone.rotation.set(0, -a, Math.sin(this.time * 3 + i) * .15);
      drone.traverse(o => { if (/^rotor/i.test(o.name)) o.rotation.y += dt * 40; });
    });
    // Follow the same route coordinate that powers the pursuit HUD.
    if (this.shell) {
      const flight = pursuit.chaseShell;
      const { mesh, from } = this.shell;
      if (!flight || pursuit.captured) {
        mesh.removeFromParent();
        this.shell = null;
      } else {
        const age = pursuit.clock - flight.launchedAt;
        const homing = Math.min(1, age / .45);
        placeOnRoute(mesh, this.route, flight.lateral * (1 - homing), flight.distance, 1.35);
        if (age < .12) mesh.position.lerp(from, 1 - age / .12);
        mesh.rotateY(Math.PI);
        mesh.rotateX(Math.PI / 2);
        this.shell.trailClock -= dt;
        if (this.shell.trailClock <= 0) {
          this.shell.trailClock = reduced ? .13 : .043;
          const tail = bendPoint(this.tmp.copy(mesh.position));
          this.emit(this.textures.ember, tail, .32, .22, [0, .3, 0], 0, true);
        }
      }
    }
    // 大招手持道具（发射器 / 蜘蛛）
    if (this.propKind) {
      this.propAge += dt;
      if (this.spider) {
        this.spider.position.copy(head);
        this.spider.position.y -= .15;
        const back = toThree(this.route.heading(this.route.distance)).multiplyScalar(-.3);
        this.spider.position.add(back).add(this.tmp.set(0, 0, 0));
        this.spider.lookAt(this.tmp.copy(this.spider.position).add(back));
        const pop = Math.min(1, this.propAge / .15);
        this.spider.scale.setScalar(pop * (1 + .1 * Math.sin(this.propAge * 30)));
      }
    }
    // 飞行中的发射物
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      const t = Math.min(1, p.age / p.life);
      p.mesh.position.lerpVectors(p.from, p.to, t);
      p.mesh.position.y += Math.sin(t * Math.PI) * p.arc;
      p.mesh.rotation.set(t * 8, t * 3, 0);
      if (p.kind === 'web') p.mesh.scale.setScalar(1 + t * 4);
      if (t >= 1) {
        p.mesh.removeFromParent();
        if (!this.sharedProps.has(p.mesh)) disposeLootModel(p.mesh);
        this.projectiles.splice(i, 1);
        if (p.kind === 'web') this.emit(this.textures.web, p.to.clone().setY(p.to.y + .8), 3, .5, [0, 0, 0]);
      }
    }
    // 留在身后的标记：只做轻微动效（玩家一般看不到，疾风逼近时才在画面里）
    for (const view of this.markers.values()) {
      placeOnRoute(view.root, this.route, 0, view.marker.distance, 0);
      bendPoint(view.root.position);
      view.sprites.forEach((s, i) => {
        if (view.marker.kind === 'fire') { s.scale.y = 1.5 + .25 * Math.sin(this.time * 12 + i); s.material.rotation = Math.sin(this.time * 5 + i) * .1; }
        else s.material.rotation += dt * (i % 2 ? 1 : -1);
      });
      if (view.model) view.model.rotation.y += dt;
    }
    // 疾风被困
    const hold = pursuit.chaserHold?.kind ?? null;
    const visible = chaser.group.visible;
    chaser.group.getWorldPosition(this.tmp);
    this.iceBlock.visible = visible && hold === 'frost';
    if (this.iceBlock.visible) {
      this.iceBlock.position.copy(this.tmp); this.iceBlock.position.y += 1.1;
      const s = 1.5 * Math.min(1, (pursuit.clock - pursuit.chaserHold!.started) / .2);
      this.iceBlock.scale.set(s, s * 1.1, s * 1.3);
    }
    this.chaserWeb.visible = visible && hold === 'web';
    if (this.chaserWeb.visible) {
      this.chaserWeb.position.copy(this.tmp); this.chaserWeb.position.y += 1.2;
      this.chaserWeb.scale.setScalar(3.2);
      this.chaserWeb.material.color.set(0xffffff);
    }
    this.chaserFx.forEach((s, i) => {
      s.visible = visible && (hold === 'frost' || hold === 'fire' || hold === 'toy');
      if (!s.visible) return;
      const map = hold === 'frost' ? this.textures.snow : hold === 'fire' ? this.textures.flame : this.textures.heart;
      if (s.material.map !== map) { s.material.map = map; s.material.needsUpdate = true; }
      const a = this.time * 1.7 + i;
      s.position.copy(this.tmp).add(this.tmp2.set(Math.cos(a) * 1.1, .6 + ((this.time * .8 + i / 6) % 1) * 1.8, Math.sin(a) * 1.1));
      s.scale.setScalar(hold === 'fire' ? .9 : .45);
    });

    for (const p of this.puffs) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const k = Math.min(1, p.age / p.life);
      p.sprite.visible = k < 1;
      p.velocity.y += p.gravity * dt;
      p.sprite.position.copy(p.origin).addScaledVector(p.velocity, p.age);
      p.sprite.scale.setScalar(p.size * (.5 + .7 * (1 - (1 - Math.min(1, k * 2.5)) ** 3)));
      p.sprite.material.opacity = 1 - Math.max(0, (k - .6) / .4);
    }
  }

  reset(actor?: RunnerVisual): void {
    this.pose.restore();
    if (actor) {
      this.attach(actor);
      if (actor.characterId === 'nannan') actor.setFaceShock(0);
    }
    this.input.kind = null; this.input.ult = null;
    this.dropProp();
    this.shell?.mesh.removeFromParent();
    this.shell = null;
    for (const id of [...this.markers.keys()]) this.dropMarker(id);
    for (const p of this.projectiles) {
      p.mesh.removeFromParent();
      if (!this.sharedProps.has(p.mesh)) disposeLootModel(p.mesh);
    }
    this.projectiles.length = 0;
    for (const drone of this.drones.splice(0)) { drone.removeFromParent(); disposeLootModel(drone); }
    for (const s of [...this.stars, ...this.eyes, this.tongue, ...this.arcs, this.webWrap, this.aura, ...this.chaserFx, this.chaserWeb]) s.visible = false;
    this.iceBlock.visible = false;
    for (const p of this.puffs) { p.age = p.life = 1; p.sprite.visible = false; }
  }

  dispose(): void {
    this.reset();
    if (this.attached) this.attached.statusOverlay = null;
    this.group.removeFromParent();
    for (const t of Object.values(this.textures)) t.dispose();
    this.iceGeometry.dispose();
    (this.iceBlock.material as MeshBasicMaterial).dispose();
  }
}


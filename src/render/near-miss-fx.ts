import {
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
} from 'three';
import type { NearMissEvent } from '../game/near-miss';
import type { Runner } from '../game/runner';
import type { RouteWorld } from '../game/route';
import { placeOnRoute } from './coords';
import { applyCurvedWorld } from './curved-world';

const ACCENTS: Record<string, string> = {
  nannan: '#3be8ff',
  lulu: '#ff6ba9',
  tete: '#d8ff4d',
};

const HOT_GOLD = '#ffe44d';

interface GroundStreak {
  mesh: Mesh;
  material: MeshBasicMaterial;
  age: number;
  duration: number;
  lateralOffset: number;
  baseDistance: number;
  followRunner: boolean;
  startLen: number;
  endLen: number;
  width: number;
  height: number;
  lagSpeed: number;
  maxOpacity: number;
}

interface SlashBurst {
  mesh: Mesh;
  material: MeshBasicMaterial;
  age: number;
  duration: number;
  lateralOffset: number;
  distanceOffset: number;
  heightOffset: number;
  startScale: number;
  endScale: number;
  rollZ: number;
  tiltX: number;
  spinZ: number;
}

function makeFootStreakTexture(accent: string, hot: boolean): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 512);

  // 粗黑三渲二漫画描边尖刃速度线（+Z 为前进方向，尖端朝前）
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.lineTo(94, 152);
  ctx.lineTo(84, 378);
  ctx.lineTo(64, 496);
  ctx.lineTo(44, 378);
  ctx.lineTo(34, 152);
  ctx.closePath();
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.lineWidth = 13;
  ctx.strokeStyle = '#111018';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 角色主题色 / 高连击金黄内带
  ctx.beginPath();
  ctx.moveTo(64, 42);
  ctx.lineTo(82, 162);
  ctx.lineTo(74, 366);
  ctx.lineTo(64, 452);
  ctx.lineTo(54, 366);
  ctx.lineTo(46, 162);
  ctx.closePath();
  ctx.fillStyle = hot ? HOT_GOLD : accent;
  ctx.fill();

  // 中心纯白高光锋线
  ctx.beginPath();
  ctx.moveTo(64, 62);
  ctx.lineTo(71, 178);
  ctx.lineTo(64, 390);
  ctx.lineTo(57, 178);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 尾部一对极简漫画折断短线
  ctx.fillStyle = '#111018';
  ctx.fillRect(24, 392, 10, 48);
  ctx.fillRect(94, 372, 10, 56);
  ctx.fillStyle = hot ? accent : '#ffffff';
  ctx.fillRect(27, 396, 4, 40);
  ctx.fillRect(97, 376, 4, 48);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeWhooshArcTexture(accent: string, hot: boolean): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // 弧形黑描边漫画破风刀光
  ctx.beginPath();
  ctx.moveTo(192, 26);
  ctx.quadraticCurveTo(48, 124, 188, 232);
  ctx.quadraticCurveTo(106, 128, 192, 26);
  ctx.closePath();
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#111018';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 内部高饱和色锋带
  ctx.beginPath();
  ctx.moveTo(182, 48);
  ctx.quadraticCurveTo(78, 126, 178, 212);
  ctx.quadraticCurveTo(116, 128, 182, 48);
  ctx.closePath();
  ctx.fillStyle = hot ? HOT_GOLD : accent;
  ctx.fill();

  // 三颗外飞漫画锐刺火花
  const sparks: Array<[number, number, number]> = [
    [66, 62, -0.55],
    [42, 128, 0.0],
    [68, 194, 0.55],
  ];
  for (const [sx, sy, rot] of sparks) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(0, -8);
    ctx.lineTo(22, 0);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fillStyle = hot ? accent : HOT_GOLD;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#111018';
    ctx.stroke();
    ctx.restore();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeJumpChevronTexture(accent: string, hot: boolean): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // 双层黑描边漫画踏空气浪箭纹
  for (const [yOffset, fill] of [
    [0, hot ? HOT_GOLD : accent],
    [62, '#fffdf6'],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(128, 42 + yOffset);
    ctx.lineTo(226, 126 + yOffset);
    ctx.lineTo(194, 152 + yOffset);
    ctx.lineTo(128, 96 + yOffset);
    ctx.lineTo(62, 152 + yOffset);
    ctx.lineTo(30, 126 + yOffset);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#111018';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * 任务 2 · 极限闪避（Near-Miss）3D 脚底漫画速度线与擦肩破风特效。
 * - 触发瞬间：脚底 6 根黑描边漫画速度针束向后急掠 + 按闪避类型（变道/跳越/滑铲）的破风刀光；
 * - 加速奖励持续期（~1s）：脚跟两侧持续拖出轻快节奏的漫画气流速度线，随微加速平滑衰减。
 * 全材质接入 CurvedWorld，零穿地、零 Z-fighting、与任务 1 地面导流线和任务 6 急坠环完全兼容。
 */
export class NearMissFx {
  private readonly root = new Group();
  private readonly trailGroup = new Group();
  private readonly trailMeshes: Mesh[] = [];
  private readonly trailMats: MeshBasicMaterial[] = [];
  private readonly flatGeo = new PlaneGeometry(1, 1);
  private readonly uprightGeo = new PlaneGeometry(1, 1);
  private readonly streaks: GroundStreak[] = [];
  private readonly slashes: SlashBurst[] = [];
  private readonly streakTextures = new Map<string, CanvasTexture>();
  private readonly whooshTextures = new Map<string, CanvasTexture>();
  private readonly chevronTextures = new Map<string, CanvasTexture>();
  private trailPhase = 0;
  private trailKey = '';

  constructor(private readonly scene: Scene) {
    this.root.name = 'near-miss-fx';
    // 贴地平铺平面（+Z 朝前，纹理顶部指向跑道前方）
    this.flatGeo.rotateX(-Math.PI / 2);

    const trailConfigs: Array<[number, number, number, number]> = [
      [-0.56, -0.95, 0.20, 2.35],
      [0.56, -0.95, 0.20, 2.35],
      [-0.92, -1.65, 0.15, 1.85],
      [0.92, -1.65, 0.15, 1.85],
    ];
    for (const [lx, lz, w, len] of trailConfigs) {
      const mat = new MeshBasicMaterial({
        map: this.streakTexture('nannan', false),
        color: new Color(0xffffff),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        toneMapped: false,
        opacity: 0,
      });
      applyCurvedWorld(mat);
      const mesh = new Mesh(this.flatGeo, mat);
      mesh.position.set(lx, 0.058, lz);
      mesh.scale.set(w, 1, len);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.trailGroup.add(mesh);
      this.trailMeshes.push(mesh);
      this.trailMats.push(mat);
    }
    this.trailGroup.visible = false;
    this.root.add(this.trailGroup);
    this.scene.add(this.root);
  }

  private accentFor(characterId: string): string {
    return ACCENTS[characterId] ?? ACCENTS.nannan;
  }

  private streakTexture(characterId: string, hot: boolean): CanvasTexture {
    const key = `${ACCENTS[characterId] ? characterId : 'nannan'}:${hot ? 'hot' : 'std'}`;
    let tex = this.streakTextures.get(key);
    if (!tex) {
      tex = makeFootStreakTexture(this.accentFor(characterId), hot);
      this.streakTextures.set(key, tex);
    }
    return tex;
  }

  private whooshTexture(characterId: string, hot: boolean): CanvasTexture {
    const key = `${ACCENTS[characterId] ? characterId : 'nannan'}:${hot ? 'hot' : 'std'}`;
    let tex = this.whooshTextures.get(key);
    if (!tex) {
      tex = makeWhooshArcTexture(this.accentFor(characterId), hot);
      this.whooshTextures.set(key, tex);
    }
    return tex;
  }

  private chevronTexture(characterId: string, hot: boolean): CanvasTexture {
    const key = `${ACCENTS[characterId] ? characterId : 'nannan'}:${hot ? 'hot' : 'std'}`;
    let tex = this.chevronTextures.get(key);
    if (!tex) {
      tex = makeJumpChevronTexture(this.accentFor(characterId), hot);
      this.chevronTextures.set(key, tex);
    }
    return tex;
  }

  trigger(
    event: NearMissEvent,
    runner: Runner,
    route: RouteWorld,
    characterId: string,
    reduced: boolean,
  ): void {
    const hot = event.tier >= 2;
    const streakTex = this.streakTexture(characterId, hot);
    const boostScale = event.tier === 3 ? 1.24 : event.tier === 2 ? 1.12 : 1.0;

    // 1. 脚底爆发漫画速度线束（reduced-motion 模式下精简为 2 根静态感轻提示线）
    const specs: Array<[number, number, number, number, number]> = reduced
      ? [
          [-0.62, 0.18, 1.5, 2.2, 0.20],
          [0.62, 0.18, 1.5, 2.2, 0.20],
        ]
      : [
          [-0.46, 0.22, 1.4, 3.2 * boostScale, 0.28],
          [0.46, 0.22, 1.4, 3.2 * boostScale, 0.28],
          [-0.84, 0.26, 1.7, 3.7 * boostScale, 0.34],
          [0.84, 0.26, 1.7, 3.7 * boostScale, 0.34],
          [-1.16, 0.18, 1.2, 2.6 * boostScale, 0.24],
          [1.16, 0.18, 1.2, 2.6 * boostScale, 0.24],
        ];

    for (let i = 0; i < specs.length; i++) {
      const [latOff, width, startLen, endLen, duration] = specs[i];
      const mat = new MeshBasicMaterial({
        map: streakTex,
        color: new Color(0xffffff),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        toneMapped: false,
        opacity: 0.94,
      });
      applyCurvedWorld(mat);
      const mesh = new Mesh(this.flatGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      const height = event.kind === 'roll' && i < 2 ? 1.18 : 0.062;
      const initDist = route.distance - 0.35 - (i % 3) * 0.45;
      placeOnRoute(mesh, route, runner.lateral + latOff, initDist, height);
      mesh.scale.set(width, 1, startLen);
      this.root.add(mesh);
      this.streaks.push({
        mesh,
        material: mat,
        age: 0,
        duration,
        lateralOffset: latOff,
        baseDistance: initDist,
        followRunner: i < 2,
        startLen,
        endLen,
        width,
        height,
        lagSpeed: 10 + (i % 3) * 4.5,
        maxOpacity: i < 4 ? 0.95 : 0.80,
      });
    }

    if (reduced) return;

    // 2. 按闪避动作类型生成贴身破风刀光 / 气浪箭纹
    if (event.kind === 'lane') {
      const mat = new MeshBasicMaterial({
        map: this.whooshTexture(characterId, hot),
        color: new Color(0xffffff),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        opacity: 0.96,
      });
      applyCurvedWorld(mat);
      const mesh = new Mesh(this.uprightGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      // 放在角色靠近障碍一侧（角色刚闪开的那条缝隙里）
      const sideLat = -event.lateralDir * 0.58;
      const startScale = 0.72 * boostScale;
      const rollZ = event.screenDir < 0 ? 0.16 : Math.PI - 0.16;
      placeOnRoute(mesh, route, runner.lateral + sideLat, route.distance + 0.15, runner.feetY + 0.95);
      mesh.scale.setScalar(startScale);
      mesh.rotation.z = rollZ;
      this.root.add(mesh);
      this.slashes.push({
        mesh,
        material: mat,
        age: 0,
        duration: 0.25,
        lateralOffset: sideLat,
        distanceOffset: 0.15,
        heightOffset: 0.95,
        startScale,
        endScale: 1.95 * boostScale,
        rollZ,
        tiltX: 0,
        spinZ: event.screenDir < 0 ? -0.9 : 0.9,
      });
    } else if (event.kind === 'jump') {
      const mat = new MeshBasicMaterial({
        map: this.chevronTexture(characterId, hot),
        color: new Color(0xffffff),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        opacity: 0.94,
      });
      applyCurvedWorld(mat);
      const mesh = new Mesh(this.flatGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      const startScale = 0.78 * boostScale;
      placeOnRoute(mesh, route, runner.lateral, route.distance - 0.2, Math.max(0.18, runner.feetY - 0.08));
      mesh.scale.setScalar(startScale);
      this.root.add(mesh);
      this.slashes.push({
        mesh,
        material: mat,
        age: 0,
        duration: 0.26,
        lateralOffset: 0,
        distanceOffset: -0.2,
        heightOffset: -0.08,
        startScale,
        endScale: 2.15 * boostScale,
        rollZ: 0,
        tiltX: 0,
        spinZ: 0,
      });
    } else {
      // roll：贴近下滑背脊上方飞掠的双翼气流斩
      const mat = new MeshBasicMaterial({
        map: this.chevronTexture(characterId, hot),
        color: new Color(0xffffff),
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        opacity: 0.92,
      });
      applyCurvedWorld(mat);
      const mesh = new Mesh(this.flatGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      const startScale = 0.85 * boostScale;
      placeOnRoute(mesh, route, runner.lateral, route.distance + 0.1, 1.24);
      mesh.scale.setScalar(startScale);
      this.root.add(mesh);
      this.slashes.push({
        mesh,
        material: mat,
        age: 0,
        duration: 0.26,
        lateralOffset: 0,
        distanceOffset: 0.1,
        heightOffset: 1.24,
        startScale,
        endScale: 2.05 * boostScale,
        rollZ: 0,
        tiltX: 0,
        spinZ: 0,
      });
    }
  }

  update(
    dt: number,
    runner: Runner,
    route: RouteWorld,
    boostIntensity: number,
    streak: number,
    characterId: string,
    active: boolean,
    reduced: boolean,
  ): void {
    // 1. 微加速持续期脚跟气流速度线
    const showTrail = active && !reduced && boostIntensity > 0.02;
    this.trailGroup.visible = showTrail;
    if (showTrail) {
      const hot = streak >= 2;
      const nextKey = `${characterId}:${hot ? 'hot' : 'std'}`;
      if (nextKey !== this.trailKey) {
        this.trailKey = nextKey;
        const tex = this.streakTexture(characterId, hot);
        for (const mat of this.trailMats) {
          mat.map = tex;
          mat.needsUpdate = true;
        }
      }
      this.trailPhase += dt * 26;
      placeOnRoute(this.trailGroup, route, runner.lateral, route.distance, runner.feetY * 0.25);
      for (let i = 0; i < this.trailMeshes.length; i++) {
        const mesh = this.trailMeshes[i];
        const mat = this.trailMats[i];
        const pulse = 0.5 + 0.5 * Math.sin(this.trailPhase + i * 1.65);
        const outer = i >= 2;
        const baseLen = outer ? 1.85 : 2.55;
        mesh.scale.z = baseLen * (0.72 + pulse * 0.58) * (0.75 + boostIntensity * 0.35);
        mesh.position.z = (outer ? -1.45 : -0.85) - pulse * 0.72;
        mat.opacity = boostIntensity * (outer ? 0.52 : 0.76) * (0.65 + pulse * 0.35);
      }
    }

    // 2. 爆发期脚底速度针束
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.age += dt;
      if (s.age >= s.duration || !active) {
        this.root.remove(s.mesh);
        s.material.dispose();
        this.streaks.splice(i, 1);
        continue;
      }
      const u = s.age / s.duration;
      const ease = 1 - Math.pow(1 - u, 2.4);
      const len = s.startLen + (s.endLen - s.startLen) * ease;
      const width = s.width * (1 - u * 0.35);
      const dist = s.followRunner
        ? route.distance - 0.55 - u * 2.1
        : s.baseDistance - s.lagSpeed * s.age * 0.16;
      const lat = s.followRunner ? runner.lateral + s.lateralOffset : runner.lateral + s.lateralOffset * (1 + u * 0.18);
      placeOnRoute(s.mesh, route, lat, dist, s.height);
      s.mesh.scale.set(width, 1, len);
      s.material.opacity = (1 - u * u) * s.maxOpacity;
    }

    // 3. 贴身破风刀光 / 气浪箭纹
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.age += dt;
      if (sl.age >= sl.duration || !active) {
        this.root.remove(sl.mesh);
        sl.material.dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      const u = sl.age / sl.duration;
      const ease = 1 - Math.pow(1 - u, 3);
      const scale = sl.startScale + (sl.endScale - sl.startScale) * ease;
      const h = sl.heightOffset < 0
        ? Math.max(0.16, runner.feetY + sl.heightOffset)
        : sl.heightOffset > 1.15
          ? sl.heightOffset
          : runner.feetY + sl.heightOffset;
      placeOnRoute(sl.mesh, route, runner.lateral + sl.lateralOffset, route.distance + sl.distanceOffset - u * 0.45, h);
      sl.mesh.scale.setScalar(scale);
      if (sl.rollZ !== 0) sl.mesh.rotation.z = sl.rollZ + sl.spinZ * u;
      sl.material.opacity = (1 - Math.pow(u, 1.8)) * 0.96;
    }
  }

  reset(): void {
    this.trailGroup.visible = false;
    this.trailPhase = 0;
    for (const s of this.streaks) {
      this.root.remove(s.mesh);
      s.material.dispose();
    }
    this.streaks.length = 0;
    for (const sl of this.slashes) {
      this.root.remove(sl.mesh);
      sl.material.dispose();
    }
    this.slashes.length = 0;
  }

  dispose(): void {
    this.reset();
    this.scene.remove(this.root);
    this.flatGeo.dispose();
    this.uprightGeo.dispose();
    for (const mat of this.trailMats) mat.dispose();
    for (const t of this.streakTextures.values()) t.dispose();
    for (const t of this.whooshTextures.values()) t.dispose();
    for (const t of this.chevronTextures.values()) t.dispose();
    this.streakTextures.clear();
    this.whooshTextures.clear();
    this.chevronTextures.clear();
  }
}

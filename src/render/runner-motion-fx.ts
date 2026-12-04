import {
  Camera,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { ROUTE } from '../config/rules';
import type { Runner, RunnerMotionEvent } from '../game/runner';
import type { RouteWorld } from '../game/route';
import { placeOnRoute, toThree } from './coords';
import { applyCurvedWorld } from './curved-world';
import {
  makeComicPuffFrames,
  makeHeatWispFrames,
  makeSideSpeedLineFrames,
  makeSmokeRingFrames,
} from './comic-motion-sprites';
import { clearRunnerTurbulence, setRunnerTurbulenceState } from './runner-turbulence';

interface BurstRing {
  mesh: Mesh;
  material: MeshBasicMaterial;
  frames: readonly CanvasTexture[] | null;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  lateral: number;
  distance: number;
  height: number;
  spin: number;
  maxOpacity: number;
}

interface ComicPuff {
  mesh: Mesh;
  material: MeshBasicMaterial;
  frames: readonly CanvasTexture[];
  age: number;
  duration: number;
  lateral: number;
  distance: number;
  height: number;
  vxLat: number;
  vzDist: number;
  vy: number;
  startScale: number;
  endScale: number;
  spin: number;
  spinVel: number;
}

interface SideSpeedLine {
  mesh: Mesh;
  material: MeshBasicMaterial;
  frames: readonly CanvasTexture[];
  age: number;
  duration: number;
  /** 相对角色或固定锚点的背风侧偏移（绝不穿过角色身体）。 */
  latOffset: number;
  distOffset: number;
  heightOffset: number;
  fixedLateral: number;
  fixedDistance: number;
  length: number;
  thickness: number;
  /** +1 = 尖锋朝左（左切时背风侧在右），-1 = 尖锋朝右（右切时背风侧在左）。 */
  dirSign: 1 | -1;
  tiltZ: number;
  followRunner: boolean;
  driftLat: number;
  driftDist: number;
  flatOnFloor: boolean;
  maxOpacity: number;
  cutId: number;
  threshold: number;
  completeness: number;
  phase: number;
}

const UP = new Vector3(0, 1, 0);

const ACCENTS: Record<string, string> = {
  nannan: '#3be8ff',
  lulu: '#ff6ba9',
  tete: '#d8ff4d',
};

function makeSlamBurstTexture(accent: string): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  const spikes = 8;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2 + 0.18;
    const len = i % 2 === 0 ? 114 : 94;
    const w = i % 2 === 0 ? 11 : 8;
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(48, -w * 0.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(48, w * 0.5);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : accent;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#111018';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(c, c, 64, 0, Math.PI * 2);
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#111018';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, 64, 0, Math.PI * 2);
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#fffdf6';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, 54, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeBufferPopTexture(accent: string): CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  ctx.beginPath();
  ctx.arc(c, c, 64, 0, Math.PI * 2);
  ctx.lineWidth = 13;
  ctx.strokeStyle = '#111018';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, 64, 0, Math.PI * 2);
  ctx.setLineDash([28, 14]);
  ctx.lineWidth = 7;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(c, c, 48, 0, Math.PI * 2);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeDiveStreakTexture(accent: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.beginPath();
  ctx.moveTo(32, 8);
  ctx.lineTo(42, 184);
  ctx.lineTo(32, 248);
  ctx.lineTo(22, 184);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = '#111018';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(32, 34);
  ctx.lineTo(36, 178);
  ctx.lineTo(32, 224);
  ctx.lineTo(28, 178);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * 跑局动作三渲二漫画特效系统（整合任务 3 与任务 6）：
 * - 起跳 / 二段跳踏空 / 落地 / 急坠砸地：克制小巧的 4 帧细描边纯白+主题色漫画烟圈与 2~3 团云尘；
 * - 左右换道：角色背风侧（如向左换道时的右侧）3~4 根细锐错落速度线（绝不穿过身体）+ 背风侧建模热湍流波纹连带 + 轻巧起脚/急停烟尘；
 * - 翻滚起势与贴地滑行：取消躯干遮挡弧线，仅在身后脚底踢出小巧贴地烟团与 2 根极轻后掠低线，完整突出角色动作本体。
 */
export class RunnerMotionFx {
  private readonly root = new Group();
  private readonly diveGroup = new Group();
  private readonly diveStreaks: Mesh[] = [];
  private readonly diveMat: MeshBasicMaterial;
  private readonly flatGeo = new PlaneGeometry(1, 1);
  private readonly uprightGeo = new PlaneGeometry(1, 1);
  private readonly bursts: BurstRing[] = [];
  private readonly puffs: ComicPuff[] = [];
  private readonly sideLines: SideSpeedLine[] = [];
  private readonly slamTextures = new Map<string, CanvasTexture>();
  private readonly popTextures = new Map<string, CanvasTexture>();
  private readonly diveTextures = new Map<string, CanvasTexture>();
  private readonly puffFrameSets = new Map<string, CanvasTexture[]>();
  private readonly ringFrameSets = new Map<string, CanvasTexture[]>();
  private readonly lineFrameSets = new Map<string, CanvasTexture[]>();
  private readonly wispFrameSets = new Map<string, CanvasTexture[]>();
  private diveCharacterKey = 'nannan';
  private readonly scratchLeft = new Vector3();
  private readonly scratchAnchor = new Vector3();
  private readonly scratchLeeward = new Vector3();
  private divePhase = 0;
  private slideDustClock = 0;
  private slideDustSide = 1;
  /** 左右换道触发的角色背风侧热湍流状态（仅左右换道激活，~0.24s 弹性回落）。 */
  private turbAge = 1;
  private readonly turbDuration = 0.24;
  private turbDir: 1 | -1 = 1;
  private turbClock = 0;

  constructor(private readonly scene: Scene) {
    this.root.name = 'runner-motion-fx';
    this.flatGeo.rotateX(-Math.PI / 2);

    const streakGeo = new PlaneGeometry(0.19, 1.55);
    this.diveMat = new MeshBasicMaterial({
      map: this.diveTexture('nannan'),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      opacity: 0.90,
    });
    applyCurvedWorld(this.diveMat);

    const offsets: Array<[number, number, number, number]> = [
      [-0.56, 1.32, -0.15, 0.95],
      [0.56, 1.42, -0.10, 0.90],
      [-0.36, 1.78, 0.26, 0.78],
      [0.36, 1.68, 0.24, 0.82],
    ];
    for (const [x, y, z, scale] of offsets) {
      const m = new Mesh(streakGeo, this.diveMat);
      m.position.set(x, y, z);
      m.scale.set(scale, scale, 1);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.diveGroup.add(m);
      this.diveStreaks.push(m);
    }
    this.diveGroup.visible = false;
    this.root.add(this.diveGroup);
    this.scene.add(this.root);
  }

  private keyFor(characterId: string): string {
    return ACCENTS[characterId] ? characterId : 'nannan';
  }

  private slamTexture(characterId: string): CanvasTexture {
    const key = this.keyFor(characterId);
    let tex = this.slamTextures.get(key);
    if (!tex) {
      tex = makeSlamBurstTexture(ACCENTS[key]);
      this.slamTextures.set(key, tex);
    }
    return tex;
  }

  private popTexture(characterId: string): CanvasTexture {
    const key = this.keyFor(characterId);
    let tex = this.popTextures.get(key);
    if (!tex) {
      tex = makeBufferPopTexture(ACCENTS[key]);
      this.popTextures.set(key, tex);
    }
    return tex;
  }

  private diveTexture(characterId: string): CanvasTexture {
    const key = this.keyFor(characterId);
    let tex = this.diveTextures.get(key);
    if (!tex) {
      tex = makeDiveStreakTexture(ACCENTS[key]);
      this.diveTextures.set(key, tex);
    }
    return tex;
  }

  private puffFrames(characterId: string): CanvasTexture[] {
    const key = this.keyFor(characterId);
    let set = this.puffFrameSets.get(key);
    if (!set) {
      set = makeComicPuffFrames(ACCENTS[key]);
      this.puffFrameSets.set(key, set);
    }
    return set;
  }

  private ringFrames(characterId: string): CanvasTexture[] {
    const key = this.keyFor(characterId);
    let set = this.ringFrameSets.get(key);
    if (!set) {
      set = makeSmokeRingFrames(ACCENTS[key]);
      this.ringFrameSets.set(key, set);
    }
    return set;
  }

  private sideLineFrames(characterId: string): CanvasTexture[] {
    const key = this.keyFor(characterId);
    let set = this.lineFrameSets.get(key);
    if (!set) {
      set = makeSideSpeedLineFrames(ACCENTS[key]);
      this.lineFrameSets.set(key, set);
    }
    return set;
  }

  private heatWispFrames(characterId: string): CanvasTexture[] {
    const key = this.keyFor(characterId);
    let set = this.wispFrameSets.get(key);
    if (!set) {
      set = makeHeatWispFrames(ACCENTS[key]);
      this.wispFrameSets.set(key, set);
    }
    return set;
  }

  private spawnRing(
    route: RouteWorld,
    mapOrFrames: CanvasTexture | readonly CanvasTexture[],
    lateral: number,
    distance: number,
    height: number,
    startScale: number,
    endScale: number,
    duration: number,
    spin: number,
    maxOpacity = 0.90,
  ): void {
    const frames = Array.isArray(mapOrFrames) ? mapOrFrames : null;
    const firstMap = frames ? frames[0] : (mapOrFrames as CanvasTexture);
    const mat = new MeshBasicMaterial({
      map: firstMap,
      color: new Color(0xffffff),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
      opacity: maxOpacity,
    });
    applyCurvedWorld(mat);
    const mesh = new Mesh(this.flatGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.scale.setScalar(startScale);
    placeOnRoute(mesh, route, lateral, distance, height);
    this.root.add(mesh);
    this.bursts.push({
      mesh,
      material: mat,
      frames,
      age: 0,
      duration,
      startScale,
      endScale,
      lateral,
      distance,
      height,
      spin,
      maxOpacity,
    });
  }

  private spawnPuff(
    route: RouteWorld,
    frames: readonly CanvasTexture[],
    lateral: number,
    distance: number,
    height: number,
    vxLat: number,
    vzDist: number,
    vy: number,
    startScale: number,
    endScale: number,
    duration: number,
    spin = (Math.random() - 0.5) * 1.2,
    spinVel = (Math.random() - 0.5) * 1.8,
  ): void {
    while (this.puffs.length >= 20) {
      const oldest = this.puffs.shift();
      if (oldest) {
        this.root.remove(oldest.mesh);
        oldest.material.dispose();
      }
    }
    const mat = new MeshBasicMaterial({
      map: frames[0],
      color: new Color(0xffffff),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      opacity: 0.94,
    });
    applyCurvedWorld(mat);
    const mesh = new Mesh(this.uprightGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.scale.setScalar(startScale);
    placeOnRoute(mesh, route, lateral, distance, height);
    this.root.add(mesh);
    this.puffs.push({
      mesh,
      material: mat,
      frames,
      age: 0,
      duration,
      lateral,
      distance,
      height,
      vxLat,
      vzDist,
      vy,
      startScale,
      endScale,
      spin,
      spinVel,
    });
  }

  private spawnSideLine(
    route: RouteWorld,
    frames: readonly CanvasTexture[],
    opts: {
      latOffset: number;
      distOffset: number;
      heightOffset: number;
      fixedLateral: number;
      fixedDistance: number;
      length: number;
      thickness: number;
      dirSign: 1 | -1;
      tiltZ?: number;
      duration: number;
      followRunner: boolean;
      driftLat: number;
      driftDist: number;
      flatOnFloor?: boolean;
      maxOpacity?: number;
      cutId?: number;
      threshold?: number;
      phase?: number;
    },
  ): void {
    while (this.sideLines.length >= 16) {
      const oldest = this.sideLines.shift();
      if (oldest) {
        this.root.remove(oldest.mesh);
        oldest.material.dispose();
      }
    }
    const maxOpacity = opts.maxOpacity ?? 0.92;
    const mat = new MeshBasicMaterial({
      map: frames[0],
      color: new Color(0xffffff),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: Boolean(opts.flatOnFloor),
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
      opacity: maxOpacity,
    });
    applyCurvedWorld(mat);
    const mesh = new Mesh(opts.flatOnFloor ? this.flatGeo : this.uprightGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = opts.flatOnFloor ? 3 : 4;
    const initLat = opts.fixedLateral + opts.latOffset;
    const initDist = opts.fixedDistance + opts.distOffset;
    placeOnRoute(mesh, route, initLat, initDist, opts.heightOffset);
    if (opts.flatOnFloor) {
      // 贴地顺跑道向后细线（旋转 90° 让尖锋顺着跑道纵轴）
      mesh.rotation.y += Math.PI * 0.5;
      mesh.scale.set(opts.length, 1, opts.thickness);
    } else {
      mesh.scale.set(opts.length * opts.dirSign, opts.thickness, 1);
      if (opts.tiltZ) mesh.rotation.z += opts.tiltZ * opts.dirSign;
    }
    const cutId = opts.cutId ?? 0;
    const threshold = opts.threshold ?? 0;
    const completeness = cutId > 0 ? 0 : 1;
    if (completeness < threshold) mesh.visible = false;
    this.root.add(mesh);
    this.sideLines.push({
      mesh,
      material: mat,
      frames,
      age: 0,
      duration: opts.duration,
      latOffset: opts.latOffset,
      distOffset: opts.distOffset,
      heightOffset: opts.heightOffset,
      fixedLateral: opts.fixedLateral,
      fixedDistance: opts.fixedDistance,
      length: opts.length,
      thickness: opts.thickness,
      dirSign: opts.dirSign,
      tiltZ: opts.tiltZ ?? 0,
      followRunner: opts.followRunner,
      driftLat: opts.driftLat,
      driftDist: opts.driftDist,
      flatOnFloor: Boolean(opts.flatOnFloor),
      maxOpacity,
      cutId,
      threshold,
      completeness,
      phase: opts.phase ?? 0,
    });
  }

  trigger(event: RunnerMotionEvent, route: RouteWorld, characterId: string, reduced: boolean): void {
    if (reduced) return;
    const puffs = this.puffFrames(characterId);
    const rings = this.ringFrames(characterId);
    const lines = this.sideLineFrames(characterId);
    const wisps = this.heatWispFrames(characterId);

    switch (event.type) {
      case 'fast-fall-start':
        return;

      case 'fast-fall-slam': {
        this.spawnRing(route, this.slamTexture(characterId), event.lateral, event.distance, 0.045, 0.50, 2.15, 0.28, Math.random() > 0.5 ? 0.45 : -0.45, 0.92);
        const dirs: ReadonlyArray<[number, number]> = [[-1.3, 0.3], [1.3, 0.3], [0, -1.2]];
        for (const [vx, vz] of dirs) {
          this.spawnPuff(route, puffs, event.lateral + vx * 0.22, event.distance + vz * 0.14, 0.24, vx, vz, 0.65, 0.34, 0.72, 0.29);
        }
        return;
      }

      case 'buffered-jump':
      case 'buffered-roll':
      case 'roll-cancel-jump':
        this.spawnRing(route, this.popTexture(characterId), event.lateral, event.distance, 0.045, 0.34, 1.12, 0.20, 0.85, 0.65);
        return;

      case 'jump-takeoff': {
        // 整体缩小 ~33%，仅 2 团轻巧脚底烟尘 + 小烟圈
        this.spawnRing(route, rings, event.lateral, event.distance - 0.10, 0.055, 0.38, 1.15, 0.24, 0.32, 0.88);
        this.spawnPuff(route, puffs, event.lateral - 0.30, event.distance - 0.16, 0.22, -0.88, -0.55, 0.48, 0.26, 0.56, 0.25);
        this.spawnPuff(route, puffs, event.lateral + 0.30, event.distance - 0.16, 0.22, 0.88, -0.55, 0.48, 0.26, 0.56, 0.25);
        return;
      }

      case 'double-jump': {
        // 缩小 ~34% 的轻盈空中踏空烟圈 + 3 团小云团
        const airY = Math.max(0.28, event.feetY - 0.04);
        this.spawnRing(route, rings, event.lateral, event.distance, airY, 0.42, 1.38, 0.27, -0.5, 0.92);
        const dirs: ReadonlyArray<[number, number]> = [[-1.05, 0.25], [1.05, 0.25], [0, -0.95]];
        for (const [vx, vz] of dirs) {
          this.spawnPuff(route, puffs, event.lateral + vx * 0.22, event.distance + vz * 0.16, airY + 0.04, vx, vz, -0.28, 0.24, 0.52, 0.25);
        }
        return;
      }

      case 'land': {
        // 缩小 ~33% 的落地烟圈 + 3 团外滚小烟尘
        this.spawnRing(route, rings, event.lateral, event.distance, 0.055, 0.36, 1.28, 0.25, 0.22, 0.88);
        const dirs: ReadonlyArray<[number, number]> = [[-1.08, 0.24], [1.08, 0.24], [0, -0.92]];
        for (const [vx, vz] of dirs) {
          this.spawnPuff(route, puffs, event.lateral + vx * 0.22, event.distance + vz * 0.14, 0.21, vx, vz, 0.48, 0.27, 0.58, 0.26);
        }
        return;
      }

      case 'lane-cut': {
        // dir = +1 为向左道转移（背风侧在角色右侧 = -dir）；dir = -1 为向右道转移（背风侧在角色左侧 = -dir）
        const dir: 1 | -1 = event.direction ?? 1;
        const fromLat = event.fromLateral ?? event.lateral;

        // 1. 激活角色建模背风侧热湍流顶点波纹 + 黑描边微颤（仅左右换道）
        this.turbDir = dir;
        this.turbAge = 0;

        // 2. 背风侧身旁 4 根略细弓形微弧漫画速度线（黑墨描边主导 + 主题色细芯 + 换道完成度严格门控）
        const cutId = event.cutId ?? 0;
        const lineSpecs: ReadonlyArray<[number, number, number, number, number, number, number, number, number]> = [
          // [背风侧中心距, 高度偏移, 长度, 粗细, 持续时间, 纵向偏移, 扇形倾角, 完成度阈值, 灵动相位]
          [0.92, 0.44, 0.80, 0.145, 0.24, -0.06, -0.09, 0.06, 0.0],
          [1.12, 0.82, 0.98, 0.165, 0.26, -0.14, -0.03, 0.24, 1.4],
          [0.98, 1.18, 0.86, 0.145, 0.25, -0.08, 0.05, 0.48, 2.8],
          [0.88, 1.48, 0.70, 0.125, 0.22, -0.12, 0.11, 0.72, 4.1],
        ];
        for (const [sideDist, hOff, len, thick, dur, dOff, tiltZ, threshold, phase] of lineSpecs) {
          this.spawnSideLine(route, lines, {
            latOffset: -dir * sideDist,
            distOffset: dOff,
            heightOffset: hOff,
            fixedLateral: event.lateral,
            fixedDistance: event.distance,
            length: len,
            thickness: thick,
            dirSign: dir,
            tiltZ,
            duration: dur,
            followRunner: true,
            driftLat: -dir * 0.34,
            driftDist: -0.28,
            maxOpacity: 1.0,
            cutId,
            threshold,
            phase,
          });
        }

        // 3. 背风侧贴近身体外缘的一缕热湍流漫画波纹，与建模背风侧波纹呼应
        this.spawnSideLine(route, wisps, {
          latOffset: -dir * 0.56,
          distOffset: -0.08,
          heightOffset: 0.94,
          fixedLateral: event.lateral,
          fixedDistance: event.distance,
          length: 0.34,
          thickness: 1.12,
          dirSign: dir,
          duration: 0.24,
          followRunner: true,
          driftLat: -dir * 0.18,
          driftDist: -0.12,
          maxOpacity: 0.86,
          cutId,
          threshold: 0.18,
          phase: 0.6,
        });

        // 4. 起脚处 2 团小巧急停反推烟尘
        const baseY = event.feetY > 0.08 ? event.feetY + 0.18 : 0.22;
        this.spawnPuff(route, puffs, fromLat - dir * 0.14, event.distance - 0.14, baseY, -dir * 1.05, -0.62, 0.42, 0.27, 0.58, 0.24);
        this.spawnPuff(route, puffs, fromLat + dir * 0.08, event.distance - 0.24, baseY + 0.08, -dir * 0.65, -0.90, 0.50, 0.22, 0.48, 0.22);
        return;
      }

      case 'lane-settle': {
        const dir: 1 | -1 = event.direction ?? 1;
        this.spawnPuff(route, puffs, event.lateral + dir * 0.24, event.distance, 0.19, dir * 0.75, -0.55, 0.36, 0.22, 0.46, 0.21);
        return;
      }

      case 'roll-start': {
        // 取消叠在躯干上的交叉弧线：仅保留身后贴地 2 团小烟尘 + 2 根极轻脚底后掠细线
        this.spawnPuff(route, puffs, event.lateral - 0.30, event.distance - 0.26, 0.21, -0.68, -1.25, 0.40, 0.27, 0.58, 0.24);
        this.spawnPuff(route, puffs, event.lateral + 0.30, event.distance - 0.26, 0.21, 0.68, -1.25, 0.40, 0.27, 0.58, 0.24);
        for (const side of [-1, 1] as const) {
          this.spawnSideLine(route, lines, {
            latOffset: side * 0.46,
            distOffset: -0.55,
            heightOffset: 0.068,
            fixedLateral: event.lateral,
            fixedDistance: event.distance,
            length: 0.92,
            thickness: 0.11,
            dirSign: 1,
            duration: 0.22,
            followRunner: false,
            driftLat: side * 0.08,
            driftDist: -1.35,
            flatOnFloor: true,
            maxOpacity: 0.74,
          });
        }
        this.slideDustClock = 0.095;
        return;
      }
    }
  }

  update(
    dt: number,
    runner: Runner,
    route: RouteWorld,
    active: boolean,
    reduced: boolean,
    camera?: Camera,
    characterId = 'nannan',
  ): void {
    // 0. 驱动左右换道背风侧热湍流 Shader Uniforms
    if (active && !reduced && this.turbAge < this.turbDuration) {
      this.turbAge += dt;
      this.turbClock += dt;
      if (this.turbAge >= this.turbDuration) {
        clearRunnerTurbulence();
      } else {
        const u = this.turbAge / this.turbDuration;
        // 前 40% 保持充沛撕裂感，随后快速弹性衰减回 0；同时受当前换道完成度约束
        const baseStrength = u < 0.35 ? 1.0 - u * 0.25 : Math.pow(Math.max(0, 1 - (u - 0.35) / 0.65), 1.65);
        const cutScale = Math.min(1, 0.25 + runner.laneCompleteness * 0.85);
        const strength = baseStrength * cutScale;
        const heading = route.heading(route.distance);
        this.scratchLeft.crossVectors(heading, UP).normalize();
        const centerRoute = route.position(route.distance);
        const pCenter = toThree(centerRoute);
        const pLeft = toThree(centerRoute.clone().addScaledVector(this.scratchLeft, 1));
        // threePlusLat = 屏幕左方向；背风侧 = -turbDir * threePlusLat（左切→右侧，右切→左侧）
        this.scratchLeeward.copy(pLeft).sub(pCenter).normalize().multiplyScalar(-this.turbDir);
        const anchorRoute = centerRoute.clone().addScaledVector(this.scratchLeft, runner.lateral * ROUTE.laneScale);
        this.scratchAnchor.copy(toThree(anchorRoute));
        this.scratchAnchor.y += (runner.feetY + 0.92) * ROUTE.obstacleUniformScale;
        setRunnerTurbulenceState(this.scratchAnchor, this.scratchLeeward, strength, this.turbClock);
      }
    } else {
      clearRunnerTurbulence();
    }

    const diving = active && !reduced && runner.fastFalling && runner.isAirborne;
    this.diveGroup.visible = diving;
    if (diving) {
      const charKey = this.keyFor(characterId);
      if (charKey !== this.diveCharacterKey) {
        this.diveCharacterKey = charKey;
        this.diveMat.map = this.diveTexture(charKey);
        this.diveMat.needsUpdate = true;
      }
      this.divePhase += dt * 18;
      placeOnRoute(this.diveGroup, route, runner.lateral, route.distance, runner.feetY);
      for (let i = 0; i < this.diveStreaks.length; i++) {
        const streak = this.diveStreaks[i];
        const wave = Math.sin(this.divePhase + i * 1.7);
        streak.position.y = 1.22 + (i % 2) * 0.38 + wave * 0.20;
        streak.scale.y = 0.85 + Math.abs(wave) * 0.32;
      }
    }

    // 贴地翻滚滑行期间：克制地交替踢出极小漫画烟尘
    if (active && !reduced && runner.isRolling && !runner.isAirborne) {
      this.slideDustClock -= dt;
      if (this.slideDustClock <= 0) {
        this.slideDustClock = 0.11;
        this.slideDustSide = -this.slideDustSide;
        const puffs = this.puffFrames(characterId);
        this.spawnPuff(
          route,
          puffs,
          runner.lateral + this.slideDustSide * 0.30,
          route.distance - 0.32,
          0.18,
          this.slideDustSide * 0.55,
          -1.2,
          0.32,
          0.21,
          0.46,
          0.22,
        );
      }
    } else {
      this.slideDustClock = 0;
    }

    // 1. 地面/空中烟圈与冲击环
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.duration || !active) {
        this.root.remove(b.mesh);
        b.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const u = b.age / b.duration;
      const ease = 1 - Math.pow(1 - u, 2.5);
      const scale = b.startScale + (b.endScale - b.startScale) * ease;
      b.mesh.scale.setScalar(scale);
      b.mesh.rotation.y += b.spin * dt;
      if (b.frames) {
        const idx = Math.min(b.frames.length - 1, Math.floor(u * b.frames.length));
        if (b.material.map !== b.frames[idx]) {
          b.material.map = b.frames[idx];
          b.material.needsUpdate = true;
        }
        b.material.opacity = u < 0.76 ? b.maxOpacity : b.maxOpacity * (1 - (u - 0.76) / 0.24);
      } else {
        b.material.opacity = (1 - u * u) * b.maxOpacity;
      }
    }

    // 2. 4 帧离散步进轻巧漫画烟团（Billboard）
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.duration || !active) {
        this.root.remove(p.mesh);
        p.material.dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      const u = p.age / p.duration;
      const ease = 1 - Math.pow(1 - u, 2.2);
      const drag = Math.max(0.18, 1 - u * 0.85);
      p.lateral += p.vxLat * dt * drag;
      p.distance += p.vzDist * dt * drag;
      p.height = Math.max(0.11, p.height + p.vy * dt * drag);
      p.spin += p.spinVel * dt;

      placeOnRoute(p.mesh, route, p.lateral, p.distance, p.height);
      if (camera) {
        p.mesh.quaternion.copy(camera.quaternion);
        p.mesh.rotateZ(p.spin);
      }
      const scale = p.startScale + (p.endScale - p.startScale) * ease;
      p.mesh.scale.setScalar(scale);

      const frameIdx = Math.min(p.frames.length - 1, Math.floor(u * p.frames.length));
      if (p.material.map !== p.frames[frameIdx]) {
        p.material.map = p.frames[frameIdx];
        p.material.needsUpdate = true;
      }
      p.material.opacity = u < 0.74 ? 0.94 : 0.94 * (1 - (u - 0.74) / 0.26);
    }

    // 3. 背风侧灵动直线速度线 / 热湍流空气波纹 / 翻滚贴地低线（换道线受换道完成度严格门控）
    for (let i = this.sideLines.length - 1; i >= 0; i--) {
      const l = this.sideLines[i];
      const interrupted = l.cutId > 0 && l.cutId !== runner.laneCutId;
      if (l.cutId > 0 && !interrupted) {
        l.completeness = Math.max(l.completeness, runner.laneCompleteness);
      }
      l.age += dt * (interrupted ? 1.75 : 1);
      if (l.age >= l.duration || !active) {
        this.root.remove(l.mesh);
        l.material.dispose();
        this.sideLines.splice(i, 1);
        continue;
      }
      if (l.completeness < l.threshold) {
        l.mesh.visible = false;
        continue;
      }
      l.mesh.visible = true;

      const reveal = l.cutId > 0
        ? Math.min(1, Math.max(0.18, (l.completeness - l.threshold) / Math.max(0.22, 1 - l.threshold * 0.65)))
        : 1;
      const u = l.age / l.duration;
      const ease = 1 - Math.pow(1 - u, 2.2);
      // 灵动交错微脉冲：轻快的弹跳呼吸与上下轻颤，让直线显得有空气生命力
      const pulse = Math.sin(u * Math.PI * 3.0 + l.phase);
      const bobY = l.flatOnFloor || l.cutId === 0 ? 0 : Math.sin(u * Math.PI * 2.5 + l.phase) * 0.045;
      const dartX = l.flatOnFloor || l.cutId === 0 ? 0 : pulse * 0.06 * l.dirSign;

      const baseLat = l.followRunner ? runner.lateral : l.fixedLateral;
      const baseDist = l.followRunner ? route.distance : l.fixedDistance;
      const lat = baseLat + l.latOffset + l.driftLat * ease + dartX;
      const dist = baseDist + l.distOffset + l.driftDist * ease;
      const y = l.followRunner ? runner.feetY + l.heightOffset + bobY : l.heightOffset;
      placeOnRoute(l.mesh, route, lat, dist, l.flatOnFloor ? l.heightOffset : Math.max(0.18, y));
      if (l.flatOnFloor) {
        l.mesh.rotation.y += Math.PI * 0.5;
        l.mesh.scale.set(l.length * (0.85 + ease * 0.45), 1, l.thickness * (1 - u * 0.35));
      } else {
        const stretch = (0.45 + 0.55 * reveal) * (0.88 + ease * 0.28 + pulse * 0.08);
        const thickPulse = (0.72 + 0.28 * reveal) * (1 - u * 0.16);
        l.mesh.scale.set(l.length * stretch * l.dirSign, l.thickness * thickPulse, 1);
        if (l.tiltZ !== 0) l.mesh.rotation.z += l.tiltZ * l.dirSign;
      }
      const frameIdx = Math.min(l.frames.length - 1, Math.floor(u * l.frames.length));
      if (l.material.map !== l.frames[frameIdx]) {
        l.material.map = l.frames[frameIdx];
        l.material.needsUpdate = true;
      }
      const fade = u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35;
      l.material.opacity = l.maxOpacity * fade * (0.55 + 0.45 * reveal);
    }
  }

  reset(): void {
    this.diveGroup.visible = false;
    this.divePhase = 0;
    this.slideDustClock = 0;
    this.turbAge = 1;
    clearRunnerTurbulence();
    for (const b of this.bursts) {
      this.root.remove(b.mesh);
      b.material.dispose();
    }
    this.bursts.length = 0;
    for (const p of this.puffs) {
      this.root.remove(p.mesh);
      p.material.dispose();
    }
    this.puffs.length = 0;
    for (const l of this.sideLines) {
      this.root.remove(l.mesh);
      l.material.dispose();
    }
    this.sideLines.length = 0;
  }

  dispose(): void {
    this.reset();
    this.scene.remove(this.root);
    this.flatGeo.dispose();
    this.uprightGeo.dispose();
    this.diveMat.map?.dispose();
    this.diveMat.dispose();
    for (const t of this.slamTextures.values()) t.dispose();
    for (const t of this.popTextures.values()) t.dispose();
    for (const t of this.diveTextures.values()) t.dispose();
    for (const set of this.puffFrameSets.values()) for (const t of set) t.dispose();
    for (const set of this.ringFrameSets.values()) for (const t of set) t.dispose();
    for (const set of this.lineFrameSets.values()) for (const t of set) t.dispose();
    for (const set of this.wispFrameSets.values()) for (const t of set) t.dispose();
    this.slamTextures.clear();
    this.popTextures.clear();
    this.diveTextures.clear();
    this.puffFrameSets.clear();
    this.ringFrameSets.clear();
    this.lineFrameSets.clear();
    this.wispFrameSets.clear();
  }
}

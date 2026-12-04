import {
  AdditiveBlending,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DEMULAN_CHARIOT, sampleChariotBounce } from '../config/demulan-chariot';
import { ELEMENT_PALETTES } from '../config/lobby-fx';
import type { DemulanChariotState } from '../game/model';
import { COMIC_INK, createRingTexture, createWordTexture } from './comic-fx-textures';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';

const WHEEL_NAMES = ['wheel_fl', 'wheel_fr', 'wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr'] as const;

let chariotTemplate: Group | null = null;
let sharedWarningTex: CanvasTexture | null = null;
let sharedDropRingTex: CanvasTexture | null = null;
let sharedDustTex: CanvasTexture | null = null;
let sharedBoomTex: CanvasTexture | null = null;
let sharedShockRingTex: CanvasTexture | null = null;

function createOncomingTrackTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 纯红半透明警示带 + 颜色更深的红色等宽粗描边（按 1.90m × 16m 比例换算横竖像素，使四边在 3D 地面粗细一致）
  const borderX = 10; // ~0.15m
  const borderY = 5;  // ~0.15m
  ctx.fillStyle = '#8e0015';
  ctx.fillRect(0, 0, 128, 512);

  ctx.fillStyle = '#ff283c';
  ctx.fillRect(borderX, borderY, 128 - borderX * 2, 512 - borderY * 2);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDropTargetTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(128, 128);

  // 外层发光红晕
  const g = ctx.createRadialGradient(0, 0, 26, 0, 0, 118);
  g.addColorStop(0, 'rgba(255, 68, 72, 0.55)');
  g.addColorStop(0.62, 'rgba(255, 52, 76, 0.28)');
  g.addColorStop(1, 'rgba(255, 52, 76, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();

  // 粗漫画黑边 + 亮红预警双圈
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.lineWidth = 16;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#ff3b54';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.lineWidth = 10;
  ctx.strokeStyle = COMIC_INK;
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffe152';
  ctx.stroke();

  // 十字准星刻度
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = COMIC_INK;
    ctx.fillRect(-7, -112, 14, 34);
    ctx.fillStyle = '#ffe152';
    ctx.fillRect(-4, -108, 8, 26);
    ctx.restore();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDustPuffTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(64, 64);

  // 卡通云团震尘（粗黑轮廓 + 奶白/暖灰）
  const puffs = [
    [0, -10, 30], [-24, 6, 24], [24, 6, 24], [-12, 20, 22], [14, 20, 22],
  ] as const;
  ctx.fillStyle = COMIC_INK;
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x, y, r + 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f2ece1';
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-4, -16, 15, 0, Math.PI * 2);
  ctx.fill();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function ensureSharedTextures() {
  sharedWarningTex ??= createOncomingTrackTexture();
  sharedDropRingTex ??= createDropTargetTexture();
  sharedDustTex ??= createDustPuffTexture();
  sharedBoomTex ??= createWordTexture('咚!', ELEMENT_PALETTES.fire, -0.09);
  sharedShockRingTex ??= createRingTexture();
  return {
    warning: sharedWarningTex,
    dropRing: sharedDropRingTex,
    dust: sharedDustTex,
    boom: sharedBoomTex,
    shockRing: sharedShockRingTex,
  };
}

export async function preloadDemulanChariot(): Promise<void> {
  if (chariotTemplate) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.loadAsync('./assets/obstacles/demulan-chariot.glb');
  const materials = new Set<Material>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.frustumCulled = false;
    object.castShadow = true;
    object.receiveShadow = true;
    object.customDepthMaterial = getCurvedDepthMaterial();
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(mat);
    }
  });
  for (const mat of materials) applyCurvedWorld(mat);
  chariotTemplate = scene;
}

export function demulanChariotTemplates(): Group[] {
  return chariotTemplate ? [chariotTemplate] : [];
}

interface DustPiece {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  dirX: number;
  dirZ: number;
  speed: number;
  lift: number;
  baseScale: number;
}

/**
 * 德穆兰战车 3D 表现实例：
 * - 出场时隐藏德穆兰，仅展示六轮战车迎面驶来（6 轮按真实行驶距离滚动）；
 * - 接近空降距离前在后甲板亮起旋转红圈落点提示；
 * - 到达空降点时德穆兰从正上方垂直高速砸落（伴随速度坠落线）；
 * - 落位瞬间驱动车身以中前轴为支点发生弹性车尾后坠+车头微翘+压扁回弹，触发震尘、冲击波与漫画拟声词「咚!」；
 * - 车前地面铺设随车移动的漫画红黑来车警戒箭头轨。
 */
export class DemulanChariotVisual {
  readonly group = new Group();
  private readonly suspensionPivot = new Group();
  private readonly bodyHolder = new Group();
  private readonly wheelsGroup = new Group();
  private readonly demulanNode: Object3D | null;
  private readonly demulanBaseY: number;
  private readonly wheels: Object3D[] = [];

  private readonly warningTrack: Mesh;
  private readonly warningMat: MeshBasicMaterial;
  private readonly dropRing: Mesh;
  private readonly dropRingMat: MeshBasicMaterial;
  private readonly dropStreak: Mesh;
  private readonly dropStreakMat: MeshBasicMaterial;
  private readonly shockWave: Mesh;
  private readonly shockWaveMat: MeshBasicMaterial;
  private readonly boomWord: Mesh;
  private readonly boomWordMat: MeshBasicMaterial;
  private readonly dustPieces: DustPiece[] = [];
  private readonly ownedGeos: PlaneGeometry[] = [];
  private readonly ownedMats: MeshBasicMaterial[] = [];

  constructor() {
    if (!chariotTemplate) {
      throw new Error('Demulan chariot asset was not preloaded');
    }
    const clone = chariotTemplate.clone(true);
    const textures = ensureSharedTextures();

    // 中前悬架支点：绕 +X 正旋转时，车尾 (+Z) 下沉、车头 (-Z) 微微抬起
    const pivotZ = -0.19;
    this.suspensionPivot.name = 'chariot-suspension-pivot';
    this.suspensionPivot.position.set(0, 0, pivotZ);
    this.bodyHolder.name = 'chariot-body-holder';
    this.bodyHolder.position.set(0, 0, -pivotZ);
    this.suspensionPivot.add(this.bodyHolder);

    this.wheelsGroup.name = 'chariot-wheels-group';
    this.group.add(this.wheelsGroup, this.suspensionPivot);

    const bodyNode = clone.getObjectByName('chariot_body');
    const demulanNode = clone.getObjectByName('demulan');
    if (bodyNode) this.bodyHolder.add(bodyNode);
    if (demulanNode) {
      this.bodyHolder.add(demulanNode);
      this.demulanNode = demulanNode;
      this.demulanBaseY = demulanNode.position.y;
      demulanNode.visible = false;
    } else {
      this.demulanNode = null;
      this.demulanBaseY = 0.847;
    }

    for (const name of WHEEL_NAMES) {
      const wheel = clone.getObjectByName(name);
      if (wheel) {
        this.wheelsGroup.add(wheel);
        this.wheels.push(wheel);
      }
    }

    // 1) 车前地面纯红半透明中速闪烁警示跑道条（沿 -Z 向玩家延伸）
    const trackLen = DEMULAN_CHARIOT.warningTrackLength;
    const trackGeo = new PlaneGeometry(1.90, trackLen, 1, 20);
    trackGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(trackGeo);
    this.warningMat = new MeshBasicMaterial({
      map: textures.warning,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    applyCurvedWorld(this.warningMat);
    this.ownedMats.push(this.warningMat);
    this.warningTrack = new Mesh(trackGeo, this.warningMat);
    this.warningTrack.name = 'fx-chariot-warning-track';
    this.warningTrack.position.set(0, 0.032, -(DEMULAN_CHARIOT.length * 0.5 + trackLen * 0.5 - 0.12));
    this.warningTrack.frustumCulled = false;
    this.warningTrack.renderOrder = 2;
    this.group.add(this.warningTrack);

    // 2) 后甲板红圈落点提示（贴在德穆兰脚下甲板位置，随车身起伏）
    const ringGeo = new PlaneGeometry(1.06, 1.06);
    ringGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(ringGeo);
    this.dropRingMat = new MeshBasicMaterial({
      map: textures.dropRing,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    applyCurvedWorld(this.dropRingMat);
    this.ownedMats.push(this.dropRingMat);
    this.dropRing = new Mesh(ringGeo, this.dropRingMat);
    this.dropRing.name = 'fx-chariot-drop-ring';
    const deckX = this.demulanNode?.position.x ?? -0.014;
    const deckZ = this.demulanNode?.position.z ?? 0.539;
    this.dropRing.position.set(deckX, this.demulanBaseY + 0.04, deckZ);
    this.dropRing.visible = false;
    this.dropRing.frustumCulled = false;
    this.dropRing.renderOrder = 4;
    this.bodyHolder.add(this.dropRing);

    // 3) 空降高速坠落残影/速度线
    const streakGeo = new PlaneGeometry(0.78, 2.75);
    this.ownedGeos.push(streakGeo);
    this.dropStreakMat = new MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    applyCurvedWorld(this.dropStreakMat);
    this.ownedMats.push(this.dropStreakMat);
    this.dropStreak = new Mesh(streakGeo, this.dropStreakMat);
    this.dropStreak.name = 'fx-chariot-drop-streak';
    this.dropStreak.position.set(deckX, this.demulanBaseY + 1.3, deckZ);
    this.dropStreak.visible = false;
    this.dropStreak.frustumCulled = false;
    this.dropStreak.renderOrder = 5;
    this.bodyHolder.add(this.dropStreak);

    // 4) 落地冲击波光圈（位于后甲板/地面）
    const shockGeo = new PlaneGeometry(2.75, 2.75);
    shockGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(shockGeo);
    this.shockWaveMat = new MeshBasicMaterial({
      map: textures.shockRing,
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    applyCurvedWorld(this.shockWaveMat);
    this.ownedMats.push(this.shockWaveMat);
    this.shockWave = new Mesh(shockGeo, this.shockWaveMat);
    this.shockWave.name = 'fx-chariot-shock-wave';
    this.shockWave.position.set(0, 0.09, 0.30);
    this.shockWave.visible = false;
    this.shockWave.frustumCulled = false;
    this.shockWave.renderOrder = 4;
    this.group.add(this.shockWave);

    // 5) 落地漫画拟声词「咚!」
    const wordGeo = new PlaneGeometry(2.05, 1.24);
    this.ownedGeos.push(wordGeo);
    this.boomWordMat = new MeshBasicMaterial({
      map: textures.boom,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    applyCurvedWorld(this.boomWordMat);
    this.ownedMats.push(this.boomWordMat);
    this.boomWord = new Mesh(wordGeo, this.boomWordMat);
    this.boomWord.name = 'fx-chariot-boom-word';
    this.boomWord.rotation.y = Math.PI; // 面向来向玩家 (-Z)
    this.boomWord.position.set(0.82, 2.55, 0.30);
    this.boomWord.visible = false;
    this.boomWord.frustumCulled = false;
    this.boomWord.renderOrder = 6;
    this.group.add(this.boomWord);

    // 6) 落地四周放射状漫画震尘团
    const dustGeo = new PlaneGeometry(0.98, 0.98);
    this.ownedGeos.push(dustGeo);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      const mat = new MeshBasicMaterial({
        map: textures.dust,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      });
      applyCurvedWorld(mat);
      this.ownedMats.push(mat);
      const mesh = new Mesh(dustGeo, mat);
      mesh.name = `fx-chariot-dust-${i}`;
      mesh.rotation.y = Math.PI;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.dustPieces.push({
        mesh,
        mat,
        dirX: Math.cos(a),
        dirZ: Math.sin(a),
        speed: 1.85 + (i % 2) * 0.55,
        lift: 0.75 + (i % 3) * 0.35,
        baseScale: 0.75 + (i % 2) * 0.28,
      });
    }
  }

  sample(state: DemulanChariotState, now: number, ahead: number, fadeAlpha: number): void {
    // 1) 6 个车轮按行驶距离真实向 -Z 滚动（绕 +X 负旋转向前滚）
    const wheelAngle = -(state.distanceRolled / DEMULAN_CHARIOT.wheelRadius);
    for (const wheel of this.wheels) {
      wheel.rotation.x = wheelAngle;
    }

    // 2) 车前地面纯红半透明中速闪烁警示跑道条
    const showTrack = state.phase !== 'staged' && !state.hitRunner && ahead > -2;
    this.warningTrack.visible = showTrack && fadeAlpha > 0.05;
    if (this.warningTrack.visible) {
      // 中速平滑闪烁（约 0.85 Hz，冲锋阶段略提频至 ~1.05 Hz）
      const blinkFreq = state.phase === 'charging' ? 6.6 : 5.2;
      const wave = 0.5 + 0.5 * Math.sin(now * blinkFreq);
      const opacity = state.phase === 'charging'
        ? 0.16 + 0.36 * wave
        : 0.13 + 0.30 * wave;
      this.warningMat.opacity = opacity * fadeAlpha;
    }

    // 3) 后甲板红圈落点提示（在空降预警距离内直至落地前脉冲旋转）
    const showRing = (state.phase === 'approaching' && ahead <= DEMULAN_CHARIOT.dropWarningAhead)
      || state.phase === 'dropping';
    this.dropRing.visible = showRing && fadeAlpha > 0.05;
    if (this.dropRing.visible) {
      const dropProgress = state.phase === 'dropping' && state.dropStartedAt !== null
        ? Math.min(1, Math.max(0, (now - state.dropStartedAt) / DEMULAN_CHARIOT.dropDuration))
        : 0;
      const ringPulse = 1 + 0.14 * Math.sin(now * 22);
      const shrink = state.phase === 'dropping' ? (1.15 - 0.35 * dropProgress) : ringPulse;
      this.dropRing.scale.setScalar(shrink);
      this.dropRing.rotation.z = now * 3.8;
      this.dropRingMat.opacity = (0.72 + 0.28 * Math.sin(now * 18)) * fadeAlpha;
    }

    // 4) 德穆兰空降姿态 + 落地弹性后坠回弹
    let bounceAge = -1;
    if (state.phase === 'charging' && state.landedAt !== null) {
      bounceAge = now - state.landedAt;
    }
    const bounce = sampleChariotBounce(bounceAge);

    // 车身悬架下沉 + 车尾后坠/车头微翘 + 卡通压扁回弹
    const idleRumble = state.phase !== 'staged' && !state.halted
      ? Math.sin(state.distanceRolled * 7.5) * 0.018
      : 0;
    this.suspensionPivot.position.y = bounce.bodyDipY + idleRumble;
    this.suspensionPivot.rotation.x = bounce.pitchX;
    this.suspensionPivot.scale.set(bounce.scaleXZ, bounce.scaleY, bounce.scaleXZ);
    // 轮胎保持贴地并随砸落冲击微微压扁回弹
    this.wheelsGroup.scale.set(
      1 + (bounce.scaleXZ - 1) * 0.45,
      1 - (1 - bounce.scaleY) * 0.48,
      1 + (bounce.scaleXZ - 1) * 0.45,
    );

    if (this.demulanNode) {
      if (state.phase === 'staged' || state.phase === 'approaching') {
        this.demulanNode.visible = false;
        this.dropStreak.visible = false;
      } else if (state.phase === 'dropping' && state.dropStartedAt !== null) {
        const p = Math.min(1, Math.max(0, (now - state.dropStartedAt) / DEMULAN_CHARIOT.dropDuration));
        // 重力加速垂直坠落（p^2.2），末端轻微竖向拉伸增强速度感
        const fall = Math.pow(p, 2.2);
        const dropY = DEMULAN_CHARIOT.dropHeight * (1 - fall);
        this.demulanNode.visible = true;
        this.demulanNode.position.y = this.demulanBaseY + dropY;
        const stretch = 1 + 0.18 * Math.sin(p * Math.PI);
        this.demulanNode.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

        // 垂直坠落残影光带
        this.dropStreak.visible = fadeAlpha > 0.05;
        this.dropStreak.position.y = this.demulanBaseY + dropY + 1.35;
        this.dropStreakMat.opacity = 0.55 * Math.sin(p * Math.PI) * fadeAlpha;
      } else {
        // 落位就绪：双脚稳稳立在后甲板上随车一起回弹冲锋
        this.demulanNode.visible = true;
        this.demulanNode.position.y = this.demulanBaseY;
        this.demulanNode.scale.set(bounce.demulanScaleXZ, bounce.demulanScaleY, bounce.demulanScaleXZ);
        this.dropStreak.visible = false;
      }
    }

    // 5) 落地震尘、冲击波与漫画拟声词「咚!」
    const fxActive = bounceAge >= 0 && bounceAge < 0.72 && fadeAlpha > 0.05;
    if (fxActive) {
      const t = bounceAge / 0.72;
      const shockT = Math.min(1, bounceAge / 0.36);
      this.shockWave.visible = shockT < 1;
      if (this.shockWave.visible) {
        const s = 0.45 + shockT * 1.45;
        this.shockWave.scale.setScalar(s);
        this.shockWaveMat.opacity = (1 - shockT) * 0.85 * fadeAlpha;
      }

      const wordT = Math.min(1, bounceAge / 0.62);
      this.boomWord.visible = wordT < 1;
      if (this.boomWord.visible) {
        const pop = wordT < 0.18
          ? (wordT / 0.18) * 1.24
          : wordT < 0.32
            ? 1.24 - ((wordT - 0.18) / 0.14) * 0.24
            : 1;
        this.boomWord.scale.setScalar(pop);
        this.boomWord.position.y = 2.25 + wordT * 0.52;
        this.boomWordMat.opacity = (wordT > 0.65 ? (1 - wordT) / 0.35 : 1) * fadeAlpha;
      }

      for (const piece of this.dustPieces) {
        piece.mesh.visible = true;
        const spread = 0.42 + t * piece.speed;
        const y = 0.38 + t * piece.lift - t * t * 0.45;
        piece.mesh.position.set(piece.dirX * spread, Math.max(0.24, y), 0.48 + piece.dirZ * spread * 0.85);
        const s = piece.baseScale * (0.5 + t * 0.95);
        piece.mesh.scale.setScalar(s);
        piece.mat.opacity = (1 - t) * (1 - t) * 0.92 * fadeAlpha;
      }
    } else {
      this.shockWave.visible = false;
      this.boomWord.visible = false;
      for (const piece of this.dustPieces) piece.mesh.visible = false;
    }
  }

  dispose(): void {
    for (const geo of this.ownedGeos) geo.dispose();
    for (const mat of this.ownedMats) mat.dispose();
  }
}

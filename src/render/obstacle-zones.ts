import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { PLAYER } from '../config/rules';
import type { ObstacleEntity } from '../game/model';
import { applyCurvedWorld } from './curved-world';

type ZoneKind = 'slide' | 'danger' | 'collapse' | 'loot' | 'shadow';

const textureCache = new Map<ZoneKind, CanvasTexture>();
const sharedPlane = new PlaneGeometry(1, 1);
sharedPlane.rotateX(-Math.PI / 2);

function makeSlideTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // 青蓝 + 黑描边漫画斜纹下滑通道投影
  ctx.fillStyle = 'rgba(20, 32, 48, 0.34)';
  ctx.fillRect(10, 10, 236, 300);

  ctx.save();
  ctx.beginPath();
  ctx.rect(14, 14, 228, 292);
  ctx.clip();
  ctx.strokeStyle = 'rgba(59, 232, 255, 0.38)';
  ctx.lineWidth = 14;
  for (let y = -220; y < 520; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + 128);
    ctx.stroke();
  }
  ctx.restore();

  // 双层大号向前下滑导引双箭头（贴合漫画视觉）
  for (const cy of [118, 214]) {
    ctx.beginPath();
    ctx.moveTo(128, cy - 34);
    ctx.lineTo(192, cy + 16);
    ctx.lineTo(172, cy + 32);
    ctx.lineTo(128, cy - 2);
    ctx.lineTo(84, cy + 32);
    ctx.lineTo(64, cy + 16);
    ctx.closePath();
    ctx.fillStyle = '#3be8ff';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#111018';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 粗黑漫画边框 + 青色内线
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111018';
  ctx.strokeRect(10, 10, 236, 300);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#3be8ff';
  ctx.strokeRect(18, 18, 220, 284);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeDangerTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(34, 14, 20, 0.42)';
  ctx.fillRect(10, 10, 236, 236);

  ctx.save();
  ctx.beginPath();
  ctx.rect(14, 14, 228, 228);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 59, 92, 0.56)';
  for (let x = -256; x < 512; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 20, 0);
    ctx.lineTo(x - 108, 256);
    ctx.lineTo(x - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111018';
  ctx.strokeRect(10, 10, 236, 236);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ff3b5c';
  ctx.strokeRect(18, 18, 220, 220);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeCollapseTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // 橙黄黑漫画警示落点区 + 粗黑感叹号
  ctx.fillStyle = 'rgba(255, 142, 36, 0.34)';
  ctx.fillRect(10, 10, 236, 236);

  ctx.save();
  ctx.beginPath();
  ctx.rect(14, 14, 228, 228);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 228, 77, 0.44)';
  for (let x = -256; x < 512; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 20, 0);
    ctx.lineTo(x - 108, 256);
    ctx.lineTo(x - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 中央漫画感叹号警示图标
  ctx.beginPath();
  ctx.arc(128, 128, 54, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe44d';
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#111018';
  ctx.stroke();

  ctx.fillStyle = '#111018';
  ctx.fillRect(119, 92, 18, 44);
  ctx.beginPath();
  ctx.arc(128, 154, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111018';
  ctx.strokeRect(10, 10, 236, 236);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ff6a2b';
  ctx.strokeRect(18, 18, 220, 220);

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeLootTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // 柔和金黄高价值拾取底晕 + 四个漫画粗黑角标
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
  grad.addColorStop(0, 'rgba(255, 228, 77, 0.48)');
  grad.addColorStop(0.7, 'rgba(255, 228, 77, 0.20)');
  grad.addColorStop(1, 'rgba(255, 228, 77, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const corners: Array<[number, number, number, number]> = [
    [16, 16, 1, 1],
    [240, 16, -1, 1],
    [16, 240, 1, -1],
    [240, 240, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * 54);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * 54, cy);
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#111018';
    ctx.lineCap = 'square';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + sx * 2, cy + sy * 50);
    ctx.lineTo(cx + sx * 2, cy + sy * 2);
    ctx.lineTo(cx + sx * 50, cy + sy * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffe44d';
    ctx.stroke();
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeShadowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // 漫画风格硬边网点投影垫，强化障碍物在白色地面上的跑道归属感
  ctx.fillStyle = 'rgba(17, 16, 24, 0.30)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 164, 164, 18);
  ctx.fill();

  ctx.strokeStyle = 'rgba(17, 16, 24, 0.56)';
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function getZoneTexture(kind: ZoneKind): CanvasTexture {
  let tex = textureCache.get(kind);
  if (tex) return tex;
  switch (kind) {
    case 'slide': tex = makeSlideTexture(); break;
    case 'danger': tex = makeDangerTexture(); break;
    case 'collapse': tex = makeCollapseTexture(); break;
    case 'loot': tex = makeLootTexture(); break;
    case 'shadow': tex = makeShadowTexture(); break;
  }
  textureCache.set(kind, tex);
  return tex;
}

function makeDecalMesh(
  kind: ZoneKind,
  width: number,
  depth: number,
  x: number,
  z: number,
  opacity: number,
): Mesh {
  const mat = new MeshBasicMaterial({
    map: getZoneTexture(kind),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    opacity,
  });
  applyCurvedWorld(mat);
  const mesh = new Mesh(sharedPlane, mat);
  mesh.name = `obstacle-zone-${kind}`;
  mesh.userData.obstacleZone = kind;
  mesh.scale.set(width, 1, depth);
  mesh.position.set(x, 0.024, z);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

export interface ObstacleZoneHandle {
  pulseMesh?: Mesh;
  baseOpacity: number;
  materials: MeshBasicMaterial[];
}

/**
 * 为障碍物挂载地面三渲二投影/预警框：
 * - highFrame：正下方青蓝漫画 SLIDE 下滑通道框；
 * - rack：可下滑道青蓝 SLIDE 框 + 封死道红黑斜纹危险框；
 * - collapse：坍塌目标跑道橙黄感叹号预警落点区（带脉冲）；
 * - lowCase / safeSmall / safeLarge：金色漫画四角目标框；
 * - 其余地面障碍：清晰漫画底影垫，明确所在跑道。
 */
export function attachObstacleZone(group: Group, obstacle: ObstacleEntity): ObstacleZoneHandle {
  const zoneGroup = new Group();
  zoneGroup.name = 'obstacle-floor-zones';
  const materials: MeshBasicMaterial[] = [];
  let pulseMesh: Mesh | undefined;
  let baseOpacity = 0.85;

  const add = (kind: ZoneKind, w: number, d: number, x = 0, z = 0, opacity = 0.86): Mesh => {
    const mesh = makeDecalMesh(kind, w, d, x, z, opacity);
    materials.push(mesh.material as MeshBasicMaterial);
    zoneGroup.add(mesh);
    return mesh;
  };

  switch (obstacle.visual) {
    case 'highFrame': {
      const facing = obstacle.forklift?.facing ?? 1;
      // 抬起箱子一侧显示青蓝 SLIDE 下滑框，后半段可跳过车身显示接地投影垫
      add('slide', 2.05, 2.6, 1.1 * facing, 0, 0.86);
      add('shadow', 2.35, 2.75, -1.1 * facing, 0, 0.76);
      break;
    }
    case 'rack': {
      // onLeft = obstacle.x > 0 → sign = -1；roll-under 在 +1.3*sign，solid wall 在 -1.3*sign
      const sign = obstacle.x > 0 ? -1 : 1;
      add('slide', 2.1, 3.1, 1.3 * sign, 0, 0.86);
      add('danger', 2.25, 2.3, -1.3 * sign, 0, 0.78);
      break;
    }
    case 'collapse': {
      const targetLane = obstacle.collapse?.targetLane ?? obstacle.lane;
      const targetLocalX = PLAYER.laneX[targetLane] - obstacle.x;
      add('shadow', 1.85, 1.85, 0, 0, 0.72);
      pulseMesh = add('collapse', 2.05, 2.35, targetLocalX, 0.25, 0.88);
      baseOpacity = 0.88;
      break;
    }
    case 'lowCase':
      add('loot', 1.95, 1.85, 0, 0, 0.86);
      break;
    case 'safeSmall':
      add('loot', 2.05, 2.05, 0, 0, 0.90);
      break;
    case 'safeLarge':
      add('loot', 2.35, 2.25, 0, 0, 0.92);
      break;
    case 'demulanChariot':
      // 战车自带前方纯红半透明闪烁警示条，底盘正下方保留匹配 85% 尺寸的接地暗影
      add('shadow', 1.50, 2.26, 0, 0, 0.70);
      break;
    default: {
      // 其余地面障碍（售卖机/军用箱/货箱堆）加简洁漫画接地投影垫
      const b = obstacle.boxes[0];
      const w = b ? Math.max(1.5, b.hx * 2 + 0.32) : 1.9;
      const d = b ? Math.max(1.5, b.hz * 2 + 0.36) : 1.9;
      add('shadow', w, d, 0, 0, 0.74);
      break;
    }
  }

  group.add(zoneGroup);
  return { pulseMesh, baseOpacity, materials };
}

export function updateObstacleZone(handle: ObstacleZoneHandle | undefined, obstacle: ObstacleEntity, now: number, fadeAlpha: number): void {
  if (!handle?.pulseMesh) return;
  const phase = obstacle.collapse?.phase;
  const mat = handle.pulseMesh.material as MeshBasicMaterial;
  if (phase === 'low') {
    mat.opacity = 0.38 * fadeAlpha;
    return;
  }
  const pulse = 0.72 + 0.28 * Math.sin(now * 9.5);
  mat.opacity = handle.baseOpacity * pulse * fadeAlpha;
}

export function disposeObstacleZone(handle: ObstacleZoneHandle | undefined): void {
  if (!handle) return;
  for (const mat of handle.materials) mat.dispose();
}

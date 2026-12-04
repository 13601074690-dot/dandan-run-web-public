import {
  BackSide, Box3, BoxGeometry, CanvasTexture, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, Mesh,
  MeshBasicMaterial, MeshToonMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3, type BufferGeometry, type Material,
} from 'three';
import { HAZARDS, OPERATOR_SOULS, REWARDS, type HazardKind, type OperatorSoulId, type RewardKind } from '../config/box-loot';
import { PLAYER } from '../config/rules';
import { COMIC_INK } from './comic-fx-textures';
import { applyCurvedWorld, curveUniforms } from './curved-world';
import { PROP_RAMP, instantiateLobbyProp, preloadHazardProps, resolvedPropTemplate } from './prop-models';

/**
 * 盒子道具的占位美术（2026-11-13）：用户说明没有建模的道具先用简单几何体，之后再给模型。
 * 每个道具都是几块卡通平涂几何 + 背面墨壳描边；2D 图标是画在 canvas 上的墨边圆章。
 */
/** 转台（离屏）里画的模型不能走曲面世界着色器。 */
let flat = false;
function toon(color: number, emissive = 0x000000): MeshToonMaterial {
  const m = new MeshToonMaterial({ color, gradientMap: PROP_RAMP, emissive });
  if (!flat) applyCurvedWorld(m);
  return m;
}
function glow(color: number): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, toneMapped: false });
  if (!flat) applyCurvedWorld(m);
  return m;
}
const ink = new MeshBasicMaterial({ color: COMIC_INK, side: BackSide });
applyCurvedWorld(ink);
const inkFlat = new MeshBasicMaterial({ color: COMIC_INK, side: BackSide });
function part(root: Group, geometry: BufferGeometry, material: Material, at: [number, number, number], rot: [number, number, number] = [0, 0, 0], outline = 1.12): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.rotation.set(...rot);
  root.add(mesh);
  if (outline > 0) {
    const hull = new Mesh(geometry, flat ? inkFlat : ink);
    hull.position.copy(mesh.position);
    hull.rotation.copy(mesh.rotation);
    hull.scale.setScalar(outline);
    root.add(hull);
  }
  return mesh;
}

/**
 * 用户提供的阻碍道具模型。最长边是最终世界尺寸（米），仅影响渲染。
 */
const HAZARD_GLB: Partial<Record<HazardKind, { key: string; size: number; led: [number, number, number]; color: number }>> = {
  c4: { key: 'hazard-c4', size: .60, led: [.09, .1, .05], color: 0xff2a1a },
  grenade: { key: 'hazard-grenade', size: .48, led: [0, .42, 0], color: 0xff6a1a },
  emp: { key: 'hazard-emp', size: .53, led: [0, .46, 0], color: 0x6ae4ff },
};
const REWARD_GLB: Record<RewardKind, { key: string; size: number }> = {
  stim: { key: 'reward-stim', size: .68 },
  rose: { key: 'reward-rose', size: .70 },
  toy: { key: 'reward-toy', size: .68 },
  drone: { key: 'reward-drone', size: .72 },
};
const OUTER_SCALE = 1.35;
const sharedHazardMeshes = new WeakSet<Mesh>();
const hazardPinArt = new Map<HazardKind, Promise<HTMLImageElement | null>>();
const operatorSoulArt = new Map<OperatorSoulId, Promise<HTMLImageElement | null>>();
const operatorSoulImage = new Map<OperatorSoulId, HTMLImageElement>();

function loadHazardPinArt(kind: HazardKind): Promise<HTMLImageElement | null> {
  const cached = hazardPinArt.get(kind);
  if (cached) return cached;
  const loading = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = `${import.meta.env.BASE_URL}assets/ui/hazard-pins/${kind}.png`;
  });
  hazardPinArt.set(kind, loading);
  return loading;
}

function loadOperatorSoulArt(id: OperatorSoulId): Promise<HTMLImageElement | null> {
  const cached = operatorSoulArt.get(id);
  if (cached) return cached;
  const loading = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => {
      operatorSoulImage.set(id, image);
      resolve(image);
    };
    image.onerror = () => resolve(null);
    image.src = `${import.meta.env.BASE_URL}assets/ui/souls/${id}.png`;
  });
  operatorSoulArt.set(id, loading);
  return loading;
}

/** 跑局前同时预载阻碍道具实物、头顶定位针与干员 2D 灵魂贴图。 */
export async function preloadHazardArt(): Promise<void> {
  const kinds = Object.keys(HAZARDS) as HazardKind[];
  const souls = Object.keys(OPERATOR_SOULS) as OperatorSoulId[];
  await Promise.all([preloadHazardProps(), ...kinds.map(loadHazardPinArt), ...souls.map(loadOperatorSoulArt)]);
}

/** 盒子抛出阻碍道具时浮现的 2D 干员灵魂贴图（保留原 PNG 头部实色与倒三角尾半透明渐变）。 */
export function createOperatorSoulTexture(id: OperatorSoulId): CanvasTexture {
  const [canvas, ctx] = badgeCanvas(512);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const draw = (image: HTMLImageElement | null): void => {
    if (!image) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    texture.needsUpdate = true;
  };
  const ready = operatorSoulImage.get(id);
  if (ready) draw(ready);
  else void loadOperatorSoulArt(id).then(draw);
  return texture;
}

function glbHazard(kind: HazardKind): Group | null {
  const spec = HAZARD_GLB[kind];
  const template = spec && resolvedPropTemplate(spec.key);
  if (!spec || !template) return null;
  const g = new Group();
  g.name = `hazard-${kind}`;
  const model = instantiateLobbyProp(template, spec.size / OUTER_SCALE);
  model.traverse((object) => { if (object instanceof Mesh) sharedHazardMeshes.add(object); });
  const box = new Box3().setFromObject(model);
  model.position.y = -box.min.y; // 原点在地面
  g.add(model);
  const led = new Mesh(new SphereGeometry(.035, 8, 6), glow(spec.color));
  led.position.set(spec.led[0] / OUTER_SCALE, (box.max.y - box.min.y) + .02, spec.led[2] / OUTER_SCALE);
  led.name = 'blink';
  g.add(led);
  return g;
}

/** 阻碍道具模型。返回的 group 原点在地面，前方 +Z。C4 / 手雷 / EMP 用真实模型，三连手炮在三道各摆 1 颗小黑球弹（红狼手炮作头顶标识）。 */
export function createHazardModel(kind: HazardKind): Group {
  const real = glbHazard(kind);
  if (real) return real;
  const g = new Group();
  g.name = `hazard-${kind}`;
  if (kind === 'c4') {
    part(g, new BoxGeometry(.62, .26, .4), toon(0x6b5a3a), [0, .13, 0]);
    for (const x of [-.2, 0, .2]) part(g, new CylinderGeometry(.07, .07, .42, 10), toon(0xc9b27a), [x, .3, 0], [Math.PI / 2, 0, 0], 1.1);
    part(g, new BoxGeometry(.28, .06, .16), toon(0x1c1f26), [0, .4, .05]);
    const led = part(g, new SphereGeometry(.045, 10, 8), glow(0xff2a1a), [.09, .45, .05], [0, 0, 0], 0);
    led.name = 'blink';
  } else if (kind === 'grenade') {
    part(g, new SphereGeometry(.24, 16, 12), toon(0x4f6b34), [0, .24, 0]);
    part(g, new CylinderGeometry(.09, .09, .12, 10), toon(0x30343c), [0, .5, 0]);
    part(g, new BoxGeometry(.05, .26, .06), toon(0xb9bcc4), [.1, .45, 0], [0, 0, -.3]);
    part(g, new TorusGeometry(.06, .015, 6, 12), toon(0xd8d8d8), [-.08, .56, 0], [0, Math.PI / 2, 0], 0);
    const led = part(g, new SphereGeometry(.035, 8, 6), glow(0xff6a1a), [0, .58, 0], [0, 0, 0], 0);
    led.name = 'blink';
  } else if (kind === 'arrow') {
    // 斜插在地上的电击箭矢。
    const shaft = new Group();
    shaft.rotation.set(-.55, 0, 0);
    shaft.position.y = .05;
    g.add(shaft);
    part(shaft, new CylinderGeometry(.03, .03, 1.15, 8), toon(0x2a2f3a), [0, .55, 0]);
    part(shaft, new ConeGeometry(.08, .2, 8), toon(0x9fb2c8, 0x10253a), [0, -.02, 0], [Math.PI, 0, 0]);
    for (let i = 0; i < 3; i++) part(shaft, new BoxGeometry(.015, .22, .14), toon(0x5fe1ff, 0x0b4a66), [0, 1.0, 0], [0, i * Math.PI / 1.5, 0], 1.15);
    const coil = part(shaft, new TorusGeometry(.07, .02, 6, 14), glow(0x9ff4ff), [0, .2, 0], [Math.PI / 2, 0, 0], 0);
    coil.name = 'blink';
  } else if (kind === 'cannon') {
    // 三连手炮：左/中/右三条跑道各放 1 颗缩小版黑球弹（带顶部小黄点），贴地小巧
    for (const laneX of PLAYER.laneX) {
      const unit = new Group();
      unit.name = 'cannon-unit';
      unit.position.x = laneX / OUTER_SCALE;
      unit.userData.targetX = unit.position.x;
      part(unit, new SphereGeometry(.115, 16, 12), toon(0x24262d), [0, .13, 0], [0, 0, 0], 1.18);
      const fuse = part(unit, new SphereGeometry(.04, 10, 8), glow(0xffd23a), [0, .255, 0], [0, 0, 0], 0);
      fuse.name = 'blink';
      g.add(unit);
    }
  } else {
    part(g, new CylinderGeometry(.2, .22, .44, 14), toon(0x2b2140), [0, .22, 0]);
    for (const y of [.12, .3]) part(g, new TorusGeometry(.215, .03, 6, 18), glow(0x8f6bff), [0, y, 0], [Math.PI / 2, 0, 0], 0);
    part(g, new BoxGeometry(.1, .1, .1), toon(0xc9c3d8), [0, .5, 0]);
    const core = part(g, new SphereGeometry(.06, 10, 8), glow(0x6ae4ff), [0, .58, 0], [0, 0, 0], 0);
    core.name = 'blink';
  }
  return g;
}

/** 奖励道具的 3D 模型（单位尺寸约 0.5m，优先使用优化后的真实 GLB 模型，未预载时回退占位几何）。 */
export function createRewardModel(kind: RewardKind): Group {
  const spec = REWARD_GLB[kind];
  const template = resolvedPropTemplate(spec.key);
  if (template) {
    const g = new Group();
    g.name = `reward-${kind}`;
    const model = instantiateLobbyProp(template, spec.size);
    model.traverse((object) => { if (object instanceof Mesh) sharedHazardMeshes.add(object); });
    g.add(model);
    return g;
  }
  const g = new Group();
  g.name = `reward-${kind}`;
  if (kind === 'stim') {
    // 激素枪：针筒式注射枪。
    part(g, new CylinderGeometry(.07, .07, .34, 12), toon(0xe9fff0), [0, .02, 0], [0, 0, Math.PI / 2]);
    part(g, new CylinderGeometry(.05, .05, .26, 10), glow(0x5dff7a), [0, .02, 0], [0, 0, Math.PI / 2], 0);
    part(g, new ConeGeometry(.03, .14, 8), toon(0xb8c0c8), [.23, .02, 0], [0, 0, -Math.PI / 2]);
    part(g, new BoxGeometry(.08, .18, .06), toon(0x2c3440), [-.12, -.1, 0], [0, 0, .3]);
  } else if (kind === 'rose') {
    part(g, new CylinderGeometry(.018, .018, .42, 6), toon(0x2f7a3a), [0, -.1, 0]);
    part(g, new ConeGeometry(.15, .2, 9), toon(0xffc12e, 0x3a2400), [0, .17, 0], [Math.PI, 0, 0]);
    part(g, new SphereGeometry(.11, 10, 8), toon(0xffd84a, 0x3a2a00), [0, .2, 0]);
    part(g, new BoxGeometry(.14, .03, .06), toon(0x3f9a4a), [.07, -.08, 0], [0, 0, .5], 0);
  } else if (kind === 'toy') {
    // 露娜小人玩偶：粉色胶囊身体 + 大头 + 两只耳朵。
    part(g, new CapsuleGeometry(.09, .12, 4, 10), toon(0xb9a2ff), [0, -.08, 0]);
    part(g, new SphereGeometry(.13, 14, 10), toon(0xffe2d0), [0, .12, 0]);
    part(g, new SphereGeometry(.135, 14, 10, 0, Math.PI * 2, 0, Math.PI * .55), toon(0xff9ad5), [0, .14, 0], [0, 0, 0], 1.06);
    for (const x of [-.08, .08]) part(g, new ConeGeometry(.04, .1, 6), toon(0xff9ad5), [x, .27, 0], [0, 0, x * -4], 1.1);
  } else {
    // 医疗无人机：机身 + 四旋翼 + 红十字。
    part(g, new BoxGeometry(.22, .07, .22), toon(0xf2f6fa), [0, 0, 0]);
    part(g, new BoxGeometry(.1, .025, .03), glow(0xff3b3b), [0, .05, 0], [0, 0, 0], 0);
    part(g, new BoxGeometry(.03, .025, .1), glow(0xff3b3b), [0, .05, 0], [0, 0, 0], 0);
    for (const [x, z] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17]]) {
      part(g, new CylinderGeometry(.015, .015, .06, 6), toon(0x39414d), [x * .8, .02, z * .8], [0, 0, 0], 0);
      const rotor = part(g, new CylinderGeometry(.08, .08, .01, 12), toon(0x8fe8ff), [x, .06, z], [0, 0, 0], 1.08);
      rotor.name = 'rotor';
    }
  }
  return g;
}

function badgeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

const GLYPHS: Record<HazardKind | RewardKind, string> = {
  c4: 'C4', grenade: '雷', arrow: '⚡', cannon: '×3', emp: 'EMP',
  stim: '激', rose: '花', toy: '偶', drone: '+',
};

/** 道具头顶的 2D 图标：墨边圆章 + 角色色挤出 + 短标签。阻碍道具带危险齿边。 */
export function createBadgeTexture(kind: HazardKind | RewardKind): CanvasTexture {
  const hazard = kind in HAZARDS;
  const color = hazard ? HAZARDS[kind as HazardKind].color : REWARDS[kind as RewardKind].color;
  const [canvas, ctx] = badgeCanvas(192);
  const c = 96;
  const drawShell = (): void => {
    ctx.setTransform(1, 0, 0, 1, c, c);
    ctx.clearRect(-c, -c, canvas.width, canvas.height);
    if (hazard) {
      // 危险齿边
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, r = i % 2 ? 76 : 88;
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = COMIC_INK; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(4, 7, 66, 0, Math.PI * 2); ctx.fillStyle = COMIC_INK; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 9; ctx.strokeStyle = COMIC_INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.stroke();
    // 高光
    ctx.beginPath(); ctx.ellipse(-24, -30, 18, 9, -.6, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
  };
  drawShell();
  const text = GLYPHS[kind];
  ctx.font = `900 ${text.length > 2 ? 46 : 62}px "Titan One", "KN Bobohei", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 14; ctx.strokeStyle = COMIC_INK;
  ctx.strokeText(text, 0, 4);
  ctx.fillStyle = '#fffaf0'; ctx.fillText(text, 0, 4);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  if (!hazard) {
    const image = new Image();
    image.onload = () => {
      drawShell();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 61.5, 0, Math.PI * 2);
      ctx.clip();
      const iconSize = 128;
      ctx.drawImage(image, -iconSize / 2, -iconSize / 2, iconSize, iconSize);
      ctx.restore();
      texture.needsUpdate = true;
    };
    image.src = `${import.meta.env.BASE_URL}assets/ui/props/reward-${kind}.png`;
  }
  return texture;
}

/** 定位标志纹理的宽高比（宽 / 高），精灵按这个比例缩放。 */
export const HAZARD_PIN_ASPECT = 192 / 256;

/**
 * 阻碍道具上空的定位标志（DANDAN-2 1.d）：地图定位针形状（厚黑描边 + 道具色外圈 + 白底圆窗），
 * 将预渲染道具特写压在圆窗上，针尖朝下指向道具。
 */
export function createHazardPinTexture(kind: HazardKind, frozen: boolean): CanvasTexture {
  const color = HAZARDS[kind].color;
  const canvas = document.createElement('canvas');
  canvas.width = 192; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 96, cy = 92, r = 74, tip = 246;
  const pin = (dx: number, dy: number, rr: number): void => {
    ctx.beginPath();
    const a = Math.asin(rr / (tip - cy));
    ctx.moveTo(cx + dx, tip + dy - (r - rr) * .4);
    ctx.arc(cx + dx, cy + dy, rr, Math.PI / 2 + a + .35, Math.PI / 2 - a - .35, false);
    ctx.closePath();
  };
  // 硬投影 → 墨边 → 道具色 → 白底圆窗
  pin(5, 7, r + 14); ctx.fillStyle = COMIC_INK; ctx.fill();
  pin(0, 0, r + 14); ctx.fillStyle = COMIC_INK; ctx.fill();
  pin(0, 0, r); ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx - 30, cy - 40, 20, 10, -.6, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, 0, Math.PI * 2); ctx.fillStyle = COMIC_INK; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r - 19, 0, Math.PI * 2); ctx.fillStyle = '#fffaf0'; ctx.fill();
  if (frozen) {
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < frame.data.length; index += 4) {
      frame.data[index] *= 159 / 255;
      frame.data[index + 1] *= 232 / 255;
    }
    ctx.putImageData(frame, 0, 0);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  void loadHazardPinArt(kind).then((image) => {
    ctx.save();
    pin(0, 0, r);
    ctx.clip();
    if (image) {
      const iconSize = 144;
      ctx.drawImage(image, cx - iconSize / 2, cy - iconSize / 2, iconSize, iconSize);
    } else {
      ctx.fillStyle = COMIC_INK;
      ctx.font = '900 35px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(GLYPHS[kind], cx, cy);
    }
    ctx.restore();
    texture.needsUpdate = true;
  });
  return texture;
}

/** 地上的危险圈：红色填充 + 粗圈 + 向内收的虚线；`uPulse` 由外面按倒计时加快。 */
export function dangerRingTexture(color: string): CanvasTexture {
  const [canvas, ctx] = badgeCanvas(256);
  ctx.translate(128, 128);
  const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, 124);
  grad.addColorStop(0, color + '22');
  grad.addColorStop(.78, color + '66');
  grad.addColorStop(.86, color + 'ee');
  grad.addColorStop(.95, color + 'ff');
  grad.addColorStop(1, color + '00');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, 124, 0, Math.PI * 2); ctx.fill();
  ctx.setLineDash([16, 12]); ctx.lineWidth = 6; ctx.strokeStyle = '#ffffffcc';
  ctx.beginPath(); ctx.arc(0, 0, 84, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = COMIC_INK + 'aa';
  ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.stroke();
  // 中心十字准星
  ctx.lineWidth = 6; ctx.strokeStyle = color;
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); ctx.lineTo(Math.cos(a) * 52, Math.sin(a) * 52); ctx.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 精灵不走曲面世界着色器：按同样的公式在 CPU 上把位置压下去，避免远处悬空。 */
export function bendPoint(p: Vector3): Vector3 {
  const o = curveUniforms.origin.value, f = curveUniforms.forward.value;
  const ahead = (p.x - o.x) * f.x + (p.y - o.y) * f.y + (p.z - o.z) * f.z;
  const d = Math.max(0, ahead - curveUniforms.start.value);
  p.y -= d * d * curveUniforms.curvature.value;
  return p;
}

/** 释放一个道具模型自己的几何与材质（共用墨壳与共享模板材质保留）。 */
export function disposeLootModel(root: Group): void {
  const seen = new Set<BufferGeometry | Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || sharedHazardMeshes.has(mesh)) return;
    seen.add(mesh.geometry);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) if (material !== ink && material !== inkFlat) seen.add(material);
  });
  for (const item of seen) item.dispose();
}

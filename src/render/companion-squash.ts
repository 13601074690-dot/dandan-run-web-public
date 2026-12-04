import {
  ClampToEdgeWrapping, DataTexture, FloatType, Matrix3, Matrix4, NearestFilter, Quaternion, RGBAFormat,
  Vector3, type Bone, type Material, type Mesh, type Object3D, type SkinnedMesh,
} from 'three';

/**
 * 分镜二两侧配角推搡（2026-11-25，用户：外部皮套挤压只是做了共同削减部分，要真实的推搡受挤压物理模拟）。
 * 取代 companion-soft-collision.ts（共享切平面 + 预设回弹曲线）。
 *
 * 每个配角的头套是一个充气软体：642 个粒子的球壳（拟合到这个角色头套的椭球），XPBD 积分，
 * - 形状记忆（全局 shape matching，弹簧 + 阻尼）：被挤扁后弹回、余震；
 * - 体积约束（几乎不可压缩）+ 可拉伸表皮：一侧被压平，体积从别处鼓出来；
 * - “脖子”：质心和朝向分别用弹簧拉回动画给的头骨位置，被撞时整颗头被推开、顶歪，再回位；
 * - 两个软体按镜头投影的变形轮廓双向检测接触，再按质量把反力分给三维壳体。
 * 推搡的节奏只给“用力”（脖子目标往对方那边顶的位移，见 opening.ts），位移、挤扁、回弹全部由模拟算出来。
 *
 * 输出：刚体部分（质心位移 + 转角）加到角色根节点上（restore() 撤回）；局部挤压写进八面体展开的位移贴图，
 * 顶点着色器按头套椭球的径向把它加到这个角色的全部网格上（头套、脸、震惊脸贴花、描边外壳都一起变形）。
 * 固定步长 1/120 s，在相邻动画姿态之间采样颈部目标。跳时间时在新姿态重建接触。
 */

const SUBDIV = 3;
const OCT = 32;
const DT = 1 / 120;
const MAX_STEPS_PER_FRAME = 12;
const SEEK_SETTLE_STEPS = 8;
/** 每个小步里一个粒子最多被接触推开多少（m）：深穿入分几步解开，不会一步炸开。 */
const MAX_PUSH = 0.016;
/** 接触深时允许多迭代；轮廓误差已低于 1 mm 就提前收束。 */
const MAX_CONTACT_PASSES = 5;
const CONTACT_TOLERANCE = 0.001;
/** 诊断：最近一次接触求解里最深的穿入（m，画面平面内）。 */
let deepest = 0;
/** 粒子相对整颗头的速度上限（m/s）。 */
const MAX_REL_SPEED = 2.6;

/** 物理参数（用户视觉确认后可调）。 */
export const SQUASH_PHYSICS = {
  /** 头套的形状记忆：频率越低越软、越容易被挤扁。 */
  shapeHz: 4.2, shapeZeta: 0.22,
  /** 脖子：被撞开 / 回位，被顶歪 / 回正。 */
  neckHz: 2.0, neckZeta: 0.42, twistHz: 1.8,
  /** 用力的一方绷紧：形状刚度（频率²）最多乘 1 + firmGain，把对方顶出凹坑，接触面弯向被推的一方。 */
  firmGain: 2.4,
  /** 正面（头套开口里的脸）形状刚度频率最多再加这么多倍。 */
  faceStiff: 0.9,
  /** XPBD 柔度：表皮可以拉伸（鼓包），体积几乎不可压缩。 */
  edgeCompliance: 3e-4, volumeCompliance: 2e-9,
  /** 接触时两个头套表面之间留的间隙（m）：壳体是拟合椭球，真实头套表面略有起伏。 */
  skin: 0.006,
  /** 切向摩擦（0..1）：贴在一起推的时候脸颊互相拖着走。 */
  friction: 0.4,
  /** 全局阻尼（1/s）。 */
  drag: 0.8,
  /** 壳外（尖角、火焰、发髻）跟着正下方壳面走的比例上限（1 = 和壳面同样的位移，不放大）。 */
  reach: 1.0,
} as const;

// ------------------------------------------------------------------ topology (shared)

interface Topology {
  n: number;
  dirs: Float32Array;
  tris: Uint32Array;
  edges: Uint32Array;
  texTri: Int32Array;
  texVertices: Uint32Array;
  texBary: Float32Array;
}

let topology: Topology | null = null;

function octDecode(u: number, v: number, out: Float32Array, o: number): void {
  let x = u, y = v;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) {
    const ox = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1);
    const oy = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
    x = ox; y = oy;
  }
  const l = Math.hypot(x, y, z) || 1;
  out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
}

/** 方向（归一化坐标：x 右、y 前、z 上）→ 八面体贴图坐标 0..1。 */
function octEncode(x: number, y: number, z: number, out: number[]): void {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let px = x / s, py = y / s;
  if (z < 0) {
    const ox = (1 - Math.abs(py)) * (px >= 0 ? 1 : -1);
    const oy = (1 - Math.abs(px)) * (py >= 0 ? 1 : -1);
    px = ox; py = oy;
  }
  out[0] = px * 0.5 + 0.5; out[1] = py * 0.5 + 0.5;
}

function buildTopology(): Topology {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts: number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < SUBDIV; s++) {
    const cache = new Map<number, number>();
    const mid = (a: number, b: number): number => {
      const key = a < b ? a * 100000 + b : b * 100000 + a;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const p = verts[a], q = verts[b];
      const m = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
      const l = Math.hypot(m[0], m[1], m[2]);
      verts.push([m[0] / l, m[1] / l, m[2] / l]);
      cache.set(key, verts.length - 1);
      return verts.length - 1;
    };
    const next: number[][] = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const n = verts.length;
  const dirs = new Float32Array(n * 3);
  verts.forEach((v, i) => dirs.set(v, i * 3));
  const tris = new Uint32Array(faces.flat());
  const edgeSet = new Set<number>();
  for (const [a, b, c] of faces) for (const [i, j] of [[a, b], [b, c], [c, a]]) edgeSet.add(i < j ? i * 100000 + j : j * 100000 + i);
  const edges = new Uint32Array(edgeSet.size * 2);
  let k = 0;
  for (const key of edgeSet) { edges[k++] = Math.floor(key / 100000); edges[k++] = key % 100000; }
  return { n, dirs, tris, edges, ...texelTriangles(dirs, tris) };
}

/** 每个八面体贴图像素中心方向落在哪个三角形里（重心坐标），用于把粒子残余位移插值成贴图、把接触反力分给粒子。 */
function texelTriangles(dirs: Float32Array, tris: Uint32Array): Pick<Topology, 'texTri' | 'texVertices' | 'texBary'> {
  const triCount = tris.length / 3;
  const centroids = new Float32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { const v = tris[t * 3 + k] * 3; x += dirs[v]; y += dirs[v + 1]; z += dirs[v + 2]; }
    const l = Math.hypot(x, y, z) || 1;
    centroids[t * 3] = x / l; centroids[t * 3 + 1] = y / l; centroids[t * 3 + 2] = z / l;
  }
  const texTri = new Int32Array(OCT * OCT).fill(-1);
  const texVertices = new Uint32Array(OCT * OCT * 3);
  const texBary = new Float32Array(OCT * OCT * 3);
  const d = new Float32Array(3);
  const bary = [0, 0, 0];
  for (let j = 0; j < OCT; j++) {
    for (let i = 0; i < OCT; i++) {
      octDecode(((i + 0.5) / OCT) * 2 - 1, ((j + 0.5) / OCT) * 2 - 1, d, 0);
      let best = -1, bestScore = -Infinity;
      for (let t = 0; t < triCount; t++) {
        const c = d[0] * centroids[t * 3] + d[1] * centroids[t * 3 + 1] + d[2] * centroids[t * 3 + 2];
        if (c < 0.97) continue;
        const score = rayBary(dirs, tris, t, d[0], d[1], d[2], bary);
        if (score > bestScore) { bestScore = score; best = t; }
        if (score >= 0) break;
      }
      if (best < 0) continue;
      rayBary(dirs, tris, best, d[0], d[1], d[2], bary);
      const s = Math.max(0, bary[0]) + Math.max(0, bary[1]) + Math.max(0, bary[2]) || 1;
      texTri[j * OCT + i] = best;
      for (let k = 0; k < 3; k++) {
        const index = (j * OCT + i) * 3 + k;
        texBary[index] = Math.max(0, bary[k]) / s;
        texVertices[index] = tris[best * 3 + k] * 3;
      }
    }
  }
  return { texTri, texVertices, texBary };
}

/** 从原点出发、方向 (x,y,z) 的射线与第 t 个三角形的重心坐标；返回最小的重心坐标（≥0 表示落在三角形里）。 */
function rayBary(dirs: Float32Array, tris: Uint32Array, t: number, x: number, y: number, z: number, out: number[]): number {
  const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
  const ax = dirs[a], ay = dirs[a + 1], az = dirs[a + 2];
  const e1x = dirs[b] - ax, e1y = dirs[b + 1] - ay, e1z = dirs[b + 2] - az;
  const e2x = dirs[c] - ax, e2y = dirs[c + 1] - ay, e2z = dirs[c + 2] - az;
  const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const denom = nx * x + ny * y + nz * z;
  if (Math.abs(denom) < 1e-12) { out[0] = out[1] = out[2] = -1; return -1; }
  const s = (nx * ax + ny * ay + nz * az) / denom;
  const px = x * s - ax, py = y * s - ay, pz = z * s - az;
  // 解 p = u e1 + v e2
  const d00 = e1x * e1x + e1y * e1y + e1z * e1z, d01 = e1x * e2x + e1y * e2y + e1z * e2z, d11 = e2x * e2x + e2y * e2y + e2z * e2z;
  const d20 = px * e1x + py * e1y + pz * e1z, d21 = px * e2x + py * e2y + pz * e2z;
  const den = d00 * d11 - d01 * d01 || 1e-12;
  const v = (d11 * d20 - d01 * d21) / den;
  const w = (d00 * d21 - d01 * d20) / den;
  out[0] = 1 - v - w; out[1] = v; out[2] = w;
  return Math.min(out[0], out[1], out[2]);
}

// ------------------------------------------------------------------ rig shape (cached per head bone)

interface RigShape {
  head: Bone;
  /** 头骨局部（绑定姿态）：椭球中心、基（列 = 右、前、上）、半轴。 */
  center: Vector3;
  basis: Matrix3;
  axes: Vector3;
  /** 每个壳粒子方向上真实头套表面的半径（归一化椭球坐标；壳不再是椭球而是贴着头套的星形）。 */
  radii: Float32Array | null;
}

const shapes = new WeakMap<Object3D, RigShape>();
const HEAD_BONE = /^(head|J_Bip_C_Head)$/i;

/** 头套椭球：可见蒙皮网格里主要跟头骨走的顶点（绑定姿态、头骨局部），水平半轴取分位数，竖直从下沿往上取近似圆顶。 */
function fitRigShape(root: Object3D): RigShape | null {
  const cached = shapes.get(root);
  if (cached) return cached;
  let head: Bone | null = null;
  const points: number[] = [];
  let up: Vector3 | null = null, fwd: Vector3 | null = null;
  const m = new Matrix4(), v = new Vector3();
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    // 隐藏的动作驱动骨架（layers 0 / 30）不算：只拟合画面上看得见的头套
    if (!mesh.isSkinnedMesh || !mesh.visible || (mesh.layers.mask & ~(1 << 30)) === 0 || /ink|outline|shadow/i.test(mesh.name)) return;
    const bones = mesh.skeleton.bones;
    const hi = head ? bones.indexOf(head) : bones.findIndex((b) => HEAD_BONE.test(b.name));
    if (hi < 0) return;
    head = bones[hi];
    m.multiplyMatrices(mesh.skeleton.boneInverses[hi], mesh.bindMatrix);
    if (!up) {
      const linear = new Matrix3().setFromMatrix4(m);
      up = new Vector3(0, 1, 0).applyMatrix3(linear).normalize();
      fwd = new Vector3(0, 0, 1).applyMatrix3(linear).normalize();
    }
    const geo = mesh.geometry;
    const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    if (!si || !sw) return;
    const step = Math.max(1, Math.floor(pos.count / 12000));
    for (let i = 0; i < pos.count; i += step) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === hi) w += sw.getComponent(i, k);
      if (w < 0.6) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      points.push(v.x, v.y, v.z);
    }
  });
  // Replacement skins may finish loading after the director starts.
  if (!head || !up || !fwd || points.length < 300) return null;
  const eu: Vector3 = up;
  const ef = (fwd as Vector3).clone().addScaledVector(eu, -(fwd as Vector3).dot(eu)).normalize();
  const er = new Vector3().crossVectors(ef, eu).normalize();
  const n = points.length / 3;
  const r = new Float32Array(n), f = new Float32Array(n), u = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    v.set(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    r[i] = v.dot(er); f[i] = v.dot(ef); u[i] = v.dot(eu);
  }
  const pct = (a: Float32Array, p: number) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
  const r0 = pct(r, 0.015), r1 = pct(r, 0.985), f0 = pct(f, 0.015), f1 = pct(f, 0.985), u0 = pct(u, 0.02);
  const ar = (r1 - r0) / 2, af = (f1 - f0) / 2;
  const au = Math.max(ar, af) * 1.1;
  const centerLocal = new Vector3().addScaledVector(er, (r0 + r1) / 2).addScaledVector(ef, (f0 + f1) / 2).addScaledVector(eu, u0 + au);
  const shape: RigShape = {
    head, center: centerLocal,
    basis: new Matrix3().set(er.x, ef.x, eu.x, er.y, ef.y, eu.y, er.z, ef.z, eu.z),
    axes: new Vector3(ar, af, au),
    radii: null,
  };
  shape.radii = starRadii(points, shape);
  shapes.set(root, shape);
  return shape;
}

/**
 * 星形壳：把头套顶点按方向分到最近的壳粒子，取每个方向上外表面的半径（第 90 百分位），
 * 空的方向用邻居补，再在球面上平滑两遍；尖角 / 火焰 / 发髻（半径 > 1.25）不进碰撞壳，渲染时按 reach 跟着动。
 */
function starRadii(points: number[], shape: RigShape): Float32Array | null {
  if (!topology) topology = buildTopology();
  const { n, dirs, edges } = topology;
  const bins: number[][] = Array.from({ length: n }, () => []);
  const e = shape.basis.elements, c = shape.center, a = shape.axes;
  for (let i = 0; i < points.length; i += 3) {
    const px = points[i] - c.x, py = points[i + 1] - c.y, pz = points[i + 2] - c.z;
    const nx = (e[0] * px + e[1] * py + e[2] * pz) / a.x;
    const ny = (e[3] * px + e[4] * py + e[5] * pz) / a.y;
    const nz = (e[6] * px + e[7] * py + e[8] * pz) / a.z;
    const r = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (r < 0.2) continue;
    // 八面体贴图 → 三角形 → 三个顶点里最近的那个（不必扫全部 642 个方向）
    octEncode(nx / r, ny / r, nz / r, _uv);
    const tx = Math.min(OCT - 1, Math.max(0, Math.floor(_uv[0] * OCT))), ty = Math.min(OCT - 1, Math.max(0, Math.floor(_uv[1] * OCT)));
    const tri = topology.texTri[ty * OCT + tx];
    if (tri < 0) continue;
    let best = topology.tris[tri * 3], bestDot = -2;
    for (let q = 0; q < 3; q++) {
      const k = topology.tris[tri * 3 + q];
      const d = dirs[k * 3] * nx + dirs[k * 3 + 1] * ny + dirs[k * 3 + 2] * nz;
      if (d > bestDot) { bestDot = d; best = k; }
    }
    bins[best].push(r);
  }
  const radii = new Float32Array(n).fill(-1);
  let filled = 0;
  for (let k = 0; k < n; k++) {
    const b = bins[k];
    if (b.length < 3) continue;
    b.sort((x, y) => x - y);
    // 外表面：取接近最大值（头套有内外两层、开口边缘是厚的唇边；碰撞壳要和画面上的轮廓一样大）
    radii[k] = Math.min(1.25, b[Math.min(b.length - 1, Math.floor(b.length * 0.98))]);
    filled++;
  }
  if (filled < n * 0.5) return null;
  const neighbours: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < edges.length; i += 2) { neighbours[edges[i]].push(edges[i + 1]); neighbours[edges[i + 1]].push(edges[i]); }
  for (let pass = 0; pass < 8; pass++) {
    let missing = 0;
    for (let k = 0; k < n; k++) {
      if (radii[k] >= 0) continue;
      let sum = 0, count = 0;
      for (const j of neighbours[k]) if (radii[j] >= 0) { sum += radii[j]; count++; }
      if (count) radii[k] = sum / count; else missing++;
    }
    if (!missing) break;
  }
  for (let k = 0; k < n; k++) if (radii[k] < 0) radii[k] = 1;
  const next = new Float32Array(n);
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < n; k++) {
      let sum = 0;
      for (const j of neighbours[k]) sum += radii[j];
      next[k] = radii[k] * 0.5 + (sum / neighbours[k].length) * 0.5;
    }
    radii.set(next);
  }
  for (let k = 0; k < n; k++) radii[k] = Math.min(1.25, Math.max(0.55, radii[k]));
  return radii;
}

// ------------------------------------------------------------------ soft body

/** 头骨在世界里的刚体姿态（含整体缩放），配角的“脖子”目标。 */
interface Pose { c: Vector3; q: Quaternion; s: number; }

const _v = new Vector3(), _m3 = new Matrix3();
const _q = new Quaternion(), _q2 = new Quaternion();
const _uv = [0, 0];

class Balloon {
  readonly n: number;
  readonly x: Float32Array;
  readonly v: Float32Array;
  readonly p: Float32Array;
  /** 静止形状：粒子相对质心的位置（头骨局部单位，未乘缩放）。 */
  readonly q0: Float32Array;
  readonly edgeRest: Float32Array;
  readonly volumeLocal: number;
  /** 拟合出的当前刚体部分（质心、头骨局部 → 世界的旋转）。 */
  readonly c = new Vector3();
  readonly rot = new Quaternion();
  readonly R = new Matrix3();
  /** 当前残余（局部挤压）位移，八面体贴图（世界坐标，RGBA float）。 */
  readonly map: Float32Array;
  readonly texture: DataTexture;
  /** 世界 → 归一化椭球坐标（x 右、y 前、z 上；壳面 = 1）。 */
  readonly toLocal = new Matrix3();
  s = 1;
  live = false;
  readonly invAxes: Vector3;
  readonly basisT: Matrix3;
  /** 每个粒子的形状刚度倍数（频率）：正面的脸比充气头套硬，推挤时脸只被挤歪一点、头套鼓得多。 */
  readonly stiff: Float32Array;

  constructor(readonly shape: RigShape, readonly topo: Topology) {
    const n = topo.n;
    this.n = n;
    this.stiff = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const t = Math.min(1, Math.max(0, (topo.dirs[k * 3 + 1] - 0.3) / 0.5));
      this.stiff[k] = 1 + SQUASH_PHYSICS.faceStiff * t * t * (3 - 2 * t);
    }
    this.x = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.p = new Float32Array(n * 3);
    this.q0 = new Float32Array(n * 3);
    const { basis, axes } = shape;
    const e = basis.elements; // 列主序：列 0 = 右，1 = 前，2 = 上
    for (let k = 0; k < n; k++) {
      const rk = shape.radii ? shape.radii[k] : 1;
      const dx = topo.dirs[k * 3] * axes.x * rk, dy = topo.dirs[k * 3 + 1] * axes.y * rk, dz = topo.dirs[k * 3 + 2] * axes.z * rk;
      this.q0[k * 3] = e[0] * dx + e[3] * dy + e[6] * dz;
      this.q0[k * 3 + 1] = e[1] * dx + e[4] * dy + e[7] * dz;
      this.q0[k * 3 + 2] = e[2] * dx + e[5] * dy + e[8] * dz;
    }
    const m = topo.edges.length / 2;
    this.edgeRest = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const a = topo.edges[i * 2] * 3, b = topo.edges[i * 2 + 1] * 3;
      this.edgeRest[i] = Math.hypot(this.q0[a] - this.q0[b], this.q0[a + 1] - this.q0[b + 1], this.q0[a + 2] - this.q0[b + 2]);
    }
    this.volumeLocal = volumeOf(this.q0, topo.tris, 0, 0, 0);
    this.invAxes = new Vector3(1 / axes.x, 1 / axes.y, 1 / axes.z);
    this.basisT = basis.clone().transpose();
    this.map = new Float32Array(OCT * OCT * 4);
    // 静止半径只取决于头套。每个像素的 alpha 在各帧和重播间都可复用。
    for (let t = 0; t < OCT * OCT; t++) {
      let radius = 1;
      if (shape.radii && topo.texTri[t] >= 0) {
        radius = 0;
        for (let j = t * 3; j < t * 3 + 3; j++) radius += topo.texBary[j] * shape.radii[topo.texVertices[j] / 3];
      }
      this.map[t * 4 + 3] = radius;
    }
    // RGBA32F + texelFetch（着色器里按八面体镜像边界自己做双线性），不需要浮点线性过滤扩展
    this.texture = new DataTexture(this.map, OCT, OCT, RGBAFormat, FloatType);
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  /** 头骨世界姿态 → 壳中心（世界）。 */
  centerOf(pose: Pose, out: Vector3): Vector3 {
    return out.copy(this.shape.center).multiplyScalar(pose.s).applyQuaternion(pose.q).add(pose.c);
  }

  reset(pose: Pose): void {
    this.centerOf(pose, this.c);
    this.rot.copy(pose.q);
    quatToMat3(pose.q, this.R);
    this.s = pose.s;
    for (let k = 0; k < this.n; k++) {
      _v.fromArray(this.q0, k * 3).multiplyScalar(pose.s).applyQuaternion(pose.q).add(this.c);
      _v.toArray(this.x, k * 3);
    }
    this.v.fill(0);
    this.live = true;
  }

  /** 全局 shape matching：质心 + 旋转（Müller 2016 四元数迭代，热启动）。 */
  fit(src: Float32Array): void {
    const n = this.n;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < n; k++) { cx += src[k * 3]; cy += src[k * 3 + 1]; cz += src[k * 3 + 2]; }
    cx /= n; cy /= n; cz /= n;
    this.c.set(cx, cy, cz);
    let a00 = 0, a01 = 0, a02 = 0, a10 = 0, a11 = 0, a12 = 0, a20 = 0, a21 = 0, a22 = 0;
    for (let k = 0; k < n; k++) {
      const px = src[k * 3] - cx, py = src[k * 3 + 1] - cy, pz = src[k * 3 + 2] - cz;
      const qx = this.q0[k * 3], qy = this.q0[k * 3 + 1], qz = this.q0[k * 3 + 2];
      a00 += px * qx; a01 += px * qy; a02 += px * qz;
      a10 += py * qx; a11 += py * qy; a12 += py * qz;
      a20 += pz * qx; a21 += pz * qy; a22 += pz * qz;
    }
    const q = this.rot;
    for (let it = 0; it < 4; it++) {
      quatToMat3(q, _m3);
      const r = _m3.elements;
      // ω = Σ r_i × a_i / |Σ r_i · a_i|（i = 列）
      const ox = (r[1] * a20 - r[2] * a10) + (r[4] * a21 - r[5] * a11) + (r[7] * a22 - r[8] * a12);
      const oy = (r[2] * a00 - r[0] * a20) + (r[5] * a01 - r[3] * a21) + (r[8] * a02 - r[6] * a22);
      const oz = (r[0] * a10 - r[1] * a00) + (r[3] * a11 - r[4] * a01) + (r[6] * a12 - r[7] * a02);
      const dot = Math.abs(r[0] * a00 + r[1] * a10 + r[2] * a20 + r[3] * a01 + r[4] * a11 + r[5] * a21 + r[6] * a02 + r[7] * a12 + r[8] * a22) + 1e-9;
      const wx = ox / dot, wy = oy / dot, wz = oz / dot;
      const w = Math.hypot(wx, wy, wz);
      if (w < 1e-7) break;
      _q.setFromAxisAngle(_v.set(wx / w, wy / w, wz / w), w);
      q.premultiply(_q).normalize();
    }
    quatToMat3(q, this.R);
  }

  /** 世界点 → 归一化椭球坐标的矩阵（按当前拟合）。 */
  updateToLocal(): void {
    // n = D⁻¹ Fᵀ Rᵀ (p − c) / s
    const rt = _m3.copy(this.R).transpose();
    this.toLocal.copy(this.basisT).multiply(rt);
    const e = this.toLocal.elements, ia = this.invAxes;
    for (let col = 0; col < 3; col++) {
      e[col * 3] *= ia.x / this.s; e[col * 3 + 1] *= ia.y / this.s; e[col * 3 + 2] *= ia.z / this.s;
    }
  }

  /** 残余位移（相对拟合刚体）→ 八面体贴图。 */
  updateMap(src: Float32Array): void {
    const { texVertices, texBary } = this.topo;
    const r = this.R.elements, s = this.s, c = this.c;
    const res = scratchRes(this.n);
    for (let k = 0; k < this.n; k++) {
      const qx = this.q0[k * 3] * s, qy = this.q0[k * 3 + 1] * s, qz = this.q0[k * 3 + 2] * s;
      res[k * 3] = src[k * 3] - (c.x + r[0] * qx + r[3] * qy + r[6] * qz);
      res[k * 3 + 1] = src[k * 3 + 1] - (c.y + r[1] * qx + r[4] * qy + r[7] * qz);
      res[k * 3 + 2] = src[k * 3 + 2] - (c.z + r[2] * qx + r[5] * qy + r[8] * qz);
    }
    for (let t = 0; t < OCT * OCT; t++) {
      const j = t * 3;
      const a = texVertices[j], b = texVertices[j + 1], c = texVertices[j + 2];
      const wa = texBary[j], wb = texBary[j + 1], wc = texBary[j + 2];
      for (let axis = 0; axis < 3; axis++) {
        this.map[t * 4 + axis] = wa * res[a + axis] + wb * res[b + axis] + wc * res[c + axis];
      }
    }
  }

  /** 双线性采样残余位移（八面体镜像边界）；静止壳半径写在 sampledRadius。 */
  sampledRadius = 1;
  sample(u: number, v: number, out: Vector3): Vector3 {
    const px = u * OCT - 0.5, py = v * OCT - 0.5;
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    out.set(0, 0, 0);
    let r0 = 0;
    for (let k = 0; k < 4; k++) {
      let x = x0 + (k & 1), y = y0 + (k >> 1);
      if (x < 0) { x = 0; y = OCT - 1 - y; } else if (x >= OCT) { x = OCT - 1; y = OCT - 1 - y; }
      if (y < 0) { y = 0; x = OCT - 1 - x; } else if (y >= OCT) { y = OCT - 1; x = OCT - 1 - x; }
      const w = ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy);
      const i = (y * OCT + x) * 4;
      out.x += w * this.map[i]; out.y += w * this.map[i + 1]; out.z += w * this.map[i + 2];
      r0 += w * this.map[i + 3];
    }
    this.sampledRadius = r0;
    return out;
  }

  upload(): void { this.texture.needsUpdate = true; }
}

/** 四元数 → 旋转矩阵（列主序，写进 out），不分配内存。 */
function quatToMat3(q: Quaternion, out: Matrix3): Matrix3 {
  const { x, y, z, w } = q, e = out.elements;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  e[0] = 1 - (yy + zz); e[1] = xy + wz; e[2] = xz - wy;
  e[3] = xy - wz; e[4] = 1 - (xx + zz); e[5] = yz + wx;
  e[6] = xz + wy; e[7] = yz - wx; e[8] = 1 - (xx + yy);
  return out;
}

const resPool: Float32Array[] = [];
function scratchRes(n: number): Float32Array {
  if (!resPool[0] || resPool[0].length < n * 3) resPool[0] = new Float32Array(n * 3);
  return resPool[0];
}

function volumeOf(x: Float32Array, tris: Uint32Array, cx: number, cy: number, cz: number): number {
  let vol = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ax = x[a] - cx, ay = x[a + 1] - cy, az = x[a + 2] - cz;
    const bx = x[b] - cx, by = x[b + 1] - cy, bz = x[b + 2] - cz;
    const qx = x[c] - cx, qy = x[c + 1] - cy, qz = x[c + 2] - cz;
    vol += ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx);
  }
  return vol / 6;
}

// ------------------------------------------------------------------ stepping

const TAU = Math.PI * 2;
const _a = new Vector3(), _b = new Vector3(), _d = new Vector3();
const _omega = new Vector3(), _axis = new Vector3(), _res = new Vector3();
const grad = new Float32Array(4096);

interface Drive {
  orientation: Quaternion;
  scale: number;
  center: Vector3;
  /** 头骨中心速度 / 加速度（前馈：没有接触时软体严格跟着动画走）。 */
  vel: Vector3;
  acc: Vector3;
  /** 头骨角速度（世界，rad/s）。 */
  spin: Vector3;
  /** 推搡“用力”：脖子目标的附加位移（世界）。 */
  intent: Vector3;
  /** 用力时绷紧的程度 0..1。 */
  firm: number;
}

function integrate(b: Balloon, drive: Drive, dt: number): void {
  const P = SQUASH_PHYSICS, n = b.n;
  b.fit(b.x);
  b.s = drive.scale;
  const firm = Math.min(1, Math.max(0, drive.firm));
  const ws = TAU * P.shapeHz * Math.sqrt(1 + P.firmGain * firm), wn = TAU * P.neckHz, wr = TAU * P.twistHz;
  let vx = 0, vy = 0, vz = 0, lx = 0, ly = 0, lz = 0, inertia = 0;
  const x = b.x, v = b.v, c = b.c;
  for (let k = 0; k < n; k++) { vx += v[k * 3]; vy += v[k * 3 + 1]; vz += v[k * 3 + 2]; }
  vx /= n; vy /= n; vz /= n;
  for (let k = 0; k < n; k++) {
    const rx = x[k * 3] - c.x, ry = x[k * 3 + 1] - c.y, rz = x[k * 3 + 2] - c.z;
    const ux = v[k * 3] - vx, uy = v[k * 3 + 1] - vy, uz = v[k * 3 + 2] - vz;
    lx += ry * uz - rz * uy; ly += rz * ux - rx * uz; lz += rx * uy - ry * ux;
    inertia += rx * rx + ry * ry + rz * rz;
  }
  inertia = inertia * (2 / 3) + 1e-9;
  _omega.set(lx / inertia, ly / inertia, lz / inertia);
  // 朝向误差：q_drive · rot⁻¹（取短弧）
  _q.copy(b.rot).invert().premultiply(drive.orientation);
  if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
  const half = Math.acos(Math.min(1, _q.w)), sinHalf = Math.sin(half);
  const angle = 2 * half;
  if (sinHalf > 1e-6) _axis.set(_q.x / sinHalf, _q.y / sinHalf, _q.z / sinHalf); else _axis.set(0, 0, 0);
  // 脖子：质心弹簧 + 跟随动画速度的阻尼 + 动画加速度前馈
  _a.copy(drive.center).add(drive.intent).sub(c).multiplyScalar(wn * wn)
    .addScaledVector(_b.set(drive.vel.x - vx, drive.vel.y - vy, drive.vel.z - vz), 2 * P.neckZeta * wn)
    .add(drive.acc);
  _d.copy(_omega).sub(drive.spin); // 相对动画的角速度
  const r = b.R.elements, s = b.s;
  const drag = Math.max(0, 1 - P.drag * dt);
  for (let k = 0; k < n; k++) {
    const i = k * 3;
    const rx = x[i] - c.x, ry = x[i + 1] - c.y, rz = x[i + 2] - c.z;
    const qx = b.q0[i] * s, qy = b.q0[i + 1] * s, qz = b.q0[i + 2] * s;
    // 形状记忆目标
    const gx = r[0] * qx + r[3] * qy + r[6] * qz - rx;
    const gy = r[1] * qx + r[4] * qy + r[7] * qz - ry;
    const gz = r[2] * qx + r[5] * qy + r[8] * qz - rz;
    // 刚体速度场：质心 + 自转
    const rvx = vx + (_omega.y * rz - _omega.z * ry), rvy = vy + (_omega.z * rx - _omega.x * rz), rvz = vz + (_omega.x * ry - _omega.y * rx);
    // 脸（头套开口里的那块）比充气头套硬：按静止方向的“朝前”程度加大形状刚度
    const wk = ws * b.stiff[k];
    let ax = wk * wk * gx - 2 * P.shapeZeta * wk * (v[i] - rvx);
    let ay = wk * wk * gy - 2 * P.shapeZeta * wk * (v[i + 1] - rvy);
    let az = wk * wk * gz - 2 * P.shapeZeta * wk * (v[i + 2] - rvz);
    // 扭转弹簧 + 阻尼
    const tx = angle * _axis.x * wr * wr - 2 * P.neckZeta * wr * _d.x;
    const ty = angle * _axis.y * wr * wr - 2 * P.neckZeta * wr * _d.y;
    const tz = angle * _axis.z * wr * wr - 2 * P.neckZeta * wr * _d.z;
    ax += ty * rz - tz * ry + _a.x; ay += tz * rx - tx * rz + _a.y; az += tx * ry - ty * rx + _a.z;
    v[i] = (v[i] + ax * dt) * drag; v[i + 1] = (v[i + 1] + ay * dt) * drag; v[i + 2] = (v[i + 2] + az * dt) * drag;
    b.p[i] = x[i] + v[i] * dt; b.p[i + 1] = x[i + 1] + v[i + 1] * dt; b.p[i + 2] = x[i + 2] + v[i + 2] * dt;
  }
  constrain(b, dt);
}

/** XPBD：体积（几乎不可压缩）+ 表皮边长（可拉伸）。 */
function constrain(b: Balloon, dt: number): void {
  const P = SQUASH_PHYSICS, p = b.p, { tris, edges } = b.topo, n = b.n;
  let cx = 0, cy = 0, cz = 0;
  for (let k = 0; k < n; k++) { cx += p[k * 3]; cy += p[k * 3 + 1]; cz += p[k * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  const g = grad.length >= n * 3 ? grad : new Float32Array(n * 3);
  g.fill(0, 0, n * 3);
  let vol = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, bb = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ax = p[a] - cx, ay = p[a + 1] - cy, az = p[a + 2] - cz;
    const bx = p[bb] - cx, by = p[bb + 1] - cy, bz = p[bb + 2] - cz;
    const qx = p[c] - cx, qy = p[c + 1] - cy, qz = p[c + 2] - cz;
    vol += ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx);
    g[a] += by * qz - bz * qy; g[a + 1] += bz * qx - bx * qz; g[a + 2] += bx * qy - by * qx;
    g[bb] += qy * az - qz * ay; g[bb + 1] += qz * ax - qx * az; g[bb + 2] += qx * ay - qy * ax;
    g[c] += ay * bz - az * by; g[c + 1] += az * bx - ax * bz; g[c + 2] += ax * by - ay * bx;
  }
  vol /= 6;
  const rest = b.volumeLocal * b.s * b.s * b.s;
  let sum = 0;
  for (let i = 0; i < n * 3; i++) { g[i] /= 6; sum += g[i] * g[i]; }
  const lambda = -(vol - rest) / (sum + P.volumeCompliance / (dt * dt));
  for (let i = 0; i < n * 3; i++) p[i] += g[i] * lambda;
  const alpha = P.edgeCompliance / (dt * dt);
  for (let e = 0; e < edges.length; e += 2) {
    const i = edges[e] * 3, j = edges[e + 1] * 3;
    const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], dz = p[i + 2] - p[j + 2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-9) continue;
    const C = len - b.edgeRest[e / 2] * b.s;
    const l = -C / (2 + alpha) / len;
    p[i] += dx * l; p[i + 1] += dy * l; p[i + 2] += dz * l;
    p[j] -= dx * l; p[j + 1] -= dy * l; p[j + 2] -= dz * l;
  }
}

/**
 * 画面里的轮廓碰撞：A 的粒子沿镜头视线投到 B 的中心深度平面上，落进 B 变形后的轮廓（星形径向函数）就算穿入；
 * 沿 B 表面法线在画面平面内的分量把两边推开（A 的位移按自己的深度换算回去），按质量把反力分给 B 的三角形。
 * 两颗头在镜头里前后差 10–25 cm，纯三维接触会让它们沿纵深滑开、一个挡住另一个；这里保证画面里两颗头互相顶住、挤扁。
 */
function collide(A: Balloon, B: Balloon, eye: Vector3, forward: Vector3): number {
  const P = SQUASH_PHYSICS, te = B.toLocal.elements, { texTri, texBary, tris } = B.topo;
  const fx = forward.x, fy = forward.y, fz = forward.z;
  const bz = (B.c.x - eye.x) * fx + (B.c.y - eye.y) * fy + (B.c.z - eye.z) * fz;
  if (bz <= 0.05) return 0;
  let contacts = 0;
  for (let k = 0; k < A.n; k++) {
    const i = k * 3;
    const ez = (A.p[i] - eye.x) * fx + (A.p[i + 1] - eye.y) * fy + (A.p[i + 2] - eye.z) * fz;
    if (ez <= 0.05) continue;
    const scale = bz / ez; // 沿视线投到 B 的中心深度
    const px = eye.x + (A.p[i] - eye.x) * scale - B.c.x, py = eye.y + (A.p[i + 1] - eye.y) * scale - B.c.y, pz = eye.z + (A.p[i + 2] - eye.z) * scale - B.c.z;
    const nx = te[0] * px + te[3] * py + te[6] * pz, ny = te[1] * px + te[4] * py + te[7] * pz, nz = te[2] * px + te[5] * py + te[8] * pz;
    const rn = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (rn > 1.5 || rn < 1e-6) continue;
    const ux = nx / rn, uy = ny / rn, uz = nz / rn;
    octEncode(ux, uy, uz, _uv);
    B.sample(_uv[0], _uv[1], _res);
    const dnx = te[0] * _res.x + te[3] * _res.y + te[6] * _res.z;
    const dny = te[1] * _res.x + te[4] * _res.y + te[7] * _res.z;
    const dnz = te[2] * _res.x + te[5] * _res.y + te[8] * _res.z;
    const rB = B.sampledRadius + ux * dnx + uy * dny + uz * dnz;
    // ∇rn（世界）= toLocalᵀ u；推开方向取它在画面平面内的分量
    const gx = te[0] * ux + te[1] * uy + te[2] * uz, gy = te[3] * ux + te[4] * uy + te[5] * uz, gz = te[6] * ux + te[7] * uy + te[8] * uz;
    const gf = gx * fx + gy * fy + gz * fz;
    let Nx = gx - fx * gf, Ny = gy - fy * gf, Nz = gz - fz * gf;
    const nl = Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz);
    if (nl < 1e-6) continue;
    Nx /= nl; Ny /= nl; Nz /= nl;
    const slope = gx * Nx + gy * Ny + gz * Nz; // rn 沿推开方向的变化率
    const pen = rB + P.skin * slope - rn;
    if (pen <= 0) continue;
    contacts++;
    deepest = Math.max(deepest, pen / Math.max(slope, 1e-6) / scale);
    const depth = Math.min(MAX_PUSH, pen / Math.max(slope, 1e-6));
    const tx = Math.min(OCT - 1, Math.max(0, Math.floor(_uv[0] * OCT))), ty = Math.min(OCT - 1, Math.max(0, Math.floor(_uv[1] * OCT)));
    const tri = texTri[ty * OCT + tx];
    if (tri < 0) continue;
    const b0 = texBary[(ty * OCT + tx) * 3], b1 = texBary[(ty * OCT + tx) * 3 + 1], b2 = texBary[(ty * OCT + tx) * 3 + 2];
    const ia = tris[tri * 3] * 3, ib = tris[tri * 3 + 1] * 3, ic = tris[tri * 3 + 2] * 3;
    const wt = b0 * b0 + b1 * b1 + b2 * b2;
    const kp = depth / scale / (1 + wt), kb = depth / (1 + wt);
    A.p[i] += Nx * kp; A.p[i + 1] += Ny * kp; A.p[i + 2] += Nz * kp;
    B.p[ia] -= Nx * kb * b0; B.p[ia + 1] -= Ny * kb * b0; B.p[ia + 2] -= Nz * kb * b0;
    B.p[ib] -= Nx * kb * b1; B.p[ib + 1] -= Ny * kb * b1; B.p[ib + 2] -= Nz * kb * b1;
    B.p[ic] -= Nx * kb * b2; B.p[ic + 1] -= Ny * kb * b2; B.p[ic + 2] -= Nz * kb * b2;
    // 切向摩擦：抵消这一小步里两个表面的相对滑动的一部分
    const dax = A.p[i] - A.x[i], day = A.p[i + 1] - A.x[i + 1], daz = A.p[i + 2] - A.x[i + 2];
    const dbx = b0 * (B.p[ia] - B.x[ia]) + b1 * (B.p[ib] - B.x[ib]) + b2 * (B.p[ic] - B.x[ic]);
    const dby = b0 * (B.p[ia + 1] - B.x[ia + 1]) + b1 * (B.p[ib + 1] - B.x[ib + 1]) + b2 * (B.p[ic + 1] - B.x[ic + 1]);
    const dbz = b0 * (B.p[ia + 2] - B.x[ia + 2]) + b1 * (B.p[ib + 2] - B.x[ib + 2]) + b2 * (B.p[ic + 2] - B.x[ic + 2]);
    let rx = dax - dbx, ry = day - dby, rz = daz - dbz;
    const rnrm = rx * Nx + ry * Ny + rz * Nz;
    rx -= Nx * rnrm; ry -= Ny * rnrm; rz -= Nz * rnrm;
    // Coulomb bound: grazing cheeks can slide; friction vanishes on release.
    const tangent = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const f = Math.min(1, P.friction * depth / Math.max(tangent, 1e-8)) / (1 + wt);
    A.p[i] -= rx * f; A.p[i + 1] -= ry * f; A.p[i + 2] -= rz * f;
    B.p[ia] += rx * f * b0; B.p[ia + 1] += ry * f * b0; B.p[ia + 2] += rz * f * b0;
    B.p[ib] += rx * f * b1; B.p[ib + 1] += ry * f * b1; B.p[ib + 2] += rz * f * b1;
    B.p[ic] += rx * f * b2; B.p[ic + 1] += ry * f * b2; B.p[ic + 2] += rz * f * b2;
  }
  return contacts;
}

function finish(b: Balloon, dt: number): void {
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < b.n * 3; i += 3) {
    b.v[i] = (b.p[i] - b.x[i]) / dt; b.v[i + 1] = (b.p[i + 1] - b.x[i + 1]) / dt; b.v[i + 2] = (b.p[i + 2] - b.x[i + 2]) / dt;
    mx += b.v[i]; my += b.v[i + 1]; mz += b.v[i + 2];
    b.x[i] = b.p[i]; b.x[i + 1] = b.p[i + 1]; b.x[i + 2] = b.p[i + 2];
  }
  mx /= b.n; my /= b.n; mz /= b.n;
  for (let i = 0; i < b.n * 3; i += 3) {
    const rx = b.v[i] - mx, ry = b.v[i + 1] - my, rz = b.v[i + 2] - mz;
    const s = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (s <= MAX_REL_SPEED) continue;
    const k = MAX_REL_SPEED / s;
    b.v[i] = mx + rx * k; b.v[i + 1] = my + ry * k; b.v[i + 2] = mz + rz * k;
  }
}

// ------------------------------------------------------------------ shader

interface SquashUniforms {
  uSqActive: { value: number };
  uSqCenter: { value: Vector3 };
  uSqToLocal: { value: Matrix3 };
  uSqMap: { value: DataTexture | null };
  uSqReach: { value: number };
}

const VERTEX_HEADER = /* glsl */ `
uniform float uSqActive;
uniform vec3 uSqCenter;
uniform mat3 uSqToLocal;
uniform highp sampler2D uSqMap;
uniform float uSqReach;
vec4 sqFetch(ivec2 c) {
  const int N = ${OCT};
  if (c.x < 0) { c.x = 0; c.y = N - 1 - c.y; } else if (c.x >= N) { c.x = N - 1; c.y = N - 1 - c.y; }
  if (c.y < 0) { c.y = 0; c.x = N - 1 - c.x; } else if (c.y >= N) { c.y = N - 1; c.x = N - 1 - c.x; }
  return texelFetch(uSqMap, c, 0);
}
vec3 sqDisplace(vec3 world) {
  vec3 n = uSqToLocal * (world - uSqCenter);
  float r = length(n);
  if (r < 1e-4) return vec3(0.0);
  vec3 d = n / r;
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 o = d.z >= 0.0 ? d.xy : (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0);
  vec2 p = (o * 0.5 + 0.5) * float(${OCT}) - 0.5;
  ivec2 i0 = ivec2(floor(p));
  vec2 f = p - floor(p);
  vec4 a = mix(sqFetch(i0), sqFetch(i0 + ivec2(1, 0)), f.x);
  vec4 b = mix(sqFetch(i0 + ivec2(0, 1)), sqFetch(i0 + ivec2(1, 1)), f.x);
  vec4 m = mix(a, b, f.y);
  // 壳内按到静止壳面的半径比例；壳外（尖角 / 火焰 / 发髻）放大到 uSqReach；头套下沿以下（脖子、身体）淡出
  float w = min(r / max(m.w, 0.3), uSqReach) * smoothstep(-1.6, -1.02, n.z);
  return m.xyz * w;
}
`;

const MARK = 'vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);';

function patchMaterial(material: Material, uniforms: SquashUniforms): void {
  const prev = material.onBeforeCompile;
  const prevKey = (material as Material & { customProgramCacheKey?: () => string }).customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    const u = material.userData.squashUniforms as SquashUniforms;
    Object.assign(shader.uniforms, u);
    if (!shader.vertexShader.includes('uniform float uSqActive;')) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_HEADER}`);
    }
    if (shader.vertexShader.includes(MARK)) {
      shader.vertexShader = shader.vertexShader.replace(MARK, `${MARK}\nif (uSqActive > 0.001) curveWorldPosition.xyz += sqDisplace(curveWorldPosition.xyz) * uSqActive;`);
    } else {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
        vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);
        if (uSqActive > 0.001) curveWorldPosition.xyz += sqDisplace(curveWorldPosition.xyz) * uSqActive;
        vec4 mvPosition = viewMatrix * curveWorldPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    }
  };
  (material as Material & { customProgramCacheKey?: () => string }).customProgramCacheKey = () => `${prevKey ? prevKey() : material.type}|squash-v1`;
  material.userData.squashUniforms = uniforms;
  material.needsUpdate = true;
}

function createUniforms(): SquashUniforms {
  return {
    uSqActive: { value: 0 }, uSqCenter: { value: new Vector3() }, uSqToLocal: { value: new Matrix3() },
    uSqMap: { value: null }, uSqReach: { value: SQUASH_PHYSICS.reach },
  };
}

// ------------------------------------------------------------------ controller

export interface SquashActor {
  root: Object3D;
  visible: boolean;
  /** 推搡用力：脖子目标的附加位移（世界）。 */
  intent: Vector3;
  /** 用力时绷紧的程度 0..1（形状更硬，把对方顶出凹坑）。 */
  firm: number;
}

interface Slot {
  root: Object3D | null;
  body: Balloon | null;
  pose: Pose;
  center: Vector3;
  vel: Vector3;
  acc: Vector3;
  prevCenter: Vector3;
  prevVel: Vector3;
  prevQ: Quaternion;
  prevScale: number;
  prevIntent: Vector3;
  prevFirm: number;
  intent: Vector3;
  firm: number;
  spin: Vector3;
  /** 刚体部分加到根节点之前的根节点变换（restore 用）。 */
  saved: { p: Vector3; q: Quaternion; ap: Vector3; aq: Quaternion } | null;
  uniforms: SquashUniforms[];
  tracked: boolean;
}

function emptySlot(): Slot {
  return {
    root: null, body: null, pose: { c: new Vector3(), q: new Quaternion(), s: 1 }, center: new Vector3(), vel: new Vector3(), acc: new Vector3(),
    prevCenter: new Vector3(), prevVel: new Vector3(), prevQ: new Quaternion(), prevScale: 1,
    prevIntent: new Vector3(), prevFirm: 0, intent: new Vector3(), firm: 0, spin: new Vector3(), saved: null, uniforms: [], tracked: false,
  };
}

const _mA = new Matrix4(), _mB = new Matrix4(), _mC = new Matrix4(), _pos = new Vector3(), _scl = new Vector3();

export class CompanionSquash {
  private readonly slots: [Slot, Slot] = [emptySlot(), emptySlot()];
  private simTime = -1;
  private lastPerf = -1;
  private readonly eye = new Vector3();
  private readonly forward = new Vector3(1, 0, 0);
  private readonly substepCenter = new Vector3();
  private readonly substepOrientation = new Quaternion();
  private readonly substepIntent = new Vector3();
  /** 诊断：最近一帧的接触粒子数、最大挤压（m）、刚体位移（m）。 */
  readonly stats = { contacts: 0, pen: 0, squash: [0, 0], shove: [0, 0], ms: 0, rigs: ['', ''] };

  /**
   * 每帧一次，在配角最终骨骼姿态（ElasticFling 弯曲之后）算完、渲染之前调用。
   * `perf` = 表演时钟；返回后两侧根节点已经带上模拟出的刚体位移，`restore()` 撤回。
   */
  update(perf: number, actors: [SquashActor | null, SquashActor | null], active: boolean, camera: Object3D | null, contact = true): void {
    const t0 = performance.now();
    if (camera) {
      camera.updateWorldMatrix(true, false);
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      this.forward.set(0, 0, -1).transformDirection(camera.matrixWorld);
    }
    const previousTime = this.lastPerf;
    const jumped = previousTime < 0 || perf < previousTime - 1e-6 || perf - previousTime > MAX_STEPS_PER_FRAME * DT + 1e-6;
    const frameDt = jumped ? 0 : perf - previousTime;
    let live = 0;
    for (let i = 0; i < 2; i++) {
      const slot = this.slots[i];
      const actor = actors[i];
      if (!actor || !actor.visible) { this.sleep(slot); slot.tracked = false; continue; }
      if (slot.root !== actor.root) {
        this.sleep(slot);
        slot.body?.texture.dispose();
        slot.root = actor.root;
        slot.body = null;
        slot.uniforms = [];
        slot.tracked = false;
      }
      if (!slot.body) {
        const shape = fitRigShape(actor.root);
        if (!shape) continue;
        slot.body = new Balloon(shape, topology ??= buildTopology());
        const a = shape.axes;
        this.stats.rigs[i] = `${shape.head.name} ${a.x.toFixed(3)}/${a.y.toFixed(3)}/${a.z.toFixed(3)} star=${shape.radii ? 1 : 0}`;
      }
      // 不在推搡窗口里也一直跟踪头骨速度：进窗口那一帧软体就带着正确的速度
      this.readPose(slot, slot.body);
      if (slot.tracked && frameDt > 1e-5) {
        const vel = _a.copy(slot.center).sub(slot.prevCenter).divideScalar(frameDt);
        slot.acc.copy(vel).sub(slot.prevVel).divideScalar(frameDt).clampLength(0, 400);
        slot.vel.copy(vel);
        _q.copy(slot.prevQ).invert().premultiply(slot.pose.q);
        if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
        const half = Math.acos(Math.min(1, _q.w)), sh = Math.sin(half);
        if (sh > 1e-6) slot.spin.set(_q.x / sh, _q.y / sh, _q.z / sh).multiplyScalar((2 * half) / frameDt); else slot.spin.set(0, 0, 0);
      } else if (!slot.tracked || jumped) {
        slot.vel.set(0, 0, 0); slot.acc.set(0, 0, 0); slot.spin.set(0, 0, 0);
      }
      slot.intent.copy(actor.intent);
      slot.firm = actor.firm;
      if (!slot.tracked || jumped) {
        slot.prevCenter.copy(slot.center);
        slot.prevQ.copy(slot.pose.q);
        slot.prevScale = slot.pose.s;
        slot.prevIntent.copy(slot.intent);
        slot.prevFirm = slot.firm;
      }
      slot.tracked = true;
      if (!active) { this.sleep(slot); continue; }
      if (!slot.body.live || jumped) {
        slot.body.reset(slot.pose);
        for (let k = 0; k < slot.body.n; k++) slot.vel.toArray(slot.body.v, k * 3);
      }
      live++;
    }
    if (jumped) this.simTime = perf - SEEK_SETTLE_STEPS * DT;
    if (!live) this.simTime = perf;
    this.lastPerf = perf;
    let steps = 0;
    const [L, R] = this.slots;
    while (live && this.simTime + DT <= perf + 1e-6 && steps < MAX_STEPS_PER_FRAME) {
      const fraction = frameDt > 0 ? Math.min(1, Math.max(0, (this.simTime + DT - previousTime) / frameDt)) : 1;
      for (const slot of this.slots) {
        if (!slot.body?.live) continue;
        this.substepCenter.lerpVectors(slot.prevCenter, slot.center, fraction);
        this.substepOrientation.slerpQuaternions(slot.prevQ, slot.pose.q, fraction);
        this.substepIntent.lerpVectors(slot.prevIntent, slot.intent, fraction);
        integrate(slot.body, {
          orientation: this.substepOrientation, scale: slot.prevScale + fraction * (slot.pose.s - slot.prevScale),
          center: this.substepCenter, vel: slot.vel, acc: slot.acc,
          spin: slot.spin, intent: this.substepIntent, firm: slot.prevFirm + fraction * (slot.firm - slot.prevFirm),
        }, DT);
      }
      let contacts = 0;
      deepest = 0;
      if (contact && L.body?.live && R.body?.live) {
        for (let pass = 0; pass < MAX_CONTACT_PASSES; pass++) {
          deepest = 0; // 只留最后一遍的残余穿入
          for (const b of [L.body, R.body]) { b.fit(b.p); b.updateToLocal(); b.updateMap(b.p); }
          contacts += collide(L.body, R.body, this.eye, this.forward);
          contacts += collide(R.body, L.body, this.eye, this.forward);
          if (deepest <= CONTACT_TOLERANCE) break;
        }
      }
      this.stats.contacts = contacts;
      this.stats.pen = +deepest.toFixed(4);
      for (const slot of this.slots) if (slot.body?.live) finish(slot.body, DT);
      this.simTime += DT;
      steps++;
    }
    for (const slot of this.slots) {
      slot.prevCenter.copy(slot.center);
      slot.prevVel.copy(slot.vel);
      slot.prevQ.copy(slot.pose.q);
      slot.prevScale = slot.pose.s;
      slot.prevIntent.copy(slot.intent);
      slot.prevFirm = slot.firm;
    }
    if (!live || !contact) { this.stats.contacts = 0; this.stats.pen = 0; }
    for (let i = 0; i < 2; i++) {
      const slot = this.slots[i];
      if (!slot.body?.live || !slot.root) continue;
      const b = slot.body;
      b.fit(b.x); b.updateToLocal(); b.updateMap(b.x); b.upload();
      this.stats.shove[i] = +b.c.distanceTo(slot.center).toFixed(3);
      let maxSq = 0;
      for (let t = 0; t < b.map.length; t += 4) {
        const x = b.map[t], y = b.map[t + 1], z = b.map[t + 2];
        maxSq = Math.max(maxSq, x * x + y * y + z * z);
      }
      this.stats.squash[i] = +Math.sqrt(maxSq).toFixed(3);
      this.applyRigid(slot, b);
      this.writeUniforms(slot, b, 1);
    }
    this.stats.ms = +(performance.now() - t0).toFixed(2);
  }

  /** 诊断：两个软体当前的粒子位置（世界坐标，扁平数组）。 */
  debugParticles(): Array<number[] | null> {
    return this.slots.map((slot) => (slot.body?.live ? Array.from(slot.body.x) : null));
  }

  /** 撤回加到根节点上的刚体位移（下一次摆姿态之前调用）；根节点已被分镜重新摆过（不是我们写的值）就不动。 */
  restore(): void {
    for (const slot of this.slots) {
      if (!slot.saved || !slot.root) continue;
      const untouched = slot.root.position.equals(slot.saved.ap) && slot.root.quaternion.equals(slot.saved.aq);
      if (!untouched) { slot.saved = null; continue; }
      slot.root.position.copy(slot.saved.p);
      slot.root.quaternion.copy(slot.saved.q);
      slot.root.updateWorldMatrix(false, true);
      slot.saved = null;
    }
  }

  clear(): void {
    this.restore();
    for (const slot of this.slots) { this.sleep(slot); slot.tracked = false; }
    this.stats.contacts = this.stats.pen = 0;
    this.stats.squash.fill(0);
    this.stats.shove.fill(0);
    this.lastPerf = -1;
    this.simTime = -1;
  }

  dispose(): void {
    this.clear();
    for (const slot of this.slots) { slot.body?.texture.dispose(); slot.body = null; slot.root = null; slot.uniforms = []; }
  }

  private sleep(slot: Slot): void {
    if (!slot.body?.live) return;
    slot.body.live = false;
    for (const u of slot.uniforms) u.uSqActive.value = 0;
  }

  private readPose(slot: Slot, body: Balloon): void {
    const head = body.shape.head;
    head.updateWorldMatrix(true, false);
    head.matrixWorld.decompose(slot.pose.c, slot.pose.q, _scl);
    slot.pose.s = (_scl.x + _scl.y + _scl.z) / 3;
    body.centerOf(slot.pose, slot.center);
  }

  /** 刚体部分（质心位移、转角）加到根节点上：根节点世界变换左乘 T(c_fit) ΔR T(−c_drive)。 */
  private applyRigid(slot: Slot, b: Balloon): void {
    const root = slot.root!;
    const saved = { p: root.position.clone(), q: root.quaternion.clone(), ap: new Vector3(), aq: new Quaternion() };
    _q2.copy(slot.pose.q).invert().premultiply(b.rot); // ΔR = rot_fit · q_drive⁻¹
    _mA.makeTranslation(-slot.center.x, -slot.center.y, -slot.center.z);
    _mB.makeRotationFromQuaternion(_q2).premultiply(_mC.makeTranslation(b.c.x, b.c.y, b.c.z)).multiply(_mA);
    root.updateWorldMatrix(true, false);
    const world = _mC.copy(root.matrixWorld).premultiply(_mB);
    if (root.parent) world.premultiply(_mA.copy(root.parent.matrixWorld).invert());
    world.decompose(_pos, _q, _scl);
    root.position.copy(_pos);
    root.quaternion.copy(_q);
    saved.ap.copy(root.position); saved.aq.copy(root.quaternion);
    slot.saved = saved;
    root.updateWorldMatrix(false, true);
  }

  private writeUniforms(slot: Slot, b: Balloon, active: number): void {
    const root = slot.root!;
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!material) continue;
        let u = material.userData.squashUniforms as SquashUniforms | undefined;
        if (!u) { u = createUniforms(); patchMaterial(material, u); }
        if (!slot.uniforms.includes(u)) slot.uniforms.push(u);
      }
    });
    for (const u of slot.uniforms) {
      u.uSqActive.value = active;
      u.uSqCenter.value.copy(b.c);
      u.uSqToLocal.value.copy(b.toLocal);
      u.uSqMap.value = b.texture;
      u.uSqReach.value = SQUASH_PHYSICS.reach;
    }
  }
}


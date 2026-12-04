import {
  AddEquation, BufferAttribute, BufferGeometry, ConstantAlphaFactor, CustomBlending, DoubleSide, Matrix3, Matrix4, Mesh, MeshBasicMaterial,
  OneMinusSrcAlphaFactor, SkinnedMesh, SrcAlphaFactor, SRGBColorSpace, TextureLoader, Vector3,
  type Bone, type Object3D, type Texture,
} from 'three';
import { applyCurvedWorld } from './curved-world';
import { refinedFaceAlpha } from './nannan-refined-face';

/**
 * 震惊脸第三版（2026-11-24：严格还原参考视频氮氮 O 型嘴震惊脸并缩小五官比例与常态笑脸协调）。
 * 第六轮（2026-11-25）：氮氮贴图改由 tools/kiro-shock-face/build-nannan-r6.py 生成——眼睛和 O 型嘴取录屏，
 * 皮肤、光泽、鼻子和清晰的眉毛取游戏笑脸，并烘进笑脸材质的卡通分层；运行时补同样的轮廓压暗。
 *
 * 贴在画面上看得见的脸网格上，按头骨局部正面正交投影生成贴花覆盖层。
 * 氮氮通过 CustomBlending 仅混合 RGB、完整保留底层 Nannan_RefinedFace_v3 写入目标 Alpha 的
 * REFINED_FACE_MARK，使 ScreenprintPipeline 保持原视频清晰质感不被网点海报化破坏。
 */
export const SHOCK_FACE_MESHES: Record<string, string[]> = {
  nannan: ['Nannan_RefinedFace_v3'],
  lulu: ['head_00001001'],
  tete: ['head_00002001'],
};

interface ShockFaceFrame {
  head: string;
  center: number[]; right: number[]; up: number[]; front: number[]; half: number;
  /** 第六轮：贴花用的正面高度场（build-nannan-r6.py；值 0 = 空，1..65535 线性映射到 min..max，单位同 center）。 */
  height?: { file: string; size: number; min: number; max: number };
}
type ShockFaceFile = Record<string, ShockFaceFrame & { image: string }>;

let data: ShockFaceFile | null = null;
const textures = new Map<string, Texture>();
const heights = new Map<string, Uint16Array>();
/** 贴图 alpha（128² 下采样），用来判断哪些三角形落在震惊脸开口里。 */
const alphas = new Map<string, { size: number; data: Uint8ClampedArray }>();
const ALPHA_SIZE = 128;

export async function preloadShockFaces(): Promise<void> {
  try {
    const response = await fetch(new URL('./assets/characters/faces/shock-v2.json', location.href).href);
    if (!response.ok) return;
    data = await response.json() as ShockFaceFile;
    const loader = new TextureLoader();
    await Promise.all(Object.entries(data).map(async ([id, entry]) => {
      if (entry.height) {
        const bin = await fetch(new URL(`./assets/characters/faces/${entry.height.file}`, location.href).href);
        if (bin.ok) {
          const grid = new Uint16Array(await bin.arrayBuffer());
          if (grid.length === entry.height.size * entry.height.size) heights.set(id, grid);
        }
      }
      const texture = await loader.loadAsync(new URL(`./assets/characters/faces/${entry.image}`, location.href).href);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      textures.set(id, texture);
      const image = texture.image as CanvasImageSource;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ALPHA_SIZE;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context) {
        context.drawImage(image, 0, 0, ALPHA_SIZE, ALPHA_SIZE);
        alphas.set(id, { size: ALPHA_SIZE, data: context.getImageData(0, 0, ALPHA_SIZE, ALPHA_SIZE).data });
      }
    }));
  } catch (error) {
    console.warn('[shock-face] preload failed', error);
  }
}

export interface ShockFaceHandle {
  readonly id: string;
  set(weight: number): void;
  /** 目标脸网格仍挂在 root 下（换模 / 换装后返回 false，调用方应 dispose 并重建）。 */
  alive(root: Object3D): boolean;
  dispose(): void;
}

export function shockFacesLoaded(): boolean { return data !== null; }

const tmp = new Vector3();
const tmpN = new Vector3();

/**
 * 第六轮（2026-11-25）：氮氮贴花网格 = 笑脸正面最前表面的高度场（窄凹陷已填平、整体前移 2 mm，见 build-nannan-r6.py），
 * 在贴花坐标系（frame.head 局部）里直接生成。以前复用 122 万顶点的笑脸网格并平滑嘴部，唇缝 / 鼻孔里的细长三角形
 * 在丝网印后变成一串黑白斑点，挂载也要约 0.8 s；高度场约 4.4 万顶点，没有这些三角形。
 */
function heightfieldGeometry(frame: ShockFaceFrame, grid: Uint16Array): BufferGeometry | null {
  const spec = frame.height;
  if (!spec) return null;
  const n = spec.size;
  const centre = new Vector3().fromArray(frame.center);
  const right = new Vector3().fromArray(frame.right).normalize();
  const up = new Vector3().fromArray(frame.up).normalize();
  const front = new Vector3().fromArray(frame.front).normalize();
  const scale = (spec.max - spec.min) / 65534;
  const depth = (q: number) => spec.min + (q - 1) * scale;
  const cell = (2 * frame.half) / n;
  const index = new Int32Array(n * n).fill(-1);
  let count = 0;
  for (let i = 0; i < n * n; i++) if (grid[i] > 0) index[i] = count++;
  if (count < 3) return null;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const at = (row: number, col: number) => (row >= 0 && col >= 0 && row < n && col < n ? grid[row * n + col] : 0);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const k = index[row * n + col];
      if (k < 0) continue;
      const u = (col + 0.5) / n, v = 1 - (row + 0.5) / n;
      const z = depth(grid[row * n + col]);
      tmp.copy(centre).addScaledVector(right, (u * 2 - 1) * frame.half).addScaledVector(up, (v * 2 - 1) * frame.half).addScaledVector(front, z);
      tmp.toArray(position, k * 3);
      uv[k * 2] = u; uv[k * 2 + 1] = v;
      // 中心差分的高度梯度（邻格空时用单边）
      const l = at(row, col - 1), r = at(row, col + 1), t = at(row - 1, col), b = at(row + 1, col);
      const dzdx = l && r ? (depth(r) - depth(l)) / (2 * cell) : r ? (depth(r) - z) / cell : l ? (z - depth(l)) / cell : 0;
      const dzdy = t && b ? (depth(t) - depth(b)) / (2 * cell) : t ? (depth(t) - z) / cell : b ? (z - depth(b)) / cell : 0;
      tmpN.copy(front).addScaledVector(right, -dzdx).addScaledVector(up, -dzdy).normalize();
      tmpN.toArray(normal, k * 3);
    }
  }
  const triangles: number[] = [];
  for (let row = 0; row < n - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const a = index[row * n + col], b = index[row * n + col + 1];
      const c = index[(row + 1) * n + col], d = index[(row + 1) * n + col + 1];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      // 沿高度差小的对角线切，鼻翼 / 下巴边缘不出锯齿折痕
      const ad = Math.abs(grid[row * n + col] - grid[(row + 1) * n + col + 1]);
      const bc = Math.abs(grid[row * n + col + 1] - grid[(row + 1) * n + col]);
      if (ad <= bc) triangles.push(a, c, d, a, d, b);
      else triangles.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 在 root 下找可见脸网格，建贴花覆盖层。数据未加载或网格不存在时返回 null（调用方可稍后重试）。 */
export function attachShockFace(root: Object3D, id: string): ShockFaceHandle | null {
  const frame = data?.[id];
  const texture = textures.get(id);
  const names = SHOCK_FACE_MESHES[id];
  if (!frame || !texture || !names) return null;
  const targets: Mesh[] = [];
  root.traverse((o) => { const m = o as Mesh; if (m.isMesh && names.includes(m.name) && !m.userData.shockFaceOverlay) targets.push(m); });
  if (!targets.length) return null;
  const centre = new Vector3().fromArray(frame.center);
  const right = new Vector3().fromArray(frame.right).normalize();
  const up = new Vector3().fromArray(frame.up).normalize();
  const front = new Vector3().fromArray(frame.front).normalize();
  const overlays: Mesh[] = [];
  // 墨线外壳（avatar-ink.ts，往外推并往镜头偏的背面壳）会在原笑脸的法令纹 / 嘴角褶皱处透出细黑线：
  // 震惊脸显示时，外壳换成去掉“开口内、头前半边”三角形的几何（共用顶点属性）。
  const hulls: Array<{ hull: Mesh; full: BufferGeometry; cut: BufferGeometry }> = [];
  const alpha = alphas.get(id);
  const isNannanPhoto = id === 'nannan';
  const material = new MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, opacity: 0, toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: isNannanPhoto ? -6 : -2,
    polygonOffsetUnits: isNannanPhoto ? -12 : -4,
    color: isNannanPhoto ? 0xffffff : 0xf2eeee,
    ...(isNannanPhoto ? {
      // RGB 标准混合；alpha 通道写成 mix(dst, 照片脸标记, src.a)（标记 = refinedFaceAlpha：丝网印场景 pass 里是
      // REFINED_FACE_MARK 0.5，其他 pass 是 1，见贴花网格的 onBeforeRender），贴花自己就是“照片脸”像素。
      // 写深度：贴花盖住的地方，丝网印的深度描边按贴花的光滑表面算，不再描底下笑脸的唇缝 / 鼻孔。
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendEquationAlpha: AddEquation,
      blendSrcAlpha: ConstantAlphaFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      depthWrite: true,
      alphaTest: 0.04,
      side: DoubleSide,
    } : {}),
  });
  applyCurvedWorld(material);
  if (isNannanPhoto) {
    // 第六轮（2026-11-25）：贴图里已烘好 refinedFaceMaterial 的肤色微调和卡通分层（与机位无关），
    // 这里只补它和机位有关的一项：轮廓边缘压暗 25 %（同一公式），让震惊脸和咧嘴笑脸的明暗一致。
    const curve = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      curve.call(material, shader, renderer);
      shader.vertexShader = 'varying float vShockFacing;\n' + shader.vertexShader.replace(
        '#include <logdepthbuf_vertex>',
        'vShockFacing = dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz));\n#include <logdepthbuf_vertex>',
      );
      shader.fragmentShader = 'varying float vShockFacing;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb *= 1. - (1. - smoothstep(.018, .095, abs(vShockFacing))) * .25;',
      );
    };
    material.customProgramCacheKey = () => 'nannan-shock-decal-rim-v1';
  }
  const grid = heights.get(id);
  if (grid) {
    // 高度场贴花：挂在贴花坐标系的那个节点（frame.head）下，单位矩阵
    let head: Object3D | null = targets[0].parent;
    while (head && head.name !== frame.head) head = head.parent;
    const geometry = head ? heightfieldGeometry(frame, grid) : null;
    if (head && geometry) {
      const overlay = new Mesh(geometry, material);
      overlay.name = `${targets[0].name}-shock-face`;
      overlay.userData.shockFaceOverlay = true;
      overlay.onBeforeRender = () => { material.blendAlpha = refinedFaceAlpha.value; };
      overlay.layers.mask = targets[0].layers.mask;
      overlay.frustumCulled = false;
      overlay.renderOrder = targets[0].renderOrder + 1;
      overlay.visible = false;
      head.add(overlay);
      overlays.push(overlay);
    }
  }
  for (const mesh of overlays.length ? [] : targets) {
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    // 每个顶点在头骨局部（绑定姿态）的位置
    const toHead = new Matrix4();
    let head: Object3D | null = null;
    if ((mesh as SkinnedMesh).isSkinnedMesh) {
      const skinned = mesh as SkinnedMesh;
      const index = skinned.skeleton.bones.findIndex((b: Bone) => b.name === frame.head);
      if (index < 0) continue;
      toHead.multiplyMatrices(skinned.skeleton.boneInverses[index], skinned.bindMatrix);
    } else {
      head = mesh.parent;
      while (head && head.name !== frame.head) head = head.parent;
      if (!head) head = mesh.parent;
      if (!head) continue;
      mesh.updateWorldMatrix(true, false);
      head.updateWorldMatrix(true, false);
      toHead.copy(head.matrixWorld).invert().multiply(mesh.matrixWorld);
    }
    const normalMatrix = new Matrix3().getNormalMatrix(toHead);
    const uv = new Float32Array(position.count * 2);
    const inside = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i++) {
      tmp.fromBufferAttribute(position, i).applyMatrix4(toHead).sub(centre);
      const u = tmp.dot(right) / frame.half * 0.5 + 0.5;
      const v = tmp.dot(up) / frame.half * 0.5 + 0.5;
      uv[i * 2] = u; uv[i * 2 + 1] = v;
      const facing = normal ? tmpN.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().dot(front) : 1;
      // 头的前半边全部覆盖（包括朝向侧面 / 里面的嘴腔、牙齿，否则原模型笑脸的牙缝会从震惊嘴里透出来）；
      // 后半边只要朝前的三角形。
      const depth = tmp.dot(front);
      const inBox = u > -0.02 && u < 1.02 && v > -0.02 && v < 1.02;
      inside[i] = inBox && (depth > 0 || facing > 0.1) ? 1 : 0;
    }
    const source = geometry.index;
    const count = source ? source.count : position.count;
    const indices: number[] = [];
    for (let i = 0; i < count; i += 3) {
      const a = source ? source.getX(i) : i, b = source ? source.getX(i + 1) : i + 1, c = source ? source.getX(i + 2) : i + 2;
      if (inside[a] && inside[b] && inside[c]) indices.push(a, b, c);
    }
    if (!indices.length) continue;
    if (alpha) {
      const covered = new Uint8Array(position.count);
      for (let i = 0; i < position.count; i++) {
        if (!inside[i]) continue;
        const x = Math.min(alpha.size - 1, Math.max(0, Math.floor(uv[i * 2] * alpha.size)));
        const y = Math.min(alpha.size - 1, Math.max(0, Math.floor((1 - uv[i * 2 + 1]) * alpha.size)));
        tmp.fromBufferAttribute(position, i).applyMatrix4(toHead).sub(centre);
        covered[i] = alpha.data[(y * alpha.size + x) * 4 + 3] > 96 && tmp.dot(front) > 0 ? 1 : 0;
      }
      for (const sibling of mesh.parent?.children ?? []) {
        const hull = sibling as Mesh;
        if (!hull.isMesh || hull.name !== `${mesh.name}-avatar-ink` || hull.geometry !== geometry) continue;
        const kept: number[] = [];
        for (let i = 0; i < count; i += 3) {
          const a = source ? source.getX(i) : i, b = source ? source.getX(i + 1) : i + 1, c = source ? source.getX(i + 2) : i + 2;
          if (!(covered[a] && covered[b] && covered[c])) kept.push(a, b, c);
        }
        const cut = new BufferGeometry();
        for (const [name, attribute] of Object.entries(geometry.attributes)) cut.setAttribute(name, attribute);
        cut.morphAttributes = geometry.morphAttributes;
        cut.setIndex(kept);
        hulls.push({ hull, full: geometry, cut });
      }
    }
    const overlayGeometry = new BufferGeometry();
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
      const attribute = geometry.getAttribute(name);
      if (!attribute) continue;
      if (isNannanPhoto && name === 'position') {
        // Build a silky-smooth front envelope over Nannan's sculpted smiling mouth & nostril cavities:
        // 1) Keep forehead & outer rim tightly seated (+2.2mm) so the blue hair bangs & hood occlude cleanly with ZERO bleed.
        // 2) Run 10 passes of neighbor Laplacian smoothing ONLY on the interior head-front depth `z_f` (monotonically clamped
        //    >= orig_z_f + baseLift), filling in the concave smiling lip-fold & nostril overhangs like smooth putty so ZERO
        //    folded UV triangles or dark mouth/nostril creases ever appear on the O-mouth shocked face!
        const invHead = toHead.clone().invert();
        const frontLocal = front.clone().transformDirection(invHead).normalize();
        const nVerts = attribute.count;
        const zf = new Float32Array(nVerts);
        const origZf = new Float32Array(nVerts);
        const canSmooth = new Uint8Array(nVerts);
        const p = new Vector3();
        for (let i = 0; i < nVerts; i++) {
          if (!inside[i]) continue;
          p.fromBufferAttribute(attribute, i).applyMatrix4(toHead).sub(centre);
          const d = p.dot(front);
          origZf[i] = d;
          const uCoord = uv[i * 2], vCoord = uv[i * 2 + 1];
          // Keep forehead (v > 0.64 under blue bangs) & outer face rim pinned tight; smooth nose/mouth center freely!
          const inCore = uCoord > 0.16 && uCoord < 0.84 && vCoord > 0.12 && vCoord < 0.64;
          canSmooth[i] = inCore ? 1 : 0;
          zf[i] = d + (inCore ? 0.0038 : 0.0022);
        }
        // Build vertex adjacency from the overlay triangle indices
        const adj: number[][] = Array.from({ length: nVerts }, () => []);
        for (let i = 0; i < indices.length; i += 3) {
          const a = indices[i], b = indices[i + 1], c = indices[i + 2];
          adj[a].push(b, c);
          adj[b].push(a, c);
          adj[c].push(a, b);
        }
        const nextZf = new Float32Array(zf);
        for (let pass = 0; pass < 14; pass++) {
          for (let i = 0; i < nVerts; i++) {
            if (!canSmooth[i]) continue;
            const nbrs = adj[i];
            if (!nbrs.length) continue;
            let sum = 0;
            for (let k = 0; k < nbrs.length; k++) sum += zf[nbrs[k]];
            const avg = sum / nbrs.length;
            // Monotonic envelope: smooth concave nostril/lip dips forward without ever sinking below orig face!
            nextZf[i] = Math.max(origZf[i] + 0.0035, zf[i] * 0.35 + avg * 0.65);
          }
          zf.set(nextZf);
        }
        const lifted = new Float32Array(nVerts * 3);
        for (let i = 0; i < nVerts; i++) {
          p.fromBufferAttribute(attribute, i);
          if (inside[i]) {
            const deltaFront = Math.min(0.018, Math.max(0.0022, zf[i] - origZf[i]));
            p.addScaledVector(frontLocal, deltaFront);
          }
          lifted[i * 3] = p.x; lifted[i * 3 + 1] = p.y; lifted[i * 3 + 2] = p.z;
        }
        overlayGeometry.setAttribute('position', new BufferAttribute(lifted, 3));
      } else {
        overlayGeometry.setAttribute(name, attribute);
      }
    }
    overlayGeometry.setAttribute('uv', new BufferAttribute(uv, 2));
    overlayGeometry.setIndex(indices);
    let overlay: Mesh;
    if ((mesh as SkinnedMesh).isSkinnedMesh) {
      const skinned = mesh as SkinnedMesh;
      const s = new SkinnedMesh(overlayGeometry, material);
      s.bind(skinned.skeleton, skinned.bindMatrix);
      s.bindMode = skinned.bindMode;
      overlay = s;
    } else {
      overlay = new Mesh(overlayGeometry, material);
    }
    overlay.name = `${mesh.name}-shock-face`;
    overlay.userData.shockFaceOverlay = true;
    if (isNannanPhoto) overlay.onBeforeRender = () => { material.blendAlpha = refinedFaceAlpha.value; };
    overlay.position.copy(mesh.position); overlay.quaternion.copy(mesh.quaternion); overlay.scale.copy(mesh.scale);
    overlay.layers.mask = mesh.layers.mask;
    overlay.frustumCulled = false;
    overlay.renderOrder = mesh.renderOrder + 1;
    overlay.visible = false;
    mesh.parent?.add(overlay);
    overlays.push(overlay);
  }
  if (!overlays.length) { material.dispose(); return null; }
  const isUnder = (o: Object3D, root: Object3D): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (p === root) return true; return false; };
  return {
    id,
    alive(root: Object3D): boolean { return overlays.every((o) => isUnder(o, root)); },
    set(weight: number): void {
      const w = Math.max(0, Math.min(1, weight));
      // 卡通式“一下子变脸”：前 30 % 就到 85 % 不透明，避免长时间半透明的重影。
      const shown = w <= 0.01 ? 0 : Math.min(1, 0.25 + w * 2);
      material.opacity = shown;
      root.userData.shockFaceWeight = shown; // screenprint.ts：震惊脸显示时脸上不描深度线
      for (const o of overlays) o.visible = shown > 0;
      for (const h of hulls) h.hull.geometry = shown > 0 ? h.cut : h.full;
    },
    dispose(): void {
      root.userData.shockFaceWeight = 0;
      for (const h of hulls) { h.hull.geometry = h.full; h.cut.setIndex(null); }
      for (const o of overlays) { o.removeFromParent(); o.geometry.dispose(); }
      material.dispose();
    },
  };
}

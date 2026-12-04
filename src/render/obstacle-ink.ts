import {
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { applyCurvedWorld } from './curved-world';

const smoothGeometryCache = new WeakMap<BufferGeometry, BufferGeometry>();
const outlineMaterialCache = new Map<number, MeshBasicMaterial>();

/**
 * 为硬边建模按顶点空间坐标合并法线，生成无转角裂缝的顺滑描边几何体（每个模板几何体仅算一次并缓存）。
 */
function getSmoothOutlineGeometry(source: BufferGeometry): BufferGeometry | null {
  const cached = smoothGeometryCache.get(source);
  if (cached) return cached;
  const pos = source.getAttribute('position');
  const norm = source.getAttribute('normal');
  if (!pos || !norm || pos.count === 0) return null;

  const accum = new Map<string, [number, number, number]>();
  const keys = new Array<string>(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`;
    keys[i] = key;
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    const entry = accum.get(key);
    if (entry) {
      entry[0] += nx;
      entry[1] += ny;
      entry[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }

  const outNormals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const entry = accum.get(keys[i])!;
    const len = Math.hypot(entry[0], entry[1], entry[2]);
    if (len > 1e-5) {
      outNormals[i * 3] = entry[0] / len;
      outNormals[i * 3 + 1] = entry[1] / len;
      outNormals[i * 3 + 2] = entry[2] / len;
    } else {
      outNormals[i * 3] = norm.getX(i);
      outNormals[i * 3 + 1] = norm.getY(i);
      outNormals[i * 3 + 2] = norm.getZ(i);
    }
  }

  const clone = new BufferGeometry();
  clone.setAttribute('position', pos);
  clone.setAttribute('normal', new Float32BufferAttribute(outNormals, 3));
  const index = source.getIndex();
  if (index) clone.setIndex(index);
  clone.boundingBox = source.boundingBox ? source.boundingBox.clone() : null;
  clone.boundingSphere = source.boundingSphere ? source.boundingSphere.clone() : null;
  smoothGeometryCache.set(source, clone);
  return clone;
}

function getOutlineMaterial(worldWidth: number): MeshBasicMaterial {
  const key = Math.round(worldWidth * 10000);
  const existing = outlineMaterialCache.get(key);
  if (existing) return existing;

  const material = new MeshBasicMaterial({
    name: 'obstacle-ink',
    color: 0x111018,
    side: BackSide,
    fog: false,
    toneMapped: false,
  });
  applyCurvedWorld(material);
  const curve = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    curve.call(material, shader, renderer);
    shader.uniforms.uObsInkWidth = { value: worldWidth };
    shader.vertexShader = 'uniform float uObsInkWidth;\n' + shader.vertexShader
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
          #include <begin_vertex>
          // 将世界描边宽度换算回局部空间，保证不同缩放倍率模型描边粗细一致
          vec3 obsScale = vec3(
            max(0.0001, length(modelMatrix[0].xyz)),
            max(0.0001, length(modelMatrix[1].xyz)),
            max(0.0001, length(modelMatrix[2].xyz))
          );
          vec4 obsCenterMv = modelViewMatrix * vec4(transformed, 1.0);
          float obsDist = max(1.0, -obsCenterMv.z);
          float obsDistScale = clamp(obsDist * 0.085, 0.72, 1.55);
          vec3 obsNormal = normalize(normal);
          transformed += (obsNormal / obsScale) * (uObsInkWidth * obsDistScale);
        `,
      )
      .replace(
        '#include <logdepthbuf_vertex>',
        /* glsl */ `
          // 轻微向远端推深，避免平面接缝与原模型发生深度闪烁
          float obsInkBias = 0.006 + uObsInkWidth * 0.45;
          vec4 obsInkDepth = projectionMatrix * vec4(mvPosition.xyz - vec3(0.0, 0.0, obsInkBias), 1.0);
          gl_Position.z = obsInkDepth.z * gl_Position.w / obsInkDepth.w;
          #include <logdepthbuf_vertex>
        `,
      );
  };
  material.customProgramCacheKey = () => `obstacle-ink-v1-${key}`;
  outlineMaterialCache.set(key, material);
  return material;
}

const SKIP_NAME = /shadow|glow|fx|glass|ink|outline|proxy|beam|flare|spark|dust|smoke/i;

/**
 * 为障碍物或场景道具的所有不透明网格挂载 CurvedWorld 兼容的黑色漫画描边壳。
 */
export function attachObstacleOutlines(root: Object3D, worldWidth = 0.022): void {
  const sources: Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || !obj.visible) return;
    if (obj.userData.obstacleInk || obj.userData.avatarInk) return;
    if (SKIP_NAME.test(obj.name)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const opaque = mats.some((m) => m && !m.transparent && m.depthWrite !== false && !SKIP_NAME.test(m.name || ''));
    if (!opaque) return;
    sources.push(obj);
  });

  if (sources.length === 0) return;
  const mat = getOutlineMaterial(worldWidth);
  const tmpScale = new Vector3();

  for (const mesh of sources) {
    if (!mesh.parent) continue;
    if (mesh.children.some((c) => c.userData.obstacleInk)) continue;
    const smoothGeo = getSmoothOutlineGeometry(mesh.geometry);
    if (!smoothGeo) continue;
    mesh.getWorldScale(tmpScale);
    if (Math.min(Math.abs(tmpScale.x), Math.abs(tmpScale.y), Math.abs(tmpScale.z)) < 1e-5) continue;

    const hull = new Mesh(smoothGeo, mat);
    hull.name = `${mesh.name || 'mesh'}-obstacle-ink`;
    hull.userData.obstacleInk = true;
    hull.frustumCulled = false;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.renderOrder = -1;
    // 作为原网格子节点挂载，自动继承宝箱/保险箱/坍塌箱的逐帧位移、旋转与缩放动画！
    mesh.add(hull);
  }
}

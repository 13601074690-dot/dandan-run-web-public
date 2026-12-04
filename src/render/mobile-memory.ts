import {
  ImageBitmapLoader,
  TextureLoader,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

/**
 * iOS Safari / 移动端显存与解码防爆护栏（PC 端 0 改动、0 开销）。
 *
 * 实测 iPhone 15 Pro Max 在主菜单首帧闪退（WebKit Jetsam 杀进程）的根因：
 * 1. 场景里同时存在 1 张 4096²（85 MB GPU + 64 MB CPU）和 37 张 2048²（每张 21.3 MB GPU + 16 MB CPU）贴图，
 *    在 Apple Silicon 统一内存上首帧上传直接冲破 ~1.3 GB WebContent 硬上限。
 * 2. GLTFLoader 使用 ImageBitmapLoader 并发解码，每张 2K/4K 位图都会常驻 IOSurface 原图。
 *
 * 本模块在移动端提供两道防线：
 * - Layer 1：拦截 ImageBitmapLoader / TextureLoader，每张图解码完成瞬间若超出 maxDim（默认 1024px），
 *   立刻在复用的离屏 canvas 缩放并立即调用 oldBitmap.close() 释放 16~64 MB 原生内存。
 * - Layer 2：按材质贴图通道二次限流：normal/roughness/metalness/ao/bump/emissive 等数据贴图限 512px
 *   （比 2048² 省 16 倍显存，手机小屏画质无感知），远景建筑/背景贴图也可指定限 512px。
 */

const MOBILE_DECODE_MAX_DIM = 1024;
const MOBILE_DATA_MAP_MAX_DIM = 512;

const DATA_MAP_KEYS = [
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'bumpMap',
  'emissiveMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'sheenRoughnessMap',
  'sheenColorMap',
] as const;

let installed = false;
const processedTextures = new WeakMap<Texture, number>();

function scaledDimensions(w: number, h: number, maxDim: number): { w: number; h: number } | null {
  if (w <= maxDim && h <= maxDim) return null;
  const scale = maxDim / Math.max(w, h);
  return {
    w: Math.max(1, Math.round(w * scale)),
    h: Math.max(1, Math.round(h * scale)),
  };
}

function makeSmallCanvas(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
  }
  return canvas;
}

function downscaleImageBitmap(bitmap: ImageBitmap, maxDim: number): Promise<ImageBitmap | HTMLCanvasElement> {
  const target = scaledDimensions(bitmap.width, bitmap.height, maxDim);
  if (!target) return Promise.resolve(bitmap);
  if (typeof document === 'undefined') return Promise.resolve(bitmap);
  const canvas = makeSmallCanvas(bitmap, target.w, target.h);
  // 立刻释放 16~64 MB 原生 IOSurface，绝不等 GC
  try { bitmap.close(); } catch { /* ignore */ }
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(canvas).then(
      (resized) => {
        canvas.width = 0;
        canvas.height = 0;
        return resized;
      },
      () => canvas,
    );
  }
  return Promise.resolve(canvas);
}

function downscaleTextureInPlace(texture: Texture, maxDim: number): void {
  const prevCap = processedTextures.get(texture);
  if (prevCap !== undefined && prevCap <= maxDim) return;
  const image = texture.image as (ImageBitmap | HTMLImageElement | HTMLCanvasElement | undefined);
  if (!image) return;
  const w = (image as HTMLImageElement).naturalWidth || (image as ImageBitmap).width || 0;
  const h = (image as HTMLImageElement).naturalHeight || (image as ImageBitmap).height || 0;
  const target = scaledDimensions(w, h, maxDim);
  if (!target) {
    processedTextures.set(texture, maxDim);
    return;
  }
  const small = makeSmallCanvas(image as CanvasImageSource, target.w, target.h);
  texture.image = small;
  texture.needsUpdate = true;
  processedTextures.set(texture, maxDim);
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    try { image.close(); } catch { /* ignore */ }
  }
}

/**
 * 在 bootGame() 最开头调用（早于所有 GLTFLoader / TextureLoader）。
 * PC 端完全不安装任何钩子。
 */
export function installMobileTextureBudget(): void {
  if (installed || !detectMobileGpuDevice()) return;
  installed = true;

  const origBitmapLoad = ImageBitmapLoader.prototype.load;
  ImageBitmapLoader.prototype.load = function patchedBitmapLoad(
    this: ImageBitmapLoader,
    url: string,
    onLoad?: (data: ImageBitmap) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (err: unknown) => void,
  ) {
    const wrappedOnLoad = onLoad
      ? (bitmap: ImageBitmap) => {
          if (bitmap && typeof bitmap.width === 'number' && Math.max(bitmap.width, bitmap.height) > MOBILE_DECODE_MAX_DIM) {
            void downscaleImageBitmap(bitmap, MOBILE_DECODE_MAX_DIM).then(
              (resized) => onLoad(resized as ImageBitmap),
              () => onLoad(bitmap),
            );
          } else {
            onLoad(bitmap);
          }
        }
      : undefined;
    return origBitmapLoad.call(this, url, wrappedOnLoad, onProgress, onError);
  };

  const origTextureLoad = TextureLoader.prototype.load;
  TextureLoader.prototype.load = function patchedTextureLoad(
    this: TextureLoader,
    url: string,
    onLoad?: (data: Texture<HTMLImageElement>) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (err: unknown) => void,
  ) {
    return origTextureLoad.call(
      this,
      url,
      (tex: Texture<HTMLImageElement>) => {
        downscaleTextureInPlace(tex, MOBILE_DECODE_MAX_DIM);
        onLoad?.(tex);
      },
      onProgress,
      onError,
    );
  };
}

/**
 * 对场景或模型根节点的材质执行移动端二次贴图限流（法线/粗糙度等数据贴图压到 512px，
 * 可选将背景建筑/道具的漫反射 map 也压到 512px）。PC 端直接空返回。
 */
export function capMobileObjectTextures(
  root: Object3D | null | undefined,
  options?: { colorMax?: number; dataMax?: number },
): void {
  if (!root || !detectMobileGpuDevice()) return;
  const colorMax = options?.colorMax ?? MOBILE_DECODE_MAX_DIM;
  const dataMax = options?.dataMax ?? MOBILE_DATA_MAP_MAX_DIM;

  root.traverse((obj) => {
    const matOrList = (obj as { material?: Material | Material[] }).material;
    if (!matOrList) return;
    const mats = Array.isArray(matOrList) ? matOrList : [matOrList];
    for (const mat of mats) {
      if (!mat) continue;
      const rec = mat as unknown as Record<string, unknown>;
      // 移动端关闭所有材质的 transmission（如 nannan-dewar.glb 里的玻璃罐），
      // 彻底消除 Three.js 4× MSAA HalfFloat transmissionRenderTarget（省 ~25MB 显存 + 消除整场景二次重绘！）
      if (typeof rec.transmission === 'number' && rec.transmission > 0) {
        rec.transmission = 0;
        mat.transparent = true;
        if (mat.opacity > 0.78) mat.opacity = 0.72;
        mat.needsUpdate = true;
      }
      const colorTex = rec.map;
      if (colorTex && (colorTex as Texture).isTexture) {
        downscaleTextureInPlace(colorTex as Texture, colorMax);
      }
      const shadeTex = rec.shadeMultiplyTexture;
      if (shadeTex && (shadeTex as Texture).isTexture) {
        downscaleTextureInPlace(shadeTex as Texture, colorMax);
      }
      for (const key of DATA_MAP_KEYS) {
        const dataTex = rec[key];
        if (dataTex && (dataTex as Texture).isTexture) {
          downscaleTextureInPlace(dataTex as Texture, dataMax);
        }
      }
    }
  });
}

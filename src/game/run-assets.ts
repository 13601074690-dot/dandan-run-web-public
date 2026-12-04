import { detectMobileGpuDevice } from '../config/space-city-lighting';
import { prepareOriginalCollapseCollision } from './collapse-physics';
import { preloadOpeningCharacterClips } from '../render/character-assets';
import { preloadHazardArt } from '../render/loot-art';
import { preloadOriginalObstacleAssets } from '../render/native-obstacles';
import { preloadImportedObstacleAssets } from '../render/props';
import { preloadOriginalCollapseBakes } from '../render/native-collapse-bakes';
import { preloadTreasureBox } from '../render/treasure-box';
import { preloadSafeObstacles } from '../render/safe-obstacle';
import { preloadDemulanChariot } from '../render/demulan-chariot';
import { preloadForkliftObstacle } from '../render/forklift';
import { preloadSafeCollectibles } from '../render/safe-collectible-visuals';
import { preloadJifeng } from '../render/jifeng-asset';
import { preloadJifengOpeningFace } from '../render/jifeng-opening-face';
import { preloadOpeningLuna } from '../render/opening-luna';
import { preloadIntroCards } from '../render/intro-cards';
import { preloadRunnerReactions } from '../render/runner-reaction';
import { preloadShockFaces } from '../render/shock-face-decal';

let loaded = false;
let pending: Promise<void> | null = null;

export function isRunAssetsLoaded(): boolean {
  return loaded;
}

/**
 * 跑局专属资源按需懒加载（点击“开跑”后才触发，避免主菜单首屏在 iOS Safari / 移动端触发 Jetsam 闪退）：
 * - 移动端按 4 个小批次串行解码，给 WebKit 留出临时 ArrayBuffer / ImageBitmap 回收窗口，彻底压低峰值内存；
 * - 桌面端并行加载以缩短首局等待时间；加载完成后结果全局缓存，后续开局 0ms 秒进。
 */
export function ensureRunAssetsLoaded(
  onProgress?: (ratio: number, label: string) => void,
): Promise<void> {
  if (loaded) return Promise.resolve();
  if (pending) return pending;

  const mobile = detectMobileGpuDevice();
  pending = (async () => {
    const report = (ratio: number, label: string) => onProgress?.(ratio, label);

    if (mobile) {
      report(0.08, '正在装载追击者与过场动画…');
      await Promise.all([preloadOpeningCharacterClips(), preloadJifeng(), preloadJifengOpeningFace()]);
      report(0.28, '正在装载走廊障碍模型…');
      await Promise.all([preloadOriginalObstacleAssets(), preloadImportedObstacleAssets()]);
      report(0.55, '正在装载战车、宝箱与保险箱…');
      await Promise.all([
        preloadOriginalCollapseBakes(),
        preloadTreasureBox(),
        preloadSafeObstacles(),
        preloadDemulanChariot(),
        preloadForkliftObstacle(),
      ]);
      prepareOriginalCollapseCollision();
      report(0.78, '正在装载收集品与道具特效…');
      await Promise.all([
        preloadSafeCollectibles(),
        preloadOpeningLuna(),
        preloadIntroCards(),
        preloadRunnerReactions(),
        preloadShockFaces(),
        preloadHazardArt(),
      ]);
      report(0.95, '跑局资源装载完成…');
    } else {
      report(0.15, '正在装载跑道障碍与追击者…');
      await Promise.all([
        preloadOpeningCharacterClips(),
        preloadOriginalObstacleAssets((cur, total) => {
          if (total > 0) report(0.15 + (cur / total) * 0.65, '正在装载跑道障碍与追击者…');
        }),
        preloadImportedObstacleAssets(),
        preloadOriginalCollapseBakes(),
        preloadTreasureBox(),
        preloadSafeObstacles(),
        preloadDemulanChariot(),
        preloadForkliftObstacle(),
        preloadSafeCollectibles(),
        preloadJifeng(),
        preloadJifengOpeningFace(),
        preloadOpeningLuna(),
        preloadIntroCards(),
        preloadRunnerReactions(),
        preloadShockFaces(),
        preloadHazardArt(),
      ]);
      prepareOriginalCollapseCollision();
      report(0.95, '跑局资源装载完成…');
    }

    loaded = true;
  })().catch((err) => {
    pending = null;
    throw err;
  });

  return pending;
}

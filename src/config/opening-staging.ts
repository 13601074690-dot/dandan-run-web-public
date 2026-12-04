import { OPENING_PANIC, panicPerformanceTime } from './opening-panic';

const beats = OPENING_PANIC.beats;
/**
 * 2026-11-12 v5：特写停留与极快拉远已直接烘焙进表演时钟（`tools/kiro-panic-author.mjs`），
 * 不再需要 11-04 那层“插入 0.7 s 停留”的时间重映射。保留接口，全部为恒等映射。
 */
export const TAKE_STAGING = {
  pushStart: beats.crash,
  pushEnd: beats.crashEnd,
  holdSeconds: beats.pull - beats.crashEnd,
  /** 两侧角色甩入（= 拉远开始）。 */
  revealAt: beats.pull,
  /** 极快的小幅拉远（用户）：0.12 s。 */
  recoilStart: beats.pull,
  // 第五轮：拉远更远、更久（0.4 s），两侧在拉远一半时扒进画框。
  recoilEnd: beats.pull + 0.4,
  addedSeconds: 0,
} as const;

export function stagingAuthoredRealTime(real: number): number {
  return real;
}

export function stagingPerformanceTime(real: number): number {
  return panicPerformanceTime(real);
}

/** 选定角色的 take 已按新拍点烘焙，直接使用表演时钟。 */
export function heroTakeTime(scene: number): number {
  return scene;
}

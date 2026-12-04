/**
 * 分镜一（2026-11-12 用户第三轮）：露娜侧身站在 H4 白房间里，指挥疾风跃出。
 *
 * 第三轮反馈：整体又慢了。手臂最高点少停 0.5–0.7 s；镜头迅速拉开时立刻进风格化、立刻弹出字；
 * 风格化时间略长一点，慢动作保留——用现在的海报风格渲染，但不定格，一直慢放；再漫画框斜切到分镜二。
 *
 * 真实时间 t（黑场结束 = 0，秒）：
 * - 0 → restHold：手的近景先停一拍（交代）；restHold → sweepAntic：预备（手往回、往下收一点）；
 * - sweepAntic → sweepApex：手臂在身体前方画半圆，最高点前减速，镜头跟着手一起刹住；
 * - sweepApex → pointAt：最高点只憋一小拍；
 * - pointAt → pointEnd：手臂劈直指向总裁厅（带过冲）；lookAt → lookEnd：头随后甩过去，身体朝向不变；
 * - pullAt → pullEnd：极速拉远（动态模糊）到 H4 金色门框左下角的低机位，疾风已经起跳；
 * - styleAt（拉远刹车的最后几帧）：冲击帧 + 海报风格 + 慢放同时开始，登场卡紧跟着砸入；
 *   之后一直 ×slowRate 慢放（不定格），镜头慢推疾风；
 * - slideAt 前 borderIn：画面长出漫画格纸边；slideAt：漫画框斜切进分镜二。
 *
 * 场景时间 τ（疾风、露娜的二级动作都按 τ 播放）= ∫ rate(t) dt。
 */
export const SHOT1_BEATS = {
  restHold: 0.2,
  sweepAntic: 0.42,
  sweepApex: 1.0,
  /** 手臂劈直（带过冲）与转头。 */
  pointAt: 1.1,
  pointEnd: 1.26,
  lookAt: 1.16,
  lookEnd: 1.4,
  pullAt: 1.16,
  pullEnd: 1.52,
  /** 冲击帧 + 海报风格；`styleIn` 内从冲击帧（负片）过渡到海报画风。 */
  styleAt: 1.46,
  styleIn: 0.14,
  /**
   * The hit drops the rate from 1 to `slowRate` over `slowRampIn` (疾风 still
   * whips through the first frames) and it stays there: a live slow motion,
   * never a freeze.
   */
  slowAt: 1.46,
  slowRampIn: 0.1,
  slowRate: 0.06,
  /** 登场卡入场（真实时间）：疾风紧跟冲击帧，露娜晚一拍。 */
  cardJifeng: 1.48,
  cardLuna: 1.64,
  /** 漫画格纸边在切换前长出的时长。 */
  borderIn: 0.1,
  slideAt: 2.6,
  /** 漫画框斜切转场时长（真实秒；分镜二已经在播放）。 */
  slideSeconds: 0.36,
} as const;

/** 登场卡不提前退场：一直留到斜切，被抓进漫画格。 */
export const SHOT1_CARD_EXIT = Infinity;

function rate(t: number): number {
  const b = SHOT1_BEATS;
  if (t < b.slowAt) return 1;
  if (t < b.slowAt + b.slowRampIn) {
    const u = (t - b.slowAt) / b.slowRampIn;
    return b.slowRate + (1 - b.slowRate) * (1 - u) * (1 - u);
  }
  return b.slowRate;
}

const STEP = 1 / 480;
const TABLE: number[] = [0];
for (let i = 1; i * STEP <= SHOT1_BEATS.slideAt + 1; i += 1) {
  const t = (i - 0.5) * STEP;
  TABLE.push(TABLE[i - 1] + rate(t) * STEP);
}

/** Scene time τ at real shot-1 time t (monotonic; identity before the slow motion, ×slowRate after it). */
export function shot1SceneTime(t: number): number {
  if (t <= 0) return t;
  const at = t / STEP;
  const i = Math.floor(at);
  if (i + 1 >= TABLE.length) return TABLE[TABLE.length - 1] + (t - (TABLE.length - 1) * STEP) * SHOT1_BEATS.slowRate;
  return TABLE[i] + (TABLE[i + 1] - TABLE[i]) * (at - i);
}

/** Current playback rate (1 = real time). */
export function shot1Rate(t: number): number {
  return rate(t);
}

import type { ColliderBox } from '../game/model';

/**
 * 叉车抬升机器障碍参数（替换原浮空下滑障碍 highFrame）：
 * - 横置占用两条相邻跑道（lanes 0+1 居中于 x = -1.1，或 lanes 1+2 居中于 x = +1.1）。
 * - 跑局中距离角色固定距离（triggerAhead）时触发 Blender 导出的抬升动画 ForkliftLiftUp。
 * - 前半部分货叉带蓝色木箱向上抬升 1.55m（底边抬至 ~1.68m），玩家可下滑钻过；
 *   后半部分履带车身高度 1.60m，玩家可直接单跳越过。
 */
export const FORKLIFT = {
  /** 距离角色多少米时触发抬升动画（固定距离触发）。 */
  triggerAhead: 34,
  /** Blender 动画第一帧时间戳（1 / 30 s）。 */
  clipStartTime: 1 / 30,
  /** 抬升动画有效时长（25 帧 / 30 fps）。 */
  liftDuration: 25 / 30,
  /** 满行程抬升高度（米），与 ForkliftLiftUp 终帧完全一致。 */
  liftTravel: 1.55,
  /** 叉车横置时的轻微偏转角（弧度，约 4°–7.5°）。 */
  minYawOffset: 0.07,
  maxYawOffset: 0.13,
  /** 横置时的轻微视觉横向偏移（米）。 */
  maxLateralOffset: 0.10,
} as const;

/** 与 Blender 关键帧 (1:0, 4:0.06, 12:0.78, 20:1.48, 23:1.58, 26:1.55) 对齐的抬升曲线。 */
const LIFT_KEYS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.0],
  [3 / 30, 0.06],
  [11 / 30, 0.78],
  [19 / 30, 1.48],
  [22 / 30, 1.58],
  [25 / 30, 1.55],
];

export function sampleForkliftLiftHeight(elapsed: number): number {
  if (elapsed <= 0) return 0;
  const last = LIFT_KEYS[LIFT_KEYS.length - 1];
  if (elapsed >= last[0]) return last[1];
  for (let i = 0; i < LIFT_KEYS.length - 1; i++) {
    const [t0, y0] = LIFT_KEYS[i];
    const [t1, y1] = LIFT_KEYS[i + 1];
    if (elapsed <= t1) {
      const u = (elapsed - t0) / Math.max(1e-5, t1 - t0);
      const s = u * u * (3 - 2 * u);
      return y0 + (y1 - y0) * s;
    }
  }
  return last[1];
}

/**
 * 叉车三段碰撞体（障碍局部坐标，x=0 为所占两道中点）：
 * - facing = +1：车头/货叉朝 +X（+1.10 道钻过，-1.10 道跳过）
 * - facing = -1：车头/货叉朝 -X（-1.10 道钻过，+1.10 道跳过）
 */
export function forkliftBoxes(facing: 1 | -1, liftHeight: number): ColliderBox[] {
  const liftedBottom = Math.max(0.05, 0.10 + liftHeight);
  const liftedTop = 2.13 + liftHeight;
  const liftedHy = (liftedTop - liftedBottom) * 0.5;
  return [
    // 后半段履带车身：顶高 1.60m，单跳（峰值 ~2.60m）可轻松越过
    { x: -1.15 * facing, y: 0.80, z: 0, hx: 1.00, hy: 0.80, hz: 1.18 },
    // 中央竖向门架立柱：位于两道分界线附近
    { x: 0.10 * facing, y: 1.60, z: 0, hx: 0.14, hy: 1.60, hz: 0.48 },
    // 前半段货叉 + 蓝色木箱：抬起后底边 1.65m（下滑高度 1.30m 顺畅钻过，站立 2.00m 会撞）
    { x: 1.10 * facing, y: liftedBottom + liftedHy, z: 0, hx: 0.85, hy: liftedHy, hz: 0.88 },
  ];
}

import type { ColliderBox } from '../game/model';

/**
 * 德穆兰战车动态障碍配置（单跑道相向移动 + 空降合体弹性回弹 + 撞击 4s 晕眩）。
 * 尺寸与 GLB（public/assets/obstacles/demulan-chariot.glb，已整体缩小 15%）严格对齐：
 * 宽 1.23m、长 2.06m、合体总高 2.15m（仅战车高 1.40m），碰撞盒全高 3.2m（仅可左右变道躲避）。
 */
export const DEMULAN_CHARIOT = {
  /** 解锁距离（m），与热身段结束后首批高阶障碍同步。 */
  unlockDistance: 80,
  /** 随机池权重（中等偏稀有）。 */
  weight: 0.68,
  /** 两辆战车之间的最小生成间隔（m）。 */
  cooldownDistance: 68,
  /** 同屏最多同时存在的战车数量。 */
  maxActive: 1,
  /** 战车开始启动向角色迎面驶来的距离阈值（m）。 */
  activateAhead: 76,
  /** 车尾甲板亮起红圈落点提示的距离阈值（m）。 */
  dropWarningAhead: 54,
  /** 德穆兰开始从正上方高空急速坠落的距离阈值（m）。 */
  dropTriggerAhead: 46,
  /** 德穆兰空降起始高度（相对后甲板落点的局部 +Y，m）。 */
  dropHeight: 4.8,
  /** 德穆兰垂直坠落耗时（s）。 */
  dropDuration: 0.40,
  /** 德穆兰砸车后，战车弹性后坠回弹动画总时长（s）。 */
  bounceDuration: 0.88,
  /** 战车相向移动基础速度倍率（相对角色当前 baseSpeed，15→22 m/s 即 6.75→9.9 m/s）。 */
  speedRatio: 0.45,
  /** 德穆兰落位后的冲锋加速倍率。 */
  chargeMultiplier: 1.25,
  /** 落位后平滑提速到冲锋速度的过渡时长（s）。 */
  chargeRampSeconds: 0.18,
  /** 生成时向来车方向预留的同道净空跑道长度（m），确保路径上无静态障碍重叠。 */
  runwayLength: 30,
  /** GLB 中 6 个车轮缩放后的物理半径（m），用于精确滚动角速度。 */
  wheelRadius: 0.304,
  /** 撞击角色触发的晕眩时长（s）。 */
  stunSeconds: 4,
  /** 战车前方地面红色警示条长度（m）。 */
  warningTrackLength: 16,
  /** 几何尺寸与全高不可跳过碰撞盒（m）。 */
  width: 1.23,
  height: 3.2,
  length: 2.06,
} as const;

export function chariotBoxes(): ColliderBox[] {
  return [{
    x: 0,
    y: DEMULAN_CHARIOT.height * 0.5,
    z: 0,
    hx: DEMULAN_CHARIOT.width * 0.5,
    hy: DEMULAN_CHARIOT.height * 0.5,
    hz: DEMULAN_CHARIOT.length * 0.5,
  }];
}

/**
 * 布局占位包络：覆盖战车当前所在位置向前（向角色方向，正 box.z 对应更小 route distance）
 * 剩余净空跑道，确保生成器和三道可通行性校验永远不会在战车路径上叠放静态障碍或封死安全道。
 */
export function chariotPlacementBoxes(remainingRunway: number): ColliderBox[] {
  const runway = Math.max(0, remainingRunway);
  const halfLen = DEMULAN_CHARIOT.length * 0.5;
  const totalDepth = DEMULAN_CHARIOT.length + runway;
  const centerZ = runway * 0.5; // boxDistance = obstacle.distance - box.z -> covers [dist - runway - halfLen, dist + halfLen]
  return [{
    x: 0,
    y: DEMULAN_CHARIOT.height * 0.5,
    z: centerZ,
    hx: DEMULAN_CHARIOT.width * 0.5 + 0.12,
    hy: DEMULAN_CHARIOT.height * 0.5,
    hz: Math.max(halfLen, totalDepth * 0.5),
  }];
}

export interface ChariotBounceSample {
  /** 车身竖向压缩/回弹位移（m，负值为下沉）。 */
  bodyDipY: number;
  /** 车身绕局部 X 轴俯仰角（rad，正值使车尾 +Z 下坠、车头 -Z 翘起）。 */
  pitchX: number;
  /** 车身竖向压扁缩放。 */
  scaleY: number;
  /** 车身水平外扩缩放。 */
  scaleXZ: number;
  /** 德穆兰落地瞬间自身轻微弹性压扁缩放。 */
  demulanScaleY: number;
  demulanScaleXZ: number;
}

/**
 * 德穆兰砸中后甲板后的阻尼弹簧响应：
 * 0~0.08s 极速下压（车尾猛坠、车头微翘、胎悬架压扁），随后欠阻尼回弹 2~3 次归稳。
 */
export function sampleChariotBounce(age: number): ChariotBounceSample {
  if (age <= 0 || age >= DEMULAN_CHARIOT.bounceDuration) {
    return { bodyDipY: 0, pitchX: 0, scaleY: 1, scaleXZ: 1, demulanScaleY: 1, demulanScaleXZ: 1 };
  }
  const t = age;
  // 快速冲量起峰 + 欠阻尼正弦衰减
  const attack = Math.min(1, t / 0.055);
  const decay = Math.exp(-t * 5.2);
  const tailFade = 1 - Math.max(0, (t - (DEMULAN_CHARIOT.bounceDuration - 0.18)) / 0.18);
  const env = attack * decay * tailFade;
  // 初始向下（sin 从 0 起，cos 从 1 起 -> 用 cos(ωt - 0.35) 让 0.055s 处达到最大下压，随后反冲抬升）
  const wave = Math.cos(Math.max(0, t - 0.045) * 19.5);
  const squash = env * wave;

  // 正 pitchX 绕 +X 旋转：(0, y, +z) -> y' = y*cos - z*sin < 0（车尾 +Z 下沉），(0, y, -z) -> 车头 -Z 抬起！
  const pitchX = squash * 0.27; // 最大约 15.5° 车尾后坠 + 车头明显翘起
  const bodyDipY = -squash * 0.24; // 匹配 85% 体型：最大下沉 24cm，随后弹性回弹
  const scaleY = 1 - squash * 0.19;
  const scaleXZ = 1 + squash * 0.115;

  // 德穆兰自身略微滞后的 Q 弹压扁回弹
  const dDecay = Math.exp(-t * 6.8) * tailFade;
  const dWave = Math.cos(Math.max(0, t - 0.03) * 22.0);
  const dSquash = Math.min(1, t / 0.04) * dDecay * dWave;
  const demulanScaleY = 1 - dSquash * 0.24;
  const demulanScaleXZ = 1 + dSquash * 0.14;

  return { bodyDipY, pitchX, scaleY, scaleXZ, demulanScaleY, demulanScaleXZ };
}

/**
 * 2026-11-13 距离追赶机制（用户「DANDAN开发想法记录」第 2–5 节）。
 *
 * 所有数值都是第一版占位：用户说明这些是凭感觉的猜想，机制齐了以后再整体调平衡，
 * 目标是中上等的操作频率和难度。改数值只需要改这一个文件。
 * 时间单位秒，距离单位米，速度 m/s，倍率相对角色当前基础速度。
 */
export const CHASE = {
  /** 开局疾风在身后 100 m。 */
  startGap: 100,
  /** 追上判定：两者路线距离差小于这个值即被抓。 */
  captureGap: 0.9,
  /** 疾风基础速度：start + perSecond × 跑局秒数，封顶 max。角色 15 → 22（每 10 s +0.5）。 */
  chaserStartSpeed: 11.5,
  chaserSpeedPerSecond: 0.072,
  chaserMaxSpeed: 26,
  /** 距离小于这个值时疾风出现在画面下方并开始逼近演出。 */
  revealGap: 22,
  /** HUD 圆弧：≥ 这个距离时米数缩到右端点的小标里。 */
  hudFarGap: 200,
} as const;

/** 角色受到的状态（受击 / 增益），速度倍率乘在基础速度上。 */
export const RUNNER_STATUS = {
  /** 碰撞障碍 / 三连手炮：踉跄。 */
  // 第二轮（第 6 题：略微严重一些）：2 s ×0.45 → 2.5 s ×0.3。
  stumble: { seconds: 2.5, speed: 0.3 },
  /** C4：晕倒全过程（晃悠 → 仰躺 → 最后 1 s 起身）。 */
  knockC4: { seconds: 3, speed: 0 },
  /** 手雷：晕倒 5 s。 */
  knockGrenade: { seconds: 5, speed: 0 },
  /** 德穆兰战车撞击：4 s 倒地晕眩不可移动。 */
  stunChariot: { seconds: 4, speed: 0 },
  /** 疾风电刺命中：电击抽搐，跑得极慢。 */
  shock: { seconds: 3, speed: 0.22 },
  /** 电击箭矢：像蜘蛛网一样极缓慢通过 + 位置暴露（疾风略加速）。 */
  web: { seconds: 3, speed: 0.3, exposedChaserBoost: 1.12 },
  /** EMP：动作迟缓 + 之后 10 s 不能用专属技能道具，大招充能 +20%。 */
  emp: { seconds: 2, speed: 0.6, gadgetLockSeconds: 10, chargeBonus: 0.2 },
  /** 起身后的短暂保护，避免连续两颗炸弹把人钉在地上。 */
  recoverGraceSeconds: 0.8,
} as const;

/** 疾风受到的效果。 */
export const CHASER_STATUS = {
  /** 氮氮大招「冷凝榴弹」：冷冻 6 s，之后减速 50 % 持续 10 s。 */
  frost: { stopSeconds: 6, slowFactor: 0.5, slowSeconds: 10 },
  /** 特特大招「寻猎蜘蛛」：限制移动 8 s，之后减速 20 % 持续 15 s（被动复活同样效果）。 */
  web: { stopSeconds: 8, slowFactor: 0.8, slowSeconds: 15 },
  /** 鲁鲁燃烧弹（电刺投出 2 s 内）：身后燃烧地段，疾风到达停止 3 s。 */
  fire: { stopSeconds: 3 },
  /** 鲁鲁炮弹二次爆炸：停止 2 s。 */
  shell: { stopSeconds: 2 },
  /** 露娜小人玩偶：疾风捡到玩一会，停 10 s。 */
  toy: { stopSeconds: 10 },
} as const;

export const LULU_SHELL = { speed: 62, slowFactor: 0.5, slowSeconds: 10, secondBurstDelay: 2 } as const;

/** 疾风电刺：预警 3.5 s → 投出 → 2 s 后命中；只有投出后、命中前的 2 s 能用专属道具反制。 */
export const SPIKE = {
  warningSeconds: 3.5,
  flightSeconds: 2,
  firstWarning: 24,
  repeatWarning: 30,
} as const;

/** 三人充能大招。 */
export const ULTIMATE = {
  chargeSeconds: 50,
  /** 氮氮：掏发射器 → 笑着跳起转身向后发射；标记留在当前位置。 */
  nannan: { name: '冷凝榴弹', castSeconds: 0.9, releaseAt: 0.42 },
  /** 鲁鲁：转身向后发射，炮弹与疾风相向运动。 */
  lulu: { name: '二连爆破', castSeconds: 0.9, releaseAt: 0.42 },
  /** 特特：蜘蛛向后吐网。被动：用过一次后第一次被抓会现身困住疾风并复活。 */
  tete: { name: '寻猎蜘蛛', castSeconds: 0.7, releaseAt: 0.32 },
} as const;

/** 专属道具（杜瓦冷罐 / 燃烧弹 / 哨兵母巢）的新规则。 */
export const GADGET_PLUS = {
  /** 氮氮平时向前抛：冰封前方所有障碍道具 8 s，期间疾风电刺也被抵消。 */
  freezeSeconds: 8,
  /** 特特：反制时 Fever 5 s；平时 Fever 时间翻倍（8 → 16 s）并清除之后 5 次盒子里的障碍道具。 */
  counterFeverSeconds: 5,
  activeFeverSeconds: 16,
  clearBoxHazards: 5,
  /** 拾取刷新：比 v2（69 m 一个）稀很多。 */
  pickupSpacing: 340,
  inventoryLimit: 9,
} as const;

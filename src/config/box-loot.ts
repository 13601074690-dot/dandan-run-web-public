/**
 * 发光盒子（死亡干员的箱子）打开后的随机内容，2026-11-13。
 *
 * 阻碍道具落到前方路面，头顶标志用自转模型标出类型；奖励道具用小泡泡浮在盒子上方，跳起来拿。
 * 数值全部是第一版占位，等机制齐了整体调平衡。模型没有的道具先用简单几何体代替。
 */
export type HazardKind = 'c4' | 'grenade' | 'arrow' | 'cannon' | 'emp';
export type RewardKind = 'stim' | 'rose' | 'toy' | 'drone';
export type OperatorSoulId = 'vyron' | 'dwolf' | 'luna' | 'silverwing';

export interface OperatorSoulSpec {
  id: OperatorSoulId;
  name: string;
  /** 2D 灵魂弹出时的主题灵光底色。 */
  auraColor: number;
}

export const OPERATOR_SOULS: Record<OperatorSoulId, OperatorSoulSpec> = {
  vyron: { id: 'vyron', name: '威龙', auraColor: 0xc2d86a },
  dwolf: { id: 'dwolf', name: '红狼', auraColor: 0xff5a3a },
  luna: { id: 'luna', name: '露娜', auraColor: 0x56ecff },
  silverwing: { id: 'silverwing', name: '银翼', auraColor: 0xb07bff },
};

/** 盒子投掷阻碍道具时的干员 2D 灵魂归属。 */
export const HAZARD_SOUL: Record<HazardKind, OperatorSoulId> = {
  c4: 'vyron',
  arrow: 'luna',
  grenade: 'luna',
  cannon: 'dwolf',
  emp: 'silverwing',
};

export interface HazardSpec {
  name: string;
  /** 落点到角色的提前时间（秒，按当前速度换成距离）——就是玩家的反应时间。 */
  lead: number;
  /** 爆炸覆盖：'pair' 两条相邻跑道之间（圆心在两道中线），'lane' 精确一条，'all' 三条。 */
  cover: 'pair' | 'lane' | 'all';
  /** 危险圈半径（米，画在地上）。 */
  radius: number;
  /** 能否跳过去。 */
  jumpable: boolean;
  /** 投掷弧线高度与飞行时间。 */
  arc: number;
  flight: number;
  /** 危险区和定位标志的底色。 */
  color: string;
}

export const HAZARDS: Record<HazardKind, HazardSpec> = {
  c4: { name: 'C4 炸弹', lead: 1.65, cover: 'pair', radius: 2.35, jumpable: false, arc: 5.2, flight: .85, color: '#ff4a3d' },
  grenade: { name: '手雷', lead: 2.3, cover: 'lane', radius: 1.15, jumpable: false, arc: 4.4, flight: .95, color: '#ff8a2a' },
  arrow: { name: '电击箭矢', lead: 1.45, cover: 'lane', radius: .9, jumpable: true, arc: 1.2, flight: .32, color: '#5fe1ff' },
  cannon: { name: '三连手炮', lead: .95, cover: 'all', radius: .75, jumpable: true, arc: 2.2, flight: .38, color: '#ffd23a' },
  emp: { name: 'EMP 手雷', lead: 2.6, cover: 'pair', radius: 2.35, jumpable: false, arc: 5.8, flight: 1.0, color: '#b07bff' },
};

// Maximum distance from the thrown model's pivot, including its rotation and
// outline. Covers both the shipped assets and the procedural fallback shapes.
export const HAZARD_MODEL_RADIUS: Record<HazardKind, number> = {
  c4: 0.82, grenade: 0.91, arrow: 1.42, cannon: 0.67, emp: 0.92,
};

export function hazardFlightHeight(kind: HazardKind, phase: number): number {
  return .6 * (1 - phase) + HAZARDS[kind].arc * Math.sin(Math.PI * phase);
}

export function hazardDomeRadius(kind: HazardKind): number {
  const spec = HAZARDS[kind];
  return spec.radius * (spec.cover === 'pair' ? 1.1 : 1.15);
}

export interface RewardSpec { name: string; color: string; seconds?: number }
export const REWARDS: Record<RewardKind, RewardSpec> = {
  stim: { name: '激素枪', color: '#7dff8a', seconds: 10 },
  rose: { name: '金玫瑰（花来!）', color: '#ffcc33', seconds: 20 },
  toy: { name: '露娜小人玩偶', color: '#ff9ad5' },
  drone: { name: '医疗无人机', color: '#8fe8ff' },
};

export const BOX_LOOT = {
  /** 打开时是阻碍还是奖励（其余是空盒）。 */
  hazardChance: 0.5,
  /** 同类内容的最短间隔：盒子很多（低箱有七成是盒子），不加间隔会被道具淹没。 */
  // 2026-11-13 第二轮（用户第 1 题：道具频率太高）：奖励明显变稀，阻碍略稀，空盒变多。
  hazardCooldown: 9,
  rewardCooldown: 24,
  /** 开局多少秒内只出奖励，先让玩家攒道具。 */
  hazardGraceSeconds: 18,
  /** 前若干秒的阻碍从 C4 / 手雷 / 箭矢里出，之后才有 EMP 与三连手炮。 */
  earlyHazards: ['c4', 'grenade', 'arrow'] as HazardKind[],
  allHazards: ['c4', 'grenade', 'arrow', 'cannon', 'emp'] as HazardKind[],
  lateHazardsAfter: 55,
  /** 奖励道具：最多同时拿 3 个（同种叠数字）。 */
  rewardLimit: 3,
  /** 奖励泡泡浮在盒子上方的高度（离地，米），跳起来才能拿到。 */
  rewardHeight: 3.35,
  rewardRadius: 0.9,
  /** 箭矢在地上持续的时间。 */
  arrowSeconds: 10,
  /** 金玫瑰的速度倍率与视角增量。 */
  roseSpeed: 1.28,
  roseFov: 13.5,
} as const;

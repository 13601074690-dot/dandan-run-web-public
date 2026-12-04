import type { SafeQuality, SafeVisual } from './safe-obstacles';

export type RedPlaceholderShape = 'gem' | 'bar' | 'prism' | 'cube' | 'relic' | 'core' | 'crown' | 'monolith';

export interface CollectibleSpec {
  id: string;
  quality: SafeQuality;
  name: string;
  english: string;
  score: number;
  /** 仅红色品质收集品占用背包格数；金 / 紫为 0。 */
  slots: number;
  /** 背包占格规格，按横向、纵向记录。 */
  footprint?: readonly [width: number, height: number];
  /** 正式模型对应 public/assets/collectibles/<asset>.glb。 */
  asset?: string;
  /** 无正式模型或模型加载失败时的红色占位几何。 */
  placeholder?: RedPlaceholderShape;
}

export const QUALITY_PALETTE: Record<SafeQuality, {
  label: string;
  hex: string;
  color: number;
  glow: number;
  light: string;
  dark: string;
}> = {
  purple: {
    label: '紫色',
    hex: '#b86bff',
    color: 0xb86bff,
    glow: 0xd9a6ff,
    light: '#f1d6ff',
    dark: '#3b1069',
  },
  gold: {
    label: '金色',
    hex: '#ffc42e',
    color: 0xffc42e,
    glow: 0xffe484,
    light: '#fff5c4',
    dark: '#6e3a00',
  },
  red: {
    label: '红色',
    hex: '#ff384c',
    color: 0xff384c,
    glow: 0xff7e6b,
    light: '#ffd4d8',
    dark: '#690915',
  },
};

export const GOLD_COLLECTIBLES: readonly CollectibleSpec[] = [
  { id: 'G01', quality: 'gold', name: '圆形八音盒', english: 'RoundMusicBox', score: 520, slots: 0, asset: 'g01' },
  { id: 'G02', quality: 'gold', name: '描金酒杯', english: 'GiltGoblet', score: 540, slots: 0, asset: 'g02' },
  { id: 'G03', quality: 'gold', name: '浮雕金币', english: 'ReliefGoldCoin', score: 500, slots: 0, asset: 'g03' },
  { id: 'G04', quality: 'gold', name: '金色桂冠', english: 'GoldenLaurel', score: 720, slots: 0, asset: 'g04' },
  { id: 'G05', quality: 'gold', name: '黄金钢笔', english: 'GoldenPen', score: 560, slots: 0, asset: 'g05' },
];

export const PURPLE_COLLECTIBLES: readonly CollectibleSpec[] = [
  { id: 'P01', quality: 'purple', name: '月牙彩灯', english: 'CrescentMosaicLamp', score: 300, slots: 0, asset: 'p01' },
  { id: 'P02', quality: 'purple', name: '彩窗铜提灯', english: 'StainedGlassLantern', score: 150, slots: 0, asset: 'p02' },
  { id: 'P03', quality: 'purple', name: '雕花水烟壶', english: 'OrnateHookah', score: 180, slots: 0, asset: 'p03' },
  { id: 'P04', quality: 'purple', name: '金色牛角饰件', english: 'HornOrnament', score: 150, slots: 0, asset: 'p04' },
  { id: 'P05', quality: 'purple', name: '棕柄短刀', english: 'BrownHandledKnife', score: 350, slots: 0, asset: 'p05' },
  { id: 'P06', quality: 'purple', name: '金柄短刀', english: 'GoldHandledKnife', score: 250, slots: 0, asset: 'p06' },
  { id: 'P07', quality: 'purple', name: '红宝石三环饰件', english: 'RubyTripleRingOrnament', score: 120, slots: 0, asset: 'p07' },
  { id: 'P08', quality: 'purple', name: '白瓷茶杯与茶碟', english: 'TeacupAndSaucer', score: 120, slots: 0, asset: 'p08' },
  { id: 'P09', quality: 'purple', name: '描金长嘴壶', english: 'GiltLongSpoutPot', score: 150, slots: 0, asset: 'p09' },
  { id: 'P10', quality: 'purple', name: '三角金饰短剑', english: 'TriangularGoldSword', score: 150, slots: 0, asset: 'p10' },
  { id: 'P11', quality: 'purple', name: '青铜矛头', english: 'BronzeSpearhead', score: 120, slots: 0, asset: 'p11' },
];

/** 红色品质收集品，按占格数排列。 */
export const RED_COLLECTIBLES: readonly CollectibleSpec[] = [
  { id: 'R01', quality: 'red', name: '红色藏品·1格', english: 'RedPlaceholder1', score: 1000, slots: 1, placeholder: 'gem' },
  { id: 'R02', quality: 'red', name: '红色藏品·2格', english: 'RedPlaceholder2', score: 1200, slots: 2, placeholder: 'bar' },
  { id: 'R03', quality: 'red', name: '红色藏品·3格', english: 'RedPlaceholder3', score: 1500, slots: 3, placeholder: 'prism' },
  { id: 'R04', quality: 'red', name: '卫星锅', english: 'SatelliteDish', score: 1800, slots: 4, footprint: [2, 2], asset: 'r04', placeholder: 'cube' },
  { id: 'R05', quality: 'red', name: '红色藏品·6格', english: 'RedPlaceholder6', score: 2200, slots: 6, placeholder: 'relic' },
  { id: 'R06', quality: 'red', name: '红色藏品·8格', english: 'RedPlaceholder8', score: 2800, slots: 8, placeholder: 'core' },
  { id: 'R07', quality: 'red', name: '红色藏品·9格', english: 'RedPlaceholder9', score: 3200, slots: 9, placeholder: 'crown' },
  { id: 'R08', quality: 'red', name: '火箭燃料', english: 'RocketFuel', score: 4000, slots: 12, footprint: [3, 4], asset: 'r08', placeholder: 'monolith' },
];

export const ALL_COLLECTIBLES: readonly CollectibleSpec[] = [
  ...GOLD_COLLECTIBLES,
  ...PURPLE_COLLECTIBLES,
  ...RED_COLLECTIBLES,
];

export const COLLECTIBLES_BY_QUALITY: Record<SafeQuality, readonly CollectibleSpec[]> = {
  gold: GOLD_COLLECTIBLES,
  purple: PURPLE_COLLECTIBLES,
  red: RED_COLLECTIBLES,
};

export const COLLECTIBLE_BY_ID = new Map<string, CollectibleSpec>(
  ALL_COLLECTIBLES.map((item) => [item.id, item]),
);

export const SAFE_COLLECTIBLE_RULES = {
  /** 浮出起点（保险箱内部中心高度，米）。 */
  startHeight: {
    safeSmall: 0.45,
    safeLarge: 1.05,
  } as Record<SafeVisual, number>,
  /** 停留在保险箱上方等待玩家跳起拾取的高度（米）。 */
  hoverHeight: {
    safeSmall: 3.15,
    safeLarge: 3.35,
  } as Record<SafeVisual, number>,
  /** 从保险箱内由小变大浮出到悬停高度的时长（秒）。 */
  riseSeconds: 0.48,
  /** 跳跃拾取判定半径（米）。 */
  pickupRadius: 0.94,
  /** 收集物连带泡泡整体缩放（较初始尺寸缩小 40%，角色专属道具不变）。 */
  bubbleScale: 0.6,
  /** 泡泡内道具展示尺寸（单位归一化后最长边，米）。 */
  modelSize: 0.96,
  /** 泡泡内道具缓慢自旋角速度（rad/s）。 */
  spinSpeed: 1.15,
} as const;

/** 背包占位配置（背包种类暂不做说明，仅以占格数量化容量）。 */
export const BACKPACK_PLACEHOLDER = {
  capacity: 24,
} as const;

import type { QualitySetting } from '../ui/menu';

/**
 * 《三角洲行动》航天基地“总裁厅 & 总裁走廊”次世代光影配置与移动端实机优化开关。
 *
 * 在 `tScene.a` 中写入不透明材质身份标记（不开启透明混合，零额外渲染通道）：
 * - `ARCH_FLOOR_MARK (0.25)`：抛光总裁厅/长廊微晶石地面（驱动屏幕空间追踪反射 SSR + 写实光影分流）
 * - `ARCH_WALL_MARK  (0.12)`：墙面、吊顶、金属窗框与发光灯带（驱动写实 PBR/GI 分流，剥离卡通网点断层）
 * - 角色 / 障碍描边保持默认 `1.0`（或脸部 `0.50` / 巨手 `0.75`），完整保留三渲二潮玩描边反差。
 */
export const ARCH_FLOOR_MARK = 0.25;
export const ARCH_WALL_MARK = 0.12;

/** 自动识别手机/平板移动 GPU 设备（支持运行时通过 `mobileOpt` 强制覆盖以便 PC 端压测）。 */
export function detectMobileGpuDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua)) return true;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse && Math.min(window.innerWidth, window.innerHeight) <= 920;
}

export interface SpaceCityLightingConfig {
  /** 镜头跟随式 PCFSoft 实时软阴影（PC 2048² / 手机端自动降采样至 1024² 纹素对齐） */
  shadows: boolean;
  /** 航天基地冷暖多跳漫反射 GI 补光（地面暖白反弹 + 天空冷蓝漫射 + 顶灯间接洗墙） */
  giStrength: number;
  /** 右侧落地窗斜射丁达尔体积光束强度（单 DrawCall InstancedMesh + 128² 预烘焙 LUT） */
  volumetricStrength: number;
  /** 抛光地面屏幕空间光线追踪反射（SSR）强度（零二分纹理读取解析插值 + 随机粗糙度核） */
  ssrStrength: number;
  /** 屏幕空间环境光遮蔽（SSAO/GTAO）强度 */
  ssaoStrength: number;
  /** 物理级 HalfFloat HDR 柔光辉光（Bloom）强度 */
  bloomStrength: number;
  /** 场景建筑写实光影与三渲二角色分流权重（1 = 建筑完全顺滑写实 PBR/GI，角色保留三渲二） */
  archRealistic: number;
  /** 移动端 GPU 带宽与算力精简内核（手机实机默认自动开启，也可手动指定） */
  mobileOpt?: boolean;
}

export const SPACE_CITY_PRESETS: Record<QualitySetting, SpaceCityLightingConfig> = {
  high: {
    shadows: true,
    giStrength: 0.84,
    volumetricStrength: 0.68,
    ssrStrength: 0.72,
    ssaoStrength: 0.78,
    bloomStrength: 1.02,
    archRealistic: 1.0,
  },
  standard: {
    shadows: false,
    giStrength: 0.82,
    volumetricStrength: 0.0,
    ssrStrength: 0.0,
    ssaoStrength: 0.35,
    bloomStrength: 0.54,
    archRealistic: 1.0,
  },
};

import { Group, Scene } from 'three';
import type { RouteWorld } from '../game/route';

/**
 * 丁达尔体积光现已升级为无几何体的「屏幕空间无穷远平行天光穿窗散射（Screen-Space Parallel Crepuscular Scattering）」
 * （位于 `screenprint.ts` 的 `computeWindowTyndall`）：
 * - 直接以真实 3D 落地玻璃幕墙外的无穷远天空（`tDepth >= 0.9995`）作为连续平行面光源，由真实金属窗框与障碍物切出平行柔光，
 *   彻底根除离散 3D 光片造成的“窗外近处聚光灯打光柱”假象；
 * - 场景中 **0 个透明网格、0 次额外 Draw Call、0 透明叠绘（Overdraw）**，实机手机零卡顿。
 */
export class VolumetricShaftSystem {
  readonly group = new Group();
  private strength = 0.68;
  private mobileBudget = false;

  constructor(_scene: Scene) {
    this.group.name = 'space-city-volumetric-shafts-screen-space';
  }

  get currentStrength(): number {
    return this.strength;
  }

  get isMobileBudget(): boolean {
    return this.mobileBudget;
  }

  setStrength(strength: number): void {
    this.strength = Math.max(0, strength);
  }

  setMobileBudget(mobile: boolean): void {
    this.mobileBudget = mobile;
  }

  update(
    _route: RouteWorld,
    _runnerDistance: number,
    _inRunOrOpening: boolean,
    _time: number,
    _reducedMotion: boolean,
  ): void {
    // Screen-space parallel window scattering updates per-frame via uSunScreenDir in ScreenprintPipeline.
  }

  dispose(): void {
    this.group.removeFromParent();
  }
}

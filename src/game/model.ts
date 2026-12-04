import type { TreasureOutcome } from '../config/treasure-box';
import type { ImportedObstacleVisual } from '../config/imported-obstacles';
import type { SafeVisual } from '../config/safe-obstacles';
import type { SafeState } from './safe-obstacle';

export type ObstacleType = 'Low' | 'High' | 'Full' | 'Dodge' | 'Rack' | 'Collapse';

export type ObstacleVisual =
  | 'lowCase'
  | 'highFrame'
  | 'cargoStack'
  | 'coffeeMachine'
  | 'nativeDodge'
  | 'rack'
  | 'collapse'
  | 'demulanChariot'
  | SafeVisual
  | ImportedObstacleVisual;

export interface ColliderBox {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
}

export interface CollapseState {
  sourceLane: number;
  targetLane: number;
  phase: 'stacked' | 'falling' | 'low';
  startedAt: number;
  settleAt: number;
  /** Physics elapsed at the previous spawner update; runner adds each
   * movement substep before testing the original convex collider shapes. */
  sampledElapsed: number;
}

export type ChariotPhase = 'staged' | 'approaching' | 'dropping' | 'charging';

export interface DemulanChariotState {
  phase: ChariotPhase;
  spawnDistance: number;
  /** Current oncoming speed (m/s, moving toward decreasing route distance). */
  speed: number;
  /** Cumulative distance rolled (m) for wheel spin. */
  distanceRolled: number;
  /** Spawner clock when Demulan began her vertical air-drop. */
  dropStartedAt: number | null;
  /** Spawner clock when Demulan landed on the rear deck. */
  landedAt: number | null;
  /** Whether this chariot already interacted with (hit or blocked by) the runner. */
  hitRunner: boolean;
  /** Spawner clock when runner contact occurred (drives fast pass fade). */
  hitAt: number | null;
  /** Stopped early to avoid entering a locked corner or clipping a static obstacle. */
  halted: boolean;
}

export interface ForkliftState {
  /** +1: 货叉/抬升箱朝 +X；-1: 货叉/抬升箱朝 -X。 */
  facing: 1 | -1;
  /** 横置时的轻微偏转角（弧度）。 */
  yawOffset: number;
  /** 横置时的轻微视觉横向偏移（米）。 */
  lateralOffset: number;
  /** 固定距离触发抬升动画的 spawner clock；null 表示尚未触发。 */
  startedAt: number | null;
  /** 当前已抬升高度（米，0..FORKLIFT.liftTravel）。 */
  liftHeight: number;
}

export interface ObstacleEntity {
  id: number;
  type: ObstacleType;
  lane: number;
  x: number;
  distance: number;
  boxes: ColliderBox[];
  /** Full model and animation envelope used for encounter layout. */
  placementBoxes?: readonly ColliderBox[];
  visual: ObstacleVisual;
  createdOrder: number;
  collapse?: CollapseState;
  treasure?: { startedAt: number | null; opened?: boolean; seen?: boolean; seenAt?: number; outcome?: TreasureOutcome };
  safe?: SafeState;
  chariot?: DemulanChariotState;
  forklift?: ForkliftState;
}

export interface CoinEntity {
  id: number;
  x: number;
  y: number;
  distance: number;
  phase: number;
  jump: boolean;
  ownerId: number;
  collected: boolean;
}

export class RunModel {
  readonly obstacles: ObstacleEntity[] = [];
  readonly coins: CoinEntity[] = [];
  private nextId = 1;
  private order = 0;

  reset(): void {
    this.obstacles.length = 0;
    this.coins.length = 0;
    this.nextId = 1;
    this.order = 0;
  }

  addObstacle(
    type: ObstacleType,
    lane: number,
    x: number,
    distance: number,
    boxes: ColliderBox[],
    visual: ObstacleVisual,
    collapse?: CollapseState,
  ): ObstacleEntity {
    const entity: ObstacleEntity = {
      id: this.nextId++,
      type,
      lane,
      x,
      distance,
      boxes,
      visual,
      createdOrder: this.order++,
      collapse,
    };
    this.obstacles.push(entity);
    return entity;
  }

  addCoin(x: number, y: number, distance: number, phase: number, jump: boolean, ownerId: number): CoinEntity {
    const coin: CoinEntity = {
      id: this.nextId++,
      x,
      y,
      distance,
      phase,
      jump,
      ownerId,
      collected: false,
    };
    this.coins.push(coin);
    return coin;
  }

  removeObstacle(entity: ObstacleEntity): void {
    const index = this.obstacles.indexOf(entity);
    if (index >= 0) this.obstacles.splice(index, 1);
  }

  removeCoin(coin: CoinEntity): void {
    const index = this.coins.indexOf(coin);
    if (index >= 0) this.coins.splice(index, 1);
  }
}

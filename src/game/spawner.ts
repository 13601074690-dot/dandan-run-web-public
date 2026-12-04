import { COIN_GROUP_COUNT, GAME, OPENING_CAMERA, ROUTE, SPAWNER } from '../config/rules';
import type { CoinEntity, ColliderBox, CollapseState, DemulanChariotState, ForkliftState, ObstacleEntity, ObstacleType, ObstacleVisual, RunModel } from './model';
import { DEMULAN_CHARIOT, chariotBoxes, chariotPlacementBoxes } from '../config/demulan-chariot';
import { FORKLIFT, forkliftBoxes, sampleForkliftLiftHeight } from '../config/forklift';
import type { Runner } from './runner';
import { SeededRandom, type RouteWorld } from './route';
import type { GameSession } from './session';
import { collapseBounds, collapsePlacementBoxes } from './collapse-physics';
import { selectedOriginalCollapseBake } from '../render/native-collapse-bakes';
import { TREASURE_BOX, treasureStaysClosed } from '../config/treasure-box';
import { treasureBoxes, treasurePlacementBoxes } from './treasure-box';
import { IMPORTED_OBSTACLE_SIZES, type ImportedObstacleVisual } from '../config/imported-obstacles';
import { SAFE_OBSTACLES, safeQualityForRoll, type SafeVisual } from '../config/safe-obstacles';
import { safeBoxes, safePlacementBoxes } from './safe-obstacle';
import { ALL_LANES, encounterSpan, laneRecoveryDistance, leavesPassage, obstacleSpace, spacesOverlap, type ObstacleSpace } from './obstacle-space';

const LANE_X = [-2.2, 0, 2.2];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function smoothStep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function inverseLerp(a: number, b: number, v: number): number {
  return a === b ? 0 : clamp01((v - a) / (b - a));
}

const LANES = [0, 1, 2] as const;
const APPEARANCE_LIMIT = 14;

const VARIANTS = {
  lowCase: { type: 'Low', unlock: 0, weight: 1.7 },
  militaryHardCase: { type: 'Low', unlock: 0, weight: 1 },
  highFrame: { type: 'High', unlock: SPAWNER.highUnlockDistance, weight: 1.2 },
  cargoStack: { type: 'Full', unlock: SPAWNER.fullUnlockDistance, weight: 1 },
  coffeeMachine: { type: 'Dodge', unlock: SPAWNER.dodgeUnlockDistance, weight: 1 },
  // 面向玻璃侧的发暗售卖机（NativeSideMachine）已停用生成，保留类型兼容。
  nativeDodge: { type: 'Dodge', unlock: SPAWNER.dodgeUnlockDistance, weight: 0 },
  wideCoffeeVendor: { type: 'Dodge', unlock: SPAWNER.dodgeUnlockDistance, weight: 1 },
  juiceVendor: { type: 'Dodge', unlock: SPAWNER.dodgeUnlockDistance, weight: 1 },
  rack: { type: 'Rack', unlock: SPAWNER.rackUnlockDistance, weight: .85 },
  collapse: { type: 'Collapse', unlock: SPAWNER.dodgeUnlockDistance, weight: .95 },
  demulanChariot: { type: 'Dodge', unlock: DEMULAN_CHARIOT.unlockDistance, weight: DEMULAN_CHARIOT.weight },
} as const satisfies Record<Exclude<ObstacleVisual, SafeVisual>, { type: ObstacleType; unlock: number; weight: number }>;
const VISUALS = (Object.keys(VARIANTS) as Array<keyof typeof VARIANTS>).filter(v => VARIANTS[v].weight > 0);
/** 开局热身距离（m）：前 80m 仅出单一基础障碍，80m 后解锁货架、倒塌堆与同排双道组合。 */
const WARMUP_DISTANCE = 80;
/** 工业大货架（rack）规则：最多 2 个相邻成组，组后至少间隔 2~3 个非货架障碍且 ≥ 45m。 */
const RACK_PAIR_CHANCE = 0.36;
const RACK_PAIR_GAP_MIN = 10.5;
const RACK_PAIR_GAP_MAX = 14.0;
const RACK_COOLDOWN_DISTANCE = 45;
const RACK_CLEAR_BEFORE = 14;
const RACK_CLEAR_AFTER = 18;
/** 波段节奏：每 3~5 排紧凑障碍后插入 25~35m 喘息/吃金币段。 */
const BREATHER_GAP_MIN = 25;
const BREATHER_GAP_MAX = 35;

type ObstacleAction = 'jump' | 'roll' | 'dodge' | 'rack' | 'collapse';

function actionOf(visual: ObstacleVisual): ObstacleAction {
  switch (visual) {
    case 'lowCase':
    case 'militaryHardCase':
    case 'safeSmall':
    case 'safeLarge':
      return 'jump';
    case 'highFrame':
      return 'roll';
    case 'rack':
      return 'rack';
    case 'collapse':
      return 'collapse';
    default:
      return 'dodge';
  }
}

const SINGLE_LANE_PAIRABLE: readonly (keyof typeof VARIANTS)[] = [
  'lowCase',
  'militaryHardCase',
  'cargoStack',
  'coffeeMachine',
  'wideCoffeeVendor',
  'juiceVendor',
];

const DEFAULT_VISUAL: Record<ObstacleType, ObstacleVisual> = {
  Low: 'lowCase', High: 'highFrame', Full: 'cargoStack', Dodge: 'coffeeMachine', Rack: 'rack', Collapse: 'collapse',
};

interface PlannedObstacle extends ObstacleSpace {
  type: ObstacleType;
  visual: ObstacleVisual;
  lane: number;
  boxes: ColliderBox[];
  placementBoxes: readonly ColliderBox[];
  collapse?: CollapseState;
  chariot?: DemulanChariotState;
  forklift?: ForkliftState;
}

function importedBoxes(visual: ImportedObstacleVisual): ColliderBox[] {
  const [w, h, d] = IMPORTED_OBSTACLE_SIZES[visual];
  return [{ x: 0, y: h * 0.5, z: 0, hx: w * 0.5, hy: h * 0.5, hz: d * 0.5 }];
}

function fullBoxes(): ColliderBox[] {
  const [w, h, d] = SPAWNER.fullCollisionSize;
  return [{ x: 0, y: h * 0.5, z: 0, hx: w * 0.5, hy: h * 0.5, hz: d * 0.5 }];
}

function coffeeDodgeBoxes(): ColliderBox[] {
  const [w, h, d] = SPAWNER.coffeeDodgeCollisionSize;
  return [{ x: 0, y: h * 0.5, z: 0, hx: w * 0.5, hy: h * 0.5, hz: d * 0.5 }];
}

function rackBoxes(onLeft: boolean): ColliderBox[] {
  // Source IndustrialRackVisual's full CargoWallBay is at -1.3; the
  // ShelvesOverRollBay is +1.3. SpawnRack rotates the complete left rack 180°.
  const sign = onLeft ? -1 : 1;
  return [
    { x: 0, y: 0.75, z: 0, hx: 0.08, hy: 0.75, hz: 0.785 },
    { x: 1.3 * sign, y: 3.61765, z: 0, hx: 1.3, hy: 2.11765, hz: 0.785 },
    { x: -1.3 * sign, y: 2.86765, z: 0, hx: 1.3, hy: 2.86765, hz: 0.785 },
    { x: 2.54 * sign, y: 0.75, z: 0, hx: 0.06, hy: 0.75, hz: 0.785 },
  ];
}

/** Defer a coin group until the obstacles on both sides of its gap exist. */
interface CoinGroupRequest {
  count: number;
  pattern: number;
  jumpLane: number;
  singleLane: number;
  /** Open lanes at the obstacle this group follows. */
  laneMask: number;
  /** Route distance of the preceding obstacle. */
  fromDistance: number;
}

export class ObstacleSpawner {
  readonly recentTypes: ObstacleType[] = [];
  nextSpawnDistance = 0;
  difficulty = 0;
  private readonly route: RouteWorld;
  private readonly session: GameSession;
  private readonly runner: Runner;
  private readonly model: RunModel;
  private introductoryCoinsPending = true;
  private pendingCoinGroup: CoinGroupRequest | null = null;
  private nextConnectorCoinDistance = 0;
  private placementCount = 0;
  private readonly lastAppearance = new Map<ObstacleVisual, number>();
  private time = 0;
  // Structured obstacle-rhythm & anti-repeat state (A1–A10)
  private readonly lastRowVisuals = new Set<ObstacleVisual>();
  private lastAction: ObstacleAction | null = null;
  private actionStreak = 0;
  private rackStreak = 0;
  private rackPairPending = false;
  private rackPairLane = 0;
  private rackCooldownObstacles = 0;
  private nextRackAllowedDistance = -Infinity;
  private nextChariotAllowedDistance = -Infinity;
  private waveCount = 0;
  private waveBudget = 4;
  private lastFreeMask = ALL_LANES;
  private lastRowDistance = -Infinity;
  private readonly safeLaneStreak = [0, 0, 0];
  private pendingNextGap: number | null = null;

  constructor(route: RouteWorld, session: GameSession, runner: Runner, model: RunModel, private readonly rng = new SeededRandom()) {
    this.route = route;
    this.session = session;
    this.runner = runner;
    this.model = model;
  }

  get clock(): number {
    return this.time;
  }

  get firstCoinRouteDistance(): number {
    return OPENING_CAMERA.windowRouteDistance + 48;
  }

  reset(): void {
    this.recentTypes.length = 0;
    this.lastAppearance.clear();
    this.placementCount = 0;
    this.introductoryCoinsPending = true;
    this.pendingCoinGroup = null;
    this.nextConnectorCoinDistance = 0;
    this.difficulty = 0;
    this.time = 0;
    this.lastRowVisuals.clear();
    this.lastAction = null;
    this.actionStreak = 0;
    this.rackStreak = 0;
    this.rackPairPending = false;
    this.rackPairLane = 0;
    this.rackCooldownObstacles = 0;
    this.nextRackAllowedDistance = -Infinity;
    this.nextChariotAllowedDistance = -Infinity;
    this.waveCount = 0;
    this.waveBudget = this.rng.rangeInt(3, 6);
    this.lastFreeMask = ALL_LANES;
    this.lastRowDistance = -Infinity;
    this.safeLaneStreak[0] = 0;
    this.safeLaneStreak[1] = 0;
    this.safeLaneStreak[2] = 0;
    this.pendingNextGap = null;
    this.nextSpawnDistance = SPAWNER.firstObstacleDistance
      + Math.max(SPAWNER.spawnAhead, this.session.layoutSpeed * 3.8) + this.rng.range(0, 8);
  }

  update(dt: number): void {
    this.time += dt;
    if (this.session.isGameOver) return;
    this.updateCollapses();
    this.updateTreasureBoxes();
    this.updateSafeDoors(dt);
    this.updateChariots(dt);
    this.updateForklifts();
    const current = this.route.distance;

    for (let i = this.model.coins.length - 1; i >= 0; i--) {
      const coin = this.model.coins[i];
      if (coin.collected || coin.distance < current - SPAWNER.obstacleLifetime) this.model.coins.splice(i, 1);
    }
    // A falling stack can extend beyond its origin; keep it while any part
    // of the sampled envelope can still be in the player's vicinity.
    for (let i = this.model.obstacles.length - 1; i >= 0; i--) {
      const obstacle = this.model.obstacles[i];
      if (encounterSpan(obstacleSpace(obstacle)).end < current - SPAWNER.obstacleLifetime) this.model.obstacles.splice(i, 1);
    }

    const horizon = current + ROUTE.contentPrepareAhead;
    if (this.nextSpawnDistance < current) this.nextSpawnDistance = current + this.session.layoutSpeed * SPAWNER.laneReactionSeconds;
    for (let attempt = 0; attempt < 64 && this.nextSpawnDistance <= horizon; attempt++) {
      const distance = this.nextSpawnDistance;
      const seconds = this.session.runTime + Math.max(0, distance - current) / Math.max(1, this.session.layoutSpeed);
      this.difficulty = Math.max(this.difficulty, this.difficultyAtSeconds(seconds));
      this.pendingNextGap = null;
      if (this.route.canSpawn(distance, 0)) this.placeObstacle(distance);
      else if (this.rackPairPending) this.abortPendingRackPair();
      const step = this.pendingNextGap ?? this.nextGap();
      this.nextSpawnDistance = Math.max(this.nextSpawnDistance, distance + step);
    }
    this.prepareConnectorCoins(horizon);
  }

  difficultyAtSeconds(seconds: number): number {
    return smoothStep(seconds / Math.max(30, SPAWNER.difficultyRampSeconds));
  }

  /** Reaction-time scaled intra-wave gap: widens smoothly with speed while tightening gently late-game (A10). */
  private nextGap(): number {
    const speed = Math.max(12, this.session.layoutSpeed);
    const minReaction = lerp(0.72, 0.56, this.difficulty);
    const maxReaction = lerp(1.24, 0.94, this.difficulty);
    return this.rng.range(speed * minReaction, speed * maxReaction);
  }

  private startRackCooldown(rackDistance: number): void {
    this.rackStreak = 0;
    this.rackPairPending = false;
    this.rackCooldownObstacles = this.rng.rangeInt(2, 4); // 2 or 3 non-rack obstacles minimum (A3)
    this.nextRackAllowedDistance = Math.max(this.nextRackAllowedDistance, rackDistance + RACK_COOLDOWN_DISTANCE);
  }

  private abortPendingRackPair(): void {
    if (!this.rackPairPending) return;
    this.startRackCooldown(this.lastRowDistance);
  }

  private updateCollapses(): void {
    const current = this.route.distance;
    for (const obstacle of this.model.obstacles) {
      const collapse = obstacle.collapse;
      if (!collapse) continue;
      const clip = selectedOriginalCollapseBake(collapse.sourceLane, collapse.targetLane);
      if (collapse.phase === 'stacked') {
        const ahead = obstacle.distance - current;
        if (ahead <= this.session.layoutSpeed * 3.8) {
          collapse.phase = 'falling';
          collapse.startedAt = this.time;
          collapse.settleAt = this.time + clip.jumpableAt;
        }
      }
      collapse.sampledElapsed = collapse.phase === 'stacked' ? 0 : Math.max(0, this.time - collapse.startedAt);
      obstacle.boxes = collapseBounds(clip, collapse.sampledElapsed);
      if (collapse.phase === 'falling' && this.time >= collapse.settleAt) {
        collapse.phase = 'low';
        obstacle.type = 'Low';
      }
    }
  }

  private updateTreasureBoxes(): void {
    for (const obstacle of this.model.obstacles) {
      const chest = obstacle.treasure;
      if (!chest || chest.opened || treasureStaysClosed(chest.outcome)) continue;
      const ahead = obstacle.distance - this.route.distance;
      if (chest.startedAt === null && chest.seen && ahead >= 0) {
        chest.startedAt = this.time;
      }
      if (chest.startedAt === null) continue;
      const elapsed = this.time - chest.startedAt;
      if (!chest.outcome && elapsed >= TREASURE_BOX.shakeSeconds) {
        this.session.loot.boxOpened(obstacle, this.session.runTime);
        if (treasureStaysClosed(chest.outcome)) continue;
      }
      obstacle.boxes = treasureBoxes(elapsed);
      chest.opened = elapsed >= TREASURE_BOX.shakeSeconds + TREASURE_BOX.releaseSeconds + TREASURE_BOX.openSeconds + TREASURE_BOX.reboundSeconds;
    }
  }

  private updateSafeDoors(dt: number): void {
    for (const obstacle of this.model.obstacles) {
      const safe = obstacle.safe;
      if (!safe || safe.opened || (obstacle.visual !== 'safeSmall' && obstacle.visual !== 'safeLarge')) continue;
      if (safe.startedAt === null) {
        if (safe.seenAt === undefined || this.time - safe.seenAt < SAFE_OBSTACLES.openDelay
          || obstacle.distance <= this.route.distance) continue;
        safe.startedAt = this.time;
        safe.quality = safeQualityForRoll(this.rng.next());
        this.session.collectibles.safeOpened(obstacle, safe.quality, this.rng.next());
      }
      const elapsed = this.time - safe.startedAt;
      // Runner's collision substeps occur before the next spawner update.
      obstacle.boxes = safeBoxes(obstacle.visual, elapsed, elapsed + dt);
      safe.opened = elapsed >= SAFE_OBSTACLES.openSeconds;
    }
  }

  private updateChariots(dt: number): void {
    const current = this.route.distance;
    const baseApproach = this.session.baseSpeed * DEMULAN_CHARIOT.speedRatio;
    for (const obstacle of this.model.obstacles) {
      const chariot = obstacle.chariot;
      if (!chariot) continue;
      if (chariot.hitRunner && chariot.hitAt === null) {
        chariot.hitAt = this.time;
      }
      const ahead = obstacle.distance - current;
      if (chariot.phase === 'staged') {
        if (ahead > DEMULAN_CHARIOT.activateAhead) {
          chariot.speed = 0;
          continue;
        }
        chariot.phase = 'approaching';
      }
      if (chariot.phase === 'approaching' && ahead <= DEMULAN_CHARIOT.dropTriggerAhead) {
        chariot.phase = 'dropping';
        chariot.dropStartedAt = this.time;
      }
      if (
        chariot.phase === 'dropping'
        && chariot.dropStartedAt !== null
        && this.time - chariot.dropStartedAt >= DEMULAN_CHARIOT.dropDuration
      ) {
        chariot.phase = 'charging';
        chariot.landedAt = this.time;
      }
      if (chariot.halted) {
        chariot.speed = 0;
        continue;
      }
      let speed = baseApproach;
      if (chariot.phase === 'charging' && chariot.landedAt !== null) {
        const ramp = smoothStep((this.time - chariot.landedAt) / DEMULAN_CHARIOT.chargeRampSeconds);
        speed = baseApproach * lerp(1, DEMULAN_CHARIOT.chargeMultiplier, ramp);
      }
      const move = speed * dt;
      const nextDist = obstacle.distance - move;
      // 极端情况保护（例如玩家提前被 C4 晕倒导致战车滚出预留净空）：遇转弯锁定段或前方同道静态障碍前自动停住防穿模。
      if (!chariot.hitRunner && nextDist > current + 1.5) {
        const entersTurn = !this.route.canControl(nextDist - 2.0);
        const blockedByStatic = this.model.obstacles.some(other =>
          other !== obstacle
          && !other.chariot
          && Math.abs(other.x - obstacle.x) < 1.35
          && other.distance < obstacle.distance
          && nextDist - DEMULAN_CHARIOT.length * 0.5 - 0.5 <= other.distance + 1.4,
        );
        if (entersTurn || blockedByStatic) {
          chariot.halted = true;
          chariot.speed = 0;
          continue;
        }
      }
      obstacle.distance = nextDist;
      chariot.distanceRolled += move;
      chariot.speed = speed;
      const remainingRunway = Math.max(0, DEMULAN_CHARIOT.runwayLength - chariot.distanceRolled);
      obstacle.placementBoxes = chariotPlacementBoxes(remainingRunway);
    }
  }

  private updateForklifts(): void {
    const current = this.route.distance;
    for (const obstacle of this.model.obstacles) {
      const forklift = obstacle.forklift;
      if (!forklift) continue;
      if (forklift.startedAt === null) {
        const ahead = obstacle.distance - current;
        if (ahead <= FORKLIFT.triggerAhead && ahead > -2) {
          forklift.startedAt = this.time;
        }
      }
      if (forklift.startedAt !== null) {
        const elapsed = Math.max(0, this.time - forklift.startedAt);
        forklift.liftHeight = sampleForkliftLiftHeight(elapsed);
        obstacle.boxes = forkliftBoxes(forklift.facing, forklift.liftHeight);
      }
    }
  }

  /** 调试/测试用：在角色前方生成一辆抬升叉车（lane=0 占右+中，lane=2 占中+左）。 */
  debugSpawnForklift(lane: 0 | 2 = 2, facing: 1 | -1 = 1, ahead = FORKLIFT.triggerAhead + 10): ObstacleEntity | null {
    const distance = this.route.distance + ahead;
    const plan = this.planObstacle('highFrame', lane, distance);
    if (plan.forklift) {
      plan.forklift.facing = facing;
      plan.boxes = forkliftBoxes(facing, 0);
      plan.placementBoxes = forkliftBoxes(facing, FORKLIFT.liftTravel);
    }
    this.spawn(plan.type, plan.lane, -distance, plan);
    return this.model.obstacles[this.model.obstacles.length - 1] ?? null;
  }

  /** 调试/测试用：在当前跑道前方可控直线段立即生成一辆德穆兰战车，并清理其路径上的静态障碍。 */
  debugSpawnChariot(lane = this.runner.lane, ahead = DEMULAN_CHARIOT.activateAhead - 2): ObstacleEntity | null {
    const distance = this.route.distance + ahead;
    const clampedLane = Math.max(0, Math.min(2, Math.round(lane)));
    const x = LANE_X[clampedLane];
    // 清理同道冲突障碍避免穿模
    for (let i = this.model.obstacles.length - 1; i >= 0; i--) {
      const o = this.model.obstacles[i];
      if (o.chariot) {
        this.model.obstacles.splice(i, 1);
      } else if (Math.abs(o.x - x) < 1.5 && o.distance >= this.route.distance - 2 && o.distance <= distance + 8) {
        this.model.obstacles.splice(i, 1);
      }
    }
    const plan = this.planObstacle('demulanChariot', clampedLane, distance);
    this.spawn(plan.type, plan.lane, -distance, plan);
    const created = this.model.obstacles[this.model.obstacles.length - 1] ?? null;
    if (created?.chariot) {
      created.chariot.phase = 'approaching';
      created.chariot.speed = this.session.baseSpeed * DEMULAN_CHARIOT.speedRatio;
    }
    return created;
  }

  private violatesLaneFairness(free: number, distance: number): boolean {
    // Prevent high-speed extreme outer-lane-to-opposite-outer-lane double-swipes (0b001 <-> 0b100) (A7).
    const speed = Math.max(12, this.session.layoutSpeed);
    const gap = distance - this.lastRowDistance;
    if (gap < speed * 1.45) {
      if (this.lastFreeMask === 0b001 && free === 0b100) return true;
      if (this.lastFreeMask === 0b100 && free === 0b001) return true;
    }
    return false;
  }

  private staleSafeMask(): number {
    let mask = 0;
    for (let lane = 0; lane < 3; lane++) {
      if (this.safeLaneStreak[lane] >= 2) mask |= 1 << lane;
    }
    return mask;
  }

  private placeObstacle(distance: number): void {
    const elapsedDistance = this.session.distance + distance - this.route.distance;
    const inWarmup = elapsedDistance < WARMUP_DISTANCE;
    const spaces = this.model.obstacles.map(obstacleSpace);
    const spans = [...spaces.map(encounterSpan), ...this.session.loot.activeEncounterSpans()];
    const recovery = laneRecoveryDistance(this.runner.laneChangeDuration);

    // Step 1: If a paired 2nd adjacent industrial rack is queued, attempt it strictly on its partner side (A1, A2).
    if (this.rackPairPending) {
      const candidate = this.planObstacle('rack', this.rackPairLane, distance);
      const space: ObstacleSpace = { x: candidate.x, distance, boxes: candidate.placementBoxes };
      const span = encounterSpan(space);
      const free = ALL_LANES & ~span.blockedLanes;
      const halfLength = Math.max(distance - span.start, span.end - distance);
      const valid = free !== 0
        && this.route.canSpawn(distance, halfLength + 1.2)
        && !spaces.some(other => spacesOverlap(space, other))
        && !this.session.loot.blocksObstaclePlacement(space)
        && leavesPassage([...spans, span], recovery);
      if (valid) {
        this.spawn(candidate.type, candidate.lane, -distance, candidate);
        this.finishPlacement([candidate], free);
        return;
      }
      // Cannot place partner cleanly (e.g. corridor turn); close out the single rack and start cooldown.
      this.abortPendingRackPair();
    }

    const canSpawnRack = !inWarmup
      && this.rackStreak === 0
      && this.rackCooldownObstacles <= 0
      && distance >= this.nextRackAllowedDistance;

    const activeChariots = this.model.obstacles.filter(
      o => o.chariot && o.chariot.phase !== 'staged' && o.distance > this.route.distance - 2,
    ).length;
    const canSpawnChariot = !inWarmup
      && activeChariots < DEMULAN_CHARIOT.maxActive
      && distance >= this.nextChariotAllowedDistance;

    const unlockFor = (visual: keyof typeof VARIANTS): number => {
      const base = VARIANTS[visual].unlock;
      if (visual === 'rack' || visual === 'collapse' || visual === 'cargoStack' || visual === 'demulanChariot') {
        return Math.max(base, WARMUP_DISTANCE); // A9: warmup < 80m uses only basic single-lane obstacles
      }
      return base;
    };

    const available = VISUALS.filter(visual => {
      if (elapsedDistance < unlockFor(visual)) return false;
      if (visual === 'rack' && !canSpawnRack) return false;
      if (visual === 'demulanChariot' && !canSpawnChariot) return false;
      return true;
    });

    const ranked = available.map(visual => {
      if (!this.lastAppearance.has(visual)) this.lastAppearance.set(visual, this.placementCount);
      const age = this.placementCount - this.lastAppearance.get(visual)!;
      const weight = VARIANTS[visual].weight * 2 ** (Math.min(age, APPEARANCE_LIMIT) / 5);
      return {
        visual,
        overdue: age >= APPEARANCE_LIMIT ? age : 0,
        draw: -Math.log(Math.max(1e-8, this.rng.next())) / weight,
      };
    }).sort((a, b) => b.overdue - a.overdue || a.draw - b.draw);

    const order: ObstacleVisual[] = ranked.map(entry => entry.visual);
    if (!inWarmup && !this.introductoryCoinsPending && elapsedDistance >= SAFE_OBSTACLES.unlockDistance
      && !this.lastRowVisuals.has('safeSmall') && !this.lastRowVisuals.has('safeLarge')) {
      // Lowered safe frequency (A8), never back-to-back.
      const roll = this.rng.next();
      if (roll < SAFE_OBSTACLES.smallChance) order.unshift('safeSmall');
      else if (roll < SAFE_OBSTACLES.smallChance + SAFE_OBSTACLES.largeChance) order.unshift('safeLarge');
    }

    const violatesRackBuffer = (visual: ObstacleVisual, d: number): boolean => {
      for (const existing of this.model.obstacles) {
        if (visual === 'rack') {
          if (existing.distance >= d - RACK_CLEAR_BEFORE && existing.distance <= d + RACK_CLEAR_AFTER) return true;
        } else if (existing.visual === 'rack') {
          if (d >= existing.distance - RACK_CLEAR_BEFORE && d <= existing.distance + RACK_CLEAR_AFTER) return true;
        }
      }
      return false;
    };

    const staleMask = this.staleSafeMask();

    // Two passes: strict (enforce A4 anti-repeat & max-2 action streak + A7 fairness), then relaxed fallback
    // (still strictly enforcing A1–A3 rack rules & physical passability).
    for (const strict of [true, false]) {
      for (const visual of order) {
        if (visual === 'rack' && !canSpawnRack) continue;
        if (violatesRackBuffer(visual, distance)) continue;
        if (strict) {
          if (this.lastRowVisuals.has(visual)) continue; // A4: identical visual never repeats back-to-back
          const act = actionOf(visual);
          if (act === this.lastAction && this.actionStreak >= 2) continue; // A4: same action max 2 in a row
        }

        const candidates = this.candidatePositions(visual, distance);
        if (staleMask !== 0) {
          // A7: prioritize blocking any lane that has stayed open >= 2 rows so player never runs 3+ rows idle
          candidates.sort((a, b) => {
            const blockA = encounterSpan({ x: a.x, distance, boxes: a.placementBoxes }).blockedLanes;
            const blockB = encounterSpan({ x: b.x, distance, boxes: b.placementBoxes }).blockedLanes;
            return ((blockB & staleMask) !== 0 ? 1 : 0) - ((blockA & staleMask) !== 0 ? 1 : 0);
          });
        }

        for (const candidate of candidates) {
          const space: ObstacleSpace = { x: candidate.x, distance, boxes: candidate.placementBoxes };
          const span = encounterSpan(space);
          const free = ALL_LANES & ~span.blockedLanes;
          if (free === 0 || (this.introductoryCoinsPending && (free & 2) === 0)) continue;
          if (strict && this.violatesLaneFairness(free, distance)) continue;
          const halfLength = Math.max(distance - span.start, span.end - distance);
          if (!this.route.canSpawn(distance, halfLength + 1.2)) continue;
          if (spaces.some(other => spacesOverlap(space, other)) || this.session.loot.blocksObstaclePlacement(space)) continue;
          if (!leavesPassage([...spans, span], recovery)) continue;

          // A5: Post-warmup difficulty-scaled 2-lane complementary row (always leaving 1 safe lane).
          const placedRow: PlannedObstacle[] = [candidate];
          let rowFree = free;
          if (!inWarmup && !this.introductoryCoinsPending && (SINGLE_LANE_PAIRABLE as readonly ObstacleVisual[]).includes(visual)) {
            const doubleChance = lerp(0.12, 0.38, this.difficulty);
            if (this.rng.next() < doubleChance) {
              const partner = this.pickRowPartner(
                candidate,
                space,
                span,
                distance,
                elapsedDistance,
                spaces,
                spans,
                recovery,
                staleMask,
              );
              if (partner) {
                placedRow.push(partner.planned);
                rowFree = partner.combinedFree;
              }
            }
          }

          for (const item of placedRow) this.spawn(item.type, item.lane, -distance, item);
          this.finishPlacement(placedRow, rowFree);
          return;
        }
      }
    }
  }

  private pickRowPartner(
    primary: PlannedObstacle,
    primarySpace: ObstacleSpace,
    primarySpan: ReturnType<typeof encounterSpan>,
    distance: number,
    elapsedDistance: number,
    spaces: readonly ObstacleSpace[],
    spans: readonly ReturnType<typeof encounterSpan>[],
    recovery: number,
    staleMask: number,
  ): { planned: PlannedObstacle; combinedFree: number } | null {
    const primaryAction = actionOf(primary.visual);
    const pool = SINGLE_LANE_PAIRABLE.filter(v => {
      if (v === primary.visual || this.lastRowVisuals.has(v)) return false;
      const unlock = v === 'cargoStack' ? Math.max(VARIANTS[v].unlock, WARMUP_DISTANCE) : VARIANTS[v].unlock;
      return elapsedDistance >= unlock;
    });
    // Prefer complementary actions: e.g. high dodge blocker + jumpable/rollable obstacle (A5)
    pool.sort((a, b) => {
      const compA = actionOf(a) !== primaryAction ? 1 : 0;
      const compB = actionOf(b) !== primaryAction ? 1 : 0;
      if (compA !== compB) return compB - compA;
      return this.rng.next() - 0.5;
    });

    const otherLanes = LANES.filter(l => l !== primary.lane);
    if (otherLanes.length === 2 && this.rng.next() < 0.5) [otherLanes[0], otherLanes[1]] = [otherLanes[1], otherLanes[0]];
    if (staleMask !== 0) {
      otherLanes.sort((a, b) => (((staleMask & (1 << b)) !== 0 ? 1 : 0) - ((staleMask & (1 << a)) !== 0 ? 1 : 0)));
    }

    for (const visual of pool) {
      for (const lane of otherLanes) {
        if (visual === 'cargoStack' && lane === 1) continue;
        const planned = this.planObstacle(visual, lane, distance);
        const space: ObstacleSpace = { x: planned.x, distance, boxes: planned.placementBoxes };
        if (spacesOverlap(space, primarySpace)) continue;
        const span = encounterSpan(space);
        const combinedBlocked = primarySpan.blockedLanes | span.blockedLanes;
        const combinedFree = ALL_LANES & ~combinedBlocked;
        // Must leave at least 1 completely safe lane and satisfy A7 high-speed fairness
        if (combinedFree === 0 || this.violatesLaneFairness(combinedFree, distance)) continue;
        const halfLength = Math.max(distance - span.start, span.end - distance);
        if (!this.route.canSpawn(distance, halfLength + 1.2)) continue;
        if (spaces.some(other => spacesOverlap(space, other)) || this.session.loot.blocksObstaclePlacement(space)) continue;
        if (!leavesPassage([...spans, primarySpan, span], recovery)) continue;
        return { planned, combinedFree };
      }
    }
    return null;
  }

  private candidatePositions(visual: ObstacleVisual, distance: number): PlannedObstacle[] {
    if (visual === 'collapse') {
      const fromSide = this.rng.next() < SPAWNER.sideCollapseChance;
      const sides = this.rng.next() < .5 ? [0, 2] : [2, 0];
      const choices = sides.flatMap(side => fromSide ? [[side, 1], [1, side]] : [[1, side], [side, 1]]);
      return choices.map(([source, target]) => this.planObstacle(visual, source, distance, target));
    }
    const lanes = visual === 'rack' || visual === 'highFrame' || visual === 'cargoStack' ? [0, 2] : [...LANES];
    // Every lane gets a fresh chance without setting a common safe lane or
    // planting multiple obstacles at the same distance.
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = this.rng.rangeInt(0, i + 1);
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    return lanes.map(lane => this.planObstacle(visual, lane, distance));
  }

  private finishPlacement(placedRow: readonly PlannedObstacle[], free: number): void {
    const primary = placedRow[0];
    const { distance, visual } = primary;
    this.placementCount += 1;
    this.lastRowVisuals.clear();
    for (const item of placedRow) {
      this.lastAppearance.set(item.visual, this.placementCount);
      this.lastRowVisuals.add(item.visual);
    }

    // Update A4 action-streak tracking (complementary 2-lane combos break single-action repetition).
    const rowAction = actionOf(visual);
    if (placedRow.length > 1) {
      this.lastAction = rowAction;
      this.actionStreak = 1;
    } else if (rowAction === this.lastAction) {
      this.actionStreak += 1;
    } else {
      this.lastAction = rowAction;
      this.actionStreak = 1;
    }

    // Update A7 safe-lane rotation tracking.
    for (let lane = 0; lane < 3; lane++) {
      this.safeLaneStreak[lane] = (free & (1 << lane)) !== 0 ? this.safeLaneStreak[lane] + 1 : 0;
    }
    this.lastFreeMask = free;
    this.lastRowDistance = distance;

    if (visual === 'demulanChariot') {
      // 保证两辆战车间距 > activateAhead + runwayLength，同屏永远最多 1 辆活跃战车。
      const minSpacing = Math.max(
        DEMULAN_CHARIOT.cooldownDistance,
        DEMULAN_CHARIOT.activateAhead + DEMULAN_CHARIOT.runwayLength + 10,
      );
      this.nextChariotAllowedDistance = Math.max(this.nextChariotAllowedDistance, distance + minSpacing);
    }

    // Update A1–A3 industrial rack pairing & cooldown rules.
    let triggerBreather = false;
    if (visual === 'rack') {
      if (this.rackPairPending) {
        // Completed the 2nd rack of an adjacent pair (max 2 racks ever): start mandatory cooldown.
        this.startRackCooldown(distance);
        this.waveCount += 1;
        this.pendingNextGap = Math.max(RACK_CLEAR_AFTER, this.nextGap());
      } else {
        this.rackStreak = 1;
        if (this.rng.next() < RACK_PAIR_CHANCE) {
          // Schedule 1 adjacent partner rack right behind this rack (max 2 adjacent).
          this.rackPairPending = true;
          this.rackPairLane = primary.lane;
          this.pendingNextGap = this.rng.range(RACK_PAIR_GAP_MIN, RACK_PAIR_GAP_MAX);
        } else {
          // Single rack: immediately enter mandatory 2~3 obstacle & >= 45m cooldown.
          this.startRackCooldown(distance);
          this.waveCount += 1;
          this.pendingNextGap = Math.max(RACK_CLEAR_AFTER, this.nextGap());
        }
      }
    } else {
      if (this.rackCooldownObstacles > 0) this.rackCooldownObstacles -= 1;
      this.waveCount += 1;
    }

    // A6: After 3~5 compact obstacle rows (never splitting a rack pair), insert a 25~35m breather/coin stretch.
    if (!this.rackPairPending && this.waveCount >= this.waveBudget) {
      triggerBreather = true;
      this.waveCount = 0;
      this.waveBudget = this.rng.rangeInt(3, 6);
      this.pendingNextGap = Math.max(
        this.pendingNextGap ?? 0,
        this.rng.range(BREATHER_GAP_MIN, BREATHER_GAP_MAX),
      );
    }

    if (visual === 'collapse') {
      this.pendingCoinGroup = null;
    } else {
      this.spawnPendingCoinGroup(distance, free);
      // Guarantee rich coin trails during wave breathers and maintain high coin supply across gaps.
      const coinChance = triggerBreather
        ? 0.92
        : Math.min(1, lerp(SPAWNER.earlyCoinColumnChance, SPAWNER.lateCoinColumnChance, this.difficulty) + .12);
      if (this.introductoryCoinsPending || this.rng.next() < coinChance) {
        this.queueCoinGroup(distance, free, visual === 'rack' ? 3 : null);
      }
    }
    this.introductoryCoinsPending = false;
  }

  /** Largest ordinary obstacle half-depth used when fitting coin trails. */
  private get coinObstacleHalfDepth(): number {
    return Math.max(
      1.4,
      Math.max(
        SPAWNER.fullCollisionSize[2],
        Math.max(SPAWNER.dodgeCollisionSize[2], SPAWNER.coffeeDodgeCollisionSize[2]),
      ) * 0.5,
    );
  }

  /**
   * Defer the trail until the following obstacle defines the exit lanes.
   */
  private queueCoinGroup(
    fromDistance: number,
    fromFreeMask: number,
    pattern: number | null,
  ): void {
    this.pendingCoinGroup = {
      count: this.rng.rangeInt(Math.max(8, COIN_GROUP_COUNT.x), Math.max(8, COIN_GROUP_COUNT.y) + 1),
      pattern: pattern ?? this.rng.rangeInt(0, 7),
      jumpLane: this.rng.rangeInt(0, 3),
      singleLane: this.rng.rangeInt(0, 3),
      laneMask: fromFreeMask & 7,
      fromDistance,
    };
  }

  /**
   * Place the trail in a lane open at both obstacles where possible. For a
   * lane change, start the trail past the previous obstacle's reaction zone.
   */
  private spawnPendingCoinGroup(nextDistance: number, freeMask: number): void {
    const request = this.pendingCoinGroup;
    if (!request) return;
    this.pendingCoinGroup = null;

    const throughMask = freeMask & request.laneMask & 7;
    const lanes = [0, 1, 2].filter((lane) =>
      throughMask !== 0 ? (throughMask & (1 << lane)) !== 0 : (freeMask & (1 << lane)) !== 0,
    );
    if (lanes.length === 0) return;
    const through = throughMask !== 0;

    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    const baseMargin =
      this.coinObstacleHalfDepth + SPAWNER.coinDiameter * 0.5 + 0.15;
    const clearance = Math.max(
      SPAWNER.coinObstacleClearance,
      this.session.layoutSpeed * SPAWNER.coinReactionSeconds,
    );
    const margin = through
      ? baseMargin
      : Math.max(baseMargin, this.coinObstacleHalfDepth + clearance + 0.15);
    const start = request.fromDistance + margin;
    const end = nextDistance - baseMargin;
    if (end <= start) return;
    const count = Math.min(request.count, Math.floor((end - start) / spacing) + 1);
    const length = (count - 1) * spacing;
    const near = start + Math.max(0, end - start - length) * 0.5;
    const center = near + length * 0.5;

    // Never let route bounds carve a hole into the middle of a group.
    for (let i = 0; i < count; i++) {
      if (!this.route.canPlaceCoin(near + i * spacing)) return;
    }

    const pickLane = (): number => lanes[this.rng.rangeInt(0, lanes.length)];
    const singleLane = lanes.includes(request.singleLane) ? request.singleLane : pickLane();
    const jumpLane = lanes.includes(request.jumpLane) ? request.jumpLane : pickLane();
    let activeLanes = lanes;
    let stairFrom = singleLane;
    let stairTo = singleLane;

    switch (request.pattern) {
      case 1: {
        const filtered = lanes.filter((lane) => lane !== 1);
        if (filtered.length > 0) activeLanes = filtered;
        break;
      }
      case 4: {
        const filtered = lanes.filter((lane) => lane !== 2);
        if (filtered.length > 0) activeLanes = filtered;
        break;
      }
      case 5: {
        const filtered = lanes.filter((lane) => lane !== 0);
        if (filtered.length > 0) activeLanes = filtered;
        break;
      }
      case 3:
        activeLanes = [singleLane];
        break;
      case 6:
        if (lanes.length > 1) {
          stairFrom = lanes[0];
          stairTo = lanes[lanes.length - 1];
        } else {
          activeLanes = [singleLane];
        }
        break;
      default:
        break;
    }

    const slots: Array<{ x: number; y: number; distance: number; phase: number; jump: boolean }> = [];
    for (let i = 0; i < count; i++) {
      const d = near + i * spacing;
      if (request.pattern === 3) {
        slots.push({ x: (singleLane - 1) * 2.2, y: SPAWNER.coinHeight, distance: d, phase: i, jump: false });
        continue;
      }
      if (request.pattern === 6) {
        const p = count === 1 ? .5 : i / (count - 1);
        const lane = lerp(stairFrom, stairTo, smoothStep(inverseLerp(0.25, 0.75, p)));
        slots.push({ x: (lane - 1) * 2.2, y: SPAWNER.coinHeight, distance: d, phase: i, jump: false });
        continue;
      }
      for (const lane of activeLanes) {
        const jump = request.pattern === 2 && lane === jumpLane;
        const y = jump ? this.jumpCoinHeight(d - center) : SPAWNER.coinHeight;
        slots.push({ x: (lane - 1) * 2.2, y, distance: d, phase: i, jump });
      }
    }

    const isClear = (slot: typeof slots[number]): boolean =>
      this.canCreateCoin(slot.x, slot.y, slot.distance, slot.jump, 0, null);
    if (!slots.every(isClear)) {
      // If the pattern cannot fit the gap, keep a complete trail in a clear lane.
      const alternatives = [singleLane, ...lanes.filter(lane => lane !== singleLane)];
      for (const lane of alternatives) {
        const flatTrail = Array.from({ length: count }, (_, i) => ({
          x: LANE_X[lane], y: SPAWNER.coinHeight, distance: near + i * spacing, phase: i, jump: false,
        }));
        if (!flatTrail.every(isClear)) continue;
        for (const slot of flatTrail) this.createCoin(slot.x, slot.y, slot.distance, slot.phase, false, 0, null);
        return;
      }
      return;
    }
    for (const slot of slots) {
      this.createCoin(slot.x, slot.y, slot.distance, slot.phase, slot.jump, 0, null);
    }
  }

  private jumpCoinHeight(offset: number): number {
    const length = this.session.layoutSpeed * 0.73;
    const t = clamp01(0.5 + offset / length);
    return Math.abs(offset) > length * 0.5
      ? SPAWNER.coinHeight
      : SPAWNER.coinHeight + 2.6 * 4 * t * (1 - t);
  }

  private coinSpaceAvailable(
    x: number,
    y: number,
    distance: number,
    skipObstacleId: number | null,
  ): boolean {
    const clearance = Math.max(SPAWNER.coinObstacleClearance, this.session.layoutSpeed * SPAWNER.coinReactionSeconds);
    for (const obstacle of this.model.obstacles) {
      if (skipObstacleId != null && obstacle.id === skipObstacleId) continue;
      if (!obstacle.chariot && Math.abs(obstacle.distance - distance) > clearance + 2.5) continue;
      const checkBoxes = obstacle.chariot ? (obstacle.placementBoxes ?? obstacle.boxes) : obstacle.boxes;
      for (const box of checkBoxes) {
        const boxDistance = obstacle.distance - box.z;
        if (Math.abs(obstacle.x + box.x - x) >= box.hx + SPAWNER.coinDiameter * 0.5) continue;
        if (Math.abs(box.y - y) >= box.hy + SPAWNER.coinDiameter * 0.5) continue;
        if (Math.abs(boxDistance - distance) >= box.hz + clearance) continue;
        return false;
      }
    }
    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    for (const coin of this.model.coins) {
      if (coin.collected) continue;
      // Keep the same usable gap at group boundaries as inside a coin trail.
      if (Math.abs(coin.distance - distance) >= spacing - 1e-6) continue;
      if (Math.abs(coin.x - x) >= SPAWNER.coinDiameter) continue;
      if (Math.abs(coin.y - y) >= SPAWNER.coinDiameter) continue;
      return false;
    }
    return true;
  }

  private canCreateCoin(
    x: number,
    y: number,
    distance: number,
    jump: boolean,
    ownerId: number,
    skipObstacleId: number | null,
  ): boolean {
    if (distance < this.firstCoinRouteDistance) return false;
    if (!this.route.canPlaceCoin(distance)) return false;
    if (this.isCollapseCoinZone(distance) && ownerId === 0) return false;
    if (jump && this.isFullJumpZone(distance, x)) return false;
    return this.coinSpaceAvailable(x, y, distance, skipObstacleId);
  }

  private createCoin(
    x: number,
    y: number,
    distance: number,
    phase: number,
    jump: boolean,
    ownerId: number,
    skipObstacleId: number | null,
  ): CoinEntity | null {
    if (!this.canCreateCoin(x, y, distance, jump, ownerId, skipObstacleId)) return null;
    return this.model.addCoin(x, y, distance, phase * SPAWNER.coinPhaseStep, jump, ownerId);
  }

  private isFullJumpZone(distance: number, lateral: number): boolean {
    const halfZone =
      (COIN_GROUP_COUNT.y - 1) * SPAWNER.coinSpacing * 0.5 +
      SPAWNER.fullCollisionSize[2] * 0.5 +
      SPAWNER.coinObstacleClearance;
    for (const obstacle of this.model.obstacles) {
      if (obstacle.type !== 'Full') continue;
      if (Math.abs(obstacle.distance - distance) > halfZone) continue;
      if (Math.abs(obstacle.x - lateral) < SPAWNER.fullCollisionSize[0] * 0.5 + SPAWNER.coinDiameter * 0.5) {
        return true;
      }
    }
    return false;
  }

  private removeFullJumpCoins(): void {
    for (const coin of this.model.coins) {
      if (!coin.jump) continue;
      if (this.isFullJumpZone(coin.distance, coin.x)) coin.collected = true;
    }
  }

  private get collapseCoinHalfZone(): number {
    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    return Math.max((COIN_GROUP_COUNT.y - 1) * spacing * 0.5, GAME.maxSpeed * 0.73 * 0.5) + SPAWNER.coinObstacleClearance;
  }

  private isCollapseCoinZone(distance: number): boolean {
    for (const obstacle of this.model.obstacles) {
      if (!obstacle.collapse) continue;
      if (Math.abs(obstacle.distance - distance) <= this.collapseCoinHalfZone) return true;
    }
    return false;
  }

  private removeOrdinaryCollapseCoins(): void {
    for (const coin of this.model.coins) {
      if (coin.ownerId !== 0) continue;
      if (this.isCollapseCoinZone(coin.distance)) coin.collected = true;
    }
  }

  private spawnCollapseJumpArc(stack: ObstacleEntity, sourceLane: number, z: number): void {
    const length = this.session.layoutSpeed * 0.73;
    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    const count = Math.max(3, Math.floor(length / spacing) + 1);
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) * 0.5) * spacing;
      this.createCoin(
        (sourceLane - 1) * 2.2,
        this.jumpCoinHeight(offset),
        -z + offset,
        i,
        true,
        stack.id,
        stack.id,
      );
    }
  }

  private spawnJumpArc(x: number, z: number): void {
    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    const count = Math.max(8, COIN_GROUP_COUNT.x);
    const near = -z - (count - 1) * spacing * 0.5;
    if (near < this.firstCoinRouteDistance) return;
    for (let i = 0; i < count; i++) {
      const d = near + i * spacing;
      this.createCoin(x, this.jumpCoinHeight(d + z), d, i, true, 0, null);
    }
  }

  private planObstacle(visual: ObstacleVisual, lane: number, distance: number, targetLane = lane === 1 ? 0 : 1): PlannedObstacle {
    const type = visual === 'safeSmall' || visual === 'safeLarge' ? 'Low' : VARIANTS[visual].type;
    const x = visual === 'rack'
      ? (lane === 2 ? 1.3 : -1.3)
      : visual === 'highFrame'
        ? (lane === 2 ? 1.1 : -1.1)
        : LANE_X[lane];
    let boxes: ColliderBox[];
    let placementBoxes: readonly ColliderBox[] | undefined;
    let collapse: CollapseState | undefined;
    let chariot: DemulanChariotState | undefined;
    let forklift: ForkliftState | undefined;
    switch (visual) {
      case 'demulanChariot':
        boxes = chariotBoxes();
        placementBoxes = chariotPlacementBoxes(DEMULAN_CHARIOT.runwayLength);
        chariot = {
          phase: 'staged',
          spawnDistance: distance,
          speed: 0,
          distanceRolled: 0,
          dropStartedAt: null,
          landedAt: null,
          hitRunner: false,
          hitAt: null,
          halted: false,
        };
        break;
      case 'lowCase':
        boxes = treasureBoxes(-1);
        placementBoxes = treasurePlacementBoxes;
        break;
      case 'safeSmall':
      case 'safeLarge':
        boxes = safeBoxes(visual, 0);
        placementBoxes = safePlacementBoxes(visual);
        break;
      case 'highFrame': {
        const facing: 1 | -1 = this.rng.next() < 0.5 ? 1 : -1;
        const yawSign = this.rng.next() < 0.5 ? 1 : -1;
        const yawOffset = yawSign * this.rng.range(FORKLIFT.minYawOffset, FORKLIFT.maxYawOffset);
        const lateralOffset = this.rng.range(-FORKLIFT.maxLateralOffset, FORKLIFT.maxLateralOffset);
        forklift = { facing, yawOffset, lateralOffset, startedAt: null, liftHeight: 0 };
        boxes = forkliftBoxes(facing, 0);
        placementBoxes = forkliftBoxes(facing, FORKLIFT.liftTravel);
        break;
      }
      case 'cargoStack':
        boxes = fullBoxes();
        break;
      case 'rack':
        boxes = rackBoxes(lane === 2);
        break;
      case 'collapse': {
        const clip = selectedOriginalCollapseBake(lane, targetLane);
        boxes = collapseBounds(clip, 0);
        placementBoxes = collapsePlacementBoxes(clip);
        collapse = { sourceLane: lane, targetLane, phase: 'stacked', startedAt: 0, settleAt: 0, sampledElapsed: 0 };
        break;
      }
      case 'nativeDodge':
        // Use the side-on mesh's exported bounds for contacts as well as placement.
        boxes = [{ x: 0, y: 1.6, z: 0, hx: .706, hy: 1.6, hz: 1.065 }];
        break;
      case 'coffeeMachine':
        boxes = coffeeDodgeBoxes();
        break;
      default:
        boxes = importedBoxes(visual);
    }
    return { type, visual, lane, x, distance, boxes, placementBoxes: placementBoxes ?? boxes, collapse, chariot, forklift };
  }

  private spawn(type: ObstacleType, lane: number, z: number, plan = this.planObstacle(DEFAULT_VISUAL[type], lane, -z)): void {
    const obstacle = this.model.addObstacle(type, lane, plan.x, -z, plan.boxes, plan.visual, plan.collapse);
    obstacle.placementBoxes = plan.placementBoxes;
    if (plan.chariot) obstacle.chariot = plan.chariot;
    if (plan.forklift) obstacle.forklift = plan.forklift;
    this.recentTypes.push(type);
    while (this.recentTypes.length > SPAWNER.recentTypeWindow) this.recentTypes.shift();
    if (plan.visual === 'lowCase') obstacle.treasure = { startedAt: null };
    if (plan.visual === 'safeSmall' || plan.visual === 'safeLarge') obstacle.safe = { startedAt: null };
    if (plan.collapse) {
      this.removeOrdinaryCollapseCoins();
      if (this.rng.next() < SPAWNER.jumpArcChance) this.spawnCollapseJumpArc(obstacle, lane, z);
    } else if (type === 'Full') {
      this.removeFullJumpCoins();
    } else if (type === 'Low' && !obstacle.safe && this.rng.next() < SPAWNER.jumpArcChance) {
      this.spawnJumpArc(plan.x, z);
    }
  }

  private prepareConnectorCoins(horizon: number): void {
    const spacing = Math.max(SPAWNER.coinSpacing, SPAWNER.coinDiameter + 0.06);
    // The next obstacle candidate has not been tested yet. Keep connector
    // coins clear of it by the same reaction window used for placed
    // obstacles, otherwise a coin laid just inside the horizon can end up
    // hanging in front of a prop planted on the next update.
    const clearance = Math.max(
      SPAWNER.coinObstacleClearance,
      this.session.layoutSpeed * SPAWNER.coinReactionSeconds,
    );
    const obstacleReserve =
      this.coinObstacleHalfDepth + clearance + SPAWNER.coinDiameter * 0.5 + 0.15;
    for (let i = 0; i < 256 && this.nextConnectorCoinDistance < horizon; i++, this.nextConnectorCoinDistance += spacing) {
      const distance = this.nextConnectorCoinDistance;
      if (!this.route.isConnectorCoinZone(distance)) continue;
      if (distance > this.nextSpawnDistance - obstacleReserve) continue;
      let occupied = false;
      for (const coin of this.model.coins) {
        if (coin.collected) continue;
        if (Math.abs(coin.distance - distance) < spacing * 0.8) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      const x = 0;
      const y = SPAWNER.coinHeight;
      for (const obstacle of this.model.obstacles) {
        for (const box of obstacle.boxes) {
          if (Math.abs(obstacle.x + box.x - x) >= box.hx + SPAWNER.coinDiameter * 0.3) continue;
          if (Math.abs(box.y - y) >= box.hy + SPAWNER.coinDiameter * 0.3) continue;
          if (Math.abs(obstacle.distance - box.z - distance) >= box.hz + SPAWNER.coinDiameter * 0.3) continue;
          occupied = true;
          break;
        }
        if (occupied) break;
      }
      if (occupied) continue;
      this.createCoin(0, y, distance, 0, false, 0, null);
    }
  }
}

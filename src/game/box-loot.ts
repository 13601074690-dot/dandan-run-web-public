import { BOX_LOOT, HAZARDS, REWARDS, type HazardKind, type RewardKind } from '../config/box-loot';
import { PLAYER } from '../config/rules';
import type { TreasureOutcome } from '../config/treasure-box';
import type { ObstacleEntity } from './model';
import type { HitResult, PursuitState, RunnerStatusKind } from './pursuit-state';
import type { RouteWorld } from './route';
import { hazardIntersectsObstacle, hazardSpan } from './hazard-placement';
import { encounterSpan, laneRecoveryDistance, leavesPassage, obstacleSpace, type ObstacleSpace } from './obstacle-space';

/**
 * 发光盒子内容：晃动结束时决出阻碍道具、奖励道具或空盒。
 * 阻碍道具从盒子里抛到前方路面，按角色到达时间引爆；奖励道具浮在盒子上方等玩家跳起来拿。
 * 只管规则与时间，画面在 `render/box-loot-visuals.ts`。
 */
export type HazardState = 'pending' | 'flying' | 'armed' | 'exploded' | 'frozen' | 'spent';
export interface HazardEntity {
  id: number;
  kind: HazardKind;
  /** 爆心 / 箭矢的横向位置；三连手炮用 `lanes`。 */
  x: number;
  lanes: number[];
  /** The reserved approach, airborne path and landing lane for a cannon jump. */
  cannonLane?: number;
  distance: number;
  fromX: number;
  fromDistance: number;
  launchedAt: number;
  landAt: number;
  explodedAt: number;
  /** 引爆时刻的预计（倒计时闪烁用），在落地时按速度算。 */
  fuseTotal: number;
  state: HazardState;
  hitResult: HitResult | 'miss' | null;
  boxId: number;
}
export interface RewardBubble { id: number; kind: RewardKind; x: number; y: number; distance: number; born: number; boxId: number }
export interface RewardSlot { kind: RewardKind; count: number }

export type LootEvent =
  | { type: 'box'; box: ObstacleEntity; outcome: TreasureOutcome }
  | { type: 'throw'; hazard: HazardEntity }
  | { type: 'land'; hazard: HazardEntity }
  | { type: 'explode'; hazard: HazardEntity; result: HitResult | 'miss' }
  | { type: 'freeze'; hazard: HazardEntity }
  | { type: 'reward-spawn'; bubble: RewardBubble }
  | { type: 'reward-pick'; bubble: RewardBubble }
  | { type: 'reward-full'; bubble: RewardBubble }
  | { type: 'reward-use'; kind: RewardKind };

const HIT_KIND: Record<HazardKind, RunnerStatusKind> = {
  c4: 'knockC4', grenade: 'knockGrenade', arrow: 'web', cannon: 'stumble', emp: 'emp',
};

export interface RunnerProbe { lateral: number; feetY: number; height: number; distance: number }

interface HazardLayout {
  route: RouteWorld;
  obstacles: readonly ObstacleEntity[];
  preparedUntil: number;
  fixedObstacles?: () => readonly ObstacleSpace[];
}

export class BoxLoot {
  readonly hazards: HazardEntity[] = [];
  readonly bubbles: RewardBubble[] = [];
  readonly slots: RewardSlot[] = [];
  clock = 0;
  /** 特特哨兵母巢：之后 N 次盒子里的阻碍道具直接作废。 */
  clearHazardCharges = 0;
  private nextId = 0;
  private lastHazardAt = -Infinity;
  private lastRewardAt = -Infinity;
  private previousDistance = Number.NaN;
  private seenBoxes = new WeakSet<ObstacleEntity>();
  private readonly events: LootEvent[] = [];
  /** 测试 / 调试：强制下一个盒子的内容。 */
  forceNext: HazardKind | RewardKind | 'empty' | null = null;

  get rewardCount(): number { return this.slots.reduce((sum, s) => sum + s.count, 0); }

  reset(): void {
    this.hazards.length = 0; this.bubbles.length = 0; this.slots.length = 0; this.clock = 0;
    this.clearHazardCharges = 0; this.nextId = 0; this.lastHazardAt = -Infinity; this.lastRewardAt = -Infinity;
    this.previousDistance = Number.NaN; this.seenBoxes = new WeakSet(); this.events.length = 0; this.forceNext = null;
  }

  private roll(runTime: number): HazardKind | RewardKind | 'empty' {
    if (this.forceNext) { const f = this.forceNext; this.forceNext = null; return f; }
    const hazardReady = runTime >= BOX_LOOT.hazardGraceSeconds && this.clock - this.lastHazardAt >= BOX_LOOT.hazardCooldown;
    const rewardReady = this.clock - this.lastRewardAt >= BOX_LOOT.rewardCooldown;
    const wantHazard = Math.random() < BOX_LOOT.hazardChance;
    if (hazardReady && (wantHazard || !rewardReady)) {
      const pool = runTime >= BOX_LOOT.lateHazardsAfter ? BOX_LOOT.allHazards : BOX_LOOT.earlyHazards;
      return pool[Math.floor(Math.random() * pool.length)];
    }
    if (rewardReady) {
      const kinds = Object.keys(REWARDS) as RewardKind[];
      return kinds[Math.floor(Math.random() * kinds.length)];
    }
    return 'empty';
  }

  private publishBoxOutcome(box: ObstacleEntity, outcome: TreasureOutcome): void {
    if (box.treasure) box.treasure.outcome = outcome;
    this.events.push({ type: 'box', box, outcome });
  }

  /** 晃动结束，确定这次是否打开盒盖。 */
  boxOpened(box: ObstacleEntity, runTime: number): void {
    if (this.seenBoxes.has(box)) return;
    this.seenBoxes.add(box);
    const outcome = this.roll(runTime);
    if (outcome === 'empty') { this.publishBoxOutcome(box, 'empty'); return; }
    if (outcome in REWARDS) {
      this.lastRewardAt = this.clock;
      const bubble: RewardBubble = { id: ++this.nextId, kind: outcome as RewardKind, x: box.x, y: BOX_LOOT.rewardHeight, distance: box.distance, born: this.clock, boxId: box.id };
      this.bubbles.push(bubble);
      this.publishBoxOutcome(box, 'reward');
      this.events.push({ type: 'reward-spawn', bubble });
      return;
    }
    this.lastHazardAt = this.clock;
    if (this.clearHazardCharges > 0) {
      this.clearHazardCharges--;
      this.publishBoxOutcome(box, 'cleared');
      return;
    }
    const kind = outcome as HazardKind;
    const spec = HAZARDS[kind];
    const lane = Math.floor(Math.random() * 3);
    // 两条相邻跑道之间：左对（-1.1）或右对（+1.1）。
    const pairX = Math.random() < .5 ? -PLAYER.laneX[2] / 2 : PLAYER.laneX[2] / 2;
    const x = spec.cover === 'pair' ? pairX : spec.cover === 'all' ? 0 : PLAYER.laneX[lane];
    const hazard: HazardEntity = {
      id: ++this.nextId, kind, x, lanes: spec.cover === 'all' ? [...PLAYER.laneX] : [x],
      distance: box.distance, fromX: box.x, fromDistance: box.distance,
      launchedAt: Infinity, landAt: Infinity, explodedAt: Infinity, fuseTotal: spec.lead,
      state: 'pending', hitResult: null, boxId: box.id,
    };
    this.hazards.push(hazard);
    this.publishBoxOutcome(box, 'hazard');
  }

  activeEncounterSpans() {
    return this.hazards.filter(hazard => hazard.state === 'flying' || hazard.state === 'armed')
      .map(hazardSpan).filter(span => span.blockedLanes !== 0);
  }

  blocksObstaclePlacement(space: ObstacleSpace): boolean {
    return this.hazards.some(hazard => Number.isFinite(hazard.launchedAt) && hazardIntersectsObstacle(hazard, space));
  }

  private findLanding(hazard: HazardEntity, runnerDistance: number, pace: number, layout: HazardLayout): HazardEntity | null {
    const spec = HAZARDS[hazard.kind];
    const preferred = Math.max(hazard.fromDistance + 2, runnerDistance + pace * (spec.flight + spec.lead));
    // Permit a shorter throw around an obstacle while keeping a useful reaction window.
    const minimum = Math.max(hazard.fromDistance + 2, runnerDistance + pace * (spec.flight + Math.min(spec.lead, 1.35)));
    const distances = [preferred];
    for (let offset = 1; offset <= 22; offset++) {
      if (preferred - offset >= minimum) distances.push(preferred - offset);
      distances.push(preferred + offset);
    }
    const middle = PLAYER.laneX[2] / 2;
    const positions = spec.cover === 'all' ? [0] : spec.cover === 'pair' ? [-middle, middle] : [...PLAYER.laneX];
    positions.sort((a, b) => Math.abs(a - hazard.x) - Math.abs(b - hazard.x));
    const nearby = layout.obstacles.map(obstacle => ({ id: obstacle.id, space: obstacleSpace(obstacle) }));
    const fixed = layout.fixedObstacles?.() ?? [];
    const spans = [...nearby.map(obstacle => encounterSpan(obstacle.space)), ...this.activeEncounterSpans()];
    for (const distance of distances) {
      for (const x of positions) {
        const candidate = { ...hazard, x, distance,
          lanes: spec.cover === 'all' ? [...PLAYER.laneX] : [x] };
        const span = hazardSpan(candidate);
        const start = Math.min(candidate.fromDistance, span.start);
        if (span.end > layout.preparedUntil || !layout.route.canSpawn((start + span.end) / 2, (span.end - start) / 2)) continue;
        if (nearby.some(obstacle => hazardIntersectsObstacle(candidate, obstacle.space, obstacle.id === hazard.boxId))) continue;
        if (fixed.some(space => hazardIntersectsObstacle(candidate, space))) continue;
        if (hazard.kind === 'cannon') {
          const jumpLane = PLAYER.laneX.findIndex((_, lane) => leavesPassage(
            [...spans, hazardSpan({ ...candidate, cannonLane: lane })], laneRecoveryDistance(),
          ));
          if (jumpLane < 0) continue;
          candidate.cannonLane = jumpLane;
        } else if (!leavesPassage([...spans, span], laneRecoveryDistance())) continue;
        return candidate;
      }
    }
    return null;
  }

  /**
   * @param freezeActive 氮氮的冰封（杜瓦冷罐平时使用）：前方所有阻碍道具失效，之后新出的也一样。
   */
  update(dt: number, probe: RunnerProbe, speed: number, pursuit: PursuitState, freezeActive: boolean, layout: HazardLayout): void {
    this.clock += dt;
    const d = probe.distance;
    const before = Number.isNaN(this.previousDistance) ? d : this.previousDistance;
    this.previousDistance = d;
    const pace = Math.max(6, speed);
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      const spec = HAZARDS[h.kind];
      if (h.state === 'pending') {
        // 等角色跑近再从盒子里抛出：落点在盒子前方，落地后刚好剩 `lead` 秒反应时间。
        const travel = pace * (spec.lead + spec.flight);
        if (h.fromDistance - d <= travel * .75 || h.fromDistance - d < 4) {
          const landing = freezeActive ? null : this.findLanding(h, d, pace, layout);
          if (!landing) {
            h.state = 'spent';
            h.explodedAt = this.clock;
            continue;
          }
          h.state = 'flying';
          h.launchedAt = this.clock;
          h.landAt = this.clock + spec.flight;
          h.distance = landing.distance;
          h.x = landing.x;
          h.lanes = landing.lanes;
          h.cannonLane = landing.cannonLane;
          this.events.push({ type: 'throw', hazard: h });
        }
        continue;
      }
      if (h.state === 'flying' && this.clock >= h.landAt) {
        h.state = 'armed';
        h.fuseTotal = Math.max(.4, (h.distance - d) / pace);
        this.events.push({ type: 'land', hazard: h });
      }
      if ((h.state === 'flying' || h.state === 'armed') && freezeActive) {
        h.state = 'frozen';
        this.events.push({ type: 'freeze', hazard: h });
        continue;
      }
      if (h.state === 'armed') this.resolveArmed(h, probe, before, d, pace, pursuit);
      // 回收：已经跑过很远或者过期。
      const behind = d - h.distance;
      const done = h.state === 'exploded' || h.state === 'frozen' || h.state === 'spent';
      if ((done && this.clock - Math.min(h.explodedAt, this.clock) > 1.6 && behind > 6) || behind > 40) this.hazards.splice(i, 1);
    }

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (d - b.distance > 4) { this.bubbles.splice(i, 1); continue; }
      const top = probe.feetY + probe.height;
      const dy = b.y - Math.min(top, Math.max(probe.feetY + .3, b.y));
      if ((b.x - probe.lateral) ** 2 + dy ** 2 + (b.distance - d) ** 2 > BOX_LOOT.rewardRadius ** 2) continue;
      if (this.rewardCount >= BOX_LOOT.rewardLimit) {
        if (!(b as RewardBubble & { warned?: boolean }).warned) { (b as RewardBubble & { warned?: boolean }).warned = true; this.events.push({ type: 'reward-full', bubble: b }); }
        continue;
      }
      this.bubbles.splice(i, 1);
      const slot = this.slots.find(s => s.kind === b.kind);
      if (slot) slot.count++;
      else this.slots.push({ kind: b.kind, count: 1 });
      this.events.push({ type: 'reward-pick', bubble: b });
    }
  }

  private resolveArmed(h: HazardEntity, probe: RunnerProbe, before: number, d: number, pace: number, pursuit: PursuitState): void {
    const spec = HAZARDS[h.kind];
    if (h.kind === 'arrow') {
      // 箭矢留在路上 10 s，踩上去（没跳）就被电网拖慢；跳过去没事。
      if (this.clock - h.landAt > BOX_LOOT.arrowSeconds) { h.state = 'spent'; h.explodedAt = this.clock; return; }
      if (before < h.distance && d >= h.distance - .2 && Math.abs(probe.lateral - h.x) < spec.radius && probe.feetY < .55) {
        h.state = 'exploded';
        h.explodedAt = this.clock;
        h.hitResult = pursuit.applyHit(HIT_KIND[h.kind], 'hazard');
        this.events.push({ type: 'explode', hazard: h, result: h.hitResult });
      }
      return;
    }
    const ahead = h.distance - d;
    // 三连手炮：到脚下才炸，所以能跳过去；其余：角色即将到达时引爆（不能跳过）。
    const trigger = h.kind === 'cannon' ? ahead <= 1.1 : ahead <= Math.max(2.2, pace * .2);
    // 角色停住（晕倒）时不会无限等：落地后按原定时间再加 2.5 s 也会自爆。
    const expired = this.clock - h.landAt > h.fuseTotal + 2.5;
    if (!trigger && !expired) return;
    h.state = 'exploded';
    h.explodedAt = this.clock;
    let inside: boolean;
    if (h.kind === 'cannon') inside = ahead > -1.5 && probe.feetY < .55;
    else if (spec.cover === 'pair') inside = Math.abs(probe.lateral - h.x) <= PLAYER.laneX[2] / 2 + .8 && ahead < 6;
    else inside = Math.abs(probe.lateral - h.x) <= 1.05 && ahead < 6;
    const result = inside ? pursuit.applyHit(HIT_KIND[h.kind], h.kind === 'cannon' ? 'cannon' : 'hazard') : 'miss';
    h.hitResult = result;
    this.events.push({ type: 'explode', hazard: h, result });
  }

  /** 冰封：把前方所有还没炸的阻碍道具冻住。 */
  freezeAll(): void {
    for (const h of this.hazards) {
      if (h.state !== 'flying' && h.state !== 'armed' && h.state !== 'pending') continue;
      if (h.state === 'pending') {
        h.state = 'frozen';
        h.explodedAt = this.clock;
        continue;
      }
      h.state = 'frozen';
      h.explodedAt = this.clock;
      this.events.push({ type: 'freeze', hazard: h });
    }
  }

  /** 使用右侧道具栏第 index 格；返回用掉的种类。 */
  useSlot(index: number): RewardKind | null {
    const slot = this.slots[index];
    if (!slot) return null;
    slot.count--;
    if (slot.count <= 0) this.slots.splice(index, 1);
    this.events.push({ type: 'reward-use', kind: slot.kind });
    return slot.kind;
  }

  drain(): LootEvent[] { return this.events.splice(0); }

  snapshot() {
    return {
      hazards: this.hazards.map(h => ({ kind: h.kind, state: h.state, ahead: +(h.distance - (this.previousDistance || 0)).toFixed(1), x: h.x, result: h.hitResult })),
      bubbles: this.bubbles.map(b => b.kind), slots: this.slots.map(s => `${s.kind}×${s.count}`), clearCharges: this.clearHazardCharges,
    };
  }
}

import { PLAYER } from '../config/rules';
import type { ColliderBox, ObstacleEntity } from './model';

export type NearMissKind = 'lane' | 'jump' | 'roll';

export interface NearMissEvent {
  obstacleId: number;
  kind: NearMissKind;
  /** 跑道逻辑横向移动方向（+1 = 变道向屏幕左，-1 = 变道向屏幕右，0 = 垂直闪避）。 */
  lateralDir: -1 | 0 | 1;
  /** 屏幕坐标系下的闪避方向（-1 = 向左，+1 = 向右，0 = 跳/滑垂直闪避）。 */
  screenDir: -1 | 0 | 1;
  lateral: number;
  distance: number;
  feetY: number;
  obstacleX: number;
  obstacleTopY: number;
  leadSeconds: number;
  ultraClose: boolean;
  streak: number;
  tier: 1 | 2 | 3;
  points: number;
  chargeGain: number;
}

export interface NearMissRunnerProbe {
  lateral: number;
  feetY: number;
  height: number;
  distance: number;
  isRolling: boolean;
  isAirborne: boolean;
  jumpCount: number;
}

interface PendingCandidate {
  obstacleId: number;
  kind: NearMissKind;
  lateralDir: -1 | 0 | 1;
  frontDist: number;
  backDist: number;
  boxCenterX: number;
  boxHx: number;
  boxMinY: number;
  boxMaxY: number;
  leadSeconds: number;
  age: number;
}

export const NEAR_MISS_RULES = {
  /** 极限闪避触发窗口：距离障碍前缘 < 0.35s 内做出变道 / 起跳 / 翻滚动作。 */
  windowSeconds: 0.35,
  /** 贴身惊险档阈值（秒）：更炫的拟声词与额外连击奖励。 */
  ultraCloseSeconds: 0.18,
  /** 连击维持窗口（秒）。 */
  comboWindowSeconds: 5.5,
  /** 防止同一排双障碍同一帧连发两次叠字。 */
  minEmitCooldown: 0.16,
  /** 小值几十分加分（25 / 35 / 45，直接在分数板显示紧凑加分效果）。 */
  basePoints: 25,
  streakStepPoints: 10,
  maxStreakPointSteps: 2,
  /** 大招充能额度：随局内难度平滑递增 2% ~ 3%（0.02 ~ 0.03）。 */
  minCharge: 0.02,
  maxCharge: 0.03,
  /** 仅用于角色脚底速度线收尾的短促视觉尾韵（不改实际奔跑速度）。 */
  fxTrailDuration: 0.36,
} as const;

const RUNNER_RADIUS = 0.35;

function boxSpan(obstacle: ObstacleEntity, box: ColliderBox) {
  const boxDistance = obstacle.distance - box.z;
  return {
    frontDist: boxDistance - box.hz,
    backDist: boxDistance + box.hz,
    centerX: obstacle.x + box.x,
    hx: box.hx,
    minY: box.y - box.hy,
    maxY: box.y + box.hy,
  };
}

/**
 * 极限闪避（Near-Miss）核心判定与加速/连击/充能状态机。
 *
 * 工作流：
 * 1. 当角色在障碍物前 `< 0.35s` 极限窗口内执行变道、起跳或翻滚动作时登记候选；
 * 2. 角色无碰撞地掠过障碍物危险面后立即确认，发放连击加分、大招充能与短促微加速；
 * 3. 若发生碰撞或被陷阱命中，立即清空相关候选并重置连击与微加速，绝不误判。
 */
export class NearMissTracker {
  count = 0;
  streak = 0;
  bestStreak = 0;
  totalBonusScore = 0;
  totalChargeGain = 0;
  lastKind: NearMissKind | null = null;
  lastLeadSeconds = 0;
  private comboRemaining = 0;
  private fxTrailTime = 0;
  private emitCooldown = 0;
  private readonly pending: PendingCandidate[] = [];
  private readonly credited = new Set<number>();
  private readonly events: NearMissEvent[] = [];

  get comboTimeRemaining(): number {
    return this.comboRemaining;
  }

  /** 0..1 的脚底速度线短促尾韵强度（纯视觉，不影响实际跑速）。 */
  get fxTrailIntensity(): number {
    if (this.fxTrailTime <= 0) return 0;
    const t = Math.max(0, Math.min(1, this.fxTrailTime / NEAR_MISS_RULES.fxTrailDuration));
    return t * t * (3 - 2 * t);
  }

  reset(): void {
    this.count = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.totalBonusScore = 0;
    this.totalChargeGain = 0;
    this.lastKind = null;
    this.lastLeadSeconds = 0;
    this.comboRemaining = 0;
    this.fxTrailTime = 0;
    this.emitCooldown = 0;
    this.pending.length = 0;
    this.credited.clear();
    this.events.length = 0;
  }

  /** 角色发起变道：检查原车道前方 `< 0.35s` 内是否存在同高度阻挡障碍。 */
  onLaneChange(
    fromLateral: number,
    toLateral: number,
    feetY: number,
    height: number,
    distance: number,
    speed: number,
    obstacles: readonly ObstacleEntity[],
  ): void {
    const delta = toLateral - fromLateral;
    if (Math.abs(delta) < 0.05) return;
    const lateralDir: -1 | 1 = delta > 0 ? 1 : -1;
    const safeSpeed = Math.max(1, speed);
    const runnerTop = feetY + height;

    for (const obstacle of obstacles) {
      if (this.credited.has(obstacle.id) || obstacle.chariot?.hitRunner) continue;
      const closingSpeed = safeSpeed + (obstacle.chariot?.speed ?? 0);
      const windowSec = obstacle.chariot ? NEAR_MISS_RULES.windowSeconds * 1.28 : NEAR_MISS_RULES.windowSeconds;
      if (obstacle.distance < distance - 3.5 || obstacle.distance > distance + closingSpeed * windowSec + 4.5) continue;

      let best: PendingCandidate | null = null;
      for (const box of obstacle.boxes) {
        const span = boxSpan(obstacle, box);
        // 必须在原车道上确实会撞到
        if (Math.abs(span.centerX - fromLateral) > span.hx + RUNNER_RADIUS + 0.14) continue;
        // 必须与角色当前高度有交集（避免误判正在滑过的横梁或已跳过的低箱）
        if (span.maxY <= feetY + 0.10 || span.minY >= runnerTop - 0.08) continue;
        // 不能已经完全越过障碍后缘
        if (distance > span.backDist + 0.35) continue;

        const leadSeconds = (span.frontDist - distance - RUNNER_RADIUS) / closingSpeed;
        if (leadSeconds > windowSec || leadSeconds < -0.14) continue;

        if (!best || leadSeconds < best.leadSeconds) {
          best = {
            obstacleId: obstacle.id,
            kind: 'lane',
            lateralDir,
            frontDist: span.frontDist,
            backDist: span.backDist,
            boxCenterX: span.centerX,
            boxHx: span.hx,
            boxMinY: span.minY,
            boxMaxY: span.maxY,
            leadSeconds: Math.max(0, leadSeconds),
            age: 0,
          };
        }
      }
      if (best) this.upsertPending(best);
    }
  }

  /** 角色起跳：检查本车道前方 `< 0.35s` 内是否存在可跃过的低/中矮障碍。 */
  onJump(
    lateral: number,
    feetY: number,
    distance: number,
    speed: number,
    obstacles: readonly ObstacleEntity[],
  ): void {
    const safeSpeed = Math.max(1, speed);

    for (const obstacle of obstacles) {
      if (this.credited.has(obstacle.id)) continue;
      if (obstacle.distance < distance - 2.5 || obstacle.distance > distance + safeSpeed * NEAR_MISS_RULES.windowSeconds + 4.5) continue;

      let best: PendingCandidate | null = null;
      for (const box of obstacle.boxes) {
        const span = boxSpan(obstacle, box);
        if (Math.abs(span.centerX - lateral) > span.hx + RUNNER_RADIUS + 0.16) continue;
        // 地面可越过型障碍（低箱、保险箱、已坍塌木箱等），排除高空纯横梁与不可跳过的高墙
        if (span.minY > feetY + 0.45 || span.maxY <= feetY + 0.25 || span.maxY > 2.65) continue;
        if (distance > span.backDist + 0.2) continue;

        const leadSeconds = (span.frontDist - distance - RUNNER_RADIUS) / safeSpeed;
        if (leadSeconds > NEAR_MISS_RULES.windowSeconds || leadSeconds < -0.06) continue;

        if (!best || leadSeconds < best.leadSeconds) {
          best = {
            obstacleId: obstacle.id,
            kind: 'jump',
            lateralDir: 0,
            frontDist: span.frontDist,
            backDist: span.backDist,
            boxCenterX: span.centerX,
            boxHx: span.hx,
            boxMinY: span.minY,
            boxMaxY: span.maxY,
            leadSeconds: Math.max(0, leadSeconds),
            age: 0,
          };
        }
      }
      if (best) this.upsertPending(best);
    }
  }

  /** 角色翻滚/下滑（含空中急坠翻滚）：检查本车道前方 `< 0.35s` 内是否存在需下滑穿过的头顶横梁。 */
  onRoll(
    lateral: number,
    distance: number,
    speed: number,
    obstacles: readonly ObstacleEntity[],
  ): void {
    const safeSpeed = Math.max(1, speed);

    for (const obstacle of obstacles) {
      if (this.credited.has(obstacle.id)) continue;
      if (obstacle.distance < distance - 2.5 || obstacle.distance > distance + safeSpeed * NEAR_MISS_RULES.windowSeconds + 4.5) continue;

      let best: PendingCandidate | null = null;
      for (const box of obstacle.boxes) {
        const span = boxSpan(obstacle, box);
        if (Math.abs(span.centerX - lateral) > span.hx + RUNNER_RADIUS + 0.18) continue;
        // 头顶阻挡但滑行可穿过（如 highFrame / rack 货架滑行通道，boxMinY ≈ 1.5m）
        if (span.minY < PLAYER.slideHeight - 0.08 || span.minY >= PLAYER.normalHeight + 0.06) continue;
        if (distance > span.backDist + 0.2) continue;

        const leadSeconds = (span.frontDist - distance - RUNNER_RADIUS) / safeSpeed;
        if (leadSeconds > NEAR_MISS_RULES.windowSeconds || leadSeconds < -0.06) continue;

        if (!best || leadSeconds < best.leadSeconds) {
          best = {
            obstacleId: obstacle.id,
            kind: 'roll',
            lateralDir: 0,
            frontDist: span.frontDist,
            backDist: span.backDist,
            boxCenterX: span.centerX,
            boxHx: span.hx,
            boxMinY: span.minY,
            boxMaxY: span.maxY,
            leadSeconds: Math.max(0, leadSeconds),
            age: 0,
          };
        }
      }
      if (best) this.upsertPending(best);
    }
  }

  /** 发生障碍碰撞或被陷阱命中：清空候选并中断连击。 */
  onImpact(obstacleId?: number): void {
    if (obstacleId !== undefined) this.credited.add(obstacleId);
    this.pending.length = 0;
    this.streak = 0;
    this.comboRemaining = 0;
    this.fxTrailTime = 0;
  }

  /** 逐子步推进：当角色无碰撞地掠过障碍前缘时确认极限闪避并发放奖励。 */
  update(
    dt: number,
    probe: NearMissRunnerProbe,
    obstacles: readonly ObstacleEntity[],
    difficulty = 0,
  ): void {
    if (this.emitCooldown > 0) this.emitCooldown = Math.max(0, this.emitCooldown - dt);
    if (this.fxTrailTime > 0) this.fxTrailTime = Math.max(0, this.fxTrailTime - dt);
    if (this.comboRemaining > 0) {
      this.comboRemaining = Math.max(0, this.comboRemaining - dt);
      if (this.comboRemaining <= 0) this.streak = 0;
    }

    for (let i = this.pending.length - 1; i >= 0; i--) {
      const cand = this.pending[i];
      cand.age += dt;
      if (this.credited.has(cand.obstacleId) || cand.age > 0.95 || probe.distance > cand.backDist + 2.4) {
        this.pending.splice(i, 1);
        continue;
      }

      // 确认该障碍仍存在于场景中（若已被燃烧弹清场则不算极限闪避）
      let live: ObstacleEntity | undefined;
      for (const obs of obstacles) {
        if (obs.id === cand.obstacleId) {
          live = obs;
          break;
        }
      }
      if (!live) {
        this.pending.splice(i, 1);
        continue;
      }
      if (live.chariot && live.boxes.length > 0) {
        if (live.chariot.hitRunner) {
          this.pending.splice(i, 1);
          continue;
        }
        const liveSpan = boxSpan(live, live.boxes[0]);
        cand.frontDist = liveSpan.frontDist;
        cand.backDist = liveSpan.backDist;
      }

      const depth = Math.max(0.25, cand.backDist - cand.frontDist);
      const confirmDist =
        cand.kind === 'lane'
          ? cand.frontDist - 0.18
          : cand.kind === 'roll'
            ? cand.frontDist - 0.05
            : cand.frontDist + Math.min(0.32, depth * 0.35);

      if (probe.distance < confirmDist) continue;

      let cleared = false;
      if (cand.kind === 'lane') {
        cleared = Math.abs(cand.boxCenterX - probe.lateral) > cand.boxHx + RUNNER_RADIUS - 0.04;
      } else if (cand.kind === 'jump') {
        const withinLane = Math.abs(cand.boxCenterX - probe.lateral) <= cand.boxHx + RUNNER_RADIUS + 0.55;
        cleared = withinLane && (probe.feetY > 0.22 || probe.isAirborne || probe.jumpCount > 0);
      } else {
        const withinLane = Math.abs(cand.boxCenterX - probe.lateral) <= cand.boxHx + RUNNER_RADIUS + 0.35;
        cleared = withinLane && probe.isRolling;
      }

      if (!cleared) {
        if (probe.distance > cand.backDist + 0.3) this.pending.splice(i, 1);
        continue;
      }

      this.pending.splice(i, 1);
      this.credited.add(cand.obstacleId);
      if (this.emitCooldown > 0) continue;
      this.emit(cand, probe, difficulty);
    }

    // 避免长局 credited 集合无限增长（只清理距离已经很远被移除的 id）
    if (this.credited.size > 160) {
      const aliveIds = new Set<number>();
      for (const obs of obstacles) aliveIds.add(obs.id);
      for (const id of this.credited) {
        if (!aliveIds.has(id)) this.credited.delete(id);
      }
    }
  }

  private upsertPending(candidate: PendingCandidate): void {
    const existing = this.pending.find((item) => item.obstacleId === candidate.obstacleId);
    if (existing) {
      if (candidate.leadSeconds < existing.leadSeconds) {
        Object.assign(existing, candidate);
      }
      return;
    }
    this.pending.push(candidate);
  }

  private emit(cand: PendingCandidate, probe: NearMissRunnerProbe, difficulty: number): void {
    this.count += 1;
    this.streak = this.comboRemaining > 0 ? this.streak + 1 : 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.comboRemaining = NEAR_MISS_RULES.comboWindowSeconds;
    this.emitCooldown = NEAR_MISS_RULES.minEmitCooldown;

    const ultraClose = cand.leadSeconds <= NEAR_MISS_RULES.ultraCloseSeconds;
    const clampedDiff = Math.max(0, Math.min(1, difficulty));
    const pointSteps = Math.min(NEAR_MISS_RULES.maxStreakPointSteps, this.streak - 1);
    const points = NEAR_MISS_RULES.basePoints + pointSteps * NEAR_MISS_RULES.streakStepPoints;
    const chargeGain =
      NEAR_MISS_RULES.minCharge + (NEAR_MISS_RULES.maxCharge - NEAR_MISS_RULES.minCharge) * clampedDiff;

    this.fxTrailTime = NEAR_MISS_RULES.fxTrailDuration;
    this.totalBonusScore += points;
    this.totalChargeGain += chargeGain;
    this.lastKind = cand.kind;
    this.lastLeadSeconds = cand.leadSeconds;

    const tier: 1 | 2 | 3 =
      this.streak >= 4 || (ultraClose && this.streak >= 3)
        ? 3
        : this.streak >= 2 || ultraClose
          ? 2
          : 1;
    // 屏幕方向与逻辑 lateral 相反：lateral +1 为屏幕左(-1)，lateral -1 为屏幕右(+1)
    const screenDir: -1 | 0 | 1 = cand.lateralDir === 0 ? 0 : cand.lateralDir > 0 ? -1 : 1;

    this.events.push({
      obstacleId: cand.obstacleId,
      kind: cand.kind,
      lateralDir: cand.lateralDir,
      screenDir,
      lateral: probe.lateral,
      distance: probe.distance,
      feetY: probe.feetY,
      obstacleX: cand.boxCenterX,
      obstacleTopY: cand.boxMaxY,
      leadSeconds: +cand.leadSeconds.toFixed(3),
      ultraClose,
      streak: this.streak,
      tier,
      points,
      chargeGain,
    });
  }

  drain(): NearMissEvent[] {
    return this.events.splice(0, this.events.length);
  }

  snapshot() {
    return {
      count: this.count,
      streak: this.streak,
      bestStreak: this.bestStreak,
      comboRemaining: +this.comboRemaining.toFixed(3),
      lastKind: this.lastKind,
      lastLeadSeconds: +this.lastLeadSeconds.toFixed(3),
      totalBonusScore: this.totalBonusScore,
      totalChargeGain: +this.totalChargeGain.toFixed(3),
      pending: this.pending.length,
    };
  }
}

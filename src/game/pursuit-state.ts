import { CHASE, CHASER_STATUS, LULU_SHELL, RUNNER_STATUS } from '../config/chase-rules';

/**
 * 2026-11-13 距离追赶（覆盖 v2 的“碰撞两次 / 逼近期被抓”）。
 *
 * 疾风不再一直跟在身后：开局在 100 m 外，按自己的速度曲线追；角色的速度被受击、增益改写，
 * 两者的路线距离差就是追击距离，差到 `CHASE.captureGap` 以内即被抓（特特被动可抵消第一次）。
 * 纯模拟时钟规则，不碰渲染；类名保留 `PursuitState`，`captured / hitVersion / threatened` 沿用旧接口。
 */
export type RunnerStatusKind = 'stumble' | 'knockC4' | 'knockGrenade' | 'stunChariot' | 'shock' | 'web' | 'emp';
export type MarkerKind = 'frost' | 'web' | 'fire' | 'toy';
export type ChaserHoldKind = MarkerKind | 'shell';
export interface ChaseShell { distance: number; lateral: number; launchedAt: number; origin: number; initialGap: number }
export type HitSource = 'obstacle' | 'hazard' | 'spike' | 'cannon' | 'chariot';
export type HitResult = 'ignored' | 'immune' | 'shield' | 'hit';

export interface ChaseMarker { id: number; kind: MarkerKind; distance: number; placedAt: number }
export interface RunnerStatus { kind: RunnerStatusKind; started: number; until: number }

export type PursuitEvent =
  | { type: 'hit'; kind: RunnerStatusKind; source: HitSource }
  | { type: 'blocked'; by: 'immune' | 'shield'; kind: RunnerStatusKind }
  | { type: 'marker'; marker: ChaseMarker }
  | { type: 'shell-hit' | 'shell-burst'; distance: number }
  | { type: 'chaser-free'; kind: ChaserHoldKind }
  | { type: 'revive' }
  | { type: 'capture' };

const DEBUFF_ORDER: RunnerStatusKind[] = ['knockGrenade', 'stunChariot', 'knockC4', 'shock', 'web', 'emp', 'stumble'];

export class PursuitState {
  /** 旧接口：受击后的短暂无敌（同一次碰撞不重复算）。 */
  static readonly invulnerableSeconds = 1.2;
  hitVersion = 0;
  captured = false;
  protectionRemaining = 0;
  /** Ignore new hits while the rage camera takes over and briefly after release. */
  rageProtected = false;
  /** 跑局秒数（本类自己的模拟时钟）。 */
  clock = 0;
  chaserDistance = -Infinity;
  chaserSpeed = 0;
  gap: number = CHASE.startGap;
  shields = 0;
  /** 特特被动：放过一次大招后亮起，第一次被抓时消耗。 */
  reviveArmed = false;
  reviveUsed = false;
  readonly statuses: RunnerStatus[] = [];
  readonly markers: ChaseMarker[] = [];
  chaserHold: { kind: ChaserHoldKind; started: number; until: number } | null = null;
  private chaserSlow: { factor: number; until: number } | null = null;
  private immuneUntil = 0;
  private roseUntil = 0;
  chaseShell: ChaseShell | null = null;
  private shellBurstAt = Infinity;
  private shellSlowUntil = 0;
  private gadgetLockUntil = 0;
  private graceUntil = 0;
  private smoothFactor = 1;
  private nextMarker = 0;
  private started = false;
  private readonly contacted = new Set<number>();
  private readonly events: PursuitEvent[] = [];

  get threatened(): boolean { return this.started && !this.captured && this.gap < CHASE.revealGap; }
  /** 旧 debug 字段：现在就是距离。 */
  get threatRemaining(): number { return this.gap; }
  get immuneRemaining(): number { return Math.max(0, this.immuneUntil - this.clock); }
  get roseRemaining(): number { return Math.max(0, this.roseUntil - this.clock); }
  get gadgetLockRemaining(): number { return Math.max(0, this.gadgetLockUntil - this.clock); }
  get chaserHoldRemaining(): number { return this.chaserHold ? Math.max(0, this.chaserHold.until - this.clock) : 0; }
  get chaserSlowRemaining(): number { return Math.max(0, Math.max(this.chaserSlow?.until ?? 0, this.shellSlowUntil) - this.clock); }
  get exposed(): boolean { return this.statusRemaining('web') > 0; }

  /** 角色当前速度倍率（已平滑）。 */
  get speedFactor(): number { return this.smoothFactor; }

  /** 当前最显眼的负面状态（动画、特效、HUD 用）。 */
  get dominant(): (RunnerStatus & { age: number; total: number }) | null {
    for (const kind of DEBUFF_ORDER) {
      const status = this.statuses.find(s => s.kind === kind && s.until > this.clock);
      if (status) return { ...status, age: this.clock - status.started, total: status.until - status.started };
    }
    return null;
  }

  statusRemaining(kind: RunnerStatusKind): number {
    let left = 0;
    for (const s of this.statuses) if (s.kind === kind) left = Math.max(left, s.until - this.clock);
    return left;
  }

  get knockedOut(): boolean {
    return this.statusRemaining('knockC4') > 0
      || this.statusRemaining('knockGrenade') > 0
      || this.statusRemaining('stunChariot') > 0;
  }

  begin(playerDistance: number): void {
    this.started = true;
    this.chaserDistance = playerDistance - CHASE.startGap;
    this.gap = CHASE.startGap;
  }

  private targetFactor(): number {
    let factor = 1;
    for (const s of this.statuses) {
      if (s.until <= this.clock) continue;
      factor = Math.min(factor, RUNNER_STATUS[s.kind].speed);
    }
    if (this.roseRemaining > 0 && factor >= 1) factor = 1;
    return factor;
  }

  boostFactor(roseSpeed: number): number {
    return this.roseRemaining > 0 ? roseSpeed : 1;
  }

  chaserBaseSpeed(runTime: number): number {
    return Math.min(CHASE.chaserMaxSpeed, CHASE.chaserStartSpeed + CHASE.chaserSpeedPerSecond * runTime);
  }

  tick(dt: number, playerDistance: number, runTime: number): void {
    if (this.captured || !this.started) return;
    this.clock += dt;
    this.protectionRemaining = Math.max(0, this.protectionRemaining - dt);
    for (let i = this.statuses.length - 1; i >= 0; i--) {
      if (this.statuses[i].until <= this.clock) {
        const ended = this.statuses.splice(i, 1)[0];
        if (ended.kind === 'knockC4' || ended.kind === 'knockGrenade' || ended.kind === 'stunChariot') {
          this.graceUntil = this.clock + RUNNER_STATUS.recoverGraceSeconds;
        }
      }
    }
    // 速度倍率在 0.12 s 左右的时间常数里跟随目标：受击瞬间不是一帧刹停，起身也不是瞬间满速。
    const target = this.targetFactor();
    const rate = target < this.smoothFactor ? 14 : 4.5;
    this.smoothFactor += (target - this.smoothFactor) * (1 - Math.exp(-dt * rate));
    if (Math.abs(target - this.smoothFactor) < .002) this.smoothFactor = target;

    this.moveChaser(dt, runTime);
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const marker = this.markers[i];
      if (this.chaserDistance < marker.distance) continue;
      this.markers.splice(i, 1);
      this.triggerMarker(marker);
    }
    this.gap = playerDistance - this.chaserDistance;
    if (this.gap <= CHASE.captureGap) {
      if (this.reviveArmed && !this.reviveUsed) {
        this.reviveUsed = true;
        this.holdChaser('web');
        this.chaserDistance = Math.min(this.chaserDistance, playerDistance - CHASE.captureGap - .1);
        this.gap = playerDistance - this.chaserDistance;
        this.events.push({ type: 'revive' });
      } else {
        this.captured = true;
        this.hitVersion++;
        this.events.push({ type: 'capture' });
      }
    }
  }

  /** 撞到场景障碍：踉跄 2 s（激素枪 / 无人机都不挡）。 */
  impact(id: number): 'ignored' | 'stumble' {
    if (this.captured || this.rageProtected || this.contacted.has(id)) return 'ignored';
    this.contacted.add(id);
    if (this.protectionRemaining > 0) return 'ignored';
    this.hitVersion++;
    this.protectionRemaining = PursuitState.invulnerableSeconds;
    this.addStatus('stumble');
    this.events.push({ type: 'hit', kind: 'stumble', source: 'obstacle' });
    return 'stumble';
  }

  /**
   * 撞到德穆兰战车：触发 4 s 倒地晕眩不可移动。
   * - 激素枪免疫（不消耗）或医疗无人机护盾（消耗 1 层）可挡下；
   * - 已倒地晕眩期间、起身后 0.8 s 保护期内、氮氮暴走期间均免疫再次撞击。
   */
  chariotImpact(id: number): HitResult {
    if (this.captured || this.rageProtected || this.contacted.has(id)) return 'ignored';
    this.contacted.add(id);
    if (this.knockedOut || this.clock < this.graceUntil) return 'ignored';
    if (this.immuneRemaining > 0) {
      this.events.push({ type: 'blocked', by: 'immune', kind: 'stunChariot' });
      return 'immune';
    }
    if (this.shields > 0) {
      this.shields--;
      this.events.push({ type: 'blocked', by: 'shield', kind: 'stunChariot' });
      return 'shield';
    }
    this.hitVersion++;
    this.addStatus('stunChariot');
    this.events.push({ type: 'hit', kind: 'stunChariot', source: 'chariot' });
    return 'hit';
  }

  /**
   * 阻碍道具 / 电刺命中。激素枪期间免疫（不消耗），否则医疗无人机叠层挡一次；
   * 三连手炮的踉跄同样算阻碍道具，可以被挡。
   */
  applyHit(kind: RunnerStatusKind, source: HitSource): HitResult {
    if (this.captured || this.rageProtected) return 'ignored';
    if (this.clock < this.graceUntil && (kind === 'knockC4' || kind === 'knockGrenade')) return 'ignored';
    if (this.immuneRemaining > 0) {
      this.events.push({ type: 'blocked', by: 'immune', kind });
      return 'immune';
    }
    if (this.shields > 0) {
      this.shields--;
      this.events.push({ type: 'blocked', by: 'shield', kind });
      return 'shield';
    }
    this.hitVersion++;
    this.addStatus(kind);
    if (kind === 'emp') this.gadgetLockUntil = Math.max(this.gadgetLockUntil, this.clock + RUNNER_STATUS.emp.seconds + RUNNER_STATUS.emp.gadgetLockSeconds);
    this.events.push({ type: 'hit', kind, source });
    return 'hit';
  }

  private addStatus(kind: RunnerStatusKind): void {
    const seconds = RUNNER_STATUS[kind].seconds;
    const existing = this.statuses.find(s => s.kind === kind && s.until > this.clock);
    if (existing) { existing.until = Math.max(existing.until, this.clock + seconds); return; }
    // 晕倒会顶掉正在播放的踉跄 / 迟缓：同时只演一种倒地。
    if (kind === 'knockC4' || kind === 'knockGrenade' || kind === 'stunChariot') {
      for (let i = this.statuses.length - 1; i >= 0; i--) if (this.statuses[i].kind === 'stumble') this.statuses.splice(i, 1);
    }
    this.statuses.push({ kind, started: this.clock, until: this.clock + seconds });
  }

  grantImmunity(seconds: number): void { this.immuneUntil = Math.max(this.immuneUntil, this.clock) + seconds; }
  grantRose(seconds: number): void { this.roseUntil = Math.max(this.roseUntil, this.clock) + seconds; }
  addShield(): void { this.shields++; }
  armRevive(): void { this.reviveArmed = true; }

  launchChaseShell(distance: number, lateral: number): void {
    if (!this.started || this.captured) return;
    this.chaseShell = { distance, lateral, launchedAt: this.clock, origin: distance, initialGap: distance - this.chaserDistance };
  }

  private moveChaser(dt: number, runTime: number): void {
    const base = this.chaserBaseSpeed(runTime) * (this.exposed ? RUNNER_STATUS.web.exposedChaserBoost : 1);
    let at = this.clock - dt;
    // Split at the impact and expiry boundaries so the two timers share the
    // same impact time on both fast and slow frames.
    while (true) {
      if (this.chaserHold && at >= this.chaserHold.until) {
        this.events.push({ type: 'chaser-free', kind: this.chaserHold.kind });
        this.chaserHold = null;
      }
      if (this.chaserSlow && at >= this.chaserSlow.until) this.chaserSlow = null;
      if (at >= this.shellBurstAt) {
        this.shellBurstAt = Infinity;
        this.holdChaser('shell', at);
        this.events.push({ type: 'shell-burst', distance: this.chaserDistance });
      }
      const shell = this.chaseShell;
      if (shell && shell.distance <= this.chaserDistance + 1e-7) {
        this.chaseShell = null;
        this.shellSlowUntil = at + LULU_SHELL.slowSeconds;
        this.shellBurstAt = at + LULU_SHELL.secondBurstDelay;
        this.events.push({ type: 'shell-hit', distance: this.chaserDistance });
      }
      const shellSlow = at < this.shellSlowUntil;
      const factor = Math.min(this.chaserSlow?.factor ?? 1, shellSlow ? LULU_SHELL.slowFactor : 1);
      this.chaserSpeed = this.chaserHold ? 0 : base * factor;
      if (at >= this.clock) break;
      const crossing = this.chaseShell
        ? at + (this.chaseShell.distance - this.chaserDistance) / (LULU_SHELL.speed + this.chaserSpeed)
        : Infinity;
      const to = Math.min(this.clock, crossing, this.shellBurstAt, this.chaserHold?.until ?? Infinity,
        this.chaserSlow?.until ?? Infinity, shellSlow ? this.shellSlowUntil : Infinity);
      if (this.chaseShell) this.chaseShell.distance -= LULU_SHELL.speed * (to - at);
      this.chaserDistance += this.chaserSpeed * (to - at);
      at = to;
    }
  }

  addMarker(kind: MarkerKind, distance: number): ChaseMarker {
    const marker = { id: ++this.nextMarker, kind, distance, placedAt: this.clock };
    this.markers.push(marker);
    return marker;
  }

  private triggerMarker(marker: ChaseMarker): void {
    this.holdChaser(marker.kind);
    this.events.push({ type: 'marker', marker });
  }

  holdChaser(kind: ChaserHoldKind, at = this.clock): void {
    const spec = CHASER_STATUS[kind];
    const until = at + spec.stopSeconds;
    if (!this.chaserHold || this.chaserHold.until < until) this.chaserHold = { kind, started: at, until };
    if ('slowFactor' in spec) {
      const slowUntil = until + spec.slowSeconds;
      const live = this.chaserSlow && this.chaserSlow.until > this.clock ? this.chaserSlow : null;
      this.chaserSlow = { factor: Math.min(spec.slowFactor, live?.factor ?? 1), until: Math.max(slowUntil, live?.until ?? 0) };
    }
  }

  drain(): PursuitEvent[] { return this.events.splice(0); }

  reset(): void {
    this.hitVersion = 0; this.captured = false; this.protectionRemaining = 0; this.rageProtected = false; this.clock = 0;
    this.chaserDistance = -Infinity; this.chaserSpeed = 0; this.gap = CHASE.startGap; this.shields = 0;
    this.reviveArmed = false; this.reviveUsed = false; this.statuses.length = 0; this.markers.length = 0;
    this.chaserHold = null; this.chaserSlow = null; this.immuneUntil = 0; this.roseUntil = 0;
    this.chaseShell = null; this.shellBurstAt = Infinity; this.shellSlowUntil = 0;
    this.gadgetLockUntil = 0; this.graceUntil = 0;
    this.smoothFactor = 1; this.nextMarker = 0; this.started = false;
    this.contacted.clear(); this.events.length = 0;
  }

  snapshot() {
    const d = this.dominant;
    return {
      gap: +this.gap.toFixed(2), chaserSpeed: +this.chaserSpeed.toFixed(2), speedFactor: +this.smoothFactor.toFixed(3),
      status: d ? { kind: d.kind, left: +(d.until - this.clock).toFixed(2) } : null,
      hold: this.chaserHold ? { kind: this.chaserHold.kind, left: +this.chaserHoldRemaining.toFixed(2) } : null,
      slow: this.chaserSlowRemaining > 0 ? {
        factor: Math.min(this.chaserSlow?.factor ?? 1, this.shellSlowUntil > this.clock ? LULU_SHELL.slowFactor : 1),
        left: +this.chaserSlowRemaining.toFixed(2),
      } : null,
      shell: this.chaseShell ? { distance: +this.chaseShell.distance.toFixed(2) } : null,
      markers: this.markers.map(m => ({ kind: m.kind, behind: +(this.chaserDistance - m.distance).toFixed(1) })),
      shields: this.shields, immune: +this.immuneRemaining.toFixed(2), rose: +this.roseRemaining.toFixed(2),
      gadgetLock: +this.gadgetLockRemaining.toFixed(2),
      revive: this.reviveArmed && !this.reviveUsed, captured: this.captured,
    };
  }
}

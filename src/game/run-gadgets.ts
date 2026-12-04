import { PLAYER } from '../config/rules';
import { gadgetId, gadgetRelease, RUN_GADGETS, RUN_GADGET_RULES as R, type GadgetUse, type RunGadgetId } from '../config/run-gadgets';
import { GADGET_PLUS, SPIKE, ULTIMATE } from '../config/chase-rules';
import type { ObstacleEntity, RunModel } from './model';
import type { RouteWorld } from './route';
export interface GadgetPickup {
  id: number;
  kind: RunGadgetId;
  x: number;
  y: number;
  distance: number;
}
export type GadgetEvent =
  | { type: 'warning' | 'spike-launch' | 'spike-impact' | 'spike-frozen' }
  | { type: 'spike-cancel'; kind: RunGadgetId }
  | { type: 'pickup'; pickup: GadgetPickup }
  | { type: 'use' | 'burst'; mode: GadgetUse; kind: RunGadgetId; at: number }
  | { type: 'clear'; obstacle: ObstacleEntity; points: number }
  | { type: 'ult'; kind: RunGadgetId; at: number }
  | { type: 'ult-release'; kind: RunGadgetId; at: number }
  | { type: 'charged' };
export type GadgetPhase = 'quiet' | 'warning' | 'flight';
/**
 * 角色专属道具 + 疾风电刺 + 充能大招（2026-11-13 规则）。
 *
 * - 电刺：预警 3.5 s 只是提示，**投出后、命中前的 2 s** 才能用专属道具反制。
 * - 平时三人都能主动用：氮氮向前冰封 8 s、鲁鲁向前燃烧清场、特特 Fever 翻倍 + 清掉之后 5 次盒子阻碍。
 * - 反制：氮氮后抛抵消；鲁鲁抵消 + 身后燃烧地段（疾风停 3 s）；特特抵消 + Fever 5 s。
 * - EMP 锁住专属道具 10 s（由 `PursuitState.gadgetLockRemaining` 给出，外面传进来）。
 */
export class RunGadgets {
  kind: RunGadgetId = 'nannan';
  inventory = 0;
  clock = 0;
  phase: GadgetPhase = 'quiet';
  readonly pickups: GadgetPickup[] = [];
  /** EMP 锁（秒），由 GameApp 每帧从追击状态写入。 */
  lockRemaining = 0;
  private readonly events: GadgetEvent[] = [];
  private phaseUntil: number = SPIKE.firstWarning;
  private pickupDistance = 0;
  private nextPickupId = 0;
  private initialized = false;
  private teachWarningAt = Infinity;
  private burnUntil = 0;
  private feverUntil = 0;
  private feverTotal: number = R.feverSeconds;
  private freezeUntil = 0;
  private casting: { mode: GadgetUse; at: number } | null = null;
  private ultCasting: { at: number; end: number } | null = null;
  private ultStarted = -Infinity;
  private chargeClock = 0;
  private wasCharged = false;
  private lastClearCount = 0;
  get remaining(): number { return Math.max(0, this.phaseUntil - this.clock); }
  get burnRemaining(): number { return Math.max(0, this.burnUntil - this.clock); }
  get feverRemaining(): number { return Math.max(0, this.feverUntil - this.clock); }
  get feverSeconds(): number { return this.feverTotal; }
  get freezeRemaining(): number { return Math.max(0, this.freezeUntil - this.clock); }
  get charge(): number { return Math.min(1, this.chargeClock / ULTIMATE.chargeSeconds); }
  set charge(value: number) { this.chargeClock = Math.max(0, Math.min(1, value)) * ULTIMATE.chargeSeconds; }
  get coinMultiplier(): number { return this.feverRemaining > 0 ? R.feverCoinMultiplier : 1; }
  get ultReady(): boolean { return this.charge >= 1 && !this.ultCasting && !this.casting; }
  /** 大招动作开始后的秒数（动作层用）；没在放大招时为 Infinity。 */
  get ultAge(): number { return this.clock - this.ultStarted; }
  get canCounter(): boolean { return this.phase === 'flight' && this.clock < this.phaseUntil; }
  get canUse(): boolean {
    if (!this.inventory || this.casting || this.ultCasting || this.lockRemaining > 0) return false;
    if (this.canCounter) return true;
    if (this.phase === 'flight') return false;
    if (this.kind === 'lulu') return this.burnRemaining <= 0;
    if (this.kind === 'tete') return this.feverRemaining <= 0;
    return this.freezeRemaining <= 0;
  }
  reset(character: string): void {
    this.kind = gadgetId(character);
    this.inventory = 0;
    this.clock = 0;
    this.phase = 'quiet';
    this.phaseUntil = SPIKE.firstWarning;
    this.pickupDistance = 0;
    this.nextPickupId = 0;
    this.initialized = false;
    this.teachWarningAt = Infinity;
    this.burnUntil = 0;
    this.feverUntil = 0;
    this.feverTotal = R.feverSeconds;
    this.freezeUntil = 0;
    this.casting = null;
    this.ultCasting = null;
    this.ultStarted = -Infinity;
    this.chargeClock = 0;
    this.wasCharged = false;
    this.lockRemaining = 0;
    this.lastClearCount = 0;
    this.pickups.length = 0;
    this.events.length = 0;
  }
  use(): GadgetUse | null {
    if (!this.canUse) return null;
    const mode: GadgetUse = this.canCounter ? 'counter' : 'active';
    this.inventory--;
    if (mode === 'counter') {
      // 反制在点击时立即生效（电刺作废），动作与爆炸照常播完。
      this.scheduleWarning();
      this.events.push({ type: 'spike-cancel', kind: this.kind });
      if (this.kind === 'tete') this.startFever(GADGET_PLUS.counterFeverSeconds);
    }
    const flight = this.kind === 'lulu' ? R.fireFlightSeconds
      : this.kind === 'tete' ? R.hiveFlightSeconds : R.frostFlightSeconds;
    this.casting = { mode, at: this.clock + gadgetRelease(this.kind, mode) + flight };
    this.events.push({ type: 'use', mode, kind: this.kind, at: this.clock });
    return mode;
  }
  /** 充能大招：满格才能放。真正的效果在出手帧（`ult-release`）由 GameApp 落地。 */
  useUltimate(): boolean {
    if (!this.ultReady) return false;
    this.chargeClock = 0;
    this.wasCharged = false;
    const spec = ULTIMATE[this.kind];
    this.ultStarted = this.clock;
    this.ultCasting = { at: this.clock + spec.releaseAt, end: this.clock + spec.castSeconds };
    this.events.push({ type: 'ult', kind: this.kind, at: this.clock });
    return true;
  }
  addCharge(fraction: number): void { this.chargeClock = Math.min(ULTIMATE.chargeSeconds, this.chargeClock + fraction * ULTIMATE.chargeSeconds); }
  private startFever(seconds: number): void {
    this.feverTotal = seconds;
    this.feverUntil = this.clock + seconds;
  }
  /**
   * @param canThreaten 锁定控制的路段暂缓电刺。
   */
  advance(dt: number, canThreaten: boolean): void {
    this.clock += dt;
    if (!this.ultCasting) this.chargeClock = Math.min(ULTIMATE.chargeSeconds, this.chargeClock + dt);
    if (this.charge >= 1 && !this.wasCharged) { this.wasCharged = true; this.events.push({ type: 'charged' }); }
    if (this.ultCasting && this.clock >= this.ultCasting.at && this.ultCasting.at > -Infinity) {
      this.events.push({ type: 'ult-release', kind: this.kind, at: this.ultCasting.at });
      this.ultCasting.at = -Infinity;
    }
    if (this.ultCasting && this.clock >= this.ultCasting.end) this.ultCasting = null;
    if (this.casting && this.clock >= this.casting.at) {
      const { mode, at } = this.casting;
      this.casting = null;
      if (mode === 'active' && this.kind === 'lulu') {
        this.burnUntil = at + R.burnSeconds;
        this.lastClearCount = 0;
      }
      if (mode === 'active' && this.kind === 'tete') this.startFever(GADGET_PLUS.activeFeverSeconds);
      if (mode === 'active' && this.kind === 'nannan') this.freezeUntil = at + GADGET_PLUS.freezeSeconds;
      this.events.push({ type: 'burst', mode, kind: this.kind, at });
    }
    if (this.phase === 'quiet') {
      if (!canThreaten || this.clock < Math.max(this.phaseUntil, this.teachWarningAt)) return;
      this.phase = 'warning';
      this.phaseUntil = this.clock + SPIKE.warningSeconds;
      this.events.push({ type: 'warning' });
    } else if (this.phase === 'warning' && this.clock >= this.phaseUntil) {
      this.phase = 'flight';
      this.phaseUntil += SPIKE.flightSeconds;
      this.events.push({ type: 'spike-launch' });
    } else if (this.phase === 'flight' && this.clock >= this.phaseUntil) {
      this.scheduleWarning();
      // 冰封期间投出的电刺被冻住、作废。
      this.events.push({ type: this.freezeRemaining > 0 ? 'spike-frozen' : 'spike-impact' });
    }
  }
  private scheduleWarning(): void {
    this.phase = 'quiet';
    this.phaseUntil = this.clock + SPIKE.repeatWarning;
  }
  /** Place only in a genuine playable gap, using the same route rules as obstacle rows. */
  placePickups(route: RouteWorld, model: RunModel): void {
    const d = route.distance;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (this.pickups[i].distance < d - 3) this.pickups.splice(i, 1);
    }
    if (!this.initialized) {
      this.initialized = true;
      this.pickupDistance = d + R.firstPickupLead;
    }
    if (this.pickups.length || this.pickupDistance > d + R.pickupSearchAhead) return;
    const start = Math.max(d + 11, this.pickupDistance);
    for (let at = start; at <= d + R.pickupSearchAhead; at += 3) {
      if (!route.canSpawn(at, 3)) continue;
      const laneOrder = this.nextPickupId === 0 ? [1, 0, 2] : this.nextPickupId % 2 ? [0, 1, 2] : [2, 1, 0];
      for (const lane of laneOrder) {
        const x = PLAYER.laneX[lane];
        const occupied = model.obstacles.some(o => o.collapse && Math.abs(o.distance - at) < 10
          || o.boxes.some(b => Math.abs(o.distance - b.z - at) < b.hz + 4 && Math.abs(o.x + b.x - x) < b.hx + 1.1));
        if (occupied || model.coins.some(c => !c.collected && Math.abs(c.distance - at) < 1.9 && Math.abs(c.x - x) < 1.25)) continue;
        this.pickups.push({ id: ++this.nextPickupId, kind: this.kind, x, y: 1.08, distance: at });
        if (!Number.isFinite(this.teachWarningAt)) this.teachWarningAt = this.clock + 4;
        this.pickupDistance = at + GADGET_PLUS.pickupSpacing;
        return;
      }
    }
  }
  collectAt(x: number, feet: number, height: number, distance: number): void {
    if (this.inventory >= GADGET_PLUS.inventoryLimit) return;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      const dy = p.y - Math.min(feet + height - 0.24, Math.max(feet + 0.24, p.y));
      if ((p.x - x) ** 2 + dy ** 2 + (p.distance - distance) ** 2 > R.pickupRadius ** 2) continue;
      this.pickups.splice(i, 1);
      this.inventory++;
      this.events.push({ type: 'pickup', pickup: p });
      break;
    }
  }
  clearAhead(model: RunModel, distance: number, movement: number): number {
    if (this.burnRemaining <= 0) return 0;
    let bonus = 0;
    for (let i = model.obstacles.length - 1; i >= 0; i--) {
      const obstacle = model.obstacles[i];
      if (!obstacle.boxes.length || obstacle.visual === 'demulanChariot') continue;
      const intersects = obstacle.boxes.some(box => {
        const center = obstacle.distance - box.z;
        return center + box.hz >= distance - 0.4 && center - box.hz <= distance + R.burnLead + movement;
      });
      if (!intersects) continue;
      model.obstacles.splice(i, 1);
      const points = R.clearBasePoints * R.clearMultiplier;
      bonus += points;
      this.lastClearCount++;
      this.events.push({ type: 'clear', obstacle, points });
    }
    return bonus;
  }
  drain(): GadgetEvent[] { return this.events.splice(0); }
  snapshot() {
    return {
      kind: this.kind, inventory: this.inventory, phase: this.phase, remaining: this.remaining,
      canUse: this.canUse, canCounter: this.canCounter, clock: this.clock, charge: this.charge, burn: this.burnRemaining,
      fever: this.feverRemaining, freeze: this.freezeRemaining, lock: this.lockRemaining,
      clearCount: this.lastClearCount, pickups: this.pickups.length, ultReady: this.ultReady,
    };
  }
}

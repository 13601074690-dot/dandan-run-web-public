import { GAME } from '../config/rules';
import { BOX_LOOT } from '../config/box-loot';
import type { RouteWorld } from './route';
import { PursuitState } from './pursuit-state';
import { RunGadgets } from './run-gadgets';
import { BoxLoot } from './box-loot';
import { SafeCollectibles } from './safe-collectibles';
import { NearMissTracker } from './near-miss';
const BEST_KEY = 'dandan_best_score';
export class GameSession {
  readonly pursuit = new PursuitState();
  readonly gadgets = new RunGadgets();
  readonly loot = new BoxLoot();
  readonly collectibles = new SafeCollectibles();
  readonly nearMiss = new NearMissTracker();
  private bonusScore = 0;
  runTime = 0;
  distance = 0;
  coins = 0;
  isGameOver = false;
  bestScore = 0;
  private started = false;
  private readonly route: RouteWorld;
  constructor(route: RouteWorld) {
    this.route = route;
    try {
      this.bestScore = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    } catch {
      this.bestScore = 0;
    }
  }
  /** 按时间表的基础速度（15 → 22），不含受击 / 增益。 */
  get baseSpeed(): number {
    return Math.min(
      GAME.maxSpeed,
      GAME.baseSpeed + Math.floor(this.runTime / Math.max(0.1, GAME.speedIncreaseInterval)) * GAME.speedIncreasePerStep,
    );
  }
  /** 角色实际前进速度：基础速度 × 受击减速 × 金玫瑰。 */
  get speed(): number {
    return this.baseSpeed * this.pursuit.speedFactor * this.pursuit.boostFactor(BOX_LOOT.roseSpeed);
  }
  /** 生成器排布用的速度：倒地时为 0 的实际速度会把金币组压成一个点，所以取两者较大值。 */
  get layoutSpeed(): number {
    return Math.max(this.baseSpeed, this.speed);
  }
  get score(): number {
    return Math.floor(this.distance * GAME.pointsPerMeter) + this.coins * GAME.pointsPerCoin + this.bonusScore;
  }
  get hasStarted(): boolean {
    return this.started;
  }
  begin(): void {
    this.started = true;
    this.pursuit.begin(this.route.distance);
  }
  update(dt: number): void {
    if (!this.started || this.isGameOver) return;
    this.distance = this.route.distance;
    this.runTime += dt;
    this.pursuit.tick(dt, this.route.distance, this.runTime);
  }
  collectCoin(): void {
    if (this.isGameOver) return;
    this.coins++;
    this.bonusScore += GAME.pointsPerCoin * (this.gadgets.coinMultiplier - 1);
  }
  awardGadgetScore(points: number): void {
    if (!this.isGameOver) this.bonusScore += points;
  }
  gameOver(): void {
    if (this.isGameOver) return;
    this.isGameOver = true;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_KEY, String(this.bestScore));
      } catch {
        // Storage can be unavailable in private browsing; the run still ends normally.
      }
    }
  }
  restart(character = 'nannan'): void {
    this.pursuit.reset();
    this.gadgets.reset(character);
    this.loot.reset();
    this.collectibles.reset();
    this.nearMiss.reset();
    this.bonusScore = 0;
    this.runTime = 0;
    this.distance = 0;
    this.coins = 0;
    this.isGameOver = false;
    this.started = false;
  }
}

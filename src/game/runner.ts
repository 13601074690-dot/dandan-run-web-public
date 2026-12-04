import { GAME, PLAYER, SPAWNER } from '../config/rules';
import type { RunModel, ObstacleEntity } from './model';
import type { RunnerInput } from './input';
import type { RouteWorld } from './route';
import type { GameSession } from './session';
import type { NearMissTracker } from './near-miss';
import { capsuleHitsOriginalCollapse, upperBoxHitsOriginalCollapse } from './collapse-physics';

const RADIUS = 0.35;
const CONTROLLER_RADIUS = 0.35;
/** 输入预缓冲 & 容错窗口（秒）：落地前 0.15s 按跳/滚或翻滚尾段连滚自动无缝触发。 */
const JUMP_BUFFER_SECONDS = Math.max(0.15, PLAYER.jumpInputBufferTime);
const ROLL_BUFFER_SECONDS = 0.15;
const ROLL_RETRIGGER_WINDOW = 0.16;
const COYOTE_GRACE_SECONDS = 0.10;

export interface RunnerMotionEvent {
  type:
    | 'fast-fall-start'
    | 'fast-fall-slam'
    | 'buffered-jump'
    | 'buffered-roll'
    | 'roll-cancel-jump'
    | 'jump-takeoff'
    | 'double-jump'
    | 'land'
    | 'lane-cut'
    | 'lane-settle'
    | 'roll-start';
  lateral: number;
  distance: number;
  feetY: number;
  fromLateral?: number;
  toLateral?: number;
  direction?: -1 | 1;
  cutId?: number;
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export class Runner {
  lane = 1;
  lateral = 0;
  feetY = 0;
  verticalSpeed = -2;
  height = PLAYER.normalHeight;
  slideRemaining = 0;
  rollElapsed = 0;
  rollTotalTime = 0;
  proneSlideTime = 0;
  recoveryRemaining = 0;
  jumpCount = 0;
  jumpElapsed = 0;
  jumpAnimationDuration = 1;
  fastFalling = false;
  downTransition = false;
  actionVersion = 0;
  impactElapsed = 10;
  /** 鲁鲁大招飞行高度（米，0 = 不飞）。由 GameApp 每帧写入。 */
  /** 晕倒期间：不接受任何输入（GameApp 每帧写入）。 */
  inputBlocked = false;
  private escapeLane = 1;
  private escapeFrom = 0;
  private escapeActive = false;
  private changingLane = false;
  private laneElapsed = 0;
  private laneStartX = 0;
  private laneCutSeq = 0;
  private activeLaneDuration = PLAYER.laneChangeTime;
  private queuedLaneDirection = 0;
  private queuedLaneUntil = -1;
  private jumpQueuedUntil = -1;
  private rollQueuedUntil = -1;
  private coyoteUntil = -1;
  private jumpOriginY = 0;
  private downTransitionElapsed = 0;
  private time = 0;
  private routeLateral = 0;
  private activeSpeed: number = GAME.baseSpeed;
  private activeNearMiss: NearMissTracker | null = null;
  private readonly motionEvents: RunnerMotionEvent[] = [];
  private readonly route: RouteWorld;
  private readonly input: RunnerInput;
  private readonly model: RunModel;

  constructor(route: RouteWorld, input: RunnerInput, model: RunModel) {
    this.route = route;
    this.input = input;
    this.model = model;
  }

  get isRolling(): boolean {
    return this.slideRemaining > 0;
  }

  get isAirborne(): boolean {
    return this.feetY > 0.001 || this.verticalSpeed > 0;
  }

  get isDiving(): boolean {
    return this.isRolling && this.rollElapsed < PLAYER.diveDuration;
  }

  get isProneSliding(): boolean {
    return (
      this.isRolling &&
      this.rollElapsed >= PLAYER.diveDuration &&
      this.rollElapsed < PLAYER.diveDuration + this.proneSlideTime
    );
  }

  get isCurling(): boolean {
    return (
      this.isRolling &&
      this.rollElapsed >= PLAYER.diveDuration + this.proneSlideTime &&
      this.rollElapsed < PLAYER.diveDuration + this.proneSlideTime + PLAYER.curlDuration
    );
  }

  /** Read-only source animation phase; movement logic is unchanged. */
  get downTransitionProgress(): number {
    return Math.min(1, this.downTransitionElapsed / Math.max(0.01, PLAYER.downTransitionDuration));
  }

  get isRecovering(): boolean {
    return this.recoveryRemaining > 0;
  }

  get runTime(): number {
    return this.time;
  }
  get isChangingLane(): boolean { return this.changingLane; }

  get lateralPosition(): number {
    return this.lateral;
  }

  get laneChangeDuration(): number {
    return PLAYER.laneChangeTime;
  }

  get laneCutId(): number {
    return this.laneCutSeq;
  }

  /** 当前（或最近一次）换道的实际横向位移完成度（0..1），高频折返半途打断时仅停留在局部比例。 */
  get laneCompleteness(): number {
    if (this.laneCutSeq === 0) return 0;
    const fullSpan = Math.max(0.1, Math.abs(PLAYER.laneX[1] - PLAYER.laneX[0]));
    return Math.min(1, Math.abs(this.lateral - this.laneStartX) / fullSpan);
  }

  consumeMotionEvents(): RunnerMotionEvent[] {
    return this.motionEvents.splice(0, this.motionEvents.length);
  }

  private emitMotion(
    type: RunnerMotionEvent['type'],
    extra?: Pick<RunnerMotionEvent, 'fromLateral' | 'toLateral' | 'direction' | 'cutId'>,
  ): void {
    this.motionEvents.push({
      type,
      lateral: this.lateral,
      distance: this.route.distance,
      feetY: this.feetY,
      ...extra,
    });
  }

  reset(): void {
    this.impactElapsed = 10;
    this.inputBlocked = false;
    this.escapeActive = false;
    this.lane = 1;
    this.lateral = 0;
    this.routeLateral = 0;
    this.feetY = 0;
    this.verticalSpeed = -2;
    this.height = PLAYER.normalHeight;
    this.slideRemaining = 0;
    this.rollElapsed = 0;
    this.rollTotalTime = 0;
    this.proneSlideTime = 0;
    this.recoveryRemaining = 0;
    this.jumpCount = 0;
    this.jumpElapsed = 0;
    this.jumpAnimationDuration = 1;
    this.fastFalling = false;
    this.downTransition = false;
    this.changingLane = false;
    this.laneElapsed = 0;
    this.laneCutSeq = 0;
    this.activeLaneDuration = PLAYER.laneChangeTime;
    this.queuedLaneDirection = 0;
    this.queuedLaneUntil = -1;
    this.jumpQueuedUntil = -1;
    this.rollQueuedUntil = -1;
    this.coyoteUntil = -1;
    this.jumpOriginY = 0;
    this.downTransitionElapsed = 0;
    this.time = 0;
    this.activeSpeed = GAME.baseSpeed;
    this.activeNearMiss = null;
    this.motionEvents.length = 0;
    this.input.reset();
  }

  update(dt: number, session: GameSession): void {
    if (!session.hasStarted || session.isGameOver) return;
    this.time += dt;
    this.impactElapsed += dt;
    if (this.escapeActive) {
      this.input.reset();
      // Stop at the contact plane; resume forward travel only in a clear lane.
      const p = Math.max(0, Math.min(1, (this.impactElapsed - .14) / .26));
      this.lateral = this.escapeFrom + (PLAYER.laneX[this.escapeLane] - this.escapeFrom) * p * p * (3 - 2 * p);
      this.routeLateral = this.lateral;
      this.verticalSpeed += PLAYER.gravity * dt;
      this.feetY = Math.max(0, this.feetY + this.verticalSpeed * dt);
      if (p >= 1 && !this.collides(0)) { this.escapeActive = false; this.lane = this.escapeLane; }
      else if(p>=1 && this.impactElapsed>.55) this.beginEscape();
      return;
    }
    const speed = session.speed;
    this.activeSpeed = speed;
    this.activeNearMiss = session.pursuit.rageProtected ? null : session.nearMiss;

    this.recoveryRemaining = Math.max(0, this.recoveryRemaining - dt);
    if (this.downTransition) {
      this.downTransitionElapsed += dt;
      if (this.downTransitionElapsed >= PLAYER.downTransitionDuration) this.downTransition = false;
    }
    if (this.jumpCount > 0) this.jumpElapsed += dt;

    const grounded = this.feetY <= 0.0001;
    if (grounded && this.verticalSpeed <= 0) {
      this.verticalSpeed = -2;
      this.jumpCount = 0;
      this.coyoteUntil = this.time + COYOTE_GRACE_SECONDS;
    }

    if (this.slideRemaining > 0 && grounded && !this.downTransition) {
      this.rollElapsed = Math.min(this.rollTotalTime, this.rollElapsed + dt);
      this.slideRemaining = Math.max(0.001, this.rollTotalTime - this.rollElapsed);
      if (this.rollElapsed >= this.rollTotalTime && this.canStand(true, speed)) {
        this.slideRemaining = 0;
        this.recoveryRemaining = PLAYER.standUpDuration;
        this.setHeight(PLAYER.normalHeight);
      }
    }

    const locked = this.route.controlsLocked;
    const actions = this.input.poll();
    if (this.inputBlocked) {
      this.queuedLaneDirection = 0;
      this.jumpQueuedUntil = -1;
      this.rollQueuedUntil = -1;
    } else if (locked) {
      this.queuedLaneDirection = 0;
      this.jumpQueuedUntil = -1;
      this.rollQueuedUntil = -1;
    } else {
      for (const action of actions) this.handleAction(action, speed);
    }
    if (this.jumpQueuedUntil >= this.time && this.tryJump(speed, true)) this.jumpQueuedUntil = -1;
    if (this.rollQueuedUntil >= this.time && this.tryStartRoll(speed, true)) this.rollQueuedUntil = -1;

    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    const stepTime = dt / steps;
    for (let i = 0; i < steps; i++) {
      // A slow frame can cross the start of a native passage. Re-evaluate
      // at the existing movement substeps so centering starts before its prop.
      const substepLocked = this.route.controlsLocked;
      if (substepLocked) {
        this.queuedLaneDirection = 0;
        this.jumpQueuedUntil = -1;
        this.rollQueuedUntil = -1;
      }
      const previousDistance = this.route.distance;
      this.move(stepTime, speed, substepLocked);
      if (!substepLocked && !this.inputBlocked) {
        if (this.jumpQueuedUntil >= this.time && this.tryJump(speed, true)) this.jumpQueuedUntil = -1;
        if (this.rollQueuedUntil >= this.time && this.tryStartRoll(speed, true)) this.rollQueuedUntil = -1;
      }
      this.collectCoins(session);
      session.gadgets.collectAt(this.lateral, this.feetY, this.height, this.route.distance);
      const contact = !session.pursuit.rageProtected && this.collides((i + 1) * stepTime);
      if (contact) {
        session.distance = this.route.distance;
        if (contact.chariot) {
          contact.chariot.hitRunner = true;
          const result = session.pursuit.chariotImpact(contact.id);
          if (result === 'hit') {
            session.nearMiss.onImpact(contact.id);
            this.slideRemaining = 0;
            this.setHeight(PLAYER.normalHeight);
            this.changingLane = false;
            this.queuedLaneDirection = 0;
            this.jumpQueuedUntil = -1;
            this.rollQueuedUntil = -1;
            return;
          }
        } else {
          // 2026-11-13：撞障碍只踉跄（减速 2 s），不会直接结束；结束只看疾风是否追上。
          session.pursuit.impact(contact.id);
          session.nearMiss.onImpact(contact.id);
          this.route.distance = previousDistance;
          this.beginEscape();
          return;
        }
      }
      if (!session.pursuit.rageProtected) {
        const difficulty = Math.max(0, Math.min(1, session.runTime / Math.max(1, SPAWNER.difficultyRampSeconds)));
        session.nearMiss.update(
          stepTime,
          {
            lateral: this.lateral,
            feetY: this.feetY,
            height: this.height,
            distance: this.route.distance,
            isRolling: this.isRolling || this.downTransition,
            isAirborne: this.isAirborne,
            jumpCount: this.jumpCount,
          },
          this.model.obstacles,
          difficulty,
        );
      }
      if (session.isGameOver) return;
    }
  }

  private handleAction(action: number, speed: number): void {
    if (action !== 0) this.actionVersion++;
    if (action === 1 || action === 2) {
      this.changeLane(action === 1 ? 1 : -1);
    } else if (action === 3) {
      this.rollQueuedUntil = -1;
      this.jumpQueuedUntil = this.tryJump(speed, false) ? -1 : this.time + JUMP_BUFFER_SECONDS;
    } else if (action === 4) {
      this.jumpQueuedUntil = -1;
      if (!this.tryStartRoll(speed, false)) {
        this.rollQueuedUntil = this.time + ROLL_BUFFER_SECONDS;
      } else {
        this.rollQueuedUntil = -1;
      }
    }
  }

  private tryStartRoll(speed: number, fromBuffer: boolean): boolean {
    if (this.isRolling && this.slideRemaining > ROLL_RETRIGGER_WINDOW) return false;
    const wasAirborne = this.isAirborne;
    this.proneSlideTime = PLAYER.proneSlideDistance / Math.max(1, speed);
    this.rollTotalTime = Math.max(
      Math.max(PLAYER.slideDuration, PLAYER.minimumRollDistance / Math.max(1, speed)),
      PLAYER.diveDuration + this.proneSlideTime + PLAYER.curlDuration + PLAYER.recoveryRollDuration,
    );
    this.proneSlideTime =
      this.rollTotalTime - PLAYER.diveDuration - PLAYER.curlDuration - PLAYER.recoveryRollDuration;
    this.recoveryRemaining = 0;
    this.rollElapsed = 0;
    this.slideRemaining = this.rollTotalTime;
    this.setHeight(PLAYER.slideHeight);
    if (!this.route.controlsLocked && !this.escapeActive) {
      this.activeNearMiss?.onRoll(this.lateral, this.route.distance, speed, this.model.obstacles);
    }
    if (wasAirborne) {
      this.downTransition = true;
      this.downTransitionElapsed = 0;
      this.fastFalling = true;
      // 空中下滑立即赋予向下初速度，急坠手感干脆利落
      this.verticalSpeed = Math.min(-PLAYER.fastFallSpeed * 0.65, this.verticalSpeed);
      this.emitMotion('fast-fall-start');
    } else {
      this.emitMotion('roll-start');
      if (fromBuffer) this.emitMotion('buffered-roll');
    }
    return true;
  }

  private tryJump(speed: number, fromBuffer: boolean): boolean {
    // 空中急坠临近地面（feetY <= 0.35m）允许通过预缓冲无缝落地弹跳；土狼时间窗口允许起跳容错
    const coyoteReady = this.time <= this.coyoteUntil && this.jumpCount === 0 && !this.fastFalling;
    if (this.fastFalling || (this.jumpCount >= 2 && !coyoteReady) || (this.isRolling && !this.canStand(false, speed))) {
      return false;
    }
    const wasRolling = this.slideRemaining > 0;
    if (wasRolling) {
      this.slideRemaining = 0;
      this.downTransition = false;
      this.setHeight(PLAYER.normalHeight);
    }
    if (this.jumpCount === 0 || coyoteReady) {
      this.jumpCount = 0;
      this.jumpOriginY = this.feetY;
    }
    this.verticalSpeed = PLAYER.jumpSpeed * (this.jumpCount === 0 ? 1 : PLAYER.doubleJumpMultiplier);
    this.recoveryRemaining = 0;
    this.coyoteUntil = -1;
    this.jumpElapsed = 0;
    this.jumpAnimationDuration = (2 * this.verticalSpeed) / Math.abs(PLAYER.gravity);
    this.jumpCount++;
    if (!this.route.controlsLocked && !this.escapeActive) {
      this.activeNearMiss?.onJump(this.lateral, this.feetY, this.route.distance, speed, this.model.obstacles);
    }
    this.emitMotion(this.jumpCount >= 2 ? 'double-jump' : 'jump-takeoff');
    if (wasRolling) this.emitMotion('roll-cancel-jump');
    else if (fromBuffer) this.emitMotion('buffered-jump');
    return true;
  }

  private move(dt: number, speed: number, automatic: boolean): void {
    if (this.fastFalling && this.downTransition) {
      this.verticalSpeed = moveTowards(
        this.verticalSpeed,
        -PLAYER.fastFallSpeed,
        (PLAYER.fastFallSpeed * dt) / Math.max(0.01, PLAYER.downTransitionDuration),
      );
    }

    let nextX = this.lateral;
    let laneSettledDir: -1 | 1 | 0 = 0;
    if (this.changingLane) {
      this.laneElapsed += dt;
      nextX =
        this.laneStartX +
        (PLAYER.laneX[this.lane] - this.laneStartX) * Math.min(1, this.laneElapsed / this.activeLaneDuration);
      if (this.laneElapsed >= this.activeLaneDuration) {
        this.changingLane = false;
        const travel = PLAYER.laneX[this.lane] - this.laneStartX;
        const queued = this.queuedLaneDirection;
        this.queuedLaneDirection = 0;
        if (queued !== 0 && this.time <= this.queuedLaneUntil && !automatic) {
          this.beginLaneChange(queued, nextX);
        } else if (!automatic && Math.abs(travel) > 0.45) {
          laneSettledDir = travel > 0 ? 1 : -1;
        }
      }
    }
    if (automatic) {
      this.lane = 1;
      this.changingLane = false;
      this.queuedLaneDirection = 0;
      nextX = moveTowards(this.lateral, 0, dt * 14);
    }

    const wasAirborneBefore = this.feetY > 0.05 || this.jumpCount > 0;
    let dy = this.verticalSpeed * dt + 0.5 * PLAYER.gravity * dt * dt;
    this.verticalSpeed += PLAYER.gravity * dt;
    if (!this.fastFalling && this.jumpCount > 0 && dy > 0 && this.feetY + dy > this.jumpOriginY + PLAYER.maxJumpHeight) {
      dy = Math.max(0, this.jumpOriginY + PLAYER.maxJumpHeight - this.feetY);
      this.verticalSpeed = 0;
    }

    this.route.advance(speed * dt);
    this.lateral = nextX;
    this.routeLateral = nextX;
    this.feetY += dy;
    if (this.feetY <= 0) {
      const slammed = this.fastFalling;
      this.feetY = 0;
      if (this.verticalSpeed <= 0) {
        this.verticalSpeed = -2;
        this.jumpCount = 0;
        this.fastFalling = false;
        this.coyoteUntil = this.time + COYOTE_GRACE_SECONDS;
        if (slammed) this.emitMotion('fast-fall-slam');
        else if (wasAirborneBefore) this.emitMotion('land');
      }
    }
    if (laneSettledDir !== 0 && this.feetY <= 0.05) {
      this.emitMotion('lane-settle', { direction: laneSettledDir });
    }
  }

  private changeLane(direction: number): void {
    if (this.changingLane) {
      const remaining = PLAYER.laneX[this.lane] - this.lateral;
      if (remaining * direction > 0) {
        this.queuedLaneDirection = direction;
        this.queuedLaneUntil = this.time + PLAYER.laneInputBufferTime;
        return;
      }
    }
    this.queuedLaneDirection = 0;
    this.beginLaneChange(direction, this.lateral);
  }

  private beginLaneChange(direction: number, from: number): void {
    const next = Math.min(PLAYER.laneX.length - 1, Math.max(0, this.lane + direction));
    if (next === this.lane) return;
    if (!this.route.controlsLocked && !this.escapeActive) {
      this.activeNearMiss?.onLaneChange(
        from,
        PLAYER.laneX[next],
        this.feetY,
        this.height,
        this.route.distance,
        this.activeSpeed,
        this.model.obstacles,
      );
    }
    this.laneStartX = from;
    const fullDistance = Math.abs(PLAYER.laneX[next] - PLAYER.laneX[this.lane]);
    this.activeLaneDuration = Math.max(
      0.001,
      (PLAYER.laneChangeTime * Math.abs(PLAYER.laneX[next] - from)) / Math.max(0.001, fullDistance),
    );
    this.lane = next;
    this.laneElapsed = 0;
    this.changingLane = true;
    this.laneCutSeq += 1;
    if (!this.route.controlsLocked && !this.escapeActive) {
      this.emitMotion('lane-cut', {
        fromLateral: from,
        toLateral: PLAYER.laneX[next],
        direction: direction > 0 ? 1 : -1,
        cutId: this.laneCutSeq,
      });
    }
  }

  private setHeight(height: number): void {
    this.height = height;
  }

  /** Overhead collider limit for the visual avatar, relative to its feet. */
  visualSlideCeiling(speed: number): number {
    if (!this.isRolling && !this.isRecovering) return Infinity;
    const lead = speed * 0.14;
    let ceiling = Infinity;
    for (const obstacle of this.model.obstacles) {
      if (obstacle.distance < this.route.distance - 5 || obstacle.distance > this.route.distance + lead + 5) continue;
      for (const box of obstacle.boxes) {
        const ahead = obstacle.distance - box.z - this.route.distance;
        const bottom = box.y - box.hy - this.feetY;
        if (bottom < 0.66 || bottom > 2.2 || ahead < -box.hz - 0.95 || ahead > box.hz + lead + 0.95) continue;
        if (Math.abs(obstacle.x + box.x - this.lateral) > box.hx + 0.62) continue;
        ceiling = Math.min(ceiling, bottom - 0.04);
      }
    }
    if (Number.isFinite(ceiling) && (this.isDiving || this.downTransition)) {
      const progress = this.downTransition ? this.downTransitionProgress : Math.min(1, this.rollElapsed / PLAYER.diveDuration);
      const smooth = progress * progress * (3 - 2 * progress);
      ceiling = 2.12 + (ceiling - 2.12) * smooth;
    }
    return ceiling;
  }

  private canStand(lookAhead: boolean, speed: number): boolean {
    const ahead = lookAhead ? speed * PLAYER.standLookAheadTime : 0;
    const distance = this.route.distance;
    const reachX = Math.max(CONTROLLER_RADIUS, PLAYER.standClearanceRadius);
    const centerDistance = distance + ahead * 0.5;
    const halfDistance = reachX + ahead * 0.5;
    const low = PLAYER.slideHeight;
    const high = PLAYER.normalHeight;
    for (const obstacle of this.model.obstacles) {
      if (obstacle.distance < distance - 6 || obstacle.distance > distance + ahead + 4) continue;
      if (obstacle.collapse) {
        if (upperBoxHitsOriginalCollapse(obstacle, this.lateral, distance, this.feetY,
          low, high, reachX, ahead)) return false;
        continue;
      }
      for (const box of obstacle.boxes) {
        const boxDistance = obstacle.distance - box.z;
        const boxMinY = box.y - box.hy;
        const boxMaxY = box.y + box.hy;
        if (boxMaxY <= low + 0.001 || boxMinY >= high) continue;
        if (Math.abs(boxDistance - centerDistance) > box.hz + halfDistance) continue;
        if (Math.abs(obstacle.x + box.x - this.lateral) > box.hx + reachX) continue;
        return false;
      }
    }
    return true;
  }

  /** Match the obstacle stumble on a clear track without forcing a lane change. */
  reactToSpike(): void {
    this.impactElapsed = 0;
  }

  private beginEscape(): void {
    this.impactElapsed = 0; this.escapeActive = true; this.escapeFrom = this.lateral;
    this.slideRemaining = 0; this.height = PLAYER.normalHeight; this.changingLane = false;
    this.queuedLaneDirection = 0; this.jumpQueuedUntil = -1;
    const old = this.lateral;
    const choices = [0, 1, 2].sort((a,b) => Math.abs(PLAYER.laneX[a]-old)-Math.abs(PLAYER.laneX[b]-old));
    this.escapeLane = choices.find(lane => {
      this.lateral = PLAYER.laneX[lane];
      const distance = this.route.distance;
      let clear = true;
      for(let probe=0;probe<=4;probe+=.25){
        this.route.distance=distance+probe;
        if(this.collides(0)){clear=false;break;}
      }
      this.route.distance = distance;
      return clear;
    }) ?? choices[choices.length-1];
    this.lateral = old;
  }

  private collides(substepSeconds: number): ObstacleEntity | null {
    const distance = this.route.distance;
    const feet = this.feetY;
    const top = feet + this.height;
    const segLow = feet + RADIUS;
    const segHigh = Math.max(segLow, top - RADIUS);
    for (const obstacle of this.model.obstacles) {
      if (obstacle.chariot?.hitRunner) continue;
      const obstacleDistance = obstacle.chariot
        ? obstacle.distance - obstacle.chariot.speed * substepSeconds
        : obstacle.distance;
      if (obstacleDistance < distance - 4.2 || obstacleDistance > distance + 5.2) continue;
      if (obstacle.collapse) {
        if (capsuleHitsOriginalCollapse(obstacle, this.lateral, distance, feet, this.height, RADIUS, substepSeconds)) return obstacle;
        continue;
      }
      for (const box of obstacle.boxes) {
        const boxDistance = obstacleDistance - box.z;
        const dx = Math.max(Math.abs(obstacle.x + box.x - this.lateral) - box.hx, 0);
        const dz = Math.max(Math.abs(boxDistance - distance) - box.hz, 0);
        const boxMinY = box.y - box.hy;
        const boxMaxY = box.y + box.hy;
        const dy = segHigh < boxMinY ? boxMinY - segHigh : segLow > boxMaxY ? segLow - boxMaxY : 0;
        if (dx * dx + dy * dy + dz * dz < RADIUS * RADIUS) return obstacle;
      }
    }
    return null;
  }

  private collectCoins(session: GameSession): void {
    const distance = this.route.distance;
    const feet = this.feetY;
    const top = feet + this.height;
    for (const coin of this.model.coins) {
      if (coin.collected) continue;
      if (Math.abs(coin.distance - distance) > 2 || Math.abs(coin.x - this.lateral) > 2) continue;
      const segLow = feet + RADIUS;
      const segHigh = Math.max(segLow, top - RADIUS);
      const nearestY = Math.min(segHigh, Math.max(segLow, coin.y));
      const dx = coin.x - this.lateral;
      const dy = coin.y - nearestY;
      const dz = coin.distance - distance;
      if (dx * dx + dy * dy + dz * dz <= 1.15 * 1.15) {
        coin.collected = true;
        session.collectCoin();
      }
    }
  }
}

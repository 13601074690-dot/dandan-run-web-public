import { Matrix3, Matrix4, Object3D, Quaternion, Vector3 } from 'three';

export interface TeteSecondaryRig {
  /** Route-oriented actor group; its +X is the positive lane direction. */
  root: Object3D;
  /** Whole visible avatar wrapper; never the route/collision actor group. */
  presentationRoot: Object3D;
  spine: Object3D;
  chest: Object3D;
  neck?: Object3D;
  head: Object3D;
}

export interface TeteSecondaryRunner {
  lateral: number;
  isAirborne: boolean;
  isRolling: boolean;
  isRecovering: boolean;
  isChangingLane: boolean;
  downTransition?: boolean;
  actionVersion?: number;
}

export interface TeteSecondaryFrame {
  /** Only true during the actual game, never for the opening or lobby. */
  enabled: boolean;
  mode: string;
  runner: TeteSecondaryRunner;
  routeLocked: boolean;
  /** The host may additionally exclude curved/unsafe route stretches. */
  straight?: boolean;
  gameOver?: boolean;
  speed?: number;
}

export interface TeteSecondaryConfig {
  bodyLagLimit: number;
  headLagLimit: number;
  leanLimitDegrees: number;
  bodyResponse: number;
  headResponse: number;
  lookIntervalMin: number;
  lookIntervalMax: number;
  lookHeadDegrees: number;
  lookChestDegrees: number;
  lookEnterSeconds: number;
  lookHoldSeconds: number;
  lookExitSeconds: number;
  interruptionExitSeconds: number;
  lookEnabled: boolean;
}

const DEFAULTS: TeteSecondaryConfig = {
  bodyLagLimit: 0.13,
  headLagLimit: 0.08,
  leanLimitDegrees: 7,
  bodyResponse: 0.045,
  headResponse: 0.07,
  lookIntervalMin: 5,
  lookIntervalMax: 8,
  lookHeadDegrees: 65,
  lookChestDegrees: 15,
  lookEnterSeconds: 0.28,
  lookHoldSeconds: 0.50,
  lookExitSeconds: 0.38,
  interruptionExitSeconds: 0.18,
  lookEnabled: true,
};

const RAD = Math.PI / 180;
const clamp = (x: number, min: number, max: number): number => Math.max(min, Math.min(max, x));
const smooth = (value: number): number => {
  const t = clamp(value, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** Exact critically damped step: stable for frame gaps, no explicit-Euler overshoot. */
class CriticalSpring {
  value = 0;
  velocity = 0;
  reset(value = 0): void { this.value = value; this.velocity = 0; }
  update(target: number, response: number, dt: number): number {
    if (dt <= 0) return this.value;
    const omega = 1 / Math.max(0.008, response);
    const decay = Math.exp(-omega * dt);
    const displacement = this.value - target;
    const step = (this.velocity + omega * displacement) * dt;
    this.value = target + (displacement + step) * decay;
    this.velocity = (this.velocity - omega * step) * decay;
    return this.value;
  }
}

/**
 * Additive world-space acting on Tete's own rig. The host must first restore /
 * sample a fresh base pose on every call (including dt=0), then apply this layer
 * after its transition-pose cache and before skin/spring update. No leg, scale,
 * root/collision transform, texture or expression is changed here.
 */
export class TeteSecondaryMotion {
  readonly config: TeteSecondaryConfig;
  private readonly upper = new CriticalSpring();
  private readonly extraHead = new CriticalSpring();
  private readonly lean = new CriticalSpring();
  private readonly influence = new CriticalSpring();
  private wasEnabled = false;
  private initialized = false;
  private previousLateral = 0;
  private lateralSpeed = 0;
  private bodyLag = 0;
  private headLag = 0;
  private headRollDegrees = 0;
  private leanDegrees = 0;
  private lookPhase: 'idle' | 'active' | 'releasing' = 'idle';
  private lookTime = 0;
  private lookWeight = 0;
  private releaseFrom = 0;
  private releaseTime = 0;
  private nextLookIn = 0;
  private lookDirection: 1 | -1 = 1;
  private nextDirection: 1 | -1 = 1;
  private pendingDirection: 1 | -1 | null = null;
  private lookInputVersion = 0;
  private triggers = 0;
  private interruptions = 0;
  private readonly rootRotation = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly worldRotation = new Quaternion();
  private readonly deltaRotation = new Quaternion();
  private readonly inverse = new Matrix4();
  private readonly inverseLinear = new Matrix3();
  private readonly right = new Vector3();
  private readonly forward = new Vector3();
  private readonly worldUp = new Vector3(0, 1, 0);
  private readonly delta = new Vector3();

  constructor(
    private readonly rig: TeteSecondaryRig,
    config: Partial<TeteSecondaryConfig> = {},
    private readonly random: () => number = Math.random,
  ) {
    this.config = { ...DEFAULTS, ...config };
    this.setLookInterval(this.config.lookIntervalMin, this.config.lookIntervalMax);
    this.reset();
  }

  /** Safe-running wait after each look finishes; not per-frame probability. */
  setLookInterval(min: number, max: number): void {
    this.config.lookIntervalMin = Math.max(0.25, Number.isFinite(min) ? min : DEFAULTS.lookIntervalMin);
    this.config.lookIntervalMax = Math.max(this.config.lookIntervalMin, Number.isFinite(max) ? max : DEFAULTS.lookIntervalMax);
    if (this.nextLookIn > this.config.lookIntervalMax) this.nextLookIn = this.config.lookIntervalMax;
  }

  get lookDuration(): number {
    return this.config.lookEnterSeconds + this.config.lookHoldSeconds + this.config.lookExitSeconds;
  }

  reset(lateral = 0): void {
    this.upper.reset(lateral); this.extraHead.reset(lateral); this.lean.reset(); this.influence.reset();
    this.wasEnabled = this.initialized = false;
    this.previousLateral = lateral; this.lateralSpeed = this.bodyLag = this.headLag = this.headRollDegrees = this.leanDegrees = 0;
    this.lookPhase = 'idle'; this.lookTime = this.lookWeight = this.releaseFrom = this.releaseTime = 0;
    this.pendingDirection = null; this.nextDirection = 1; this.lookDirection = 1;
    this.lookInputVersion = this.triggers = this.interruptions = 0;
    this.schedule();
  }

  /** QA/preview request still waits for a safe running frame. */
  requestLookback(direction: 1 | -1 = this.nextDirection): void {
    if (this.lookPhase === 'idle') this.pendingDirection = direction;
  }

  info() {
    return {
      bodyLagWorld: this.bodyLag,
      headFollowErrorWorld: this.headLag,
      headRollDegrees: this.headRollDegrees,
      bodyLeanDegrees: this.leanDegrees,
      lateralSpeed: this.lateralSpeed,
      influence: this.influence.value,
      lookPhase: this.lookPhase,
      lookActive: this.lookPhase !== 'idle',
      lookWeight: this.lookWeight,
      lookTime: this.lookTime,
      lookDirection: this.lookDirection,
      headYawDegrees: (this.config.lookHeadDegrees + this.config.lookChestDegrees) * this.lookWeight * this.lookDirection,
      nextLookIn: this.nextLookIn,
      triggerCount: this.triggers,
      interruptedCount: this.interruptions,
    };
  }

  apply(dt: number, frame: TeteSecondaryFrame): void {
    if (!frame.enabled) {
      if (this.wasEnabled) this.reset(frame.runner.lateral);
      return;
    }
    this.wasEnabled = true;
    const runner = frame.runner;
    if (!this.initialized) {
      this.upper.reset(runner.lateral); this.extraHead.reset(runner.lateral);
      this.previousLateral = runner.lateral; this.initialized = true;
    }
    const step = frame.gameOver || frame.mode === 'game-over' ? 0 : Math.max(0, Math.min(0.1, dt));
    const running = frame.mode === 'bear-run' && !runner.isAirborne && !runner.isRolling && !runner.isRecovering && !runner.downTransition;
    const inertiaEligible = running && !frame.routeLocked;
    const safe = inertiaEligible && !runner.isChangingLane && frame.straight !== false;

    if (step > 0) {
      this.lateralSpeed = (runner.lateral - this.previousLateral) / step;
      this.previousLateral = runner.lateral;
      const upper = this.upper.update(runner.lateral, this.config.bodyResponse, step);
      const head = this.extraHead.update(upper, this.config.headResponse, step);
      const strength = this.influence.update(inertiaEligible ? 1 : 0, 0.035, step);
      const leanTarget = inertiaEligible ? clamp(this.lateralSpeed * 0.65, -this.config.leanLimitDegrees, this.config.leanLimitDegrees) : 0;
      this.leanDegrees = this.lean.update(leanTarget, 0.045, step) * strength;
      this.bodyLag = clamp(upper - runner.lateral, -this.config.bodyLagLimit, this.config.bodyLagLimit) * strength;
      this.headLag = clamp(head - upper, -this.config.headLagLimit, this.config.headLagLimit) * strength;
      this.headRollDegrees = clamp(-this.headLag * 35, -3, 3);
      this.advanceLook(step, safe, runner.actionVersion ?? 0);
    }

    this.rig.root.updateWorldMatrix(true, false);
    this.rig.root.getWorldQuaternion(this.rootRotation);
    this.right.set(1, 0, 0).applyQuaternion(this.rootRotation).normalize();
    this.forward.set(0, 0, 1).applyQuaternion(this.rootRotation).normalize();
    // Translate the complete visible avatar. Moving only the spine subtree
    // opens Tete's independently authored upper/lower waist rings.
    this.offset(this.rig.presentationRoot, this.right, this.bodyLag);
    this.turn(this.rig.spine, this.forward, this.leanDegrees * 0.60);
    this.turn(this.rig.chest, this.forward, this.leanDegrees * 0.40);
    // Head overlap is angular, keeping its neck ring joined with no extra
    // translation. The game's approved head-height adjustment remains separate.
    if (this.rig.neck) this.turn(this.rig.neck, this.forward, this.headRollDegrees * 0.50);
    this.turn(this.rig.head, this.forward, this.headRollDegrees * (this.rig.neck ? 0.50 : 1));

    const look = this.lookWeight * this.lookDirection;
    this.turn(this.rig.chest, this.worldUp, this.config.lookChestDegrees * look);
    if (this.rig.neck) {
      this.turn(this.rig.neck, this.worldUp, this.config.lookHeadDegrees * 0.35 * look);
      this.turn(this.rig.head, this.worldUp, this.config.lookHeadDegrees * 0.65 * look);
    } else this.turn(this.rig.head, this.worldUp, this.config.lookHeadDegrees * look);
  }

  private schedule(): void {
    const fraction = clamp(this.random(), 0, 1);
    this.nextLookIn = this.config.lookIntervalMin + fraction * (this.config.lookIntervalMax - this.config.lookIntervalMin);
  }

  private advanceLook(dt: number, safe: boolean, inputVersion: number): void {
    if (safe && this.config.lookEnabled && this.lookPhase === 'idle') this.nextLookIn = Math.max(0, this.nextLookIn - dt);
    if (this.lookPhase === 'active' && (!safe || !this.config.lookEnabled || inputVersion !== this.lookInputVersion)) {
      this.lookPhase = 'releasing'; this.releaseFrom = this.lookWeight; this.releaseTime = 0; this.interruptions++;
    }
    if (this.lookPhase === 'releasing') {
      this.releaseTime += dt;
      this.lookWeight = this.releaseFrom * (1 - smooth(this.releaseTime / Math.max(0.03, this.config.interruptionExitSeconds)));
      if (this.releaseTime >= this.config.interruptionExitSeconds) { this.lookPhase = 'idle'; this.lookWeight = 0; this.schedule(); }
      return;
    }
    if (this.lookPhase === 'idle' && safe && this.config.lookEnabled && (this.pendingDirection != null || this.nextLookIn <= 0)) {
      this.lookDirection = this.pendingDirection ?? this.nextDirection;
      this.pendingDirection = null; this.nextDirection = this.lookDirection === 1 ? -1 : 1;
      this.lookTime = this.lookWeight = 0; this.lookPhase = 'active'; this.lookInputVersion = inputVersion;
      this.triggers++; this.nextLookIn = 0;
    }
    if (this.lookPhase !== 'active') return;
    this.lookTime += dt;
    const enter = Math.max(0.03, this.config.lookEnterSeconds);
    const exitAt = enter + this.config.lookHoldSeconds;
    this.lookWeight = this.lookTime < enter ? smooth(this.lookTime / enter)
      : this.lookTime < exitAt ? 1 : 1 - smooth((this.lookTime - exitAt) / Math.max(0.03, this.config.lookExitSeconds));
    if (this.lookTime >= this.lookDuration) { this.lookPhase = 'idle'; this.lookWeight = 0; this.schedule(); }
  }

  private offset(bone: Object3D, worldAxis: Vector3, amount: number): void {
    if (!bone.parent || Math.abs(amount) < 1e-10) return;
    bone.parent.updateWorldMatrix(true, false);
    this.inverse.copy(bone.parent.matrixWorld).invert();
    this.inverseLinear.setFromMatrix4(this.inverse);
    this.delta.copy(worldAxis).multiplyScalar(amount).applyMatrix3(this.inverseLinear);
    bone.position.add(this.delta);
  }

  private turn(bone: Object3D, worldAxis: Vector3, degrees: number): void {
    if (Math.abs(degrees) < 1e-9) return;
    bone.updateWorldMatrix(true, false); bone.getWorldQuaternion(this.worldRotation);
    this.deltaRotation.setFromAxisAngle(worldAxis, degrees * RAD).multiply(this.worldRotation);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(this.parentRotation).invert();
      this.deltaRotation.premultiply(this.parentRotation);
    }
    bone.quaternion.copy(this.deltaRotation);
  }
}

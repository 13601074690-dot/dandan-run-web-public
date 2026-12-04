import { MathUtils, PerspectiveCamera, Raycaster, Sphere, Vector2, Vector3 } from 'three';
import type { RunnerVisual } from '../render/runner-visual';
import type { NannanTapMarkState } from '../render/nannan-tap-mark';

export interface NannanTapFlinch {
  /** +1 = recoiling toward screen-right (tapped on left), -1 = recoiling toward screen-left (tapped on right). */
  dir: number;
  /** Signed recoil wave (-0.25..1.0): sharp hit away from click with snappy elastic snap-back. */
  recoil: number;
  /** Slightly lagging cartoon head-whip wave. */
  headWhip: number;
  /** 0..1 brief squash-and-stretch impulse at tap impact. */
  squash: number;
  /** Intensity multiplier escalating gently with tap count 1..5. */
  strength: number;
}

const ENTER_END = 0.72;
const EXIT_START = 1.92;
const END = 2.35;
const WINDOW_MS = 2500;
const FLINCH_DURATION = 0.28;
const MARK_BURST_DURATION = 0.18;
const smooth = MathUtils.smoothstep;

export class NannanRageController {
  phase: 'idle' | 'enter' | 'hold' | 'exit' = 'idle';
  elapsed = 0;
  cooldown = 0;
  postProtectionRemaining = 0;
  hits = 0;
  pendingTrigger = false;
  worldTimeScale = 1;
  cameraForwardProgress = 0;
  turnWeight = 0;
  glareWeight = 0;
  stretchWeight = 0;
  fingerPop = 0;
  dimWeight = 0;
  vignetteWeight = 0;
  lensWeight = 0;
  zoomSurge = 0;
  /** Last detected tap side relative to Nannan (-1 = clicked left, +1 = clicked right). */
  lastTapSide = -1;
  /** Opposite recoil direction (+1 = pushed right, -1 = pushed left). */
  flinchDir = 0;
  flinchElapsed = Infinity;
  flinchIntensity = 0;
  /** Progressive floating right-side hit emblem state (0..5). */
  markCount = 0;
  markOpacity = 0;
  markPulse = 0;
  markBurst = 0;
  private markTapAge = Infinity;
  private markClock = 0;
  private markExitAge = Infinity;
  private lastHitAt = -Infinity;
  private readonly ray = new Raycaster();
  private readonly sphere = new Sphere(undefined, 0.85);
  private readonly ndc = new Vector2();
  private readonly bodyNdc = new Vector3();
  private readonly flinchOut: NannanTapFlinch = { dir: 0, recoil: 0, headWhip: 0, squash: 0, strength: 0 };
  private readonly markOut: NannanTapMarkState = {
    count: 0, opacity: 0, pulse: 0, tapAge: Infinity, tapSide: -1, burst: 0, time: 0, reducedMotion: false,
  };

  get active(): boolean { return this.phase !== 'idle'; }
  get protected(): boolean { return this.active || this.postProtectionRemaining > 0; }

  hitTestNannan(x: number, y: number, camera: PerspectiveCamera, runner: RunnerVisual, bounds: DOMRect): boolean {
    if (!runner.group.visible || !bounds.width || !bounds.height) return false;
    this.ndc.set(2 * (x - bounds.left) / bounds.width - 1, 1 - 2 * (y - bounds.top) / bounds.height);
    runner.headPoint(this.sphere.center).lerp(runner.group.position, 0.27);
    camera.updateWorldMatrix(true, false);
    this.ray.setFromCamera(this.ndc, camera);
    if (!this.ray.ray.intersectsSphere(this.sphere)) return false;
    // Record which side of Nannan was clicked so the hit recoil snaps cleanly in the opposite direction.
    this.bodyNdc.copy(this.sphere.center).project(camera);
    const dx = this.ndc.x - this.bodyNdc.x;
    this.lastTapSide = Math.abs(dx) >= 0.014 ? Math.sign(dx) : (this.hits % 2 === 0 ? -1 : 1);
    return true;
  }

  clearHits(): void {
    this.hits = 0;
    this.lastHitAt = -Infinity;
  }

  hit(time: number, readyNow = true): number {
    if (this.active || this.cooldown > 0 || this.pendingTrigger) return 0;
    if (time - this.lastHitAt > WINDOW_MS) this.clearHits();
    this.lastHitAt = time;
    const count = ++this.hits;
    // Trigger crisp hit-like directional recoil away from tapped side & advance the right-side hit mark.
    this.flinchDir = -(this.lastTapSide || -1);
    this.flinchElapsed = 0;
    this.flinchIntensity = count;
    this.markCount = count;
    this.markOpacity = 1;
    this.markPulse = 1;
    this.markTapAge = 0;
    this.markBurst = 0;
    this.markExitAge = Infinity;

    if (count < 5) return count;
    if (!readyNow) {
      this.clearHits();
      this.pendingTrigger = true;
      return 4;
    }
    this.markExitAge = 0;
    this.trigger();
    return 5;
  }

  consumePending(readyNow: boolean): boolean {
    if (!this.pendingTrigger || !readyNow || this.active || this.cooldown > 0) return false;
    this.pendingTrigger = false;
    if (this.markCount > 0) {
      this.markCount = 5;
      this.markPulse = 1;
      this.markTapAge = 0;
      this.markExitAge = 0;
    }
    return this.trigger();
  }

  trigger(): boolean {
    if (this.active || this.cooldown > 0) return false;
    this.pendingTrigger = false;
    this.clearHits();
    this.cooldown = 12;
    this.sample(0, false);
    return true;
  }

  /** Advance only on the unscaled run clock. Return the single hand-impact beat. */
  update(dt: number, reduced: boolean, now: number): boolean {
    if (now - this.lastHitAt > WINDOW_MS) this.clearHits();
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.postProtectionRemaining = Math.max(0, this.postProtectionRemaining - dt);
    this.markClock += dt;
    if (this.flinchElapsed < FLINCH_DURATION) this.flinchElapsed += dt;
    if (this.markPulse > 0) this.markPulse = Math.max(0, this.markPulse - dt / 0.24);
    if (this.markTapAge < 1.2) this.markTapAge += dt;

    if (this.markExitAge < Infinity) {
      this.markExitAge += dt;
      this.markBurst = MathUtils.clamp(this.markExitAge / MARK_BURST_DURATION, 0, 1);
      this.markOpacity = 1 - smooth(this.markExitAge, 0.04, MARK_BURST_DURATION);
      if (this.markExitAge >= MARK_BURST_DURATION) {
        this.markExitAge = Infinity;
        this.markCount = 0;
        this.markOpacity = 0;
        this.markBurst = 0;
      }
    } else if (this.hits > 0 || this.pendingTrigger) {
      this.markOpacity = Math.min(1, this.markOpacity + dt * 14);
      this.markBurst = 0;
    } else if (this.markOpacity > 0) {
      this.markOpacity = Math.max(0, this.markOpacity - dt / 0.22);
      if (this.markOpacity <= 0) this.markCount = 0;
    }

    if (!this.active) return false;
    const t = this.elapsed + dt;
    const punch = this.elapsed < 0.64 && t >= 0.64 && !reduced;
    this.sample(t, reduced);
    return punch;
  }

  sampleFlinch(reduced: boolean): NannanTapFlinch | null {
    const t = this.flinchElapsed;
    if (t >= FLINCH_DURATION || !this.flinchDir) return null;
    const u = MathUtils.clamp(t / FLINCH_DURATION, 0, 1);
    const attack = 0.16;
    const recoil = u < attack
      ? Math.sin((u / attack) * Math.PI * 0.5)
      : (() => {
          const k = (u - attack) / (1 - attack);
          return reduced
            ? Math.exp(-5.5 * k) * (1 - k)
            : Math.exp(-4.6 * k) * Math.cos(k * Math.PI * 1.45);
        })();
    const headAttack = 0.23;
    const headWhip = u < headAttack
      ? Math.sin((u / headAttack) * Math.PI * 0.5)
      : (() => {
          const k = (u - headAttack) / (1 - headAttack);
          return reduced
            ? Math.exp(-5.0 * k) * (1 - k)
            : Math.exp(-3.9 * k) * Math.cos(k * Math.PI * 1.65);
        })();
    const squash = Math.sin(Math.min(1, t / 0.085) * Math.PI) * Math.exp(-t * 11);
    const strength = (0.78 + 0.10 * Math.max(0, this.flinchIntensity - 1)) * (reduced ? 0.55 : 1);
    this.flinchOut.dir = this.flinchDir;
    this.flinchOut.recoil = recoil;
    this.flinchOut.headWhip = headWhip;
    this.flinchOut.squash = squash;
    this.flinchOut.strength = strength;
    return this.flinchOut;
  }

  tapMarkState(reduced: boolean): NannanTapMarkState {
    this.markOut.count = this.markCount;
    this.markOut.opacity = this.markOpacity;
    this.markOut.pulse = this.markPulse;
    this.markOut.tapAge = this.markTapAge;
    this.markOut.tapSide = this.lastTapSide || -1;
    this.markOut.burst = this.markBurst;
    this.markOut.time = this.markClock;
    this.markOut.reducedMotion = reduced;
    return this.markOut;
  }

  sample(t: number, reduced: boolean): void {
    this.elapsed = MathUtils.clamp(t, 0, END);
    this.phase = t >= END ? 'idle' : t >= EXIT_START ? 'exit' : t >= ENTER_END ? 'hold' : 'enter';
    if (this.elapsed > MARK_BURST_DURATION && this.markExitAge === Infinity) {
      this.markCount = 0;
      this.markOpacity = 0;
      this.markBurst = 0;
    }
    this.postProtectionRemaining = t >= END ? Math.max(0, 1.1 - (t - END)) : 0;
    const exitFade = 1 - smooth(t, EXIT_START, END);
    const release = Math.pow(exitFade, 1.3);
    // Camera orbits around Nannan's center-right up to her front-left-overhead first (0..0.58s),
    // then pulls swiftly back along a short arc on exit (1.92..2.35s).
    this.cameraForwardProgress = smooth(t, 0, 0.58) * release;
    this.turnWeight = smooth(t, 0.14, 0.52) * release;
    this.glareWeight = smooth(t, 0.18, 0.40) * release;
    // Delayed snap-out (Option 6B): wait until the camera clears overhead before popping the giant
    // hand rapidly out from her outer left shoulder; retract the hand first on exit.
    const arrival = smooth(t, 0.36, 0.64);
    const overshoot = reduced ? 0 : 0.06 * smooth(t, 0.52, 0.64) * (1 - smooth(t, 0.64, 0.76));
    const handRelease = 1 - smooth(t, EXIT_START, 2.12);
    this.stretchWeight = (arrival + overshoot) * handRelease;
    this.fingerPop = smooth(t, 0.48, 0.68) * (1 - smooth(t, EXIT_START, 2.08));
    const mood = smooth(t, 0, 0.46) * exitFade;
    this.worldTimeScale = 0.05 + 0.95 * (1 - smooth(t, 0, 0.32) * exitFade);
    this.dimWeight = 0.52 * mood;
    this.vignetteWeight = 0.85 * mood;
    // Bubble fisheye lens & elastic zoom-tension surge: swells dramatically as the giant hand snaps out,
    // settles into a crisp curved wide-angle hold, and cleanly releases back to 0 on exit.
    const lensBase = smooth(t, 0.14, 0.58) * exitFade;
    const impactPulse = reduced ? 0 : smooth(t, 0.36, 0.62) * (1 - smooth(t, 0.62, 0.88)) * handRelease;
    this.lensWeight = (reduced ? 0.20 : 0.28) * lensBase + 0.11 * impactPulse;
    this.zoomSurge = impactPulse;
  }

  reset(): void {
    this.sample(0, false);
    this.phase = 'idle';
    this.pendingTrigger = false;
    this.clearHits();
    this.cooldown = 0;
    this.flinchDir = 0;
    this.flinchElapsed = Infinity;
    this.flinchIntensity = 0;
    this.markCount = 0;
    this.markOpacity = 0;
    this.markPulse = 0;
    this.markTapAge = Infinity;
    this.markBurst = 0;
    this.markExitAge = Infinity;
  }
}

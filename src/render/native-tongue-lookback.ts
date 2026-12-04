import { Mesh, Quaternion, Vector3, type Group, type Object3D } from 'three';
import { nativeFloats, nativeNode, type NativeCharacterData } from './native-character';
import type { NativeMotion } from './native-motion';
import type { Runner } from '../game/runner';

/**
 * Eligible straight-running time after the previous lookback has finished.
 * Task 4 Q2: lower trigger frequency slightly (8.5–13.0s) and hold the turned-back
 * tongue expression longer (`holdExtraSeconds: 0.78`) so the player enjoys it clearly.
 */
export const NANNAN_LOOKBACK_TIMING = {
  minimumWait: 8.5,
  maximumWait: 13.0,
  releaseSeconds: 0.14,
  holdExtraSeconds: 0.78,
} as const;

/** Original authored lookback, with an interruptible additive bone layer + extended peak hold. */
export class NativeTongueLookback {
  active = false;
  armed = false;
  authoredTime = 0;
  /** True while the tongue-out expression should be shown (drives select-screen 1:1 face on refined Nannan). */
  tongueVisible = false;
  triggerCount = 0;
  interruptedCount = 0;
  releasing = false;
  private waitRemaining = 0;
  private releaseRemaining = 0;
  private elapsedSeconds = 0;
  private previousPhase = 0;
  private hasPhase = false;
  private inputVersion = 0;
  private current: ReturnType<NativeTongueLookback['decode']> | null = null;
  private layerApplied = false;
  private readonly head: Object3D;
  private readonly spine: Object3D;
  private readonly tongue: Object3D[];
  private readonly body: Mesh;
  private readonly masked: Mesh;
  private readonly expression: Mesh[];
  private readonly runs;
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly other = new Quaternion();
  private readonly priorHeadPosition = new Vector3();
  private readonly priorHeadRotation = new Quaternion();
  private readonly priorSpineRotation = new Quaternion();
  private readonly lastHeadDelta = new Vector3();
  private readonly lastHeadDeltaRotation = new Quaternion();
  private readonly lastSpineDeltaRotation = new Quaternion();

  constructor(private readonly root: Group, private readonly source: NativeCharacterData) {
    const data = source.tongue!;
    this.head = nativeNode(root, source, data.headPath); this.spine = nativeNode(root, source, data.spinePath);
    this.tongue = data.tonguePaths.map(path => nativeNode(root, source, path));
    this.body = root.getObjectByName('NativeContinuousBody') as Mesh;
    this.masked = root.getObjectByName('NativeLookbackMaskedBody') as Mesh;
    this.expression = [...data.expression.map((_, i) => root.getObjectByName(`NativeLookbackExpression${i}`) as Mesh),
      ...data.staticMeshes.map((_, i) => root.getObjectByName(`NativeLookbackStatic${i}`) as Mesh)];
    this.runs = data.runs.map(run => this.decode(run)); this.show(false); this.schedule();
  }
  private decode(run: NonNullable<NativeCharacterData['tongue']>['runs'][number]) {
    return {state: run.state, cycleSeconds: run.cycleSeconds, positions: nativeFloats(run.headPositionDelta),
      heads: nativeFloats(run.headRotationDelta), spines: nativeFloats(run.spineRotationDelta), tongues: nativeFloats(run.tongueRotations)};
  }
  private show(visible: boolean): void {
    this.tongueVisible = visible;
    for (const [mesh, show] of [[this.body, !visible], [this.masked, visible], ...this.expression.map(mesh => [mesh, visible])] as Array<[Mesh, boolean]>) {
      mesh.visible = show; const hull = mesh.userData.inkHull as Mesh | undefined; if (hull) hull.visible = show;
    }
  }
  private schedule(): void {
    this.waitRemaining = NANNAN_LOOKBACK_TIMING.minimumWait + Math.random() *
      (NANNAN_LOOKBACK_TIMING.maximumWait - NANNAN_LOOKBACK_TIMING.minimumWait);
  }
  private cancel(interrupted = false): void {
    if (this.active && interrupted) this.interruptedCount++;
    this.active = this.armed = false; this.authoredTime = 0; this.elapsedSeconds = 0; this.show(false); this.schedule();
    if (interrupted) { this.releasing = true; this.releaseRemaining = NANNAN_LOOKBACK_TIMING.releaseSeconds; }
  }
  reset(): void {
    this.preparePose();
    this.cancel(); this.hasPhase = false; this.releasing = false; this.releaseRemaining = 0;
  }
  /** Strip the previous additive layer before NativeMotion captures an entry
   * pose. Otherwise a jump captures the turned head, then release adds the same
   * turn for a second time and produces a one-frame rotation near 90 degrees. */
  preparePose(): void {
    if (!this.layerApplied) return;
    this.head.position.copy(this.priorHeadPosition); this.head.quaternion.copy(this.priorHeadRotation);
    this.spine.quaternion.copy(this.priorSpineRotation); this.layerApplied = false;
  }
  private rememberBase(): void {
    this.priorHeadPosition.copy(this.head.position); this.priorHeadRotation.copy(this.head.quaternion);
    this.priorSpineRotation.copy(this.spine.quaternion); this.layerApplied = true;
  }
  private eligible(runner: Runner, motion: NativeMotion, locked: boolean, interrupted = false): boolean {
    return !locked && !interrupted && !runner.isAirborne && !runner.isRolling && !runner.isRecovering && !runner.downTransition &&
      !runner.isChangingLane && (motion.state === 'Run' || motion.state === 'RunAlternate') && motion.transitionRemaining <= 0;
  }
  requestPreview(runner: Runner, motion: NativeMotion, locked: boolean, interrupted = false): boolean {
    if (!this.eligible(runner, motion, locked, interrupted) || this.active || this.releasing) return false;
    this.armed = true; this.previousPhase = ((motion.normalizedTime % 1) + 1) % 1; this.hasPhase = true; return true;
  }
  update(runner: Runner, motion: NativeMotion, locked: boolean, dt: number, interrupted = false): void {
    const data = this.source.tongue!;
    if (!this.eligible(runner, motion, locked, interrupted) || this.active && this.inputVersion !== runner.actionVersion) {
      if (this.active || this.armed) this.cancel(this.active);
      this.hasPhase = false; this.release(dt); motion.lookbackActive = this.releasing; return;
    }
    if (this.releasing) { this.release(dt); motion.lookbackActive = this.releasing; return; }
    const phase = ((motion.normalizedTime % 1) + 1) % 1;
    if (!this.active) {
      if (!this.armed) {
        // Count only eligible straight-running seconds. Jumps, rolls, lane
        // changes and automatic hall traversal pause this waiting clock.
        this.waitRemaining -= dt;
        if (this.waitRemaining <= 0) this.armed = true;
      }
      if (this.armed && this.hasPhase && phase < this.previousPhase) {
        this.current = this.runs.find(run => run.state === motion.state) ?? null;
        if (this.current) {
          this.active = true; this.armed = false; this.elapsedSeconds = 0;
          this.inputVersion = runner.actionVersion; this.triggerCount++;
        }
      }
    }
    this.previousPhase = phase; this.hasPhase = true; motion.lookbackActive = this.active;
    if (!this.active || !this.current) return;
    // Task 4 Q2: smoothly extend the middle peak-lookback hold by `holdExtraSeconds` while
    // preserving the authored turn-in and turn-back curves (plus a subtle live micro-bob during hold).
    const holdAt = data.duration * 0.50;
    const holdExtra = NANNAN_LOOKBACK_TIMING.holdExtraSeconds;
    const totalDuration = data.duration + holdExtra;
    this.elapsedSeconds += dt;
    if (this.elapsedSeconds >= totalDuration) { this.cancel(); motion.lookbackActive = false; return; }
    let sampleTime: number;
    if (this.elapsedSeconds < holdAt) {
      sampleTime = this.elapsedSeconds;
    } else if (this.elapsedSeconds < holdAt + holdExtra) {
      const holdPhase = (this.elapsedSeconds - holdAt) / holdExtra;
      // Subtle playful head bob during the extended hold so Nannan feels alive, never frozen stiff
      const envelope = Math.sin(Math.PI * holdPhase);
      sampleTime = holdAt + 0.045 * envelope * Math.sin((this.elapsedSeconds - holdAt) * 6.5);
    } else {
      sampleTime = this.elapsedSeconds - holdExtra;
    }
    this.authoredTime = sampleTime;
    this.rememberBase();
    this.sample(this.current, sampleTime);
    this.show(sampleTime >= 0.10 && sampleTime < data.duration - 0.14);
  }
  private release(dt: number): void {
    if (!this.releasing) return;
    this.rememberBase();
    this.releaseRemaining = Math.max(0, this.releaseRemaining - dt);
    const phase = this.releaseRemaining / NANNAN_LOOKBACK_TIMING.releaseSeconds;
    const amount = phase * phase * (3 - 2 * phase);
    this.head.position.addScaledVector(this.lastHeadDelta, amount);
    this.rotation.identity().slerp(this.lastHeadDeltaRotation, amount); this.head.quaternion.multiply(this.rotation);
    this.rotation.identity().slerp(this.lastSpineDeltaRotation, amount); this.spine.quaternion.multiply(this.rotation);
    if (this.releaseRemaining === 0) this.releasing = false;
  }
  private quaternion(values: Float32Array, index: number, target: Quaternion): Quaternion {
    return target.set(-values[index], -values[index + 1], values[index + 2], values[index + 3]);
  }
  private sample(run: NonNullable<NativeTongueLookback['current']>, time: number): void {
    const data = this.source.tongue!, f = Math.max(0, Math.min(time * data.sampleRate, run.heads.length / 4 - 1));
    const a = Math.floor(f), b = Math.min(a + 1, run.heads.length / 4 - 1), w = f - a;
    this.position.fromArray(run.positions, a * 3).lerp(new Vector3().fromArray(run.positions, b * 3), w); this.position.z *= -1;
    this.lastHeadDelta.copy(this.position);
    this.head.position.add(this.position);
    this.quaternion(run.heads, a * 4, this.rotation).slerp(this.quaternion(run.heads, b * 4, this.other), w); this.lastHeadDeltaRotation.copy(this.rotation); this.head.quaternion.multiply(this.rotation);
    this.quaternion(run.spines, a * 4, this.rotation).slerp(this.quaternion(run.spines, b * 4, this.other), w); this.lastSpineDeltaRotation.copy(this.rotation); this.spine.quaternion.multiply(this.rotation);
    for (let i = 0; i < this.tongue.length; i++) {
      this.quaternion(run.tongues, (a * data.tongueBoneCount + i) * 4, this.rotation).slerp(this.quaternion(run.tongues, (b * data.tongueBoneCount + i) * 4, this.other), w);
      this.tongue[i].quaternion.copy(this.rotation);
    }
  }
}

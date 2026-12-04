import { AnimationMixer, LoopOnce, LoopRepeat, Matrix3, Matrix4, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Group, type Object3D } from 'three';
import { PLAYER } from '../config/rules';
import { runCyclesPerSecond } from '../config/run-cadence';
import type { Runner } from '../game/runner';
import { nativeNodeName, type NativeCharacterData } from './native-character';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, x: number) => a + (b - a) * clamp(x);

/** Presentation clock for the current impulse, including the height cap. */
function airTimeRemaining(height: number, velocity: number): number {
  const gravity = Math.abs(PLAYER.gravity);
  const cap = PLAYER.maxJumpHeight;
  if (velocity > 0 && height + velocity * velocity / (2 * gravity) > cap) {
    const atCap = Math.sqrt(Math.max(0, velocity * velocity - 2 * gravity * (cap - height)));
    return (velocity - atCap) / gravity + Math.sqrt(2 * cap / gravity);
  }
  return (velocity + Math.sqrt(velocity * velocity + 2 * gravity * height)) / gravity;
}

/** Original ApprovedCharacterActions timing plus original ground-motion order. */
export class NativeMotion {
  state = 'Run';
  airPhase = 0;
  variant = 0;
  sampleTime = 0;
  normalizedTime = 0;
  lookbackActive = false;
  transitionRemaining = 0;
  /** Optional external ground run selector (used by Nannan's unified 12-15s run gait scheduler). */
  runOverride: 'Run' | 'RunAlternate' | null = null;
  private previousAir = false;
  private previousRoll = false;
  private previousJump = 0;
  private landing = 0;
  private landingRemaining = 0;
  private exitKind: 'land' | 'rollExit' | null = null;
  private exitTime = 0;
  private entryTime = 1;
  private entryDuration = 0.07;
  private airStartPhase = 0;
  private airDuration = 1;
  private readonly nodes: Object3D[];
  private readonly entryPositions: Vector3[];
  private readonly entryRotations: Quaternion[];
  private readonly evaluatedPositions: Vector3[];
  private readonly evaluatedRotations: Quaternion[];
  private current: AnimationAction | null = null;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly states = new Map<string, string>();
  private readonly clips: Map<string, AnimationClip>;
  private runElapsed = 0;
  private alternate = false;
  private groundElapsed = 0;
  private danceElapsed = 0;
  private nextDance = 0;
  private dance: string | null = null;
  private previousDance = -1;
  private readonly springValues = new Float64Array(5);
  private readonly springVelocities = new Float64Array(5);
  private previousX = 0;
  private readonly waist: Object3D | undefined;
  private readonly head: Object3D | undefined;
  private readonly neckLow: Object3D | undefined;
  private readonly neckHigh: Object3D | undefined;
  private readonly inverse = new Matrix4();
  private readonly inverseLinear = new Matrix3();
  private readonly vector = new Vector3();
  private readonly up = new Vector3();
  private readonly right = new Vector3();
  private readonly forward = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly worldRotation = new Quaternion();

  constructor(private readonly root: Group, private readonly mixer: AnimationMixer, private readonly source: NativeCharacterData, animations: AnimationClip[]) {
    this.clips = new Map(animations.map(clip => [clip.name, clip]));
    this.nodes = source.nodes.filter(n => n.path === 'Nannan_Actions' || n.path.startsWith('Nannan_Actions/'))
      .map(n => root.getObjectByName(nativeNodeName(source, n.path))).filter((x): x is Object3D => !!x);
    this.entryPositions = this.nodes.map(() => new Vector3());
    this.entryRotations = this.nodes.map(() => new Quaternion());
    this.evaluatedPositions = this.nodes.map(n => n.position.clone());
    this.evaluatedRotations = this.nodes.map(n => n.quaternion.clone());
    for (const clip of source.clips) if (clip.animatorState) this.states.set(clip.animatorState.split('.').at(-1)!, clip.name);
    this.waist = root.getObjectByName('Waist'); this.head = root.getObjectByName('Head');
    this.neckLow = root.getObjectByName('NeckTwist01'); this.neckHigh = root.getObjectByName('NeckTwist02');
    this.scheduleDance();
  }

  reset(afterOpening = false): void {
    this.state = ''; this.current = null;
    this.previousAir = this.previousRoll = false; this.previousJump = 0;
    this.landing = 0; this.runElapsed = this.groundElapsed = this.danceElapsed = 0;
    this.landingRemaining = this.normalizedTime = this.transitionRemaining = 0;
    this.exitKind = null; this.exitTime = 0;
    this.lookbackActive = false;
    this.alternate = afterOpening; this.dance = null;
    this.airPhase = 0; this.entryTime = 1; this.previousX = 0;
    this.airStartPhase = 0; this.airDuration = 1;
    this.springValues.fill(0); this.springVelocities.fill(0); this.scheduleDance();
  }

  /** Keep the stride already shown by the original opening instead of mixing
   * an unrelated Run action permanently underneath RunAlternate. */
  continueOpening(action: AnimationAction | null, phaseOverride?: number): void {
    const phase = phaseOverride !== undefined ? ((phaseOverride % 1) + 1) % 1
      : action ? action.time / action.getClip().duration : 0;
    this.reset(true); this.mixer.stopAllAction();
    const name = this.states.get('RunAlternate');
    if (!name) return;
    const incoming = this.action(name); incoming.reset().setLoop(LoopRepeat, Infinity);
    incoming.time = phase * incoming.getClip().duration; incoming.paused = false;
    incoming.setEffectiveWeight(1).setEffectiveTimeScale(1).play();
    this.current = incoming; this.state = 'RunAlternate'; this.normalizedTime = phase;
    this.mixer.update(0); this.cacheEvaluated();
  }

  private action(name: string): AnimationAction {
    let action = this.actions.get(name);
    if (!action) {
      const clip = this.clips.get(name);
      if (!clip) throw new Error(`Approved source clip missing: ${this.source.name}:${name}`);
      action = this.mixer.clipAction(clip); this.actions.set(name, action);
    }
    return action;
  }

  private capture(duration = 0.07): void {
    for (let i = 0; i < this.nodes.length; i++) {
      this.entryPositions[i].copy(this.nodes[i].position); this.entryRotations[i].copy(this.nodes[i].quaternion);
    }
    this.entryTime = 0;
    this.entryDuration = duration;
  }
  private restoreEvaluated(): void {
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].position.copy(this.evaluatedPositions[i]); this.nodes[i].quaternion.copy(this.evaluatedRotations[i]);
    }
  }
  private cacheEvaluated(): void {
    for (let i = 0; i < this.nodes.length; i++) {
      this.evaluatedPositions[i].copy(this.nodes[i].position); this.evaluatedRotations[i].copy(this.nodes[i].quaternion);
    }
  }

  private blendEntry(dt: number): void {
    this.entryTime += dt;
    const amount = smooth(this.entryTime / this.entryDuration);
    if (amount >= 1) return;
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].position.lerpVectors(this.entryPositions[i], this.nodes[i].position, amount);
      // slerpQuaternions first copies its first input into the destination;
      // passing this same destination as its second input erases the sampled
      // pose and holds every bone until the blend ends. Blend from the sampled
      // target towards the entry pose instead, without aliased inputs.
      this.nodes[i].quaternion.slerp(this.entryRotations[i], 1 - amount);
    }
  }

  private sample(name: string, time: number): void {
    this.restoreEvaluated();
    this.mixer.stopAllAction();
    const action = this.action(name);
    action.reset().setLoop(LoopOnce, 1); action.clampWhenFinished = true;
    action.setEffectiveTimeScale(1); action.setEffectiveWeight(1); action.play(); action.paused = true;
    action.time = Math.min(time, action.getClip().duration);
    this.mixer.update(0); this.current = action; this.sampleTime = action.time;
  }

  private scheduleDance(): void { this.nextDance = 16 + Math.random() * 8; }
  private finishAuthoredExit(): void {
    this.exitKind = null; this.exitTime = 0;
    this.alternate = false; this.runElapsed = this.groundElapsed = 0; this.dance = null;
    this.landing = this.landingRemaining = 0; this.entryTime = 1;
    this.springValues[3] = this.springValues[4] = 0;
    this.springVelocities[3] = this.springVelocities[4] = 0;
    this.mixer.stopAllAction();
    const run = this.action(this.states.get('Run')!);
    run.reset().setLoop(LoopRepeat, Infinity); run.paused = false;
    run.time = (this.source.transitions?.runEntryPhase ?? 0) * run.getClip().duration;
    run.setEffectiveWeight(1).setEffectiveTimeScale(1).play();
    this.current = run; this.state = 'Run'; this.normalizedTime = this.source.transitions?.runEntryPhase ?? 0;
    this.restoreEvaluated(); this.mixer.update(0); this.cacheEvaluated();
  }
  private groundMotion(dt: number, canDance: boolean): string {
    if (this.runOverride === null) {
      this.runElapsed += dt;
      if (this.runElapsed >= 12 && !this.lookbackActive) { this.runElapsed %= 12; this.alternate = !this.alternate; }
    }
    if (!canDance) {
      if (this.dance) this.scheduleDance();
      this.dance = null; this.groundElapsed = this.danceElapsed = 0;
    } else if (this.dance) {
      this.danceElapsed += dt * 1.7;
      if (this.danceElapsed >= this.action(this.states.get(this.dance)!).getClip().duration) {
        this.dance = null; this.groundElapsed = this.danceElapsed = 0; this.scheduleDance();
      }
    } else {
      this.groundElapsed += dt;
      if (this.groundElapsed >= this.nextDance) {
        if (Math.random() < 0.35) {
          let index = Math.floor(Math.random() * 3);
          if (index === this.previousDance) index = (index + 1 + Math.floor(Math.random() * 2)) % 3;
          const name = `Dance${index + 1}`;
          if (this.states.has(name)) { this.dance = name; this.previousDance = index; }
        }
        if (!this.dance) { this.groundElapsed = 0; this.scheduleDance(); }
        this.danceElapsed = 0;
      }
    }
    return this.dance ?? (this.runOverride ?? (this.alternate ? 'RunAlternate' : 'Run'));
  }

  update(runner: Runner, dt: number, speed: number): void {
    const airborne = runner.isAirborne, rolling = runner.isRolling;
    const authored = this.source.transitions;
    if (authored && !airborne && !rolling) {
      const kind = this.previousRoll ? 'rollExit' : this.previousAir ? 'land' : null;
      if (kind) { this.exitKind = kind; this.exitTime = 0; this.capture(kind === 'land' ? 0.10 : 0.07); }
    }
    if ((this.previousAir && !airborne || this.previousRoll && !rolling) && !rolling) this.landingRemaining = 0.2;
    this.landingRemaining = Math.max(0, this.landingRemaining - dt);
    this.transitionRemaining = Math.max(0, this.transitionRemaining - dt);
    if (this.previousAir && !airborne && !rolling) this.landing = 0.2;
    if (runner.jumpCount !== this.previousJump && runner.jumpCount > 0) {
      if (runner.jumpCount === 1) this.variant = Math.floor(Math.random() * 2);
      this.airStartPhase = runner.jumpCount > 1 ? Math.max(0.35, this.airPhase) : 0;
      this.airDuration = Math.max(0.08, dt + airTimeRemaining(runner.feetY, runner.verticalSpeed));
      this.landing = 0; this.capture(runner.jumpCount > 1 ? 0.12 : 0.10);
      this.exitKind = null;
    }
    if (rolling && !this.previousRoll) { this.landing = 0; this.exitKind = null; this.capture(); }
    this.previousJump = runner.jumpCount; this.previousAir = airborne; this.previousRoll = rolling;
    const ground = this.groundMotion(dt, !airborne && !rolling && !runner.isRecovering && this.landingRemaining <= 0);
    let clip: string | null = null, time = 0, next = '';
    this.airPhase = 0;
    if (rolling) {
      clip = this.source.approvedClips.slideRoll; next = 'ApprovedSlideRoll';
      if (runner.downTransition) time = 0.12 * runner.downTransitionProgress;
      else if (airborne) time = 0.12;
      else if (runner.isDiving) time = 0.12 * clamp(runner.rollElapsed / PLAYER.diveDuration);
      else if (runner.isProneSliding) time = mix(0.12, 0.40, (runner.rollElapsed - PLAYER.diveDuration) / runner.proneSlideTime);
      else if (runner.isCurling) time = mix(0.40, 0.52, (runner.rollElapsed - PLAYER.diveDuration - runner.proneSlideTime) / PLAYER.curlDuration);
      else time = mix(0.52, 0.88, (runner.rollElapsed - PLAYER.diveDuration - runner.proneSlideTime - PLAYER.curlDuration) / PLAYER.recoveryRollDuration);
    } else if (authored && this.exitKind) {
      clip = authored[this.exitKind]; next = this.exitKind === 'land' ? 'ApprovedLandingExit' : 'ApprovedRollExit';
      time = Math.min(this.exitTime, this.action(clip).getClip().duration);
      this.exitTime += dt * Math.max(.65, speed / 13);
    } else if (runner.isRecovering) {
      clip = this.source.approvedClips.slideRoll; next = 'ApprovedSlideRise';
      time = mix(0.88, 1.05, 1 - runner.recoveryRemaining / Math.max(0.01, PLAYER.standUpDuration));
    } else if (airborne) {
      clip = this.variant === 0 ? (authored?.split ?? this.source.approvedClips.split) : (authored?.open ?? this.source.approvedClips.open);
      next = this.variant === 0 ? 'ApprovedBalletSplit' : 'ApprovedBalletOpen';
      // An airborne second impulse continues the pose toward landing. It
      // must not rewind the first jump's arm/leg sweep back to phase .35.
      this.airPhase = mix(this.airStartPhase, 1, runner.jumpElapsed / this.airDuration);
      time = clamp(this.airPhase) * this.action(clip).getClip().duration;
    } else if (this.landing > 0) {
      clip = this.source.approvedClips.landing; next = 'ApprovedLanding';
      time = (1 - this.landing / 0.2) * this.action(clip).getClip().duration;
      this.landing = Math.max(0, this.landing - dt);
    }
    if (clip) {
      // The takeoff/second impulse and authored landing already captured
      // their entry poses above, with their own blend durations.
      if (next !== this.state && next !== 'ApprovedSlideRise' && this.entryTime !== 0) this.capture();
      this.sample(clip, time); this.blendEntry(dt); this.state = next;
      this.cacheEvaluated();
      // Source PMA resets vertical motion while approved actions own the pose,
      // and keeps lateral spring positions on the current route coordinate.
      this.springValues[0] = this.springValues[1] = this.previousX = runner.lateral;
      this.springValues[3] = this.springValues[4] = 0;
      this.springVelocities[3] = this.springVelocities[4] = 0;
      if (authored && this.exitKind && time >= this.action(clip).getClip().duration - 1e-6) this.finishAuthoredExit();
      return;
    }
    const name = this.states.get(ground);
    if (!name) throw new Error(`Source ground state missing: ${ground}`);
    const action = this.action(name);
    if (this.state !== ground) {
      const approvedExit = this.state.startsWith('Approved');
      const runPair = /^Run/.test(this.state) && /^Run/.test(ground);
      const old = this.current;
      const phase = old ? old.time / old.getClip().duration : 0;
      if (!old) this.mixer.stopAllAction();
      if (approvedExit) this.capture();
      action.reset().setLoop(LoopRepeat, Infinity); action.paused = false;
      action.setEffectiveWeight(1); action.time = runPair ? phase * action.getClip().duration : 0;
      const fade = runPair && old ? 0.16 * old.getClip().duration : 0.2;
      this.transitionRemaining = approvedExit ? 0.2 : fade;
      this.normalizedTime = runPair ? phase : 0;
      if (approvedExit) { old?.stop(); action.play(); }
      else { if (old && old !== action) old.fadeOut(fade); action.fadeIn(fade).play(); }
      this.current = action; this.state = ground;
      if (!approvedExit) this.entryTime = 1;
    }
    action.setEffectiveTimeScale(ground.startsWith('Dance') ? 1.7 : runCyclesPerSecond(speed) * action.getClip().duration);
    this.normalizedTime += dt * action.getEffectiveTimeScale() / action.getClip().duration;
    this.restoreEvaluated();
    action.paused = false; this.mixer.update(dt); this.cacheEvaluated(); this.blendEntry(dt);
    this.sampleTime = action.time;
    this.applyGroundElastic(runner, dt, ground, action);
  }

  private spring(index: number, target: number, response: number, dt: number): number {
    const steps = Math.max(1, Math.ceil(dt * 180)); const step = dt / steps; const frequency = 1 / Math.max(0.015, response);
    for (let i = 0; i < steps; i++) {
      this.springVelocities[index] += (frequency * frequency * (target - this.springValues[index]) - 0.96 * frequency * this.springVelocities[index]) * step;
      this.springValues[index] += this.springVelocities[index] * step;
    }
    return this.springValues[index];
  }
  private offset(bone: Object3D | undefined, worldOffset: Vector3): void {
    if (!bone?.parent) return;
    bone.parent.updateWorldMatrix(true, false);
    this.inverse.copy(bone.parent.matrixWorld).invert(); this.inverseLinear.setFromMatrix4(this.inverse);
    bone.position.add(this.vector.copy(worldOffset).applyMatrix3(this.inverseLinear));
  }
  private worldTurn(bone: Object3D | undefined, axis: Vector3, degrees: number): void {
    if (!bone) return;
    bone.updateWorldMatrix(true, false); bone.getWorldQuaternion(this.worldRotation);
    this.rotation.setFromAxisAngle(axis, -degrees * Math.PI / 180).multiply(this.worldRotation);
    if (bone.parent) { bone.parent.getWorldQuaternion(this.worldRotation); this.worldRotation.invert(); this.rotation.premultiply(this.worldRotation); }
    bone.quaternion.copy(this.rotation);
  }
  private applyGroundElastic(runner: Runner, dt: number, state: string, action: AnimationAction): void {
    this.root.getWorldQuaternion(this.worldRotation);
    this.right.set(1, 0, 0).applyQuaternion(this.worldRotation);
    this.up.set(0, 1, 0).applyQuaternion(this.worldRotation);
    this.forward.set(0, 0, -1).applyQuaternion(this.worldRotation);
    const upper = this.spring(0, runner.lateral, 0.023, dt);
    const head = this.spring(1, upper, 0.052, dt);
    const lateralSpeed = (runner.lateral - this.previousX) / Math.max(0.001, dt); this.previousX = runner.lateral;
    const lean = this.spring(2, Math.max(-18, Math.min(18, lateralSpeed * 1.3)), 0.035, dt);
    const upperLag = Math.max(-0.15, Math.min(0.15, upper - runner.lateral));
    const extraHeadLag = Math.max(-0.11, Math.min(0.11, head - upper));
    const landing = this.landingRemaining > 0 ? Math.sin(Math.PI * (1 - this.landingRemaining / 0.2)) : 0;
    const bodyY = this.spring(3, -0.10 * landing, 0.024, dt);
    const headY = this.spring(4, 0.025 * landing, 0.035, dt);
    const stretch = Math.max(-0.12, Math.min(0.10, headY - bodyY));
    this.offset(this.waist, this.right.clone().multiplyScalar(upperLag).add(new Vector3(0, bodyY, 0)));
    const neck = this.right.clone().multiplyScalar(extraHeadLag).add(new Vector3(0, stretch, 0));
    this.offset(this.neckLow, neck.clone().multiplyScalar(0.35));
    this.offset(this.neckHigh, neck.clone().multiplyScalar(0.35));
    this.offset(this.head, neck.clone().multiplyScalar(0.30));
    this.worldTurn(this.waist, this.forward, lean); this.worldTurn(this.head, this.forward, extraHeadLag * -30);
    if (state === 'RunAlternate' && this.head && !this.lookbackActive) {
      const phase = action.time / action.getClip().duration;
      const cycle = ((phase % 1) - 0.08) * Math.PI * 2;
      const bounce = Math.sin(cycle * 2) * action.getEffectiveWeight();
      this.offset(this.head, this.up.clone().multiplyScalar(0.018 * bounce));
      this.worldTurn(this.head, this.right, 2.2 * bounce);
      this.worldTurn(this.head, this.forward, 1.6 * Math.sin(cycle) * action.getEffectiveWeight());
    }
  }
}

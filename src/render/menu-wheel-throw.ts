import { Object3D, Quaternion, Vector3, type Group } from 'three';
import { APPROVED_FAST80_THROW, LOBBY_WHEEL, REFERENCE_THROW_BIND, REFERENCE_THROW_PREVIEW } from '../config/lobby-wheel';

interface WheelData {
  schemaVersion: number; actor: string; duration: number; fps: number; frames: number;
  releasePhase: number; tracks: Array<{name: string; rotations: number[][]; positions?: number[][]; scales?: number[][]}>;
}
const data = new Map<string, WheelData>();
let pending: Promise<void> | null = null;

export function preloadMenuWheelThrows(): Promise<void> {
  pending ??= Promise.all(['nannan', 'lulu', 'tete'].map(async name => {
    const folder = APPROVED_FAST80_THROW ? 'menu-fast80' : REFERENCE_THROW_BIND ? 'menu-reference-bind' : REFERENCE_THROW_PREVIEW ? 'menu-reference-transition' : 'menu-wheel';
    const result = await fetch(new URL(`./assets/characters/${folder}/${name}.json`, location.href));
    if (!result.ok) throw new Error(`Blender wheel throw unavailable: ${name}`);
    const clip = await result.json() as WheelData;
    if (clip.schemaVersion !== 1 || clip.actor !== name || Math.abs(clip.duration - LOBBY_WHEEL.authoredCycleSeconds) > 1e-6 ||
      Math.abs(clip.releasePhase - LOBBY_WHEEL.releasePhase) > 1e-6) throw new Error(`Wheel timing mismatch: ${name}`);
    data.set(name, clip);
  })).then(() => {});
  return pending;
}

/** Blender arm layer; user-approved elastic extension is capped at 1.18. */
export class MenuWheelThrow {
  private readonly clip: WheelData;
  private readonly tracks: Array<{bone: Object3D; keys: number[][]; positions?: number[][]; scales?: number[][];
    saved: Quaternion; savedPosition: Vector3; savedScale: Vector3;
    sampled: Quaternion; sampledPosition: Vector3; sampledScale: Vector3}>;
  private applied = false;
  private readonly first = new Quaternion();
  private readonly second = new Quaternion();

  constructor(private readonly root: Group, actor: string) {
    const clip = data.get(actor);
    if (!clip) throw new Error(`Wheel throw not preloaded: ${actor}`);
    this.clip = clip;
    this.tracks = clip.tracks.map(track => {
      const bone = root.getObjectByName(track.name);
      if (!bone) throw new Error(`Wheel arm bone missing: ${actor}/${track.name}`);
      return {bone, keys: track.rotations, positions: track.positions, scales: track.scales,
        saved: bone.quaternion.clone(), savedPosition: bone.position.clone(), savedScale: bone.scale.clone(),
        sampled: bone.quaternion.clone(), sampledPosition: bone.position.clone(), sampledScale: bone.scale.clone()};
    });
  }

  restore(): void {
    if (!this.applied) return;
    for (const track of this.tracks) {
      track.bone.quaternion.copy(track.saved); track.bone.position.copy(track.savedPosition); track.bone.scale.copy(track.savedScale);
    }
    this.applied = false;
  }

  sample(phase: number): void {
    for (const track of this.tracks) {
      track.saved.copy(track.bone.quaternion); track.savedPosition.copy(track.bone.position); track.savedScale.copy(track.bone.scale);
    }
    this.apply(phase);
    for (const track of this.tracks) {
      track.sampled.copy(track.bone.quaternion);
      track.sampledPosition.copy(track.bone.position); track.sampledScale.copy(track.bone.scale);
    }
    this.applied = true;
  }

  /** Sample the authored release instead of a later threshold-crossing frame. */
  atRelease<T>(callback: () => T): T {
    const saved = this.tracks.map(track => ({rotation: track.bone.quaternion.clone(), position: track.bone.position.clone(), scale: track.bone.scale.clone()}));
    this.apply(LOBBY_WHEEL.releasePhase);
    // Gaze runs after the authored body layer and can rotate the waist as
    // well as the neck. Carry that additive layer onto the fixed release
    // sample, otherwise a glance launches the can beside the visible hand.
    if (this.applied) for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i];
      const delta = saved[i].rotation.clone().multiply(track.sampled.clone().invert()).normalize();
      track.bone.quaternion.premultiply(delta);
      track.bone.position.add(saved[i].position.clone().sub(track.sampledPosition));
      track.bone.scale.multiply(saved[i].scale.clone().divide(track.sampledScale));
    }
    this.root.updateWorldMatrix(true, true);
    try { return callback(); }
    finally {
      for (let i = 0; i < saved.length; i++) {
        this.tracks[i].bone.quaternion.copy(saved[i].rotation);
        this.tracks[i].bone.position.copy(saved[i].position); this.tracks[i].bone.scale.copy(saved[i].scale);
      }
      this.root.updateWorldMatrix(true, true);
    }
  }

  private apply(phase: number): void {
    const frame = Math.max(0, Math.min(1, phase)) * (this.clip.frames - 1);
    const a = Math.floor(frame), b = Math.min(a + 1, this.clip.frames - 1), u = frame - a;
    for (const track of this.tracks) {
      this.first.fromArray(track.keys[a]); this.second.fromArray(track.keys[b]);
      track.bone.quaternion.slerpQuaternions(this.first, this.second, u);
      if (track.positions) track.bone.position.fromArray(track.positions[a]).lerp(this.vector.fromArray(track.positions[b]), u);
      if (track.scales) track.bone.scale.fromArray(track.scales[a]).lerp(this.vector.fromArray(track.scales[b]), u);
    }
  }
  private readonly vector = new Vector3();
}

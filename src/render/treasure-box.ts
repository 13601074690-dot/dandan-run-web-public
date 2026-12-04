import { AnimationClip, AnimationMixer, Box3, Group, LoopOnce, Mesh, Vector3, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TREASURE_BOX, treasurePose, treasureStaysClosed, type TreasureOutcome } from '../config/treasure-box';
import { applyCurvedWorld } from './curved-world';
import { TreasureBoxFx } from './treasure-box-fx';
import { TreasureDarkSmoke } from './treasure-dark-smoke';
import { TreasureStripeHalo } from './treasure-stripe-halo';
import { TreasureInk } from './treasure-ink';

let template: Group | null = null;
let clip: AnimationClip;
let pending: Promise<void> | null = null;

export function preloadTreasureBox(): Promise<void> {
  if (pending) return pending;
  pending = new GLTFLoader().loadAsync('./assets/obstacles/gti-openable.glb').then(gltf => {
    template = gltf.scene;
    clip = gltf.animations[0];
    if (!clip || !template.getObjectByName('CTRL_Lid_Rear_Hinge')) throw new Error('GTI case hinge/animation missing');
    const seen = new Set<Material>();
    template.traverse(o => {
      if (!(o instanceof Mesh)) return;
      o.frustumCulled = false;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) if (!seen.has(m)) { seen.add(m); applyCurvedWorld(m); }
    });
  }).catch(error => { pending = null; throw error; });
  return pending;
}

export class TreasureBoxVisual {
  readonly group = new Group();
  readonly pose = new Group();
  readonly model: Group;
  readonly fx = new TreasureBoxFx();
  readonly darkSmoke = new TreasureDarkSmoke();
  readonly stripeHalo = new TreasureStripeHalo(this.fx.aperture, this.fx.palette);
  private readonly ink: TreasureInk;
  private readonly mixer: AnimationMixer;
  private lastSourceTime = Number.NaN;
  private readonly lid: Object3D;

  constructor() {
    if (!template) throw new Error('GTI case must be preloaded');
    this.model = template.clone(true);
    this.lid = this.model.getObjectByName('CTRL_Lid_Rear_Hinge')!;
    this.ink = new TreasureInk(this.model);
    this.model.scale.setScalar(TREASURE_BOX.scale);
    this.pose.name = 'GTI case yaw right 30 degrees';
    // Source +Z is the front label; route-local -Z faces the approaching runner.
    this.pose.rotation.y = Math.PI + TREASURE_BOX.yawDegrees * Math.PI / 180;
    this.pose.add(this.model, this.stripeHalo.group, this.fx.group, this.fx.seam, this.darkSmoke.group);
    this.group.add(this.pose);
    this.mixer = new AnimationMixer(this.model);
    const action = this.mixer.clipAction(clip);
    action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; action.play();
    this.sample(-1);
  }

  sample(elapsed: number, time = Math.max(0,elapsed), outcome?: TreasureOutcome): void {
    const c = TREASURE_BOX;
    const closed = treasureStaysClosed(outcome);
    const { sourceTime, lidDegrees, reveal, burstAge } = treasurePose(closed ? -1 : elapsed);
    if (sourceTime !== this.lastSourceTime) {
      this.mixer.setTime(sourceTime);
      this.lastSourceTime = sourceTime;
    }
    // Keep the source hinge and lock controls; drive the spring on its true axis.
    this.lid.rotation.x = -lidDegrees * Math.PI / 180;
    let roll = 0, pitch = 0, squash = 0;
    if (elapsed >= 0 && elapsed < c.shakeSeconds) {
      const t = elapsed / c.shakeSeconds;
      const envelope = Math.sin(t * Math.PI);
      roll = Math.sin(t * Math.PI * 5) * 0.105 * envelope;
      pitch = Math.sin(t * Math.PI * 4 + 0.5) * 0.045 * envelope;
      squash = Math.sin(t * Math.PI * 6) * 0.055 * envelope;
    } else if (closed && elapsed >= c.shakeSeconds) {
      const t = elapsed - c.shakeSeconds;
      const gain = Math.min(1, t / 0.13);
      roll = Math.sin(t * 17) * 0.03 * gain;
      pitch = Math.sin(t * 13) * 0.013 * gain;
    }
    this.pose.rotation.set(pitch, Math.PI + c.yawDegrees * Math.PI / 180, roll, 'YXZ');
    this.pose.scale.set(1-squash*0.5, 1+squash, 1-squash*0.5);
    // Raise the rocked bottom just enough to keep its corners above the floor.
    this.pose.position.y = Math.abs(Math.sin(roll))*0.73 + Math.abs(Math.sin(pitch))*0.56;
    this.fx.aperture.update(this.pose,this.lid);
    const isHazard = outcome === 'hazard';
    this.fx.palette.value = 1;
    this.fx.sample(isHazard ? -1 : burstAge, isHazard ? 0 : reveal);
    this.fx.sampleClosedSeam(closed ? elapsed - c.shakeSeconds : -1);
    this.stripeHalo.sample(time, isHazard ? 0 : reveal, isHazard ? -1 : burstAge);
    this.darkSmoke.sample(isHazard ? burstAge : -1, isHazard ? reveal : 0);
  }

  dispose(): void {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); this.ink.dispose();this.fx.dispose();this.darkSmoke.dispose();this.stripeHalo.dispose();
  }
}

export function createTreasureBox(): TreasureBoxVisual { return new TreasureBoxVisual(); }

/** A closed copy of the actual GTI case, with its hinge/locks in their authored
 * closed pose. This shares source textures/geometry and creates no opening FX. */
export function createClosedTreasureBox(width?: number): { group: Group; halfSize: Vector3; dispose: () => void } {
  if (!template) throw new Error('GTI case must be preloaded');
  const model = template.clone(true), group = new Group();
  const mixer = new AnimationMixer(model);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(treasurePose(-1).sourceTime);
  model.getObjectByName('CTRL_Lid_Rear_Hinge')!.rotation.x = 0;
  model.updateWorldMatrix(true, true);
  const bounds = new Box3().setFromObject(model), size = bounds.getSize(new Vector3());
  const scale = width === undefined ? TREASURE_BOX.scale : width / Math.max(size.x, size.z);
  const centre = bounds.getCenter(new Vector3());
  model.scale.multiplyScalar(scale);
  model.position.sub(centre).multiplyScalar(scale);
  const ink = new TreasureInk(model);
  group.name = '抓捕变身 · GTI闭盒';
  group.add(model);
  // The visible contour also needs support: its GPU normal extrusion extends
  // .008 source units beyond the solid shell, including its lower corners.
  const halfSize = size.multiplyScalar(scale * .5).addScalar(.008 * scale);
  return { group, halfSize, dispose: () => {
    mixer.stopAllAction(); mixer.uncacheRoot(model); ink.dispose(); group.removeFromParent();
  } };
}

import { AnimationAction, AnimationClip, AnimationMixer, Group, LoopOnce, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FORKLIFT } from '../config/forklift';
import type { ForkliftState } from '../game/model';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';

interface ForkliftTemplate {
  scene: Group;
  clip: AnimationClip | null;
}

let forkliftTemplate: ForkliftTemplate | null = null;

export async function preloadForkliftObstacle(): Promise<void> {
  if (forkliftTemplate) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync('./assets/obstacles/forklift-lift.glb');
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.frustumCulled = false;
    object.castShadow = true;
    object.receiveShadow = true;
    object.customDepthMaterial = getCurvedDepthMaterial();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      applyCurvedWorld(material);
    }
  });
  const clip = gltf.animations.find((a) => a.name === 'ForkliftLiftUp') ?? gltf.animations[0] ?? null;
  forkliftTemplate = { scene: gltf.scene, clip };
}

export function forkliftTemplates(): Group[] {
  return forkliftTemplate ? [forkliftTemplate.scene] : [];
}

export class ForkliftObstacleVisual {
  readonly group = new Group();
  private readonly rig = new Group();
  private readonly mixer: AnimationMixer | null = null;
  private readonly action: AnimationAction | null = null;
  private readonly clipDuration: number;

  constructor(state?: ForkliftState) {
    if (!forkliftTemplate) {
      throw new Error('Forklift obstacle asset was not preloaded');
    }
    const model = forkliftTemplate.scene.clone(true);
    this.rig.name = 'forklift-rig';
    this.rig.add(model);
    if (state) {
      this.rig.rotation.y = (state.facing === 1 ? 0 : Math.PI) + state.yawOffset;
      this.rig.position.x = state.lateralOffset;
    }
    this.group.add(this.rig);

    this.clipDuration = forkliftTemplate.clip?.duration ?? (FORKLIFT.clipStartTime + FORKLIFT.liftDuration);
    if (forkliftTemplate.clip) {
      this.mixer = new AnimationMixer(model);
      this.action = this.mixer.clipAction(forkliftTemplate.clip);
      this.action.setLoop(LoopOnce, 1);
      this.action.clampWhenFinished = true;
      this.action.play();
      this.action.time = 0;
      this.mixer.update(0);
    }
  }

  sample(state: ForkliftState, now: number): void {
    if (!this.mixer || !this.action) return;
    this.action.paused = false;
    this.action.enabled = true;
    if (state.startedAt === null) {
      this.action.time = 0;
      this.mixer.update(0);
      return;
    }
    const elapsed = Math.max(0, now - state.startedAt);
    const t = Math.min(this.clipDuration, FORKLIFT.clipStartTime + elapsed);
    this.action.time = t;
    this.mixer.update(0);
  }

  dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
    }
  }
}

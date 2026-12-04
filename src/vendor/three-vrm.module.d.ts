import type { Group, Object3D } from 'three';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
export interface VRM {
  scene: Group;
  humanoid: { autoUpdateHumanBones: boolean };
  springBoneManager?: { reset(): void };
  expressionManager?: { setValue(name: string, weight: number): void; getValue(name: string): number | null };
  update(dt: number): void;
}
export class VRMLoaderPlugin implements GLTFLoaderPlugin {
  constructor(parser: GLTFParser);
  readonly name: string;
}
export const VRMUtils: { deepDispose(root: Object3D): void };

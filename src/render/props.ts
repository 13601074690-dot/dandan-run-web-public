import { Group, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MILITARY_HARD_CASE_SCALE, type ImportedObstacleVisual } from '../config/imported-obstacles';
import type { SafeVisual } from '../config/safe-obstacles';
import type { ObstacleVisual } from '../game/model';
import { applyCurvedWorld, getCurvedDepthMaterial } from './curved-world';
import { createTreasureBox } from './treasure-box';
import {
  createOriginalCoinVisual, createOriginalCollapseCrates, createOriginalObstacleVisual,
  disposeOriginalObstacleAssets, type OriginalCollapseInstance,
} from './native-obstacles';

const IMPORTED_ASSETS = {
  militaryHardCase: 'military-hard-case',
  wideCoffeeVendor: 'wide-coffee-vendor',
  juiceVendor: 'juice-vendor',
} as const satisfies Record<ImportedObstacleVisual, string>;
const importedTemplates = new Map<ImportedObstacleVisual, Group>();

export async function preloadImportedObstacleAssets(): Promise<void> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const visuals = Object.keys(IMPORTED_ASSETS) as ImportedObstacleVisual[];
  const entries = await Promise.all(visuals.map(async visual => {
    const { scene } = await loader.loadAsync(`./assets/obstacles/${IMPORTED_ASSETS[visual]}.glb`);
    if (visual === 'militaryHardCase') scene.scale.setScalar(MILITARY_HARD_CASE_SCALE);
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      object.frustumCulled = false;
      object.castShadow = true;
      object.receiveShadow = true;
      object.customDepthMaterial = getCurvedDepthMaterial();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        applyCurvedWorld(material);
      }
    });
    return [visual, scene] as const;
  }));
  for (const [visual, scene] of entries) importedTemplates.set(visual, scene);
}

export function importedObstacleTemplates(): Group[] {
  return [...importedTemplates.values()];
}

export type CollapseCrates = OriginalCollapseInstance;
export const createCollapseCrates = createOriginalCollapseCrates;
export const createCoinVisual = createOriginalCoinVisual;
export const disposeProps = disposeOriginalObstacleAssets;
export function createObstacleVisual(kind: Exclude<ObstacleVisual, SafeVisual | 'demulanChariot'>, onLeft = true): Group {
  if (kind === 'lowCase') return createTreasureBox().group;
  if (kind === 'militaryHardCase' || kind === 'wideCoffeeVendor' || kind === 'juiceVendor') {
    const template = importedTemplates.get(kind);
    if (!template) throw new Error(`Obstacle asset was not preloaded: ${kind}`);
    return template.clone(true);
  }
  return kind === 'collapse' ? createOriginalCollapseCrates().group : createOriginalObstacleVisual(kind, onLeft);
}

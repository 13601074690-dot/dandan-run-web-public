import { AnimationClip, Box3, Group, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CHARACTERS, type CharacterDefinition } from '../config/characters';
import { retargetClip } from './clip-retarget';
import { loadNativeCharacter, type NativeCharacterData } from './native-character';
import { OPENING_PANIC } from '../config/opening-panic';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

export type CharacterAssetVariant = 'gameplay' | 'menu';

export interface CharacterAsset {
  definition: CharacterDefinition;
  variant: CharacterAssetVariant;
  scene: Group;
  animations: AnimationClip[];
  height: number;
  minY: number;
  native?: NativeCharacterData;
}

const assets = new Map<string, CharacterAsset>();
const openingClips = new Map<string, AnimationClip>();
const openingSourceClips = new Map<string, AnimationClip>();
const panicClips = new Map<string, AnimationClip>();
/** 2026-11-01 shot 2: the companions' lean, recoil and flailing bolt. */
const panicCompanionClips = new Map<string, AnimationClip>();
let openingSourceScene: Group | null = null;
let pending: Promise<void> | null = null;
let openingClipsPending: Promise<void> | null = null;

/** Native cartoon-opening clip source (bone-only tracks, 60 fps). */
const OPENING_CLIP_URL = './assets/characters/nannan-opening.glb';
/** 2026-10-30 opening panic performance, baked on the shared native skeleton. */
const PANIC_CLIP_DIR = './assets/characters/panic/';

export type CharacterLoadProgress = (loaded: number, total: number) => void;

function assetKey(id: string, variant: CharacterAssetVariant): string {
  return `${id}:${variant}`;
}

function measureBounds(root: Group): { height: number; minY: number } {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3().setFromObject(root);
  const size = bounds.getSize(new Vector3());
  return {
    height: size.y > 0.001 ? size.y : 1,
    minY: bounds.min.y,
  };
}

/**
 * Loads the three original gameplay GLBs plus the restored native main-menu
 * GLBs. The menu set is deliberately separate: after the 2026-10-26 rollback
 * each character performs its own native `CorridorThrowLoop` and selection
 * pose instead of Nannan's clips retargeted onto everyone.
 */
export function preloadCharacterAssets(onProgress?: CharacterLoadProgress): Promise<void> {
  if (pending) return pending;
  const loader = new GLTFLoader();
  const mobile = detectMobileGpuDevice();
  let loaded = 0;
  const jobs = CHARACTERS.flatMap((definition) => {
    const variants: Array<{ variant: CharacterAssetVariant; url: string }> = [
      { variant: 'gameplay', url: definition.asset },
      { variant: 'menu', url: definition.menuAsset },
    ];
    return variants.map(({ variant, url }) => async () => {
      const gltf =
        variant === 'gameplay'
          ? await loadNativeCharacter(definition.id).then((native) => ({
              scene: native.scene,
              animations: native.animations,
              native: native.data,
            }))
          : await loader
              .loadAsync(new URL(url, location.href).href)
              .then((res) => ({ scene: res.scene, animations: res.animations, native: undefined }));
      gltf.scene.updateWorldMatrix(true, true);
      gltf.scene.traverse((object) => {
        if (object instanceof SkinnedMesh) {
          object.frustumCulled = false;
        }
      });
      const bounds = measureBounds(gltf.scene);
      assets.set(assetKey(definition.id, variant), {
        definition,
        variant,
        scene: gltf.scene,
        animations: gltf.animations,
        height: bounds.height,
        minY: bounds.minY,
        native: gltf.native,
      });
      loaded += 1;
      onProgress?.(loaded, jobs.length);
    });
  });

  if (mobile) {
    // 移动端逐个解码角色模型与 JSON 动作，避免并发解码尖峰触发 iOS Safari Jetsam
    pending = (async () => {
      for (const runJob of jobs) {
        await runJob();
      }
    })();
  } else {
    pending = Promise.all(jobs.map((runJob) => runJob())).then(() => undefined);
  }
  return pending;
}

/**
 * 开场动画与惊慌过场骨骼数据：仅在点击“开跑”时按需加载（从主菜单首屏剥离，节省 JS 堆与启动时间）。
 */
export function preloadOpeningCharacterClips(): Promise<void> {
  if (openingClipsPending) return openingClipsPending;
  const loader = new GLTFLoader();
  const panicFiles = [
    ...new Set([
      ...Object.values(OPENING_PANIC.clipFiles),
      ...Object.values(OPENING_PANIC.companionClipFiles ?? {}),
    ]),
  ];
  const requests: Promise<unknown>[] = [
    loader.loadAsync(new URL(OPENING_CLIP_URL, location.href).href).then((gltf) => {
      gltf.scene.updateWorldMatrix(true, true);
      openingSourceScene = gltf.scene;
      for (const clip of gltf.animations) {
        openingSourceClips.set(clip.name, clip);
      }
    }),
  ];
  for (const file of panicFiles) {
    requests.push(
      fetch(new URL(PANIC_CLIP_DIR + file, location.href).href)
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .then((json) => {
          const clip = AnimationClip.parse(json);
          for (const [id, name] of Object.entries(OPENING_PANIC.clipFiles)) if (name === file) panicClips.set(id, clip);
          for (const [id, name] of Object.entries(OPENING_PANIC.companionClipFiles ?? {})) if (name === file) panicCompanionClips.set(id, clip);
        })
        .catch((error) => console.error('开场惊慌动作读取失败', file, error)),
    );
  }
  openingClipsPending = Promise.all(requests).then(() => {
    const gameplay = assets.get(assetKey('nannan', 'gameplay'));
    if (!gameplay || !openingSourceScene) return;
    for (const [name, clip] of openingSourceClips) {
      const exact = gameplay.animations.find((candidate) => candidate.name === name);
      openingClips.set(name, exact ?? retargetClip(clip, openingSourceScene, gameplay.scene));
    }
  });
  return openingClipsPending;
}

/** Restored `Nannan_OpeningCartoon` / `Nannan_CartoonRun` source clips. */
export function getOpeningClip(name: string, characterId = 'nannan'): AnimationClip | null {
  const exact = assets.get(assetKey(characterId, 'gameplay'))?.animations.find(clip => clip.name === name);
  return exact ?? openingClips.get(name) ?? null;
}

/** Opening panic clip for this character's gameplay rig (null if not baked/loaded). */
export function getPanicClip(characterId: string, companion = false): AnimationClip | null {
  return (companion ? panicCompanionClips : panicClips).get(characterId) ?? null;
}

export function getCharacterAsset(
  id: string,
  variant: CharacterAssetVariant = 'gameplay',
): CharacterAsset {
  const asset = assets.get(assetKey(id, variant));
  if (!asset) throw new Error(`Character asset "${id}" (${variant}) was not preloaded`);
  return asset;
}

export function hasCharacterAsset(id: string, variant: CharacterAssetVariant = 'gameplay'): boolean {
  return assets.has(assetKey(id, variant));
}

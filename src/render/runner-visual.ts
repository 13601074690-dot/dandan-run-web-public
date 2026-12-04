import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BackSide,
  BufferGeometry,
  CircleGeometry,
  DataTexture,
  Euler,
  Float32BufferAttribute,
  Group,
  LoopOnce,
  LoopRepeat,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  Quaternion,
  RedFormat,
  SkinnedMesh,
  Vector3,
} from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { PLAYER } from '../config/rules';
import { MENU_POSE, MENU_THROW } from '../config/menu';
import { getCharacterAsset, getOpeningClip, getPanicClip, type CharacterAssetVariant } from './character-assets';
import { OPENING_PANIC, panicRunPhase } from '../config/opening-panic';
import { placeOnRoute, shortestAngle } from './coords';
import { applyCurvedWorld } from './curved-world';
import { NativeContinuousSkin } from './native-continuous-skin';
import { NativeRoundSkin } from './native-round-skin';
import { NativeTongueLookback } from './native-tongue-lookback';
import { NativeMotion } from './native-motion';
import { LuluPresentation } from './lulu-presentation';
import type { NannanRagePose } from './nannan-rage-hand';
import type { NannanTapFlinch } from '../game/nannan-rage-controller';
import type { NannanRunGait, NoodleRunStyle, NoodleWheelLook } from './nannan-noodle-run';
import { AvatarInk, type AvatarId } from './avatar-ink';
import { applyRunnerTurbulence } from './runner-turbulence';
import { applyRunnerReaction } from './runner-reaction';
import { RunGadgetPose } from './run-gadget-pose';
import type { GadgetUse, RunGadgetId } from '../config/run-gadgets';
import type { NativeMaterial } from './native-character';
import type { Runner } from '../game/runner';
import type { RouteWorld } from '../game/route';
import {
  FACE_SHOCK_FRAGMENT_PARS, FACE_SHOCK_NORMAL, FACE_SHOCK_VERTEX, FACE_SHOCK_VERTEX_PARS, bindFaceShock, createFaceShockUniforms,
  faceShockState, loadFaceShock, type FaceShockAssets, type FaceShockUniforms,
} from './face-shock';
import { attachShockFace, type ShockFaceHandle } from './shock-face-decal';

export interface MascotPalette {
  body: number;
  limb: number;
  deep: number;
  accent: number;
  shoe: number;
  leaf: number;
  inner: number;
}

const TOON_STEPS = new Uint8Array([64, 148, 222, 255]);
const TOON_RAMP = new DataTexture(TOON_STEPS, TOON_STEPS.length, 1, RedFormat);
TOON_RAMP.minFilter = NearestFilter;
TOON_RAMP.magFilter = NearestFilter;
TOON_RAMP.needsUpdate = true;

const INK = 0x0b0d11;
/** `OpeningSequence.CartoonDuration`: the opening clip is scrubbed over 4 s. */
const OPENING_CARTOON_SECONDS = 4;

function createToonMaterial(source: Material): MeshToonMaterial {
  const standard = source as MeshStandardMaterial;
  const map = standard.map ?? null;
  const material = new MeshToonMaterial({
    map,
    gradientMap: TOON_RAMP,
    color: map ? 0xffffff : standard.color ?? 0xffffff,
    side: standard.side,
    transparent: false,
    vertexColors: standard.vertexColors,
  });
  applyCurvedWorld(material);
  // Driven by the pose freeze: flatten the shaded 3D render into the same
  // printed ink plane as the graffiti backdrop.
  const printFreeze = { value: 0 };
  material.userData.printFreezeUniform = printFreeze;

  // Keep the original photographic texture legible instead of posterising it
  // into blotches; only a light ink-flatten is applied at close range.
  const native = source.userData.nativeMaterial as NativeMaterial | undefined;
  const suitMask = source.userData.nativeSuitMask;
  const suitColor = native?.colors._SuitColor;
  // Opening shocked face (face-shock.ts). Every toon material carries the
  // layer at weight 0 so all characters share one program and the boot
  // warm-up compiles it; only the bound face mesh ever raises the weight.
  const faceShock = createFaceShockUniforms();
  material.userData.faceShock = faceShock;
  const baseCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    baseCompile.call(material, shader, renderer);
    shader.uniforms.uPrintFreeze = printFreeze;
    Object.assign(shader.uniforms, faceShock);
    shader.vertexShader = FACE_SHOCK_VERTEX_PARS + shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>\n${FACE_SHOCK_NORMAL}`,
    ).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${FACE_SHOCK_VERTEX}`,
    );
    shader.fragmentShader = 'uniform float uPrintFreeze;\nfloat printSkinMask = 0.0;\n' + FACE_SHOCK_FRAGMENT_PARS + shader.fragmentShader;
    if (suitMask && suitColor) {
      shader.uniforms.uNativeSuitMask = {value: suitMask};
      shader.uniforms.uNativeSuitColor = {value: new Vector3(suitColor[0], suitColor[1], suitColor[2])};
      shader.fragmentShader = 'uniform sampler2D uNativeSuitMask;\nuniform vec3 uNativeSuitColor;\n' + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
#ifdef USE_MAP
  vec2 printTexel = vec2(1.0 / 1024.0, 1.0 / 1024.0);
  vec4 printSample = texture2D(map, vMapUv);
  vec3 printLumaWeights = vec3(0.299, 0.587, 0.114);
  float printSourceLuma = dot(printSample.rgb, printLumaWeights);
  printSample = faceShockApply(printSample);
  float printLuma = dot(printSample.rgb, printLumaWeights);
  float printEdgeX = abs(dot(texture2D(map, vMapUv + vec2(printTexel.x, 0.0)).rgb, printLumaWeights) - printSourceLuma);
  float printEdgeY = abs(dot(texture2D(map, vMapUv + vec2(0.0, printTexel.y)).rgb, printLumaWeights) - printSourceLuma);
  if (faceShockAmount > 0.0) {
    // Ink edges of the projected expression, not of the photo underneath.
    float faceShockStep = 3.0 / uFaceShockGrid.w;
    float faceShockLuma = dot(faceShockColor(faceShockLocal), printLumaWeights);
    float faceShockEdgeX = abs(dot(faceShockColor(faceShockLocal + vec2(faceShockStep, 0.0)), printLumaWeights) - faceShockLuma);
    float faceShockEdgeY = abs(dot(faceShockColor(faceShockLocal + vec2(0.0, faceShockStep)), printLumaWeights) - faceShockLuma);
    printEdgeX = mix(printEdgeX, faceShockEdgeX, faceShockAmount);
    printEdgeY = mix(printEdgeY, faceShockEdgeY, faceShockAmount);
  }
  vec3 printColor = floor(printSample.rgb * 10.0 + 0.5) / 10.0;
  printColor = mix(printSample.rgb, printColor, 0.18);
  printColor = mix(vec3(dot(printColor, printLumaWeights)), printColor, 1.06);
  float printMax = max(printColor.r, max(printColor.g, printColor.b));
  float printMin = min(printColor.r, min(printColor.g, printColor.b));
  float printSat = (printMax - printMin) / max(printMax, 0.001);
  float printFreeze = clamp(uPrintFreeze, 0.0, 1.0);
  // Skin is warm and only lightly saturated. Deep-red suits, orange props and
  // yellow accents are far more saturated, so they are excluded. Posterising
  // the face without this guard turns the baked eye-socket shadow into what
  // looks like smeared war paint; this keeps it a printed skin tone instead.
  float printSkin = smoothstep(0.015, 0.06, printColor.r - printColor.b)
    * smoothstep(0.005, 0.03, printColor.g - printColor.b)
    * (1.0 - smoothstep(0.72, 0.84, printSat))
    * smoothstep(0.10, 0.26, printMax)
    * printFreeze;
  printSkinMask = printSkin;
  vec3 printSkinLuma = vec3(dot(printColor, printLumaWeights));
  printColor = mix(
    printColor,
    printSkinLuma + (printColor - printSkinLuma) * 0.25,
    printSkin * 0.9
  );
  float printSkinDark = 1.0 - smoothstep(0.10, 0.36, dot(printColor, printLumaWeights));
  printColor = mix(printColor, vec3(0.50, 0.40, 0.35), printSkin * printSkinDark * 0.16);
  float printInk = smoothstep(0.075, 0.22, printEdgeX + printEdgeY);
  printColor *= 1.0 - printInk * 0.20;
  printInk = smoothstep(mix(0.075, 0.04, printFreeze), mix(0.22, 0.14, printFreeze), printEdgeX + printEdgeY);
  printColor *= 1.0 - printInk * mix(0.20, 0.36, printFreeze);
  vec3 frozenChroma = printColor - vec3(dot(printColor, printLumaWeights));
  float frozenLuma = floor(dot(printColor, printLumaWeights) * 5.0 + 0.5) / 5.0;
  printColor = mix(printColor, vec3(frozenLuma) + frozenChroma * 0.72, printFreeze * 0.92);
  diffuseColor.rgb *= clamp(printColor, 0.0, 1.0);
#endif
`,
    );
    // Freeze flatten: quantise the lit result so the character reads as a
    // printed cel on the same ink sheet as the graffiti wall.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
  float freezeMix = clamp(uPrintFreeze, 0.0, 1.0);
  float freezeLumaOut = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
  float freezeQuant = floor(freezeLumaOut * 4.0 + 0.5) / 4.0;
  vec3 freezeLight = vec3(freezeQuant) + (outgoingLight - vec3(freezeLumaOut)) * 0.9;
  // Lit skin shadows get the same neutralisation so the face stays a cel tone
  // rather than a red mask once the shading is quantised.
  float skinOut = clamp(printSkinMask, 0.0, 1.0);
  freezeLight = mix(freezeLight, vec3(freezeQuant) + (freezeLight - vec3(freezeQuant)) * 0.45, skinOut * 0.8);
  outgoingLight = mix(outgoingLight, freezeLight, freezeMix * 0.55);
  #include <opaque_fragment>
`,
    );
  };
  if (suitMask && suitColor) {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec4 printSample = texture2D(map, vMapUv);',
        'vec4 printSample = texture2D(map, vMapUv);\n  printSample.rgb = mix(printSample.rgb, uNativeSuitColor, texture2D(uNativeSuitMask, vMapUv).r * 0.92);',
      );
    };
  }
  const withProgram = material as MeshToonMaterial & { customProgramCacheKey?: () => string };
  withProgram.customProgramCacheKey = () => suitMask ? 'toon-inkmap-native-suit-v3-face' : 'toon-inkmap-v4-face';
  return material;
}

function makeInkOutline(width: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    color: INK,
    side: BackSide,
    fog: false,
    toneMapped: false,
  });
  material.userData.outlineWidth = width;
  material.onBeforeCompile = (shader) => {
    const uniform = { value: material.userData.outlineWidth as number };
    shader.uniforms.uOutlineWidth = uniform;
    material.userData.outlineUniform = uniform;
    shader.vertexShader =
      'uniform float uOutlineWidth;\nattribute float aOutlineMask;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <skinning_vertex>',
      /* glsl */ `
#include <skinning_vertex>
#if !defined(USE_ENVMAP) && !defined(USE_SKINNING)
  vec3 objectNormal = vec3(normal);
#endif
  transformed += normalize(objectNormal) * uOutlineWidth * aOutlineMask;
`,
    );
  };
  material.customProgramCacheKey = () => 'ink-hull-v3';
  return material;
}

interface SkinAtlas {
  width: number;
  height: number;
  skin: Uint8Array;
}

const skinAtlasCache = new WeakMap<object, SkinAtlas>();

/**
 * Warm atlas texels are skin. Dark nostrils, mouth creases and lash shadows
 * sit inside that region and would otherwise extrude into black cuts, so the
 * canvas mask is dilated before the per-vertex lookup.
 */
function buildSkinAtlas(image: CanvasImageSource, width: number, height: number): SkinAtlas | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const base = new Uint8Array(width * height);
  for (let i = 0; i < base.length; i += 1) {
    const p = i * 4;
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    const warm = r > 48 && r > b * 1.12 + 6 && r > g * 1.01;
    // Eye whites and teeth are bright and neutral; without this they would
    // extrude as black slivers inside the face.
    const bright =
      r > 120 && g > 108 && b > 96 && Math.abs(r - g) < 30 && Math.abs(g - b) < 40;
    if (warm || bright) base[i] = 1;
  }
  const radius = Math.max(2, Math.round(Math.min(width, height) * 0.006));
  // Morphological closing: fill the dark creases inside the face without
  // growing the skin region out past the hair and suit contours.
  // Separable box dilate → erode with running window counts: O(1) per texel
  // instead of O(radius). Bit-identical to the former nested-loop version
  // (verified on every fidelity atlas and randomised masks, 2026-10-30).
  const scratch = new Uint8Array(width * height);
  const widened = new Uint8Array(width * height);
  const columnHits = new Uint32Array(width);
  boxRows(base, scratch, width, height, radius, false);
  boxColumns(scratch, widened, width, height, radius, false, columnHits);
  boxRows(widened, scratch, width, height, radius, true);
  const skin = new Uint8Array(width * height);
  boxColumns(scratch, skin, width, height, radius, true, columnHits);
  return { width, height, skin };
}

/**
 * 1D box pass along rows. Dilate: 1 when any texel in [x-r, x+r] (clipped) is
 * 1. Erode: 1 only when none of them is 0.
 */
function boxRows(
  source: Uint8Array, target: Uint8Array, width: number, height: number, radius: number, erode: boolean,
): void {
  const want = erode ? 0 : 1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let hits = 0;
    const first = Math.min(width - 1, radius);
    for (let k = 0; k <= first; k += 1) if (source[row + k] === want) hits += 1;
    for (let x = 0; x < width; x += 1) {
      target[row + x] = erode ? (hits === 0 ? 1 : 0) : (hits > 0 ? 1 : 0);
      const enter = x + radius + 1;
      if (enter < width && source[row + enter] === want) hits += 1;
      const leave = x - radius;
      if (leave >= 0 && source[row + leave] === want) hits -= 1;
    }
  }
}

/** Same pass along columns, sweeping whole rows for cache-friendly access. */
function boxColumns(
  source: Uint8Array, target: Uint8Array, width: number, height: number, radius: number, erode: boolean,
  hits: Uint32Array,
): void {
  const want = erode ? 0 : 1;
  hits.fill(0);
  const first = Math.min(height - 1, radius);
  for (let k = 0; k <= first; k += 1) {
    const row = k * width;
    for (let x = 0; x < width; x += 1) if (source[row + x] === want) hits[x] += 1;
  }
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      target[row + x] = erode ? (hits[x] === 0 ? 1 : 0) : (hits[x] > 0 ? 1 : 0);
    }
    const enter = y + radius + 1;
    if (enter < height) {
      const entering = enter * width;
      for (let x = 0; x < width; x += 1) if (source[entering + x] === want) hits[x] += 1;
    }
    const leave = y - radius;
    if (leave >= 0) {
      const leaving = leave * width;
      for (let x = 0; x < width; x += 1) if (source[leaving + x] === want) hits[x] -= 1;
    }
  }
}

/**
 * Atlas UVs occasionally put a lone face vertex on a suit/hair texel, which
 * the hull turns into a black spike over the nose. Two topology passes remove
 * those islands while leaving the hair and suit silhouette intact.
 */
function smoothSkinMask(mask: Float32Array, geometry: BufferGeometry): void {
  const index = geometry.index;
  const count = mask.length;
  if (!index || count === 0) return;
  const neighbours: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    neighbours[a].push(b, c);
    neighbours[b].push(a, c);
    neighbours[c].push(a, b);
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const next = mask.slice();
    for (let i = 0; i < count; i += 1) {
      const list = neighbours[i];
      if (list.length === 0) continue;
      let skin = 0;
      for (let k = 0; k < list.length; k += 1) {
        if (mask[list[k]] === 0) skin += 1;
      }
      if (mask[i] === 1 && skin > list.length * 0.5) next[i] = 0;
    }
    mask.set(next);
  }
}

/**
 * Inverted hulls treat every normal as a silhouette. On the scanned face that
 * lifts eye sockets and mouth creases into black cuts, so bake a per-vertex
 * skin mask from the atlas: hair/body keep the full printed contour, skin
 * gets no extrusion.
 */
function ensureSkinOutlineMask(mesh: Mesh): void {
  const geometry = mesh.geometry;
  if (geometry.getAttribute('aOutlineMask')) return;
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const map = source instanceof MeshToonMaterial ? source.map : null;
  const image = map?.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
  const count = position?.count ?? 0;
  const mask = new Float32Array(count);
  mask.fill(1);
  const width = image?.width ?? 0;
  const height = image?.height ?? 0;
  if (!uv || count === 0 || !image || width === 0 || height === 0) {
    geometry.setAttribute('aOutlineMask', new Float32BufferAttribute(mask, 1));
    return;
  }
  let atlas = skinAtlasCache.get(image);
  if (!atlas) {
    atlas = buildSkinAtlas(image, width, height) ?? undefined;
    if (atlas) skinAtlasCache.set(image, atlas);
  }
  if (!atlas) {
    geometry.setAttribute('aOutlineMask', new Float32BufferAttribute(mask, 1));
    return;
  }
  for (let i = 0; i < count; i += 1) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const px = Math.min(atlas.width - 1, Math.max(0, Math.floor(u * atlas.width)));
    const py = Math.min(atlas.height - 1, Math.max(0, Math.floor((map?.flipY ? 1 - v : v) * atlas.height)));
    mask[i] = atlas.skin[py * atlas.width + px] ? 0 : 1;
  }
  smoothSkinMask(mask, geometry);
  geometry.setAttribute('aOutlineMask', new Float32BufferAttribute(mask, 1));
}

/**
 * GLB-backed character rig. All three characters share the original Nannan
 * gameplay clip set; menu/select clips are per character.
 */
export class RunnerVisual {
  private rageActive = false;
  private luluPresentation: LuluPresentation | null = null;
  readonly group = new Group();
  readonly ready = true;
  private readonly shadow: Mesh;
  private readonly modelHolder = new Group();
  private readonly handAnchors = new Map<number, Group>();
  private readonly runGadgetPose = new RunGadgetPose();
  private gadgetPoseTarget: Object3D | null = null;
  private readonly outlineMaterials: MeshBasicMaterial[] = [];
  private avatarInk: AvatarInk | null = null;
  private mixer: AnimationMixer | null = null;
  private model: Group | null = null;
  private headBone: Object3D | null = null;
  private readonly faceCameraQuat = new Quaternion();
  private readonly faceCameraHead = new Vector3();
  private readonly faceCameraDir = new Vector3();
  private actions = new Map<string, AnimationAction>();
  private currentAction: AnimationAction | null = null;
  private materials: MeshToonMaterial[] = [];
  private nativeSkin: NativeContinuousSkin | null = null;
  private nativeRound: NativeRoundSkin | null = null;
  private nativeTongue: NativeTongueLookback | null = null;
  private nativeMotion: NativeMotion | null = null;
  private assetId = '';
  private yaw = 0;
  private elapsed = 0;
  private wasAirborne = false;
  private landTimer = 0;
  private lastJumpCount = 0;
  private throwCycleIndex = -1;
  private throwing = false;
  private selectedFrozen = false;
  private selectedAction: AnimationAction | null = null;
  /** Crossfade budget left after a deselect; the held pose eases back out. */
  private selectedReleaseTime = 0;
  private selectedReleaseTotal = 0;
  private layer = 0;
  private outlineWidthValue = 0.018;
  private headBase = new Quaternion();
  private headNudged = false;
  /** Bound shocked-face layer of the current model (face-shock.ts). */
  private faceShockBound: { uniforms: FaceShockUniforms[]; data: FaceShockAssets['data'] } | null = null;
  private faceShockToken = 0;
  /** 震惊脸第二版：贴在画面上看得见的脸网格上的覆盖层（shock-face-decal.ts），懒建、换模后重建。 */
  private shockDecal: ShockFaceHandle | null = null;
  private shockDecalRetry = 0;
  private openingAction: AnimationAction | null = null;
  private openingRunAction: AnimationAction | null = null;
  private openingActive = false;
  /** 2026-10-30 opening panic performance (posePanic). */
  private panicAction: AnimationAction | null = null;
  private panicClipCache: { asset: string; clip: AnimationClip } | null = null;
  private panicCompanionClipCache: { asset: string; clip: AnimationClip } | null = null;
  /** The playing panic action is the companion bake (2026-11-01 shot 2). */
  private panicCompanion = false;
  private panicTime = -1;
  private panicStretched = false;
  private modelScale = 1;
  private readonly displayHeight: number;
  private readonly assetVariant: CharacterAssetVariant;

  constructor(
    characterId = 'nannan',
    displayHeight = PLAYER.normalHeight,
    assetVariant: CharacterAssetVariant = 'gameplay',
  ) {
    this.displayHeight = displayHeight;
    this.assetVariant = assetVariant;
    this.group.name = 'runner';
    this.group.add(this.modelHolder);

    this.shadow = new Mesh(
      new CircleGeometry(0.62, 28),
      new MeshBasicMaterial({ color: 0x101820, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.name = 'runner-floor-shadow';
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 1;
    this.group.add(this.shadow);

    this.setCharacter(characterId);
  }

  get characterId(): string {
    return this.assetId;
  }

  get isPoseFrozen(): boolean {
    return this.selectedFrozen;
  }

  /** True while a dropped close-up pose is still blending back to the lobby. */
  get isReleasingSelected(): boolean {
    return this.selectedReleaseTime > 0;
  }

  /** 0 at the start of the release blend, 1 once the lobby loop owns the rig. */
  get selectedReleaseProgress(): number {
    if (this.selectedReleaseTime <= 0 || this.selectedReleaseTotal <= 0) return 1;
    return 1 - this.selectedReleaseTime / this.selectedReleaseTotal;
  }

  /** Read-only close-up attitude for the select-screen transition probe. */
  get selectedAttitude(): { releasing: boolean; progress: number; roll: number; shift: number } {
    return {
      releasing: this.selectedReleaseTime > 0,
      progress: +this.selectedReleaseProgress.toFixed(3),
      roll: +this.modelHolder.rotation.z.toFixed(4),
      shift: +this.modelHolder.position.x.toFixed(4),
    };
  }

  get outlineWidth(): number {
    return this.outlineWidthValue;
  }

  setLayer(layer: number): void {
    this.layer = layer;
    this.group.traverse((object) => object.layers.set(layer));
  }

  setOutlineWidth(width: number): void {
    this.outlineWidthValue = width;
    this.avatarInk?.setWidth(width);
    for (const material of this.outlineMaterials) {
      material.userData.outlineWidth = width;
      const uniform = material.userData.outlineUniform as { value: number } | undefined;
      if (uniform) uniform.value = width;
    }
  }

  attachAvatarInk(target: Object3D, id: AvatarId): () => void {
    this.avatarInk?.dispose();
    const ink = new AvatarInk(target, id, this.outlineWidthValue);
    this.avatarInk = ink;
    this.bindTurbulenceMaterials(target);
    return () => {
      ink.dispose();
      if (this.avatarInk === ink) this.avatarInk = null;
    };
  }

  private bindTurbulenceMaterials(root: Object3D): void {
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      const isInk = Boolean(object.userData.avatarInk);
      for (const mat of mats) {
        if (!mat) continue;
        const boost = isInk || this.outlineMaterials.includes(mat as MeshBasicMaterial) ? 1.28 : 1.0;
        applyRunnerTurbulence(mat, boost);
      }
    });
  }

  /**
   * 0 = lit native toon character, 1 = flat screen-printed hero. The stage
   * ramps this with the freeze so the character and backdrop share one ink.
   */
  /**
   * Opening & in-run shocked face: 0 = own photo, >0 = O-mouth shocked decal.
   * No-op until loaded or for unsupported models.
   */
  setFaceShock(shock: number): void {
    if (this.rageActive) shock = 0;
    if (this.applyShockDecal(shock)) return;
    const bound = this.faceShockBound;
    if (!bound) return;
    const [frame, weight] = faceShockState(bound.data, shock);
    for (const uniforms of bound.uniforms) uniforms.uFaceShockState.value.set(frame, weight, 0, 0);
  }

  /** 返回 true = 震惊脸贴花接管（旧 LivePortrait 层同时归零）。 */
  applyShockDecal(shock: number): boolean {
    if (this.rageActive) shock = 0;
    const id = this.assetId;
    if (this.shockDecal && (this.shockDecal.id !== id || !this.shockDecal.alive(this.group))) { this.shockDecal.dispose(); this.shockDecal = null; }
    if (!this.shockDecal && id && shock > 0.01) {
      const now = performance.now();
      if (now >= this.shockDecalRetry) {
        this.shockDecal = attachShockFace(this.group, id);
        if (!this.shockDecal) this.shockDecalRetry = now + 500;
      }
    }
    if (!this.shockDecal) return false;
    this.shockDecal.set(shock);
    const bound = this.faceShockBound;
    if (bound) for (const uniforms of bound.uniforms) uniforms.uFaceShockState.value.set(0, 0, 0, 0);
    return true;
  }

  get faceShockReady(): boolean {
    if (this.luluPresentation) return false;
    return this.faceShockBound !== null;
  }

  private bindFaceShock(model: Group, characterId: string): void {
    this.faceShockBound = null;
    const token = ++this.faceShockToken;
    const candidates: Array<{ mesh: SkinnedMesh; uniforms: FaceShockUniforms }> = [];
    model.traverse((object) => {
      if (!(object instanceof SkinnedMesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        const uniforms = material.userData.faceShock as FaceShockUniforms | undefined;
        if (uniforms) candidates.push({ mesh: object, uniforms });
      }
    });
    if (!candidates.length) return;
    void loadFaceShock(characterId).then((assets) => {
      if (!assets || token !== this.faceShockToken) return;
      const bound = candidates
        .filter(({ mesh }) => mesh.name === assets.data.faceMesh)
        .filter(({ mesh, uniforms }) => bindFaceShock(uniforms, mesh, assets))
        .map(({ uniforms }) => uniforms);
      if (bound.length) this.faceShockBound = { uniforms: bound, data: assets.data };
    });
  }

  setPrintFrozen(value: number): void {
    const clamped = Math.min(1, Math.max(0, value));
    for (const material of this.materials) {
      const uniform = material.userData.printFreezeUniform as { value: number } | undefined;
      if (uniform) uniform.value = clamped;
    }
  }

  setCharacter(characterId: string): void {
    if (characterId === this.assetId && this.model) return;
    this.releaseModel();

    const asset = getCharacterAsset(characterId, this.assetVariant);
    const model = cloneSkeleton(asset.scene) as Group;
    const scale = asset.native ? 1 : this.displayHeight / asset.height;
    this.modelScale = scale;
    model.scale.setScalar(scale);
    model.position.y = asset.native ? 0 : -asset.minY * scale;
    this.nativeSkin = asset.native?.continuous ? new NativeContinuousSkin(model, asset.native) : null;
    this.nativeRound = asset.native?.round ? new NativeRoundSkin(model, asset.native) : null;
    this.nativeTongue = asset.native?.tongue ? new NativeTongueLookback(model, asset.native) : null;

    const skinned: SkinnedMesh[] = [];
    const staticHelpers: Mesh[] = [];
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const source = Array.isArray(object.material) ? object.material : [object.material];
      const toon = source.map(material => createToonMaterial(material));
      this.materials.push(...toon);
      object.material = Array.isArray(object.material) ? toon : toon[0];
      object.castShadow = true;
      object.receiveShadow = false;
      if (object instanceof SkinnedMesh) {
        object.frustumCulled = false;
        skinned.push(object);
      } else if (asset.native?.round) staticHelpers.push(object);
    });

    this.modelHolder.add(model);
    this.model = model;
    this.assetId = characterId;
    this.headBone = model.getObjectByName('Head') ?? null;
    this.bindFaceShock(model, characterId);
    this.mixer = new AnimationMixer(model);
    this.nativeMotion = asset.native ? new NativeMotion(model, this.mixer, asset.native, asset.animations) : null;
    for (const clip of asset.animations) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }

    for (const side of [-1, 1]) {
      const boneName = side > 0 ? 'R_Hand' : 'L_Hand';
      const bone = model.getObjectByName(boneName);
      const anchor = new Group();
      anchor.name = `throw-anchor-${side > 0 ? 'right' : 'left'}`;
      (bone ?? model).add(anchor);
      this.handAnchors.set(side, anchor);
    }

    this.addOutlineHulls(skinned);
    this.addOutlineHulls(staticHelpers);
    this.group.traverse((object) => object.layers.set(this.layer));

    this.currentAction = null;
    this.throwCycleIndex = -1;
    this.landTimer = 0;
    this.wasAirborne = false;
    this.lastJumpCount = 0;
    this.throwing = false;
    this.selectedFrozen = false;
    this.selectedAction = null;
    this.selectedReleaseTime = 0;
    this.selectedReleaseTotal = 0;
    this.openingAction = null;
    this.openingRunAction = null;
    this.openingActive = false;
    this.headNudged = false;
    this.headBase.identity();
    this.setPrintFrozen(0);
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    this.play('Nannan_MenuHips', 0, false);
    this.mixer.update(0);
    if (characterId === 'lulu' || characterId === 'nannan') {
      this.luluPresentation = new LuluPresentation(model, this.modelHolder, asset, this.displayHeight, characterId, characterId === 'nannan');
      if (characterId === 'nannan') this.applyNoodleOverrides();
      this.attachAvatarInk(this.luluPresentation.target, characterId);
    }
    this.bindTurbulenceMaterials(this.modelHolder);
  }

  throwAnchor(side: number): Group {
    if (this.luluPresentation) {
      this.luluPresentation.sync();
      return this.luluPresentation.hands.get(side > 0 ? 1 : -1)!;
    }
    return this.handAnchors.get(side > 0 ? 1 : -1) ?? this.group;
  }

  setUltimateLauncher(grip: { prop: Group; aim: number; recoil: number } | null): void {
    this.luluPresentation?.setLaunchGrip(grip);
    this.luluPresentation?.setSelectedTongue(grip !== null && this.assetId === 'nannan');
  }

  launcherMuzzle(target: Vector3): boolean {
    return this.luluPresentation?.getLauncherMuzzle(target) ?? false;
  }

  /** Refresh a replacement after the menu's final wheel/gaze layer. */
  syncPresentation(_dt = 0): void {
    this.luluPresentation?.sync();
  }

  setRagePose(pose: NannanRagePose | null): void {
    const supported = this.assetId === 'nannan' || this.assetId === 'lulu' || this.assetId === 'tete';
    const active = supported && !!pose?.active;
    if (active && !this.rageActive) {
      this.nativeTongue?.reset();
      this.setFaceShock(0);
    }
    this.rageActive = active;
    this.luluPresentation?.setRagePose(active ? pose : null);
  }

  setTapFlinch(flinch: NannanTapFlinch | null): void {
    const supported = this.assetId === 'nannan' || this.assetId === 'lulu' || this.assetId === 'tete';
    this.luluPresentation?.setTapFlinch(supported ? flinch : null);
  }

  private noodleExcited = false;
  private noodleStyleOverride: { style: NoodleRunStyle; forceActive?: boolean } | null = null;
  private nannanGaitOverride: { gait: NannanRunGait; locked?: boolean } | null = null;
  private noodleWheelLookOverride: { look: NoodleWheelLook; forceWheel?: boolean } | null = null;

  private applyNoodleOverrides(): void {
    if (!this.luluPresentation) return;
    if (this.noodleStyleOverride) {
      this.luluPresentation.setNoodleRunStyle(this.noodleStyleOverride.style, this.noodleStyleOverride.forceActive);
    }
    if (this.nannanGaitOverride) {
      this.luluPresentation.setNannanRunGait(this.nannanGaitOverride.gait, this.nannanGaitOverride.locked);
    }
    if (this.noodleWheelLookOverride) {
      this.luluPresentation.setNoodleWheelLook(this.noodleWheelLookOverride.look, this.noodleWheelLookOverride.forceWheel);
    }
  }

  setNoodleExcited(excited: boolean): void {
    this.noodleExcited = excited;
  }

  setNoodleRunStyle(style: NoodleRunStyle, forceActive?: boolean): void {
    this.noodleStyleOverride = { style, forceActive };
    this.luluPresentation?.setNoodleRunStyle(style, forceActive);
  }

  setNannanRunGait(gait: NannanRunGait, locked = true): void {
    this.nannanGaitOverride = { gait, locked };
    this.luluPresentation?.setNannanRunGait(gait, locked);
  }

  setNoodleWheelLook(look: NoodleWheelLook, forceWheel?: boolean): void {
    this.noodleWheelLookOverride = { look, forceWheel };
    this.luluPresentation?.setNoodleWheelLook(look, forceWheel);
  }

  noodleRunDebug(): Record<string, unknown> | null {
    return this.luluPresentation?.noodleRunDebug() ?? null;
  }

  debugPresentation(): Record<string, unknown> | null {
    return this.luluPresentation?.info() ?? null;
  }

  reset(route: RouteWorld): void {
    this.setRagePose(null);
    this.setTapFlinch(null);
    this.runGadgetPose.restore();
    this.nativeSkin?.clearGroundCorrection();
    this.luluPresentation?.setFlightHeight(0);
    this.luluPresentation?.setLookbackTongue(false);
    this.luluPresentation?.resetNoodleRun(false);
    this.applyNoodleOverrides();
    this.nativeRound?.sample(0, false);
    this.nativeTongue?.reset();
    this.nativeMotion?.reset();
    this.yaw = 0;
    const heading = route.heading(route.distance);
    this.yaw = Math.atan2(-heading.x, heading.z);
    this.group.rotation.y = this.yaw;
    this.shadow.scale.setScalar(1);
    this.elapsed = 0;
    this.landTimer = 0;
    this.wasAirborne = false;
    this.lastJumpCount = 0;
    this.throwCycleIndex = -1;
    this.throwing = false;
    this.selectedFrozen = false;
    this.selectedAction = null;
    this.selectedReleaseTime = 0;
    this.selectedReleaseTotal = 0;
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    this.play('Nannan_MenuHips', 0, false);
    this.mixer?.setTime(0);
  }

  /**
   * Defaults to the restored source throw. The optional phase lets the
   * lobby-only Blender arm layer share one clock with this source body pose
   * and prop release, without changing selection or gameplay clips.
   */
  poseThrowLoop(time: number, phase: number, dt: number, authoredPhase?: number): void {
    const action = this.actions.get('Nannan_ThrowLoop');
    if (!action) {
      this.poseShowcase(time, dt);
      return;
    }
    if (!this.throwing) {
      this.throwing = true;
      this.selectedFrozen = false;
      // A character that has just been dropped eases out of the held close-up
      // instead of snapping to the lobby loop. The paused selected action stays
      // alive for the same window so the mixer performs a real crossfade.
      const releasing = this.selectedReleaseTime > 0;
      const fade = releasing ? Math.max(0.12, this.selectedReleaseTime) : 0.12;
      const played = this.play('Nannan_ThrowLoop', fade, false, true);
      const duration = action.getClip().duration || MENU_THROW.cycleSeconds;
      if (played) {
        played.time = (((phase % 1) + 1) % 1) * duration;
        played.setEffectiveTimeScale(1);
      }
      if (!releasing) this.selectedAction = null;
    }
    this.prepareHeadPose();
    if (authoredPhase != null) {
      action.paused = true;
      action.time = authoredPhase * action.getClip().duration;
    } else action.paused = false;
    this.mixer?.update(dt);
    if (this.selectedReleaseTime > 0) this.advanceSelectedRelease(dt);
  }

  beginSelectedPose(reducedMotion: boolean, snap = false): void {
    this.luluPresentation?.setSelectedTongue(true);
    this.throwing = false;
    this.selectedFrozen = false;
    this.selectedReleaseTime = 0;
    this.selectedReleaseTotal = 0;
    this.setPrintFrozen(0);
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    const clipName = 'Nannan_MenuHips';
    const previous = this.selectedAction;
    // A longer eat-in gives the body time to read as one continuous move when
    // the lens has just switched from a throwing castmate.
    const action = this.play(clipName, reducedMotion || snap ? 0 : 0.28, true);
    if (previous && previous !== action) previous.stop();
    if (!action) return;
    const holdTime = (action.getClip().duration || 1) * MENU_POSE.holdFraction;
    action.time = 0;
    action.paused = true;
    this.selectedAction = action;
    if (reducedMotion || snap) {
      action.time = holdTime;
      this.selectedFrozen = true;
      this.prepareHeadPose();
      this.mixer?.update(0);
      this.applySelectedAttitude(1, 0);
    }
  }

  /**
   * Releases the close-up attitude when this actor drops back to the lobby
   * blocking. The authored throwing clip is re-entered by `poseThrowLoop`.
   */
  resetSelectedAttitude(): void {
    this.luluPresentation?.setSelectedTongue(false);
    this.luluPresentation?.setSelectedCrossArms(0);
    this.selectedAction = null;
    this.selectedFrozen = false;
    this.selectedReleaseTime = 0;
    this.selectedReleaseTotal = 0;
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    this.setPrintFrozen(0);
    this.prepareHeadPose();
    this.mixer?.update(0);
  }

  /**
   * Drops the held close-up with a real crossfade instead of a cut. The
   * selected clip stays paused at its held frame while the lobby loop fades in
   * against it; attitude and outline all ease out on the same clock.
   */
  releaseSelectedPose(fadeSeconds = 0.56): void {
    this.luluPresentation?.setSelectedTongue(false);
    if (!this.selectedAction || fadeSeconds <= 0.01) {
      this.resetSelectedAttitude();
      return;
    }
    this.selectedReleaseTotal = Math.max(0.18, fadeSeconds);
    this.selectedReleaseTime = this.selectedReleaseTotal;
    this.selectedFrozen = false;
    this.selectedAction.paused = true;
    const holdTime = (this.selectedAction.getClip().duration || 1) * MENU_POSE.holdFraction;
    this.selectedAction.time = holdTime;
  }

  private advanceSelectedRelease(dt: number): void {
    this.selectedReleaseTime = Math.max(0, this.selectedReleaseTime - dt);
    const linear = this.selectedReleaseTotal > 0
      ? this.selectedReleaseTime / this.selectedReleaseTotal
      : 0;
    const weight = linear * linear * (3 - 2 * linear);
    this.applySelectedAttitude(weight, 0);
    if (this.selectedReleaseTime > 0) return;
    this.selectedAction?.stop();
    this.selectedAction = null;
    this.selectedReleaseTotal = 0;
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
  }

  /**
   * `progress` is already time-warped by the camera flight (native speed at
   * the start, zero slope at arrival). The clip pose is solved from that one
   * clock so a camera interruption never leaves the actor mid-ease.
   */
  updateSelectedPose(
    progress: number,
    _cameraPosition: Vector3,
    dt: number,
    reducedMotion: boolean,
  ): void {
    const action = this.selectedAction;
    if (!action) return;
    const duration = action.getClip().duration || 1;
    const holdTime = duration * MENU_POSE.holdFraction;
    const clamped = Math.min(1, Math.max(0, reducedMotion ? 1 : progress));

    action.time = holdTime * clamped;
    if (clamped >= 0.999) {
      action.time = holdTime;
      this.selectedFrozen = true;
    } else {
      this.selectedFrozen = false;
    }

    this.prepareHeadPose();
    this.mixer?.update(dt);
    this.applySelectedAttitude(clamped, dt);

  }

  /** Cheeky per-character attitude layered on top of the untouched clip. */
  private applySelectedAttitude(progress: number, _dt: number): void {
    const attitude = MENU_POSE.attitudes[this.assetId] ?? MENU_POSE.attitudes.nannan;
    const t = Math.min(1, Math.max(0, progress));
    const freeze = t * t * (3 - 2 * t);
    this.luluPresentation?.setSelectedHeadWeight(.45 + .55 * freeze);
    if (this.assetId === 'lulu') this.luluPresentation?.setSelectedCrossArms(freeze);
    const tilt = MENU_POSE.headTilt * freeze;
    this.applyHeadNudge(
      (attitude?.headYaw ?? 0) * freeze + tilt * 0.55,
      (attitude?.headRoll ?? 0) * freeze + tilt,
    );
    this.modelHolder.rotation.z = (attitude?.bodyRoll ?? 0) * freeze;
    this.modelHolder.position.x = (attitude?.bodyShift ?? 0) * freeze;
  }

  updateSelectedTongueMotion(camera: Vector3, dt: number, reducedMotion: boolean): void {
    this.luluPresentation?.updateSelectedTongueMotion(camera, dt, reducedMotion);
  }

  /** World-space head anchor for the close-up backdrop and shot debugging. */
  headPoint(out = new Vector3()): Vector3 {
    if (this.luluPresentation) {
      this.luluPresentation.sync();
      return this.luluPresentation.head.getWorldPosition(out);
    }
    if (!this.headBone) return out.set(0, this.displayHeight * 0.72, 0).add(this.group.position);
    this.group.updateWorldMatrix(true, true);
    return this.headBone.getWorldPosition(out);
  }

  /**
   * Root yaw that makes the *posed* head look at the given camera position.
   * The native menu clips carry their own head/hip yaw (the selected `MenuHips`
   * pose is authored ~110 degrees away from the throw-loop staging), so the
   * stage cannot reuse the lobby yaw for the close-up. Reading the live head
   * bone keeps every character and clip calibrated without magic offsets.
   */
  faceCameraYaw(cameraPosition: Vector3): number | null {
    if (!this.headBone) return null;
    this.headBone.getWorldPosition(this.faceCameraHead);
    this.headBone.getWorldQuaternion(this.faceCameraQuat);
    this.faceCameraDir.set(0, 0, -1).applyQuaternion(this.faceCameraQuat);
    const localFace = Math.atan2(this.faceCameraDir.x, this.faceCameraDir.z) - this.group.rotation.y;
    const toCamera = Math.atan2(
      cameraPosition.x - this.faceCameraHead.x,
      cameraPosition.z - this.faceCameraHead.z,
    );
    return toCamera - localFace;
  }

  poseShowcase(_time: number, dt: number): void {
    const action = this.play('Nannan_MenuHips', 0.2, false);
    if (action) action.setEffectiveTimeScale(0.92);
    this.prepareHeadPose();
    this.mixer?.update(dt);
  }

  poseOpeningPoint(weight: number, target: Vector3): void {
    this.luluPresentation?.setOpeningPoint(weight, target);
    this.luluPresentation?.sync();
  }

  /**
   * Authoritative opening performance (`OpeningSequence.ActorHeading` +
   * `PlayerMotionAnimator.AnimateOpening`): the restored 4 s
   * `Nannan_OpeningCartoon` clip is scrubbed by CartoonTime, then the
   * recovered-proportion `Nannan_CartoonRun` takes over.
   */
  poseOpeningCartoon(position: Vector3, yaw: number, cartoonTime: number, dt: number): void {
    if (!this.mixer) return;
    this.nativeSkin?.clearGroundCorrection();
    if (!this.openingActive) {
      this.openingActive = true;
      this.mixer.stopAllAction();
      this.currentAction = null;
      this.throwing = false;
      this.selectedAction = null;
      this.selectedFrozen = false;
    }
    this.group.position.copy(position);
    this.group.rotation.y = yaw;
    this.yaw = yaw;
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    this.shadow.scale.setScalar(1);

    if (cartoonTime < OPENING_CARTOON_SECONDS) {
      if (!this.openingAction) {
        const clip = getOpeningClip('Nannan_OpeningCartoon', this.assetId);
        if (!clip) {
          this.poseOpeningFallback(cartoonTime, dt);
          return;
        }
        const action = this.mixer.clipAction(clip);
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.paused = true;
        action.play();
        this.openingAction = action;
        this.openingRunAction?.stop();
        this.openingRunAction = null;
      }
      const action = this.openingAction;
      const duration = action.getClip().duration;
      action.paused = true;
      action.time = Math.min(duration * 0.99999, (cartoonTime / OPENING_CARTOON_SECONDS) * duration);
      this.mixer.update(0);
      this.nativeSkin?.sample((cartoonTime - 0.20) / 0.95, cartoonTime >= 0.20 && cartoonTime < 1.15);
      this.nativeRound?.sample(0, false, cartoonTime);
      this.nativeSkin?.correctGround(0);
      return;
    }

    if (!this.openingRunAction) {
      const clip = getOpeningClip('Nannan_CartoonRun', this.assetId);
      if (!clip) {
        this.poseOpeningFallback(cartoonTime, dt);
        return;
      }
      const action = this.mixer.clipAction(clip);
      action.setLoop(LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      action.enabled = true;
      action.setEffectiveWeight(1);
      action.timeScale = 1;
      action.play();
      this.openingRunAction = action;
      this.openingAction?.stop();
      this.openingAction = null;
    }
    this.openingRunAction.paused = false;
    this.mixer.update(dt);
    this.nativeSkin?.sample(0, false);
    this.nativeRound?.sample(0, false);
    this.nativeSkin?.correctGround(0);
  }

  /**
   * 2026-10-30 opening storyboard: the authored `Opening_Panic` clip (startle,
   * frozen shock, snap look, stretched jump with a mid-air turn, scramble) is
   * scrubbed by the launch clock; past its end the native `Nannan_CartoonRun`
   * continues in the exact phase the clip finished on. `stretch` is a
   * volume-preserving squash/stretch about the feet and `air` the native
   * rubber-hose skin weight. Returns false when the clip is unavailable, so
   * the caller can fall back to the restored cartoon opening.
   */
  posePanic(
    position: Vector3, yaw: number, time: number, stretch: number, air: number, dt: number,
    options: {
      companion?: boolean; baseScale?: number;
      /** Full group orientation (yaw plus a lean); replaces the plain `yaw`. */
      orientation?: Quaternion;
      headTurn?: { yaw: number; roll: number; axis: Vector3 };
    } = {},
  ): boolean {
    if (!this.mixer || !this.model) return false;
    const companion = options.companion === true;
    const clip = this.panicClip(companion);
    if (!clip) return false;
    if (this.panicCompanion !== companion) {
      this.panicAction?.stop();
      this.panicAction = null;
      this.panicCompanion = companion;
    }
    this.nativeSkin?.clearGroundCorrection();
    if (!this.openingActive) {
      this.openingActive = true;
      this.mixer.stopAllAction();
      this.currentAction = null;
      this.throwing = false;
      this.selectedAction = null;
      this.selectedFrozen = false;
    }
    this.panicTime = time;
    this.group.position.copy(position);
    if (options.orientation) this.group.quaternion.copy(options.orientation);
    else this.group.rotation.set(0, yaw, 0);
    this.yaw = yaw;
    this.modelHolder.rotation.set(0, 0, 0);
    this.modelHolder.position.set(0, 0, 0);
    // The group carries both the native model and Tete's VRM wrapper.
    // `baseScale` (2026-11-01): the gameplay rig is authored 2 m tall, the
    // lobby trio 1.75 m; the hall three-shot uses the lobby size.
    const base = options.baseScale ?? 1;
    const s = Math.max(0.6, Math.min(1.6, stretch));
    const w = 1 / Math.sqrt(s);
    this.group.scale.set(w * base, s * base, w * base);
    this.panicStretched = true;
    this.shadow.scale.setScalar(1);

    // Companions only ever play their own (shorter) clip, clamped on its last frame.
    if (companion || time < OPENING_PANIC.duration) {
      if (!this.panicAction) {
        this.openingAction?.stop();
        this.openingAction = null;
        this.openingRunAction?.stop();
        this.openingRunAction = null;
        const action = this.mixer.clipAction(clip);
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.play();
        this.panicAction = action;
      }
      this.panicAction.paused = true;
      this.panicAction.time = Math.max(0, Math.min(time, clip.duration - 1e-4));
    } else {
      if (!this.openingRunAction) {
        const run = getOpeningClip('Nannan_CartoonRun', this.assetId);
        if (!run) return false;
        const action = this.mixer.clipAction(run);
        action.setLoop(LoopRepeat, Infinity);
        action.clampWhenFinished = false;
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.timeScale = 1;
        action.play();
        this.openingRunAction = action;
        this.panicAction?.stop();
        this.panicAction = null;
      }
      // Scrubbed (not free-running) so seeks stay deterministic; the clip
      // ended on the same native stride, so the hand-off has no pop.
      const phase = panicRunPhase(time);
      const run = this.openingRunAction;
      run.paused = true;
      run.time = (((phase % 1) + 1) % 1) * run.getClip().duration;
    }
    void dt;
    this.mixer.update(0);
    // 2026-11-01 shot 2: the side actors tilt their heads as they peek in.
    // World-space turn after the clip pose and before the skin samples it.
    const turn = options.headTurn;
    if (turn && (turn.yaw || turn.roll)) this.turnHeadWorld(turn.yaw, turn.roll, turn.axis);
    this.nativeSkin?.sample(0, false, air);
    this.nativeRound?.sample(0, false);
    this.nativeSkin?.correctGround(0);
    return true;
  }

  /** Turn the head about the rig's up axis (yaw) and a world axis (roll). */
  private turnHeadWorld(yaw: number, roll: number, axis: Vector3): void {
    const head = this.headBone;
    if (!head?.parent) return;
    this.group.updateWorldMatrix(true, false);
    head.parent.updateWorldMatrix(true, true);
    const rigQ = this.group.getWorldQuaternion(new Quaternion());
    const up = new Vector3(0, 1, 0).applyQuaternion(rigQ);
    const turn = new Quaternion().setFromAxisAngle(up, yaw)
      .multiply(new Quaternion().setFromAxisAngle(axis, roll));
    const parentQ = head.parent.getWorldQuaternion(new Quaternion());
    const world = parentQ.clone().multiply(head.quaternion);
    head.quaternion.copy(parentQ.invert().multiply(turn.multiply(world)));
  }

  /** The shared bake, restricted to tracks this rig can bind (no PropertyBinding warnings). */
  private panicClip(companion = false): AnimationClip | null {
    const source = getPanicClip(this.assetId, companion);
    if (!source || !this.model) return null;
    const key = `${this.assetId}:${source.uuid}`;
    const cached = companion ? this.panicCompanionClipCache : this.panicClipCache;
    if (cached?.asset === key) return cached.clip;
    const model = this.model;
    const tracks = source.tracks.filter((track) => {
      const node = track.name.slice(0, track.name.lastIndexOf('.'));
      return model.getObjectByName(node) !== undefined;
    });
    const clip = new AnimationClip(source.name, source.duration, tracks, source.blendMode);
    if (companion) this.panicCompanionClipCache = { asset: key, clip };
    else this.panicClipCache = { asset: key, clip };
    return clip;
  }

  private resetPanic(): void {
    this.panicAction?.stop();
    this.panicAction = null;
    this.panicCompanion = false;
    this.panicTime = -1;
    // Only a rig posed by posePanic owns its group scale (companions keep theirs).
    if (this.panicStretched) this.group.scale.set(1, 1, 1);
    this.panicStretched = false;
  }

  private poseOpeningFallback(cartoonTime: number, dt: number): void {
    const action = this.play('Nannan_JumpStar', 0.1, true);
    if (action) {
      action.paused = true;
      const duration = action.getClip().duration;
      action.time = Math.min(duration * 0.9999, duration * 0.45 + cartoonTime * 0.02);
    }
    this.prepareHeadPose();
    this.mixer?.update(dt);
  }

  /** Source `PlayerMotionAnimator.OpeningFocus` used by the close-up camera. */
  openingFocus(target: Vector3, synchronize = true, scaleOffset = false): Vector3 {
    if (this.luluPresentation) {
      // The final opening overlay has already synchronized this rig. Reading
      // that presented pose must not overwrite its additive neck/head bend.
      if (synchronize) this.luluPresentation.sync();
      return this.luluPresentation.eyes.getWorldPosition(target);
    }
    if (this.headBone) {
      this.headBone.updateWorldMatrix(true, false);
      this.headBone.getWorldPosition(target);
      if (scaleOffset) {
        // Foreground presentation can be much smaller than the gameplay rig.
        // Keep the face offset in that rig's space so it follows its scale
        // and tilt, rather than leaving an unscaled world-Y camera mark.
        this.group.worldToLocal(target);
        target.y += 0.2 * this.modelScale;
        this.group.localToWorld(target);
      } else target.y += 0.2 * this.modelScale;
      return target;
    }
    return target
      .copy(this.group.position)
      .setY(this.group.position.y + 1.55 * this.modelScale);
  }

  /** Hands the rig back to the gameplay locomotion state. */
  endOpening(): void {
    if (!this.openingActive) return;
    this.openingActive = false;
    // An early hand-off inside the panic clip keeps its native stride phase.
    const panicPhase = this.panicAction && this.panicTime >= OPENING_PANIC.beats.run ? panicRunPhase(this.panicTime) : undefined;
    this.resetPanic();
    this.setFaceShock(0);
    if (this.nativeMotion) {
      this.nativeSkin?.clearGroundCorrection();
      if (this.assetId === 'nannan') {
        this.luluPresentation?.resetNoodleRun(true);
        this.applyNoodleOverrides();
      }
      this.nativeMotion.continueOpening(this.openingRunAction, panicPhase);
      this.currentAction = null; this.openingAction = this.openingRunAction = null;
      return;
    }
    this.play('Nannan_Run', 0, false);
    this.openingAction?.fadeOut(0.18);
    this.openingRunAction?.fadeOut(0.18);
    this.openingAction = null;
    this.openingRunAction = null;
    this.mixer?.update(0);
  }

  cancelOpening(): void {
    this.openingActive = false;
    this.resetPanic();
    this.setFaceShock(0);
    this.openingAction?.stop();
    this.openingRunAction?.stop();
    this.openingAction = null;
    this.openingRunAction = null;
    this.currentAction = null;
  }

  /**
   * Restores the unmodified clip pose before the mixer advances. The nudge is
   * re-applied after the mixer so it can never accumulate across frames.
   */
  private prepareHeadPose(): void {
    if (!this.headBone || !this.headNudged) return;
    this.headBone.quaternion.copy(this.headBase);
    this.headNudged = false;
  }

  private applyHeadNudge(yaw: number, roll: number): void {
    if (!this.headBone) return;
    this.headBase.copy(this.headBone.quaternion);
    this.headBone.quaternion.multiply(
      new Quaternion().setFromEuler(new Euler(0, yaw, roll, 'YXZ')),
    );
    this.headNudged = true;
  }

  setRunGadgetPoseTarget(model: Object3D | null): void {
    this.runGadgetPose.restore();
    this.gadgetPoseTarget = model;
  }

  poseRunGadget(kind: RunGadgetId, mode: GadgetUse, age: number): void {
    const model = this.gadgetPoseTarget ?? this.model;
    if (model) this.runGadgetPose.apply(model, this.group, kind, mode, age);
    // Task 4 Q3: retract tongue lookback immediately when casting a run gadget.
    if (this.runGadgetPose.isActive && this.nativeTongue?.active) {
      this.nativeTongue.reset();
      this.luluPresentation?.setLookbackTongue(false);
    }
  }

  /** Trigger a deterministic in-run lookback preview on Nannan (testing / preview capture). */
  requestLookbackPreview(runner: Runner, locked = false): boolean {
    if (!this.nativeTongue || !this.nativeMotion) return false;
    return this.nativeTongue.requestPreview(runner, this.nativeMotion, locked);
  }

  /**
   * 受击与充能动作的全身叠加层。每帧先撤销上一帧的修改，再采样底层动作并应用当前姿势。
   */
  statusOverlay: { restore(): void; apply(model: Object3D, frame: Object3D, holder: Group, dt: number): boolean } | null = null;

  private applyStatusOverlay(dt: number, gameOver: boolean): void {
    // 被抓时也叠加（被按在地上挣扎）；其他结束情形不动。
    if (!this.model || !this.statusOverlay || (gameOver && this.group.userData.captureTime === undefined)) return;
    if (this.statusOverlay.apply(this.model, this.group, this.modelHolder, dt)) this.group.userData.runnerReaction = true;
  }

  update(runner: Runner, route: RouteWorld, dt: number, speed: number, started: boolean, gameOver: boolean): void {
    const wasUsingGadget = this.runGadgetPose.isActive;
    this.runGadgetPose.restore();
    this.statusOverlay?.restore();
    this.elapsed += dt;
    placeOnRoute(this.group, route, runner.lateral, route.distance, runner.feetY);
    const targetYaw = this.group.rotation.y;
    if (this.nativeMotion) this.yaw = targetYaw;
    else this.yaw += shortestAngle(this.yaw, targetYaw) * (1 - Math.exp(-dt * 14));
    this.group.rotation.y = this.yaw;
    this.shadow.scale.setScalar(Math.max(0.45, 1 - runner.feetY * 0.14));

    const airborne = runner.isAirborne;
    if (this.nativeMotion && started) {
      this.luluPresentation?.setFlightHeight(runner.feetY);
      this.nativeTongue?.preparePose();
      this.nativeSkin?.clearGroundCorrection();
      if (!gameOver) {
        this.nativeMotion.runOverride = this.assetId === 'nannan'
          ? (this.luluPresentation?.desiredBaseRunState() ?? null)
          : null;
        this.nativeMotion.update(runner, dt, speed);
        this.nativeSkin?.sample(this.nativeMotion.airPhase, airborne && !runner.isRolling);
        this.nativeRound?.sample(this.nativeMotion.airPhase, airborne && !runner.isRolling);
      }
      this.nativeSkin?.correctGround(route.position(route.distance).y);
      // Task 4 Q3: retract lookback immediately on obstacle stumble, electric spike, knockout, capture, or gadget/ultimate use
      const shockActive = typeof this.group.userData.shockFaceWeight === 'number' && this.group.userData.shockFaceWeight > 0.05;
      const reactionBusy = runner.impactElapsed < 0.9 || Boolean(this.group.userData.runnerReaction) || shockActive
        || wasUsingGadget || Boolean(this.luluPresentation?.hasLaunchGrip);
      if (gameOver || this.rageActive) {
        this.nativeTongue?.reset();
        this.luluPresentation?.setLookbackTongue(false);
      } else {
        this.nativeTongue?.update(runner, this.nativeMotion, route.controlsLocked, dt, reactionBusy);
        if (this.assetId === 'nannan') {
          const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
          this.luluPresentation?.setLookbackTongue(Boolean(this.nativeTongue?.tongueVisible), dt, reduced, speed);
        }
      }
      if (this.assetId === 'nannan') this.luluPresentation?.setSlideClearance(runner.visualSlideCeiling(speed), dt);
      this.applyReaction(runner);
      this.applyStatusOverlay(dt, gameOver);
      // If a hit or status reaction just kicked in on this exact frame, pull the tongue back immediately
      if (this.assetId === 'nannan' && this.group.userData.runnerReaction && this.nativeTongue?.active) {
        this.nativeTongue.reset();
        this.luluPresentation?.setLookbackTongue(false);
      }
      // Task 5: Nannan alternating backward-lean big-stride noodle-arm sprint (styles a/b/c).
      // Stays active during Task 4 lookback tongue-out; yields upper body cleanly for gadgets & stumbles.
      if (this.assetId === 'nannan' && this.luluPresentation) {
        const isRunningState = !gameOver && !airborne && !runner.isRolling && !runner.isRecovering
          && !runner.downTransition && !this.openingActive
          && (this.nativeMotion.state === 'Run' || this.nativeMotion.state === 'RunAlternate');
        const upperBusy = wasUsingGadget || Boolean(this.luluPresentation.hasLaunchGrip)
          || Boolean(this.group.userData.runnerReaction) || runner.impactElapsed < 0.7;
        this.luluPresentation.updateNoodleRun({
          dt,
          active: isRunningState,
          upperBodyYield: upperBusy,
          lookbackActive: Boolean(this.nativeTongue?.active),
          speed,
          excited: this.noodleExcited || speed >= 18.5,
          stridePhase: this.nativeMotion.normalizedTime,
        });
      }
      return;
    }
    if (this.wasAirborne && !airborne && started && !gameOver) this.landTimer = 0.16;
    this.wasAirborne = airborne;
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);

    if (gameOver) {
      this.play('Nannan_Prone', 0.1, true);
    } else if (runner.isRolling) {
      const action = this.play('Nannan_Roll', 0.06, true);
      if (action) {
        action.paused = true;
        action.time = Math.min(
          action.getClip().duration - 0.001,
          (runner.rollElapsed / Math.max(0.001, runner.rollTotalTime)) * action.getClip().duration,
        );
      }
    } else if (airborne) {
      const jumpAction = this.actions.get('Nannan_Jump');
      const restarted = runner.jumpCount !== this.lastJumpCount || this.currentAction !== jumpAction;
      this.lastJumpCount = runner.jumpCount;
      if (jumpAction && restarted) {
        this.play('Nannan_Jump', 0.05, true, true);
      }
    } else if (this.landTimer > 0) {
      this.play('Nannan_Land', 0.05, true);
    } else if (started) {
      const action = this.play('Nannan_Run', 0.14, false);
      if (action) action.timeScale = Math.min(1.85, Math.max(0.8, speed / 10));
    } else {
      const action = this.play('Nannan_MenuHips', 0.2, false);
      if (action) action.timeScale = 0.92;
    }

    this.prepareHeadPose();
    this.mixer?.update(dt);
    this.applyReaction(runner);
    this.applyStatusOverlay(dt, gameOver);
  }

  private applyReaction(runner: Runner): void {
    const capture=this.group.userData.captureTime as number | undefined;
    if(capture===undefined)delete this.modelHolder.userData.captureTime;
    else this.modelHolder.userData.captureTime=capture*1.1/.9;
    const active=capture!==undefined || runner.impactElapsed<.88;
    this.group.userData.runnerReaction=active;
    if(this.model&&active)applyRunnerReaction(this.model,this.assetId,capture!==undefined?'fall':'stumble',capture!==undefined?capture*1.15/.9:runner.impactElapsed);
  }

  captureRenderRoot(): Object3D {
    this.luluPresentation?.sync();
    this.group.updateWorldMatrix(true,true);
    return this.group;
  }

  captureTarget(): Vector3 {
    // Contact the visible avatar, whose head differs from its hidden driver.
    return this.headPoint(new Vector3()).add(new Vector3(0,.12,0));
  }

  captureTorso(): Vector3 {
    this.luluPresentation?.sync();
    this.group.updateWorldMatrix(true,true);
    const visibleSpine=this.luluPresentation?.target.getObjectByName('spine')??this.group.getObjectByName('spine');
    return (visibleSpine??this.model?.getObjectByName('Spine01')??this.group).getWorldPosition(new Vector3());
  }

  private play(name: string, fade: number, once: boolean, restart = false): AnimationAction | null {
    const action = this.actions.get(name);
    if (!action) return null;
    if (action === this.currentAction && !restart) return action;
    if (action !== this.currentAction) action.reset();
    action.enabled = true;
    action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(1);
    action.paused = false;
    if (fade > 0) action.fadeIn(fade);
    action.play();
    if (fade > 0 && this.currentAction && this.currentAction !== action) this.currentAction.fadeOut(fade);
    this.currentAction = action;
    return action;
  }

  private addOutlineHulls(meshes: Mesh[]): void {
    for (const mesh of meshes) {
      if (!mesh.parent) continue;
      ensureSkinOutlineMask(mesh);
      const material = makeInkOutline(this.outlineWidthValue);
      this.outlineMaterials.push(material);
      const hull = mesh instanceof SkinnedMesh ? new SkinnedMesh(mesh.geometry, material) : new Mesh(mesh.geometry, material);
      if (mesh.morphTargetInfluences) {
        hull.morphTargetInfluences = mesh.morphTargetInfluences;
        hull.morphTargetDictionary = mesh.morphTargetDictionary;
      }
      hull.name = `${mesh.name}-ink-outline`;
      if (hull instanceof SkinnedMesh && mesh instanceof SkinnedMesh) {
        hull.bindMode = mesh.bindMode;
        hull.bind(mesh.skeleton, mesh.bindMatrix);
        hull.bindMatrixInverse.copy(mesh.bindMatrixInverse);
      }
      hull.position.copy(mesh.position);
      hull.quaternion.copy(mesh.quaternion);
      hull.scale.copy(mesh.scale);
      hull.frustumCulled = false;
      hull.renderOrder = -1;
      hull.castShadow = false;
      hull.receiveShadow = false;
      hull.visible = mesh.visible;
      hull.layers.set(this.layer);
      mesh.parent.add(hull);
      mesh.userData.inkHull = hull;
    }
  }

  debugNativeMotion(): Record<string, unknown> {
    return {
      native: this.nativeMotion !== null,
      state: this.nativeMotion?.state,
      variant: this.nativeMotion?.variant,
      sampleTime: this.nativeMotion?.sampleTime,
      airPhase: this.nativeMotion?.airPhase,
      continuous: this.nativeSkin !== null,
      roundedAirLimbs: this.nativeRound?.active ?? false,
      airWeight: this.nativeSkin?.airWeight,
      groundCorrection: this.nativeSkin?.groundCorrection,
      minimumAfter: this.nativeSkin?.minimumAfter,
      lookbackActive: this.nativeTongue?.active ?? false,
      lookbackTriggers: this.nativeTongue?.triggerCount ?? 0,
    };
  }

  private releaseModel(): void {
    this.rageActive = false;
    this.setRunGadgetPoseTarget(null);
    this.avatarInk?.dispose();
    this.avatarInk = null;
    this.luluPresentation?.dispose();
    this.luluPresentation = null;
    this.nativeSkin?.body.geometry.dispose();
    this.nativeSkin = null;
    this.nativeRound = null;
    this.nativeTongue = null;
    this.nativeMotion = null;
    this.mixer?.stopAllAction();
    if (this.model) this.modelHolder.remove(this.model);
    for (const material of this.materials) material.dispose();
    for (const material of this.outlineMaterials) material.dispose();
    this.materials = [];
    this.outlineMaterials.length = 0;
    this.actions.clear();
    this.actions = new Map();
    this.handAnchors.clear();
    this.mixer = null;
    this.model = null;
    this.headBone = null;
    this.currentAction = null;
  }

  dispose(): void {
    this.releaseModel();
    this.shadow.geometry.dispose();
    (this.shadow.material as MeshBasicMaterial).dispose();
  }
}

import {
  Box3, Euler, Group, Material, Matrix4, Mesh, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { VRMLoaderPlugin } from '../vendor/three-vrm.module.js';
import type { CharacterAsset } from './character-assets';
import { applyCurvedWorld } from './curved-world';
import { applyFaceSkinTone } from './face-skin-tone';
import { applyReferenceFaceFinish, luluHoodGelOverlay, referenceSuitFor } from './character-reference-materials';
import { NannanRunningTongue } from './nannan-running-tongue';
import { LauncherArm } from './lobby-launcher';
import { createCharacterGlareFace, createNannanGlareFace, createNannanSelectedTongue, installNannanRefinedFace,
  preloadCharacterGlareFace, preloadNannanGlareFace, preloadNannanSelectedTongue,
  REFINED_FACE, SELECTED_HOOD_FIT, refinedFaceMaterial } from './nannan-refined-face';
import { markRageForegroundMaterial, NannanRageHand, preloadNannanRageHand, preloadRageHand, type NannanRagePose } from './nannan-rage-hand';
import type { NannanTapFlinch } from '../game/nannan-rage-controller';
import { launcherAnchors } from './prop-models';
import { SelectedTongueSpring } from './selected-tongue-spring';
import {
  NannanNoodleRun,
  type NannanRunGait,
  type NoodleRunContext,
  type NoodleRunStyle,
  type NoodleWheelLook,
} from './nannan-noodle-run';

// Keep the original native/menu rigs as animation drivers. Their absolute
// clips, wheel layers and Air_* controls must never be applied to this bind pose.
const BONE_MAP: Record<string, string> = {
  Hip: 'hips', Waist: 'spine', Spine02: 'chest', NeckTwist02: 'neck', Head: 'head',
};
for (const side of ['L', 'R']) {
  for (const [source, target] of [
    ['Clavicle', 'shoulder'], ['Upperarm', 'upper_arm'], ['Forearm', 'lower_arm'],
    ['Hand', 'hand'], ['Thigh', 'upper_leg'], ['Calf', 'lower_leg'],
    ['Foot', 'foot'], ['ToeBase', 'toes'],
  ]) BONE_MAP[`${side}_${source}`] = `${target}${side}`;
}

type ReplacementId = 'lulu' | 'nannan';
// Selection attitude in face axes, with +Z pointing out of the hood.
const NANNAN_TONGUE_PITCH = 6.5 * Math.PI / 180;
const NANNAN_TONGUE_ROLL = -5.5 * Math.PI / 180;
const templates = new Map<ReplacementId, Group>();
const loads = new Map<ReplacementId, Promise<void>>();
const active = new Set<LuluPresentation>();
// Object3D references in userData make Three.js cloning/serialization cyclic.
export const luluPresentationHeads = new WeakMap<Object3D, Object3D>();

function preloadPresentation(id: ReplacementId): Promise<void> {
  let loading = loads.get(id);
  if (loading) return loading;
  loading = (async () => {
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/characters/${id}/avatar.vrm`);
    if (!gltf.userData.vrm) throw new Error(`${id} VRM 缺少角色数据`);
    gltf.scene.updateMatrixWorld(true);
    if (id === 'nannan') await Promise.all([installNannanRefinedFace(gltf.scene), preloadNannanSelectedTongue(),
      preloadNannanGlareFace(), preloadNannanRageHand()]);
    else if (id === 'lulu') await Promise.all([preloadCharacterGlareFace('lulu'), preloadRageHand('lulu')]);
    templates.set(id, gltf.scene);
  })();
  loads.set(id, loading);
  return loading;
}
export const preloadLuluPresentation = () => preloadPresentation('lulu');
export const preloadNannanPresentation = () => preloadPresentation('nannan');

export function syncLuluPresentations(): void {
  for (const presentation of active) {
    let object: Object3D | null = presentation.root;
    while (object && object.visible && object.type !== 'Scene') object = object.parent;
    // Warm-up rigs and hidden lobby/companion instances need no frame work.
    if (object?.type === 'Scene' && object.visible) presentation.sync();
  }
}

function curvedMToon(material: Material, id: ReplacementId): Material {
  if (id === 'nannan' && material.name === REFINED_FACE) return refinedFaceMaterial(material);
  const suit = referenceSuitFor(material, id);
  if (suit) { markRageForegroundMaterial(suit); return suit; }
  const copy = material.clone();
  const compile = copy.onBeforeCompile;
  const key = copy.customProgramCacheKey.bind(copy);
  applyCurvedWorld(copy);
  const curve = copy.onBeforeCompile;
  copy.onBeforeCompile = (shader, renderer) => {
    compile.call(copy, shader, renderer);
    curve.call(copy, shader, renderer);
  };
  copy.customProgramCacheKey = () => `${key()}|lulu-curved-v1`;
  applyFaceSkinTone(copy, id);
  applyReferenceFaceFinish(copy, id);
  markRageForegroundMaterial(copy);
  return copy;
}

/** A synchronous instance also works for the opening's temporary companions. */
export class LuluPresentation {
  readonly root = new Group();
  readonly target: Group;
  readonly head: Object3D;
  readonly eyes = new Group();
  readonly hands = new Map<number, Group>();
  private readonly materials: Material[] = [];
  private readonly sourceLayers = new Map<Object3D, number>();
  private readonly pairs: Array<{
    source: Object3D; target: Object3D; sourceRestInverse: Quaternion; targetRest: Quaternion;
  }> = [];
  private readonly rest: Array<{ bone: Object3D; q: Quaternion; p: Vector3; s: Vector3 }> = [];
  private readonly support: Array<{ mesh: SkinnedMesh; vertices: number[]; matrix: Matrix4 }> = [];
  private readonly holderInverse = new Matrix4();
  private readonly hip: Object3D;
  private readonly hipStart: Vector3;
  private readonly baseY: number;
  private readonly inverseParent = new Quaternion();
  private readonly sourceRotation = new Quaternion();
  private readonly desiredRotation = new Quaternion();
  private readonly point = new Vector3();
  private correction = 0;
  private readonly baseScale: number;
  private runningTongue: NannanRunningTongue | null = null;
  private selectedFace: { smile: Mesh; tongue: Mesh; frameInHead: Quaternion; headInFrame: Quaternion;
    spring: SelectedTongueSpring; hoodInfluences: number[]; hoodFitIndex: number } | null = null;
  private selectedTongueActive = false;
  private ragePose: NannanRagePose | null = null;
  private tapFlinch: NannanTapFlinch | null = null;
  private glareFace: Mesh | null = null;
  private glareHeadInFrame: Quaternion | null = null;
  private readonly glareHiddenMeshes: Object3D[] = [];
  private rageHand: NannanRageHand | null = null;
  private readonly rageFingers: Object3D[] = [];
  private lookbackTongueActive = false;
  private lookbackTurnBlend = 0;
  private lookbackSpringDt = 0;
  private lookbackRunSpeed = 15;
  private lookbackReduced = false;
  private readonly runBackwardWorld = new Vector3();
  private selectedHeadWeight = 0;
  private noodleRun: NannanNoodleRun | null = null;
  private readonly selectedHeadEuler = new Euler(0, 0, 0, 'YXZ');
  private slideCeiling = Infinity;
  private slideScale = 1;
  private slideDt = 0;
  private flightHeight = 0;
  private crossedArmWeight = 0;
  private readonly crossedArmFrame = new Group();
  private readonly crossedArms: Array<{ arm: LauncherArm; side: number }> = [];
  private readonly crossedWrist = new Vector3();
  private readonly crossedPole = new Vector3();
  private readonly crossedFrameRotation = new Quaternion();
  private openingPointWeight = 0;
  private readonly openingPointTarget = new Vector3();
  private launchGrip: { prop: Group; aim: number; recoil: number } | null = null;
  private launchArms: { right: LauncherArm; left: LauncherArm } | null = null;
  private readonly launchRotation = new Quaternion();
  private readonly launchGripPoint = new Vector3();
  private readonly launchRightShoulder = new Vector3();
  private readonly launchLeftShoulder = new Vector3();
  private readonly launchSupport = new Vector3();
  private readonly launchReach = new Vector3();
  private readonly launchAxis = new Vector3();
  private readonly launchMuzzle = new Vector3();
  private openingPointArm: LauncherArm | null = null;
  private readonly openingPointWrist = new Vector3();
  private readonly openingPointPole = new Vector3();

  constructor(
    private readonly source: Group,
    private readonly holder: Group,
    asset: CharacterAsset,
    displayHeight: number,
    private readonly id: ReplacementId = 'lulu',
    withSelectionExpression = false,
  ) {
    const template = templates.get(id);
    if (!template) throw new Error(`${id} 模型尚未预加载`);
    this.root.name = id === 'lulu' ? 'LuluCharakuruPresentation' : 'NannanCharakuruPresentation';
    this.root.userData[`${id}Presentation`] = true;
    this.target = cloneSkeleton(template) as Group;
    this.root.add(this.target);
    this.root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(this.target, true);
    this.baseScale = displayHeight / bounds.getSize(new Vector3()).y;
    this.root.scale.setScalar(this.baseScale);
    this.baseY = -bounds.min.y * this.root.scale.y;
    this.root.position.y = this.baseY;
    this.holder.add(this.root);

    // Derive references from the unanimated asset, never from whichever frame
    // happened to be playing when asynchronous loading completed.
    const reference = cloneSkeleton(asset.scene) as Group;
    reference.scale.copy(source.scale);
    reference.position.copy(source.position);
    reference.quaternion.copy(source.quaternion);
    reference.updateMatrixWorld(true);
    this.hip = source.getObjectByName('Hip')!;
    const refHip = reference.getObjectByName('Hip');
    if (!this.hip || !refHip) throw new Error('鲁鲁动作源缺少 Hip');
    this.hipStart = refHip.getWorldPosition(new Vector3());

    // VRM 1 faces +Z, matching the native driver's model-local forward.
    // Align limb bind directions independently of each rig's bone roll.
    this.root.updateWorldMatrix(true, true);
    for (const side of ['L', 'R']) {
      for (const [a, b, ta, tb] of [
        ['Upperarm', 'Forearm', 'upper_arm', 'lower_arm'],
        ['Forearm', 'Hand', 'lower_arm', 'hand'],
        ['Thigh', 'Calf', 'upper_leg', 'lower_leg'],
        ['Calf', 'Foot', 'lower_leg', 'foot'],
      ]) {
        const s = reference.getObjectByName(`${side}_${a}`)!;
        const sc = reference.getObjectByName(`${side}_${b}`)!;
        const t = this.target.getObjectByName(`${ta}${side}`)!;
        const tc = this.target.getObjectByName(`${tb}${side}`)!;
        if (!s || !sc || !t || !tc) throw new Error(`鲁鲁肢体骨缺失：${side}_${a}`);
        const sd = sc.getWorldPosition(new Vector3()).sub(s.getWorldPosition(new Vector3())).normalize();
        const td = tc.getWorldPosition(new Vector3()).sub(t.getWorldPosition(new Vector3())).normalize();
        // Compare directions in holder space, independent of actor placement.
        td.applyQuaternion(holder.getWorldQuaternion(new Quaternion()).invert());
        const delta = new Quaternion().setFromUnitVectors(td, sd);
        const tq = holder.getWorldQuaternion(new Quaternion()).invert().multiply(t.getWorldQuaternion(new Quaternion()));
        const world = holder.getWorldQuaternion(new Quaternion()).multiply(delta.multiply(tq));
        t.quaternion.copy(t.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(world));
        t.updateWorldMatrix(true, true);
      }
    }
    const inverseHolder = holder.getWorldQuaternion(new Quaternion()).invert();
    for (const [from, to] of Object.entries(BONE_MAP)) {
      const s = source.getObjectByName(from), r = reference.getObjectByName(from), t = this.target.getObjectByName(to);
      if (!s || !r || !t) throw new Error(`鲁鲁动作映射缺失：${from} / ${to}`);
      this.pairs.push({ source: s, target: t,
        sourceRestInverse: r.getWorldQuaternion(new Quaternion()).invert(),
        targetRest: inverseHolder.clone().multiply(t.getWorldQuaternion(new Quaternion())),
      });
    }
    const depth = (o: Object3D): number => o.parent ? 1 + depth(o.parent) : 0;
    this.pairs.sort((a, b) => depth(a.target) - depth(b.target));
    const hoodOverlays: Array<{ mesh: Mesh; overlay: Mesh }> = [];
    this.target.traverse(object => {
      if ((object as Object3D & { isBone?: boolean }).isBone) {
        this.rest.push({ bone: object, p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() });
      }
      if (!(object instanceof Mesh)) return;
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
      if (id === 'lulu') for (const material of sourceMaterials) {
        const overlay = luluHoodGelOverlay(object, material);
        if (overlay) hoodOverlays.push({ mesh: object, overlay });
      }
      const materials = sourceMaterials.map(material => curvedMToon(material, id));
      this.materials.push(...materials);
      object.material = Array.isArray(object.material) ? materials : materials[0];
      object.frustumCulled = false;
      if (object instanceof SkinnedMesh) {
        const p = object.geometry.getAttribute('position');
        const meshToRoot = this.root.matrixWorld.clone().invert().multiply(object.matrixWorld);
        // Spatially bucketed extreme support hull (~32-48 verts per mesh instead of thousands):
        // tracks the exact lowest sole points and highest crown points across an X/Z grid
        // so foot-grounding and roll-ceiling accuracy stay identical at ~50x lower CPU cost.
        const minBuckets = new Map<string, { idx: number; y: number }>();
        const maxBuckets = new Map<string, { idx: number; y: number }>();
        const spanX = Math.max(0.05, bounds.max.x - bounds.min.x);
        const spanZ = Math.max(0.05, bounds.max.z - bounds.min.z);
        for (let i = 0; i < p.count; i++) {
          object.getVertexPosition(i, this.point).applyMatrix4(meshToRoot);
          const bx = Math.min(5, Math.max(0, Math.floor(((this.point.x - bounds.min.x) / spanX) * 6)));
          const bz = Math.min(5, Math.max(0, Math.floor(((this.point.z - bounds.min.z) / spanZ) * 6)));
          const key = `${bx},${bz}`;
          const prevMin = minBuckets.get(key);
          if (!prevMin || this.point.y < prevMin.y) minBuckets.set(key, { idx: i, y: this.point.y });
          const prevMax = maxBuckets.get(key);
          if (!prevMax || this.point.y > prevMax.y) maxBuckets.set(key, { idx: i, y: this.point.y });
        }
        const unique = new Set<number>();
        for (const e of minBuckets.values()) unique.add(e.idx);
        for (const e of maxBuckets.values()) unique.add(e.idx);
        const vertices = Array.from(unique);
        if (vertices.length > 0) {
          this.support.push({ mesh: object, vertices, matrix: new Matrix4() });
        }
      }
    });
    for (const { mesh, overlay } of hoodOverlays) {
      mesh.parent!.add(overlay);
      const overlayMats = Array.isArray(overlay.material) ? overlay.material : [overlay.material];
      for (const om of overlayMats) markRageForegroundMaterial(om);
      this.materials.push(...overlayMats);
    }
    this.head = this.target.getObjectByName('head')!;
    if (id === 'nannan' && withSelectionExpression) {
      const smile = this.head.getObjectByName('Nannan_RefinedFace_v3');
      if (!(smile instanceof Mesh)) throw new Error('氮氮缺少笑脸挂点');
      const hood = this.target.getObjectsByProperty('isSkinnedMesh', true)
        .find((obj): obj is SkinnedMesh => obj instanceof SkinnedMesh && obj.morphTargetDictionary?.[SELECTED_HOOD_FIT] !== undefined);
      const hoodFitIndex = hood?.morphTargetDictionary?.[SELECTED_HOOD_FIT];
      if (!hood?.morphTargetInfluences || hoodFitIndex === undefined) throw new Error('氮氮缺少吐舌头套适配形状');
      const spring = new SelectedTongueSpring();
      const tongue = createNannanSelectedTongue(smile, spring.uniforms);
      const frameInHead = this.head.getWorldQuaternion(new Quaternion()).invert()
        .multiply(smile.getWorldQuaternion(new Quaternion()))
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
      this.selectedFace = { smile, tongue, frameInHead, headInFrame: frameInHead.clone().invert(), spring,
        hoodInfluences: hood.morphTargetInfluences, hoodFitIndex };
      this.materials.push(tongue.material);
      this.glareFace = createNannanGlareFace(smile);
      this.glareHeadInFrame = this.selectedFace.headInFrame;
      this.materials.push(this.glareFace.material as Material);
      const upper = this.target.getObjectByName('upper_armL');
      const hand = this.target.getObjectByName('handL');
      if (!upper || !hand) throw new Error('氮氮缺少左臂骨骼');
      this.rageHand = new NannanRageHand(upper, hand, 'nannan');
      for (const { bone } of this.rest) {
        if (/^(index|middle|ring|little)_(proximal|intermediate|distal)R$/.test(bone.name)) this.rageFingers.push(bone);
      }
    } else if (id === 'lulu') {
      this.glareFace = createCharacterGlareFace('lulu', this.head);
      this.materials.push(this.glareFace.material as Material);
      this.root.updateMatrixWorld(true);
      const luluFrameInHead = this.head.getWorldQuaternion(new Quaternion()).invert()
        .multiply(this.glareFace.getWorldQuaternion(new Quaternion()))
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
      this.glareHeadInFrame = luluFrameInHead.invert();
      // Hide Lulu's VRM goggles meshes while glareFace (which includes sculpted amber visor) is visible so zero double-goggles appear.
      this.target.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        if (mats.some(m => m.name === 'Material.002' || m.name === 'Lulu Amber Lens')) {
          this.glareHiddenMeshes.push(object);
        }
      });
      const upper = this.target.getObjectByName('upper_armL');
      const hand = this.target.getObjectByName('handL');
      if (upper && hand) this.rageHand = new NannanRageHand(upper, hand, 'lulu');
    }
    // Eye names may be sanitized by GLTFLoader; use the two exported eyes.
    const eyes = this.target.children.length && this.target.getObjectsByProperty('isBone', true)
      .filter(o => o.name.startsWith('eye'));
    if (eyes && eyes.length >= 2) {
      this.eyes.position.copy(this.head.worldToLocal(eyes[0].getWorldPosition(new Vector3())
        .add(eyes[1].getWorldPosition(new Vector3())).multiplyScalar(0.5)));
    } else this.eyes.position.set(0, 0.12, 0);
    this.head.add(this.eyes);
    if (id === 'nannan') {
      // The optional eye bones are behind the chin in this fixed-gaze VRM.
      this.eyes.position.copy(this.head.worldToLocal(this.target.localToWorld(new Vector3(0, 1.57, 0.28))));
      // The supplied fixed smile replaces the old face and its separate tongue overlay.
      if (asset.native?.tongue && !this.target.userData.nannanRefinedFace) this.runningTongue = new NannanRunningTongue(source, reference, this.root, this.target, this.head, asset.native);
    }
    luluPresentationHeads.set(holder.parent!, this.head);
    for (const side of [-1, 1]) {
      const hand = this.target.getObjectByName(`hand${side > 0 ? 'R' : 'L'}`)!;
      const anchor = new Group();
      anchor.name = `LuluGrip${side > 0 ? 'R' : 'L'}`;
      anchor.position.y = 0.025;
      hand.add(anchor);
      this.hands.set(side, anchor);
    }
    source.traverse(object => { this.sourceLayers.set(object, object.layers.mask); object.layers.mask = 0; });
    if (id === 'nannan') {
      this.openingPointArm = LauncherArm.find(this.target, 'R');
      this.noodleRun = new NannanNoodleRun(this.root, this.target);
    }
    if (id === 'lulu') {
      const chest = this.target.getObjectByName('chest')!;
      this.crossedArmFrame.quaternion.copy(chest.getWorldQuaternion(new Quaternion()).invert())
        .multiply(this.root.getWorldQuaternion(new Quaternion()));
      chest.add(this.crossedArmFrame);
      for (const side of ['L', 'R']) {
        const upper = this.target.getObjectByName(`upper_arm${side}`)!;
        const lower = this.target.getObjectByName(`lower_arm${side}`)!;
        const hand = this.target.getObjectByName(`hand${side}`)!;
        this.crossedArms.push({ arm: new LauncherArm(upper, lower, hand, hand), side: side === 'L' ? 1 : -1 });
      }
    }
    this.root.traverse(object => object.layers.mask = holder.layers.mask);
    active.add(this);
    this.sync();
  }

  setSlideClearance(ceiling: number, dt: number): void {
    this.slideCeiling = ceiling;
    this.slideDt = dt;
  }

  private applyTongueFaceState(): void {
    const glaring = (this.ragePose?.glareWeight ?? 0) > .15;
    if (this.glareFace) this.glareFace.visible = glaring;
    for (const obj of this.glareHiddenMeshes) obj.visible = !glaring;
    const face = this.selectedFace;
    if (!face) return;
    const visible = !this.ragePose && (this.selectedTongueActive || this.lookbackTongueActive);
    face.smile.visible = !visible && !glaring;
    if (face.tongue.visible === visible) return;
    face.tongue.visible = visible;
    face.hoodInfluences[face.hoodFitIndex] = visible ? 1 : 0;
    face.spring.reset();
    if (!this.selectedTongueActive) this.selectedHeadWeight = 0;
  }

  setSelectedTongue(visible: boolean): void {
    this.selectedTongueActive = visible;
    this.applyTongueFaceState();
  }

  setRagePose(pose: NannanRagePose | null): void {
    if (!this.rageHand) return;
    if (pose?.active) {
      if (!this.ragePose) this.noodleRun?.reset();
      this.lookbackTongueActive = false;
      this.lookbackTurnBlend = 0;
      this.lookbackSpringDt = 0;
      this.ragePose = pose;
    } else {
      if (!this.ragePose) return;
      this.ragePose = null;
      this.rageHand.group.visible = false;
    }
    this.applyTongueFaceState();
  }

  setTapFlinch(flinch: NannanTapFlinch | null): void {
    this.tapFlinch = flinch;
  }

  private poseGlare(pose: NannanRagePose): void {
    const weight = pose.turnWeight;
    if (!weight || !this.glareHeadInFrame) return;
    // Keep the 5% slow-motion running stride intact (no 180-deg turnaround, no rest-pose freeze);
    // add only a subtle ~10-12 deg body bias and gently pitch/turn the head toward the front-overhead lens.
    this.root.rotation.y = -0.18 * weight;
    this.root.updateWorldMatrix(false, true);

    // Nannan's smile mesh already carries its approved Blender pitch offset; align Lulu's canonical
    // face to Nannan's exact chin-tucked slightly-upper-left pose so his UP-RIGHT pupils glare fiercely at the player.
    if (this.id === 'lulu') this.selectedHeadEuler.set(-0.62, 0.16, 0.20);
    else this.selectedHeadEuler.set(-0.62, 0.26, 0.08);
    this.desiredRotation.setFromEuler(this.selectedHeadEuler)
      .premultiply(this.root.getWorldQuaternion(this.sourceRotation)).multiply(this.glareHeadInFrame)
      .premultiply(this.head.parent!.getWorldQuaternion(this.sourceRotation).invert());
    this.head.quaternion.slerp(this.desiredRotation, weight);
  }

  /**
   * Task 4: 1:1 select-screen tongue-out expression driven by in-run lookback
   * (8K Nannan_SelectedTongue + SELECTED_HOOD_FIT hood opening + dedicated soft-body running
   * flutter & aerodynamic backward-curving bend).
   */
  setLookbackTongue(visible: boolean, dt = 0, reducedMotion = false, runSpeed = 15): void {
    this.lookbackTongueActive = visible;
    this.lookbackSpringDt = visible ? dt : 0;
    this.lookbackRunSpeed = runSpeed;
    this.lookbackReduced = reducedMotion;
    const step = Math.min(0.05, Math.max(0, dt));
    const target = visible ? 1 : 0;
    this.lookbackTurnBlend = target > this.lookbackTurnBlend
      ? Math.min(1, this.lookbackTurnBlend + step / 0.16)
      : Math.max(0, this.lookbackTurnBlend - step / 0.14);
    this.applyTongueFaceState();
  }

  get hasLaunchGrip(): boolean {
    return this.launchGrip !== null;
  }

  get tongueSpringOffset(): Vector3 | null {
    return this.selectedFace ? this.selectedFace.spring.offset.value : null;
  }

  setSelectedHeadWeight(weight: number): void {
    this.selectedHeadWeight = weight;
  }

  updateSelectedTongueMotion(camera: Vector3, dt: number, reducedMotion: boolean): void {
    const face = this.selectedFace;
    if (!face?.tongue.visible || !this.selectedTongueActive) return;
    if (reducedMotion) face.spring.reset();
    else face.spring.update(face.tongue, camera, dt);
  }

  private poseSelectedTongueHead(): void {
    const face = this.selectedFace;
    if (!face?.tongue.visible || !this.selectedTongueActive || this.selectedHeadWeight <= 1e-4) return;
    // Apply the existing held pose around the same head joint as the face.
    this.head.getWorldQuaternion(this.desiredRotation).multiply(face.frameInHead);
    this.point.set(0, 0, 1).applyQuaternion(this.desiredRotation);
    const yaw = Math.atan2(this.point.x, this.point.z);
    this.selectedHeadEuler.set(-NANNAN_TONGUE_PITCH, yaw, NANNAN_TONGUE_ROLL);
    this.desiredRotation.setFromEuler(this.selectedHeadEuler).multiply(face.headInFrame);
    this.head.parent!.getWorldQuaternion(this.sourceRotation).invert().multiply(this.desiredRotation);
    this.head.quaternion.slerp(this.sourceRotation, this.selectedHeadWeight);
    this.head.updateWorldMatrix(true, false);
  }

  setLaunchGrip(grip: { prop: Group; aim: number; recoil: number } | null): void {
    this.launchGrip = grip;
    if (grip && !this.launchArms) {
      const right = LauncherArm.find(this.target, 'R');
      const left = LauncherArm.find(this.target, 'L');
      if (right && left) this.launchArms = { right, left };
    }
  }

  private poseLaunchGrip(): void {
    const grip = this.launchGrip, arms = this.launchArms;
    if (!grip || !arms) return;
    const { right, left } = arms;
    const { prop, aim, recoil } = grip;
    const anchors = launcherAnchors(this.id);
    const size = prop.scale.x;
    const q = this.launchRotation;
    // Aim across the chest so the barrel reads below the oversized hood.
    // The torso rocks back on firing while the barrel keeps its rearward aim.
    this.holder.parent!.getWorldQuaternion(q);
    this.selectedHeadEuler.set(.36 - recoil * .16, this.holder.rotation.y - .55, .10 * (1 - aim));
    q.multiply(this.desiredRotation.setFromEuler(this.selectedHeadEuler));
    right.upper.getWorldPosition(this.launchRightShoulder);
    left.upper.getWorldPosition(this.launchLeftShoulder);
    const point = this.launchGripPoint.copy(this.launchRightShoulder).lerp(this.launchLeftShoulder, .21);
    point.add(this.launchAxis.set(0, -.41 - .09 * (1 - aim), .28 - .08 * recoil).applyQuaternion(q));
    const support = this.launchSupport.copy(anchors.support);
    if (this.id === 'nannan') support.z -= .12;
    support.sub(anchors.grip).multiplyScalar(size).applyQuaternion(q);
    const rightReach = right.reach(), leftReach = left.reach();
    for (let pass = 0; pass < 4; pass++) {
      const offset = this.launchReach.subVectors(point, this.launchRightShoulder).clampLength(0, rightReach);
      point.copy(this.launchRightShoulder).add(offset);
      offset.copy(point).add(support).sub(this.launchLeftShoulder).clampLength(0, leftReach);
      point.copy(this.launchLeftShoulder).add(offset).sub(support);
    }
    const pole = this.launchAxis.subVectors(this.launchRightShoulder, this.launchLeftShoulder).normalize();
    pole.y -= 1;
    right.movePalm(point, pole.normalize(), aim);
    right.palm.getWorldPosition(point);
    prop.position.copy(point).sub(this.launchReach.copy(anchors.grip).multiplyScalar(size).applyQuaternion(q));
    prop.quaternion.copy(q);
    prop.updateMatrixWorld(true);
    left.movePalm(point.add(support), pole.negate().setY(-1).normalize(), aim);
    this.launchMuzzle.copy(anchors.muzzle);
    prop.localToWorld(this.launchMuzzle);
  }

  getLauncherMuzzle(target: Vector3): boolean {
    if (!this.launchGrip || !this.launchArms) return false;
    target.copy(this.launchMuzzle);
    return true;
  }

  setFlightHeight(height: number): void {
    this.flightHeight = height;
  }

  setSelectedCrossArms(weight: number): void {
    this.crossedArmWeight = weight;
  }

  setOpeningPoint(weight: number, target: Vector3): void {
    this.openingPointWeight = weight;
    this.openingPointTarget.copy(target);
  }

  updateNoodleRun(ctx: NoodleRunContext): void {
    if (!this.ragePose) this.noodleRun?.step(ctx);
  }

  desiredBaseRunState(): 'Run' | 'RunAlternate' | null {
    return this.noodleRun ? this.noodleRun.desiredBaseState : null;
  }

  resetNoodleRun(afterOpening = false): void {
    this.noodleRun?.reset(afterOpening);
  }

  setNoodleRunStyle(style: NoodleRunStyle, forceActive?: boolean): void {
    this.noodleRun?.setStyle(style, forceActive);
  }

  setNannanRunGait(gait: NannanRunGait, locked?: boolean): void {
    this.noodleRun?.setRunGait(gait, locked);
  }

  setNoodleWheelLook(look: NoodleWheelLook, forceWheel?: boolean): void {
    this.noodleRun?.setWheelLook(look, forceWheel);
  }

  noodleRunDebug(): Record<string, unknown> | null {
    return this.noodleRun?.debug() ?? null;
  }

  sync(): void {
    // Skip expensive bone retargeting & vertex skinning when this actor is off-screen / hidden
    for (let cur: Object3D | null = this.holder; cur; cur = cur.parent) {
      if (!cur.visible) return;
    }
    this.holder.updateWorldMatrix(true, true);
    this.inverseParent.copy(this.holder.getWorldQuaternion(this.inverseParent)).invert();
    this.hip.getWorldPosition(this.point);
    // Root translation is in holder space; retain the existing authored jump,
    // anticipation and stretch displacement without changing runner physics.
    this.holder.worldToLocal(this.point);
    this.root.position.copy(this.point.sub(this.hipStart));
    this.root.position.y += this.baseY;
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(this.baseScale);
    for (const r of this.rest) { r.bone.position.copy(r.p); r.bone.quaternion.copy(r.q); r.bone.scale.copy(r.s); }
    this.root.updateWorldMatrix(true, true);
    for (const pair of this.pairs) {
      this.sourceRotation.copy(this.inverseParent).multiply(pair.source.getWorldQuaternion(this.desiredRotation));
      this.desiredRotation.copy(this.holder.getWorldQuaternion(this.desiredRotation))
        .multiply(this.sourceRotation).multiply(pair.sourceRestInverse).multiply(pair.targetRest);
      pair.target.quaternion.copy(pair.target.parent!.getWorldQuaternion(this.sourceRotation).invert().multiply(this.desiredRotation));
      pair.target.updateWorldMatrix(true, false);
    }
    if (this.ragePose) this.poseGlare(this.ragePose);
    else this.noodleRun?.apply(this.lookbackTongueActive);
    // Directional tap hit-flinch head whip: snaps Nannan's head away from the clicked side.
    if (this.tapFlinch && !this.ragePose && !this.selectedTongueActive && this.head.parent) {
      const f = this.tapFlinch;
      const headRoll = f.dir * 0.22 * f.headWhip * f.strength;
      const headYaw = -f.dir * 0.16 * f.headWhip * f.strength;
      const headPitch = -0.09 * Math.max(0, f.headWhip) * f.strength;
      this.selectedHeadEuler.set(headPitch, headYaw, headRoll);
      this.desiredRotation.setFromEuler(this.selectedHeadEuler);
      const holderQ = this.holder.getWorldQuaternion(this.sourceRotation);
      this.desiredRotation.premultiply(holderQ).multiply(holderQ.clone().invert());
      this.head.parent.updateWorldMatrix(true, false);
      const parentW = this.head.parent.getWorldQuaternion(this.sourceRotation);
      const headW = parentW.clone().multiply(this.head.quaternion).premultiply(this.desiredRotation);
      this.head.quaternion.copy(parentW.invert().multiply(headW));
      this.head.updateWorldMatrix(false, true);
    }
    // Task 4: add a gentle +22° smooth extra head-turn boost during gameplay lookback so the
    // player behind Nannan sees the FULL 1:1 select-screen tongue-out expression cleanly!
    if (this.lookbackTurnBlend > 0.001 && !this.selectedTongueActive && this.head.parent) {
      const b = this.lookbackTurnBlend * this.lookbackTurnBlend * (3 - 2 * this.lookbackTurnBlend);
      const extraYaw = 24 * Math.PI / 180 * b;
      const rootUp = this.point.set(0, 1, 0).applyQuaternion(this.holder.getWorldQuaternion(this.desiredRotation));
      this.desiredRotation.setFromAxisAngle(rootUp, extraYaw);
      this.head.parent.updateWorldMatrix(true, false);
      const parentW = this.head.parent.getWorldQuaternion(this.sourceRotation);
      const headW = parentW.clone().multiply(this.head.quaternion).premultiply(this.desiredRotation);
      this.head.quaternion.copy(parentW.invert().multiply(headW));
      this.head.updateWorldMatrix(false, true);
    }
    this.poseSelectedTongueHead();
    if (this.openingPointArm && this.openingPointWeight > 0) {
      const arm = this.openingPointArm;
      arm.upper.getWorldPosition(this.openingPointWrist);
      this.openingPointPole.copy(this.openingPointTarget).sub(this.openingPointWrist).normalize();
      this.openingPointWrist.addScaledVector(this.openingPointPole, arm.reach() * .96);
      this.openingPointPole.set(0, -1, 0);
      arm.movePalm(this.openingPointWrist, this.openingPointPole, this.openingPointWeight);
    }
    if (this.crossedArmWeight > 0) {
      this.crossedArmFrame.updateWorldMatrix(true, false);
      this.crossedArmFrame.getWorldQuaternion(this.crossedFrameRotation);
      for (const { arm, side } of this.crossedArms) {
        // The short mascot forearm needs reach to cross while the elbow stays
        // outside the chest. Rest scales are restored before every pose sample.
        const lengthAxis = Math.abs(arm.hand.position.y) >= Math.abs(arm.hand.position.x)
          ? 'y' : 'x';
        arm.lower.scale[lengthAxis] *= 1 + 0.65 * this.crossedArmWeight;
        arm.lower.updateWorldMatrix(false, true);
        // Stagger the forearms in height and depth so they overlap cleanly.
        this.crossedWrist.set(-side * 0.065, side > 0 ? 0.035 : -0.008, side > 0 ? 0.13 : 0.19);
        this.crossedArmFrame.localToWorld(this.crossedWrist);
        this.crossedPole.set(side * 1.6, -0.75, 0.65).applyQuaternion(this.crossedFrameRotation);
        arm.movePalm(this.crossedWrist, this.crossedPole, this.crossedArmWeight);
      }
    }
    this.root.updateMatrixWorld(true);
    this.source.traverse(object => object.layers.mask = 0);
    this.holderInverse.copy(this.holder.matrixWorld).invert();
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const { mesh, vertices, matrix } of this.support) {
      matrix.multiplyMatrices(this.holderInverse, mesh.matrixWorld);
      for (const vertex of vertices) {
        mesh.getVertexPosition(vertex, this.point).applyMatrix4(matrix);
        minimum = Math.min(minimum, this.point.y);
        maximum = Math.max(maximum, this.point.y);
      }
    }
    // A visual support adjustment only. The physics capsule, route and inputs
    // still use the exact pre-existing controller and collision configuration.
    const support = this.id === 'nannan' ? 0.004 : 0.002;
    // The holder already follows the jump arc. In flight constrain the mesh
    // against the actual floor instead of pinning a changing sole to the air.
    const captureTime=this.holder.userData.captureTime as number|undefined;
    const settle=captureTime===undefined?0:Math.max(0,Math.min(1,(captureTime-.7)/.4));
    const desiredCorrection=support-minimum-this.flightHeight;
    // Nannan's lean-back run (style A) also pulls a floating sole down while grounded; its hop is added below.
    const groundLock=this.noodleRun?.groundLock??0;
    this.correction=desiredCorrection<0?desiredCorrection*Math.max(settle,groundLock):desiredCorrection;
    if (this.id === 'nannan') {
      const limit = Math.max(0.55, Math.min(1, (this.slideCeiling - Math.max(support, minimum)) / Math.max(0.01, maximum - minimum)));
      this.slideScale = Math.min(limit, this.slideScale + (limit - this.slideScale) * (1 - Math.exp(-this.slideDt / 0.065)));
      this.slideDt = 0;
      this.root.position.y += (minimum - this.root.position.y) * (1 - this.slideScale);
      this.root.position.x *= this.slideScale;
      this.root.position.z *= this.slideScale;
      this.root.scale.setScalar(this.baseScale * this.slideScale);
    }
    this.root.position.y += this.correction + (this.noodleRun?.hop ?? 0);
    // Directional tap hit-flinch on root: sharp lateral stagger, knock-roll, yaw recoil, and impact squash
    // strictly away from the clicked side without disturbing runner physics/lane collision.
    if (this.tapFlinch && !this.ragePose) {
      const f = this.tapFlinch;
      this.root.position.x += -f.dir * 0.14 * f.recoil * f.strength;
      this.root.rotation.z += f.dir * 0.21 * f.recoil * f.strength;
      this.root.rotation.y += -f.dir * 0.19 * f.recoil * f.strength;
      this.root.rotation.x += -0.08 * Math.max(0, f.recoil) * f.strength;
      const sq = 0.10 * f.squash * f.strength;
      if (sq > 0.0005) {
        this.root.scale.set(
          this.root.scale.x * (1 + sq * 0.65),
          this.root.scale.y * (1 - sq),
          this.root.scale.z * (1 + sq * 0.65),
        );
      }
    }
    // Keep grounded feet planted at floor level while scaling gently for authentic wide-angle depth contrast.
    if (this.ragePose) {
      const perspectiveScale = 1 - .34 * this.ragePose.turnWeight;
      this.root.scale.multiplyScalar(perspectiveScale);
      this.root.position.multiplyScalar(perspectiveScale);
    }
    this.root.updateMatrixWorld(true);
    if (this.ragePose) {
      const pose = this.ragePose;
      this.rageHand?.update(pose.stretchWeight, pose.fingerPop, pose.trembleTime, pose.handTarget, pose.cameraPosition, pose.handWidth);
    } else this.poseLaunchGrip();
    if (this.lookbackTongueActive && !this.selectedTongueActive && this.selectedFace?.tongue.visible && this.lookbackSpringDt > 0) {
      if (this.lookbackReduced) this.selectedFace.spring.reset();
      else {
        // Runner forward is +Z in holder space -> running wind / inertia backward direction is -Z!
        this.runBackwardWorld.set(0, 0, -1).applyQuaternion(this.holder.getWorldQuaternion(this.desiredRotation)).normalize();
        this.selectedFace.spring.updateRunning(this.selectedFace.tongue, this.runBackwardWorld, this.lookbackRunSpeed, this.lookbackSpringDt);
      }
      this.lookbackSpringDt = 0;
    }
    this.runningTongue?.sync();
  }

  info(): Record<string, unknown> {
    return { model: this.id === 'lulu' ? 'charakuru-20261102' : 'charakuru-refined-face-v3-20261111', mappedBones: this.pairs.length,
      refinedFace: this.target.userData.nannanRefinedFace ?? null,
      scale: this.root.scale.x, correction: this.correction,
      slideScale: this.slideScale,
      runningTongue: (this.runningTongue?.mesh.visible ?? false) || (this.selectedFace?.tongue.visible ?? false),
      lookbackTongue: this.lookbackTongueActive,
      glareFace: this.glareFace?.visible ?? false,
      rageHand: this.rageHand?.group.visible ?? false,
      hoodFit: this.selectedFace ? this.selectedFace.hoodInfluences[this.selectedFace.hoodFitIndex] : 0,
      tongueOffset: this.selectedFace ? this.selectedFace.spring.offset.value.toArray().map(v => +v.toFixed(5)) : null,
      tongueSoft: this.selectedFace ? this.selectedFace.spring.soft.value.toArray().map(v => +v.toFixed(4)) : null,
      tongueWave: this.selectedFace ? this.selectedFace.spring.wave.value.toArray().map(v => +v.toFixed(4)) : null,
      supportVertices: this.support.reduce((total, entry) => total + entry.vertices.length, 0),
      materials: this.materials.map(m => ({ name: m.name, type: m.type, opacity: m.opacity, transparent: m.transparent })) };
  }

  dispose(): void {
    active.delete(this);
    this.runningTongue?.dispose();
    this.rageHand?.dispose();
    this.noodleRun?.dispose();
    if (this.holder.parent) luluPresentationHeads.delete(this.holder.parent);
    for (const [object, mask] of this.sourceLayers) object.layers.mask = mask;
    for (const material of this.materials) material.dispose();
    const skeletons = new Set<Skeleton>();
    this.target.traverse(object => { if (object instanceof SkinnedMesh) skeletons.add(object.skeleton); });
    for (const skeleton of skeletons) skeleton.dispose();
    this.root.removeFromParent();
  }
}

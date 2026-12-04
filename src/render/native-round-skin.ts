import { Matrix4, Mesh, Quaternion, SkinnedMesh, Vector3, type Group, type Object3D } from 'three';
import { nativeNode, type NativeCharacterData } from './native-character';

const UP = new Vector3(0, 1, 0);
const NAMES = ['L_Upperarm', 'R_Upperarm', 'L_Thigh', 'R_Thigh'];

/** Original Tete ApprovedRoundLimbs / CartoonOpeningLimbs, with source meshes. */
export class NativeRoundSkin {
  active = false;
  private readonly body: SkinnedMesh;
  private readonly torso: SkinnedMesh;
  private readonly openingTorso: SkinnedMesh;
  private readonly bases: Object3D[];
  private readonly tips: Object3D[];
  private readonly limbs: Mesh[];
  private readonly joints: Mesh[];
  private readonly openingLimbs: Mesh[];
  private readonly openingJoints: Mesh[];
  private readonly pelvis: Mesh;
  private readonly spine: Object3D;
  private readonly point = new Vector3();
  private readonly tip = new Vector3();
  private readonly direction = new Vector3();
  private readonly size = new Vector3();
  private readonly scale = new Vector3();
  private readonly parentRotation = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3();
  private readonly right = new Vector3();
  private readonly forward = new Vector3();
  private readonly basis = new Matrix4();

  constructor(private readonly root: Group, private readonly source: NativeCharacterData) {
    const data = source.round;
    if (!data) throw new Error('Original rounded-limb data missing');
    const mesh = (name: string) => {
      const object = root.getObjectByName(name);
      if (!(object instanceof Mesh)) throw new Error(`Original rounded-limb mesh missing: ${name}`);
      return object;
    };
    this.body = mesh('NativeContinuousBody') as SkinnedMesh;
    this.torso = mesh('NativeApprovedAirTorso') as SkinnedMesh;
    this.openingTorso = mesh('NativeOpeningAirTorso') as SkinnedMesh;
    this.bases = data.segments.map(s => nativeNode(root, source, s.basePath));
    this.tips = data.segments.map(s => nativeNode(root, source, s.tipPath));
    this.spine = nativeNode(root, source, data.spinePath);
    this.limbs = NAMES.map(n => mesh(`Air straight limb ${n}`));
    this.joints = NAMES.map(n => mesh(`Air soft junction ${n}`));
    this.openingLimbs = NAMES.map((_, i) => mesh(`NativeOpeningLimb${i}`));
    this.openingJoints = NAMES.map((_, i) => mesh(`NativeOpeningJoint${i}`));
    this.pelvis = mesh('Air pelvis closure');
    this.sample(0, false);
  }

  private show(mesh: Mesh, visible: boolean): void {
    mesh.visible = visible;
    const hull = mesh.userData.inkHull as Mesh | undefined;
    if (hull) hull.visible = visible;
  }

  private place(mesh: Mesh, position: Vector3, rotation: Quaternion, worldScale: Vector3): void {
    mesh.position.copy(this.root.worldToLocal(position.clone()));
    this.root.getWorldQuaternion(this.parentRotation).invert();
    mesh.quaternion.copy(this.parentRotation).multiply(rotation);
    this.root.getWorldScale(this.scale);
    mesh.scale.set(worldScale.x / this.scale.x, worldScale.y / this.scale.y, worldScale.z / this.scale.z);
    // Hulls are sibling meshes because skinned and static meshes share the same
    // production outline path. Keep their transform and visibility in sync.
    const hull = mesh.userData.inkHull as Mesh | undefined;
    if (hull) { hull.position.copy(mesh.position); hull.quaternion.copy(mesh.quaternion); hull.scale.copy(mesh.scale); }
  }

  sample(phase: number, airborne: boolean, openingTime?: number): void {
    const opening = openingTime !== undefined && openingTime >= 0.20 && openingTime < 1.15;
    const approved = openingTime === undefined && airborne && phase >= 0.10 && phase <= 0.90;
    this.active = opening || approved;
    this.show(this.body, !this.active); this.show(this.torso, approved); this.show(this.openingTorso, opening);
    this.show(this.pelvis, approved);
    this.root.updateWorldMatrix(true, true);
    this.root.getWorldScale(this.scale);
    const sceneScale = this.scale.x;
    for (let i = 0; i < 4; i++) {
      this.show(this.limbs[i], approved); this.show(this.joints[i], approved);
      this.show(this.openingLimbs[i], opening); this.show(this.openingJoints[i], opening);
      if (!this.active) continue;
      this.bases[i].getWorldPosition(this.point); this.tips[i].getWorldPosition(this.tip);
      this.direction.copy(this.tip).sub(this.point).normalize();
      this.rotation.setFromUnitVectors(UP, this.direction);
      if (approved) {
        const size = this.source.round!.segments[i].length / 0.49;
        this.place(this.limbs[i], this.tip.copy(this.point).addScaledVector(this.direction, -0.025), this.rotation, this.size.setScalar(size));
        this.place(this.joints[i], this.point, this.root.getWorldQuaternion(new Quaternion()), this.size.setScalar((i < 2 ? 0.24 : 0.26) * size));
      } else {
        const length = (i < 2 ? 0.4227 : 0.4126) * sceneScale;
        const diameter = (i < 2 ? 0.1409 : 0.1610) * sceneScale;
        this.place(this.openingLimbs[i], this.tip.copy(this.point).addScaledVector(this.direction, length * 0.5), this.rotation, this.size.set(diameter, length * 0.5, diameter));
        this.place(this.openingJoints[i], this.point, this.root.getWorldQuaternion(new Quaternion()), this.size.setScalar(diameter));
      }
    }
    if (approved) {
      this.bases[2].getWorldPosition(this.point); this.bases[3].getWorldPosition(this.tip);
      const width = this.point.distanceTo(this.tip) + 0.18 * sceneScale;
      this.right.copy(this.tip).sub(this.point).normalize(); this.point.add(this.tip).multiplyScalar(0.5);
      this.spine.getWorldPosition(this.up).sub(this.point).normalize();
      this.forward.crossVectors(this.right, this.up).normalize();
      this.right.crossVectors(this.up, this.forward).normalize();
      this.rotation.setFromRotationMatrix(this.basis.makeBasis(this.right, this.up, this.forward));
      this.point.addScaledVector(this.up, 0.015 * sceneScale);
      this.place(this.pelvis, this.point, this.rotation, this.size.set(width, 0.24 * sceneScale, 0.27 * sceneScale));
    }
    this.root.updateWorldMatrix(true, true);
  }
}

import { Matrix4, Quaternion, SkinnedMesh, Vector3, type Group, type Object3D } from 'three';
import { nativeFloats, nativeNode, nativeVector, type NativeCharacterData } from './native-character';

const UP = new Vector3(0, 1, 0);
const smooth = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** Port of the installed Unity ContinuousBodySkin, using the source data. */
export class NativeContinuousSkin {
  readonly body: SkinnedMesh;
  airWeight = 0;
  groundCorrection = 0;
  minimumBefore = 0;
  minimumAfter = 0;
  private lastWeight = -1;
  private readonly bases: Object3D[] = [];
  private readonly tips: Object3D[] = [];
  private readonly controls: Object3D[] = [];
  private readonly offsets: Vector3[] = [];
  private readonly directions: Vector3[] = [];
  private readonly restRotations: Quaternion[] = [];
  private readonly baseWeights: Float32Array;
  private readonly airWeights: Float32Array;
  private readonly visible: number[];
  private readonly matrices: Matrix4[];
  private readonly workIndices = new Int32Array(8);
  private readonly workWeights = new Float64Array(8);
  private readonly hip: Object3D;
  private readonly point = new Vector3();
  private readonly tip = new Vector3();
  private readonly direction = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly rootInverse = new Matrix4();

  constructor(private readonly root: Group, private readonly data: NativeCharacterData) {
    const body = root.getObjectByName('NativeContinuousBody');
    if (!(body instanceof SkinnedMesh) || !data.continuous) throw new Error(`Missing continuous source body: ${data.name}`);
    this.body = body;
    // SkeletonUtils intentionally shares source geometry. Dynamic weights must
    // belong to this actor, including its outline hull, rather than the cache.
    body.geometry = body.geometry.clone();
    this.baseWeights = nativeFloats(data.continuous.baseWeights);
    this.airWeights = nativeFloats(data.continuous.airWeights);
    this.visible = Array.from(new Set(Array.from(body.geometry.index!.array)));
    this.matrices = body.skeleton.bones.map(() => new Matrix4());
    const hip = root.getObjectByName('Hip');
    if (!hip) throw new Error('Continuous Hip is missing');
    this.hip = hip;
    for (const segment of data.continuous.segments) {
      this.controls.push(nativeNode(root, data, segment.airPath));
      this.bases.push(nativeNode(root, data, segment.basePath));
      this.tips.push(nativeNode(root, data, segment.tipPath));
      this.offsets.push(nativeVector(segment.baseOffset));
      const direction = nativeVector(segment.direction).normalize();
      this.directions.push(direction);
      this.restRotations.push(new Quaternion().setFromUnitVectors(UP, direction));
    }
    this.sample(0, false);
  }

  clearGroundCorrection(): void {
    if (this.groundCorrection > 0) {
      this.moveWorldY(this.hip, -this.groundCorrection);
      for (const control of this.controls) this.moveWorldY(control, -this.groundCorrection);
    }
    this.groundCorrection = 0;
  }

  /** `airWeight` overrides the jump-phase envelope (authored opening performance). */
  sample(phase: number, airborne: boolean, airWeight?: number): void {
    this.root.updateWorldMatrix(true, true);
    this.rootInverse.copy(this.root.matrixWorld).invert();
    for (let i = 0; i < this.controls.length; i++) {
      const base = this.bases[i], tip = this.tips[i], control = this.controls[i];
      base.getWorldPosition(this.point); tip.getWorldPosition(this.tip);
      this.direction.copy(this.tip).sub(this.point);
      if (this.direction.lengthSq() < 1e-8) continue;
      this.direction.transformDirection(this.rootInverse);
      this.point.copy(this.offsets[i]); base.localToWorld(this.point);
      this.point.applyMatrix4(this.rootInverse);
      control.position.copy(this.point);
      this.rotation.setFromUnitVectors(this.directions[i], this.direction);
      control.quaternion.copy(this.rotation).multiply(this.restRotations[i]);
      control.scale.set(1, 1, 1);
    }
    const weight = airWeight !== undefined ? Math.min(1, Math.max(0, airWeight))
      : airborne ? smooth(phase / 0.1) * smooth((1 - phase) / 0.1) : 0;
    this.applyWeight(weight);
    this.root.updateWorldMatrix(true, true);
  }

  private applyWeight(weight: number): void {
    this.airWeight = weight;
    this.body.morphTargetInfluences![0] = weight;
    if (Math.abs(this.lastWeight - weight) < 1e-6) return;
    const data = this.data.continuous!;
    const indices = this.body.geometry.getAttribute('skinIndex');
    const weights = this.body.geometry.getAttribute('skinWeight');
    for (let vertex = 0; vertex < indices.count; vertex++) {
      const offset = vertex * 4;
      let count = 0;
      const add = (index: number, value: number) => {
        if (value <= 0) return;
        for (let i = 0; i < count; i++) if (this.workIndices[i] === index) { this.workWeights[i] += value; return; }
        this.workIndices[count] = index; this.workWeights[count] = value; count++;
      };
      for (let k = 0; k < 4; k++) add(data.baseIndices[offset + k], this.baseWeights[offset + k] * (1 - weight));
      for (let k = 0; k < 4; k++) add(data.airIndices[offset + k], this.airWeights[offset + k] * weight);
      for (let i = 0; i < count - 1; i++) for (let j = i + 1; j < count; j++) {
        if (this.workWeights[j] > this.workWeights[i] ||
          (Math.abs(this.workWeights[j] - this.workWeights[i]) < 1e-8 && this.workIndices[j] < this.workIndices[i])) {
          const w = this.workWeights[i]; this.workWeights[i] = this.workWeights[j]; this.workWeights[j] = w;
          const b = this.workIndices[i]; this.workIndices[i] = this.workIndices[j]; this.workIndices[j] = b;
        }
      }
      let total = 0;
      for (let i = 0; i < Math.min(4, count); i++) total += this.workWeights[i];
      for (let k = 0; k < 4; k++) {
        (indices.array as Uint16Array)[offset + k] = k < count && total > 1e-8 ? this.workIndices[k] : 0;
        (weights.array as Float32Array)[offset + k] = k < count && total > 1e-8 ? this.workWeights[k] / total : (k === 0 && total <= 1e-8 ? 1 : 0);
      }
    }
    indices.needsUpdate = true; weights.needsUpdate = true;
    this.lastWeight = weight;
  }

  private refreshMatrices(): void {
    this.root.updateWorldMatrix(true, true);
    for (let i = 0; i < this.matrices.length; i++) {
      this.matrices[i].multiplyMatrices(this.body.skeleton.bones[i].matrixWorld, this.body.skeleton.boneInverses[i]);
    }
  }

  /** World vertex sample before the shader's shared world bend. */
  vertexWorld(index: number, target: Vector3, update = true): Vector3 {
    if (update) this.refreshMatrices();
    const geometry = this.body.geometry;
    const position = geometry.getAttribute('position');
    const delta = geometry.morphAttributes.position![0];
    const ids = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    const x = position.getX(index) + delta.getX(index) * this.airWeight;
    const y = position.getY(index) + delta.getY(index) * this.airWeight;
    const z = position.getZ(index) + delta.getZ(index) * this.airWeight;
    target.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const bone = ids.array[index * 4 + k];
      const weight = weights.array[index * 4 + k];
      if (weight > 0) target.addScaledVector(this.point.set(x, y, z).applyMatrix4(this.matrices[bone]), weight);
    }
    return target;
  }

  private minimum(): number {
    this.refreshMatrices();
    let result = Infinity;
    for (const index of this.visible) result = Math.min(result, this.vertexWorld(index, this.tip, false).y);
    return result;
  }

  correctGround(planeY: number): void {
    const data = this.data.continuous!;
    this.minimumBefore = this.minimum();
    this.groundCorrection = Math.max(0, Math.min(data.maximumGroundCorrection, planeY + data.groundClearance - this.minimumBefore));
    if (this.groundCorrection > 0) {
      this.moveWorldY(this.hip, this.groundCorrection);
      for (const control of this.controls) this.moveWorldY(control, this.groundCorrection);
    }
    this.minimumAfter = this.groundCorrection > 0 ? this.minimum() : this.minimumBefore;
  }

  private moveWorldY(object: Object3D, offset: number): void {
    object.updateWorldMatrix(true, false);
    object.getWorldPosition(this.point); this.point.y += offset;
    if (object.parent) object.parent.worldToLocal(this.point);
    object.position.copy(this.point); object.updateWorldMatrix(false, true);
  }
}

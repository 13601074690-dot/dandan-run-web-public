import {
  BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion,
  SkinnedMesh, Vector3, type Object3D,
} from 'three';
import { nativeNode, type NativeCharacterData } from './native-character';
import { applyCurvedWorld } from './curved-world';

/** Transfers just the original V11 tongue surface. The old face stays hidden. */
export class NannanRunningTongue {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly driver: SkinnedMesh;
  private readonly driverHead: Object3D;
  private readonly mouth = new Group();
  private readonly indices: number[];
  private readonly proximal: number[];
  private readonly restAlignment: Quaternion;
  private readonly point = new Vector3();
  private readonly sourceOrigin = new Vector3();
  private readonly targetOrigin = new Vector3();
  private readonly delta = new Quaternion();
  private readonly inverse = new Quaternion();
  private readonly localFromWorld = new Matrix4();

  constructor(source: Group, reference: Group, private readonly presentation: Group,
    target: Group, private readonly head: Object3D, data: NativeCharacterData) {
    const tongue = data.tongue!;
    const expression = source.getObjectByName('NativeLookbackExpression0');
    if (!(expression instanceof SkinnedMesh)) throw new Error('氮氮跑动吐舌缺少原蒙皮');
    this.driver = expression;
    this.driverHead = nativeNode(source, data, tongue.headPath)!;
    this.restAlignment = head.getWorldQuaternion(new Quaternion()).invert()
      .multiply(presentation.parent!.getWorldQuaternion(new Quaternion()))
      .multiply(nativeNode(reference, data, tongue.headPath)!.getWorldQuaternion(new Quaternion()));
    this.mouth.name = 'NannanRunningMouthAnchor';
    this.mouth.position.copy(head.worldToLocal(target.localToWorld(new Vector3(0, 1.325, 0.268))));
    this.mouth.quaternion.copy(head.getWorldQuaternion(new Quaternion()).invert()
      .multiply(target.getWorldQuaternion(new Quaternion())));
    head.add(this.mouth);

    const geometry = expression.geometry;
    const boneIndices = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    const tongueBones = tongue.expression[0].bonePaths.map(path => tongue.tonguePaths.includes(path));
    const belongs = (vertex: number) => {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        if (tongueBones[boneIndices.getComponent(vertex, k)]) sum += weights.getComponent(vertex, k);
      }
      return sum > 0.5;
    };
    const sourceIndex = geometry.getIndex()!;
    const remap = new Map<number, number>();
    const triangles: number[] = [];
    for (let i = 0; i < sourceIndex.count; i += 3) {
      const triangle = [sourceIndex.getX(i), sourceIndex.getX(i + 1), sourceIndex.getX(i + 2)];
      if (!triangle.every(belongs)) continue;
      for (const vertex of triangle) {
        if (!remap.has(vertex)) remap.set(vertex, remap.size);
        triangles.push(remap.get(vertex)!);
      }
    }
    if (!triangles.length) throw new Error('氮氮 V11 舌面未找到');
    this.indices = [...remap.keys()];
    const bindSurface = reference.getObjectByName(expression.name) as SkinnedMesh;
    const bindRoot = nativeNode(reference, data, tongue.tonguePaths[0])!.getWorldPosition(new Vector3());
    this.proximal = this.indices.map(index => {
      const point = bindSurface.getVertexPosition(index, new Vector3()).applyMatrix4(bindSurface.matrixWorld);
      return { index, distance: point.distanceToSquared(bindRoot) };
    }).sort((a, b) => a.distance - b.distance).slice(0, 16).map(entry => entry.index);
    const surface = new BufferGeometry();
    surface.setIndex(triangles);
    surface.setAttribute('position', new BufferAttribute(new Float32Array(this.indices.length * 3), 3));
    for (const name of ['uv', 'color']) {
      const input = geometry.getAttribute(name);
      if (!input) continue;
      const values = this.indices.flatMap(i => Array.from({length: input.itemSize}, (_, k) => input.getComponent(i, k)));
      surface.setAttribute(name, new BufferAttribute(new Float32Array(values), input.itemSize));
    }
    const driverMaterial = (Array.isArray(expression.material) ? expression.material[0] : expression.material) as MeshStandardMaterial;
    const material = new MeshStandardMaterial({
      map: driverMaterial.map, color: driverMaterial.color, roughness: 0.8,
      vertexColors: surface.hasAttribute('color'), side: driverMaterial.side,
    });
    applyCurvedWorld(material);
    this.mesh = new Mesh(surface, material);
    this.mesh.name = 'NannanRunningTongue';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    presentation.add(this.mesh);
  }

  sync(): void {
    this.mesh.visible = this.driver.visible;
    if (!this.mesh.visible) return;
    this.sourceOrigin.set(0, 0, 0);
    for (const index of this.proximal) {
      this.driver.getVertexPosition(index, this.point).applyMatrix4(this.driver.matrixWorld);
      this.sourceOrigin.add(this.point);
    }
    this.sourceOrigin.multiplyScalar(1 / this.proximal.length);
    this.mouth.getWorldPosition(this.targetOrigin);
    this.delta.copy(this.head.getWorldQuaternion(this.delta)).multiply(this.restAlignment)
      .multiply(this.driverHead.getWorldQuaternion(this.inverse).invert());
    this.localFromWorld.copy(this.presentation.matrixWorld).invert();
    const vertices = this.mesh.geometry.getAttribute('position');
    for (const [index, sourceIndex] of this.indices.entries()) {
      this.driver.getVertexPosition(sourceIndex, this.point).applyMatrix4(this.driver.matrixWorld);
      this.point.sub(this.sourceOrigin).applyQuaternion(this.delta).multiplyScalar(0.82)
        .add(this.targetOrigin).applyMatrix4(this.localFromWorld);
      vertices.setXYZ(index, this.point.x, this.point.y, this.point.z);
    }
    vertices.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

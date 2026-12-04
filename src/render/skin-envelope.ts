import { Box3, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';

type Part = { mesh: Mesh; boxes: Box3[]; skinned: boolean };

/** Conservative bounds of the *posed* skin, including optional 12-weight GLTF
 * attributes. A weighted vertex lies in the convex hull of its joint images;
 * retaining every non-zero influence makes the union safe at any pose. */
export class SkinEnvelope {
  private readonly parts: Part[] = [];
  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();
  private readonly corner = new Vector3();

  constructor(root: Object3D) {
    root.updateWorldMatrix(true, true);
    root.traverse(object => {
      if (!(object instanceof Mesh) || (object.layers.mask & 1) === 0 || /shadow|描边|ink|outline/i.test(object.name)) return;
      for (let parent: Object3D | null = object; parent && parent !== root.parent; parent = parent.parent) {
        if (!parent.visible) return;
      }
      const geometry = object.geometry;
      if (!(object instanceof SkinnedMesh)) {
        geometry.computeBoundingBox();
        if (geometry.boundingBox) this.parts.push({ mesh: object, boxes: [geometry.boundingBox.clone()], skinned: false });
        return;
      }
      const boxes = object.skeleton.bones.map(() => new Box3());
      const positions = geometry.getAttribute('position');
      const morphs = geometry.morphAttributes.position ?? [];
      const joints = [geometry.getAttribute('skinIndex'), geometry.getAttribute('joints_1'), geometry.getAttribute('joints_2')];
      const weights = [geometry.getAttribute('skinWeight'), geometry.getAttribute('weights_1'), geometry.getAttribute('weights_2')];
      for (let vertex = 0; vertex < positions.count; vertex++) {
        this.point.fromBufferAttribute(positions, vertex);
        const low = this.point.clone(), high = this.point.clone();
        // VRM facial expressions can keep updating during the hold. Include
        // each morph's 0..1 range, so blink shapes cannot escape a rest box.
        for (const morph of morphs) for (let c = 0; c < 3; c++) {
          const delta = morph.getComponent(vertex, c) - (geometry.morphTargetsRelative ? 0 : this.point.getComponent(c));
          low.setComponent(c, low.getComponent(c) + Math.min(0, delta));
          high.setComponent(c, high.getComponent(c) + Math.max(0, delta));
        }
        for (let set = 0; set < joints.length; set++) {
          if (!joints[set] || !weights[set]) continue;
          for (let component = 0; component < 4; component++) {
            if (weights[set].getComponent(vertex, component) <= 0) continue;
            const joint = joints[set].getComponent(vertex, component);
            if (!morphs.length) {
              this.corner.copy(this.point).applyMatrix4(object.bindMatrix).applyMatrix4(object.skeleton.boneInverses[joint]);
              boxes[joint].expandByPoint(this.corner);
            } else for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) {
              this.corner.set(x ? high.x : low.x, y ? high.y : low.y, z ? high.z : low.z)
                .applyMatrix4(object.bindMatrix).applyMatrix4(object.skeleton.boneInverses[joint]);
              boxes[joint].expandByPoint(this.corner);
            }
          }
        }
      }
      this.parts.push({ mesh: object, boxes, skinned: true });
    });
  }

  bounds(target: Box3, worldToFrame?: Matrix4): Box3 {
    target.makeEmpty();
    for (const part of this.parts) {
      part.mesh.updateWorldMatrix(true, false);
      // Attached skins refresh bindMatrixInverse in this override, matching the renderer.
      part.mesh.updateMatrixWorld(true);
      for (let joint = 0; joint < part.boxes.length; joint++) {
        const box = part.boxes[joint];
        if (box.isEmpty()) continue;
        this.matrix.copy(part.mesh.matrixWorld);
        if (part.skinned) {
          const skin = part.mesh as SkinnedMesh;
          this.matrix.multiply(skin.bindMatrixInverse).multiply(skin.skeleton.bones[joint].matrixWorld);
        }
        if (worldToFrame) this.matrix.premultiply(worldToFrame);
        for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) {
          this.corner.set(x ? box.max.x : box.min.x, y ? box.max.y : box.min.y, z ? box.max.z : box.min.z).applyMatrix4(this.matrix);
          target.expandByPoint(this.corner);
        }
      }
    }
    return target;
  }
}

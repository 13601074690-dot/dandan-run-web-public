import {
  Box3, Camera, Material, Object3D, Quaternion, SkinnedMesh,
  Vector3, Vector4,
} from 'three';
import { luluPresentationHeads } from './lulu-presentation';
import { refinedFaceReference } from './nannan-refined-face';

interface PixelReference {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  flipY: boolean;
}

interface FaceReference {
  head: Object3D;
  bounds: Box3;
  nannan: boolean;
  refined?: boolean;
  face?: Object3D;
  /** Head-local unit vector from the head's centroid to the skin centroid (where the face looks). */
  forward: Vector3;
}

/**
 * `closeUp` (2026-11-01 opening shot 2 only): the visible VRM `head` is
 * measured before a hidden native `Head`, facing comes from the measured
 * face (the gameplay rigs' Head −Z is not the face direction) and faces
 * from ≈ 20 CSS px get the guard, so the comic cels keep the peeking
 * companions' photo faces readable.
 */
export interface FaceGuardOptions {
  closeUp?: boolean;
}

/** A conservative face-only print guard measured from the original mesh/UV. */
export class FaceReadability {
  private readonly references = new WeakMap<Object3D, FaceReference | null>();
  private readonly closeReferences = new WeakMap<Object3D, FaceReference | null>();
  private readonly pixelReferences = new WeakMap<object, PixelReference | null>();
  private readonly point = new Vector3();
  private readonly projected = new Vector3();
  private readonly viewPoint = new Vector3();
  private readonly headPosition = new Vector3();
  private readonly viewDirection = new Vector3();
  private readonly faceDirection = new Vector3();
  private readonly rotation = new Quaternion();

  project(root: Object3D, camera: Camera, cssHeight: number, guard: Vector4, depth: Vector4, options: FaceGuardOptions = {}): void {
    guard.set(0, 0, 0, 0);
    depth.set(0, 0, 0, 0);
    if (!root.visible) return;
    const closeUp = options.closeUp === true || luluPresentationHeads.has(root);
    // SkinnedMesh refreshes its attached bind inverse in updateMatrixWorld,
    // not Object3D.updateWorldMatrix. This also makes the first measurement
    // correct before the renderer has drawn a newly scaled menu model.
    root.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    camera.updateWorldMatrix(true, false);
    const cache = closeUp ? this.closeReferences : this.references;
    let reference = cache.get(root);
    if (reference && (this.headOf(root, closeUp) !== reference.head || reference.face?.visible === false)) reference = undefined;
    if (reference === undefined) {
      reference = this.measure(root, closeUp);
      cache.set(root, reference);
    }
    if (!reference) return;
    const { head, bounds, nannan } = reference;
    head.getWorldQuaternion(this.rotation);
    if (closeUp) {
      // Facing of the measured face itself, seen from its own centre.
      this.faceDirection.copy(reference.forward).applyQuaternion(this.rotation).normalize();
      bounds.getCenter(this.headPosition).applyMatrix4(head.matrixWorld);
    } else {
      head.getWorldPosition(this.headPosition);
      this.faceDirection.set(0, 0, -1).applyQuaternion(this.rotation).normalize();
    }
    camera.getWorldPosition(this.viewDirection).sub(this.headPosition).normalize();
    // Do not protect the back of the head or a face turned out of the shot.
    const facing = this.faceDirection.dot(this.viewDirection);
    if (facing <= (closeUp ? 0.05 : 0.10)) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let minDepth = Infinity, maxDepth = -Infinity;
    for (let corner = 0; corner < 8; corner += 1) {
      this.point.set(
        (corner & 1) === 0 ? bounds.min.x : bounds.max.x,
        (corner & 2) === 0 ? bounds.min.y : bounds.max.y,
        (corner & 4) === 0 ? bounds.min.z : bounds.max.z,
      ).applyMatrix4(head.matrixWorld);
      this.viewPoint.copy(this.point).applyMatrix4(camera.matrixWorldInverse);
      const distance = -this.viewPoint.z;
      if (distance <= 0.03) return;
      minDepth = Math.min(minDepth, distance);
      maxDepth = Math.max(maxDepth, distance);
      this.projected.copy(this.point).project(camera);
      minX = Math.min(minX, this.projected.x);
      maxX = Math.max(maxX, this.projected.x);
      minY = Math.min(minY, this.projected.y);
      maxY = Math.max(maxY, this.projected.y);
    }
    if (maxX < -1 || minX > 1 || maxY < -1 || minY > 1) return;
    const heightPixels = (maxY - minY) * 0.5 * cssHeight;
    // Distant runners keep the full print. Scale this guard with the actual
    // projected face extent, rather than a fixed circle on the screen.
    const sizeWeight = reference.refined ? Math.min(1, Math.max(0, (heightPixels - 4) / 8)) : closeUp
      ? Math.min(1, Math.max(0, (heightPixels - 18) / 50))
      : Math.min(1, Math.max(0, (heightPixels - 45) / 120));
    if (sizeWeight <= 0) return;
    guard.set(
      (minX + maxX) * 0.25 + 0.5,
      (minY + maxY) * 0.25 + 0.5,
      Math.max(0.002, (maxX - minX) * 0.25 * 1.02),
      Math.max(0.002, (maxY - minY) * 0.25 * 1.02),
    );
    const closeUpType = reference.refined ? 3 : nannan ? 2 : Number(closeUp);
    depth.set(minDepth - 0.04, maxDepth + 0.04, sizeWeight * Math.min(1, facing / (closeUp ? 0.25 : 0.35)), closeUpType);
  }

  /** `closeUp`: 特特's visible VRM `head` bone before the hidden native `Head`. */
  private headOf(root: Object3D, closeUp: boolean): Object3D | undefined {
    const luluHead = luluPresentationHeads.get(root);
    if (luluHead) return luluHead;
    if (closeUp) {
      let vrmHead: Object3D | undefined;
      root.traverse((object) => { if (!vrmHead && object.name === 'head' && (object as Object3D & { isBone?: boolean }).isBone) vrmHead = object; });
      if (vrmHead) return vrmHead;
    }
    return root.getObjectByName('Head');
  }

  private measure(root: Object3D, closeUp = false): FaceReference | null {
    const head = this.headOf(root, closeUp);
    if (!head) return null;
    const refined = refinedFaceReference(root, head);
    if (refined) return { head, ...refined, nannan: true, refined: true };
    const bounds = new Box3();
    const headSum = new Vector3();
    const skinSum = new Vector3();
    let headCount = 0;
    let count = 0;
    root.traverse(object => {
      if (!(object instanceof SkinnedMesh) || /ink-outline|ink-hull/i.test(object.name)) return;
      const joint = object.skeleton.bones.findIndex(bone => bone === head);
      if (joint < 0) return;
      const position = object.geometry.getAttribute('position');
      const uv = object.geometry.getAttribute('uv');
      const skinIndices = object.geometry.getAttribute('skinIndex');
      const skinWeights = object.geometry.getAttribute('skinWeight');
      if (!position || !uv || !skinIndices || !skinWeights) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const pixels = this.materialPixels(materials);
      if (!pixels) return;
      for (let vertex = 0; vertex < position.count; vertex += 1) {
        let influence = 0;
        for (let slot = 0; slot < 4; slot += 1) {
          if (skinIndices.getComponent(vertex, slot) === joint) influence += skinWeights.getComponent(vertex, slot);
        }
        if (influence < 0.60) continue;
        if (closeUp) {
          object.getVertexPosition(vertex, this.point);
          object.localToWorld(this.point);
          head.worldToLocal(this.point);
          headSum.add(this.point);
          headCount += 1;
        }
        const x = Math.min(pixels.width - 1, Math.max(0, Math.floor(uv.getX(vertex) * pixels.width)));
        const v = uv.getY(vertex);
        const y = Math.min(pixels.height - 1, Math.max(0, Math.floor((pixels.flipY ? 1 - v : v) * pixels.height)));
        const pixel = (y * pixels.width + x) * 4;
        const r = pixels.pixels[pixel], g = pixels.pixels[pixel + 1], b = pixels.pixels[pixel + 2];
        // Warm photographic skin; exclude blue/green suits and red fire-hair.
        if (!(r > 65 && g > 45 && b > 35 && r > b * 1.10 + 7 && r > g * 1.025 && r < g * 2.25)) continue;
        object.getVertexPosition(vertex, this.point);
        object.localToWorld(this.point);
        head.worldToLocal(this.point);
        bounds.expandByPoint(this.point);
        skinSum.add(this.point);
        count += 1;
      }
    });
    if (count < 24 || bounds.isEmpty()) return null;
    const forward = new Vector3(0, 0, -1);
    if (closeUp && headCount > count) {
      const toFace = skinSum.divideScalar(count).sub(headSum.divideScalar(headCount));
      if (toFace.lengthSq() > 1e-8) forward.copy(toFace.normalize());
    }
    const nannan = root.getObjectByName('NannanCharakuruPresentation')?.userData.nannanPresentation === true;
    return { head, bounds, forward, nannan };
  }

  private materialPixels(materials: Material[]): PixelReference | null {
    for (const material of materials) {
      const map = (material as Material & { map?: { image?: CanvasImageSource & { width: number; height: number }; flipY?: boolean } }).map;
      const image = map?.image;
      if (!image || image.width < 1 || image.height < 1) continue;
      const cached = this.pixelReferences.get(image);
      if (cached !== undefined) return cached ? { ...cached, flipY: map?.flipY ?? false } : null;
      let reference: PixelReference | null = null;
      try {
        const canvas = document.createElement('canvas');
        // Inspection proxy only: never rewrite or downscale the actual texture.
        const scale = Math.min(1, 256 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (context) {
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          reference = { width: canvas.width, height: canvas.height, pixels: context.getImageData(0, 0, canvas.width, canvas.height).data, flipY: map?.flipY ?? false };
        }
      } catch {
        // A missing readable source never weakens the print over other objects.
      }
      this.pixelReferences.set(image, reference);
      return reference;
    }
    return null;
  }
}

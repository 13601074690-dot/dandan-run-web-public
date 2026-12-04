import {
  BoxGeometry, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Scene, Vector2, Vector3,
  type Camera, type Object3D, type WebGLRenderer,
} from 'three';
import { TREASURE_BOX } from '../config/treasure-box';
import type { ObstacleEntity } from '../game/model';
import { applyCurvedWorld, curveUniforms } from './curved-world';

export interface TreasureVisibilityItem { entity: ObstacleEntity; group: Object3D; proxyLocal?: Matrix4 }
interface Probe { query: WebGLQuery | null; pending: boolean; requestedAt: number }

/** Async GPU depth tests use the scene that was actually rendered, including
 * curved floors, walls and other obstacles. No synchronous pixel readback. */
export class TreasureVisibility {
  private readonly probes = new Map<number, Probe>();
  private readonly scene = new Scene();
  private readonly material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: true, side: DoubleSide });
  private readonly proxy = new Mesh(new BoxGeometry(1.35, 0.34, 0.96), this.material);
  private readonly local = new Matrix4().makeRotationY(Math.PI + TREASURE_BOX.yawDegrees*Math.PI/180)
    .multiply(new Matrix4().makeTranslation(0, 0.25, 0));
  private readonly point = new Vector3();
  private readonly delta = new Vector3();
  private readonly viewport = new Vector2();

  constructor() {
    applyCurvedWorld(this.material);
    this.proxy.name = 'Invisible closed obstacle visibility probe';
    this.proxy.matrixAutoUpdate = false;
    this.proxy.frustumCulled = false;
    this.scene.add(this.proxy);
  }

  /** The caller keeps the current scene depth buffer bound and disables clear. */
  observe(renderer: WebGLRenderer, camera: Camera, items: TreasureVisibilityItem[], now: number): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const live = new Set(items.map(item => item.entity.id));
    for (const [id, probe] of this.probes) {
      if (live.has(id)) continue;
      if (probe.query) gl.deleteQuery(probe.query);
      this.probes.delete(id);
    }
    camera.updateMatrixWorld();
    for (const { entity, group, proxyLocal } of items) {
      const state = entity.treasure ?? entity.safe;
      if (!state || state.seen || state.startedAt !== null) continue;
      let probe = this.probes.get(entity.id);
      if (!probe) { probe = { query: null, pending: false, requestedAt: -Infinity }; this.probes.set(entity.id, probe); }
      if (probe.pending && probe.query) {
        if (!gl.getQueryParameter(probe.query, gl.QUERY_RESULT_AVAILABLE)) continue;
        const visible = gl.getQueryParameter(probe.query, gl.QUERY_RESULT) as boolean;
        probe.pending = false;
        if (visible) {
          state.seen = true; state.seenAt = now;
          gl.deleteQuery(probe.query); this.probes.delete(entity.id);
          continue;
        }
      }
      if (now - probe.requestedAt < TREASURE_BOX.visibilityCheckSeconds) continue;
      group.updateWorldMatrix(true, false);
      this.proxy.matrix.multiplyMatrices(group.matrixWorld, proxyLocal ?? this.local);
      if (!this.readable(renderer, camera)) continue;
      probe.query ??= gl.createQuery();
      if (!probe.query) continue;
      probe.requestedAt = now;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, probe.query);
      try { renderer.render(this.scene, camera); }
      finally { gl.endQuery(gl.ANY_SAMPLES_PASSED); }
      probe.pending = true;
    }
  }

  private readable(renderer: WebGLRenderer, camera: Camera): boolean {
    renderer.getSize(this.viewport);
    let x0=Infinity, y0=Infinity, x1=-Infinity, y1=-Infinity;
    for (let i=0; i<8; i++) {
      this.point.set(i&1 ? 0.675 : -0.675, i&2 ? 0.17 : -0.17, i&4 ? 0.48 : -0.48).applyMatrix4(this.proxy.matrix);
      const ahead = this.delta.subVectors(this.point, curveUniforms.origin.value).dot(curveUniforms.forward.value);
      const d = Math.max(0, ahead-curveUniforms.start.value);
      this.point.y -= d*d*curveUniforms.curvature.value;
      this.delta.copy(this.point).applyMatrix4(camera.matrixWorldInverse);
      if (this.delta.z >= -0.06) return false;
      this.point.project(camera);
      if (this.point.z < -1 || this.point.z > 1) return false;
      x0=Math.min(x0,this.point.x);x1=Math.max(x1,this.point.x);
      y0=Math.min(y0,this.point.y);y1=Math.max(y1,this.point.y);
    }
    if(x0>=1 || x1<=-1 || y0>=1 || y1<=-1)return false;
    const width=(Math.min(1,x1)-Math.max(-1,x0))*this.viewport.x*0.5;
    const height=(Math.min(1,y1)-Math.max(-1,y0))*this.viewport.y*0.5;
    return Math.min(width,height)>=TREASURE_BOX.minimumVisiblePixels;
  }

  clear(renderer: WebGLRenderer): void {
    const gl=renderer.getContext() as WebGL2RenderingContext;
    for(const probe of this.probes.values())if(probe.query)gl.deleteQuery(probe.query);
    this.probes.clear();
  }

  dispose(renderer: WebGLRenderer): void {
    this.clear(renderer);this.proxy.geometry.dispose();this.material.dispose();
  }
}

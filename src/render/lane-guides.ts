import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { ROUTE } from '../config/rules';
import type { RouteWorld } from '../game/route';
import { toThree } from './coords';
import { applyCurvedWorld } from './curved-world';

const SEGMENT_LENGTH = 3.0;
const SEGMENTS_BEHIND = 5;
const SEGMENTS_AHEAD = 34;
const TOTAL_SEGMENTS = SEGMENTS_BEHIND + SEGMENTS_AHEAD;
/** 避免覆盖开场大厅（distance < 12m）地面演出。 */
const MIN_GUIDE_DISTANCE = 12;

function createLaneRailTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // 宽度对应世界 6.8m（-3.4m ~ +3.4m）：
  // 中心在 x=256；分道线在 ±1.1m → ±(1.1/3.4)*256 ≈ ±82.8px (x=173, x=339)
  // 外沿工业边界在 ±3.28m → ±(3.28/3.4)*256 ≈ ±247px (x=9, x=503)
  const pxPerMeter = 512 / 6.8;
  const dividerOffset = 1.1 * pxPerMeter;
  const edgeOffset = 3.26 * pxPerMeter;

  // 两条主三跑道漫画虚线导流轨（黑墨外框 + 青白高反差内芯 + 前向极简导引箭头）
  for (const sign of [-1, 1]) {
    const x = 256 + sign * dividerOffset;
    // 虚线块（每 3m 段含两截修长实线，间隔干脆）
    for (const [y0, h] of [[18, 92], [146, 92]] as const) {
      ctx.fillStyle = 'rgba(17, 16, 24, 0.72)';
      ctx.fillRect(x - 6, y0 - 2, 12, h + 4);
      ctx.fillStyle = 'rgba(59, 232, 255, 0.78)';
      ctx.fillRect(x - 3, y0 + 1, 6, h - 2);
      ctx.fillStyle = 'rgba(255, 253, 246, 0.85)';
      ctx.fillRect(x - 1.2, y0 + 3, 2.4, h - 6);
    }
    // 虚线间隙中的小型前向导流箭头（指向跑道前方 -Y / +Z）
    ctx.save();
    ctx.translate(x, 128);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(8, 3);
    ctx.lineTo(4, 5);
    ctx.lineTo(0, -1);
    ctx.lineTo(-4, 5);
    ctx.lineTo(-8, 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(17, 16, 24, 0.65)';
    ctx.fill();
    ctx.restore();
  }

  // 跑道两侧极简三渲二工业边线（框定左右边道极限）
  for (const sign of [-1, 1]) {
    const x = 256 + sign * edgeOffset;
    ctx.fillStyle = 'rgba(17, 16, 24, 0.42)';
    ctx.fillRect(x - 3, 0, 6, 256);
    // 间隔工业刻度短标
    ctx.fillStyle = 'rgba(255, 228, 77, 0.62)';
    ctx.fillRect(x - 1.5, 24, 3, 44);
    ctx.fillRect(x - 1.5, 152, 3, 44);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

const UP = new Vector3(0, 1, 0);

/**
 * 随 RouteWorld 实时贴合直线/弯道/循环大厅的三跑道地面视觉引导线（CurvedWorld 兼容）。
 * 仅在跑局激活期间显示，绝不影响标题/大厅/选角/开场演出。
 */
export class LaneGuideSystem {
  private readonly root = new Group();
  private readonly segments: Mesh[] = [];
  private readonly geometry: PlaneGeometry;
  private readonly material: MeshBasicMaterial;

  constructor(private readonly scene: Scene) {
    this.root.name = 'run-lane-guides';
    // 每段宽 6.8m，长 3.0m，沿地面细分 3 段让 CurvedWorld 弯曲贴地零穿模
    this.geometry = new PlaneGeometry(6.8, SEGMENT_LENGTH, 1, 3);
    this.geometry.rotateX(-Math.PI / 2);

    this.material = new MeshBasicMaterial({
      map: createLaneRailTexture(),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
      opacity: 0.74,
    });
    applyCurvedWorld(this.material);

    for (let i = 0; i < TOTAL_SEGMENTS; i++) {
      const mesh = new Mesh(this.geometry, this.material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      mesh.visible = false;
      this.root.add(mesh);
      this.segments.push(mesh);
    }
    this.root.visible = false;
    this.scene.add(this.root);
  }

  update(route: RouteWorld, active: boolean): void {
    this.root.visible = active;
    if (!active) return;

    const baseIndex = Math.floor(route.distance / SEGMENT_LENGTH);
    for (let i = 0; i < TOTAL_SEGMENTS; i++) {
      const segIdx = baseIndex - SEGMENTS_BEHIND + i;
      const centerDist = (segIdx + 0.5) * SEGMENT_LENGTH;
      const mesh = this.segments[i];
      if (centerDist < MIN_GUIDE_DISTANCE) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const pos = route.position(centerDist);
      const heading = route.heading(centerDist);
      const threePos = toThree(pos);
      const threeHeading = toThree(heading);
      mesh.position.set(threePos.x, threePos.y + 0.018, threePos.z);
      mesh.rotation.set(0, Math.atan2(threeHeading.x, threeHeading.z), 0);
      mesh.scale.x = ROUTE.laneScale;
    }
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    void UP;
  }
}

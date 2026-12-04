import samples from '../config/treasure-box-colliders.json';
import { treasurePose } from '../config/treasure-box';
import type { ColliderBox } from './model';

export const treasurePlacementBoxes: readonly ColliderBox[] = samples.frames[0].map((_, index) => {
  const frames = samples.frames.map(frame => frame[index]);
  const x0 = Math.min(...frames.map(b => b.x - b.hx)) - 0.16;
  const y0 = Math.min(...frames.map(b => b.y - b.hy));
  const z0 = Math.min(...frames.map(b => b.z - b.hz)) - 0.10;
  const x1 = Math.max(...frames.map(b => b.x + b.hx)) + 0.16;
  const y1 = Math.max(...frames.map(b => b.y + b.hy)) + 0.13;
  const z1 = Math.max(...frames.map(b => b.z + b.hz)) + 0.10;
  return { x: (x0 + x1) * .5, y: (y0 + y1) * .5, z: (z0 + z1) * .5,
    hx: (x1 - x0) * .5, hy: (y1 - y0) * .5, hz: (z1 - z0) * .5 };
});

/** Union adjacent samples: the collision cannot lag the fast opening lid. */
export function treasureBoxes(elapsed: number): ColliderBox[] {
  const f = Math.min(samples.frames.length - 1, Math.max(0, treasurePose(elapsed).lidDegrees / samples.angleStep));
  const a = samples.frames[Math.floor(f)], b = samples.frames[Math.ceil(f)];
  return a.map((box, i) => {
    const other = b[i];
    const x0 = Math.min(box.x - box.hx, other.x - other.hx), x1 = Math.max(box.x + box.hx, other.x + other.hx);
    const y0 = Math.min(box.y - box.hy, other.y - other.hy), y1 = Math.max(box.y + box.hy, other.y + other.hy);
    const z0 = Math.min(box.z - box.hz, other.z - other.hz), z1 = Math.max(box.z + box.hz, other.z + other.hz);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2,
      hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, hz: (z1 - z0) / 2 };
  });
}

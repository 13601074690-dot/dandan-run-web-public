import { SAFE_LAYOUT, SAFE_OBSTACLES, type SafeQuality, type SafeVisual } from '../config/safe-obstacles';
import samples from '../config/safe-colliders.json';
import type { ColliderBox } from './model';

export interface SafeState {
  startedAt: number | null;
  seen?: boolean;
  seenAt?: number;
  opened?: boolean;
  quality?: SafeQuality;
  itemId?: string;
}

function union(boxes: readonly ColliderBox[]): ColliderBox {
  const x0 = Math.min(...boxes.map(box => box.x - box.hx));
  const x1 = Math.max(...boxes.map(box => box.x + box.hx));
  const y0 = Math.min(...boxes.map(box => box.y - box.hy));
  const y1 = Math.max(...boxes.map(box => box.y + box.hy));
  const z0 = Math.min(...boxes.map(box => box.z - box.hz));
  const z1 = Math.max(...boxes.map(box => box.z + box.hz));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2,
    hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, hz: (z1 - z0) / 2 };
}

function buildCollision(visual: SafeVisual) {
  const { scale, yaw } = SAFE_LAYOUT[visual];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const absCos = Math.abs(cos), absSin = Math.abs(sin);
  // Turn the GLB toward the runner and reflect the lateral axis to route space.
  // Enclose each rotated box so placement and live contact cover the full door sweep.
  const toRouteBox = (box: ColliderBox): ColliderBox => ({
    x: -(cos * box.x + sin * box.z) * scale,
    y: box.y * scale,
    z: (cos * box.z - sin * box.x) * scale,
    hx: (absCos * box.hx + absSin * box.hz) * scale,
    hy: box.hy * scale,
    hz: (absSin * box.hx + absCos * box.hz) * scale,
  });
  const cabinet = toRouteBox(samples[visual].cabinet);
  const door = samples[visual].door.map(toRouteBox);
  return { cabinet, door, placement: [cabinet, union(door)] };
}

const collision = { safeSmall: buildCollision('safeSmall'), safeLarge: buildCollision('safeLarge') };

export function safePlacementBoxes(visual: SafeVisual): readonly ColliderBox[] {
  return collision[visual].placement;
}

export function safeBoxes(visual: SafeVisual, elapsed: number, nextElapsed = elapsed): ColliderBox[] {
  const { cabinet, door } = collision[visual];
  const last = door.length - 1;
  const a = Math.min(last, Math.max(0, Math.floor(elapsed * SAFE_OBSTACLES.samplesPerSecond)));
  const b = Math.min(last, Math.max(0, Math.ceil(nextElapsed * SAFE_OBSTACLES.samplesPerSecond)));
  return [cabinet, a === b ? door[a] : union(door.slice(a, b + 1))];
}

import { HAZARDS, HAZARD_MODEL_RADIUS, hazardDomeRadius, hazardFlightHeight } from '../config/box-loot';
import { PLAYER } from '../config/rules';
import type { HazardEntity } from './box-loot';
import type { ColliderBox } from './model';
import { ALL_LANES, MAX_LAYOUT_SPEED, type EncounterSpan, type ObstacleSpace } from './obstacle-space';

function effectRadius(kind: HazardEntity['kind']): number {
  const spec = HAZARDS[kind];
  // The dome briefly overshoots while appearing.
  return spec.jumpable ? spec.radius : hazardDomeRadius(kind) * 1.20;
}

function impactHalfWidth(kind: HazardEntity['kind']): number {
  const spec = HAZARDS[kind];
  return spec.cover === 'pair' ? PLAYER.laneX[2] / 2 + .8 : spec.jumpable ? spec.radius : 1.05;
}

export function hazardSpan(hazard: HazardEntity): EncounterSpan {
  const spec = HAZARDS[hazard.kind];
  const radius = Math.max(HAZARD_MODEL_RADIUS[hazard.kind], effectRadius(hazard.kind));
  const jumpRoom = 2 * PLAYER.jumpSpeed / Math.abs(PLAYER.gravity) * MAX_LAYOUT_SPEED * .5 + 1;
  const before = hazard.kind === 'cannon' ? jumpRoom : spec.jumpable ? radius : Math.max(radius, MAX_LAYOUT_SPEED * .2);
  const after = hazard.kind === 'cannon' ? jumpRoom : radius;
  const halfWidth = impactHalfWidth(hazard.kind);
  let blockedLanes = hazard.cannonLane === undefined ? 0 : ALL_LANES & ~(1 << hazard.cannonLane);
  if (hazard.kind !== 'cannon') for (const [lane, x] of PLAYER.laneX.entries()) {
    if (Math.abs(x - hazard.x) <= halfWidth) blockedLanes |= 1 << lane;
  }
  return { start: hazard.distance - before - .25, end: hazard.distance + after + .25, blockedLanes };
}

/** Continuous horizontal slab test and the exact arc height range over its interval. */
function flightIntersects(hazard: HazardEntity, space: ObstacleSpace, box: ColliderBox): boolean {
  const radius = HAZARD_MODEL_RADIUS[hazard.kind] + .12;
  const clip = (from: number, to: number, center: number, half: number): [number, number] => {
    const delta = to - from;
    const min = center - half - radius;
    const max = center + half + radius;
    if (Math.abs(delta) < 1e-8) return from >= min && from <= max ? [0, 1] : [1, 0];
    const a = (min - from) / delta;
    const b = (max - from) / delta;
    return [Math.min(a, b), Math.max(a, b)];
  };
  const [x0, x1] = clip(hazard.fromX, hazard.x, space.x + box.x, box.hx);
  const [z0, z1] = clip(hazard.fromDistance, hazard.distance, space.distance - box.z, box.hz);
  const start = Math.max(0, x0, z0);
  const end = Math.min(1, x1, z1);
  if (end < start) return false;
  const vertex = Math.acos(.6 / (Math.PI * HAZARDS[hazard.kind].arc)) / Math.PI;
  const peak = Math.max(start, Math.min(end, vertex));
  const low = Math.min(hazardFlightHeight(hazard.kind, start), hazardFlightHeight(hazard.kind, end));
  const high = hazardFlightHeight(hazard.kind, peak);
  return low - radius <= box.y + box.hy && high + radius >= box.y - box.hy;
}

export function hazardIntersectsObstacle(hazard: HazardEntity, space: ObstacleSpace, source = false): boolean {
  const spec = HAZARDS[hazard.kind];
  const radius = effectRadius(hazard.kind) + .15;
  // The hit may resolve before the runner reaches the displayed circle.
  const lead = spec.jumpable ? (hazard.kind === 'cannon' ? 1.1 : .2) : MAX_LAYOUT_SPEED * .2;
  const halfWidth = impactHalfWidth(hazard.kind);
  return space.boxes.some(box => {
    const distance = space.distance - box.z;
    const x = space.x + box.x;
    const longitudinalGap = Math.max(0, Math.abs(hazard.distance - distance) - box.hz);
    const insideEffect = hazard.lanes.some(lane => {
      const lateralGap = Math.max(0, Math.abs(lane - x) - box.hx);
      return lateralGap ** 2 + longitudinalGap ** 2 <= radius ** 2
        || (lateralGap < halfWidth + .15 && distance + box.hz >= hazard.distance - lead
          && distance - box.hz <= hazard.distance + .2);
    });
    const insideLanding = Math.max(0, Math.abs(hazard.x - x) - box.hx) ** 2 + longitudinalGap ** 2
      <= (HAZARD_MODEL_RADIUS[hazard.kind] + .15) ** 2;
    return insideEffect || insideLanding || (!source && flightIntersects(hazard, space, box));
  });
}

import { BOX_LOOT } from '../config/box-loot';
import { GAME, PLAYER, SPAWNER } from '../config/rules';
import type { ColliderBox, ObstacleEntity } from './model';

export const MAX_LAYOUT_SPEED = GAME.maxSpeed * BOX_LOOT.roseSpeed;
export const ALL_LANES = 0b111;

export interface ObstacleSpace {
  x: number;
  distance: number;
  boxes: readonly ColliderBox[];
}

export interface EncounterSpan {
  start: number;
  end: number;
  blockedLanes: number;
}

export function obstacleSpace(obstacle: ObstacleEntity): ObstacleSpace {
  return { x: obstacle.x, distance: obstacle.distance, boxes: obstacle.placementBoxes ?? obstacle.boxes };
}

export function encounterSpan(space: ObstacleSpace): EncounterSpan {
  let start = Infinity;
  let end = -Infinity;
  let blockedLanes = 0;
  for (const box of space.boxes) {
    const distance = space.distance - box.z;
    start = Math.min(start, distance - box.hz - 0.4);
    end = Math.max(end, distance + box.hz + 0.4);
    if (box.y - box.hy >= PLAYER.normalHeight || box.y + box.hy <= 0) continue;
    for (const [lane, x] of PLAYER.laneX.entries()) {
      if (Math.abs(space.x + box.x - x) <= box.hx + 0.4) blockedLanes |= 1 << lane;
    }
  }
  return { start, end, blockedLanes };
}

export function laneRecoveryDistance(laneChange = PLAYER.laneChangeTime): number {
  return MAX_LAYOUT_SPEED * (SPAWNER.laneReactionSeconds + 2 * Math.max(0.12, laneChange));
}

/** Encounters without enough room for two lane changes must share a clear lane. */
export function leavesPassage(spans: readonly EncounterSpan[], recovery: number): boolean {
  let end = -Infinity;
  let blocked = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start - end >= recovery) blocked = 0;
    blocked |= span.blockedLanes;
    if (blocked === ALL_LANES) return false;
    end = Math.max(end, span.end);
  }
  return true;
}

export function spacesOverlap(a: ObstacleSpace, b: ObstacleSpace): boolean {
  return a.boxes.some(left => b.boxes.some(right =>
    Math.abs(a.x + left.x - b.x - right.x) < left.hx + right.hx + 0.15
    && Math.abs(left.y - right.y) < left.hy + right.hy + 0.15
    && Math.abs(a.distance - left.z - b.distance + right.z) < left.hz + right.hz + 0.3,
  ));
}

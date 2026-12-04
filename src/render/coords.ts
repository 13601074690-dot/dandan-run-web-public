import { Object3D, Vector3 } from 'three';
import { ROUTE } from '../config/rules';
import type { RouteWorld } from '../game/route';

const UP = new Vector3(0, 1, 0);

export function toThree(v: Vector3): Vector3 {
  return new Vector3(-v.x, v.y, v.z);
}

export function routeYaw(heading: Vector3): number {
  return Math.atan2(heading.x, -heading.z);
}

// Gameplay visuals are authored in Unity's local frame (x lateral, +z forward),
// then reflected together with the rest of the world at render time.
// Lane offsets must use the tangent at the object's own route distance: static
// views are placed once, while pre-spawning reaches across the hall's S-bend.
// Using the runner's current tangent there shifted post-hall rows off their
// collision lanes by more than a lane width.
export function placeOnRoute(
  object: Object3D,
  route: RouteWorld,
  lateral: number,
  distance: number,
  height = 0,
): void {
  const heading = route.heading(distance);
  const left = new Vector3().crossVectors(heading, UP);
  const position = route.position(distance).addScaledVector(left, lateral * ROUTE.laneScale);
  position.y += height * ROUTE.obstacleUniformScale;
  object.position.copy(toThree(position));
  const threeHeading = toThree(heading);
  object.rotation.set(0, Math.atan2(threeHeading.x, threeHeading.z), 0);
}

export function shortestAngle(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

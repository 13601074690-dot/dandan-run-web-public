import { Quaternion, Vector3 } from 'three';

const throwCandidate = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('throwCandidate') : null;
/** The user's fast80-web.mp4 is the approved default, not a hidden preview. */
export const APPROVED_FAST80_THROW = throwCandidate == null || throwCandidate === 'fast80';
export const REFERENCE_THROW_BIND = APPROVED_FAST80_THROW || throwCandidate === '1' || throwCandidate === '2';
export const REFERENCE_THROW_PREVIEW = throwCandidate === 'legacy' || REFERENCE_THROW_BIND;
const AUTHORED_THROW_CYCLE_SECONDS = REFERENCE_THROW_PREVIEW ? 56 / 120 : 0.9;

/** User's 2026-10-27 lobby-only revision. Selection and gameplay keep their own settings. */
export const LOBBY_WHEEL = {
  cameraLeft: 0.45,
  cameraDown: 0.18,
  yawRightDegrees: 3.5,
  pitchUpDegrees: 3,
  bodyRightDegrees: REFERENCE_THROW_PREVIEW ? 90 : 45,
  bodyYawDegrees: APPROVED_FAST80_THROW ? -96.932 : -121.932,
  authoredCycleSeconds: AUTHORED_THROW_CYCLE_SECONDS,
  cycleSeconds: AUTHORED_THROW_CYCLE_SECONDS / 1.5,
  releasePhase: REFERENCE_THROW_PREVIEW ? 0.36 : 2 / 3,
  reacquirePhase: 0.86,
  flightSeconds: 0.82,
  gravity: 28,
} as const;

export function adjustLobbyCamera(position: Vector3, look: Vector3, rotation: Quaternion): void {
  const distance = position.distanceTo(look);
  position.addScaledVector(new Vector3(1, 0, 0).applyQuaternion(rotation), -LOBBY_WHEEL.cameraLeft);
  position.addScaledVector(new Vector3(0, 1, 0).applyQuaternion(rotation), -LOBBY_WHEEL.cameraDown);
  rotation.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -LOBBY_WHEEL.yawRightDegrees * Math.PI / 180));
  rotation.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), LOBBY_WHEEL.pitchUpDegrees * Math.PI / 180));
  look.copy(position).addScaledVector(new Vector3(0, 0, -1).applyQuaternion(rotation), distance);
}

export function lobbyThrowPhase(time: number, offset: number): number {
  return ((time / LOBBY_WHEEL.cycleSeconds + offset) % 1 + 1) % 1;
}

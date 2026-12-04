import raw from './unity-rules.json';

type Vec3 = [number, number, number];

export interface GameManagerRules {
  baseSpeed: number;
  maxSpeed: number;
  speedIncreasePerStep: number;
  speedIncreaseInterval: number;
  pointsPerMeter: number;
  pointsPerCoin: number;
}

export interface RouteRules {
  openingPath: Vec3[];
  leftHallPath: Vec3[];
  rightHallPath: Vec3[];
  minimumCorridorDistance: number;
  maximumCorridorDistance: number;
  moduleLength: number;
  visibleAhead: number;
  contentPrepareAhead: number;
  turnControlBuffer: number;
  nativeTransitionLength: number;
  exitReactionSeconds: number;
  retainedBehind: number;
  curvature: number;
  straightNearDistance: number;
  chaserGap: number;
  laneScale: number;
  obstacleWidthScale: number;
  obstacleUniformScale: number;
  openingCorridorSide: number;
  useLegacyStraightCorridors: boolean;
  hallUniformScale: number;
  openingHallUniformScale: number;
  matchedLoopHallWidth: boolean;
  leftCorridorTail: number;
  rightCorridorTail: number;
  leftEntryHead: number;
  rightEntryHead: number;
  leftEntryGateDistance: number;
  rightEntryGateDistance: number;
}

export interface PlayerRules {
  laneX: number[];
  animationBaseSpeed: number;
  laneChangeTime: number;
  laneInputBufferTime: number;
  jumpInputBufferTime: number;
  jumpSpeed: number;
  gravity: number;
  doubleJumpMultiplier: number;
  maxJumpHeight: number;
  fastFallSpeed: number;
  swipeThreshold: number;
  slideDuration: number;
  minimumRollDistance: number;
  standLookAheadTime: number;
  downTransitionDuration: number;
  diveDuration: number;
  proneSlideDistance: number;
  recoveryRollDuration: number;
  curlDuration: number;
  standUpDuration: number;
  standClearanceRadius: number;
  normalHeight: number;
  slideHeight: number;
}

export interface CameraRules {
  offset: Vec3;
  runLookHeight: number;
  runFieldOfView: number;
  lateralFollowWeight: number;
  laneCameraResponse: number;
  turnResponse: number;
  smooth: number;
  jumpFollowWeight: number;
  slideFollowDrop: number;
  landingFollowDip: number;
  hallOffset: Vec3;
  hallLookHeight: number;
  hallLookAhead: number;
  hallFieldOfView: number;
  keepRunViewInHall: boolean;
}

export interface SpawnerRules {
  rackSize: Vec3;
  rackUnlockDistance: number;
  maxRackChance: number;
  fullCollisionSize: Vec3;
  dodgeCollisionSize: Vec3;
  coffeeDodgeCollisionSize: Vec3;
  dodgeUnlockDistance: number;
  maxDodgeChance: number;
  firstObstacleDistance: number;
  difficultyRampSeconds: number;
  laneReactionSeconds: number;
  reservedRowDepth: number;
  rowSafetyMargin: number;
  earlyRowGapMin: number;
  earlyRowGapMax: number;
  lateRowGapMin: number;
  lateRowGapMax: number;
  highUnlockDistance: number;
  fullUnlockDistance: number;
  maxDoubleObstacleChance: number;
  maxFullChance: number;
  minFullChance: number;
  maxFullGapDistance: number;
  obstacleLifetime: number;
  spawnAhead: number;
  earlyCoinColumnChance: number;
  lateCoinColumnChance: number;
  coinSpacing: number;
  coinHeight: number;
  coinGroupCount: Vec3 | { x: number; y: number };
  coinObstacleClearance: number;
  coinReactionSeconds: number;
  coinPhaseStep: number;
  coinDiameter: number;
  collapsingCrateChance: number;
  sideCollapseChance: number;
  collapseJumpOnlyChance: number;
  staircaseCoinChance: number;
  jumpArcChance: number;
  rowStagger: number;
  coinThicknessMultiplier: number;
  collapseCoinRevealInterval: number;
  recentTypeWindow: number;
  earlyMixedChance: number;
  maximumCombinationChance: number;
  combinationUnlockDifficulty: number;
}

export interface MenuRules {
  menuActorScale: number;
  menuDisplayScaleMultiplier: number;
  actorSpacing: number;
  luluDepthOffset: number;
  teteDepthOffset: number;
  selectionDuration: number;
  blackoutDuration: number;
  overviewDuration: number;
  lobbyDistance: number;
  lobbyHeight: number;
  lobbyLateralOffset: number;
  lobbyFov: number;
  closeDistance: number;
  selectionLateralOffset: number;
  overviewCamera: Vec3;
  overviewFocus: Vec3;
  propFlightDuration: number;
  propGravity: number;
}

export interface OpeningRules {
  duration: number;
  startPoint: Vec3;
  farCameraOffset: Vec3;
  sideCameraOffset: Vec3;
  dollyFraction: number;
  startledDuration: number;
  scaredDuration: number;
  useAuthoredOpening: boolean;
  cartoonBurstSpeed: number;
  wheelDuration: number;
  launchDuration: number;
  fleeDuration: number;
  accelerationDuration: number;
  openingSpeedMultiplier: number;
  menuCameraDistance: number;
  menuCameraHeight: number;
  menuCameraFieldOfView: number;
  cameraFollowStartDistance: number;
  cameraFollowBlendDistance: number;
  cameraLobbyBackLimit: number;
  cornerCameraDistance: number;
  cornerCameraHeight: number;
  gameplayCameraBlendDistance: number;
  pushDuration: number;
  closeHoldDuration: number;
}

export interface OpeningCameraRules {
  windowRouteDistance: number;
  windowDistance: number;
  windowHeight: number;
  appearanceHold: number;
  approachDuration: number;
  approachScreenThreshold: number;
  approachEaseIn: [number, number];
  approachEaseOut: [number, number];
  pullbackDuration: number;
  closeDistance: number;
  reactionDistance: number;
  windowFieldOfView: number;
}

function fields<T>(name: string): T {
  const objects = raw.objects as unknown as Record<string, { fields: unknown }>;
  return objects[name].fields as T;
}

export const GAME = fields<GameManagerRules>('GameManager');
export const ROUTE = fields<RouteRules>('PresidentRouteWorld');
export const PLAYER = fields<PlayerRules>('PlayerController');
export const CAMERA = fields<CameraRules>('CameraFollow');
export const SPAWNER = fields<SpawnerRules>('ObstacleSpawner');
export const MENU = fields<MenuRules>('MainMenuPresentation');
export const OPENING = fields<OpeningRules>('OpeningSequence');
export const OPENING_CAMERA = fields<OpeningCameraRules>('OpeningCameraSequence');

// The exporter could not expand Unity's Vector2Int; it is authored as (8, 11).
const rawCoinGroup = SPAWNER.coinGroupCount as unknown;
export const COIN_GROUP_COUNT: { x: number; y: number } =
  rawCoinGroup && typeof rawCoinGroup === 'object' && 'x' in (rawCoinGroup as object)
    ? (rawCoinGroup as { x: number; y: number })
    : { x: 8, y: 11 };

export const SOURCE_SCENE = raw.sourceScene as string;

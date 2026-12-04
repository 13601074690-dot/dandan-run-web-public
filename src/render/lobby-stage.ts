import {
  CanvasTexture,
  Euler,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  Sprite,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type Texture,
} from 'three';
import { CHARACTERS, characterIndexById, type CharacterDefinition } from '../config/characters';
import { NATIVE_MENU, MENU_SELECTION, MENU_THROW_STATE } from '../config/menu';
import { CHARACTER_ELEMENT, ELEMENT_PALETTES, PROP_STYLE, type PropElement } from '../config/lobby-fx';
import { shortestAngle } from './coords';
import { RunnerVisual } from './runner-visual';
import { MenuHeadLook } from './menu-head-look';
import { MenuWheelThrow } from './menu-wheel-throw';
import { APPROVED_FAST80_THROW, LOBBY_WHEEL, REFERENCE_THROW_BIND, REFERENCE_THROW_PREVIEW, lobbyThrowPhase } from '../config/lobby-wheel';
import { SelectBackdrop } from './select-backdrop';
import { createGlowTexture } from './comic-fx-textures';
import { LobbyImpactFx } from './lobby-impact-fx';
import { LobbyPropParticles } from './lobby-prop-particles';
import { createShellProp, createThrowableProp } from './prop-models';
import { TrailRibbon, createHalo } from './prop-glow';
import { LobbyLauncher, LOBBY_SHELL_GRAVITY, LOBBY_SHELL_SECONDS, LOBBY_SHELL_SLOTS } from './lobby-launcher';

const UP = new Vector3(0, 1, 0);
const DISPLAY_HEIGHT = NATIVE_MENU.actorScale;
const INK = '#0c0e13';

/**
 * Native wall signage zones measured from `NativeHallMobile` in the exported
 * hall GLB. The four flat quads there (`NativeHallMobile_11/13/14/15`, all
 * materials named "* Reference color calibration") are pipeline calibration
 * swatches: the shipped runtime draws the *artwork* through a decal shader
 * whose texture did not survive the export, so the Web redraws the art on the
 * exact zones, tinted with the swatch colors read from the GLB (blue
 * #24799e diamond, amber #c88621 chevrons, ink #292c2e wordmark). The zones
 * are also where `output/approved-integration/unity-approved-reference.png`
 * shows the marks. The swatch quads themselves are hidden in `halls.ts`.
 */
const DECAL_MIN_Z = -2.95;
const DECAL_MAX_Z = 1.65;
const DECAL_MIN_Y = 0.72;
const DECAL_MAX_Y = 3.82;
/** Native wall-mark tints (linear factors read back from the swatch quads). */
const SIGN_BLUE = 'rgba(36, 121, 158, 0.84)';
const SIGN_AMBER = 'rgba(200, 134, 33, 0.95)';
const SIGN_INK = 'rgba(41, 44, 46, 0.92)';
const THROW_TILT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI * 0.5);

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintSplat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  rng: () => number,
  dots: boolean,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  const points = 28;
  for (let i = 0; i < points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    const spike = i % 3 === 0 ? 1.06 + rng() * 0.26 : 0.93 + rng() * 0.1;
    const px = x + Math.cos(angle) * radius * spike;
    const py = y + Math.sin(angle) * radius * spike * (0.8 + rng() * 0.25);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = Math.max(3, radius * 0.045);
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Satellite droplets.
  for (let i = 0; i < 7; i += 1) {
    const angle = rng() * Math.PI * 2;
    const distance = radius * (1.15 + rng() * 0.75);
    const drop = radius * (0.035 + rng() * 0.08);
    ctx.beginPath();
    ctx.arc(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, drop, 0, Math.PI * 2);
    ctx.fill();
  }

  if (dots) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.82, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(12, 14, 19, 0.30)';
    for (let gy = -radius; gy <= radius; gy += radius * 0.16) {
      for (let gx = -radius; gx <= radius; gx += radius * 0.16) {
        ctx.beginPath();
        ctx.arc(x + gx, y + gy, Math.max(1.2, radius * 0.018), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * The native wall dressing, redrawn as a transparent decal over the exact
 * zones the exported calibration swatches occupy in `NativeHallMobile`:
 * blue double-diamond emblem, ink BUOYANCY LAB wordmark and the amber
 * triple chevrons, traced from `unity-approved-reference.png`. Canvas Z/X
 * mapping: canvasX = (z + 2.95) / 4.6 * W, canvasY = (3.82 - y) / 3.1 * H.
 */
function createNativeWallDecal(): CanvasTexture {
  const width = 1180;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.clearRect(0, 0, width, height);

  // --- Diamond emblem, swatch zone z -1.82..0.38, y 1.52..3.74. ---
  const cx = 572;
  const cy = 307;
  const half = 260;
  const diamond = (size: number, stroke: number, alpha: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - size);
    ctx.lineTo(cx + size, cy);
    ctx.lineTo(cx, cy + size);
    ctx.lineTo(cx - size, cy);
    ctx.closePath();
    ctx.strokeStyle = `rgba(36, 121, 158, ${alpha})`;
    ctx.lineWidth = stroke;
    ctx.lineJoin = 'miter';
    ctx.stroke();
  };
  ctx.save();
  ctx.fillStyle = 'rgba(36, 121, 158, 0.10)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx + half, cy);
  ctx.lineTo(cx, cy + half);
  ctx.lineTo(cx - half, cy);
  ctx.closePath();
  ctx.fill();
  diamond(half, 15, 0.84);
  diamond(half - 34, 7, 0.66);
  // Wavy water lines across the middle, like the source emblem.
  ctx.strokeStyle = SIGN_BLUE;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  for (let line = 0; line < 3; line += 1) {
    const baseY = cy - 34 + line * 36;
    ctx.beginPath();
    for (let x = -190; x <= 190; x += 10) {
      const y = baseY + Math.sin((x / 190) * Math.PI * 2.4 + line * 0.9) * 13;
      if (x === -190) ctx.moveTo(cx + x, y);
      else ctx.lineTo(cx + x, y);
    }
    ctx.stroke();
  }
  // Top and bottom triangle marks.
  ctx.fillStyle = SIGN_BLUE;
  ctx.beginPath();
  ctx.moveTo(cx - 84, cy - 142);
  ctx.lineTo(cx + 84, cy - 142);
  ctx.lineTo(cx, cy - 62);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 84, cy + 142);
  ctx.lineTo(cx + 84, cy + 142);
  ctx.lineTo(cx, cy + 62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // --- BUOYANCY LAB wordmark, swatch zone z -2.88..0.91, y 0.82..1.09. ---
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '14px';
  ctx.font = '400 86px "Bagel Fat One", "Arial Black", Impact, sans-serif';
  ctx.fillStyle = SIGN_INK;
  ctx.fillText('BUOYANCY LAB', 500, 764);
  ctx.restore();

  // --- Amber chevrons, swatch zone z 0.85..1.54, y 0.8..1.11. ---
  ctx.save();
  ctx.strokeStyle = SIGN_AMBER;
  ctx.lineWidth = 17;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  for (let i = 0; i < 3; i += 1) {
    const x = 1000 + i * 56;
    ctx.beginPath();
    ctx.moveTo(x, 706);
    ctx.lineTo(x + 38, 739);
    ctx.lineTo(x, 772);
    ctx.stroke();
  }
  ctx.restore();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createSplatTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.clearRect(0, 0, size, size);
  const rng = mulberry32(0x9e3779b9);
  paintSplat(ctx, size * 0.5, size * 0.5, size * 0.29, '#ffffff', rng, true);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

interface LobbyProjectile {
  prop: Group;
  /** Element-coloured halo riding on the prop (camera-facing, additive). */
  halo: Sprite;
  aura: Sprite;
  shell: boolean;
  shellGravity?: number;
  /** Comet tail sampled from the analytic flight (v0.15, replaces 3 ghost discs). */
  trail: TrailRibbon;
  samples: Vector3[];
  active: boolean;
  age: number;
  nextParticleAt: number;
  launch: Vector3;
  target: Vector3;
  velocity: Vector3;
  baseQuaternion: Quaternion;
  spin: Vector3;
}

interface LobbyActor {
  definition: CharacterDefinition;
  rig: RunnerVisual;
  gaze: MenuHeadLook;
  home: Vector3;
  yaw: number;
  /** Camera direction angle from home at the authored lobby camera. */
  cameraHomeAngle: number;
  phase: number;
  /** Held can snapped to the hand outside the release window. */
  heldProp: Group;
  heldHalo: Sprite;
  heldAura: Sprite;
  nextHeldParticleAt: number;
  /** 氮氮 ice, 鲁鲁 fire, 特特 a plain blast (config/lobby-fx). */
  element: PropElement;
  /** Native projectile pool (MainMenuPresentation.BuildProjectiles). */
  projectiles: LobbyProjectile[];
  shotIndex: number;
  currentCycle: number;
  selected: boolean;
  wheel: MenuWheelThrow;
  launcher: LobbyLauncher | null;
  throwPause: number;
}

export class LobbyStage {
  readonly group = new Group();
  readonly actors: LobbyActor[] = [];
  /**
   * The whole cast lives under one child group: rigs, held cans and every
   * projectile/trail. The attract title page removes this group so no person
   * is visible behind the frosted glass, while the wall dressing (decal,
   * splats, impact marks) stays in the hall as an empty set.
   */
  private readonly roster = new Group();
  private readonly scene: Scene;
  private readonly raycaster = new Raycaster();
  private readonly wallDecal: Mesh;
  private readonly splatTexture: CanvasTexture;
  private readonly splats: Mesh[] = [];
  private readonly selectBackdrop: SelectBackdrop;
  private selectedIndex: number | null = null;
  private reducedMotion = false;
  private elapsed = 0;
  private decorResolved = false;
  private wallX = 27.62;
  private splatIndex = 0;
  private readonly lastCamera = new Vector3(
    NATIVE_MENU.cameraPosition.x, NATIVE_MENU.cameraPosition.y, NATIVE_MENU.cameraPosition.z,
  );
  private readonly headScratch = new Vector3();
  private readonly corridorLookTarget = new Vector3(
    NATIVE_MENU.throwTarget.x, NATIVE_MENU.throwTarget.y, NATIVE_MENU.throwTarget.z,
  );
  private readonly splatLife = new Array<number>(18).fill(0);
  /** Glass-corridor feedback staged at the passage mouth (v0.15). */
  readonly impactFx = new LobbyImpactFx();
  private readonly propParticles = new LobbyPropParticles();
  private readonly particleOrigin = new Vector3();
  private readonly particleDirection = new Vector3();
  private nextFrostAt = 0;
  private readonly glowTexture = createGlowTexture();
  private readonly spinEuler = new Euler();
  private readonly spinQuaternion = new Quaternion();
  private readonly anchorRotation = new Quaternion();

  constructor(scene: Scene) {
    this.scene = scene;
    this.group.name = 'native-lobby-stage';
    this.group.visible = false;
    this.roster.name = 'native-lobby-roster';
    this.group.add(this.roster);
    this.roster.add(this.propParticles.group);

    for (let i = 0; i < NATIVE_MENU.actors.length; i += 1) {
      const placement = NATIVE_MENU.actors[i];
      const definition = CHARACTERS[characterIndexById(placement.id)];
      const rig = new RunnerVisual(definition.id, DISPLAY_HEIGHT, 'menu');
      rig.group.position.set(placement.position.x, placement.position.y, placement.position.z);
      // 2026-10-27: flip only the throwing body. The selected pose has an
      // independent face-to-camera solution and must not inherit this flip.
      const homeYaw = REFERENCE_THROW_BIND
        ? LOBBY_WHEEL.bodyYawDegrees * Math.PI / 180
        : -(placement.yawDeg * Math.PI) / 180 - Math.PI / 2 - LOBBY_WHEEL.bodyRightDegrees * Math.PI / 180;
      rig.group.rotation.y = homeYaw;
      rig.group.scale.setScalar(1);
      rig.setOutlineWidth(0.020);
      this.roster.add(rig.group);

      const element = CHARACTER_ELEMENT[definition.id] ?? 'blast';
      const glow = ELEMENT_PALETTES[element].glow;
      const held = this.createProp(definition);
      this.roster.add(held.prop);
      const launcher = LobbyLauncher.create(definition.id, rig.group, this.corridorLookTarget, this.glowTexture, glow);
      if (launcher) this.roster.add(launcher.group);

      // Keep separate pools so a burst can have several shells in flight
      // while the last hand-thrown prop from this actor is still landing.
      const projectiles: LobbyProjectile[] = [];
      const throwSlots = 6;
      for (let slot = 0; slot < throwSlots + (launcher ? LOBBY_SHELL_SLOTS : 0); slot += 1) {
        const shell = slot >= throwSlots;
        const { prop, halo, aura } = this.createProp(definition, shell);
        this.roster.add(prop);
        const trail = new TrailRibbon(PROP_STYLE.trailPoints, glow);
        this.roster.add(trail.mesh);
        projectiles.push({
          prop,
          halo,
          aura,
          shell,
          trail,
          samples: Array.from({ length: PROP_STYLE.trailPoints }, () => new Vector3()),
          active: false,
          age: 0,
          nextParticleAt: 0,
          launch: new Vector3(),
          target: new Vector3(),
          velocity: new Vector3(),
          baseQuaternion: new Quaternion(),
          spin: new Vector3(),
        });
      }

      const actor: LobbyActor = {
        definition,
        rig,
        gaze: new MenuHeadLook(rig.group, (Date.now() ^ Math.imul(i + 1, 7919)) >>> 0),
        wheel: new MenuWheelThrow(rig.group, definition.id),
        home: new Vector3(placement.position.x, placement.position.y, placement.position.z),
        yaw: homeYaw,
        cameraHomeAngle: Math.atan2(
          NATIVE_MENU.cameraPosition.x - placement.position.x,
          NATIVE_MENU.cameraPosition.z - placement.position.z,
        ),
        phase: placement.phase,
        heldProp: held.prop,
        heldHalo: held.halo,
        heldAura: held.aura,
        nextHeldParticleAt: 0,
        element,
        projectiles,
        shotIndex: -1,
        currentCycle: 0,
        selected: false,
        launcher,
        throwPause: 0,
      };
      this.actors.push(actor);
      rig.poseThrowLoop(0, actor.phase, 0, lobbyThrowPhase(0, actor.phase));
      actor.wheel.sample(lobbyThrowPhase(0, actor.phase));
      this.placeHeldProp(actor);
    }

    // Native wall dressing: transparent decal pinned onto the wall plane by
    // raycast in resolveDecor, covering both native signage zones.
    this.wallDecal = new Mesh(
      new PlaneGeometry(DECAL_MAX_Z - DECAL_MIN_Z, DECAL_MAX_Y - DECAL_MIN_Y),
      new MeshBasicMaterial({
        map: createNativeWallDecal(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.wallDecal.name = 'native-wall-signage';
    this.wallDecal.rotation.y = -Math.PI / 2;
    this.wallDecal.position.set(
      this.wallX - 0.02,
      (DECAL_MIN_Y + DECAL_MAX_Y) * 0.5,
      (DECAL_MIN_Z + DECAL_MAX_Z) * 0.5,
    );
    this.group.add(this.wallDecal);

    this.splatTexture = createSplatTexture();
    for (let i = 0; i < this.splatLife.length; i += 1) {
      const splat = new Mesh(
        new PlaneGeometry(0.62, 0.62),
        new MeshBasicMaterial({
          map: this.splatTexture,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      // Native hits land on the walkway floor at the authored ThrowTarget, so
      // the paint marks are floor-facing ground decals.
      splat.rotation.x = -Math.PI / 2;
      splat.visible = false;
      splat.position.set(
        NATIVE_MENU.throwTarget.x,
        NATIVE_MENU.throwTarget.y + 0.012,
        NATIVE_MENU.throwTarget.z,
      );
      this.group.add(splat);
      this.splats.push(splat);
    }

    // v0.15: the old "咚!/啪!" sprites sat on ThrowTarget, which is outside
    // every lobby lens. The corridor feedback now spills out of the passage
    // mouth instead (lobby-impact-fx.ts).
    this.group.add(this.impactFx.group);

    this.selectBackdrop = new SelectBackdrop(scene);
    scene.add(this.group);
  }

  get selectedActor(): LobbyActor | null {
    if (this.selectedIndex == null) return null;
    return this.actors[this.selectedIndex] ?? null;
  }

  get poseFrozen(): boolean {
    return this.selectedActor?.rig.isPoseFrozen ?? false;
  }

  get selectedName(): string {
    return this.selectedActor?.definition.name ?? '';
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.impactFx.setReducedMotion(reduced);
    if (reduced && this.selectedActor) {
      this.selectedActor.rig.beginSelectedPose(true);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
    this.selectBackdrop.reset();
    this.impactFx.clear();
    this.propParticles.clear();
    this.nextFrostAt = 0;
    if (visible) this.elapsed = 0;
    for (const [index, actor] of this.actors.entries()) {
      actor.launcher?.reset(visible ? this.firstDrawTime(index) : Infinity);
      if (visible) {
        actor.nextHeldParticleAt = 0;
        actor.throwPause = 0;
        actor.shotIndex = Math.floor(this.elapsed / LOBBY_WHEEL.cycleSeconds + actor.phase - LOBBY_WHEEL.releasePhase);
        actor.gaze.reset(0);
      }
      actor.heldProp.visible = false;
      for (const projectile of actor.projectiles) this.retireProjectile(projectile);
    }
  }

  get actorsVisible(): boolean {
    return this.roster.visible;
  }

  /** Empty the attract set without unloading the staging state. */
  setActorsVisible(visible: boolean): void {
    this.roster.visible = visible;
    if (!visible) {
      this.impactFx.clear();
      this.propParticles.clear();
      for (const actor of this.actors) actor.launcher?.reset();
    }
  }

  setSelected(index: number | null, smooth = false): void {
    if (index != null && index === this.selectedIndex) return;
    this.selectedIndex = index;
    this.propParticles.clear();
    this.nextFrostAt = 0;
    for (let i = 0; i < this.actors.length; i += 1) {
      const actor = this.actors[i];
      const wasSelected = actor.selected;
      actor.gaze.reset(this.elapsed);
      actor.selected = index === i;
      actor.rig.setLayer(0);
      actor.rig.setOutlineWidth(actor.selected ? 0.016 : 0.018);
      actor.heldProp.visible = false;
      actor.launcher?.reset(index == null ? this.firstDrawTime(i) : Infinity);
      // Every switch clears props in flight so nobody carries a lobby arc into
      // the close-up framing (or a close-up arc back into the hall).
      for (const projectile of actor.projectiles) this.retireProjectile(projectile);
      actor.shotIndex = Math.floor(this.throwTime(actor) / LOBBY_WHEEL.cycleSeconds + actor.phase - LOBBY_WHEEL.releasePhase);
      // Preserve the original three-person blocking in both menu modes.
      actor.rig.group.position.copy(actor.home);
      if (actor.selected) {
        actor.rig.beginSelectedPose(this.reducedMotion);
      } else if (wasSelected && smooth && !this.reducedMotion) {
        // Select screen only: let the close-up ease back into the throwing
        // cast while the camera pulls away. Hard cuts stay for mode changes.
        actor.rig.releaseSelectedPose(0.56);
      } else {
        actor.rig.resetSelectedAttitude();
      }
    }
    // The print is only armed here; it starts landing once the lens has mostly
    // turned (game-app fires `revealSelectedBackdrop` at revealStart). Firing
    // the whole sunburst on the lobby camera would expose it as a square board
    // in the middle of the hall.
    if (index == null) {
      this.selectBackdrop.reset();
      for (const actor of this.actors) actor.rig.setLayer(0);
    } else {
      const actor = this.actors[index];
      this.selectBackdrop.setCharacter(actor.definition, true);
    }
    // The corridor feedback belongs to the lobby lens only; the close-up
    // keeps the teammates throwing but never shakes or tints the hero shot.
    this.impactFx.setEnabled(index == null);
  }

  /** Boot warm-up: preload roster print WebPs on desktop and return textures for upload (see `SelectBackdrop.warm`). */
  warmSelectPrints(): Texture[] {
    return this.selectBackdrop.warm(this.actors.map((actor) => actor.definition));
  }

  /** Start the print generation; called when the selection camera has turned. */
  revealSelectedBackdrop(): void {
    if (this.selectedIndex == null) return;
    this.selectBackdrop.reveal(this.reducedMotion);
  }

  /**
   * Called once when the camera flight lands, i.e. after the pose has already
   * frozen at `poseArrival`: solve the exact held frame, square the head to
   * the lens and settle any backdrop layer that is still in flight.
   */
  freezeSelected(): void {
    const actor = this.selectedActor;
    if (!actor) return;
    actor.rig.updateSelectedPose(1, this.lastCamera, 0, this.reducedMotion);
    const posedYaw = actor.rig.faceCameraYaw(this.lastCamera);
    if (posedYaw != null) actor.rig.group.rotation.y = posedYaw;
    actor.rig.updateSelectedPose(1, this.lastCamera, 0, this.reducedMotion);
    this.selectBackdrop.complete();
    this.selectBackdrop.kick();
  }

  update(dt: number, camera?: Camera, poseProgress = 1, allowLaunchers = true): void {
    if (!this.group.visible) return;
    this.elapsed += dt;
    if (camera) this.lastCamera.copy(camera.position);
    if (!this.decorResolved) this.resolveDecor();
    if (allowLaunchers && this.roster.visible && this.selectedIndex == null) this.updateLauncherClock(dt);
    // Sample the source body and Blender arm on one clock, then apply gaze.
    // Restore both layers before sampling to protect constant mixer tracks.
    for (const actor of this.actors) {
      actor.gaze.restore();
      actor.wheel.restore();
      if (actor.selected) {
        actor.rig.updateSelectedPose(poseProgress, this.lastCamera, dt, this.reducedMotion);
        const posedYaw = actor.rig.faceCameraYaw(this.lastCamera);
        const toCamera = Math.atan2(
          this.lastCamera.x - actor.home.x,
          this.lastCamera.z - actor.home.z,
        );
        const targetYaw = posedYaw ?? actor.yaw + shortestAngle(actor.cameraHomeAngle, toCamera);
        actor.rig.group.rotation.y +=
          shortestAngle(actor.rig.group.rotation.y, targetYaw) * (1 - Math.exp(-dt * 8.5));
        // Resample the held pose after the root turns without advancing time.
        actor.rig.updateSelectedPose(poseProgress, this.lastCamera, 0, this.reducedMotion);
        actor.heldProp.visible = false;
      } else {
        // Release blend turns back a little slower so the held close-up yaw
        // reads as a deliberate recovery, not a snap to the lobby blocking.
        const turnRate = actor.rig.isReleasingSelected ? 4.6 : 8.5;
        let targetYaw = actor.yaw;
        if (actor.launcher?.active) {
          const corridorYaw = Math.atan2(this.corridorLookTarget.x - actor.home.x, this.corridorLookTarget.z - actor.home.z);
          // The barrel is independent of the torso. Open the stance toward
          // the lobby lens so the launcher rests across the near shoulder.
          targetYaw -= shortestAngle(actor.yaw, corridorYaw) * actor.launcher.weight * 0.22;
        }
        actor.rig.group.rotation.y +=
          shortestAngle(actor.rig.group.rotation.y, targetYaw) * (1 - Math.exp(-dt * turnRate));
        if (actor.rig.isReleasingSelected) {
          const eased = actor.rig.selectedReleaseProgress;
          actor.rig.setOutlineWidth(0.016 + 0.002 * eased);
        }
        const throwTime = this.throwTime(actor);
        const cyclePhase = lobbyThrowPhase(throwTime, actor.phase);
        actor.rig.poseThrowLoop(throwTime, actor.phase, dt, cyclePhase);
        actor.wheel.sample(cyclePhase);
        const clock = throwTime / LOBBY_WHEEL.cycleSeconds + actor.phase;
        if (!REFERENCE_THROW_PREVIEW || APPROVED_FAST80_THROW) actor.gaze.update(
          this.elapsed, ((clock % 1) + 1) % 1,
          this.selectedIndex == null && !this.reducedMotion && !actor.launcher?.active,
          this.corridorLookTarget, this.lastCamera,
        );
        actor.rig.group.updateWorldMatrix(true, true);
        actor.rig.syncPresentation?.(dt);
        const launcher = actor.launcher;
        if (launcher?.active) {
          actor.currentCycle = cyclePhase;
          actor.heldProp.visible = false;
          while (launcher.shotDue) {
            launcher.prepareBody(this.reducedMotion, launcher.nextShotAt);
            actor.rig.syncPresentation?.(0);
            launcher.pose(this.reducedMotion, launcher.nextShotAt);
            this.launchShell(actor, launcher, launcher.markFired(), dt);
          }
        } else this.updateMenuThrow(actor, dt);
      }
      this.updateProjectiles(actor, dt);
    }

    if (this.selectedIndex != null) {
      const actor = this.actors[this.selectedIndex];
      const head = actor.rig.headPoint(this.headScratch);
      actor.rig.updateSelectedTongueMotion(this.lastCamera, dt, this.reducedMotion);
      // The head bone is the neck origin. The print anchor rides a touch
      // above it so the sunburst is centred on the face rather than behind
      // the pelvis, while the body still cuts its centre.
      head.y += DISPLAY_HEIGHT * 0.05;
      this.selectBackdrop.update(dt, camera, head);
    }

    for (let i = 0; i < this.splats.length; i += 1) {
      const splat = this.splats[i];
      if (!splat.visible) continue;
      this.splatLife[i] += dt;
      const life = this.splatLife[i];
      if (life > 3.2) {
        (splat.material as MeshBasicMaterial).opacity = Math.max(0, 0.9 - (life - 3.2) * 0.34);
      }
      if (life > 5.8) splat.visible = false;
    }

    // Keep the soft outer light stable as the smaller centre breathes.
    for (let i = 0; i < this.actors.length; i += 1) {
      const actor = this.actors[i];
      const pulse = 1 - PROP_STYLE.haloPulse + PROP_STYLE.haloPulse * Math.sin(this.elapsed * 7.2 + i * 2.1);
      actor.heldHalo.material.opacity = 0.86 * pulse;
      actor.heldAura.material.opacity = 0.42 * pulse;
      if (actor.heldProp.visible && this.elapsed >= actor.nextHeldParticleAt) {
        actor.nextHeldParticleAt = this.elapsed + (actor.element === 'ice' ? 0.085 : 0.21);
        this.emitPropParticles(actor.element, 'held', actor.heldProp.position, UP);
      }
      const launcher = actor.launcher;
      if (actor.element === 'ice' && launcher?.active && launcher.group.visible && this.elapsed >= this.nextFrostAt) {
        this.nextFrostAt = this.elapsed + 0.13;
        this.particleDirection.set(0, 0, 1).applyQuaternion(launcher.group.quaternion);
        this.particleOrigin.copy(launcher.muzzle).addScaledVector(this.particleDirection, 0.045);
        this.emitPropParticles('ice', 'held', this.particleOrigin, this.particleDirection, 0.66);
      }
      for (const projectile of actor.projectiles) {
        if (!projectile.active) continue;
        projectile.halo.material.opacity = (projectile.shell ? 1.0 : 0.95) * pulse;
        projectile.aura.material.opacity = (projectile.shell ? 0.55 : 0.49) * pulse;
      }
    }

    this.propParticles.update(dt);
    if (camera instanceof PerspectiveCamera) {
      this.impactFx.setEnabled(this.selectedIndex == null && this.roster.visible);
      this.impactFx.update(dt, camera);
    }
  }

  /** The visible replacement rig has just been synced from the source clip. */
  presentLaunchers(): void {
    if (!this.group.visible || !this.roster.visible || this.selectedIndex != null) return;
    for (const actor of this.actors) actor.launcher?.pose(this.reducedMotion);
  }

  prepareLaunchers(): void {
    if (!this.group.visible || !this.roster.visible || this.selectedIndex != null) return;
    for (const actor of this.actors) actor.launcher?.prepareBody(this.reducedMotion);
  }

  private firstDrawTime(index: number): number {
    return this.elapsed + 2.5 + index * 2.5 + Math.random() * 1.15;
  }

  private throwTime(actor: LobbyActor): number {
    return this.elapsed - actor.throwPause;
  }

  private updateLauncherClock(dt: number): void {
    let occupied = this.actors.some((actor) => actor.launcher?.active);
    for (const actor of this.actors) {
      const launcher = actor.launcher;
      if (!launcher) continue;
      if (launcher.active) {
        actor.throwPause += dt;
        launcher.advance(dt, this.elapsed);
      } else if (!occupied && this.elapsed >= launcher.nextDraw && !actor.rig.isReleasingSelected) {
        const phase = lobbyThrowPhase(this.throwTime(actor), actor.phase);
        if (phase > 0.69 && phase < LOBBY_WHEEL.reacquirePhase) {
          launcher.age = 0;
          occupied = true;
        }
      }
    }
  }

  /** Source focus point (chest/neck), used by the selection close-up. */
  focusPoint(index: number): Vector3 {
    const actor = this.actors[Math.max(0, Math.min(this.actors.length - 1, index))];
    return actor.home
      .clone()
      .addScaledVector(UP, DISPLAY_HEIGHT * (actor.definition.id === 'lulu' ? 1.6 : 1.45) * 0.5);
  }

  /**
   * World-space centre of gravity, used as the depth-of-field focus plane.
   * Keeping it at mid-body lets the feet, face and the print behind the head
   * all stay inside the sharp slice.
   */
  selectedFocusPoint(): Vector3 | null {
    const actor = this.selectedActor;
    if (!actor) return null;
    return actor.rig.group.position.clone().addScaledVector(UP, DISPLAY_HEIGHT * 0.53);
  }

  /** Plane the backdrop print lives on (closer than the head), DOF target. */
  printFocusPoint(): Vector3 | null {
    if (!this.selectBackdrop.isActive) return null;
    return this.selectBackdrop.focusPoint();
  }

  debugState(): Record<string, unknown> {
    return {
      selected: this.selectedIndex,
      elapsed: +this.elapsed.toFixed(2),
      actorsVisible: this.roster.visible,
      actors: this.actors.map((actor) => ({
        id: actor.definition.id,
        selected: actor.selected,
        frozen: actor.rig.isPoseFrozen,
        cameraGlance: +actor.gaze.glanceWeight.toFixed(3),
        bodyYaw: +actor.rig.group.rotation.y.toFixed(4),
        cycle: +actor.currentCycle.toFixed(3),
        inFlight: actor.projectiles.filter((projectile) => projectile.active).length,
        launcher: actor.launcher ? {
          phase: actor.launcher.phase,
          visible: actor.launcher.group.visible,
          shots: actor.launcher.shots,
          burstShots: actor.launcher.burstShots,
          lastShotAt: Number.isFinite(actor.launcher.lastShotAt) ? actor.launcher.lastShotAt : null,
          recoil: actor.launcher.recoil,
          shellsInFlight: actor.projectiles.filter((projectile) => projectile.shell && projectile.active).length,
          lastMuzzle: actor.launcher.shots ? actor.launcher.lastLaunch.toArray() : null,
          lastAimError: actor.launcher.lastAimError,
          supportGap: actor.launcher.supportGap,
          target: actor.launcher.aimTarget.toArray(),
        } : null,
        pos: actor.rig.group.position.toArray().map((value) => +value.toFixed(2)),
        outline: +actor.rig.outlineWidth.toFixed(3),
        release: actor.rig.selectedAttitude,
      })),
      print: this.selectBackdrop.debugState(),
    };
  }

  dispose(): void {
    for (const actor of this.actors) {
      actor.gaze.restore();
      actor.rig.dispose();
      for (const projectile of actor.projectiles) projectile.trail.dispose();
    }
    this.impactFx.dispose();
    this.propParticles.dispose();
    this.group.remove(this.impactFx.group);
    // Prop meshes share template geometry and cached materials; only the
    // stage's own decal, splats and halos are disposed here.
    const insideProp = (object: { name: string; parent: { name: string; parent: unknown } | null }): boolean => {
      let node: { name: string; parent: unknown } | null = object;
      while (node) {
        if (node.name.startsWith('prop-')) return true;
        node = node.parent as { name: string; parent: unknown } | null;
      }
      return false;
    };
    this.group.traverse((object) => {
      if (object instanceof Sprite) {
        object.material.dispose();
        return;
      }
      if (!(object instanceof Mesh) || insideProp(object)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof MeshBasicMaterial) material.map?.dispose();
        material.dispose();
      }
    });
    this.glowTexture.dispose();
    this.selectBackdrop.dispose();
    this.splatTexture.dispose();
    this.scene.remove(this.group);
  }

  /** World-sized glow rides in the wrapper while the prop tumbles in flight. */
  private createProp(character: CharacterDefinition, shell = false): { prop: Group; halo: Sprite; aura: Sprite } {
    const element = CHARACTER_ELEMENT[character.id] ?? 'blast';
    const wrapper = new Group();
    wrapper.name = shell ? `prop-shell-${character.id}` : `prop-${character.id}`;
    const model = shell ? createShellProp(character.id, PROP_STYLE.size) : createThrowableProp(character.id, PROP_STYLE.size);
    if (model) wrapper.add(model);
    const glow = ELEMENT_PALETTES[element].glow;
    const halo = createHalo(this.glowTexture, glow, PROP_STYLE.haloSize * (shell ? 1.08 : 1));
    const aura = createHalo(this.glowTexture, glow, PROP_STYLE.auraSize * (shell ? 1.08 : 1));
    aura.name = 'prop-aura';
    aura.material.opacity = 0.42;
    wrapper.add(aura, halo);
    wrapper.visible = false;
    return { prop: wrapper, halo, aura };
  }

  private placeHeldProp(actor: LobbyActor): void {
    const anchor = actor.rig.throwAnchor(1);
    anchor.getWorldPosition(actor.heldProp.position);
    anchor.getWorldQuaternion(this.anchorRotation);
    actor.heldProp.quaternion.copy(this.anchorRotation).multiply(THROW_TILT);
    actor.heldProp.visible = true;
  }

  private emitPropParticles(
    element: PropElement, kind: 'held' | 'release' | 'flight' | 'muzzle', position: Vector3, direction: Vector3,
    strength = 1,
  ): void {
    if (element === 'blast' || this.selectedIndex != null || !this.roster.visible) return;
    this.propParticles.emit(element, kind, position, direction, strength * (this.reducedMotion ? 0.48 : 1));
  }

  /** Flight position at time `t` after release (same law as the prop itself). */
  private flightPoint(projectile: LobbyProjectile, t: number, out: Vector3): Vector3 {
    return out
      .copy(projectile.launch)
      .addScaledVector(projectile.velocity, t)
      .addScaledVector(UP, -0.5 * (projectile.shell ? (projectile.shellGravity ?? LOBBY_SHELL_GRAVITY) : LOBBY_WHEEL.gravity) * t * t);
  }

  /**
   * One explicit wheel clock owns body sampling, arm sampling and release.
   * The hand reacquires a can after the authored recovery accent.
   */
  private updateMenuThrow(actor: LobbyActor, dt: number): void {
    const time = this.throwTime(actor);
    const cycleClock = time / LOBBY_WHEEL.cycleSeconds + actor.phase;
    const cyclePhase = ((cycleClock % 1) + 1) % 1;
    actor.currentCycle = cyclePhase;

    const releaseCycle = Math.floor(cycleClock - LOBBY_WHEEL.releasePhase);
    if (actor.rig.isReleasingSelected) {
      // No can teleports into the hand mid-blend, and no arc starts from a
      // pose that is still half close-up. Absorb elapsed cycles silently.
      actor.shotIndex = releaseCycle;
      actor.heldProp.visible = false;
      return;
    }
    if (releaseCycle > actor.shotIndex) {
      actor.shotIndex = releaseCycle;
      const releaseTime = (releaseCycle + LOBBY_WHEEL.releasePhase - actor.phase) * LOBBY_WHEEL.cycleSeconds;
      this.launchProjectile(actor, Math.max(0, time - releaseTime), dt);
    }

    const holding =
      cyclePhase < LOBBY_WHEEL.releasePhase || cyclePhase >= LOBBY_WHEEL.reacquirePhase;
    actor.heldProp.visible = holding;
    if (holding) this.placeHeldProp(actor);
  }

  private launchProjectile(actor: LobbyActor, overshoot: number, dt: number): void {
    const projectile = actor.projectiles.find((entry) => !entry.active && !entry.shell);
    if (!projectile) return;
    // Source `ThrowProp`: every can aims at the exact authored ThrowTarget —
    // no spread. The target sits on the walkway floor just off the right edge
    // of the portrait frame, so the cans arc out of frame exactly like the
    // native menu.
    projectile.target.copy(NATIVE_MENU.throwTarget);

    const anchor = actor.rig.throwAnchor(1);
    actor.wheel.atRelease(() => {
      anchor.getWorldPosition(projectile.launch);
      anchor.getWorldQuaternion(projectile.baseQuaternion);
    });
    projectile.baseQuaternion.multiply(THROW_TILT);
    const t = LOBBY_WHEEL.flightSeconds;
    projectile.velocity
      .copy(projectile.target)
      .sub(projectile.launch)
      .addScaledVector(UP, 0.5 * LOBBY_WHEEL.gravity * t * t)
      .multiplyScalar(1 / t);
    projectile.age = overshoot - dt;
    projectile.nextParticleAt = 0.06;
    projectile.active = true;
    const spin = MENU_THROW_STATE.spinDegrees;
    projectile.spin.set(spin.x, spin.y, spin.z).multiplyScalar(Math.PI / 180);
    projectile.prop.visible = true;
    projectile.prop.position.copy(projectile.launch);
    projectile.prop.quaternion.copy(projectile.baseQuaternion);
    projectile.trail.hide();
    this.emitPropParticles(actor.element, 'release', projectile.launch, projectile.velocity);
  }

  private launchShell(actor: LobbyActor, launcher: LobbyLauncher, overshoot: number, dt: number): void {
    const projectile = actor.projectiles.find((entry) => entry.shell && !entry.active);
    if (!projectile) return;
    projectile.launch.copy(launcher.muzzle);
    projectile.target.copy(launcher.aimTarget);
    projectile.velocity.subVectors(projectile.target, projectile.launch)
      .addScaledVector(UP, launcher.shellDrop).divideScalar(LOBBY_SHELL_SECONDS);
    projectile.shellGravity = launcher.shellGravity;
    projectile.baseQuaternion.copy(launcher.group.quaternion).multiply(THROW_TILT);
    projectile.spin.set(0, 20, 0);
    projectile.age = overshoot - dt;
    projectile.nextParticleAt = 0.06;
    projectile.active = projectile.prop.visible = true;
    projectile.prop.position.copy(projectile.launch);
    projectile.prop.quaternion.copy(projectile.baseQuaternion);
    projectile.trail.hide();
    this.emitPropParticles(actor.element, 'muzzle', projectile.launch, projectile.velocity);
  }

  private updateProjectiles(actor: LobbyActor, dt: number): void {
    for (const projectile of actor.projectiles) {
      if (!projectile.active) continue;
      const total = projectile.shell ? LOBBY_SHELL_SECONDS : LOBBY_WHEEL.flightSeconds;
      projectile.age = Math.min(total, projectile.age + dt);
      const t = projectile.age;
      this.flightPoint(projectile, t, projectile.prop.position);
      this.spinEuler.set(
        projectile.spin.x * t,
        projectile.spin.y * t,
        projectile.spin.z * t,
        'XYZ',
      );
      this.spinQuaternion.setFromEuler(this.spinEuler);
      projectile.prop.quaternion.copy(projectile.baseQuaternion).multiply(this.spinQuaternion);

      // Comet tail: head at the prop, older samples back along the arc.
      let count = 0;
      for (let i = 0; i < projectile.samples.length; i += 1) {
        const sampleTime = t - i * PROP_STYLE.trailStep;
        if (sampleTime < 0) break;
        this.flightPoint(projectile, sampleTime, projectile.samples[i]);
        count += 1;
      }
      const fadeIn = Math.min(1, t / 0.06);
      const fadeOut = Math.min(1, (total - t) / 0.08);
      const width = PROP_STYLE.trailWidth * (projectile.shell ? 1.1 : 1);
      projectile.trail.update(projectile.samples, count, this.lastCamera, width, fadeIn * fadeOut);

      // Emit from fixed points in flight so density does not depend on fps.
      if (actor.element !== 'blast' && this.selectedIndex == null && this.roster.visible) {
        const step = actor.element === 'ice' ? 0.083 : 0.14;
        while (t >= projectile.nextParticleAt && projectile.nextParticleAt < total - 0.025) {
          const age = projectile.nextParticleAt;
          const gravity = projectile.shell ? (projectile.shellGravity ?? LOBBY_SHELL_GRAVITY) : LOBBY_WHEEL.gravity;
          this.flightPoint(projectile, age, this.particleOrigin);
          this.particleDirection.copy(projectile.velocity).addScaledVector(UP, -gravity * age);
          this.emitPropParticles(actor.element, 'flight', this.particleOrigin, this.particleDirection);
          projectile.nextParticleAt += step;
        }
      }

      if (t >= total - 1e-4) {
        projectile.prop.position.copy(projectile.target);
        // The launcher shells burst above the walkway. Only ground landings
        // leave a floor decal, so the higher shells never stamp the air.
        if (!projectile.shell) this.registerSplat(actor, projectile.target);
        this.retireProjectile(projectile);
        // The can went off in the glass corridor: spill it into the hall.
        this.impactFx.trigger(actor.element);
      }
    }
  }

  private retireProjectile(projectile: LobbyProjectile): void {
    projectile.active = false;
    projectile.prop.visible = false;
    projectile.trail.hide();
  }

  private registerSplat(actor: LobbyActor, arrival: Vector3): void {
    const index = this.splatIndex % this.splats.length;
    const splat = this.splats[index];
    this.splatIndex += 1;
    const material = splat.material as MeshBasicMaterial;
    material.color.set(actor.definition.palette.body);
    material.opacity = 0.86;
    material.map = this.splatTexture;
    material.needsUpdate = true;
    // Paint marks scatter a little around the exact landing point so repeated
    // hits build up a pool of graffiti on the walkway floor.
    const rng = mulberry32((0x9e3779b9 + this.splatIndex * 2654435761) >>> 0);
    const spread = this.splats.length > 1 ? 0.5 : 0;
    splat.position.set(
      arrival.x + (rng() - 0.5) * spread,
      arrival.y + 0.012,
      arrival.z + (rng() - 0.5) * spread,
    );
    splat.rotation.set(-Math.PI / 2, 0, rng() * Math.PI * 2);
    splat.scale.setScalar(0.5 + (this.splatIndex % 5) * 0.13);
    this.splatLife[index] = 0;
    splat.visible = true;
  }

  private resolveDecor(): void {
    const halls = this.scene.children.filter((child) => child.name.startsWith('hall-'));
    if (halls.length === 0) return;
    this.decorResolved = true;
    this.raycaster.set(new Vector3(23.6, 2.28, 0.4), new Vector3(1, 0, 0));
    const hits = this.raycaster.intersectObjects(halls, true).filter((hit) => {
      const mesh = hit.object as Mesh;
      return mesh.isMesh && hit.point.x > 25.4;
    });
    if (hits.length > 0) {
      this.wallX = hits[0].point.x - 0.035;
    }
    this.wallDecal.position.x = this.wallX;
    this.wallDecal.position.z = (DECAL_MIN_Z + DECAL_MAX_Z) * 0.5;
  }
}

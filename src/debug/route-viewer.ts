import {
  ACESFilmicToneMapping,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GAME, CAMERA, ROUTE } from '../config/rules';
import { RouteWorld, type RouteSection } from '../game/route';
import {
  corridorArrangement,
  instantiateCorridorModule,
  loadCorridorTemplate,
  type CorridorTemplate,
} from '../render/corridor';
import { instantiateHall, loadHallTemplate, type HallTemplate } from '../render/halls';
import { updateCurve } from '../render/curved-world';
import { setupEnvironment } from '../render/lighting';

const UP = new Vector3(0, 1, 0);

function toThree(v: Vector3): Vector3 {
  return new Vector3(-v.x, v.y, v.z);
}

let previousFrame = performance.now();

interface Module {
  start: number;
  end: number;
  object: Group;
}

export class RouteViewer {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(CAMERA.runFieldOfView, 1, 0.06, 520);
  readonly renderer: WebGLRenderer;
  readonly route = new RouteWorld(0x4e414e4e);
  private corridor: CorridorTemplate | null = null;
  private halls: HallTemplate | null = null;
  private modules: Module[] = [];
  private hallInstances = new Map<number, { object: Group; end: number }>();
  private materializedThrough = 0;
  private playerMarker: Mesh;
  private debug: HTMLElement;
  private lastHud = 0;
  private speed = 13;
  private startDistance = 0;
  private yawOffset = 0;
  private clock = performance.now();
  private disposed = false;
  private loadingText = 'loading';

  constructor(private readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.id = 'scene';
    host.appendChild(this.renderer.domElement);

    setupEnvironment(this.scene, this.renderer);

    this.playerMarker = new Mesh(
      new SphereGeometry(0.34, 20, 14),
      new MeshStandardMaterial({ color: 0x2e9bff, emissive: 0x0b2942, roughness: 0.5 }),
    );
    this.scene.add(this.playerMarker);

    this.debug = document.createElement('div');
    this.debug.id = 'debug';
    host.appendChild(this.debug);
    (window as unknown as { __routeViewer: RouteViewer }).__routeViewer = this;

    const params = new URLSearchParams(location.search);
    this.speed = params.has('speed') ? Number(params.get('speed')) : GAME.baseSpeed;
    this.yawOffset = ((params.has('yaw') ? Number(params.get('yaw')) : 0) * Math.PI) / 180;
    if (params.has('d')) {
      this.startDistance = Math.max(0, Number(params.get('d')));
      this.route.advance(this.startDistance);
    }
    this.resize();
    addEventListener('resize', () => this.resize());
    this.load();
    requestAnimationFrame(this.tick);
  }

  private resize(): void {
    const width = innerWidth;
    const height = innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const canvas = this.renderer.domElement;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }

  private async load(): Promise<void> {
    try {
      const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      const [corridor, halls] = await Promise.all([
        loadCorridorTemplate('./assets/architecture/corridor.glb', anisotropy, (loaded, total) => {
          this.loadingText = `corridor ${(loaded / 1024 / 1024).toFixed(1)}${total ? ` / ${(total / 1024 / 1024).toFixed(1)}` : ''} MB`;
        }),
        loadHallTemplate('./assets/architecture/halls.glb', anisotropy, (loaded, total) => {
          this.loadingText = `halls ${(loaded / 1024 / 1024).toFixed(1)}${total ? ` / ${(total / 1024 / 1024).toFixed(1)}` : ''} MB`;
        }),
      ]);
      this.corridor = corridor;
      this.halls = halls;
      this.loadingText =
        `corridor ${corridor.parts.size} parts / corridor ${Math.round(corridor.triangles / 1000)}k tri` +
        ` / halls ${halls.parts.size} roots / ${Math.round(halls.triangles / 1000)}k tri`;
      this.stream(true);
    } catch (error) {
      this.loadingText = `load failed: ${String(error)}`;
      console.error(error);
    }
  }

  private placeHall(section: RouteSection): void {
    if (!this.halls || this.hallInstances.has(section.start)) return;
    const variant = section.start < 0 ? 'NativeHallMobile' : 'NativeHallMatched';
    const object = instantiateHall(this.halls, variant);
    if (!object) return;
    object.position.copy(toThree(section.hallPosition));
    object.rotation.set(0, -section.hallYaw, 0);
    const instanceScale = section.start < 0 ? ROUTE.openingHallUniformScale : ROUTE.hallUniformScale;
    object.scale.setScalar(instanceScale);
    this.scene.add(object);
    this.hallInstances.set(section.start, { object, end: section.start + section.length });
  }

  private placeModule(start: number, sectionStart: number, leadingCover: number, sectionLength: number, trailingCover: number): Group | null {
    if (!this.corridor) return null;
    const heading = this.route.heading(start + 0.001);
    const position = toThree(this.route.position(start + 14.25));
    const seed = Math.imul(Math.round(sectionStart), 7919) | 0;
    const moduleIndex = Math.round((start - sectionStart - leadingCover) / ROUTE.moduleLength);
    const moduleCount = Math.round((sectionLength - leadingCover - trailingCover) / ROUTE.moduleLength);
    const arrangement = corridorArrangement(seed, moduleIndex, moduleCount);
    const group = instantiateCorridorModule(this.corridor, arrangement);
    group.position.copy(position);
    group.rotation.set(0, Math.atan2(heading.x, -heading.z), 0);
    this.scene.add(group);
    return group;
  }

  private stream(reset = false): void {
    if (!this.corridor) return;
    if (reset) {
      for (const module of this.modules) this.scene.remove(module.object);
      this.modules = [];
      for (const hall of this.hallInstances.values()) this.scene.remove(hall.object);
      this.hallInstances.clear();
      this.materializedThrough = Math.max(0, this.route.distance - 60);
    }
    for (const section of this.route.sections) {
      if (!section.corridor && section.start <= this.route.distance + 160) this.placeHall(section);
    }
    const horizon = this.route.distance + 150;
    let guard = 0;
    while (this.materializedThrough < horizon && guard++ < 80) {
      const section = this.route.find(this.materializedThrough + 0.001);
      if (!section) break;
      if (!section.corridor) {
        this.placeHall(section);
        this.materializedThrough = section.start + section.length;
        continue;
      }
      this.materializedThrough = Math.max(this.materializedThrough, section.start + section.leadingCover);
      if (this.materializedThrough >= section.start + section.length - section.trailingCover - 0.01) {
        this.materializedThrough = section.start + section.length;
        continue;
      }
      const start = this.materializedThrough;
      const object = this.placeModule(start, section.start, section.leadingCover, section.length, section.trailingCover);
      if (object) this.modules.push({ start, end: start + ROUTE.moduleLength, object });
      this.materializedThrough += ROUTE.moduleLength;
    }
    for (let i = this.modules.length - 1; i >= 0; i--) {
      if (this.modules[i].end < this.route.distance - ROUTE.retainedBehind) {
        this.scene.remove(this.modules[i].object);
        this.modules.splice(i, 1);
      }
    }
    for (const [start, hall] of this.hallInstances) {
      if (hall.end < this.route.distance - ROUTE.retainedBehind - 120) {
        this.scene.remove(hall.object);
        this.hallInstances.delete(start);
      }
    }
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - previousFrame) / 1000));
    previousFrame = now;
    this.clock = now;
    this.route.advance(this.speed * dt);
    this.stream();

    const distance = this.route.distance;
    const heading = this.route.heading(distance);
    const center = this.route.position(distance);
    const headingThree = toThree(heading);
    const centerThree = toThree(center);
    this.playerMarker.position.copy(centerThree).addScaledVector(UP, 1.0);
    updateCurve(centerThree, headingThree);

    const viewHeading = headingThree.clone().applyAxisAngle(UP, this.yawOffset);
    const look = centerThree.clone().addScaledVector(UP, CAMERA.runLookHeight);
    const desired = centerThree.clone().addScaledVector(viewHeading, -CAMERA.offset[2]).addScaledVector(UP, CAMERA.offset[1]);
    this.camera.position.copy(desired);
    this.camera.lookAt(look);
    this.camera.fov = CAMERA.runFieldOfView;
    this.camera.updateProjectionMatrix();

    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHud > 250) {
      this.lastHud = now;
      const info = this.renderer.info.render;
      this.debug.textContent =
        `${this.loadingText}  ·  d=${distance.toFixed(1)}m  ·  ${info.calls} calls  ·  ` +
        `${Math.round(info.triangles / 1000)}k tri  ·  ${this.modules.length} modules  ·  ${this.route.sections.length} sections`;
    }
  };

  dispose(): void {
    this.disposed = true;
    this.renderer.dispose();
  }
}

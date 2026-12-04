import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { ROUTE } from '../config/rules';
import type { RouteWorld, RouteSection } from '../game/route';
import type { ObstacleSpace } from '../game/obstacle-space';
import {
  CORRIDOR_CEILING_LIFT,
  corridorArrangement,
  instantiateCorridorModule,
  loadCorridorTemplate,
  type CorridorTemplate,
} from './corridor';
import { instantiateHall, loadHallTemplate, type HallTemplate } from './halls';
import { disposeHallConnectors, repairHallConnectors } from './hall-connectors';
import { attachHallSideRooms, disposeHallSideRooms, loadHallSideRooms } from './hall-side-rooms';
import { APPROACH_LENGTH, APPROACH_FAR, attachHallApproaches, clipCorridorModule, disposeApproachModule, loadHallApproaches } from './hall-approaches';
import { toThree } from './coords';
import { applyCurvedWorld } from './curved-world';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

interface Module {
  start: number;
  end: number;
  object: Group;
  fixedProps: ObstacleSpace[];
}

interface HallInstance {
  object: Group;
  end: number;
  entry: number;
}

export interface ArchitectureProgress {
  corridorLoaded: number;
  corridorTotal: number;
  hallsLoaded: number;
  hallsTotal: number;
}

export class ArchitectureStream {
  private corridor: CorridorTemplate | null = null;
  private halls: HallTemplate | null = null;
  private sideRooms: Group | null = null;
  private approaches: Group | null = null;
  private modules: Module[] = [];
  private readonly fixedPropBounds = new Map<string, Box3>();
  private hallInstances = new Map<number, HallInstance>();
  private spawnedHalls = new Set<number>();
  private materializedThrough = 0;
  private lobbyCorridorCulling = false;
  /** The opening hall while it is out of the scene (see `parkOpening`). */
  private parkedOpening: { start: number; hall: HallInstance } | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly route: RouteWorld,
    private readonly basePath = './assets/architecture',
    private readonly anisotropy = 4,
  ) {}

  get loaded(): boolean {
    return this.corridor != null && this.halls != null;
  }

  /**
   * The single authored opening hall (section start < 0). The native menu
   * staging lives inside it, so the selection close-up needs a handle on this
   * exact instance instead of every streamed hall that shares the `hall-`
   * name prefix.
   */
  get openingHall(): Group | null {
    for (const [start, hall] of this.hallInstances) {
      if (start < 0) return hall.object;
    }
    return null;
  }

  /**
   * 选角特写防遮挡：切到鲁鲁时镜头落入开局大厅左侧建筑陈设 `OpeningLobbyVendingCluster`
   * （`x: 20.75..24.45, z: -3.38..-1.97`）内部；镜头飞近/到位或拉回途中仍在遮挡区内时暂时隐藏，离开后立即恢复。
   */
  syncSelectOcclusion(
    inSelectOrPullback: boolean,
    luluSettledOrClose: boolean,
    cameraPosition: { x: number; y: number; z: number },
  ): void {
    const hall = this.openingHall ?? this.parkedOpening?.hall.object ?? null;
    const vending = hall?.getObjectByName('OpeningLobbyVendingCluster');
    if (!vending) return;
    if (!inSelectOrPullback) {
      vending.visible = true;
      return;
    }
    const insideOccluderVolume =
      cameraPosition.x > 19.8 &&
      cameraPosition.x < 25.0 &&
      cameraPosition.z < -1.15 &&
      cameraPosition.y < 2.85;
    vending.visible = !(luluSettledOrClose || insideOccluderVolume);
  }

  /**
   * 大厅/标题/选角阶段隐藏大门后方肉眼不可见的远段走廊模块（start > 35m），
   * 开场/跑局时立刻全部恢复；可在零视觉变化下减少数十万无效三角面与百余次 DrawCall。
   */
  setLobbyCorridorCulling(lobbyOnly: boolean): void {
    this.lobbyCorridorCulling = lobbyOnly;
    this.syncWindowOcclusion();
  }

  private approachesPromise: Promise<void> | null = null;

  async load(onProgress?: (progress: ArchitectureProgress) => void): Promise<void> {
    const anisotropy = this.anisotropy;
    const progress: ArchitectureProgress = {
      corridorLoaded: 0,
      corridorTotal: 0,
      hallsLoaded: 0,
      hallsTotal: 0,
    };
    const report = (): void => onProgress?.({ ...progress });
    // 仅保留总裁厅与两个通道/走廊，地图外景由统一的“水天一色”海洋天空穹顶承担，不再加载任何外部建筑建模
    let corridor: CorridorTemplate;
    let halls: HallTemplate;
    let sideRooms: Awaited<ReturnType<typeof loadHallSideRooms>>;
    if (detectMobileGpuDevice()) {
      // 移动端串行解析大 GLB，避免临时 ArrayBuffer 与解码纹理同时叠加引发 iOS Safari 闪退
      corridor = await loadCorridorTemplate(`${this.basePath}/corridor.glb`, anisotropy, (loaded, total) => {
        progress.corridorLoaded = loaded;
        progress.corridorTotal = total;
        report();
      });
      halls = await loadHallTemplate(`${this.basePath}/halls.glb`, anisotropy, (loaded, total) => {
        progress.hallsLoaded = loaded;
        progress.hallsTotal = total;
        report();
      });
      sideRooms = await loadHallSideRooms(`${this.basePath}/side-room-door-leaf.glb`);
    } else {
      [corridor, halls, sideRooms] = await Promise.all([
        loadCorridorTemplate(`${this.basePath}/corridor.glb`, anisotropy, (loaded, total) => {
          progress.corridorLoaded = loaded;
          progress.corridorTotal = total;
          report();
        }),
        loadHallTemplate(`${this.basePath}/halls.glb`, anisotropy, (loaded, total) => {
          progress.hallsLoaded = loaded;
          progress.hallsTotal = total;
          report();
        }),
        loadHallSideRooms(`${this.basePath}/side-room-door-leaf.glb`),
      ]);
    }
    this.corridor = corridor;
    this.halls = halls;
    this.sideRooms = sideRooms;
    this.materializedThrough = 0;
    this.stream();
  }

  /** 开跑后按需加载循环总裁厅衔接长廊与匹配饮料售卖机，降低首屏峰值内存。 */
  async ensureApproachesLoaded(): Promise<void> {
    if (this.approaches) return;
    if (!this.approachesPromise) {
      this.approachesPromise = loadHallApproaches(`${this.basePath}/original-approaches.glb`, this.anisotropy)
        .then((scene) => {
          this.approaches = scene;
        })
        .catch((err) => {
          this.approachesPromise = null;
          throw err;
        });
    }
    await this.approachesPromise;
  }

  reset(): void {
    for (const module of this.modules) {
      disposeApproachModule(module.object);
      this.scene.remove(module.object);
    }
    this.modules = [];
    for (const [start, hall] of this.hallInstances) {
      if (start < 0) this.parkOpening(start, hall);
      else {
        disposeHallConnectors(hall.object);
        disposeHallSideRooms(hall.object);
        this.scene.remove(hall.object);
      }
    }
    this.hallInstances.clear();
    this.spawnedHalls.clear();
    this.materializedThrough = 0;
    this.stream();
  }

  /**
   * The opening hall (route start, always at the origin with yaw 0 and the
   * authored exterior kit) is identical on every run, so it is parked
   * instead of disposed and `placeHall` puts the same instance back.
   * Disposing it freed its exterior-isolation materials, three released
   * their programs, and every run start (and every return to the lobby after
   * a long run) recompiled them inside the first frames (v0.15 program
   * probe: 2 MeshPhysical programs, ~2.2 s under SwiftShader).
   */
  private parkOpening(start: number, hall: HallInstance): void {
    this.scene.remove(hall.object);
    this.parkedOpening = { start, hall };
  }

  update(): void {
    this.stream();
  }

  fixedObstacleSpaces(): ObstacleSpace[] {
    return this.modules.flatMap(module => module.fixedProps);
  }

  private placeHall(section: RouteSection): void {
    if (!this.halls || this.spawnedHalls.has(section.start)) return;
    const parked = this.parkedOpening;
    if (parked && section.start < 0 && parked.start === section.start) {
      this.parkedOpening = null;
      this.scene.add(parked.hall.object);
      this.spawnedHalls.add(section.start);
      this.hallInstances.set(section.start, parked.hall);
      return;
    }
    const variant = section.start < 0 ? 'NativeHallMobile' : 'NativeHallMatched';
    const object = instantiateHall(this.halls, variant);
    if (!object) return;
    object.position.copy(toThree(section.hallPosition));
    object.rotation.set(0, -section.hallYaw, 0);
    const instanceScale = section.start < 0 ? ROUTE.openingHallUniformScale : ROUTE.hallUniformScale;
    object.scale.setScalar(instanceScale);
    if (section.start >= 0) {
      repairHallConnectors(object, section.entry, instanceScale, APPROACH_FAR);
      if (this.approaches) attachHallApproaches(object, this.approaches, section.entry);
    }
    if (this.sideRooms) attachHallSideRooms(object, this.sideRooms);
    this.scene.add(object);
    this.spawnedHalls.add(section.start);
    this.hallInstances.set(section.start, { object, end: section.start + section.length, entry: section.entry });
  }

  private placeModule(
    start: number,
    sectionStart: number,
    leadingCover: number,
    sectionLength: number,
    trailingCover: number,
  ): Module | null {
    if (!this.corridor) return null;
    const sectionIndex = this.route.sections.findIndex(section => section.start === sectionStart);
    const previousHall = this.route.sections[sectionIndex - 1];
    const originalLead = previousHall && previousHall.start >= 0 ? APPROACH_LENGTH * ROUTE.hallUniformScale : 0;
    const originalTrail = APPROACH_LENGTH * ROUTE.hallUniformScale;
    const visibleStart = Math.max(start, sectionStart + leadingCover + originalLead);
    const visibleEnd = Math.min(start + ROUTE.moduleLength, sectionStart + sectionLength - trailingCover - originalTrail);
    if (visibleEnd <= visibleStart + 0.001) return null;
    const heading = this.route.heading(start + 0.001);
    const position = toThree(this.route.position(start + ROUTE.moduleLength * 0.5));
    const seed = Math.imul(Math.round(sectionStart), 7919) | 0;
    const moduleIndex = Math.round((start - sectionStart - leadingCover) / ROUTE.moduleLength);
    const moduleCount = Math.round((sectionLength - leadingCover - trailingCover) / ROUTE.moduleLength);
    // Every corridor module is straight: the authored widen/narrow collars
    // visibly deform the connection and matched hall mouths are already at the
    // same 9.07m width, so no taper adapter is selected at either end.
    const arrangement = corridorArrangement(seed, moduleIndex, moduleCount);
    const clippedStart = visibleStart > start + 0.001;
    const clippedEnd = visibleEnd < start + ROUTE.moduleLength - 0.001;
    if (clippedStart || clippedEnd) { arrangement.variant = 'NativeWideStraight'; arrangement.props.fill(false); }
    // The opening hall alone stays at source scale (4.02m mouth). Reuse the
    // authored first-8m taper here; the scaled loop halls remain wide/straight.
    const openingAdapter = sectionStart === 0 && moduleIndex === 0;
    if (openingAdapter) arrangement.variant = 'NativeWidenEntry';
    const group = instantiateCorridorModule(this.corridor, arrangement);
    const fixedProps: ObstacleSpace[] = [];
    for (const prop of group.children) {
      if (!this.corridor.rightProps.includes(prop.name)) continue;
      let bounds = this.fixedPropBounds.get(prop.name);
      if (!bounds) {
        bounds = new Box3().setFromObject(prop, true);
        this.fixedPropBounds.set(prop.name, bounds);
      }
      const { min, max } = bounds;
      fixedProps.push({ x: -(min.x + max.x) / 2, distance: start + ROUTE.moduleLength / 2 - (min.z + max.z) / 2,
        boxes: [{ x: 0, y: (min.y + max.y) / 2, z: 0, hx: (max.x - min.x) / 2, hy: (max.y - min.y) / 2, hz: (max.z - min.z) / 2 }] });
    }
    group.position.copy(position);
    group.rotation.set(0, Math.atan2(heading.x, -heading.z), 0);
    const minZ = ROUTE.moduleLength / 2 - (visibleEnd - start);
    const maxZ = ROUTE.moduleLength / 2 - (visibleStart - start);
    if (clippedStart || clippedEnd) clipCorridorModule(group, minZ, maxZ);
    // The authored canopy ends as an open glass shell, so at a hall mouth the
    // roof reads as a loose pane with no structural connection. A concrete
    // collar ties the roof slab to the two glass walls exactly at the boundary.
    // The module's +Z end is behind the runner; -Z is its forward end.
    if (moduleIndex === 0 || clippedStart) {
      this.addCanopyCollar(group, maxZ, openingAdapter ? 2.012 : 4.3, openingAdapter ? 0 : CORRIDOR_CEILING_LIFT);
    }
    if (moduleIndex === moduleCount - 1 || clippedEnd) {
      this.addCanopyCollar(group, minZ, 4.3, CORRIDOR_CEILING_LIFT);
    }
    this.scene.add(group);
    return { start, end: start + ROUTE.moduleLength, object: group, fixedProps };
  }

  private addCanopyCollar(
    group: Group,
    z: number,
    halfWidth = 4.3,
    ceilingLift = CORRIDOR_CEILING_LIFT,
  ): void {
    const concrete = new MeshStandardMaterial({
      color: '#a3a098',
      roughness: 0.92,
      metalness: 0,
    });
    concrete.name = 'canopy-collar';
    applyCurvedWorld(concrete);
    const shade = concrete.clone();
    shade.name = 'canopy-collar-shade';
    shade.color.multiplyScalar(0.82);
    applyCurvedWorld(shade);

    const collar = new Group();
    collar.name = 'canopy-collar';
    const block = (
      width: number,
      height: number,
      depth: number,
      x: number,
      y: number,
      zOffset: number,
      material: MeshStandardMaterial,
    ): void => {
      const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
      mesh.position.set(x, y, z + zOffset);
      collar.add(mesh);
    };
    const postHeight = 5.36 + ceilingLift;
    // Lintel spans the mouth just under the roof edge, then a shallow cap
    // wraps the open shell top so no interior face is left exposed.
    block(2 * halfWidth + 0.75, 0.92, 0.62, 0, 5.66 + ceilingLift, 0, concrete);
    block(2 * halfWidth + 0.9, 0.34, 1.24, 0, 6.24 + ceilingLift, 0, concrete);
    // Two posts continue the collar to the ground flush with the glass line.
    block(0.46, postHeight, 0.62, -halfWidth - 0.26, postHeight * 0.5, 0, concrete);
    block(0.46, postHeight, 0.62, halfWidth + 0.26, postHeight * 0.5, 0, concrete);
    // A recessed shadow band reads as a printed seam instead of a blank plate.
    block(2 * halfWidth + 0.5, 0.12, 0.68, 0, 5.16 + ceilingLift, 0.02, shade);
    group.add(collar);
  }

  private stream(): void {
    if (!this.corridor) return;
    // The opening hall is the one explicit spawn in ResetRoute. All later
    // halls follow the same materialisation cursor as the original Stream.
    const opening = this.route.sections.find(section => section.start < 0 && !section.corridor);
    if (opening) this.placeHall(opening);
    const horizon = this.route.distance + Math.max(ROUTE.visibleAhead, ROUTE.contentPrepareAhead + 48);
    this.route.prepareContent(horizon + 80);
    // Original glass approaches extend before the old hall section boundary.
    for (const section of this.route.sections) {
      if (!section.corridor && section.start >= 0 && section.start - APPROACH_LENGTH * ROUTE.hallUniformScale <= horizon && section.start + section.length >= this.route.distance - ROUTE.retainedBehind - 120) this.placeHall(section);
    }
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
        const next = this.route.find(this.materializedThrough + 0.001);
        if (next && !next.corridor) {
          this.placeHall(next); this.materializedThrough = next.start + next.length;
        }
        continue;
      }
      const start = this.materializedThrough;
      const module = this.placeModule(start, section.start, section.leadingCover, section.length, section.trailingCover);
      if (module) this.modules.push(module);
      this.materializedThrough += ROUTE.moduleLength;
    }
    for (let i = this.modules.length - 1; i >= 0; i--) {
      if (this.modules[i].end < this.route.distance - ROUTE.retainedBehind) {
        disposeApproachModule(this.modules[i].object);
        this.scene.remove(this.modules[i].object);
        this.modules.splice(i, 1);
      }
    }
    for (const [start, hall] of this.hallInstances) {
      if (hall.end < this.route.distance - ROUTE.retainedBehind - 120) {
        if (start < 0) this.parkOpening(start, hall);
        else {
          disposeHallConnectors(hall.object);
          disposeHallSideRooms(hall.object);
          this.scene.remove(hall.object);
        }
        this.hallInstances.delete(start);
      }
    }
    this.route.pruneBehind();
    const retainedStarts = new Set(this.route.sections.filter(section => !section.corridor).map(section => section.start));
    for (const start of this.spawnedHalls) if (!retainedStarts.has(start) && !this.hallInstances.has(start)) this.spawnedHalls.delete(start);
    this.syncWindowOcclusion();
  }

  /**
   * Keep the ocean outside glass approach/exit windows 100% clean:
   * While approaching a loop CEO Hall, hide the future exit corridor & opposite approach on the far side
   * of the S-bend (otherwise curved-world bends them down across the ocean outside the left window!).
   * Once inside the hall (`dist >= start + 35`, ~60m before the exit turn), reveal the exit smoothly;
   * once past the hall midpoint (`dist > end - 35`), hide the already-passed entry corridor behind the hall.
   */
  private syncWindowOcclusion(): void {
    const dist = this.route.distance;
    for (const module of this.modules) {
      let visible = !this.lobbyCorridorCulling || module.start <= 12;
      if (visible) {
        for (const [start, hall] of this.hallInstances) {
          if (start < 0) continue;
          if (dist < start + 35 && module.start >= hall.end - 1) {
            visible = false;
            break;
          }
          if (dist > hall.end - 35 && module.end <= start + 1) {
            visible = false;
            break;
          }
        }
      }
      module.object.visible = visible;
    }
    for (const [start, hall] of this.hallInstances) {
      if (start < 0) continue;
      const incomingName = hall.entry === 0 ? 'OriginalApproachE' : 'OriginalApproachF';
      const outgoingName = hall.entry === 0 ? 'OriginalApproachF' : 'OriginalApproachE';
      const inPortName = hall.entry === 0 ? 'hall-port--1-upper-closure' : 'hall-port-1-upper-closure';
      const outPortName = hall.entry === 0 ? 'hall-port-1-upper-closure' : 'hall-port--1-upper-closure';
      const showIncoming = dist < hall.end - 35;
      const showOutgoing = dist >= start + 35;
      const approaches = hall.object.getObjectByName('OriginalHallApproaches');
      if (approaches) {
        const inc = approaches.getObjectByName(incomingName);
        const out = approaches.getObjectByName(outgoingName);
        if (inc) inc.visible = showIncoming;
        if (out) out.visible = showOutgoing;
      }
      const repairs = hall.object.getObjectByName('hall-connector-repairs');
      if (repairs) {
        const inPort = repairs.getObjectByName(inPortName);
        const outPort = repairs.getObjectByName(outPortName);
        if (inPort) inPort.visible = showIncoming;
        if (outPort) outPort.visible = showOutgoing;
      }
    }
  }

  debugCounts(): { modules: number; halls: number; through: number } {
    return { modules: this.modules.length, halls: this.hallInstances.size, through: this.materializedThrough };
  }
}

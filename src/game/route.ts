import { Vector3 } from 'three';
import { GAME, ROUTE } from '../config/rules';
import { APPROACH_NEAR, FLOAT_CORRIDOR_MACHINE } from '../config/native-corridors';

const UP = new Vector3(0, 1, 0);

export class SeededRandom {
  private state: number;

  constructor(seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  rangeInt(min: number, maxExclusive: number): number {
    return min + Math.floor(this.next() * (maxExclusive - min));
  }
}

function normalize(v: Vector3): Vector3 {
  const length = v.length();
  if (length < 1e-8) return new Vector3();
  return v.multiplyScalar(1 / length);
}

function roundYaw(v: Vector3): Vector3 {
  const out = new Vector3(v.x, 0, v.z);
  return normalize(out);
}

function rotateY(v: Vector3, angle: number): Vector3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return new Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

export interface RouteSection {
  start: number;
  length: number;
  points: Vector3[];
  lengths: number[];
  corridor: boolean;
  hallPosition: Vector3;
  hallYaw: number;
  entry: number;
  corridorSide: number;
  nextEntry: number;
  leadingCover: number;
  trailingCover: number;
}

export interface RouteSample {
  position: Vector3;
  forward: Vector3;
}

export class RouteWorld {
  readonly sections: RouteSection[] = [];
  readonly rng: SeededRandom;
  distance = 0;
  hallsPassed = 0;
  selectedEntry = -1;
  nextEntryChoice = -1;
  lastCorridorDistance = 0;
  openingLength = 0;
  builtDistance = 0;

  private endPosition = new Vector3();
  private endForward = new Vector3(0, 0, -1);

  constructor(seed?: number) {
    this.rng = new SeededRandom(seed);
    this.reset();
  }

  get forward(): Vector3 {
    return this.heading(this.distance);
  }

  get left(): Vector3 {
    return new Vector3().crossVectors(this.forward, UP);
  }

  get openingStart(): Vector3 {
    return this.position(-this.openingLength);
  }

  get controlsLocked(): boolean {
    return !this.canControl(this.distance);
  }

  advance(distance: number): void {
    const previous = this.distance;
    this.distance += Math.max(0, distance);
    this.ensureRoute(this.distance + ROUTE.visibleAhead + 80);
    for (const section of this.sections) {
      if (!section.corridor && section.start >= 0 && previous < section.start + section.length && this.distance >= section.start + section.length) {
        this.hallsPassed++;
      }
    }
    const current = this.find(this.distance);
    if (current && !current.corridor && current.start >= 0) this.selectedEntry = current.entry;
  }

  /** Original PresidentRouteWorld.Stream retention rule. Keep the immediate
   * predecessor so RunBounds can still evaluate both connector ends. */
  pruneBehind(): void {
    while (this.sections.length > 2 && this.sections[1].start + this.sections[1].length < this.distance - ROUTE.retainedBehind - 40) this.sections.shift();
  }
  prepareContent(through: number): void { this.ensureRoute(through); }

  reset(): void {
    this.sections.length = 0;
    this.distance = 0;
    this.hallsPassed = 0;
    this.selectedEntry = -1;
    this.nextEntryChoice = -1;
    this.builtDistance = 0;
    const scale = ROUTE.openingHallUniformScale;
    const opening = ROUTE.openingPath.map((point) => new Vector3(point[0] * scale, point[1] * scale, point[2] * scale));
    const first = this.add(opening, false);
    this.openingLength = first.length;
    first.start = -this.openingLength;
    this.builtDistance = 0;
    first.hallPosition.set(0, 0, 0);
    first.hallYaw = 0;
    this.ensureRoute(ROUTE.visibleAhead + 80);
  }

  position(distance: number): Vector3 {
    return this.sample(distance).position;
  }

  heading(distance: number): Vector3 {
    return this.sample(distance).forward;
  }

  sample(distance: number): RouteSample {
    const section = this.find(distance);
    if (!section) return { position: new Vector3(), forward: new Vector3(0, 0, -1) };
    if (distance < section.start) {
      const forward = normalize(new Vector3().subVectors(section.points[1], section.points[0]));
      const position = section.points[0].clone().addScaledVector(forward, distance - section.start);
      return { position, forward };
    }
    const local = Math.min(Math.max(distance - section.start, 0), section.length);
    let index = 1;
    while (index < section.lengths.length - 1 && section.lengths[index] < local) index++;
    const from = section.lengths[index - 1];
    const to = section.lengths[index];
    const t = to - from < 1e-8 ? 0 : (local - from) / (to - from);
    const position = section.points[index - 1].clone().lerp(section.points[index], t);
    const forward = normalize(new Vector3().subVectors(section.points[index], section.points[index - 1]));
    return { position, forward };
  }

  fromVirtual(point: Vector3): Vector3 {
    const distance = -point.z;
    const position = this.position(distance);
    const heading = this.heading(distance);
    const left = new Vector3().crossVectors(heading, UP);
    return position
      .clone()
      .addScaledVector(left, point.x * ROUTE.laneScale)
      .addScaledVector(UP, point.y * ROUTE.obstacleUniformScale);
  }

  canControl(distance: number): boolean {
    if (ROUTE.useLegacyStraightCorridors) {
      const bounds = this.runBounds(distance);
      return bounds != null && distance >= bounds.start && distance < bounds.end;
    }
    const section = this.find(distance);
    return section != null && section.corridor && distance >= section.start + 8 && distance < section.start + section.length - 24;
  }

  canSpawn(distance: number, radius: number): boolean {
    this.ensureRoute(distance + radius + 40);
    if (ROUTE.useLegacyStraightCorridors) {
      const bounds = this.runBounds(distance);
      if (!bounds) return false;
      return distance - radius >= bounds.start + GAME.maxSpeed * ROUTE.exitReactionSeconds && distance + radius < bounds.end;
    }
    const section = this.find(distance);
    return section != null && section.corridor && distance - radius >= section.start + 28 && distance + radius < section.start + section.length - 40;
  }

  canPlaceCoin(distance: number): boolean {
    this.ensureRoute(distance + 40);
    const bounds = this.runBounds(distance);
    return bounds != null && distance >= bounds.start + 1 && distance < bounds.end - 1;
  }

  isConnectorCoinZone(distance: number): boolean {
    if (!this.canPlaceCoin(distance)) return false;
    const section = this.find(distance);
    if (!section) return false;
    return !section.corridor || distance < section.start + 36 || distance > section.start + section.length - 36;
  }

  find(distance: number): RouteSection | null {
    for (let i = this.sections.length - 1; i >= 0; i--) {
      if (distance >= this.sections[i].start - 0.001) return this.sections[i];
    }
    return this.sections.length > 0 ? this.sections[0] : null;
  }

  private runBounds(distance: number): { start: number; end: number } | null {
    const section = this.find(distance);
    if (!section) return null;
    if (ROUTE.nativeTransitionLength > 0) {
      if (!section.corridor) return null;
      const bounds = {
        start: section.start + section.leadingCover + ROUTE.nativeTransitionLength,
        end: section.start + section.length - section.trailingCover - ROUTE.nativeTransitionLength,
      };
      const machine = FLOAT_CORRIDOR_MACHINE;
      const near = (machine.nearZ - APPROACH_NEAR) * ROUTE.hallUniformScale;
      const far = (machine.farZ - APPROACH_NEAR) * ROUTE.hallUniformScale;
      const passages: Array<{ start: number; end: number }> = [];
      if (section.nextEntry === 1) {
        const hallStart = section.start + section.length;
        passages.push({ start: hallStart - far - machine.centeringLead, end: hallStart - near + machine.clearanceTail });
      }
      const before = this.sections[this.sections.indexOf(section) - 1];
      if (before && !before.corridor && before.start >= 0 && before.entry === 0) {
        passages.push({ start: section.start + near - machine.centeringLead, end: section.start + far + machine.clearanceTail });
      }
      // Split the ordinary playable interval around the fixed native prop.
      // Spawns/coins use these same bounds, so none invite a side-lane detour
      // during centering and the normal reaction gap resumes afterwards.
      for (const passage of passages) {
        if (distance >= passage.start && distance < passage.end) return null;
        if (distance < passage.start) bounds.end = Math.min(bounds.end, passage.start);
        else bounds.start = Math.max(bounds.start, passage.end);
      }
      return bounds;
    }
    const index = this.sections.indexOf(section);
    const before = index > 0 ? this.sections[index - 1] : null;
    const after = index + 1 < this.sections.length ? this.sections[index + 1] : null;
    if (section.corridor) {
      let start = section.start + section.leadingCover + ROUTE.turnControlBuffer;
      let end = section.start + section.length - section.trailingCover - ROUTE.turnControlBuffer;
      if (before && !before.corridor && before.start >= 0) {
        start = before.start + before.length - (before.lengths[before.lengths.length - 1] - before.lengths[before.lengths.length - 2]) + ROUTE.turnControlBuffer;
      }
      if (after && !after.corridor && after.start >= 0) {
        end = after.start + after.lengths[1] - ROUTE.turnControlBuffer;
      }
      return { start, end };
    }
    if (section.start < 0) return null;
    const local = distance - section.start;
    const first = section.lengths[1];
    const last = section.lengths[section.lengths.length - 1] - section.lengths[section.lengths.length - 2];
    if (local <= first && before && before.corridor) {
      return {
        start: before.start + before.leadingCover + ROUTE.turnControlBuffer,
        end: section.start + first - ROUTE.turnControlBuffer,
      };
    }
    if (local >= section.length - last && after && after.corridor) {
      return {
        start: section.start + section.length - last + ROUTE.turnControlBuffer,
        end: after.start + after.length - after.trailingCover - ROUTE.turnControlBuffer,
      };
    }
    return null;
  }

  private add(points: Vector3[], corridor: boolean): RouteSection {
    const lengths = new Array<number>(points.length).fill(0);
    for (let i = 1; i < points.length; i++) {
      lengths[i] = lengths[i - 1] + points[i].distanceTo(points[i - 1]);
    }
    const length = lengths[lengths.length - 1];
    const section: RouteSection = {
      start: this.builtDistance,
      length,
      points,
      lengths,
      corridor,
      hallPosition: new Vector3(),
      hallYaw: 0,
      entry: 0,
      corridorSide: 0,
      nextEntry: 0,
      leadingCover: 0,
      trailingCover: 0,
    };
    this.sections.push(section);
    this.builtDistance += length;
    this.endPosition = points[points.length - 1].clone();
    this.endForward = normalize(new Vector3().subVectors(points[points.length - 1], points[points.length - 2]));
    return section;
  }

  private ensureRoute(through: number): void {
    while (this.builtDistance < through) {
      const last = this.sections[this.sections.length - 1];
      if (last.corridor) {
        this.addHub();
      } else {
        const side = last.start < 0 ? ROUTE.openingCorridorSide : last.entry === 0 ? 0 : 1;
        const nextEntry = this.nextEntryChoice < 0 ? this.rng.rangeInt(0, 2) : Math.min(1, Math.max(0, this.nextEntryChoice));
        this.nextEntryChoice = -1;
        const leading = (side === 0 ? ROUTE.leftCorridorTail : ROUTE.rightCorridorTail) * (last.start < 0 ? ROUTE.openingHallUniformScale : ROUTE.hallUniformScale);
        const trailing = (nextEntry === 0 ? ROUTE.leftEntryHead : ROUTE.rightEntryHead) * ROUTE.hallUniformScale;
        const minimum = Math.ceil((ROUTE.minimumCorridorDistance - leading - trailing) / ROUTE.moduleLength);
        const maximum = Math.floor((ROUTE.maximumCorridorDistance - leading - trailing) / ROUTE.moduleLength);
        this.lastCorridorDistance = leading + this.rng.rangeInt(minimum, maximum + 1) * ROUTE.moduleLength + trailing;
        const corridor = this.add(
          [this.endPosition.clone(), this.endPosition.clone().addScaledVector(this.endForward, this.lastCorridorDistance)],
          true,
        );
        corridor.corridorSide = side;
        corridor.nextEntry = nextEntry;
        corridor.leadingCover = leading;
        corridor.trailingCover = trailing;
      }
    }
  }

  private addHub(): void {
    const last = this.sections[this.sections.length - 1];
    const entry = last.nextEntry;
    const source = entry === 0 ? ROUTE.leftHallPath : ROUTE.rightHallPath;
    if (!source || source.length < 3) throw new Error('President hall routes were not installed');
    const scale = ROUTE.hallUniformScale;
    const localForward = roundYaw(new Vector3(source[1][0] - source[0][0], 0, source[1][2] - source[0][2]));
    const endForward = roundYaw(this.endForward);
    const yaw = Math.atan2(endForward.x, endForward.z) - Math.atan2(localForward.x, localForward.z);
    const origin = this.endPosition.clone().sub(rotateY(new Vector3(source[0][0] * scale, source[0][1] * scale, source[0][2] * scale), yaw));
    const world = source.map((point) => {
      const local = new Vector3(point[0] * scale, point[1] * scale, point[2] * scale);
      return origin.clone().add(rotateY(local, yaw));
    });
    const section = this.add(world, false);
    section.hallPosition.copy(origin);
    section.hallYaw = yaw;
    section.entry = entry;
  }
}

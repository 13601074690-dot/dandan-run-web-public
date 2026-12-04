import { Group, Material, Mesh, Scene, type Camera, type WebGLRenderer } from 'three';
import { TREASURE_BOX } from '../config/treasure-box';
import { TreasureVisibility, type TreasureVisibilityItem } from './treasure-visibility';
import type { CoinEntity, ObstacleEntity, RunModel } from '../game/model';
import type { RouteWorld } from '../game/route';
import { createCoinVisual, createCollapseCrates, createObstacleVisual, type CollapseCrates } from './props';
import { placeOnRoute } from './coords';
import { selectedOriginalCollapseBake, sampleOriginalCollapse } from './native-collapse-bakes';
import { sampleOriginalCoin } from './native-obstacles';
import { createTreasureBox, type TreasureBoxVisual } from './treasure-box';
import { SafeObstacleVisual } from './safe-obstacle';
import { DemulanChariotVisual } from './demulan-chariot';
import { ForkliftObstacleVisual } from './forklift';
import { attachObstacleOutlines } from './obstacle-ink';
import { attachObstacleZone, disposeObstacleZone, updateObstacleZone, type ObstacleZoneHandle } from './obstacle-zones';

/** 角色通过障碍后，身后障碍淡化至 30% 不透明度，便于观察前方与周边障碍分布。 */
const PASSED_OBSTACLE_OPACITY = 0.30;
const PASSED_OBSTACLE_TRIGGER = 0.55;

interface FadeEntry {
  mesh: Mesh;
  cloned: Material[];
  baseOpacities: number[];
}

interface ObstacleView {
  group: Group;
  collapse?: CollapseCrates;
  treasure?: TreasureBoxVisual;
  safe?: SafeObstacleVisual;
  chariot?: DemulanChariotVisual;
  forklift?: ForkliftObstacleVisual;
  zone?: ObstacleZoneHandle;
  fadeAlpha: number;
  fadeEntries: FadeEntry[] | null;
}

interface CoinView {
  group: Group;
  createdAt: number;
}

export class GameVisuals {
  private readonly obstacleViews = new Map<number, ObstacleView>();
  private readonly coinViews = new Map<number, CoinView>();
  private visibility: TreasureVisibility | null = null;
  private visibilityRenderer: WebGLRenderer | null = null;
  private lastSyncNow = 0;
  private rageHideObstacles = false;

  constructor(
    private readonly scene: Scene,
    private readonly route: RouteWorld,
  ) {}

  setRageHideObstacles(hide: boolean): void {
    if (this.rageHideObstacles === hide) return;
    this.rageHideObstacles = hide;
    for (const view of this.obstacleViews.values()) view.group.visible = !hide;
    for (const view of this.coinViews.values()) view.group.visible = !hide;
  }

  sync(model: RunModel, now: number): void {
    const dt = this.lastSyncNow > 0 ? Math.min(0.1, Math.max(0, now - this.lastSyncNow)) : 0.016;
    this.lastSyncNow = now;
    const runnerDistance = this.route.distance;
    const liveObstacles = new Set<number>();
    for (const obstacle of model.obstacles) {
      liveObstacles.add(obstacle.id);
      let view = this.obstacleViews.get(obstacle.id);
      if (!view) {
        view = this.createObstacleView(obstacle);
        this.obstacleViews.set(obstacle.id, view);
      }
      if (view.collapse && obstacle.collapse) {
        this.animateCollapse(view.collapse, obstacle, now);
      }
      if (view.treasure) {
        const start = obstacle.treasure?.startedAt;
        view.treasure.sample(start == null ? -1 : now - start, now, obstacle.treasure?.outcome);
      }
      if (view.safe && obstacle.safe) {
        const start = obstacle.safe.startedAt;
        view.safe.sample(start == null ? -1 : now - start, obstacle.safe.quality, obstacle.distance - runnerDistance);
      }
      if (view.chariot && obstacle.chariot) {
        placeOnRoute(view.group, this.route, obstacle.x, obstacle.distance);
      }
      const passed = obstacle.chariot
        ? (obstacle.chariot.hitRunner || obstacle.distance < runnerDistance - PASSED_OBSTACLE_TRIGGER)
        : obstacle.distance < runnerDistance - PASSED_OBSTACLE_TRIGGER;
      this.updatePassedFade(view, passed, dt, obstacle.chariot?.hitRunner ? 0.14 : PASSED_OBSTACLE_OPACITY);
      if (view.chariot && obstacle.chariot) {
        view.chariot.sample(obstacle.chariot, now, obstacle.distance - runnerDistance, view.fadeAlpha);
      }
      if (view.forklift && obstacle.forklift) {
        view.forklift.sample(obstacle.forklift, now);
      }
      updateObstacleZone(view.zone, obstacle, now, view.fadeAlpha);
    }
    for (const [id, view] of this.obstacleViews) {
      if (liveObstacles.has(id)) continue;
      this.disposeFadeEntries(view);
      disposeObstacleZone(view.zone);
      this.scene.remove(view.group);
      view.treasure?.dispose();
      view.safe?.dispose();
      view.chariot?.dispose();
      view.forklift?.dispose();
      this.obstacleViews.delete(id);
    }

    const liveCoins = new Set<number>();
    for (const coin of model.coins) {
      if (coin.collected) continue;
      liveCoins.add(coin.id);
      let view = this.coinViews.get(coin.id);
      if (!view) {
        view = this.createCoinView(coin, now);
        this.coinViews.set(coin.id, view);
      }
      sampleOriginalCoin(view.group, now - view.createdAt, coin.phase);
    }
    for (const [id, view] of this.coinViews) {
      if (liveCoins.has(id)) continue;
      this.scene.remove(view.group);
      this.coinViews.delete(id);
    }
  }

  private createObstacleView(obstacle: ObstacleEntity): ObstacleView {
    let group: Group;
    let collapse: CollapseCrates | undefined;
    let treasure: TreasureBoxVisual | undefined;
    let safe: SafeObstacleVisual | undefined;
    let chariot: DemulanChariotVisual | undefined;
    let forklift: ForkliftObstacleVisual | undefined;
    if (obstacle.visual === 'collapse') {
      collapse = createCollapseCrates();
      group = collapse.group;
    } else if (obstacle.visual === 'lowCase') {
      treasure = createTreasureBox();
      group = treasure.group;
    } else if (obstacle.visual === 'safeSmall' || obstacle.visual === 'safeLarge') {
      safe = new SafeObstacleVisual(obstacle.visual);
      group = safe.group;
    } else if (obstacle.visual === 'demulanChariot') {
      chariot = new DemulanChariotVisual();
      group = chariot.group;
    } else if (obstacle.visual === 'highFrame') {
      forklift = new ForkliftObstacleVisual(obstacle.forklift);
      group = forklift.group;
    } else {
      group = createObstacleVisual(obstacle.visual, obstacle.x > 0);
    }
    group.name = `obstacle-${obstacle.type}-${obstacle.id}`;
    attachObstacleOutlines(group);
    const zone = attachObstacleZone(group, obstacle);
    placeOnRoute(group, this.route, obstacle.x, obstacle.distance);
    group.visible = !this.rageHideObstacles;
    this.scene.add(group);
    return { group, collapse, treasure, safe, chariot, forklift, zone, fadeAlpha: 1, fadeEntries: null };
  }

  private ensureFadeEntries(view: ObstacleView): FadeEntry[] {
    if (view.fadeEntries) return view.fadeEntries;
    const entries: FadeEntry[] = [];
    view.group.traverse((obj) => {
      if (!(obj instanceof Mesh) || !obj.material || obj.name.startsWith('fx-')) return;
      const isArray = Array.isArray(obj.material);
      const originals = isArray ? obj.material : [obj.material];
      const cloned: Material[] = [];
      const baseOpacities: number[] = [];
      for (const mat of originals) {
        const copy = mat.clone();
        copy.transparent = true;
        copy.depthWrite = false;
        cloned.push(copy);
        baseOpacities.push(typeof mat.opacity === 'number' ? mat.opacity : 1);
      }
      obj.material = isArray ? cloned : cloned[0];
      entries.push({ mesh: obj, cloned, baseOpacities });
    });
    view.fadeEntries = entries;
    return entries;
  }

  private updatePassedFade(view: ObstacleView, passed: boolean, dt: number, passedOpacity = PASSED_OBSTACLE_OPACITY): void {
    const target = passed ? passedOpacity : 1;
    if (!passed && view.fadeEntries === null) return;
    const next = view.fadeAlpha + (target - view.fadeAlpha) * (1 - Math.exp(-dt * 16));
    const alpha = Math.abs(next - target) < 0.008 ? target : next;
    if (Math.abs(alpha - view.fadeAlpha) < 0.002 && view.fadeEntries !== null) return;
    view.fadeAlpha = alpha;
    const entries = this.ensureFadeEntries(view);
    for (const entry of entries) {
      for (let i = 0; i < entry.cloned.length; i++) {
        const mat = entry.cloned[i];
        mat.opacity = entry.baseOpacities[i] * alpha;
        mat.depthWrite = alpha > 0.96;
      }
    }
  }

  private disposeFadeEntries(view: ObstacleView): void {
    if (!view.fadeEntries) return;
    for (const entry of view.fadeEntries) {
      for (const mat of entry.cloned) mat.dispose();
    }
    view.fadeEntries = null;
  }

  observeTreasure(model: RunModel, renderer: WebGLRenderer, camera: Camera, now: number): void {
    this.visibility ??= new TreasureVisibility();
    this.visibilityRenderer = renderer;
    const items: TreasureVisibilityItem[]=[];
    for(const entity of model.obstacles) {
      const state=entity.treasure ?? entity.safe;
      if(!state || state.startedAt!==null || state.seen)continue;
      const ahead=entity.distance-this.route.distance;
      if(ahead<0 || ahead>TREASURE_BOX.visibilityProbeRange)continue;
      const view=this.obstacleViews.get(entity.id);
      if(view?.treasure)items.push({entity,group:view.group});
      else if(view?.safe)items.push({entity,group:view.group,proxyLocal:view.safe.visibilityProxy});
    }
    this.visibility.observe(renderer,camera,items,now);
  }

  private createCoinView(coin: CoinEntity, now: number): CoinView {
    const group = createCoinVisual();
    group.name = `coin-${coin.id}`;
    placeOnRoute(group, this.route, coin.x, coin.distance, coin.y);
    group.visible = !this.rageHideObstacles;
    this.scene.add(group);
    return { group, createdAt: now };
  }

  private animateCollapse(collapse: CollapseCrates, obstacle: ObstacleEntity, now: number): void {
    const state = obstacle.collapse;
    if (!state) return;
    if (state.phase === 'stacked') return;
    sampleOriginalCollapse(collapse, selectedOriginalCollapseBake(state.sourceLane, state.targetLane), now - state.startedAt);
  }

  clear(): void {
    this.lastSyncNow = 0;
    this.rageHideObstacles = false;
    if(this.visibility && this.visibilityRenderer)this.visibility.dispose(this.visibilityRenderer);
    this.visibility=null;this.visibilityRenderer=null;
    for (const view of this.obstacleViews.values()) {
      this.disposeFadeEntries(view);
      disposeObstacleZone(view.zone);
      this.scene.remove(view.group);
      view.treasure?.dispose();
      view.safe?.dispose();
      view.chariot?.dispose();
      view.forklift?.dispose();
    }
    for (const view of this.coinViews.values()) this.scene.remove(view.group);
    this.obstacleViews.clear();
    this.coinViews.clear();
  }

  debugCounts(): { obstacles: number; coins: number } {
    return { obstacles: this.obstacleViews.size, coins: this.coinViews.size };
  }
}

import {
  BACKPACK_PLACEHOLDER,
  COLLECTIBLE_BY_ID,
  COLLECTIBLES_BY_QUALITY,
  SAFE_COLLECTIBLE_RULES,
  type CollectibleSpec,
} from '../config/safe-collectibles';
import type { SafeQuality, SafeVisual } from '../config/safe-obstacles';
import type { RunnerProbe } from './box-loot';
import type { ObstacleEntity } from './model';

export interface CollectibleBubble {
  id: number;
  item: CollectibleSpec;
  x: number;
  startY: number;
  y: number;
  distance: number;
  born: number;
  safeId: number;
  warned?: boolean;
}

export type CollectibleEvent =
  | { type: 'spawn'; bubble: CollectibleBubble }
  | { type: 'collect'; bubble: CollectibleBubble; usedSlots: number; capacity: number }
  | { type: 'backpack-full'; bubble: CollectibleBubble; usedSlots: number; capacity: number };

/**
 * 保险箱收集品与占位背包状态：
 * - 保险箱打开时在箱内生成对应品质的收集品泡泡，从箱中由小变大浮出并悬停在上方等待跳起拾取。
 * - 金 / 紫收集品直接加分，不占背包；红色品质收集品按占格数（1,2,3,4,6,8,9,12）计入背包容量。
 */
export class SafeCollectibles {
  readonly bubbles: CollectibleBubble[] = [];
  readonly backpackItems: CollectibleSpec[] = [];
  readonly capacity: number = BACKPACK_PLACEHOLDER.capacity;
  usedSlots = 0;
  clock = 0;
  /** 测试 / 调试：强制下一个保险箱产出的收集品编号（如 'G04' / 'P01' / 'R05'）。 */
  forceNextId: string | null = null;
  private nextId = 0;
  private seenSafes = new WeakSet<ObstacleEntity>();
  private readonly events: CollectibleEvent[] = [];

  reset(): void {
    this.bubbles.length = 0;
    this.backpackItems.length = 0;
    this.usedSlots = 0;
    this.clock = 0;
    this.nextId = 0;
    this.seenSafes = new WeakSet();
    this.events.length = 0;
    this.forceNextId = null;
  }

  private pickItem(quality: SafeQuality, roll: number): CollectibleSpec {
    if (this.forceNextId) {
      const forced = COLLECTIBLE_BY_ID.get(this.forceNextId);
      this.forceNextId = null;
      if (forced) return forced;
    }
    const pool = COLLECTIBLES_BY_QUALITY[quality];
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(roll * pool.length)));
    return pool[idx];
  }

  /** 保险箱门开始弹开时触发：绑定具体收集品并在保险箱上方生成浮出泡泡。 */
  safeOpened(safe: ObstacleEntity, quality: SafeQuality, roll = Math.random()): CollectibleBubble | null {
    if (this.seenSafes.has(safe)) return null;
    if (safe.visual !== 'safeSmall' && safe.visual !== 'safeLarge') return null;
    this.seenSafes.add(safe);
    const visual: SafeVisual = safe.visual;
    const item = this.pickItem(quality, roll);
    if (safe.safe) {
      safe.safe.quality = item.quality;
      safe.safe.itemId = item.id;
    }
    const bubble: CollectibleBubble = {
      id: ++this.nextId,
      item,
      x: safe.x,
      startY: SAFE_COLLECTIBLE_RULES.startHeight[visual],
      y: SAFE_COLLECTIBLE_RULES.hoverHeight[visual],
      distance: safe.distance,
      born: this.clock,
      safeId: safe.id,
    };
    this.bubbles.push(bubble);
    this.events.push({ type: 'spawn', bubble });
    return bubble;
  }

  update(dt: number, probe: RunnerProbe): void {
    this.clock += dt;
    const d = probe.distance;
    const r2 = SAFE_COLLECTIBLE_RULES.pickupRadius ** 2;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (d - b.distance > 6) {
        this.bubbles.splice(i, 1);
        continue;
      }
      const top = probe.feetY + probe.height;
      const dy = b.y - Math.min(top, Math.max(probe.feetY + 0.3, b.y));
      if ((b.x - probe.lateral) ** 2 + dy ** 2 + (b.distance - d) ** 2 > r2) continue;

      if (b.item.quality === 'red' && b.item.slots > 0) {
        if (this.usedSlots + b.item.slots > this.capacity) {
          if (!b.warned) {
            b.warned = true;
            this.events.push({ type: 'backpack-full', bubble: b, usedSlots: this.usedSlots, capacity: this.capacity });
          }
          continue;
        }
        this.usedSlots += b.item.slots;
        this.backpackItems.push(b.item);
      }

      this.bubbles.splice(i, 1);
      this.events.push({ type: 'collect', bubble: b, usedSlots: this.usedSlots, capacity: this.capacity });
    }
  }

  drain(): CollectibleEvent[] {
    return this.events.splice(0);
  }

  snapshot() {
    return {
      usedSlots: this.usedSlots,
      capacity: this.capacity,
      backpackCount: this.backpackItems.length,
      backpackIds: this.backpackItems.map((it) => it.id),
      bubbles: this.bubbles.map((b) => ({
        id: b.id,
        itemId: b.item.id,
        quality: b.item.quality,
        x: b.x,
        y: b.y,
        distance: +b.distance.toFixed(1),
      })),
    };
  }
}

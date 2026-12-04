import { BADGE_STYLE } from '../config/lobby-fx';
import { detectMobileGpuDevice } from '../config/space-city-lighting';
import type { BadgeFit, BadgeView, PropTurntables } from './prop-turntables';

export type { BadgeFit, BadgeView } from './prop-turntables';

/**
 * Pure 2D-canvas turntable renderer backed by pre-baked WebP sprite atlases.
 *
 * Uses zero WebGL contexts so mobile GPUs avoid offscreen GL context switching
 * and per-frame outline shader/readback work while matching PropBadgeRenderer's
 * framing, comic outline, spin rate, and reduced-motion/still behavior.
 */
const IS_MOBILE_BADGE = detectMobileGpuDevice();
const MAX_DPR = IS_MOBILE_BADGE ? 1.5 : 2.5;
const TARGET_BADGE_FPS = IS_MOBILE_BADGE ? 15 : BADGE_STYLE.fps;
const LARGE_PIXEL_THRESHOLD = 220;
/** Must match `BAKE_FILL` in tools/bake-prop-icons.mjs. */
const BAKE_FILL = 0.75;

interface ManifestPropEntry {
  icon: string;
  spin: string;
  frameSize: number;
  spinLg?: string;
  frameSizeLg?: number;
}

interface PropsManifest {
  version: number;
  cols: number;
  rows: number;
  frames: number;
  startAngle: number;
  props: Record<string, ManifestPropEntry>;
}

interface LoadedAtlas {
  source: ImageBitmap | HTMLImageElement;
  isBitmap: boolean;
  cols: number;
  rows: number;
  frames: number;
  frameSize: number;
  startAngle: number;
}

interface DrawMemo {
  key: string;
  source: ImageBitmap | HTMLImageElement;
  frame: number;
  pixels: number;
  ringRatio: number;
}

function assetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const clean = relPath.startsWith('/') ? relPath.slice(1) : relPath;
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}

function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export class SpriteTurntables implements PropTurntables {
  private readonly views: BadgeView[] = [];
  private readonly memo = new WeakMap<BadgeView, DrawMemo>();
  private readonly atlasPromises = new Map<string, Promise<LoadedAtlas | null>>();
  private readonly loadedAtlases = new Map<string, LoadedAtlas>();
  private readonly failedVariants = new Set<string>();
  private readonly resizeObserver: ResizeObserver | null;

  private manifestPromise: Promise<PropsManifest | null> | null = null;
  private manifestData: PropsManifest | null = null;
  private frame = 0;
  private last = 0;
  private running = false;
  private reduced = false;
  private warmScheduled = false;
  private disposed = false;

  onReadyChange: ((view: BadgeView) => void) | null = null;

  constructor() {
    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
        for (const entry of entries) {
          const view = this.views.find((candidate) => candidate.canvas === entry.target);
          if (view) this.measure(view);
        }
      })
      : null;
    void this.ensureManifest();
  }

  get available(): boolean {
    return !this.disposed;
  }

  attach(canvas: HTMLCanvasElement, ring: HTMLElement, fit: BadgeFit): BadgeView {
    const view: BadgeView = {
      canvas,
      ring,
      fit,
      context: canvas.getContext('2d'),
      pixels: 0,
      scale: 1,
      ringRatio: 1 / 1.5,
      key: null,
      angle: BADGE_STYLE.startAngle,
      enabled: false,
      dirty: true,
      ready: false,
    };
    this.views.push(view);
    this.measure(view);
    this.resizeObserver?.observe(canvas);
    return view;
  }

  setKey(view: BadgeView, key: string | null, angle: number = BADGE_STYLE.startAngle): void {
    if (view.key === key) return;
    view.key = key;
    view.angle = angle;
    view.dirty = true;
    this.memo.delete(view);
    this.setReady(view, false);
    view.context?.clearRect(0, 0, view.canvas.width, view.canvas.height);
    if (key) {
      const wantLg = view.pixels > LARGE_PIXEL_THRESHOLD;
      void this.loadAtlas(key, wantLg).then(() => {
        if (!this.disposed && view.key === key) this.kick();
      });
    }
  }

  setEnabled(view: BadgeView, enabled: boolean): void {
    if (view.enabled === enabled) return;
    view.enabled = enabled;
    if (enabled) {
      this.measure(view);
      view.dirty = true;
      this.kick();
    }
  }

  setStill(view: BadgeView, still: boolean): void {
    if (!!view.still === still) return;
    view.still = still;
    view.dirty = true;
    this.kick();
  }

  setReducedMotion(reduced: boolean): void {
    if (this.reduced === reduced) return;
    this.reduced = reduced;
    for (const view of this.views) view.dirty = true;
    this.kick();
  }

  prefetch(keys: readonly string[]): void {
    for (const key of keys) {
      void this.loadAtlas(key, false, false);
    }
  }

  warm(keys: readonly string[]): void {
    if (this.warmScheduled || this.disposed) return;
    this.warmScheduled = true;
    const run = (): void => {
      if (this.disposed) return;
      for (const key of keys) {
        void this.loadAtlas(key, false, true);
      }
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2500 });
    else window.setTimeout(run, 1200);
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.last = 0;
    for (const view of this.views) {
      this.measure(view);
      view.dirty = true;
    }
    this.kick();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.resizeObserver?.disconnect();
    this.onReadyChange = null;
    for (const atlas of this.loadedAtlases.values()) {
      if (atlas.isBitmap && 'close' in atlas.source) {
        try { atlas.source.close(); } catch { /* ignore */ }
      }
    }
    this.loadedAtlases.clear();
    this.atlasPromises.clear();
    this.failedVariants.clear();
    this.views.length = 0;
  }

  private setReady(view: BadgeView, ready: boolean): void {
    if (view.ready === ready) return;
    view.ready = ready;
    this.onReadyChange?.(view);
  }

  private measure(view: BadgeView): void {
    const css = view.canvas.offsetWidth;
    if (!css) return;
    const ringWidth = view.ring.offsetWidth;
    const ringRatio = ringWidth > 0 ? ringWidth / css : 0;
    if (ringRatio > 0 && Math.abs(ringRatio - view.ringRatio) > 1e-4) {
      view.ringRatio = ringRatio;
      view.dirty = true;
      this.kick();
    }
    const pixels = Math.max(16, Math.round(css * Math.min(MAX_DPR, devicePixelRatio || 1)));
    if (pixels === view.pixels) return;
    view.pixels = pixels;
    view.scale = pixels / css;
    view.canvas.width = pixels;
    view.canvas.height = pixels;
    view.dirty = true;
    this.memo.delete(view);
    if (view.key && pixels > LARGE_PIXEL_THRESHOLD) {
      const activeKey = view.key;
      void this.loadAtlas(activeKey, true).then((atlas) => {
        if (atlas && !this.disposed && view.key === activeKey) {
          view.dirty = true;
          this.kick();
        }
      });
    }
    this.kick();
  }

  private ensureManifest(): Promise<PropsManifest | null> {
    if (this.manifestData) return Promise.resolve(this.manifestData);
    if (this.manifestPromise) return this.manifestPromise;
    this.manifestPromise = fetch(assetUrl('assets/ui/props/manifest.json'))
      .then((res) => (res.ok ? (res.json() as Promise<PropsManifest>) : null))
      .then((data) => {
        this.manifestData = data;
        return data;
      })
      .catch(() => null);
    return this.manifestPromise;
  }

  private loadAtlas(key: string, preferLg: boolean, decodeBitmap = true): Promise<LoadedAtlas | null> {
    if (this.disposed) return Promise.resolve(null);
    return this.ensureManifest().then((manifest) => {
      if (this.disposed || !manifest) return null;
      const entry = manifest.props[key];
      if (!entry) return null;

      const useLg = preferLg && !!entry.spinLg && !!entry.frameSizeLg;
      const variant = useLg ? 'lg' : 'sm';
      const cacheKey = `${key}:${variant}`;

      const cached = this.loadedAtlases.get(cacheKey);
      if (cached) return cached;
      if (this.failedVariants.has(cacheKey)) {
        if (useLg) return this.loadAtlas(key, false, decodeBitmap);
        return null;
      }

      const existing = this.atlasPromises.get(cacheKey);
      if (existing) return existing;

      const rel = useLg ? entry.spinLg! : entry.spin;
      const frameSize = useLg ? entry.frameSizeLg! : entry.frameSize;

      const pending = loadImageElement(assetUrl(rel)).then(async (img) => {
        if (!img || this.disposed) {
          this.failedVariants.add(cacheKey);
          if (useLg && !this.disposed) return this.loadAtlas(key, false, decodeBitmap);
          return null;
        }
        let source: ImageBitmap | HTMLImageElement = img;
        let isBitmap = false;
        if (decodeBitmap && typeof createImageBitmap === 'function') {
          try {
            source = await createImageBitmap(img);
            isBitmap = true;
          } catch {
            source = img;
            isBitmap = false;
          }
        }
        if (this.disposed) {
          if (isBitmap && 'close' in source) {
            try { source.close(); } catch { /* ignore */ }
          }
          return null;
        }
        const atlas: LoadedAtlas = {
          source,
          isBitmap,
          cols: manifest.cols || 6,
          rows: manifest.rows || 4,
          frames: manifest.frames || 24,
          frameSize,
          startAngle: typeof manifest.startAngle === 'number' ? manifest.startAngle : BADGE_STYLE.startAngle,
        };
        this.loadedAtlases.set(cacheKey, atlas);
        return atlas;
      });

      this.atlasPromises.set(cacheKey, pending);
      return pending;
    });
  }

  private resolveAtlasForView(view: BadgeView): LoadedAtlas | null {
    const key = view.key;
    if (!key) return null;
    const wantLg = view.pixels > LARGE_PIXEL_THRESHOLD;
    if (wantLg) {
      const lg = this.loadedAtlases.get(`${key}:lg`);
      if (lg) return lg;
      // Trigger lazy lg load if entry exists; use sm in the meantime if already cached.
      if (!this.failedVariants.has(`${key}:lg`) && !this.atlasPromises.has(`${key}:lg`)) {
        void this.loadAtlas(key, true).then((atlas) => {
          if (atlas && !this.disposed && view.key === key) {
            view.dirty = true;
            this.kick();
          }
        });
      }
    }
    return this.loadedAtlases.get(`${key}:sm`) ?? null;
  }

  private kick(): void {
    if (!this.running || this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = 0;
    if (!this.running || this.disposed) return;

    const due = now - this.last >= 1000 / TARGET_BADGE_FPS - 2;
    const dt = due && this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    if (due) this.last = now;

    let spinning = false;
    for (const view of this.views) {
      if (!view.enabled || !view.key) continue;
      if (view.pixels <= 0) this.measure(view);
      const atlas = this.resolveAtlasForView(view);
      if (!atlas) {
        if (!this.atlasPromises.has(`${view.key}:sm`) && !this.failedVariants.has(`${view.key}:sm`)) {
          void this.loadAtlas(view.key, view.pixels > LARGE_PIXEL_THRESHOLD).then((loaded) => {
            if (loaded && !this.disposed && view.key) {
              view.dirty = true;
              this.kick();
            }
          });
        }
        continue;
      }
      if (!this.reduced && !view.still) {
        spinning = true;
        if (due) {
          view.angle += BADGE_STYLE.spin * dt;
          view.dirty = true;
        }
      }
      if (view.dirty) this.draw(view, atlas);
    }

    if (spinning) this.frame = requestAnimationFrame(this.tick);
  };

  private draw(view: BadgeView, atlas: LoadedAtlas): void {
    const ctx = view.context;
    if (!ctx || view.pixels <= 0 || !view.key) return;

    const frames = atlas.frames;
    const idx = ((Math.floor(((view.angle - atlas.startAngle) / (Math.PI * 2)) * frames) % frames) + frames) % frames;

    const prev = this.memo.get(view);
    if (
      prev
      && prev.key === view.key
      && prev.source === atlas.source
      && prev.frame === idx
      && prev.pixels === view.pixels
      && Math.abs(prev.ringRatio - view.ringRatio) < 1e-4
    ) {
      view.dirty = false;
      this.setReady(view, true);
      return;
    }

    const col = idx % atlas.cols;
    const row = Math.floor(idx / atlas.cols);
    const fs = atlas.frameSize;
    const sx = col * fs;
    const sy = row * fs;

    const w = view.pixels;
    const targetFill = view.fit.overhang * view.ringRatio;
    const scale = targetFill / BAKE_FILL;
    const dw = w * scale;
    const dh = w * scale;
    const dx = (w - dw) * 0.5;
    const dy = (w - dh) * 0.5 - view.fit.lift * view.ringRatio * w;

    ctx.clearRect(0, 0, w, w);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(atlas.source, sx, sy, fs, fs, dx, dy, dw, dh);

    this.memo.set(view, {
      key: view.key,
      source: atlas.source,
      frame: idx,
      pixels: w,
      ringRatio: view.ringRatio,
    });
    view.dirty = false;
    this.setReady(view, true);
  }
}

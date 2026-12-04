/**
 * Contract between MenuUi and the select-screen prop turntables (v0.15).
 *
 * The WebGL implementation lives in ./prop-badges.ts and pulls in three.js,
 * so MenuUi only depends on this file: the game injects PropBadgeRenderer,
 * while the pure-UI entry (/ui.html) keeps its no-3D contract and gets
 * GlyphTurntables, which leaves every disc on its glyph fallback.
 */

/** Per-view framing in ring diameters (see `BADGE_STYLE`). */
export interface BadgeFit {
  overhang: number;
  lift: number;
}

export interface BadgeView {
  readonly canvas: HTMLCanvasElement;
  /** The ink ring the model is framed against (measured, never drawn by the renderer). */
  readonly ring: HTMLElement;
  readonly fit: BadgeFit;
  readonly context: CanvasRenderingContext2D | null;
  /** Backing-store edge in device px (square), and device px per CSS px. */
  pixels: number;
  scale: number;
  /** Ink ring edge / canvas edge, from layout. */
  ringRatio: number;
  key: string | null;
  angle: number;
  enabled: boolean;
  dirty: boolean;
  /** The model for `key` is on the canvas (CSS fades the canvas in). */
  ready: boolean;
  /** 2026-11-13：画出来但不转（大招未充满时的灰色静止图标）。 */
  still?: boolean;
}

export interface PropTurntables {
  /** False when no model can be drawn (the UI shows a glyph instead). */
  readonly available: boolean;
  /** Fired when a view's `ready` flips. */
  onReadyChange: ((view: BadgeView) => void) | null;
  attach(canvas: HTMLCanvasElement, ring: HTMLElement, fit: BadgeFit): BadgeView;
  setKey(view: BadgeView, key: string | null, angle?: number): void;
  setEnabled(view: BadgeView, enabled: boolean): void;
  setStill?(view: BadgeView, still: boolean): void;
  setReducedMotion(reduced: boolean): void;
  prefetch(keys: readonly string[]): void;
  /** Off the critical path (lobby idle time): create the GL context, compile programs, upload textures. */
  warm(keys: readonly string[]): void;
  start(): void;
  stop(): void;
  dispose(): void;
}

/** No-WebGL stand-in: views never become ready, so the discs keep their glyphs. */
export class GlyphTurntables implements PropTurntables {
  readonly available = false;
  onReadyChange: ((view: BadgeView) => void) | null = null;

  attach(canvas: HTMLCanvasElement, ring: HTMLElement, fit: BadgeFit): BadgeView {
    return {
      canvas,
      ring,
      fit,
      context: null,
      pixels: 0,
      scale: 1,
      ringRatio: 1,
      key: null,
      angle: 0,
      enabled: false,
      dirty: false,
      ready: false,
    };
  }

  setKey(view: BadgeView, key: string | null): void {
    view.key = key;
  }

  setEnabled(view: BadgeView, enabled: boolean): void {
    view.enabled = enabled;
  }

  setReducedMotion(): void {}

  prefetch(): void {}

  warm(): void {}

  start(): void {}

  stop(): void {}

  dispose(): void {}
}

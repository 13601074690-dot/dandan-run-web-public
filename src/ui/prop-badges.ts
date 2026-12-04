import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
  type Material,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BADGE_STYLE } from '../config/lobby-fx';
import { detectMobileGpuDevice } from '../config/space-city-lighting';
import { GLB_TEXTURE_LIFT, PROP_RAMP, loadPropTemplate } from '../render/prop-models';
import type { BadgeFit, BadgeView, PropTurntables } from './prop-turntables';

export type { BadgeFit, BadgeView } from './prop-turntables';

/**
 * Select-screen prop turntables (v0.15): the two discs beside the hero and
 * the model stage in the prop detail sheet.
 *
 * One small offscreen WebGL renderer draws every view in turn into the
 * bottom-left corner of its buffer; each view's DOM canvas then gets
 * - a hard ink drop and a flat ink stroke, dilated from the model's alpha
 *   silhouette (a 2D sticker outline: interior edges stay clean, unlike a 3D
 *   hull that inks every crease),
 * - the colour render on top.
 * Framing projects each model's vertices over a full turn, so a flat hive and
 * a tall can both poke the same small amount past their ring.
 * The models spin slowly; under reduced motion they hold a three-quarter
 * pose and only redraw when their content changes. The loop only runs while
 * MenuUi has the roster on screen.
 */
const INK = '#15121c';
const IS_MOBILE_BADGE = detectMobileGpuDevice();
const OUTLINE_SAMPLES = IS_MOBILE_BADGE ? 8 : 16;
const MAX_DPR = IS_MOBILE_BADGE ? 1.5 : 2.5;
const TARGET_BADGE_FPS = IS_MOBILE_BADGE ? 15 : BADGE_STYLE.fps;
/** Projected fit: vertex budget per model and turntable poses sampled per turn. */
const FIT_POINTS = 2400;
const FIT_ANGLES = 20;
const FIT_COS = Array.from({ length: FIT_ANGLES }, (_, i) => Math.cos((i / FIT_ANGLES) * Math.PI * 2));
const FIT_SIN = Array.from({ length: FIT_ANGLES }, (_, i) => Math.sin((i / FIT_ANGLES) * Math.PI * 2));

/** Camera framing for one model at one ring / canvas ratio. */
interface Fit {
  distance: number;
  /** Model offset along the camera's up vector (model units) that puts the framing centre at the lift. */
  shift: number;
}

interface Instance {
  model: Group;
  /** Sampled model-space vertices (xyz triples) for the projected fit. */
  points: Float32Array;
  /** Farthest sampled vertex from the turntable origin (near / far planes). */
  radius: number;
  fits: Map<string, Fit>;
}

/** Model-space vertex sample: every vertex of small parts, an even stride through big ones. */
function samplePoints(model: Group): { points: Float32Array; radius: number } {
  model.updateWorldMatrix(true, true);
  const meshes: Mesh[] = [];
  let total = 0;
  model.traverse((object) => {
    const part = object as Mesh;
    if (!part.isMesh || !part.geometry.getAttribute('position')) return;
    meshes.push(part);
    total += part.geometry.getAttribute('position').count;
  });
  const stride = Math.max(1, Math.ceil(total / FIT_POINTS));
  const values: number[] = [];
  const vertex = new Vector3();
  let radius = 0.05;
  for (const part of meshes) {
    const position = part.geometry.getAttribute('position');
    const step = position.count <= 256 ? 1 : stride;
    for (let i = 0; i < position.count; i += step) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld);
      values.push(vertex.x, vertex.y, vertex.z);
      radius = Math.max(radius, vertex.length());
    }
  }
  return { points: new Float32Array(values), radius };
}

/**
 * Perspective-projected extents of the sampled vertices over a full turn, in
 * NDC of a square view: widest |x| and the lowest / highest y.
 */
function projectedExtents(points: Float32Array, distance: number, tanHalf: number, cosE: number, sinE: number): { x: number; low: number; high: number } {
  let x = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let a = 0; a < FIT_ANGLES; a += 1) {
    const c = FIT_COS[a];
    const s = FIT_SIN[a];
    for (let i = 0; i < points.length; i += 3) {
      const px = points[i];
      const py = points[i + 1];
      const pz = points[i + 2];
      // Spin about Y (three.js rotation.y), then the elevated camera's up / toward axes.
      const rx = px * c + pz * s;
      const rz = pz * c - px * s;
      const k = 1 / ((distance - (py * sinE + rz * cosE)) * tanHalf);
      const up = (py * cosE - rz * sinE) * k;
      const across = Math.abs(rx) * k;
      if (across > x) x = across;
      if (up < low) low = up;
      if (up > high) high = up;
    }
  }
  return { x, low, high };
}

const badgeMaterials = new WeakMap<Material, Material>();

/** Preserve the new props' PBR maps and use the original toon treatment for the Bit gadgets. */
function badgeMaterial(source: Material): Material {
  if (source.userData.preservePropMaterial) return source;
  const cached = badgeMaterials.get(source);
  if (cached) return cached;
  let material: Material = source;
  if (source instanceof MeshStandardMaterial) {
    material = new MeshToonMaterial({
      map: source.map ?? null,
      color: source.map ? 0xffffff : source.color.clone(),
      emissive: source.emissive.clone(),
      emissiveMap: source.emissiveMap ?? null,
      emissiveIntensity: source.emissiveIntensity,
      gradientMap: PROP_RAMP,
      transparent: source.transparent,
      alphaTest: source.alphaTest,
      side: source.side,
    });
    if (source.map) (material as MeshToonMaterial).color.setScalar(GLB_TEXTURE_LIFT);
  }
  badgeMaterials.set(source, material);
  return material;
}

export class PropBadgeRenderer implements PropTurntables {
  private renderer: WebGLRenderer | null = null;
  private environment: WebGLRenderTarget | null = null;
  private broken = false;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 0.05, 60);
  private readonly views: BadgeView[] = [];
  private readonly instances = new Map<string, Promise<Instance | null>>();
  private readonly loaded = new Map<string, Instance>();
  private readonly silhouette = document.createElement('canvas');
  private readonly dilated = document.createElement('canvas');
  private readonly silContext = this.silhouette.getContext('2d');
  private readonly dilContext = this.dilated.getContext('2d');
  private readonly resizeObserver: ResizeObserver | null;
  private bufferSize = 0;
  private frame = 0;
  private last = 0;
  private running = false;
  private reduced = false;
  private warmScheduled = false;
  private disposed = false;
  private current: Group | null = null;

  /** Fired when a view's `ready` flips, so the UI can show its fallback glyph or the model. */
  onReadyChange: ((view: BadgeView) => void) | null = null;

  constructor() {
    this.scene.add(new HemisphereLight(0xffffff, 0x3a3f58, 1.35));
    const key = new DirectionalLight(0xffffff, 2.5);
    key.position.set(1.6, 2.7, 2.3);
    // Cool rim from behind: separates the gun-metal Bit models from the ring.
    const rim = new DirectionalLight(0xc6ecff, 1.7);
    rim.position.set(-2.3, 1.3, -1.9);
    this.scene.add(key, rim);
    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
        for (const entry of entries) {
          const view = this.views.find((candidate) => candidate.canvas === entry.target);
          if (view) this.measure(view);
        }
      })
      : null;
  }

  /** False once WebGL is known to be unavailable (the UI shows a glyph instead). */
  get available(): boolean {
    return !this.broken;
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

  /** Show a model on a view (null clears it). Loads lazily, cached per key. */
  setKey(view: BadgeView, key: string | null, angle: number = BADGE_STYLE.startAngle): void {
    if (view.key === key) return;
    view.key = key;
    view.angle = angle;
    view.dirty = true;
    this.setReady(view, false);
    view.context?.clearRect(0, 0, view.canvas.width, view.canvas.height);
    if (key) void this.instance(key).then(() => { if (view.key === key) this.kick(); });
  }

  setEnabled(view: BadgeView, enabled: boolean): void {
    if (view.enabled === enabled) return;
    view.enabled = enabled;
    view.dirty = true;
    if (enabled) this.kick();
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

  /** Warm the template cache (no WebGL work) so the first roster visit does not pop in. */
  prefetch(keys: readonly string[]): void {
    for (const key of keys) void this.instance(key);
  }

  /**
   * Lobby idle time: create the GL context, compile the turntable programs
   * against this scene's lights and upload the model textures, so the first
   * roster entry does not stall inside its click. SwiftShader measured a
   * 1.3 s `getContext` there (hitch1 / prof1 probes) and the roster's camera
   * flight jumped past its `.seeking` beat; real GPUs are far cheaper, but it
   * is the same hitch in kind.
   */
  warm(keys: readonly string[]): void {
    if (this.warmScheduled || this.broken) return;
    this.warmScheduled = true;
    const run = (): void => {
      if (this.disposed) return;
      const renderer = this.ensureRenderer();
      if (!renderer) return;
      void Promise.all(keys.map((key) => this.instance(key))).then(async (list) => {
        for (const instance of list) {
          if (!instance || this.disposed || this.renderer !== renderer) return;
          instance.model.traverse((object) => {
            const part = object as Mesh;
            if (!part.isMesh) return;
            for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
              const textured = material as MeshStandardMaterial;
              for (const map of [textured.map, textured.emissiveMap, textured.normalMap, textured.metalnessMap, textured.roughnessMap, textured.aoMap]) {
                if (map) renderer.initTexture(map);
              }
            }
          });
          await renderer.compileAsync(instance.model, this.camera, this.scene);
        }
      }).catch((error: unknown) => {
        console.warn('[badges] warm-up failed', error);
      });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2500 });
    else window.setTimeout(run, 1200);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.ensureRenderer();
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
    this.environment?.dispose();
    this.environment = null;
    this.renderer?.dispose();
    this.renderer = null;
  }

  private setReady(view: BadgeView, ready: boolean): void {
    if (view.ready === ready) return;
    view.ready = ready;
    this.onReadyChange?.(view);
  }

  private measure(view: BadgeView): void {
    // Layout width, not getBoundingClientRect: the reveal pops the disc from
    // scale 0.4 and a transformed measure would leave a blurry backing store.
    const css = view.canvas.offsetWidth;
    if (!css) return;
    const ringRatio = view.ring.offsetWidth / css;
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
    this.kick();
  }

  private ensureRenderer(): WebGLRenderer | null {
    if (this.renderer || this.broken) return this.renderer;
    try {
      const renderer = new WebGLRenderer({
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      // Steel relies on broad studio reflections to read as metal at icon size.
      // The toon materials on the Bit gadgets do not use this environment.
      const room = new RoomEnvironment();
      const pmrem = new PMREMGenerator(renderer);
      this.environment = pmrem.fromScene(room, 0.04, 0.1, 50, { size: 64 });
      this.scene.environment = this.environment.texture;
      this.scene.environmentIntensity = 0.75;
      room.dispose();
      pmrem.dispose();
      renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        this.broken = true;
        for (const view of this.views) this.setReady(view, false);
      });
      this.renderer = renderer;
    } catch (error) {
      console.warn('[badges] WebGL unavailable, discs fall back to glyphs', error);
      this.broken = true;
      for (const view of this.views) this.setReady(view, false);
    }
    return this.renderer;
  }

  private instance(key: string): Promise<Instance | null> {
    let pending = this.instances.get(key);
    if (pending) return pending;
    pending = loadPropTemplate(key).then((template) => {
      const model = template.clone(true);
      model.traverse((object) => {
        const part = object as Mesh;
        if (!part.isMesh) return;
        part.material = Array.isArray(part.material)
          ? part.material.map((material) => badgeMaterial(material))
          : badgeMaterial(part.material);
      });
      const instance: Instance = { model, ...samplePoints(model), fits: new Map() };
      this.loaded.set(key, instance);
      return instance;
    }).catch((error: unknown) => {
      console.warn(`[badges] ${key} failed`, error);
      return null;
    });
    this.instances.set(key, pending);
    return pending;
  }

  private kick(): void {
    if (!this.running || this.frame) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = 0;
    if (!this.running) return;
    // Spin advances at most `TARGET_BADGE_FPS` times a second; content changes draw at once.
    const due = now - this.last >= 1000 / TARGET_BADGE_FPS - 2;
    const dt = due && this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    if (due) this.last = now;
    let spinning = false;
    for (const view of this.views) {
      if (!view.enabled || !view.key) continue;
      const instance = this.loaded.get(view.key);
      if (!instance) continue;
      if (!this.reduced && !view.still) {
        spinning = true;
        if (due) {
          view.angle += BADGE_STYLE.spin * dt;
          view.dirty = true;
        }
      }
      if (view.dirty) this.draw(view, instance);
    }
    // Reduced motion: nothing moves, so the loop sleeps until setKey / resize / enable.
    if (spinning) this.frame = requestAnimationFrame(this.tick);
  };

  /**
   * Camera distance so the widest projected pose over a full turn spans
   * `overhang` ring diameters, and the shift that centres those extents
   * `lift` ring diameters above the ring centre. Cached per ring ratio.
   */
  private fitFor(instance: Instance, view: BadgeView): Fit {
    const fill = view.fit.overhang * view.ringRatio;
    const lift = 2 * view.fit.lift * view.ringRatio;
    const key = `${fill.toFixed(4)}|${lift.toFixed(4)}`;
    const cached = instance.fits.get(key);
    if (cached) return cached;
    const half = (this.camera.fov * Math.PI) / 360;
    const tanHalf = Math.tan(half);
    const elevation = (BADGE_STYLE.elevation * Math.PI) / 180;
    const cosE = Math.cos(elevation);
    const sinE = Math.sin(elevation);
    // Bounding-sphere start, then zoom until the projected span matches the fill.
    let distance = instance.radius / (Math.sin(half) * fill);
    let extents = projectedExtents(instance.points, distance, tanHalf, cosE, sinE);
    for (let pass = 0; pass < 4; pass += 1) {
      const span = Math.max(extents.x, (extents.high - extents.low) / 2, 1e-4);
      distance = Math.max(instance.radius * 1.2, (distance * span) / fill);
      extents = projectedExtents(instance.points, distance, tanHalf, cosE, sinE);
    }
    const centre = (extents.high + extents.low) / 2;
    const fit = { distance, shift: (lift - centre) * distance * tanHalf };
    instance.fits.set(key, fit);
    return fit;
  }

  private ensureBuffers(pixels: number): void {
    if (pixels <= this.bufferSize) return;
    this.bufferSize = Math.ceil(pixels / 64) * 64;
    this.renderer?.setSize(this.bufferSize, this.bufferSize, false);
    this.silhouette.width = this.silhouette.height = this.bufferSize;
    this.dilated.width = this.dilated.height = this.bufferSize;
  }

  private draw(view: BadgeView, instance: Instance): void {
    const renderer = this.ensureRenderer();
    const context = view.context;
    const sil = this.silContext;
    const dil = this.dilContext;
    if (!renderer || !context || !sil || !dil || view.pixels <= 0) return;
    const w = view.pixels;
    this.ensureBuffers(w);
    const scale = view.scale;

    if (this.current !== instance.model) {
      if (this.current) this.scene.remove(this.current);
      this.scene.add(instance.model);
      this.current = instance.model;
    }
    const fit = this.fitFor(instance, view);
    const elevation = (BADGE_STYLE.elevation * Math.PI) / 180;
    const cosE = Math.cos(elevation);
    const sinE = Math.sin(elevation);
    instance.model.rotation.set(0, view.angle, 0);
    // Slide along the camera's up axis: framing moves, depth (and perspective) does not.
    instance.model.position.set(0, cosE * fit.shift, -sinE * fit.shift);
    const reach = (instance.radius + Math.abs(fit.shift)) * 1.5;
    this.camera.aspect = 1;
    this.camera.position.set(0, sinE * fit.distance, cosE * fit.distance);
    this.camera.near = Math.max(0.01, fit.distance - reach);
    this.camera.far = fit.distance + reach;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();

    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, w, w);
    renderer.setScissor(0, 0, w, w);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);

    // GL draws bottom-up: the view occupies the bottom-left w x w of the buffer.
    const gl = renderer.domElement;
    const sy = this.bufferSize - w;

    sil.clearRect(0, 0, w, w);
    sil.globalCompositeOperation = 'source-over';
    sil.drawImage(gl, 0, sy, w, w, 0, 0, w, w);
    sil.globalCompositeOperation = 'source-in';
    sil.fillStyle = INK;
    sil.fillRect(0, 0, w, w);
    sil.globalCompositeOperation = 'source-over';

    const stroke = BADGE_STYLE.stroke * scale;
    dil.clearRect(0, 0, w, w);
    dil.drawImage(this.silhouette, 0, 0, w, w, 0, 0, w, w);
    for (let i = 0; i < OUTLINE_SAMPLES; i += 1) {
      const angle = (i / OUTLINE_SAMPLES) * Math.PI * 2;
      dil.drawImage(this.silhouette, 0, 0, w, w, Math.cos(angle) * stroke, Math.sin(angle) * stroke, w, w);
    }

    context.clearRect(0, 0, w, w);
    context.drawImage(this.dilated, 0, 0, w, w, BADGE_STYLE.drop.x * scale, BADGE_STYLE.drop.y * scale, w, w);
    context.drawImage(this.dilated, 0, 0, w, w, 0, 0, w, w);
    context.drawImage(gl, 0, sy, w, w, 0, 0, w, w);
    view.dirty = false;
    this.setReady(view, true);
  }
}

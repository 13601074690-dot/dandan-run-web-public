import {
  ClampToEdgeWrapping,
  Group,
  ImageBitmapLoader,
  LinearFilter,
  LoadingManager,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  type Camera,
} from 'three';
import type { CharacterDefinition } from '../config/characters';
import { MENU_SELECTION } from '../config/menu';
import { detectMobileGpuDevice } from '../config/space-city-lighting';

/**
 * v0.15 selection print — three-layer printed billboard plus hip shock ring.
 *
 * The selected actor stands in front of a crisp ink-glass sticker disc, an
 * off-axis complement-colour paint splat beneath it, and a counter-rotating
 * dashed keyline orbit. Nothing is a rectangular board: every layer is a
 * transparent print over the live hall, and the hall itself stays visible in
 * the gaps.
 *
 * The three print layers (`splat`, `disc`, `orbit`) are billboards pinned behind
 * the actor's head that share the camera quaternion, accompanied by a flattened
 * hip-height shock ring mesh (`shock`) fired on `kick()`. Nothing is ever
 * placed between the lens and the face.
 */

const INK = '#15121c';
const CREAM = '#f7efdf';

type LayerKind = 'splat' | 'disc' | 'orbit';

interface LayerSpec {
  kind: LayerKind;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotation: number;
  delay: number;
  duration: number;
  renderOrder: number;
  /** Radians per second; 0 for the static print pieces. */
  spin: number;
}

interface BackdropLayer {
  mesh: Mesh;
  material: MeshBasicMaterial;
  spec: LayerSpec;
  phase: number;
  drift: number;
  spinAngle: number;
}

interface InkPalette {
  primary: string;
  secondary: string;
  warm: string;
  primaryDark: string;
  secondaryDark: string;
}

export type SelectPrintLayer = 'splat' | 'disc' | 'orbit' | 'shock';

export const SELECT_PRINT_LAYERS: readonly SelectPrintLayer[] = ['splat', 'disc', 'orbit', 'shock'];

export interface SelectPrintCanvases {
  splat: HTMLCanvasElement;
  disc: HTMLCanvasElement;
  orbit: HTMLCanvasElement;
  shock: HTMLCanvasElement;
}

type PrintTier = '1024' | '512';

interface TextureSet {
  id: string;
  tier: PrintTier;
  splat: Texture;
  disc: Texture;
  orbit: Texture;
  shock: Texture;
  disposed: boolean;
  loadedLayers: number;
  fallbackLayers: number;
}

/**
 * World-space layout relative to the head anchor. The shrunken sunburst leaves
 * breathing room around the actor while deterministic uneven ray tips keep the
 * silhouette irregular; the orbit runs counter to it and the two paint hits
 * sit off-axis so the actor always cuts the centre.
 */
const SPECS: LayerSpec[] = [
  { kind: 'splat', x: 0.12, y: 0.16, z: -0.2, width: 2.08, height: 2.08, rotation: 0.16, delay: 0, duration: 0.42, renderOrder: 2, spin: 0 },
  { kind: 'disc', x: 0, y: 0.05, z: -0.16, width: 1.5, height: 1.5, rotation: 0, delay: 0.05, duration: 0.42, renderOrder: 3, spin: 0.03 },
  { kind: 'orbit', x: 0, y: 0.05, z: -0.12, width: 1.74, height: 1.74, rotation: 0.4, delay: 0.12, duration: 0.4, renderOrder: 4, spin: -0.05 },
];

/** Flight framing still uses the old full-bleed reference after the art shrank. */
const FLIGHT_FRAME_REFERENCE = 2.72;

const TEXTURES = new Map<string, TextureSet>();
const PRINT_LOADING_MANAGER = new LoadingManager();
let bitmapLoader: ImageBitmapLoader | null = null;
let textureLoader: TextureLoader | null = null;

function selectPrintTier(): PrintTier {
  if (detectMobileGpuDevice()) return '512';
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('prints') === '512') {
    return '512';
  }
  return '1024';
}

function isMobilePrintMode(): boolean {
  return selectPrintTier() === '512';
}

function selectPrintUrl(characterId: string, layer: SelectPrintLayer, tier: PrintTier): string {
  const rel = `./assets/ui/select-prints/${characterId}-${layer}@${tier}.webp`;
  if (typeof location !== 'undefined') return new URL(rel, location.href).href;
  return rel;
}

function configurePrintTexture<T extends Texture>(value: T): T {
  value.colorSpace = SRGBColorSpace;
  value.generateMipmaps = false;
  value.minFilter = LinearFilter;
  value.magFilter = LinearFilter;
  value.wrapS = ClampToEdgeWrapping;
  value.wrapT = ClampToEdgeWrapping;
  return value;
}

function disposePrintTexture(tex: Texture | undefined): void {
  if (!tex) return;
  const img = tex.image as ({ close?: () => void; width?: number; height?: number } | null | undefined);
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
    try { img.close(); } catch { /* ignore */ }
  } else if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
    img.width = 0;
    img.height = 0;
  }
  tex.image = null;
  tex.dispose();
}

function disposeTextureSet(set: TextureSet): void {
  if (set.disposed) return;
  set.disposed = true;
  disposePrintTexture(set.splat);
  disposePrintTexture(set.disc);
  disposePrintTexture(set.orbit);
  disposePrintTexture(set.shock);
}

function getBitmapLoader(): ImageBitmapLoader {
  if (!bitmapLoader) {
    bitmapLoader = new ImageBitmapLoader(PRINT_LOADING_MANAGER);
    bitmapLoader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  }
  return bitmapLoader;
}

function getTextureLoader(): TextureLoader {
  if (!textureLoader) {
    textureLoader = new TextureLoader(PRINT_LOADING_MANAGER);
  }
  return textureLoader;
}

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

function makeCanvas(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  return context;
}

function hexString(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function parseHex(value: string): [number, number, number] {
  const clean = value.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  if (max === min) return [0, 0, light];
  const delta = max - min;
  const sat = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return [hue / 6, sat, light];
}

function hslToRgb(hue: number, sat: number, light: number): [number, number, number] {
  if (sat === 0) return [light, light, light];
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const channel = (t: number): number => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  return [channel(hue + 1 / 3), channel(hue), channel(hue - 1 / 3)];
}

function toHex(rgb: [number, number, number]): string {
  const channel = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, '0');
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

/** Hue-rotated ink with clamped saturation/lightness so print stays legible. */
function rotateInk(value: string, degrees: number, satScale = 1, lightDelta = 0): string {
  const [r, g, b] = parseHex(value);
  const [hue, sat, light] = rgbToHsl(r, g, b);
  const nextHue = ((hue + degrees / 360) % 1 + 1) % 1;
  const nextSat = Math.max(0.55, Math.min(0.98, sat * satScale));
  const nextLight = Math.max(0.36, Math.min(0.64, light + lightDelta));
  return toHex(hslToRgb(nextHue, nextSat, nextLight));
}

function paletteFor(character: CharacterDefinition): InkPalette {
  const primary = hexString(character.palette.body);
  // The counterpart is a true complement, bounced to a printable saturation.
  const secondary = rotateInk(primary, 180, 1.15, 0.03);
  return {
    primary,
    secondary,
    warm: hexString(character.palette.accent),
    primaryDark: rotateInk(primary, 0, 1, -0.17),
    secondaryDark: rotateInk(secondary, 0, 1, -0.16),
  };
}




/** Smooth round ink lobe: Catmull-Rom through wobbly radial samples. */
function smoothBlob(
  context: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rng: () => number,
  lobes = 5,
  wobble = 0.12,
  count = 18,
): void {
  const phase = rng() * Math.PI * 2;
  const points: Array<[number, number]> = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = 1 + Math.sin(angle * lobes + phase) * wobble + (rng() - 0.5) * wobble;
    points.push([cx + Math.cos(angle) * rx * radius, cy + Math.sin(angle) * ry * radius]);
  }
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (let index = 0; index < count; index += 1) {
    const p0 = points[(index - 1 + count) % count];
    const p1 = points[index];
    const p2 = points[(index + 1) % count];
    const p3 = points[(index + 2) % count];
    context.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1],
    );
  }
  context.closePath();
}

/** Hanging drip with a round bulb, added to the current path. */
function dripShape(context: CanvasRenderingContext2D, x: number, y: number, width: number, length: number): void {
  const half = width * 0.5;
  const bulb = width * 0.4;
  context.moveTo(x - half, y - 20);
  context.bezierCurveTo(x - half, y + length * 0.5, x - width * 0.3, y + length * 0.78, x - bulb, y + length);
  context.arc(x, y + length, bulb, Math.PI, 0, true);
  context.bezierCurveTo(x + width * 0.3, y + length * 0.78, x + half, y + length * 0.5, x + half, y - 20);
  context.closePath();
}

/**
 * v0.15 back splat (INKWAVE logo grammar): one complement-colour ink blob
 * under the disc, a hard ink offset, three drips and a few droplets. Round
 * lobes only: no spikes, no spray noise, no torn tape.
 */
function paintInkSplatCanvas(seed: number, palette: InkPalette): HTMLCanvasElement {
  const size = 1024;
  const context = makeCanvas(size, size);
  const rng = mulberry32(seed);
  const drips = [
    [-150 + rng() * 40, 250, 46, 120 + rng() * 60],
    [20 + rng() * 40, 282, 58, 170 + rng() * 70],
    [170 + rng() * 30, 240, 40, 96 + rng() * 50],
  ];
  const drops = [
    [-390, -250, 26], [372, -300, 18], [404, 170, 30], [-420, 160, 16], [250, -420, 14],
  ];
  const paint = (color: string, dx: number, dy: number): void => {
    context.save();
    context.translate(size * 0.5 + dx, size * 0.5 + dy);
    context.fillStyle = color;
    smoothBlob(context, 0, 0, 372, 300, mulberry32(seed + 3), 5, 0.13);
    context.fill();
    context.beginPath();
    for (const [x, y, w, l] of drips) dripShape(context, x, y, w, l);
    context.fill();
    for (const [x, y, r] of drops) {
      // A droplet is smaller than the blob's 16/22 px ink offset, so a full
      // offset detached its shadow into a second dark dot. Scale the offset
      // by the radius: the shadow stays a thin crescent hugging the drop.
      const offset = Math.hypot(dx, dy);
      const k = offset > 0 ? Math.min(1, (r * 0.42) / offset) : 1;
      context.beginPath();
      context.arc(x - dx + dx * k, y - dy + dy * k, r, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  };
  paint(INK, 16, 22);
  paint(palette.secondary, 0, 0);
  // One wet gloss stroke on the upper-left lobe.
  context.save();
  context.translate(size * 0.5, size * 0.5);
  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.globalAlpha = 0.32;
  context.lineWidth = 22;
  context.beginPath();
  context.arc(0, 0, 268, Math.PI * 1.1, Math.PI * 1.36);
  context.stroke();
  context.restore();
  return context.canvas;
}

/**
 * v0.15 ink-glass disc: one clean sticker behind the head. Soft body-colour
 * fill, a halftone screen that only thickens toward the rim, a cream keyline
 * and a full ink outline. It spins very slowly so the dots read as print.
 */
function paintInkDiscCanvas(seed: number, palette: InkPalette): HTMLCanvasElement {
  const size = 1024;
  const context = makeCanvas(size, size);
  const c = size * 0.5;
  const radius = 448;
  void seed;
  context.fillStyle = INK;
  context.beginPath();
  context.arc(c, c, radius + 28, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = CREAM;
  context.beginPath();
  context.arc(c, c, radius + 10, 0, Math.PI * 2);
  context.fill();
  const fill = context.createRadialGradient(c - 130, c - 160, 30, c, c, radius);
  fill.addColorStop(0, rotateInk(palette.primary, 0, 0.92, 0.15));
  fill.addColorStop(0.58, palette.primary);
  fill.addColorStop(1, palette.primaryDark);
  context.fillStyle = fill;
  context.beginPath();
  context.arc(c, c, radius, 0, Math.PI * 2);
  context.fill();

  context.save();
  context.beginPath();
  context.arc(c, c, radius, 0, Math.PI * 2);
  context.clip();
  context.fillStyle = palette.primaryDark;
  context.globalAlpha = 0.5;
  const step = 22;
  for (let y = -radius; y <= radius; y += step) {
    const offset = (Math.round(y / step) & 1) * step * 0.5;
    for (let x = -radius; x <= radius; x += step) {
      const px = x + offset;
      const ramp = (Math.hypot(px, y) / radius - 0.44) / 0.56;
      const dot = Math.max(0, ramp) * step * 0.46;
      if (dot < 0.7) continue;
      context.beginPath();
      context.arc(c + px, c + y, dot, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();

  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.globalAlpha = 0.26;
  context.lineWidth = 26;
  context.beginPath();
  context.arc(c, c, radius - 64, Math.PI * 1.08, Math.PI * 1.36);
  context.stroke();
  context.globalAlpha = 0.18;
  context.lineWidth = 12;
  context.beginPath();
  context.arc(c, c, radius - 64, Math.PI * 1.43, Math.PI * 1.5);
  context.stroke();
  context.globalAlpha = 1;
  return context.canvas;
}

/** Thin counter-rotating keyline: cream dots plus one ink-backed accent arc. */
function paintInkOrbitCanvas(seed: number, palette: InkPalette): HTMLCanvasElement {
  const size = 1024;
  const context = makeCanvas(size, size);
  const ring = 470;
  void seed;
  context.save();
  context.translate(size * 0.5, size * 0.5);
  context.fillStyle = CREAM;
  context.globalAlpha = 0.92;
  const count = 54;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = index % 6 === 0 ? 7.5 : 3.8;
    context.beginPath();
    context.arc(Math.cos(angle) * ring, Math.sin(angle) * ring, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  context.lineCap = 'round';
  context.strokeStyle = INK;
  context.lineWidth = 24;
  context.beginPath();
  context.arc(0, 0, ring, -0.52, 0.4);
  context.stroke();
  context.strokeStyle = palette.warm;
  context.lineWidth = 12;
  context.beginPath();
  context.arc(0, 0, ring, -0.52, 0.4);
  context.stroke();
  context.restore();
  return context.canvas;
}

/**
 * Wide flattened shock ring for the freeze beat. The ring is anchored at hip
 * height and squashed vertically, so even at full expansion it stays below the
 * face: physical feedback without a screen flash or a face-covering wipe.
 */
function paintShockCanvas(seed: number, palette: InkPalette): HTMLCanvasElement {
  const size = 512;
  const context = makeCanvas(size, size);
  const rng = mulberry32(seed);
  context.save();
  context.translate(size * 0.5, size * 0.5);
  context.lineCap = 'round';

  context.strokeStyle = INK;
  context.globalAlpha = 0.55;
  context.lineWidth = 30;
  context.beginPath();
  context.arc(0, 0, 188, 0, Math.PI * 2);
  context.stroke();

  context.strokeStyle = CREAM;
  context.globalAlpha = 0.95;
  context.lineWidth = 18;
  context.beginPath();
  context.arc(0, 0, 188, 0, Math.PI * 2);
  context.stroke();

  context.strokeStyle = palette.primary;
  context.globalAlpha = 0.9;
  context.lineWidth = 7;
  context.setLineDash([30, 16, 8, 16]);
  context.beginPath();
  context.arc(0, 0, 158, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);

  for (let index = 0; index < 22; index += 1) {
    const angle = (index / 22) * Math.PI * 2 + rng() * 0.16;
    const distance = 206 + rng() * 34;
    const radius = 3 + rng() * 8;
    context.fillStyle = index % 2 === 0 ? palette.secondary : CREAM;
    context.globalAlpha = 0.7;
    context.beginPath();
    context.arc(Math.cos(angle) * distance, Math.sin(angle) * distance, radius, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
  return context.canvas;
}

function characterSeed(character: CharacterDefinition): number {
  return 0x7eeda7 + character.id.length * 7919 + character.name.charCodeAt(0) * 131;
}

/** Deterministic pure Canvas2D painter for a single selection print layer (shared by baker & fallback). */
export function paintSelectPrintCanvas(character: CharacterDefinition, layer: SelectPrintLayer): HTMLCanvasElement {
  const palette = paletteFor(character);
  const seed = characterSeed(character);
  switch (layer) {
    case 'splat':
      return paintInkSplatCanvas(seed + 3, palette);
    case 'disc':
      return paintInkDiscCanvas(seed + 1, palette);
    case 'orbit':
      return paintInkOrbitCanvas(seed + 2, palette);
    case 'shock':
      return paintShockCanvas(seed + 8, palette);
  }
}

/** Deterministic pure Canvas2D painters for all four selection print layers of one character. */
export function paintSelectPrintCanvases(character: CharacterDefinition): SelectPrintCanvases {
  return {
    splat: paintSelectPrintCanvas(character, 'splat'),
    disc: paintSelectPrintCanvas(character, 'disc'),
    orbit: paintSelectPrintCanvas(character, 'orbit'),
    shock: paintSelectPrintCanvas(character, 'shock'),
  };
}

async function loadPrintImage(
  characterId: string,
  layer: SelectPrintLayer,
  tier: PrintTier,
): Promise<ImageBitmap | HTMLImageElement> {
  const url = selectPrintUrl(characterId, layer, tier);
  if (typeof createImageBitmap === 'function') {
    return getBitmapLoader().loadAsync(url);
  }
  const tex = await getTextureLoader().loadAsync(url);
  return tex.image;
}

function acquireTextureSet(character: CharacterDefinition): TextureSet {
  const tier = selectPrintTier();
  const existing = TEXTURES.get(character.id);
  if (existing && !existing.disposed && existing.tier === tier) return existing;
  if (existing) {
    disposeTextureSet(existing);
    TEXTURES.delete(character.id);
  }
  const set: TextureSet = {
    id: character.id,
    tier,
    splat: configurePrintTexture(new Texture()),
    disc: configurePrintTexture(new Texture()),
    orbit: configurePrintTexture(new Texture()),
    shock: configurePrintTexture(new Texture()),
    disposed: false,
    loadedLayers: 0,
    fallbackLayers: 0,
  };
  TEXTURES.set(character.id, set);

  for (const layer of SELECT_PRINT_LAYERS) {
    const tex = set[layer];
    void loadPrintImage(character.id, layer, tier).then(
      (image) => {
        if (set.disposed) {
          if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
            try { image.close(); } catch { /* ignore */ }
          }
          return;
        }
        tex.image = image;
        tex.needsUpdate = true;
        set.loadedLayers += 1;
      },
      (error) => {
        if (set.disposed) return;
        console.warn(`[select-backdrop] WebP load failed for ${character.id}-${layer}@${tier}, falling back to Canvas2D`, error);
        tex.image = paintSelectPrintCanvas(character, layer);
        tex.needsUpdate = true;
        set.loadedLayers += 1;
        set.fallbackLayers += 1;
      },
    );
  }
  return set;
}

/** Layer maps in SPECS order (M-to-N with SPECS, not with texture-set field order). */
function printMaps(set: TextureSet): Texture[] {
  return [set.splat, set.disc, set.orbit];
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number, strength = 1.6): number {
  const p = t - 1;
  return 1 + (strength + 1) * p * p * p + strength * p * p;
}

/**
 * Three-layer printed billboard (`splat`, `disc`, `orbit`) plus a hip-height
 * shock ring mesh (`shock`) behind the selected actor. The group is pinned a
 * short distance behind the head and copies the camera rotation, so every
 * rotating layer turns in screen space around the actor rather than in world
 * space. Nothing is ever placed between the lens and the face.
 */
export class SelectBackdrop {
  readonly group = new Group();
  private readonly scene: Scene;
  private readonly layers: BackdropLayer[] = [];
  private character: CharacterDefinition | null = null;
  private pendingCharacter: CharacterDefinition | null = null;
  private active = false;
  private revealed = false;
  private elapsed = 0;
  /** 1 = full ink; drops to 0 while the old print leaves on a switch. */
  private fade = 1;
  private fadeAge = 0;
  private dismissing = false;
  private readonly focus = new Vector3();
  private readonly forward = new Vector3();

  private readonly shockMaterial: MeshBasicMaterial;
  private readonly shockMesh: Mesh;
  private kickActive = false;
  private kickAge = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    this.group.name = 'select-print-backdrop';
    this.group.visible = false;
    SPECS.forEach((spec, index) => {
      const geometry = new PlaneGeometry(spec.width, spec.height);
      const material = new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: true,
        alphaTest: 0.02,
        toneMapped: false,
      });
      const mesh = new Mesh(geometry, material);
      mesh.position.set(spec.x, spec.y, spec.z);
      mesh.rotation.z = spec.rotation;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = spec.renderOrder;
      this.layers.push({
        mesh,
        material,
        spec,
        phase: index * 1.37 + 0.4,
        drift: spec.spin !== 0 ? 0 : index < 4 ? 0.008 : 0.003,
        spinAngle: 0,
      });
      this.group.add(mesh);
    });

    // The freeze shock ring lives below the hips, squashed so it can never
    // climb over the face while expanding.
    this.shockMaterial = new MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      alphaTest: 0.02,
      toneMapped: false,
    });
    this.shockMesh = new Mesh(new PlaneGeometry(1.18, 0.56), this.shockMaterial);
    this.shockMesh.position.set(0, -0.74, 0.075);
    this.shockMesh.renderOrder = 9;
    this.shockMesh.visible = false;
    this.shockMesh.frustumCulled = false;
    this.group.add(this.shockMesh);

    scene.add(this.group);
  }

  get isRevealed(): boolean {
    return this.revealed;
  }

  get isActive(): boolean {
    return this.active;
  }

  setCharacter(character: CharacterDefinition, fadeOut = false): void {
    if (this.character?.id === character.id) {
      // Bouncing back to the actor that is still fading out cancels the peel.
      if (this.pendingCharacter) {
        this.pendingCharacter = null;
        this.dismissing = false;
        this.fadeAge = 0;
        this.fade = 1;
        if (isMobilePrintMode()) this.evictExcept(character.id);
      }
      return;
    }
    // On a switch the outgoing palette is still full-bleed. Let it peel away
    // for a beat while the lens starts travelling instead of cutting to the
    // bare hall; the next palette is armed and waits for revealStart.
    if (fadeOut && this.revealed) {
      this.pendingCharacter = character;
      this.dismissing = true;
      this.fadeAge = 0;
      // Kick off async WebP decode for the incoming character while the old print peels out.
      acquireTextureSet(character);
      return;
    }
    this.pendingCharacter = null;
    this.applyCharacter(character);
  }

  /**
   * Boot warm-up (desktop only): allocate texture shells and start preloading
   * every roster WebP print without blocking the main thread on synchronous
   * Canvas2D drawing, leaving the first set bound on the hidden materials so
   * the boot compile produces the textured shader variant. On mobile tier
   * (`detectMobileGpuDevice()` or `?prints=512`), returns `[]` so unselected
   * prints never pin GPU memory.
   */
  warm(characters: readonly CharacterDefinition[]): Texture[] {
    if (isMobilePrintMode()) return [];
    const textures: Texture[] = [];
    for (const character of characters) {
      const set = acquireTextureSet(character);
      textures.push(...printMaps(set), set.shock);
    }
    if (!this.character && characters[0]) this.assignMaps(acquireTextureSet(characters[0]));
    return textures;
  }

  private applyCharacter(character: CharacterDefinition): void {
    this.character = character;
    const set = acquireTextureSet(character);
    this.assignMaps(set);
    if (isMobilePrintMode()) this.evictExcept(character.id);
    this.resetState();
  }

  private evictExcept(keepId: string | null): void {
    for (const [id, set] of TEXTURES) {
      if (id === keepId) continue;
      disposeTextureSet(set);
      TEXTURES.delete(id);
    }
    if (keepId === null) {
      this.character = null;
      this.pendingCharacter = null;
      this.dismissing = false;
      for (const layer of this.layers) {
        if (layer.material.map !== null) {
          layer.material.map = null;
          layer.material.needsUpdate = true;
        }
      }
      if (this.shockMaterial.map !== null) {
        this.shockMaterial.map = null;
        this.shockMaterial.needsUpdate = true;
      }
    }
  }

  private assignMaps(set: TextureSet): void {
    printMaps(set).forEach((map, index) => {
      const layer = this.layers[index];
      if (!layer) return;
      layer.material.map = map;
      layer.material.needsUpdate = true;
    });
    this.shockMaterial.map = set.shock;
    this.shockMaterial.needsUpdate = true;
  }

  private resetState(): void {
    this.active = false;
    this.revealed = false;
    this.elapsed = 0;
    this.kickActive = false;
    this.kickAge = 0;
    this.pendingCharacter = null;
    this.dismissing = false;
    this.fadeAge = 0;
    this.fade = 1;
    this.group.visible = false;
    for (const layer of this.layers) {
      layer.spinAngle = 0;
      layer.mesh.visible = false;
      layer.material.opacity = 0;
      layer.mesh.scale.setScalar(layer.spec.kind.startsWith('splat') ? 0.3 : 1);
      layer.mesh.position.set(layer.spec.x, layer.spec.y, layer.spec.z);
      layer.mesh.rotation.z = layer.spec.rotation;
    }
    this.shockMesh.visible = false;
    this.shockMaterial.opacity = 0;
    this.group.scale.setScalar(1);
  }

  reset(): void {
    this.resetState();
    if (isMobilePrintMode()) this.evictExcept(null);
  }

  /**
   * Start the staged generation. The camera is still turning but the print is
   * already being slapped down; every layer settles before the lens does.
   * `immediate` is only for reduced motion, debug capture and tests.
   */
  reveal(immediate = false): void {
    if (this.pendingCharacter) this.applyCharacter(this.pendingCharacter);
    if (!this.character) return;
    this.active = true;
    this.revealed = true;
    this.elapsed = 0;
    this.kickActive = false;
    this.kickAge = 0;
    this.group.visible = true;
    for (const layer of this.layers) {
      layer.spinAngle = 0;
      layer.mesh.visible = true;
      layer.material.opacity = 0;
      layer.mesh.position.set(layer.spec.x, layer.spec.y, layer.spec.z);
      layer.mesh.rotation.z = layer.spec.rotation;
      layer.mesh.scale.set(1, 1, 1);
      if (layer.spec.kind.startsWith('splat')) layer.mesh.scale.set(0.3, 0.3, 1);
    }
    this.shockMesh.visible = false;
    this.shockMaterial.opacity = 0;
    if (immediate) {
      this.elapsed = 8;
      for (const layer of this.layers) this.applyFinal(layer);
    }
  }

  /** Force every element to its settled state, e.g. when the camera lands. */
  complete(): void {
    if (!this.revealed) return;
    this.elapsed = Math.max(this.elapsed, 8);
    for (const layer of this.layers) {
      layer.mesh.visible = true;
      this.applyFinal(layer);
    }
  }

  /**
   * Freeze beat: ink pulse + hip-height shock ring. No frame-edge flash and
   * nothing that travels over the face.
   */
  kick(): void {
    if (!this.revealed) return;
    this.kickActive = true;
    this.kickAge = 0;
    this.shockMesh.visible = true;
    this.shockMaterial.opacity = 0;
    this.shockMesh.scale.set(0.34, 0.26, 1);
  }

  update(dt: number, camera: Camera | undefined, anchor: Vector3): void {
    if (!this.active || !this.group.visible) return;
    if (this.dismissing) {
      this.fadeAge += dt;
      const peel = Math.min(1, this.fadeAge / 0.2);
      this.fade = 1 - peel * peel;
      if (peel >= 1) {
        const pending = this.pendingCharacter;
        this.dismissing = false;
        this.fade = 1;
        if (pending) this.applyCharacter(pending);
        else this.reset();
        return;
      }
    }
    this.elapsed += dt;
    if (camera) {
      camera.getWorldDirection(this.forward);
      this.focus.copy(anchor).addScaledVector(this.forward, MENU_SELECTION.backdropDistance);
      this.group.position.copy(this.focus);
      this.group.quaternion.copy(camera.quaternion);
      // Preserve the established flight framing while the artwork itself uses
      // smaller planes. A fixed reference prevents the shrink from being
      // cancelled by an inverse group-scale increase.
      const fov = (camera as { fov?: number }).fov ?? MENU_SELECTION.fov;
      const visible = 2 * camera.position.distanceTo(this.focus) * Math.tan((fov * Math.PI) / 360);
      this.group.scale.setScalar(Math.max(1, (visible * 1.14) / FLIGHT_FRAME_REFERENCE));
    } else {
      this.focus.copy(anchor);
      this.group.position.copy(anchor);
    }

    let energy = 0;
    if (this.kickActive) {
      this.kickAge += dt;
      const beat = Math.min(1, this.kickAge / 0.52);
      if (beat >= 1) {
        this.kickActive = false;
        this.shockMesh.visible = false;
        this.shockMaterial.opacity = 0;
      } else {
        energy = Math.pow(1 - beat, 2);
        const shock = Math.min(1, this.kickAge / 0.42);
        const expand = 0.34 + easeOutCubic(shock) * 1.28;
        this.shockMesh.scale.set(expand, 0.24 + easeOutCubic(shock) * 0.94, 1);
        this.shockMaterial.opacity = shock < 1 ? Math.pow(1 - shock, 1.4) : 0;
        if (shock >= 1) this.shockMesh.visible = false;
      }
    }

    for (const layer of this.layers) {
      const spec = layer.spec;
      layer.spinAngle += dt * (spec.spin + (spec.kind === 'disc' ? energy * 0.9 : spec.kind === 'orbit' ? -energy * 0.9 : 0));
      const raw = Math.min(1, Math.max(0, (this.elapsed - spec.delay) / spec.duration));
      if (raw <= 0) {
        layer.material.opacity = 0;
        continue;
      }
      switch (spec.kind) {
        case 'disc':
          this.animateDisc(layer, raw, energy);
          break;
        case 'orbit':
          this.animateOrbit(layer, raw, energy);
          break;
        case 'splat':
          this.animateSplat(layer, raw, -0.34, -0.16);
          break;
      }
      if (raw >= 1) this.applyIdle(layer, energy);
    }

    if (this.fade < 1) {
      for (const layer of this.layers) layer.material.opacity *= this.fade;
      this.shockMaterial.opacity *= this.fade;
    }
  }

  private animateDisc(layer: BackdropLayer, t: number, energy: number): void {
    const pop = easeOutBack(t, 1.15);
    const scale = 0.62 + 0.38 * pop + energy * 0.06;
    layer.mesh.scale.set(scale, scale, 1);
    layer.mesh.position.set(layer.spec.x, layer.spec.y, layer.spec.z);
    layer.mesh.rotation.z = layer.spec.rotation + layer.spinAngle - (1 - easeOutCubic(t)) * 0.55;
    layer.material.opacity = Math.min(1, t * 4.6);
  }

  private animateOrbit(layer: BackdropLayer, t: number, energy: number): void {
    const pop = easeOutBack(t, 1.2);
    const scale = 1.12 - 0.12 * pop + energy * 0.03;
    layer.mesh.scale.set(scale, scale, 1);
    layer.mesh.position.set(layer.spec.x, layer.spec.y, layer.spec.z);
    layer.mesh.rotation.z = layer.spec.rotation + layer.spinAngle + (1 - easeOutCubic(t)) * 0.8;
    layer.material.opacity = Math.min(1, t * 4.4) * 0.94;
  }

  private animateSplat(layer: BackdropLayer, t: number, rotateFrom: number, xFrom: number): void {
    const spec = layer.spec;
    const p = easeOutBack(t, 1.6);
    const squash = Math.sin(Math.PI * t);
    layer.mesh.scale.set(
      Math.max(0.001, p * (1 + squash * 0.09)),
      Math.max(0.001, p * (1 - squash * 0.07)),
      1,
    );
    layer.mesh.position.x = spec.x + xFrom * (1 - p);
    layer.mesh.position.y = spec.y + (1 - p) * 0.05;
    layer.mesh.rotation.z = spec.rotation + rotateFrom * (1 - p);
    layer.material.opacity = Math.min(1, t * 4.2);
  }

  private applyFinal(layer: BackdropLayer): void {
    const spec = layer.spec;
    layer.mesh.position.set(spec.x, spec.y, spec.z);
    layer.mesh.rotation.z = spec.rotation + layer.spinAngle;
    layer.mesh.scale.set(1, 1, 1);
    layer.material.opacity = spec.kind === 'orbit' ? 0.94 : 1;
  }

  private applyIdle(layer: BackdropLayer, energy: number): void {
    const spec = layer.spec;
    const spin = spec.spin !== 0;
    if (!spin) {
      layer.mesh.position.x = spec.x + Math.sin(this.elapsed * 0.34 + layer.phase) * layer.drift;
      layer.mesh.position.y = spec.y + Math.cos(this.elapsed * 0.27 + layer.phase) * layer.drift * 0.6;
      layer.mesh.rotation.z = spec.rotation + Math.sin(this.elapsed * 0.23 + layer.phase) * 0.0025;
      return;
    }
    layer.mesh.position.set(spec.x, spec.y, spec.z);
    layer.mesh.rotation.z = spec.rotation + layer.spinAngle;
    if (spec.kind === 'disc') {
      const pulse = 1 + energy * 0.04;
      layer.mesh.scale.set(pulse, pulse, 1);
    } else {
      const pulse = 1 + energy * 0.03;
      layer.mesh.scale.set(pulse, pulse, 1);
    }
  }

  applyIdleAll(): void {
    for (const layer of this.layers) this.applyIdle(layer, 0);
  }

  focusPoint(): Vector3 {
    return this.focus;
  }

  debugState(): Record<string, unknown> {
    const activeSet = this.character ? TEXTURES.get(this.character.id) : undefined;
    return {
      active: this.active,
      revealed: this.revealed,
      elapsed: +this.elapsed.toFixed(2),
      character: this.character?.id ?? null,
      tier: selectPrintTier(),
      mobileEviction: isMobilePrintMode(),
      cachedCharacters: Array.from(TEXTURES.keys()),
      loadedLayers: activeSet?.loadedLayers ?? 0,
      fallbackLayers: activeSet?.fallbackLayers ?? 0,
      visible: this.group.visible,
      layers: this.layers.filter((layer) => layer.mesh.visible).length,
      opacity: this.layers.map((layer) => +layer.material.opacity.toFixed(2)),
      scales: this.layers.map((layer) => +layer.mesh.scale.x.toFixed(2)),
      rotation: this.layers.map((layer) => +layer.mesh.rotation.z.toFixed(2)),
      kick: { active: this.kickActive, age: +this.kickAge.toFixed(2), shock: this.shockMesh.visible },
      focus: this.focus.toArray().map((value) => +value.toFixed(2)),
    };
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const layer of this.layers) {
      layer.mesh.geometry.dispose();
      layer.material.map = null;
      layer.material.dispose();
    }
    this.shockMesh.geometry.dispose();
    this.shockMaterial.map = null;
    this.shockMaterial.dispose();
    for (const set of TEXTURES.values()) {
      disposeTextureSet(set);
    }
    TEXTURES.clear();
  }
}

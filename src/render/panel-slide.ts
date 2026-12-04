import {
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';

/**
 * 分镜一 → 分镜二 的漫画格转场。
 *
 * - 纸边：分镜一最后一拍，画面四周长出纸色装订边和墨线，整帧变成一格漫画（实时画面）；
 * - 2026-11-12 第三轮（用户：分镜切换生硬，改成漫画框式斜切）：抓下的最后一帧作为这一格，
 *   先缩成页面上的一格（露出纸色页底），同时一条斜向的漫画格间隙（纸色带 + 两侧墨线 + 投影）
 *   从右下角扫到左上角，分镜二这一格从间隙后面压进来；分镜一那格顺着斜向被推走。
 *
 * 抓帧是把同一个合成 pass 再画进一张 RT（不读默认帧缓冲，iOS / MSAA 都安全）。
 */
const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tSnap;
uniform float uUseSnap;
uniform float uBorder;
uniform vec2 uRes;
uniform float uLine;
uniform float uGutter;
uniform float uShadow;
// Diagonal cut: unit normal (towards the incoming shot), signed line position (px from the
// centre along the normal), how far the old panel has been pushed (px, along -normal), its
// scale on the page, and its smear (px).
uniform vec2 uNormal;
uniform float uCut;
uniform float uPush;
uniform float uScale;
uniform float uSpeed;
varying vec2 vUv;

const vec3 PAPER = vec3(0.953, 0.918, 0.839);
const vec3 INK = vec3(0.043, 0.039, 0.051);

void main() {
  vec2 c = uRes * 0.5;
  vec2 p = vUv * uRes;
  float gutter = uGutter * uBorder;
  float line = uLine * uBorder;
  if (uUseSnap < 0.5) {
    // Live frame: only the paper gutter and the ink line grow round the screen edge.
    float edge = min(min(p.x, uRes.x - p.x), min(p.y, uRes.y - p.y));
    if (edge < gutter) { gl_FragColor = vec4(PAPER, 1.0); return; }
    if (edge < gutter + line) { gl_FragColor = vec4(INK, 1.0); return; }
    discard;
  }
  // Distance across the cut: > 0 is the incoming panel (the live shot 2 shows through).
  float s = dot(p - c, uNormal) - uCut;
  float gap = uGutter * 0.5;
  if (s > gap + uLine) discard;
  if (s > gap) { gl_FragColor = vec4(INK, 1.0); return; }
  if (s > -gap) { gl_FragColor = vec4(PAPER, 1.0); return; }
  if (s > -gap - uLine) { gl_FragColor = vec4(INK, 1.0); return; }
  // The old panel, pushed back along the diagonal and shrunk onto the page.
  vec2 q = (p + uNormal * uPush - c) / uScale + c;
  float edge = min(min(q.x, uRes.x - q.x), min(q.y, uRes.y - q.y));
  // Shadow of the incoming panel's edge across the old one.
  float shade = uShadow * (1.0 - smoothstep(0.0, uLine * 4.0, -s - gap - uLine));
  if (edge < 0.0) {
    // Page paper round the shrunken panel, with the panel's own hard drop shadow.
    vec2 qs = (p + uNormal * uPush - vec2(uLine, -uLine) * 1.6 - c) / uScale + c;
    float under = min(min(qs.x, uRes.x - qs.x), min(qs.y, uRes.y - qs.y));
    vec3 page = mix(PAPER, INK, (under >= 0.0 ? 0.55 : 0.0) + shade);
    gl_FragColor = vec4(page, 1.0);
    return;
  }
  vec3 col;
  if (edge < gutter) col = PAPER;
  else if (edge < gutter + line) col = INK;
  else {
    vec2 uv = q / uRes;
    // Smear along the push (5 taps), heavier the faster it moves.
    col = vec3(0.0);
    vec2 spread = uNormal * uSpeed / uRes;
    for (int i = 0; i < 5; i++) {
      float f = float(i) / 4.0 - 0.5;
      col += texture2D(tSnap, uv + spread * f).rgb;
    }
    col /= 5.0;
  }
  gl_FragColor = vec4(mix(col, INK, shade), 1.0);
}
`;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Cut direction (towards the incoming shot): right and down, so the gutter runs up-right like a "/". */
const NORMAL = new Vector2(1, -0.62).normalize();

export class PanelSlide {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private captureRequested = false;
  private captured = false;
  private border = 0;
  private slide = -1;
  private previousPush = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tSnap: { value: null },
        uUseSnap: { value: 0 },
        uBorder: { value: 0 },
        uRes: { value: new Vector2(1, 1) },
        uLine: { value: 6 },
        uGutter: { value: 12 },
        uShadow: { value: 0.36 },
        uNormal: { value: NORMAL.clone() },
        uCut: { value: 0 },
        uPush: { value: 0 },
        uScale: { value: 1 },
        uSpeed: { value: 0 },
      },
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Grab this frame's final composite as the panel (call on the last shot-1 frames). */
  capture(): void {
    this.captureRequested = true;
  }

  /** Border 0…1 grows the gutter and ink line round the live frame. */
  setFreeze(border: number): void {
    this.border = clamp01(border);
    this.slide = -1;
  }

  /** Cut 0…1: the diagonal gutter sweeps the captured panel away; without a capture this is a plain cut. */
  setSlide(progress: number): void {
    // Only frames rendered before the cut may become the panel.
    this.captureRequested = false;
    this.border = 1;
    this.slide = clamp01(progress);
  }

  clear(): void {
    this.border = 0;
    this.slide = -1;
    this.captured = false;
    this.captureRequested = false;
    this.previousPush = 0;
  }

  get hasPanel(): boolean {
    return this.captured;
  }

  /** After the screenprint composite: optional capture, then the overlay. */
  afterComposite(composite: Scene, compositeCamera: Camera, width: number, height: number, cssToBuffer: number): void {
    if (this.captureRequested) {
      this.captureRequested = false;
      if (!this.target || this.target.width !== width || this.target.height !== height) {
        this.target?.dispose();
        this.target = new WebGLRenderTarget(width, height, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
        this.target.texture.generateMipmaps = false;
      }
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(composite, compositeCamera);
      this.renderer.setRenderTarget(null);
      this.captured = true;
    }
    const sliding = this.slide >= 0;
    if (!sliding && this.border <= 0.001) return;
    if (sliding && (!this.captured || this.slide >= 1)) return;
    const u = this.material.uniforms;
    u.uRes.value.set(width, height);
    u.uLine.value = 5 * cssToBuffer;
    u.uGutter.value = 14 * cssToBuffer;
    u.uBorder.value = this.border;
    u.uUseSnap.value = sliding ? 1 : 0;
    u.tSnap.value = this.target?.texture ?? null;
    let push = 0;
    if (sliding) {
      const x = this.slide;
      // Half extent of the frame along the cut normal: the gutter starts just past the lower-right
      // corner and leaves past the upper-left one.
      const reach = 0.5 * (width * Math.abs(NORMAL.x) + height * Math.abs(NORMAL.y));
      const margin = u.uGutter.value + u.uLine.value * 2;
      // A short wind-up (the panel settles onto the page), then the cut slams across (cubic out).
      const sweep = clamp01((x - 0.12) / 0.88);
      const e = 1 - (1 - sweep) ** 3;
      u.uCut.value = (reach + margin) - e * 2 * (reach + margin);
      push = e * 0.32 * reach;
      u.uScale.value = 1 - 0.045 * smoothstep01(x / 0.3);
    } else {
      u.uCut.value = 1e6;
      u.uScale.value = 1;
    }
    u.uPush.value = push;
    u.uSpeed.value = sliding ? Math.min(60 * cssToBuffer, Math.abs(push - this.previousPush) * 0.9) : 0;
    this.previousPush = push;
    const autoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.target?.dispose();
    this.material.dispose();
  }
}

function smoothstep01(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

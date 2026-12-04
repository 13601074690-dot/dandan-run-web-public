import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Texture,
} from 'three';

/**
 * Prop glow from the 2026-10-27 reference: the held can burns in its element
 * colour and the thrown can drags a short comet tail (orange fire, ice blue).
 * Additive, depth-tested, never writes depth, so the ink-edge pass ignores it.
 */
export function createHalo(map: Texture, color: number, size: number): Sprite {
  const halo = new Sprite(new SpriteMaterial({
    map,
    color,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  }));
  halo.scale.setScalar(size);
  halo.renderOrder = 3;
  halo.name = 'prop-halo';
  return halo;
}

const TRAIL_VERTEX = /* glsl */ `
attribute float aSide;
attribute float aT;
varying float vSide;
varying float vT;
void main() {
  vSide = aSide;
  vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const TRAIL_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTail;
varying float vSide;
varying float vT;
void main() {
  float t = clamp(vT / uTail, 0.0, 1.0);
  float edge = abs(vSide);
  float bloom = 1.0 - smoothstep(0.04, 1.0, edge);
  float core = 1.0 - smoothstep(0.0, 0.39, edge);
  float fade = (1.0 - smoothstep(0.02, 1.0, t)) * (1.0 - t * 0.42);
  vec3 hot = mix(uColor, vec3(1.0), 0.68);
  vec3 light = uColor * bloom * 0.64 + hot * core * (0.45 - 0.26 * t);
  gl_FragColor = vec4(light * fade * uOpacity, 1.0);
}
`;

/**
 * Camera-facing comet ribbon. The CPU writes `points` world positions along
 * the analytic flight, head first; the strip is widened perpendicular to the
 * view ray and tapers to nothing at the tail.
 */
export class TrailRibbon {
  readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly attribute: BufferAttribute;
  private readonly material: ShaderMaterial;
  private readonly side = new Vector3();
  private readonly tangent = new Vector3();
  private readonly view = new Vector3();

  constructor(private readonly points: number, color: number) {
    const geometry = new BufferGeometry();
    this.positions = new Float32Array(points * 2 * 3);
    this.attribute = new BufferAttribute(this.positions, 3);
    this.attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.attribute);
    const sides = new Float32Array(points * 2);
    const ts = new Float32Array(points * 2);
    for (let i = 0; i < points; i += 1) {
      sides[i * 2] = -1;
      sides[i * 2 + 1] = 1;
      ts[i * 2] = i / (points - 1);
      ts[i * 2 + 1] = i / (points - 1);
    }
    geometry.setAttribute('aSide', new BufferAttribute(sides, 1));
    geometry.setAttribute('aT', new BufferAttribute(ts, 1));
    const index: number[] = [];
    for (let i = 0; i < points - 1; i += 1) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setIndex(index);
    this.material = new ShaderMaterial({
      vertexShader: TRAIL_VERTEX,
      fragmentShader: TRAIL_FRAGMENT,
      uniforms: {
        uColor: { value: new Color(color) },
        uOpacity: { value: 1 },
        uTail: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.mesh.name = 'prop-trail';
  }

  /** `samples[0]` is the head. `count` may be below `points` early in flight. */
  update(samples: readonly Vector3[], count: number, eye: Vector3, width: number, opacity = 1): void {
    const n = Math.min(count, this.points);
    if (n < 2) {
      this.mesh.visible = false;
      return;
    }
    for (let i = 0; i < this.points; i += 1) {
      const k = Math.min(i, n - 1);
      const p = samples[k];
      const prev = samples[Math.max(0, k - 1)];
      const next = samples[Math.min(n - 1, k + 1)];
      this.tangent.subVectors(prev, next);
      if (this.tangent.lengthSq() < 1e-10) this.tangent.set(0, 1, 0);
      this.view.subVectors(p, eye);
      this.side.crossVectors(this.tangent, this.view).normalize();
      const taper = (1 - k / (n - 1)) ** 0.8;
      const half = width * 0.5 * (0.22 + 0.78 * taper);
      const o = i * 6;
      this.positions[o] = p.x - this.side.x * half;
      this.positions[o + 1] = p.y - this.side.y * half;
      this.positions[o + 2] = p.z - this.side.z * half;
      this.positions[o + 3] = p.x + this.side.x * half;
      this.positions[o + 4] = p.y + this.side.y * half;
      this.positions[o + 5] = p.z + this.side.z * half;
    }
    this.attribute.needsUpdate = true;
    this.material.uniforms.uOpacity.value = opacity;
    this.material.uniforms.uTail.value = (n - 1) / (this.points - 1);
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

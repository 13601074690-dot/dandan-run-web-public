import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Points, ShaderMaterial, Vector3, Vector4,
} from 'three';

type Element = 'ice' | 'fire';
type Emission = 'muzzle' | 'release' | 'flight' | 'held';
type Shape = 0 | 1 | 2; // Mist, ice crystal, molten droplet.

const CAPACITY = 224;
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

const VERTEX = /* glsl */ `
uniform float uViewportHeight;
attribute vec4 aMotion;
attribute vec2 aShape;
varying vec4 vMotion;
varying vec2 vShape;

void main() {
  vMotion = aMotion;
  vShape = aShape;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  float pixelScale = uViewportHeight * projectionMatrix[1][1] * 0.5 / max(0.1, -view.z);
  gl_PointSize = clamp(aMotion.x * pixelScale, 1.5, 58.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec4 vMotion;
varying vec2 vShape;

float lobe(vec2 p, vec2 center, float radius) {
  return 1.0 - smoothstep(0.0, radius, length(p - center));
}

void main() {
  vec2 coord = 2.0 * gl_PointCoord - 1.0;
  float radius = length(coord);
  float sine = sin(vMotion.z);
  float cosine = cos(vMotion.z);
  vec2 p = mat2(cosine, -sine, sine, cosine) * coord;
  float age = vMotion.w;
  float seed = vShape.y;
  float opacity;
  vec3 color;

  if (vShape.x < 0.5) {
    // Overlapping lobes break the outline as the frost rolls and spreads.
    float core = lobe(p, vec2(-0.13, 0.04), 0.85);
    float curl = lobe(p, vec2(0.30, 0.19), 0.61);
    float wisp = lobe(p, vec2(0.17, -0.37), 0.54);
    float softNoise = 0.87 + 0.13 * sin(10.0 * p.x + 8.0 * p.y + seed * 6.28 + age * 3.4);
    opacity = min(1.0, core * 0.94 + curl * 0.52 + wisp * 0.40) * softNoise;
    color = mix(vec3(0.27, 0.59, 0.82), vec3(0.77, 0.93, 1.0), core);
  } else if (vShape.x < 1.5) {
    vec2 crystal = abs(p);
    float facet = 1.0 - smoothstep(0.23, 0.52, crystal.x + crystal.y * 0.63);
    float halo = 1.0 - smoothstep(0.02, 0.94, radius);
    opacity = facet * 0.83 + halo * 0.17;
    color = mix(vec3(0.22, 0.66, 0.95), vec3(0.85, 0.97, 1.0), facet);
  } else {
    // A darkening red rim and a hot asymmetric center read as a lava drop.
    float drop = length(vec2(p.x * 1.35, p.y * 0.82));
    float body = 1.0 - smoothstep(0.24, 0.53, drop);
    float hot = lobe(p, vec2(-0.07, 0.10), 0.46);
    float halo = 1.0 - smoothstep(0.06, 1.0, radius);
    opacity = body * 0.76 + halo * 0.24;
    vec3 crust = mix(vec3(0.68, 0.055, 0.012), vec3(0.38, 0.027, 0.009), age);
    vec3 ember = mix(vec3(1.0, 0.63, 0.17), vec3(1.0, 0.26, 0.042), age);
    color = mix(mix(vec3(1.0, 0.15, 0.025), crust, body), ember, hot);
  }

  opacity *= vMotion.y * (1.0 - smoothstep(0.84, 1.0, radius));
  if (opacity < 0.008) discard;
  gl_FragColor = vec4(color, opacity);
  #include <colorspace_fragment>
}
`;

interface Particle {
  position: Vector3;
  velocity: Vector3;
  age: number;
  life: number;
  size: number;
  opacity: number;
  angle: number;
  spin: number;
  shape: Shape;
  seed: number;
}

function dynamicAttribute(components: number): BufferAttribute {
  return new BufferAttribute(new Float32Array(CAPACITY * components), components).setUsage(DynamicDrawUsage);
}

/** One depth-tested batch for every launcher and throwable in the lobby. */
export class LobbyPropParticles {
  readonly group = new Group();
  private readonly position = dynamicAttribute(3);
  private readonly motion = dynamicAttribute(4);
  private readonly shape = dynamicAttribute(2);
  private readonly geometry = new BufferGeometry();
  private readonly material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uViewportHeight: { value: 720 } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly points = new Points(this.geometry, this.material);
  private readonly viewport = new Vector4();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly normal = new Vector3();
  private readonly particles: Particle[] = Array.from({ length: CAPACITY }, () => ({
    position: new Vector3(), velocity: new Vector3(), age: 0, life: 0,
    size: 0, opacity: 0, angle: 0, spin: 0, shape: 0, seed: 0,
  }));
  private count = 0;

  constructor() {
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('aMotion', this.motion);
    this.geometry.setAttribute('aShape', this.shape);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.name = 'prop-element-motes';
    this.points.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(this.viewport);
      this.material.uniforms.uViewportHeight.value = this.viewport.w;
    };
    this.group.name = 'lobby-prop-particles';
    this.group.add(this.points);
    this.clear();
  }

  emit(element: Element, kind: Emission, position: Vector3, direction: Vector3, strength = 1): void {
    if (strength <= 0) return;
    this.forward.copy(direction);
    if (this.forward.lengthSq() < 1e-8) this.forward.copy(UP);
    else this.forward.normalize();
    this.right.crossVectors(this.forward, Math.abs(this.forward.y) > 0.94 ? SIDE : UP).normalize();
    this.normal.crossVectors(this.right, this.forward);

    const muzzle = kind === 'muzzle';
    const release = kind === 'release';
    const burst = muzzle || release;
    if (element === 'ice') {
      const puffs = burst ? Math.max(1, Math.round((muzzle ? 5 : 3) * strength)) : 1;
      for (let i = 0; i < puffs; i += 1) this.spawn(0, kind, position, strength);
      const flakes = burst ? Math.round(2 * strength) : kind === 'flight' && Math.random() < 0.30 * strength ? 1 : 0;
      for (let i = 0; i < flakes; i += 1) this.spawn(1, kind, position, strength);
    } else {
      const drops = burst ? Math.max(1, Math.round((muzzle ? 5 : 4) * strength))
        : Math.random() < (kind === 'flight' ? 0.74 : 0.32) * strength ? 1 : 0;
      for (let i = 0; i < drops; i += 1) this.spawn(2, kind, position, strength);
    }
  }

  update(dt: number): void {
    if (this.count === 0) return;
    let i = 0;
    while (i < this.count) {
      const mote = this.particles[i];
      mote.age += dt;
      if (mote.age >= mote.life) {
        this.count -= 1;
        this.particles[i] = this.particles[this.count];
        this.particles[this.count] = mote;
        continue;
      }

      const fire = mote.shape === 2;
      const mist = mote.shape === 0;
      mote.velocity.multiplyScalar(Math.exp(-(fire ? 1.5 : mist ? 2.5 : 1.9) * dt));
      mote.velocity.y += (fire ? -4.9 : mist ? 0.25 : -0.82) * dt;
      mote.position.addScaledVector(mote.velocity, dt);
      const t = mote.age / mote.life;
      const fade = (1 - t) ** (mist ? 1.35 : 0.94);
      const grow = mist ? 0.66 + 1.35 * t : 1 - 0.23 * t;
      this.position.setXYZ(i, mote.position.x, mote.position.y, mote.position.z);
      this.motion.setXYZW(i, mote.size * grow, mote.opacity * fade, mote.angle + mote.spin * mote.age, t);
      this.shape.setXY(i, mote.shape, mote.seed);
      i += 1;
    }

    this.geometry.setDrawRange(0, this.count);
    this.group.visible = this.count > 0;
    this.position.needsUpdate = this.motion.needsUpdate = this.shape.needsUpdate = this.count > 0;
  }

  clear(): void {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
    this.group.visible = false;
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private spawn(shape: Shape, kind: Emission, origin: Vector3, strength: number): void {
    if (this.count >= CAPACITY) return;
    const mote = this.particles[this.count++];
    const mist = shape === 0;
    const fire = shape === 2;
    const burst = kind === 'muzzle' || kind === 'release';
    const angle = Math.random() * Math.PI * 2;
    const scatter = (Math.random() * 0.65 + 0.35) * (fire ? 1.08 : mist ? 0.42 : 0.65);
    const spread = burst ? scatter : scatter * 0.43;
    const launch = kind === 'muzzle' ? (fire ? 1.28 : 0.72)
      : kind === 'release' ? (fire ? 0.64 : 0.42) : kind === 'flight' ? -0.29 : 0.11;
    const offset = kind === 'flight' ? -0.08 : kind === 'muzzle' ? 0.04 : 0;
    mote.position.copy(origin).addScaledVector(this.forward, offset + Math.random() * 0.07)
      .addScaledVector(this.right, Math.cos(angle) * 0.053)
      .addScaledVector(this.normal, Math.sin(angle) * 0.053);
    mote.velocity.copy(this.forward).multiplyScalar(launch * (0.6 + Math.random() * 0.8))
      .addScaledVector(this.right, Math.cos(angle) * spread)
      .addScaledVector(this.normal, Math.sin(angle) * spread);
    mote.velocity.y += mist ? 0.13 : fire ? 0.55 + Math.random() * 0.53 : 0.28;
    mote.age = 0;
    mote.life = mist ? 0.38 + Math.random() * 0.29 : fire ? 0.22 + Math.random() * 0.18 : 0.29 + Math.random() * 0.24;
    mote.size = mist ? (burst ? 0.24 : 0.19) + Math.random() * 0.16
      : fire ? (burst ? 0.078 : 0.061) + Math.random() * 0.058 : 0.068 + Math.random() * 0.067;
    const intensity = burst ? 1 : kind === 'held' ? 0.70 : 0.80;
    mote.opacity = (mist ? 0.34 : fire ? 0.96 : 0.90) * intensity * Math.min(1, strength);
    mote.angle = Math.random() * Math.PI * 2;
    mote.spin = (Math.random() - 0.5) * (mist ? 2.2 : 7);
    mote.shape = shape;
    mote.seed = Math.random();
  }
}

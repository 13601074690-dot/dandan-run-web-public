import {
  AdditiveBlending, NormalBlending, BufferGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector2,
} from 'three';
import { curveUniforms } from './curved-world';
import { APERTURE_FRAGMENT, APERTURE_VERTEX, TreasureLightAperture } from './treasure-light-aperture';

const CURVE = /* glsl */ `
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
vec4 bent(vec4 world) {
  float d = max(0.0, dot(world.xyz - uCurveOrigin, uCurveForward) - uCurveStart);
  world.y -= d * d * uCurveCurvature;
  return world;
}
`;
const VERTEX = /* glsl */ `
${CURVE}
${APERTURE_VERTEX}
varying vec2 vUv;
uniform float uBillboard;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  if (uBillboard > 0.5) {
    world = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    world.xyz += vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x*size.x;
    world.xyz += vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y*size.y;
  }
  vCasePosition = (uWorldToCase * world).xyz;
  gl_Position = projectionMatrix * viewMatrix * bent(world);
}
`;
const PALETTE = /* glsl */ `
uniform float uPalette;
// 2026-11-13：0 = 原配色；1 = 新金光（琥珀 → 金 → 奶白，少一点过曝的白）；2 = 阻碍道具的暗紫光（掺暗黑紫）。
vec3 paletteColor(vec3 c, out float gain) {
  gain = 1.0;
  if (uPalette < 0.5) return c;
  float l = clamp(dot(c, vec3(0.42, 0.46, 0.12)), 0.0, 1.0);
  if (uPalette < 1.5) {
    vec3 lo = vec3(0.98, 0.42, 0.06), mid = vec3(1.0, 0.76, 0.22), hi = vec3(1.0, 0.95, 0.74);
    gain = 0.82;
    return l < 0.55 ? mix(lo, mid, l / 0.55) : mix(mid, hi, (l - 0.55) / 0.45);
  }
  vec3 lo = vec3(0.16, 0.0, 0.3), mid = vec3(0.56, 0.12, 0.95), hi = vec3(0.93, 0.72, 1.0);
  gain = 0.9;
  return l < 0.5 ? mix(lo, mid, l / 0.5) : mix(mid, hi, (l - 0.5) / 0.5);
}
`;
const FRAGMENT = /* glsl */ `
${PALETTE}
${APERTURE_FRAGMENT}
varying vec2 vUv;
uniform float uOpacity;
uniform float uTime;
uniform float uKind;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a;
  vec3 gold = vec3(1.0, 0.26, 0.018);
  float energy = 1.65;
  if (uKind < 0.5) {
    // 发光口内部保持干净的纯白，不刺眼过曝。
    float edge = length(max(abs(p) - vec2(0.78, 0.73), 0.0)) - 0.19;
    a = 1.0 - smoothstep(-0.055, 0.015, edge);
    float core = 1.0 - smoothstep(0.35, 0.98, max(abs(p.x), abs(p.y)));
    gold = mix(vec3(1.0, 0.93, 0.76), vec3(1.0, 1.0, 0.99), core);
    energy = 1.85;
  } else if (uKind < 1.5) {
    float across = pow(max(0.0, 1.0 - abs(p.x)), 1.8);
    float height = smoothstep(0.0, 0.06, vUv.y) * pow(1.0 - vUv.y, 1.15);
    float shimmer = 0.86 + 0.14 * sin(vUv.y * 12.0 - uTime * 2.5);
    a = across * height * shimmer;
    gold = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.62, 0.12), smoothstep(0.08, 0.72, vUv.y));
    energy = 1.05;
  } else if (uKind < 2.5) {
    float outer = exp(-pow((r - 0.78) * 16.0, 2.0)) * 0.65;
    float inner = exp(-pow((r - 0.54) * 20.0, 2.0)) * 0.35;
    a = outer + inner;
    gold = mix(vec3(1.0, 0.66, 0.18), vec3(1.0, 0.96, 0.84), inner);
    energy = 1.25;
  } else if (uKind < 3.5) {
    float angle = atan(p.y, p.x);
    float burstRays = pow(0.5 + 0.5 * cos(angle * 8.0), 7.0) * pow(max(0.0, 1.0 - r), 1.6);
    float horizontal = exp(-abs(p.y) * 52.0) * pow(max(0.0, 1.0 - abs(p.x)), 1.8);
    a = exp(-r*r*11.0) + horizontal * 0.45 + burstRays * 0.48;
    gold = mix(vec3(1.0, 0.70, 0.18), vec3(1.0, 0.98, 0.90), exp(-r*r*18.0));
    energy = 1.35;
  } else if (uKind < 4.5) {
    a = exp(-r*r*3.0) * (1.0 - smoothstep(0.76, 1.0, r));
    gold = mix(vec3(1.0, 0.72, 0.24), vec3(1.0, 0.99, 0.92), exp(-r*r*6.5));
    energy = 1.65;
  } else if (uKind < 5.5) {
    a = exp(-r*r*2.4) * (1.0 - smoothstep(0.70, 1.0, r));
    gold = mix(vec3(1.0, 0.60, 0.08), vec3(1.0, 0.86, 0.42), exp(-r*r*4.5));
    energy = 0.96;
  } else if (uKind < 6.5) {
    a = exp(-dot(p*p,vec2(4.2,3.2))) * (1.0-smoothstep(0.70,1.0,r));
    gold = mix(vec3(1.0,0.94,0.80),vec3(1.0,1.0,0.99),exp(-r*r*3.0));
    energy = 1.9;
  } else {
    // Light at the front lip only. The closed lid never casts an opening beam.
    float extent = 1.0 - smoothstep(0.38, 1.0, abs(p.x));
    float fine = exp(-abs(p.y) * 9.0);
    float falloff = exp(-abs(p.y) * 3.1) * (1.0 - smoothstep(0.62, 1.0, abs(p.y)));
    float pulse = 0.78 + 0.22 * sin(uTime * 15.0 - p.x * 7.0);
    gold = mix(vec3(1.0, 0.38, 0.03), vec3(1.0, 0.91, 0.48), fine);
    gl_FragColor = vec4(gold, (fine + 0.52 * falloff) * extent * uOpacity * pulse);
    return;
  }
  a *= uOpacity * apertureLight(vCasePosition);
  if (a < 0.003) discard;
  float gain;
  gold = paletteColor(gold, gain);
  // 暗紫的雾（普通混合层）真的压暗一点：掺进暗黑紫。
  if (uPalette > 1.5 && uKind > 4.5 && uKind < 5.5) { gold *= 0.55; a = min(1.0, a * 1.35); }
  gl_FragColor = vec4(gold * energy * gain, a);
}
`;
function uniforms() {
  return {
    uCurveOrigin: curveUniforms.origin, uCurveForward: curveUniforms.forward,
    uCurveCurvature: curveUniforms.curvature, uCurveStart: curveUniforms.start,
  };
}
function material(kind: number, aperture: TreasureLightAperture, billboard = false, palette = { value: 1 }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...uniforms(), ...aperture.uniforms, uKind: { value: kind }, uBillboard: { value: billboard ? 1 : 0 },
      uOpacity: { value: 0 }, uTime: { value: 0 }, uPalette: palette },
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, depthTest: true, side: DoubleSide,
    blending: AdditiveBlending, toneMapped: false,
  });
}

const PARTICLE_VERTEX = /* glsl */ `
${CURVE}
${APERTURE_VERTEX}
attribute vec4 aSeed;
uniform float uAge;
uniform float uViewport;
varying float vAlpha;
varying float vSeed;
varying float vBurst;
void main() {
  float burst = step(aSeed.w, 0.5);
  float life = mix(1.45 + aSeed.z * 1.2, 0.78 + aSeed.z * 0.62, burst);
  float age = mix(mod(max(0.0, uAge) + aSeed.y * life, life), max(0.0, uAge), burst);
  float t = age / life;
  float angle = aSeed.x * 6.283185;
  float radius = mix(0.24 + aSeed.y * 0.28, (1.25 + aSeed.y * 2.35) * pow(age, 0.85), burst);
  vec3 p = vec3(cos(angle) * radius, 0.315, sin(angle) * radius * 0.82);
  p.y += mix(age * (0.45 + aSeed.z * 0.85), (2.5 + aSeed.z * 3.1) * age - 2.1 * age * age, burst);
  p.x += sin(age * 2.0 + angle) * 0.08 * (1.0 - burst);
  vec4 world=modelMatrix * vec4(p, 1.0);
  vCasePosition=(uWorldToCase*world).xyz;
  vec4 view = viewMatrix * bent(world);
  gl_Position = projectionMatrix * view;
  float size = mix(0.055 + aSeed.y * 0.06, 0.085 + aSeed.y * 0.095, burst);
  gl_PointSize = clamp(size * uViewport * projectionMatrix[1][1] * 0.5 / max(0.1, -view.z), 1.5, 56.0);
  vAlpha = (1.0 - smoothstep(0.55, 1.0, t)) * smoothstep(0.0, 0.08, t) * step(0.0, uAge);
  vAlpha *= step(t, 1.0) * step(0.15, p.y) * (0.7 + 0.3 * sin(age * 16.0 + angle));
  vSeed = aSeed.x; vBurst = burst;
}
`;
const PARTICLE_FRAGMENT = /* glsl */ `\n${PALETTE}
${APERTURE_FRAGMENT}
varying float vAlpha;
varying float vSeed;
varying float vBurst;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r*r*20.0);
  float star = exp(-min(abs(p.x), abs(p.y))*32.0) * pow(max(0.0, 1.0-r), 2.0);
  float a = (core + star * 0.8) * vAlpha * apertureLight(vCasePosition);
  if (a < 0.008) discard;
  float gain;
  vec3 color = paletteColor(mix(vec3(1.0, 0.62, 0.14), vec3(1.0, 0.95, 0.76), vSeed), gain);
  gl_FragColor = vec4(color * 1.42 * gain, a * 0.88);
}
`;

/** Filled gold-white reservoir, soft radiance, flash, rays and two particle layers. */
export class TreasureBoxFx {
  readonly group = new Group();
  readonly aperture = new TreasureLightAperture();
  /** 共用调色：1 新金光（奖励 / 空盒），2 暗紫（阻碍道具）。 */
  readonly palette = { value: 1 };
  readonly seam = new Mesh(new PlaneGeometry(.8, .16), material(7, this.aperture));
  private readonly glow = new Mesh(new PlaneGeometry(1, 1), material(0,this.aperture,false,this.palette));
  private readonly flash = new Mesh(new PlaneGeometry(1, 1), material(3,this.aperture,true,this.palette));
  private readonly ring = new Mesh(new PlaneGeometry(1, 1), material(2,this.aperture,false,this.palette));
  private readonly radiance = new Mesh(new PlaneGeometry(1, 1), material(4,this.aperture,true,this.palette));
  private readonly goldenMist = new Mesh(new PlaneGeometry(1, 1), material(5,this.aperture,true,this.palette));
  private readonly whiteLayers = [0,1,2].map(()=>new Mesh(new PlaneGeometry(1,1),material(6,this.aperture,true,this.palette)));
  private readonly rays: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly particles: Points<BufferGeometry, ShaderMaterial>;
  private readonly viewport = new Vector2();

  constructor() {
    this.seam.name = 'Closed case front lip gold leak';
    this.seam.position.set(0, .286, .54);
    this.seam.renderOrder = 3;
    this.seam.frustumCulled = false;
    this.seam.visible = false;
    this.group.name = 'GTI mouth-only gold-white reservoir, three white layers, rays and sparks';
    this.glow.name = 'Gold inside the case';
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.308;
    this.glow.scale.set(1.24, 0.84, 1);
    this.radiance.name = 'Persistent gold-white radiance above the whole opening';
    this.radiance.position.y = 0.67;
    this.radiance.scale.set(2.5, 1.75, 1);
    this.goldenMist.name = 'Wide persistent golden mist visible from the chase camera';
    this.goldenMist.position.y = 1.65;
    this.goldenMist.scale.set(4.8, 4.0, 1);
    this.goldenMist.material.blending = NormalBlending;
    const whiteSizes=[[1.3,1.15,0.56],[1.4,3.4,1.66],[4.2,3.1,1.40]];
    this.whiteLayers.forEach((layer,i)=>{
      layer.name=['White-hot mouth core','Tall white rising column','Wide white crown'][i];
      const [width,height,y]=whiteSizes[i];layer.scale.set(width,height,1);layer.position.y=y;
    });
    this.flash.name = 'Opening flash';
    this.flash.position.y = 0.50;
    this.ring.name = 'Opening light ripple';
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.32;

    const positions: number[] = [], uv: number[] = [];
    const rayCount = 10;
    for (let i = 0; i < rayCount; i++) {
      const angle = (i / rayCount) * Math.PI * 2;
      const height = 1.95 + (Math.sin(i * 8.1) * 0.5 + 0.5) * 1.05;
      const spread = 0.68 + (i % 3) * 0.28;
      const width = 0.28 + (i % 2) * 0.12;
      const bx = Math.cos(angle) * 0.38, bz = Math.sin(angle) * 0.26;
      const tx = Math.cos(angle) * spread, tz = Math.sin(angle) * spread;
      const sx = Math.cos(angle + Math.PI / 2) * width, sz = Math.sin(angle + Math.PI / 2) * width;
      const verts = [[bx-sx*0.26, 0.31, bz-sz*0.26], [bx+sx*0.26, 0.31, bz+sz*0.26],
        [tx-sx, height, tz-sz], [tx+sx, height, tz+sz]];
      const coords = [[0,0],[1,0],[0,1],[1,1]];
      for (const k of [0,1,2,2,1,3]) { positions.push(...verts[k]); uv.push(...coords[k]); }
    }
    const rayGeometry = new BufferGeometry();
    rayGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    rayGeometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    this.rays = new Mesh(rayGeometry, material(1,this.aperture,false,this.palette));
    this.rays.name = 'Ten soft outward gold fan beams';
    const seeds: number[] = [];
    const particleCount = 72;
    for (let i = 0; i < particleCount; i++) seeds.push(((i*0.618034)%1), ((i*0.414214+0.13)%1), ((i*0.732051+0.31)%1), i < 42 ? 0 : 1);
    const pg = new BufferGeometry();
    pg.setAttribute('position', new Float32BufferAttribute(new Float32Array(particleCount*3), 3));
    pg.setAttribute('aSeed', new Float32BufferAttribute(seeds, 4));
    this.particles = new Points(pg, new ShaderMaterial({
      uniforms: { ...uniforms(), ...this.aperture.uniforms, uAge: { value: -1 }, uViewport: { value: 720 }, uPalette: this.palette },
      vertexShader: PARTICLE_VERTEX, fragmentShader: PARTICLE_FRAGMENT,
      transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, toneMapped: false,
    }));
    this.particles.name = '42 soft outward burst sparks and 30 rising motes';
    this.particles.onBeforeRender = renderer => {
      this.particles.material.uniforms.uViewport.value = renderer.getDrawingBufferSize(this.viewport).y;
    };
    this.group.add(this.goldenMist, this.glow, this.radiance, ...this.whiteLayers, this.flash, this.ring, this.rays, this.particles);
    this.group.traverse(o => { o.frustumCulled = false; o.renderOrder = 3; });
    this.goldenMist.renderOrder = 2;
    this.group.visible = false;
  }

  sample(age: number, reveal: number): void {
    this.group.visible = age > 0 && reveal > 0;
    if (!this.group.visible) return;
    const pop = Math.exp(-Math.max(0, age - 0.05) * 6.0) * Math.min(1, age / 0.04);
    const erupt = Math.min(1, age / 0.18);
    const rayExpand = 1 + pop * 0.24;
    // 略微增强向外散发的光效，同时保持口部纯白干净无光污染。
    this.glow.material.uniforms.uOpacity.value = reveal * (1.0 + pop * 0.16);
    this.radiance.material.uniforms.uOpacity.value = reveal * (0.76 + pop * 0.36);
    this.radiance.scale.set(2.3 + pop * 0.65, 1.6 + pop * 0.50, 1);
    this.goldenMist.material.uniforms.uOpacity.value = reveal * (0.38 + pop * 0.12);
    this.whiteLayers.forEach((layer,i)=>{
      layer.material.uniforms.uOpacity.value=reveal*([0.84,0.22,0.09][i]+pop*0.22);
    });
    this.flash.material.uniforms.uOpacity.value = pop * 0.96;
    this.flash.scale.set(2.7 + age * 2.3, 2.0 + age * 1.8, 1);
    this.flash.visible = age < 0.65;
    this.ring.scale.setScalar(0.92 + Math.min(0.6, age) * 3.4);
    this.ring.material.uniforms.uOpacity.value = Math.max(0, 1-age/0.58) * reveal * 0.62;
    this.ring.visible = age < 0.58;
    this.rays.material.uniforms.uOpacity.value = reveal * (0.70 + pop * 0.36);
    this.rays.material.uniforms.uTime.value = age;
    this.rays.scale.set(rayExpand * (0.62 + 0.38 * erupt), 0.42 + 0.58 * erupt + pop * 0.14, rayExpand * (0.62 + 0.38 * erupt));
    this.rays.rotation.y = Math.sin(age*0.55)*0.055;
    this.particles.material.uniforms.uAge.value = age;
  }

  sampleClosedSeam(age: number): void {
    this.seam.visible = age >= 0;
    if (!this.seam.visible) return;
    this.seam.material.uniforms.uTime.value = age;
    this.seam.material.uniforms.uOpacity.value = Math.min(1, age / 0.085) * .85;
  }

  dispose(): void {
    for (const mesh of [this.seam, this.glow, this.radiance, this.goldenMist, ...this.whiteLayers, this.flash, this.ring, this.rays, this.particles]) {
      mesh.geometry.dispose(); mesh.material.dispose();
    }
  }
}

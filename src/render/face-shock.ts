import {
  DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix3, Matrix4, NoColorSpace, RGBAFormat, RGFormat,
  SRGBColorSpace, TextureLoader, Vector3, Vector4,
  type Material, type Texture, type SkinnedMesh,
} from 'three';

/**
 * v0.15 opening shocked faces (user round-2 feedback, refs p1–p5). The faces
 * are photographs spread over many Tripo UV islands, so the expression cannot
 * be painted in texture space. Instead `tools/kiro-face-capture.mjs` renders
 * each face head-on in its head-bone bind space, LivePortrait (local, see
 * `tools/kiro-lp-expr.py`) edits that picture into an 8-frame neutral →
 * startled → terrified transition, and this layer projects the frames back
 * with the very same bind-space matrix. Only the albedo sample changes, so
 * lighting, outlines and the print look stay the material's own.
 */
export interface FaceShockData {
  schemaVersion: number;
  id: string;
  head: string;
  faceMesh: string;
  frame: { center: number[]; right: number[]; up: number[]; front: number[]; half: number };
  rect: [number, number, number];
  atlas: { file: string; cols: number; rows: number; cell: number; frames: number };
  mask: { file: string; size: number };
  /**
   * Vertex count of `faceMesh` at capture time. The atlas, mask and relief
   * only fit that exact mesh; after a model swap the layer stays off until
   * the face pipeline is re-run (archive/character-baseline-v0.15.0-20261031/README.md).
   */
  faceVertices?: number | null;
  /**
   * Optional smooth surface over the original mouth (tools/kiro-face-build.mjs):
   * uint16le pairs [target (q.z + 1) / 2, weight], rows from the crop bottom.
   */
  relief?: { file: string; size: number };
  keys: { neutral: number; startled: number; terrified: number };
}

export interface FaceShockAssets {
  data: FaceShockData;
  atlas: Texture;
  mask: Texture;
  relief: Texture | null;
}

export type FaceShockUniforms = {
  uFaceShockAtlas: { value: Texture };
  uFaceShockMask: { value: Texture };
  uFaceShockMatrix: { value: Matrix4 };
  uFaceShockFront: { value: Vector3 };
  uFaceShockHead: { value: number };
  /** rg = smooth target q.z, weight (see FaceShockData.relief). */
  uFaceShockRelief: { value: Texture };
  /** xy = crop origin, z = 1 / crop size, w = 1 when a relief is bound. */
  uFaceShockRect: { value: Vector4 };
  uFaceShockGrid: { value: Vector4 };
  /** x = frame position (0 … frames-1), y = overall weight. */
  uFaceShockState: { value: Vector4 };
};

const placeholder = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
placeholder.needsUpdate = true;

export function createFaceShockUniforms(): FaceShockUniforms {
  return {
    uFaceShockAtlas: { value: placeholder },
    uFaceShockMask: { value: placeholder },
    uFaceShockMatrix: { value: new Matrix4() },
    uFaceShockFront: { value: new Vector3(0, 0, 1) },
    uFaceShockHead: { value: -1 },
    uFaceShockRelief: { value: placeholder },
    uFaceShockRect: { value: new Vector4(0, 0, 1, 0) },
    uFaceShockGrid: { value: new Vector4(1, 1, 0, 512) },
    uFaceShockState: { value: new Vector4(0, 0, 0, 0) },
  };
}

export const FACE_SHOCK_VERTEX_PARS = /* glsl */ `
uniform mat4 uFaceShockMatrix;
uniform vec3 uFaceShockFront;
uniform float uFaceShockHead;
uniform sampler2D uFaceShockRelief;
uniform vec4 uFaceShockRect;
uniform vec4 uFaceShockState;
varying vec3 vFaceShock;
float faceShockLift = 0.0;
// Bind-space normal after the relief bend (zero until FACE_SHOCK_NORMAL ran).
vec3 faceShockBindNormal = vec3(0.0);
// Bind-space lift that raises a vertex of the original mouth's concavities
// (lip crease, teeth slits) to the baked smooth surface; x = bind units,
// y = capture q units. Zero unless a relief is bound and the shock is on.
vec2 faceShockReliefLift(vec3 p, vec3 n) {
  if (uFaceShockRect.w <= 0.0 || uFaceShockState.y <= 0.0 || uFaceShockHead < 0.0) return vec2(0.0);
  vec4 q = uFaceShockMatrix * vec4(p, 1.0);
  vec2 local = (q.xy - uFaceShockRect.xy) * uFaceShockRect.z;
  if (local.x <= 0.0 || local.y <= 0.0 || local.x >= 1.0 || local.y >= 1.0) return vec2(0.0);
  vec2 relief = texture2D(uFaceShockRelief, local).rg;
  float deficit = max(0.0, relief.x - q.z);
  // Only the shallow smile sculpt (crease ≤ 0.02, 鲁鲁's teeth ≤ 0.14 q): the
  // mouth bag (0.2–0.35) and the back of the skull (≈ 1.0–1.3) sit behind the
  // same pixels and must never collapse forward (probe relief-verts).
  deficit *= 1.0 - smoothstep(0.16, 0.24, deficit);
  deficit *= smoothstep(-0.45, -0.1, dot(normalize(n), uFaceShockFront));
  float dq = deficit * relief.y * clamp(uFaceShockState.y, 0.0, 1.0);
  float perUnit = (uFaceShockMatrix * vec4(uFaceShockFront, 0.0)).z;
  return vec2(dq / max(perUnit, 1e-6), dq);
}
// 1 on the face's own front surface, 0 for anything sitting behind the same
// crop pixels (mouth bag, ears, the back of the skull). relief.x is the
// captured front depth (-1 where the capture saw no surface).
// 2026-11-01 task 4: without this the smooth-normal bend below also turned
// the back of the head towards the front, and the facing gate then let the
// projected face through onto the back of the head while running away.
float faceShockFrontGate(float qz, float frontDepth, vec3 n) {
  if (frontDepth <= -0.98) return 0.0;
  float behind = frontDepth - qz;
  return (1.0 - smoothstep(0.16, 0.24, behind)) * smoothstep(-0.45, -0.1, dot(normalize(n), uFaceShockFront));
}
// Bind-space normal of the baked smooth surface (xyz) and its blend weight (w).
// The original smile's crease walls face up/down and toon-shade into a dark
// cheek-to-cheek line even where the lift is tiny (probe fs11, 2026-10-31),
// so shading follows the smooth surface wherever the relief weight is set.
vec4 faceShockReliefNormal(vec3 p, vec3 vertexNormal) {
  if (uFaceShockRect.w <= 0.0 || uFaceShockState.y <= 0.0 || uFaceShockHead < 0.0) return vec4(0.0);
  vec4 q = uFaceShockMatrix * vec4(p, 1.0);
  vec2 local = (q.xy - uFaceShockRect.xy) * uFaceShockRect.z;
  if (local.x <= 0.0 || local.y <= 0.0 || local.x >= 1.0 || local.y >= 1.0) return vec4(0.0);
  float e = 1.5 / 128.0;
  vec2 here = texture2D(uFaceShockRelief, local).rg;
  float w = here.y * faceShockFrontGate(q.z, here.x, vertexNormal);
  if (w <= 0.0) return vec4(0.0);
  float dx = (texture2D(uFaceShockRelief, local + vec2(e, 0.0)).r - texture2D(uFaceShockRelief, local - vec2(e, 0.0)).r) / (2.0 * e);
  float dy = (texture2D(uFaceShockRelief, local + vec2(0.0, e)).r - texture2D(uFaceShockRelief, local - vec2(0.0, e)).r) / (2.0 * e);
  // Surface q.z = T(local); dT/dq.xy = dT/dlocal * rect.z. Normals map by M^T.
  vec3 nq = vec3(-dx * uFaceShockRect.z, -dy * uFaceShockRect.z, 1.0);
  vec3 n = normalize(nq * mat3(uFaceShockMatrix));
  return vec4(n, w * clamp(uFaceShockState.y, 0.0, 1.0));
}
`;

/** Injected after beginnormal_vertex: lift amount and the matching normal. */
export const FACE_SHOCK_NORMAL = /* glsl */ `
  {
    float faceShockReliefHead = 1.0;
    #ifdef USE_SKINNING
      faceShockReliefHead = dot(skinWeight, vec4(equal(skinIndex, vec4(uFaceShockHead))));
    #endif
    float faceShockReliefMask = smoothstep(0.35, 0.7, faceShockReliefHead);
    vec2 faceShockLiftPair = faceShockReliefLift(position, objectNormal) * faceShockReliefMask;
    faceShockLift = faceShockLiftPair.x;
    // Raised crease walls would keep their steep normals (dark shade folds):
    // shade the whole relief area with the smooth surface's own normal.
    vec4 faceShockSmooth = faceShockReliefNormal(position, objectNormal);
    float faceShockBend = max(faceShockSmooth.w * faceShockReliefMask * 0.92, smoothstep(0.0, 0.012, faceShockLiftPair.y) * 0.85);
    if (faceShockBend > 0.0) {
      vec3 faceShockTarget = faceShockSmooth.w > 0.0 ? faceShockSmooth.xyz : uFaceShockFront;
      objectNormal = normalize(mix(objectNormal, faceShockTarget, faceShockBend));
    }
    faceShockBindNormal = objectNormal;
  }
`;

/** Needs the raw bind-space `position`/`normal`; injected after begin_vertex. */
export const FACE_SHOCK_VERTEX = /* glsl */ `
  transformed += uFaceShockFront * faceShockLift;
  {
    vec4 faceShockQ = uFaceShockMatrix * vec4(position, 1.0);
    // Lifted crease walls take the full projection: facing uses the bent normal.
    vec3 faceShockN = dot(faceShockBindNormal, faceShockBindNormal) > 0.0 ? faceShockBindNormal : normal;
    float faceShockFacing = dot(normalize(faceShockN), uFaceShockFront);
    float faceShockHeadWeight = 1.0;
    #ifdef USE_SKINNING
      faceShockHeadWeight = dot(skinWeight, vec4(equal(skinIndex, vec4(uFaceShockHead))));
    #endif
    // Depth gate (task 4): only vertices near the captured front surface take
    // the photo; the back of the head shares the same crop pixels. Generous
    // (0.22–0.40 q) so cheeks, nose sides and jaw keep the full projection.
    float faceShockDepth = 1.0;
    if (uFaceShockRect.w > 0.0) {
      vec2 faceShockLocalV = (faceShockQ.xy - uFaceShockRect.xy) * uFaceShockRect.z;
      if (faceShockLocalV.x > 0.0 && faceShockLocalV.y > 0.0 && faceShockLocalV.x < 1.0 && faceShockLocalV.y < 1.0) {
        float faceShockFront = texture2D(uFaceShockRelief, faceShockLocalV).r;
        if (faceShockFront > -0.98) faceShockDepth = 1.0 - smoothstep(0.22, 0.40, faceShockFront - faceShockQ.z);
      }
    }
    vFaceShock = vec3(faceShockQ.xy, smoothstep(-0.35, -0.05, faceShockFacing) * smoothstep(0.35, 0.7, faceShockHeadWeight) * faceShockDepth * step(0.0, uFaceShockHead));
  }
`;

export const FACE_SHOCK_FRAGMENT_PARS = /* glsl */ `
uniform sampler2D uFaceShockAtlas;
uniform sampler2D uFaceShockMask;
uniform vec4 uFaceShockRect;
uniform vec4 uFaceShockGrid;
uniform vec4 uFaceShockState;
varying vec3 vFaceShock;
float faceShockAmount = 0.0;
vec2 faceShockLocal = vec2(0.0);
vec2 faceShockCell(vec2 local, float k) {
  float col = mod(k, uFaceShockGrid.x);
  float row = floor(k / uFaceShockGrid.x + 1e-4);
  return vec2((col + local.x) / uFaceShockGrid.x, (uFaceShockGrid.y - 1.0 - row + local.y) / uFaceShockGrid.y);
}
vec3 faceShockColor(vec2 local) {
  float f = clamp(uFaceShockState.x, 0.0, uFaceShockGrid.z);
  float k0 = floor(f);
  float k1 = min(k0 + 1.0, uFaceShockGrid.z);
  vec2 inset = vec2(1.0 / uFaceShockGrid.w);
  vec2 l = clamp(local, inset, 1.0 - inset);
  vec3 a = texture2D(uFaceShockAtlas, faceShockCell(l, k0)).rgb;
  vec3 b = texture2D(uFaceShockAtlas, faceShockCell(l, k1)).rgb;
  return mix(a, b, f - k0);
}
vec4 faceShockApply(vec4 base) {
  faceShockAmount = 0.0;
  if (uFaceShockState.y <= 0.0 || vFaceShock.z <= 0.0) return base;
  vec2 local = (vFaceShock.xy - uFaceShockRect.xy) * uFaceShockRect.z;
  if (local.x <= 0.0 || local.y <= 0.0 || local.x >= 1.0 || local.y >= 1.0) return base;
  float amount = texture2D(uFaceShockMask, local).r * vFaceShock.z * clamp(uFaceShockState.y, 0.0, 1.0);
  if (amount <= 0.002) return base;
  faceShockAmount = amount;
  faceShockLocal = local;
  return vec4(mix(base.rgb, faceShockColor(local), amount), base.a);
}
`;

/** Same layer on a three-vrm MToon face material (特特's VRM). */
export function patchMToonFaceShock(material: Material, uniforms: FaceShockUniforms): void {
  if (material.userData.faceShock) return;
  material.userData.faceShock = uniforms;
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = FACE_SHOCK_VERTEX_PARS + shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>\n${FACE_SHOCK_NORMAL}`,
    ).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${FACE_SHOCK_VERTEX}`,
    );
    shader.fragmentShader = FACE_SHOCK_FRAGMENT_PARS + shader.fragmentShader.replace(
      'vec4 sampledDiffuseColor = texture2D( map, mapUv );',
      'vec4 sampledDiffuseColor = texture2D( map, mapUv );\n    sampledDiffuseColor = faceShockApply( sampledDiffuseColor );',
    ).replace(
      // 特特's VRM uses the same photo as its MToon shade texture: the shaded
      // side must take the projected expression too, or the original smile
      // shows through wherever the face is in shade (probe fa3, 2026-10-31).
      'material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;',
      `vec3 faceShockShade = texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;
    if ( faceShockAmount > 0.0 ) faceShockShade = mix( faceShockShade, faceShockColor( faceShockLocal ), faceShockAmount );
    material.shadeColor *= faceShockShade;`,
    );
  };
  material.customProgramCacheKey = () => `${previousKey()}|face-shock-v4`;
  material.needsUpdate = true;
}

const loader = new TextureLoader();
const cache = new Map<string, Promise<FaceShockAssets | null>>();

/** Relief surface as a linearly filtered half-float RG texture (WebGL2 core). */
async function loadRelief(url: URL, size: number): Promise<Texture | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const raw = new Uint16Array(await response.arrayBuffer());
    if (raw.length !== size * size * 2) return null;
    const halves = new Uint16Array(raw.length);
    for (let i = 0; i < raw.length; i += 2) {
      halves[i] = DataUtils.toHalfFloat((raw[i] / 65535) * 2 - 1);
      halves[i + 1] = DataUtils.toHalfFloat(raw[i + 1] / 65535);
    }
    const texture = new DataTexture(halves, size, size, RGFormat, HalfFloatType);
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  } catch (error) {
    console.warn('[face-shock] relief unavailable', url.href, error);
    return null;
  }
}

/** Shocked-face frames of one character, or null when the export is absent. */
export function loadFaceShock(id: string): Promise<FaceShockAssets | null> {
  let pending = cache.get(id);
  if (!pending) {
    const base = new URL(`./assets/characters/faces/`, location.href);
    pending = (async () => {
      const response = await fetch(new URL(`${id}-shock.json`, base));
      if (!response.ok) return null;
      const data = await response.json() as FaceShockData;
      if (data.schemaVersion !== 1 || data.id !== id) return null;
      const [atlas, mask] = await Promise.all([
        loader.loadAsync(new URL(data.atlas.file, base).href),
        loader.loadAsync(new URL(data.mask.file, base).href),
      ]);
      atlas.colorSpace = SRGBColorSpace;
      mask.colorSpace = NoColorSpace;
      return { data, atlas, mask, relief: data.relief ? await loadRelief(new URL(data.relief.file, base), data.relief.size) : null };
    })().catch((error: unknown) => {
      console.warn('[face-shock] unavailable', id, error);
      return null;
    });
    cache.set(id, pending);
  }
  return pending;
}

/** Bind one skinned face mesh: the same bind-space projection the capture used. */
export function bindFaceShock(uniforms: FaceShockUniforms, mesh: SkinnedMesh, assets: FaceShockAssets): boolean {
  const { data } = assets;
  const head = mesh.skeleton.bones.findIndex((bone) => bone.name === data.head);
  if (head < 0) return false;
  const vertices = mesh.geometry.getAttribute('position')?.count ?? 0;
  if (data.faceVertices && vertices !== data.faceVertices) {
    console.warn('[face-shock] face mesh changed, shocked face disabled until re-captured', data.id, mesh.name, vertices, '!=', data.faceVertices);
    return false;
  }
  const toHead = new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[head], mesh.bindMatrix);
  const r = new Vector3().fromArray(data.frame.right);
  const u = new Vector3().fromArray(data.frame.up);
  const f = new Vector3().fromArray(data.frame.front);
  const c = new Vector3().fromArray(data.frame.center);
  const h = data.frame.half;
  const basis = new Matrix4().set(
    r.x / (2 * h), r.y / (2 * h), r.z / (2 * h), 0.5 - r.dot(c) / (2 * h),
    u.x / (2 * h), u.y / (2 * h), u.z / (2 * h), 0.5 - u.dot(c) / (2 * h),
    f.x / h, f.y / h, f.z / h, -f.dot(c) / h,
    0, 0, 0, 1,
  );
  uniforms.uFaceShockMatrix.value.multiplyMatrices(basis, toHead);
  uniforms.uFaceShockFront.value.copy(f).applyMatrix3(new Matrix3().setFromMatrix4(toHead.clone().invert())).normalize();
  uniforms.uFaceShockHead.value = head;
  uniforms.uFaceShockRect.value.set(data.rect[0], data.rect[1], 1 / data.rect[2], assets.relief ? 1 : 0);
  uniforms.uFaceShockRelief.value = assets.relief ?? placeholder;
  uniforms.uFaceShockGrid.value.set(data.atlas.cols, data.atlas.rows, data.atlas.frames - 1, data.atlas.cell);
  uniforms.uFaceShockAtlas.value = assets.atlas;
  uniforms.uFaceShockMask.value = assets.mask;
  return true;
}

/**
 * Expression curve used by the opening: `shock` 0 → neutral photo,
 * 1 → startled key (A), 2 → terrified key (B). Returns [frame, weight].
 */
export function faceShockState(data: FaceShockData, shock: number): [number, number] {
  const s = Math.max(0, Math.min(2, shock));
  const startled = data.keys.startled;
  const terrified = data.keys.terrified;
  const frame = s <= 1 ? s * startled : startled + (s - 1) * (terrified - startled);
  // The neutral re-synthesis takes over gradually, so the photo never pops.
  const weight = Math.min(1, s / 0.25);
  return [frame, weight * weight * (3 - 2 * weight)];
}

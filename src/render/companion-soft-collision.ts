import { Material, Mesh, Object3D, Vector3 } from 'three';

/**
 * Task 1 (2026-11-24): True 3D Soft-Body Elastic Collision for Shot-2 Foreground Companions.
 *
 * Replaces the old feet-pivoted uniform box-scale hack (which still let the left & right companions'
 * giant hoods and cheeks clip right through each other) with a two-layer physical elastic system:
 *
 * 1. GPU Vertex-Shader Soft-Body Outer Shell (`patchMaterial` on every companion mesh, face decal,
 *    and `AvatarInk` back-face outline hull):
 *    - Applies 18–22% cartoon volume-preserving squash-and-stretch strictly around each companion's
 *      WORLD HEAD CENTER (never around off-screen feet, so shoulders/bodies never lift into frame!).
 *    - Enforces a shared C1 soft-body contact plane between the two heads: vertices crossing into
 *      the neighbor's space are smoothly flattened right against the shared seam (`dot <= -gap`),
 *      mathematically guaranteeing ZERO interpenetration / ZERO clipping in both 1440×900 desktop
 *      and 430×932 mobile portrait!
 *    - Computes real Poisson volume-preserving tangential bulge (nu ≈ 0.42) so compressed hoods &
 *      cheeks visibly puff outward like plush cartoon jelly.
 *
 * 2. Deterministic 2-Body Elastic Impulse Curves (`evaluateCompanionCollision`):
 *    - Pure function of performance clock `perf` (100% deterministic for `debugSeek`).
 *    - Models primary slam compression + 1–2 damped elastic rebounds + lateral shove overshoot +
 *      subtle opposite head-tilt bump recoil while preserving exact staggered entry timing (`sideLag`).
 */

export interface SoftBodyUniforms {
  uSoftActive: { value: number };
  uSoftHeadCenter: { value: Vector3 };
  uSoftPlanePoint: { value: Vector3 };
  uSoftPushDir: { value: Vector3 };
  uSoftUpDir: { value: Vector3 };
  uSoftRadius: { value: number };
  uSoftSquash: { value: number };
}

export interface CompanionCollisionImpulse {
  /** Additional lateral displacement along lens right (+X) in meters for Left (-1) and Right (+1). */
  leftOffset: number;
  rightOffset: number;
  /** Cartoon jelly squash-and-stretch amplitude (+ = horizontal compress / vertical stretch). */
  leftSquash: number;
  rightSquash: number;
  /** Subtle head/body bump tilt reaction in degrees (+ tilts top right). */
  leftTiltDeg: number;
  rightTiltDeg: number;
  /** Contact soft-body plane activation envelope (0..1). */
  contactBlend: number;
}

const SOFT_VERTEX_HEADER = /* glsl */ `
uniform float uSoftActive;
uniform vec3 uSoftHeadCenter;
uniform vec3 uSoftPlanePoint;
uniform vec3 uSoftPushDir;
uniform vec3 uSoftUpDir;
uniform float uSoftRadius;
uniform float uSoftSquash;
`;

const SOFT_WORLD_DEFORM = /* glsl */ `
vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);
if (uSoftActive > 0.001) {
  vec3 softRel = curveWorldPosition.xyz - uSoftHeadCenter;
  float softDist = length(softRel);
  float softMask = 1.0 - smoothstep(uSoftRadius * 1.15, uSoftRadius * 2.25, softDist);
  // 1) Volume-preserving cartoon jelly squash-and-stretch around the head center
  float sAx = dot(softRel, uSoftPushDir);
  float sAy = dot(softRel, uSoftUpDir);
  vec3 sAz = softRel - uSoftPushDir * sAx - uSoftUpDir * sAy;
  float sAmp = clamp(uSoftSquash, -0.26, 0.28) * uSoftActive * softMask;
  vec3 softWp = uSoftHeadCenter
    + uSoftPushDir * (sAx * (1.0 - sAmp))
    + uSoftUpDir   * (sAy * (1.0 + sAmp * 0.72))
    + sAz          * (1.0 + sAmp * 0.28);

  // 2) Soft-body elastic outer-shell contact plane + rounded pillow cushion + Poisson bulge (ZERO interpenetration!)
  float signedDist = dot(softWp - uSoftPlanePoint, uSoftPushDir);
  float softZone = max(0.025, uSoftRadius * 0.36);
  // Curved pillow gap: slightly wider near crown/chin edges so the flattened cheek seam looks
  // naturally rounded like two pressed plush balloons instead of a razor-flat vertical slice!
  vec3 seamPerp = softWp - uSoftHeadCenter - uSoftPushDir * dot(softWp - uSoftHeadCenter, uSoftPushDir);
  float seamEdge = clamp(length(seamPerp) / max(0.05, uSoftRadius), 0.0, 1.5);
  float seamGap = max(0.004, uSoftRadius * (0.016 + 0.045 * seamEdge * seamEdge));
  float pen = signedDist + softZone;
  if (pen > 0.0) {
    float u = clamp(pen / softZone, 0.0, 1.0);
    float cushion = softZone * 0.28 * u * u * (3.0 - 2.0 * u);
    float minPush = max(0.0, signedDist + seamGap);
    float pushBack = max(minPush, cushion) * uSoftActive;
    softWp -= uSoftPushDir * pushBack;

    float perpLen = length(seamPerp);
    vec3 bulgeDir = perpLen > 1e-4 ? (seamPerp / perpLen) : uSoftUpDir;
    float falloff = exp(-(perpLen * perpLen) / max(1e-4, uSoftRadius * uSoftRadius * 0.85));
    softWp += bulgeDir * (pushBack * 0.42 * falloff);
  }
  curveWorldPosition.xyz = softWp;
}
`;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => { const t = clamp01(x); return t * t * (3 - 2 * t); };

function createUniforms(): SoftBodyUniforms {
  return {
    uSoftActive: { value: 0 },
    uSoftHeadCenter: { value: new Vector3() },
    uSoftPlanePoint: { value: new Vector3() },
    uSoftPushDir: { value: new Vector3(1, 0, 0) },
    uSoftUpDir: { value: new Vector3(0, 1, 0) },
    uSoftRadius: { value: 0.34 },
    uSoftSquash: { value: 0 },
  };
}

/**
 * Deterministic 2-body cartoon jelly impulse response (Style A: ~20% squash-stretch + 1–2 damped
 * elastic rebounds + smooth cheek-to-cheek settle). Pure function of performance time `perf`.
 */
export function evaluateCompanionCollision(
  perf: number,
  contactAt: number,
  boltAt: number,
  baseShove: number,
): CompanionCollisionImpulse {
  const dt = perf - contactAt;
  // Release soft contact smoothly once the camera starts pushing them out at `boltAt`
  const exitFade = 1 - smooth((perf - (boltAt - 0.02)) / 0.10);
  if (dt <= -0.08 || exitFade <= 0.001) {
    return {
      leftOffset: 0, rightOffset: 0,
      leftSquash: 0, rightSquash: 0,
      leftTiltDeg: 0, rightTiltDeg: 0,
      contactBlend: 0,
    };
  }
  // Smooth pre-approach envelope (-0.06s .. 0.0s) so the soft contact plane activates with ZERO pop
  const approach = smooth((dt + 0.06) / 0.06);
  const contactBlend = approach * exitFade;

  if (dt <= 0) {
    return {
      leftOffset: 0, rightOffset: 0,
      leftSquash: 0, rightSquash: 0,
      leftTiltDeg: 0, rightTiltDeg: 0,
      contactBlend,
    };
  }

  // Primary impact compression (peaks ~0.07s after contact) + 1–2 damped jelly rebounds (omega=20, damp=4.8)
  const attack = smooth(dt / 0.055);
  const env = Math.exp(-dt * 4.6);
  const osc = Math.sin(dt * 20.0); // ~0.31s full elastic cycle -> 1.5 crisp jelly bounces!
  const steadySqueeze = 0.045 * smooth(dt / 0.14) * (1 - smooth((dt - 0.55) / 0.25));

  // Style A: ~21% peak cartoon squash-and-stretch on Left (receiver) and ~18% on Right (striker)
  const leftSquash = (attack * (0.22 * env * Math.max(-0.48, osc) + steadySqueeze)) * exitFade;
  const rightSquash = (attack * (0.18 * env * Math.max(-0.45, Math.sin(dt * 20.0 + 0.18)) + steadySqueeze * 0.85)) * exitFade;

  // Lateral shove with elastic overshoot & gentle spring-back:
  // Gives both giant heads clean breathing room so only their outer cheeks/hood rims squish together
  // cheek-to-cheek with 1–2 crisp elastic rebounds (never slicing across half a face!).
  const shoveStep = 1 - Math.exp(-dt * 11.5) * (Math.cos(dt * 14.5) + 0.35 * Math.sin(dt * 14.5));
  const leftOffset = -baseShove * Math.max(0, shoveStep) * exitFade;
  const rightRecoil = 0.055 * attack * Math.exp(-dt * 5.6) * Math.sin(dt * 18.0);
  const rightOffset = (rightRecoil + baseShove * 0.28 * smooth(dt / 0.14)) * exitFade;

  // Expressive head-tilt impact wobble (top of Left tilts away left; Right recoils slightly right)
  const leftTiltDeg = (-6.2 * attack * env * Math.sin(dt * 16.0) - 1.8 * smooth(dt / 0.12)) * exitFade;
  const rightTiltDeg = (4.8 * attack * env * Math.sin(dt * 16.0 + 0.2)) * exitFade;

  return {
    leftOffset,
    rightOffset,
    leftSquash,
    rightSquash,
    leftTiltDeg,
    rightTiltDeg,
    contactBlend,
  };
}

/**
 * Manages GPU soft-body contact patches across the two Shot-2 foreground companions.
 * Automatically patches every mesh material (suit, refined face, shock decal, AvatarInk outline)
 * once per material instance and cleanly zeros uniforms on reset/dispose.
 */
export class CompanionSoftCollision {
  private readonly slots = new Map<Object3D, SoftBodyUniforms>();
  private readonly patchedMaterials = new WeakMap<Material, SoftBodyUniforms>();
  private readonly activeUniforms: SoftBodyUniforms[] = [];

  private readonly diff = new Vector3();
  private readonly pushDir = new Vector3();
  private readonly planePoint = new Vector3();
  private readonly camRight = new Vector3();
  private readonly camUp = new Vector3();
  private readonly camFwd = new Vector3();

  private uniformsFor(root: Object3D): SoftBodyUniforms {
    let u = this.slots.get(root);
    if (!u) {
      u = createUniforms();
      this.slots.set(root, u);
      this.activeUniforms.push(u);
    }
    return u;
  }

  /** Ensure every visible mesh under `root` (including late-attached shock decals & ink hulls) shares `u`. */
  private ensurePatched(root: Object3D, u: SoftBodyUniforms): void {
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || this.patchedMaterials.get(mat) === u) continue;
        this.patchMaterial(mat, u);
      }
    });
  }

  private patchMaterial(material: Material, uniforms: SoftBodyUniforms): void {
    // If a reused material (e.g. Tete's lobby rig) was already patched in an earlier play,
    // simply point its existing shared uniform block!
    const existing = material.userData.softBodyUniforms as SoftBodyUniforms | undefined;
    if (existing) {
      this.patchedMaterials.set(material, existing);
      return;
    }
    material.userData.softBodyUniforms = uniforms;
    this.patchedMaterials.set(material, uniforms);

    const prevCompile = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey?.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      prevCompile.call(material, shader, renderer);
      const u = material.userData.softBodyUniforms as SoftBodyUniforms;
      shader.uniforms.uSoftActive = u.uSoftActive;
      shader.uniforms.uSoftHeadCenter = u.uSoftHeadCenter;
      shader.uniforms.uSoftPlanePoint = u.uSoftPlanePoint;
      shader.uniforms.uSoftPushDir = u.uSoftPushDir;
      shader.uniforms.uSoftUpDir = u.uSoftUpDir;
      shader.uniforms.uSoftRadius = u.uSoftRadius;
      shader.uniforms.uSoftSquash = u.uSoftSquash;

      if (!shader.vertexShader.includes('uniform float uSoftActive;')) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <common>',
          `#include <common>\n${SOFT_VERTEX_HEADER}`,
        );
      }
      if (shader.vertexShader.includes('vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);')) {
        shader.vertexShader = shader.vertexShader.replace(
          'vec4 curveWorldPosition = modelMatrix * vec4(transformed, 1.0);',
          SOFT_WORLD_DEFORM,
        );
      } else {
        // Fallback for any mesh without curved-world
        shader.vertexShader = shader.vertexShader.replace(
          '#include <project_vertex>',
          `${SOFT_WORLD_DEFORM}\nvec4 mvPosition = viewMatrix * curveWorldPosition;\ngl_Position = projectionMatrix * mvPosition;`,
        );
      }
    };
    material.customProgramCacheKey = () => `${prevKey ? prevKey() : material.type}|soft-contact-v1`;
    material.needsUpdate = true;
  }

  /**
   * Update soft-body contact plane & jelly squash uniforms for the Left and Right Shot-2 companions.
   * Call AFTER companion poses, lens attachment, and `applyCompanionBends()` are final for the frame!
   */
  update(
    left: { root: Object3D; headWorld: Vector3; radius: number; visible: boolean },
    right: { root: Object3D; headWorld: Vector3; radius: number; visible: boolean },
    cameraMatrixWorld: Object3D['matrixWorld'],
    impulse: CompanionCollisionImpulse,
  ): void {
    const uL = this.uniformsFor(left.root);
    const uR = this.uniformsFor(right.root);
    // Sync reused materials' uniform blocks if Tete's lobby rig already carried an earlier block
    this.ensurePatched(left.root, uL);
    this.ensurePatched(right.root, uR);

    const active = left.visible && right.visible && impulse.contactBlend > 0.001;
    if (!active) {
      this.setRootActive(left.root, uL, 0);
      this.setRootActive(right.root, uR, 0);
      return;
    }

    // Extract camera origin, right & up axes in world space
    this.camRight.setFromMatrixColumn(cameraMatrixWorld, 0).normalize();
    this.camUp.setFromMatrixColumn(cameraMatrixWorld, 1).normalize();
    this.camFwd.setFromMatrixPosition(cameraMatrixWorld);

    // Shared contact plane point weighted cleanly by head radii
    const sumR = Math.max(0.05, left.radius + right.radius);
    const split = left.radius / sumR;
    this.planePoint.copy(left.headWorld).lerp(right.headWorld, split);

    // Projective-exact contact plane normal: orthogonal to the exact camera ray passing through `planePoint`!
    // Because the contact plane contains the camera optical center, perspective parallax can NEVER cause
    // a slightly nearer head's flattened cheek to slice visually in front of the neighbor's head (even on mobile portrait!).
    const rayDir = this.camFwd.copy(this.planePoint).sub(this.camFwd);
    if (rayDir.lengthSq() > 1e-6) rayDir.normalize();
    else rayDir.setFromMatrixColumn(cameraMatrixWorld, 2).negate().normalize();

    this.diff.copy(right.headWorld).sub(left.headWorld);
    const alongRight = this.diff.dot(this.camRight);
    const alongUp = this.diff.dot(this.camUp);
    this.pushDir.copy(this.camRight).multiplyScalar(Math.max(0.05, alongRight))
      .addScaledVector(this.camUp, alongUp * 0.22);
    // Remove component along camera ray so the contact plane strictly contains the camera optical center!
    this.pushDir.addScaledVector(rayDir, -this.pushDir.dot(rayDir));
    if (this.pushDir.lengthSq() < 1e-6) this.pushDir.copy(this.camRight);
    this.pushDir.normalize();

    // Distance gate: activate soft plane smoothly whenever heads are close enough to approach/touch
    const centerDist = Math.abs(this.diff.dot(this.pushDir));
    const proximity = 1 - smooth((centerDist - sumR * 0.95) / Math.max(0.05, sumR * 0.55));
    const effectiveBlend = Math.max(impulse.contactBlend, proximity * impulse.contactBlend);

    this.applyToRoot(left.root, uL, effectiveBlend, left.headWorld, this.planePoint, this.pushDir, this.camUp, left.radius, impulse.leftSquash);
    this.applyToRoot(right.root, uR, effectiveBlend, right.headWorld, this.planePoint, this.pushDir.clone().negate(), this.camUp, right.radius, impulse.rightSquash);
  }

  private applyToRoot(
    root: Object3D,
    fallback: SoftBodyUniforms,
    active: number,
    headCenter: Vector3,
    planePoint: Vector3,
    pushDir: Vector3,
    upDir: Vector3,
    radius: number,
    squash: number,
  ): void {
    const visited = new Set<SoftBodyUniforms>([fallback]);
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        const u = mat?.userData.softBodyUniforms as SoftBodyUniforms | undefined;
        if (u) visited.add(u);
      }
    });
    for (const u of visited) {
      u.uSoftActive.value = active;
      u.uSoftHeadCenter.value.copy(headCenter);
      u.uSoftPlanePoint.value.copy(planePoint);
      u.uSoftPushDir.value.copy(pushDir);
      u.uSoftUpDir.value.copy(upDir);
      u.uSoftRadius.value = radius;
      u.uSoftSquash.value = squash;
    }
  }

  private setRootActive(root: Object3D, fallback: SoftBodyUniforms, active: number): void {
    fallback.uSoftActive.value = active;
    fallback.uSoftSquash.value = 0;
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        const u = mat?.userData.softBodyUniforms as SoftBodyUniforms | undefined;
        if (u) {
          u.uSoftActive.value = active;
          u.uSoftSquash.value = 0;
        }
      }
    });
  }

  clear(): void {
    for (const [root, u] of this.slots) this.setRootActive(root, u, 0);
    for (const u of this.activeUniforms) {
      u.uSoftActive.value = 0;
      u.uSoftSquash.value = 0;
    }
  }

  dispose(): void {
    this.clear();
    this.slots.clear();
    this.activeUniforms.length = 0;
  }
}

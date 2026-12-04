import {
  BackSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  Quaternion, SRGBColorSpace, TextureLoader, Vector3, type Material,
} from 'three';
import { applyCurvedWorld } from './curved-world';
import { loadExpressionGeometry } from './nannan-expression-geometry';

export const RAGE_HAND_MARK = 0.75;
export const rageHandAlpha = { value: 1 };

/**
 * Mark an opaque character VRM material so its pixels write `RAGE_HAND_MARK` (0.75) into the
 * ScreenprintPipeline scene-pass alpha buffer, keeping the entire character (suit, glossy white
 * specular highlights, hood flames, and hair) cleanly IN FRONT of the dark rage vignette!
 */
export function markRageForegroundMaterial(material: Material): void {
  if (material.transparent || material.userData.rageForegroundMarked) return;
  material.userData.rageForegroundMarked = true;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);
    shader.uniforms.uRageHandAlpha = rageHandAlpha;
    if (!shader.fragmentShader.includes('uRageHandAlpha')) {
      let fs = 'uniform float uRageHandAlpha;\n' + shader.fragmentShader;
      if (fs.includes('#include <opaque_fragment>')) {
        fs = fs.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = uRageHandAlpha;');
      } else if (fs.includes('#include <dithering_fragment>')) {
        fs = fs.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = uRageHandAlpha;');
      } else {
        const lastBrace = fs.lastIndexOf('}');
        if (lastBrace > 0) fs = fs.slice(0, lastBrace) + '\ngl_FragColor.a = uRageHandAlpha;\n}';
      }
      shader.fragmentShader = fs;
    }
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|rage-fg-mark-v2`;
}

export type RageCharacterId = 'nannan' | 'lulu' | 'tete';

export interface NannanRagePose {
  active: boolean;
  turnWeight: number;
  glareWeight: number;
  stretchWeight: number;
  fingerPop: number;
  trembleTime: number;
  handTarget: Vector3 | null;
  handWidth?: number;
  cameraPosition?: Vector3;
}

interface HandAsset {
  geometry: ReturnType<typeof loadExpressionGeometry> extends Promise<infer G> ? G : never;
  map: import('three').Texture;
  normalMap: import('three').Texture;
  roughnessMap: import('three').Texture;
  tip: Vector3;
  width: number;
}

interface HandLook {
  inkHex: number;
  materialName: string;
  cacheTag: string;
  clothSnippet: string;
}

const HAND_LOOKS: Record<RageCharacterId, HandLook> = {
  nannan: {
    inkHex: 0x122035,
    materialName: 'Nannan_Rage_BlueSatin',
    cacheTag: 'nannan-rage-hand-v3',
    clothSnippet: /* glsl */ `
      float cloth = smoothstep(.018, .76, diffuseColor.b);
      diffuseColor.rgb = mix(vec3(.003, .026, .13), vec3(.013, .12, .51), cloth);
    `,
  },
  lulu: {
    inkHex: 0x2a080a,
    materialName: 'Lulu_Rage_RedSatin',
    cacheTag: 'lulu-rage-hand-v1',
    clothSnippet: /* glsl */ `
      float cloth = smoothstep(.02, .74, diffuseColor.r);
      diffuseColor.rgb = mix(vec3(.14, .005, .005), vec3(.78, .024, .018), cloth);
    `,
  },
  tete: {
    inkHex: 0x1d2308,
    materialName: 'Tete_Rage_LimeSatin',
    cacheTag: 'tete-rage-hand-v1',
    clothSnippet: /* glsl */ `
      // Strip Tripo's cool cyan rim bounce so Tete's giant hand matches his exact VRM lime-yellow-green suit.
      float cloth = smoothstep(.02, .74, max(diffuseColor.g, diffuseColor.r * .88));
      diffuseColor.rgb = mix(vec3(.055, .072, .004), vec3(.34, .41, .018), cloth);
    `,
  },
};

async function loadHand(id: RageCharacterId): Promise<HandAsset> {
  const url = `${import.meta.env.BASE_URL}assets/characters/${id}/rage-hand/`;
  const images = new TextureLoader();
  const [geometry, map, normalMap, roughnessMap] = await Promise.all([
    loadExpressionGeometry(url + 'hand.glb'),
    images.loadAsync(url + 'basecolor.jpg'),
    images.loadAsync(url + 'normal.jpg'),
    images.loadAsync(url + 'roughness.jpg'),
  ]);
  for (const texture of [map, normalMap, roughnessMap]) { texture.flipY = false; texture.anisotropy = 4; }
  map.colorSpace = SRGBColorSpace;
  const masks = geometry.getAttribute('color');
  if (!masks) throw new Error(`${id} 巨手缺少臂长和中指权重`);
  geometry.setAttribute('rageMask', masks);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const positions = geometry.getAttribute('position');
  const tip = new Vector3();
  let count = 0;
  for (let i = 0; i < positions.count; i++) {
    if (positions.getZ(i) < bounds.max.z - .006 * bounds.max.z) continue;
    tip.x += positions.getX(i);
    tip.y += positions.getY(i);
    count++;
  }
  tip.multiplyScalar(1 / Math.max(1, count));
  tip.z = bounds.max.z;
  return { geometry, map, normalMap, roughnessMap, tip, width: bounds.max.x - bounds.min.x };
}

const assets = new Map<RageCharacterId, HandAsset>();
const loadings = new Map<RageCharacterId, Promise<void>>();

export function preloadRageHand(id: RageCharacterId): Promise<void> {
  let job = loadings.get(id);
  if (!job) {
    job = loadHand(id).then(result => { assets.set(id, result); });
    loadings.set(id, job);
  }
  return job;
}

export function preloadNannanRageHand(): Promise<void> {
  return preloadRageHand('nannan');
}

const UP = new Vector3(0, 1, 0);
const DEFORM = /* glsl */ `
  attribute vec2 rageMask;
  uniform vec3 uSourceTip;
  uniform vec3 uRageTip;
  uniform vec3 uRestTip;
  uniform float uCloseScale;
  uniform float uRageStretch;
  uniform float uFingerPop;
  uniform float uTrembleTime;
  vec3 ragePosition(vec3 p) {
    float along = clamp(p.z / uSourceTip.z, 0., 1.);
    float arm = clamp(rageMask.r, 0., 1.);
    float finger = clamp(rageMask.g, 0., 1.);
    vec3 crossSection = vec3(p.xy - uSourceTip.xy * along, 0.);
    vec3 rest = along * uRestTip + crossSection * (.24 / uSourceTip.z);
    // Transport the giant hand cleanly into the overhead foreground while keeping
    // the forearm as a straight, continuous wide-angle cone tapering tightly into the shoulder (Variant C).
    vec3 handScale = vec3(1.06, .92, .98) * uCloseScale;
    vec3 extended = uRageTip + (p - uSourceTip) * handScale;
    vec3 cuff = vec3(-.117, -.006, .27) * uSourceTip.z;
    vec3 wristTarget = uRageTip + (cuff - uSourceTip) * handScale;
    vec3 axis = normalize(wristTarget);
    vec3 span = normalize(vec3(1., 0., 0.) - axis * axis.x);
    vec3 depth = cross(axis, span);
    float sleeve = clamp(p.z / cuff.z, 0., 1.);
    vec2 radius = p.xy - cuff.xy * sleeve;
    float girth = mix(.66, 1.06, pow(arm, .85));
    vec3 sleevePosition = wristTarget * sleeve
      + (span * radius.x + depth * radius.y) * uCloseScale * girth;
    extended = mix(sleevePosition, extended, smoothstep(.18, .38, along));
    extended.y += finger * (.016 * uFingerPop + .004 * sin(uTrembleTime * 34.)) * uCloseScale;
    extended.z -= finger * (1. - uFingerPop) * uSourceTip.z * .11 * uCloseScale;
    return mix(rest, extended, uRageStretch);
  }
  vec3 rageNormal(vec3 p, vec3 n) {
    vec3 seed = abs(n.y) < .8 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
    vec3 t = normalize(cross(n, seed));
    vec3 b = cross(n, t);
    vec3 dx = ragePosition(p + t*.0004) - ragePosition(p - t*.0004);
    vec3 dy = ragePosition(p + b*.0004) - ragePosition(p - b*.0004);
    vec3 bent = cross(dx, dy);
    return dot(bent,bent) > 1.e-16 ? normalize(bent) : n;
  }
`;

export class NannanRageHand {
  readonly group = new Group();
  private readonly asset: HandAsset;
  private readonly uniforms = {
    uSourceTip: { value: new Vector3() }, uRestTip: { value: new Vector3() }, uRageTip: { value: new Vector3() },
    uCloseScale: { value: 1 }, uRageStretch: { value: 0 }, uFingerPop: { value: 0 }, uTrembleTime: { value: 0 },
  };
  private readonly origin = new Vector3();
  private readonly palm = new Vector3();
  private readonly back = new Vector3();
  private readonly side = new Vector3();
  private readonly finger = new Vector3();
  private readonly frame = new Matrix4();
  private readonly parentRotation = new Quaternion();
  private readonly size = new Vector3();
  private readonly materials: Material[];

  constructor(
    private readonly upper: Object3D,
    private readonly hand: Object3D,
    characterId: RageCharacterId = 'nannan',
  ) {
    const loaded = assets.get(characterId);
    if (!loaded || !upper.parent) throw new Error(`${characterId} 巨手或左肩挂点缺失`);
    this.asset = loaded;
    const look = HAND_LOOKS[characterId];
    this.uniforms.uSourceTip.value.copy(loaded.tip);
    const surface = new MeshStandardMaterial({
      name: look.materialName, map: loaded.map, normalMap: loaded.normalMap,
      roughnessMap: loaded.roughnessMap, roughness: .98, metalness: 0, envMapIntensity: .30,
    });
    surface.normalScale.set(.30, .30);
    const ink = new MeshBasicMaterial({ name: `${characterId}_Rage_Ink`, color: look.inkHex, side: BackSide, toneMapped: false });
    this.materials = [surface, ink];
    this.group.name = `${characterId}_RageHand`;
    this.group.visible = false;
    upper.parent.add(this.group);
    for (const material of this.materials) {
      applyCurvedWorld(material);
      const curve = material.onBeforeCompile;
      const outline = material === ink;
      material.onBeforeCompile = (shader, renderer) => {
        curve.call(material, shader, renderer);
        Object.assign(shader.uniforms, this.uniforms);
        shader.uniforms.uRageHandAlpha = rageHandAlpha;
        shader.fragmentShader = 'uniform float uRageHandAlpha;\n' + shader.fragmentShader
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = uRageHandAlpha;');
        if (!outline) {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            ${look.clothSnippet}
          `);
        }
        shader.vertexShader = DEFORM + shader.vertexShader.replace('#include <begin_vertex>', `
          vec3 transformed = ragePosition(position);
          ${outline ? 'transformed += rageNormal(position, normal) * mix(.003, .0015, clamp(uRageStretch, 0., 1.));' : ''}
        `);
        if (outline) {
          shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', `
            float handBias = smoothstep(.10, .36, clamp(position.z / uSourceTip.z, 0., 1.)) * .014;
            vec4 inkDepth = projectionMatrix * vec4(mvPosition.xyz + vec3(0., 0., handBias - .008), 1.);
            gl_Position.z = inkDepth.z * gl_Position.w / inkDepth.w;
            #include <logdepthbuf_vertex>
          `);
        } else {
          shader.vertexShader = shader.vertexShader
            .replace('#include <beginnormal_vertex>',
              '#include <beginnormal_vertex>\nobjectNormal = rageNormal(position, normal);')
            .replace('#include <logdepthbuf_vertex>', `
              float handBias = smoothstep(.10, .36, clamp(position.z / uSourceTip.z, 0., 1.)) * .014;
              vec4 surfDepth = projectionMatrix * vec4(mvPosition.xyz + vec3(0., 0., handBias), 1.);
              gl_Position.z = surfDepth.z * gl_Position.w / surfDepth.w;
              #include <logdepthbuf_vertex>
            `);
        }
      };
      material.customProgramCacheKey = () => `${look.cacheTag}-${outline ? 'outline' : 'surface'}`;
      const mesh = new Mesh(loaded.geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = outline ? -1 : 0;
      this.group.add(mesh);
    }
  }

  update(
    stretchWeight: number,
    fingerPop: number,
    trembleTime: number,
    target: Vector3 | null,
    camera?: Vector3,
    handWidth?: number,
  ): void {
    this.group.visible = stretchWeight > .02 && !!target;
    if (!this.group.visible || !target) return;
    const parent = this.group.parent!;
    this.upper.getWorldPosition(this.origin);
    this.hand.getWorldPosition(this.palm);
    this.group.position.copy(this.upper.position);
    // +Y is the back of the supplied hand (facing the player), +Z is the extended middle finger
    // shooting straight out of the shoulder toward the foreground fingertip target (Variant C).
    if (camera) this.back.subVectors(camera, target).normalize();
    else this.back.subVectors(target, this.origin).normalize();
    this.finger.subVectors(target, this.origin);
    if (this.finger.lengthSq() < 1e-6) this.finger.set(0, 1, 0);
    this.finger.normalize();
    // Keep the back of the hand cleanly facing the player while aligning the finger along the arm axis.
    this.finger.addScaledVector(this.back, -this.finger.dot(this.back));
    if (this.finger.lengthSq() < 1e-4) {
      this.side.crossVectors(this.back, UP).normalize();
      this.finger.crossVectors(this.side, this.back).normalize();
    } else {
      this.finger.normalize();
      this.side.crossVectors(this.back, this.finger).normalize();
    }
    this.frame.makeBasis(this.side, this.back, this.finger);
    this.group.quaternion.setFromRotationMatrix(this.frame)
      .premultiply(parent.getWorldQuaternion(this.parentRotation).invert());
    this.group.updateWorldMatrix(false, false);
    this.group.worldToLocal(this.uniforms.uRageTip.value.copy(target));
    this.group.worldToLocal(this.uniforms.uRestTip.value.copy(this.palm));
    const distance = camera ? target.distanceTo(camera) : .8;
    const worldWidth = handWidth ?? distance * 0.74;
    const scale = this.group.getWorldScale(this.size).x;
    this.uniforms.uCloseScale.value = worldWidth / (scale * this.asset.width);
    this.uniforms.uRageStretch.value = stretchWeight;
    this.uniforms.uFingerPop.value = fingerPop;
    this.uniforms.uTrembleTime.value = trembleTime;
    // The normal retarget pass restores all bone scales on the next sample.
    // Only collapse the upper bone: its descendants follow and the socket stays put.
    this.upper.scale.setScalar(.001);
    this.upper.updateWorldMatrix(false, true);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const material of this.materials) material.dispose();
  }
}

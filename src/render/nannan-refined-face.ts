import {
  Box3, BufferAttribute, BufferGeometry, Group, Material, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Object3D, SRGBColorSpace,
  TextureLoader, Uint8BufferAttribute, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadExpressionGeometry } from './nannan-expression-geometry';
import { applyCurvedWorld } from './curved-world';
import type { TongueSoftUniforms } from './selected-tongue-spring';

export const REFINED_FACE = 'Nannan_RefinedFace_Unlit_v3';
export const SELECTED_HOOD_FIT = 'Nannan_TongueHoodFit';
const SOURCE_FORWARD_MIN = .045;
const SOURCE_HEIGHT_MAX = .33;
type Fit = { hoodDeltas: Array<{ index: number; from: number[]; to: number[] }> };
let selectedTongue: { geometry: BufferGeometry; material: MeshBasicMaterial } | undefined;
let glareFace: { geometry: BufferGeometry; material: MeshBasicMaterial } | undefined;
let glareLoad: Promise<void> | undefined;

interface CharacterGlareFit {
  pos: [number, number, number];
  scale: [number, number, number];
  rotY: number;
}
const characterGlareFaces = new Map<'lulu' | 'tete', { geometry: BufferGeometry; material: MeshBasicMaterial; fit: CharacterGlareFit }>();
const characterGlareLoads = new Map<'lulu' | 'tete', Promise<void>>();

export function preloadCharacterGlareFace(id: 'lulu' | 'tete'): Promise<void> {
  let job = characterGlareLoads.get(id);
  if (!job) {
    job = (async () => {
      const url = `${import.meta.env.BASE_URL}assets/characters/${id}/glare-face/`;
      const [geometry, map, fitResp] = await Promise.all([
        loadExpressionGeometry(url + 'face.glb?v=5'),
        new TextureLoader().loadAsync(url + 'basecolor.jpg?v=lt-v9'),
        fetch(url + 'fit.json?v=8'),
      ]);
      if (!fitResp.ok) throw new Error(`${id} 瞪视脸适配参数加载失败`);
      const fit: CharacterGlareFit = await fitResp.json();
      map.colorSpace = SRGBColorSpace;
      map.flipY = false;
      map.anisotropy = 16;
      characterGlareFaces.set(id, { geometry, material: new MeshBasicMaterial({ map }), fit });
    })();
    characterGlareLoads.set(id, job);
  }
  return job;
}

export function createCharacterGlareFace(id: 'lulu' | 'tete', head: Object3D): Mesh<BufferGeometry, MeshBasicMaterial> {
  const loaded = characterGlareFaces.get(id);
  if (!loaded) throw new Error(`${id} 瞪视脸未完成预加载`);
  const mat = refinedFaceMaterial(loaded.material, undefined, true);
  const glare = new Mesh(loaded.geometry, mat);
  glare.name = `${id === 'lulu' ? 'Lulu' : 'Tete'}_GlareFace`;
  glare.position.set(...loaded.fit.pos);
  glare.rotation.set(0, loaded.fit.rotY, 0);
  glare.scale.set(...loaded.fit.scale);
  glare.userData.nannanRefinedFace = true;
  glare.frustumCulled = false;
  glare.visible = false;
  head.add(glare);
  return glare;
}

export function preloadNannanGlareFace(): Promise<void> {
  return glareLoad ??= (async () => {
    const url = `${import.meta.env.BASE_URL}assets/characters/nannan/glare-face/`;
    const [geometry, map] = await Promise.all([
      loadExpressionGeometry(url + 'face.glb'),
      new TextureLoader().loadAsync(url + 'basecolor.jpg?v=2a4k-s5'),
    ]);
    map.colorSpace = SRGBColorSpace;
    map.flipY = false;
    map.anisotropy = 16;
    glareFace = { geometry, material: new MeshBasicMaterial({ map }) };
  })();
}

export function createNannanGlareFace(smile: Mesh): Mesh<BufferGeometry, MeshBasicMaterial> {
  if (!glareFace || !smile.parent) throw new Error('氮氮瞪视脸或头部挂点缺失');
  const mat = refinedFaceMaterial(glareFace.material, undefined, true);
  const glare = new Mesh(glareFace.geometry, mat);
  glare.name = 'Nannan_GlareFace';
  glare.position.copy(smile.position);
  glare.quaternion.copy(smile.quaternion);
  glare.scale.copy(smile.scale);
  glare.userData.nannanRefinedFace = true;
  glare.frustumCulled = false;
  glare.visible = false;
  smile.parent.add(glare);
  return glare;
}
/**
 * Identity mark the replacement face writes into the print source's alpha (2026-11-12 round 3).
 * The print pass keeps the face's own colour only on these pixels: a floor or wall that falls
 * inside the face's guard rectangle at the same depth (a peeking side actor low in a phone
 * frame) no longer turns into a pale, unprinted patch. `ScreenprintPipeline` sets
 * `refinedFaceAlpha` to the mark for its scene pass only; every other render writes 1.
 */
export const REFINED_FACE_MARK = 0.5;
export const refinedFaceAlpha = { value: 1 };

/** Keep the supplied face's geometry and high-res texture intact; only display the front. */
export function refinedFaceMaterial(
  source: Material,
  tongueUniforms?: TongueSoftUniforms,
  isGlare = false,
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ name: REFINED_FACE,
    map: (source as MeshBasicMaterial).map, toneMapped: false, fog: false });
  applyCurvedWorld(material);
  const curve = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    curve.call(material, shader, renderer);
    const faceVaryings = 'varying vec3 vRefinedSource;\nvarying vec3 vRefinedNormal;\nvarying float vRefinedFacing;\n';
    shader.vertexShader = faceVaryings + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRefinedSource = position;\nvRefinedNormal = normal;')
      .replace('#include <logdepthbuf_vertex>', /* glsl */ `
        vRefinedFacing = dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz));
        #include <logdepthbuf_vertex>
      `);
    shader.uniforms.uRefinedFaceAlpha = refinedFaceAlpha;
    shader.fragmentShader = 'uniform float uRefinedFaceAlpha;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = uRefinedFaceAlpha;');
    if (tongueUniforms) {
      shader.uniforms.uTongueOffset = tongueUniforms.offset;
      shader.uniforms.uTongueSoft = tongueUniforms.soft;
      shader.uniforms.uTongueWave = tongueUniforms.wave;
      shader.vertexShader =
        'uniform vec3 uTongueOffset;\nuniform vec4 uTongueSoft;\nuniform vec4 uTongueWave;\nattribute float tongueFlex;\n'
        + shader.vertexShader.replace(
          'vRefinedSource = position;',
          /* glsl */ `
            vRefinedSource = position;
            {
              float tFlex = tongueFlex;
              transformed += uTongueOffset * tFlex;
              if (uTongueWave.w > 0.001 && tFlex > 0.0005) {
                float s = sqrt(tFlex);
                float s2 = tFlex;
                float s3 = tFlex * s;
                float wAct = uTongueWave.w;
                float ph = uTongueSoft.w;
                // Traveling soft-body flutter wave along tongue root (s=0) -> tip (s=1)
                float w1 = sin(ph - s * 3.4);
                float w2 = sin(ph * 1.85 - s * 5.2 + 1.1);
                float flutter = (w1 * 0.68 + w2 * 0.32) * uTongueWave.x * s2 * wAct;
                // Running aerodynamic/inertial backward-curving J-bend (strictly clear of chin: x >= 0!)
                vec3 backBend = uTongueSoft.xyz * (uTongueWave.y * (0.40 * s2 + 0.60 * s3) * wAct);
                backBend.x = max(0.0, backBend.x);
                backBend.y += length(uTongueSoft.xyz) * 0.014 * s3 * wAct;
                // Fleshy inertia jiggle & subtle cross-width edge ripple
                float edge = (position.z + 0.025) * 6.5;
                vec3 jiggle = vec3(
                  abs(flutter) * 0.45 + sin(ph * 1.35 + edge) * uTongueWave.z * s3 * wAct,
                  -abs(w1) * uTongueWave.x * 0.22 * s3 * wAct,
                  flutter * 1.15
                );
                transformed += backBend + jiggle;
              }
            }
          `,
        );
    }
    shader.fragmentShader = faceVaryings + shader.fragmentShader.replace(
      '#include <map_fragment>', /* glsl */ `
      if(vRefinedSource.x <= ${SOURCE_FORWARD_MIN} || vRefinedSource.y >= ${SOURCE_HEIGHT_MAX}) discard;
      #include <map_fragment>
      vec3 c = diffuseColor.rgb;
      float l = dot(c,vec3(.2126,.7152,.0722));
      float mask = smoothstep(.065,.16,l)*(1.-smoothstep(.62,.84,l))
        *smoothstep(.28,.43,c.g/max(c.r,.001))*smoothstep(.04,.12,c.r-c.b);
      diffuseColor.rgb += mask*vec3(.022,.033,.045);

      vec3 faceColor = diffuseColor.rgb;
      float faceValue = dot(faceColor,vec3(.2126,.7152,.0722));
      ${isGlare ? /* glsl */ `
        // 3A soft anime cel-shading: smooth 3-band warm peach bounce shadow + gentle top rim,
        // strictly calibrated in rendered display space to match Nannan's tongue-face skin tone.
        vec3 n = normalize(vRefinedNormal);
        float fz = abs(vRefinedFacing);
        float skinMask = smoothstep(.03,.11,l)*(1.-smoothstep(.58,.78,l))*smoothstep(.03,.11,c.r-c.b);
        float kA = dot(n, normalize(vec3(.80,.54,-.20)));
        float midA = smoothstep(.16,.34,kA);
        float hiA = smoothstep(.62,.80,kA);
        float specA = smoothstep(.85,.96,kA);
        vec3 celTintA = mix(vec3(.70,.61,.53), vec3(.91,.94,.89), midA);
        celTintA = mix(celTintA, vec3(1.02,1.03,.96), hiA*.72) + vec3(.06,.055,.04)*specA;
        float rimGlowA = smoothstep(.22,.52,1.-fz)*smoothstep(-.15,.45,n.y)*skinMask;
        float edgeA = 1.-smoothstep(.018,.10,fz);
        vec3 colA = mix(faceColor,vec3(faceValue),mask*.04) * mix(vec3(1.),celTintA,.42+.58*skinMask)
          + vec3(.032,.025,.018)*rimGlowA;
        // Top-to-bottom brooding anime shadow from forehead/brows fading smoothly down to the nose
        // tip, leaving lower cheeks/mouth/chin warm while letting neutral white sclera & catchlights
        // gleam crisply right out from beneath the dark brooding brow shadow!
        float noseDip = .052 * (1. - smoothstep(.0, .21, abs(vRefinedSource.z)));
        float gloomGrad = smoothstep(-.20, .12, vRefinedSource.y + noseDip);
        float gloom = pow(gloomGrad, 1.15);
        float cSpan = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        float eyeWhite = smoothstep(.52, .74, l) * (1. - smoothstep(.03, .10, cSpan));
        vec3 gloomTint = mix(vec3(1.), vec3(.16, .14, .25), gloom * mix(.22, .84, skinMask) * (1. - eyeWhite * .88));
        diffuseColor.rgb = colA * gloomTint * (1.-edgeA*.26);
      ` : /* glsl */ `
        vec3 keyDir = normalize(vec3(.75,.36,-.55));
        float key = dot(normalize(vRefinedNormal), keyDir);
        float band = .69 + .20*smoothstep(.285,.345,key) + .09*smoothstep(.62,.68,key) + .025*smoothstep(.85,.92,key);
        float rim = 1.-smoothstep(.018,.095,abs(vRefinedFacing));
        faceColor = mix(faceColor,vec3(faceValue),mask*.05);
        diffuseColor.rgb = faceColor * mix(1.,band,.8+.2*mask) * (1.-rim*.22);
      `}
    `);
  };
  material.customProgramCacheKey = () =>
    tongueUniforms ? 'nannan-selected-tongue-soft-cel-v3'
      : isGlare ? 'nannan-glare-face-cel-v6'
      : 'nannan-refined-face-soft-cel-v2';
  return material;
}

export async function preloadNannanSelectedTongue(): Promise<void> {
  const url = `${import.meta.env.BASE_URL}assets/characters/nannan/selected-tongue/`;
  const [asset, texture] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${url}face.glb`),
    new TextureLoader().loadAsync(`${url}basecolor.jpg`),
  ]);
  const meshes = asset.scene.getObjectsByProperty('isMesh', true);
  const [mesh] = meshes;
  if (meshes.length !== 1 || !(mesh instanceof Mesh)) throw new Error('氮氮吐舌脸需要单一面部网格');
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 8;
  // The fitted tongue lies below the mouth and ahead of the jaw (+X).
  // Store the falloff once so the shader only bends the exposed surface.
  const position = mesh.geometry.getAttribute('position');
  const weights = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const down = -position.getY(i);
    const width = Math.abs(position.getZ(i) + .025);
    const x = position.getX(i);
    if (down <= .278 || width >= .116 || x <= .276) continue;
    const tip = MathUtils.smoothstep(down, .278, .514);
    const jawFront = MathUtils.lerp(.276, .292, MathUtils.smoothstep(down, .31, .42));
    const depth = MathUtils.smoothstep(x, jawFront, jawFront + .023);
    weights[i] = Math.round(255 * tip * tip * depth * (1 - MathUtils.smoothstep(width, .087, .116)));
  }
  mesh.geometry.setAttribute('tongueFlex', new Uint8BufferAttribute(weights, 1, true));
  selectedTongue = { geometry: mesh.geometry, material: new MeshBasicMaterial({ map: texture }) };
}

export function createNannanSelectedTongue(smile: Mesh, uniforms: TongueSoftUniforms): Mesh<BufferGeometry, MeshBasicMaterial> {
  if (!selectedTongue || !smile.parent) throw new Error('氮氮吐舌脸未完成预加载或缺少头部挂点');
  // The Blender export is in the installed smile's local coordinate system.
  const tongue = new Mesh(selectedTongue.geometry, refinedFaceMaterial(selectedTongue.material, uniforms));
  tongue.name = 'Nannan_SelectedTongue';
  tongue.position.copy(smile.position);
  tongue.quaternion.copy(smile.quaternion);
  tongue.scale.copy(smile.scale);
  tongue.userData.nannanRefinedFace = true;
  tongue.frustumCulled = false;
  tongue.visible = false;
  smile.parent.add(tongue);
  return tongue;
}

/** Called once on the unposed VRM template, before animation retargeting. */
export async function installNannanRefinedFace(target: Group): Promise<void> {
  const url = `${import.meta.env.BASE_URL}assets/characters/nannan/refined-face-v3/`;
  const [asset, texture, response, selectedHoodResponse] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${url}face.glb`),
    new TextureLoader().loadAsync(`${url}basecolor.jpg`), fetch(`${url}fit.json`),
    fetch(`${import.meta.env.BASE_URL}assets/characters/nannan/selected-tongue/hood-fit.json`),
  ]);
  if (!response.ok) throw new Error('氮氮精细脸适配数据加载失败');
  if (!selectedHoodResponse.ok) throw new Error('氮氮吐舌头套适配数据加载失败');
  const fit: Fit = await response.json();
  const selectedHoodFit: Fit = await selectedHoodResponse.json();
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false; // Blender glTF UV conversion; original JPEG bytes are unchanged.
  texture.anisotropy = 8;
  let oldFaces = 0, hoods = 0;
  let matched = 0;
  target.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some(m => m.name === 'Material_head')) { object.visible = false; oldFaces++; }
    if (!materials.some(m => m.name === 'MAT_Refinement_NeutralClay.002')) return;
    object.geometry = object.geometry.clone();
    const position = object.geometry.getAttribute('position');
    for (const edit of fit.hoodDeltas) {
      const i = edit.index;
      // The derived Blender hood retains the original primitive's vertex order.
      // Verify its source position before applying each local opening correction.
      const error = Math.hypot(position.getX(i) - edit.from[0], position.getY(i) - edit.from[1], position.getZ(i) - edit.from[2]);
      if (error > 1e-6) throw new Error(`氮氮头套顶点 ${i} 与预览源不一致`);
      position.setXYZ(i, edit.to[0], edit.to[1], edit.to[2]); matched++;
    }
    // Remove the unintended extra 3rd top-back-right bun on the VRM hood (x in [0.04..0.22],
    // z in [-0.24..-0.025], y > 1.82) by tucking it smoothly flush into the scalp dome so Nannan
    // has strictly the original 2-sphere crown decoration (1 big bun + 1 small front bun).
    const domeCy = 1.60, domeCz = -0.03, domeR = 0.321;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (y <= 1.81 || x <= 0.030 || x >= 0.245 || z >= -0.015 || z <= -0.265) continue;
      const r = Math.hypot(x, y - domeCy, z - domeCz);
      if (r <= domeR) continue;
      const wX = MathUtils.smoothstep(x, 0.035, 0.095) * (1 - MathUtils.smoothstep(x, 0.175, 0.240));
      const wZ = MathUtils.smoothstep(z, -0.260, -0.195) * (1 - MathUtils.smoothstep(z, -0.062, -0.018));
      const wY = MathUtils.smoothstep(y, 1.815, 1.885);
      const w = wX * wZ * wY;
      if (w <= 0.001) continue;
      const targetR = MathUtils.lerp(r, domeR, w);
      const s = targetR / r;
      position.setXYZ(i, x * s, domeCy + (y - domeCy) * s, domeCz + (z - domeCz) * s);
    }
    position.needsUpdate = true;
    object.geometry.computeVertexNormals();
    // A separate blend shape on the skinned hood follows the expression swap.
    // The ink outline shares the same geometry and influence array.
    const offsets = new Float32Array(position.count * 3);
    for (const { index, from, to } of selectedHoodFit.hoodDeltas) {
      const error = Math.hypot(position.getX(index) - from[0], position.getY(index) - from[1], position.getZ(index) - from[2]);
      if (!(error < 1e-6)) throw new Error(`氮氮吐舌头套顶点 ${index} 与预览源不一致`);
      offsets.set([to[0] - from[0], to[1] - from[1], to[2] - from[2]], index * 3);
    }
    const selectedFit = new BufferAttribute(offsets, 3);
    selectedFit.name = SELECTED_HOOD_FIT;
    object.geometry.morphAttributes.position = [selectedFit];
    object.geometry.morphTargetsRelative = true;
    object.updateMorphTargets();
    object.geometry.computeBoundingBox(); object.geometry.computeBoundingSphere();
    hoods++;
  });
  if (oldFaces !== 1 || hoods !== 1 || matched !== fit.hoodDeltas.length) {
    throw new Error(`氮氮替换校验失败: face=${oldFaces}, hood=${hoods}, rim=${matched}/${fit.hoodDeltas.length}`);
  }
  const head = target.getObjectByName('head');
  if (!head) throw new Error('氮氮缺少 head 骨骼');
  asset.scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.material = new MeshBasicMaterial({ name: REFINED_FACE, map: texture });
    object.userData.nannanRefinedFace = true;
    object.castShadow = false; object.receiveShadow = false; object.frustumCulled = false;
  });
  // Exported model coordinates are the approved Blender rest-space fit.
  target.add(asset.scene); target.updateMatrixWorld(true); head.attach(asset.scene);
  target.userData.nannanRefinedFace = { version: 3, texture: '8192×8192', rimEdits: fit.hoodDeltas.length };
}

/** Actual visible front bounds in head space, also used by the print guard. */
type RefinedReference = { bounds: Box3; forward: Vector3; face: Mesh };
const refinedReferences = new WeakMap<Mesh, RefinedReference>();

export function refinedFaceReference(root: Object3D, head: Object3D): RefinedReference | null {
  let mesh: Mesh | undefined;
  root.traverse(o => { if (o instanceof Mesh && o.userData.nannanRefinedFace && o.visible) mesh = o; });
  if (!mesh) return null;
  const face = mesh as Mesh, position = face.geometry.getAttribute('position');
  const cached = refinedReferences.get(face);
  if (cached) return cached;
  const bounds = new Box3(), point = new Vector3();
  const toHead = new Matrix4().copy(head.matrixWorld).invert().multiply(face.matrixWorld);
  for (let i = 0; i < position.count; i += 8) {
    if (position.getX(i) <= SOURCE_FORWARD_MIN || position.getY(i) >= SOURCE_HEIGHT_MAX) continue;
    bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(toHead));
  }
  const forward = new Vector3(1, 0, 0).transformDirection(toHead);
  const reference = { bounds, forward, face };
  refinedReferences.set(face, reference);
  return reference;
}

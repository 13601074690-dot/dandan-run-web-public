import { BackSide, MeshBasicMaterial, SkinnedMesh, type Object3D, type Texture } from 'three';
import { applyCurvedWorld } from './curved-world';

export type AvatarId = 'nannan' | 'lulu' | 'tete';

// The installed VRMs separate these costume primitives from the face,
// transparent lenses and the many small hair fragments.
const COSTUME_MATERIALS: Record<AvatarId, ReadonlySet<string>> = {
  nannan: new Set(['Nannan_upper_body_Continuous', 'Nannan_lower_body_Continuous', 'MAT_Refinement_NeutralClay.002']),
  lulu: new Set(['MAT_UpperBoundary.001', 'MAT_LowerBoundary.001', 'MAT_FaceBoundary.002']),
  tete: new Set(['upper_body_material', 'lower_body_material']),
};

function outlineMaterial(width: { value: number }, hoodMap: Texture | null): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    name: 'avatar-ink',
    color: 0x111624,
    side: BackSide,
    fog: false,
    toneMapped: false,
    map: hoodMap,
  });
  applyCurvedWorld(material);
  const curve = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    curve.call(material, shader, renderer);
    shader.uniforms.uAvatarInkWidth = width;
    shader.vertexShader = 'uniform float uAvatarInkWidth;\n' + shader.vertexShader.replace(
      '#include <skinning_vertex>',
      '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * uAvatarInkWidth;',
    ).replace(
      '#include <logdepthbuf_vertex>',
      /* glsl */ `
        // Keep the projected contour but let the avatar cover ink from
        // overlapping costume pieces (especially the thigh joins).
        float avatarInkBias = 0.002 + uAvatarInkWidth * 0.65 * length(modelMatrix[1].xyz);
        vec4 avatarInkDepth = projectionMatrix * vec4(mvPosition.xyz - vec3(0.0, 0.0, avatarInkBias), 1.0);
        gl_Position.z = avatarInkDepth.z * gl_Position.w / avatarInkDepth.w;
        #include <logdepthbuf_vertex>
      `,
    );
    if (hoodMap) {
      // Tete shares one atlas between the olive hood and the face. Use
      // the original texture only as a mask, so no skin relief extrudes.
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
        vec3 texel = texture2D(map, vMapUv).rgb;
        if (texel.g < texel.r * 0.76 || texel.b > min(texel.r, texel.g) * 0.64) discard;
      `);
    }
  };
  material.customProgramCacheKey = () => hoodMap ? 'avatar-ink-olive-v2' : 'avatar-ink-v2';
  return material;
}

/** A thin ink pass on the actual posed avatar, sharing its mesh and rig. */
export class AvatarInk {
  private readonly width = { value: 0 };
  private readonly materials: MeshBasicMaterial[] = [];
  private readonly hulls: SkinnedMesh[] = [];

  constructor(root: Object3D, id: AvatarId, width: number) {
    this.setWidth(width);
    const sources: SkinnedMesh[] = [];
    root.traverse(object => {
      if (object instanceof SkinnedMesh && object.visible && object.geometry.hasAttribute('normal')) sources.push(object);
    });
    let costumeInk: MeshBasicMaterial | undefined;
    for (const mesh of sources) {
      const source = mesh.material;
      if (!mesh.parent || Array.isArray(source) || source.transparent || !source.depthWrite) continue;
      let material: MeshBasicMaterial;
      if (COSTUME_MATERIALS[id].has(source.name)) {
        if (!costumeInk) {
          costumeInk = outlineMaterial(this.width, null);
          this.materials.push(costumeInk);
        }
        material = costumeInk;
      } else if (id === 'tete' && source.name === 'Material.003') {
        const map = (source as { map?: Texture | null }).map;
        if (!map) continue;
        material = outlineMaterial(this.width, map);
        this.materials.push(material);
      } else {
        continue;
      }
      const hull = new SkinnedMesh(mesh.geometry, material);
      hull.name = `${mesh.name}-avatar-ink`;
      hull.userData.avatarInk = true;
      hull.bindMode = mesh.bindMode;
      hull.bind(mesh.skeleton, mesh.bindMatrix);
      hull.bindMatrixInverse.copy(mesh.bindMatrixInverse);
      hull.position.copy(mesh.position);
      hull.quaternion.copy(mesh.quaternion);
      hull.scale.copy(mesh.scale);
      hull.layers.mask = mesh.layers.mask;
      hull.morphTargetDictionary = mesh.morphTargetDictionary;
      hull.morphTargetInfluences = mesh.morphTargetInfluences;
      hull.frustumCulled = false;
      hull.renderOrder = -1;
      mesh.parent.add(hull);
      this.hulls.push(hull);
    }
  }

  setWidth(width: number): void {
    this.width.value = width * 0.70;
  }

  dispose(): void {
    for (const hull of this.hulls) hull.removeFromParent();
    for (const material of this.materials) material.dispose();
    this.hulls.length = 0;
    this.materials.length = 0;
  }
}

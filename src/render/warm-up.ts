import type { Material, Mesh, Object3D, ShaderMaterial, Texture, WebGLRenderer } from 'three';

/**
 * Upload every texture the given roots' materials reference, so the first
 * frame that draws them does not stall on `texImage2D` (v0.15 opening probe,
 * SwiftShader: 1.7 s of uploads between the run tap and the window cut, most
 * of it the 4096² character atlases). Render-target textures are skipped;
 * shader-injected uniforms that only exist inside `onBeforeCompile` still
 * upload on first use.
 */
export function uploadTextures(renderer: WebGLRenderer, roots: readonly Object3D[]): number {
  const textures = new Set<Texture>();
  const collect = (value: unknown): void => {
    const texture = value as Texture | null;
    if (texture?.isTexture && !(texture as Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) {
      textures.add(texture);
    }
  };
  for (const root of roots) {
    root.traverse((object) => {
      const material = (object as Mesh).material as Material | Material[] | undefined;
      if (!material) return;
      for (const entry of Array.isArray(material) ? material : [material]) {
        for (const value of Object.values(entry)) collect(value);
        const uniforms = (entry as ShaderMaterial).uniforms;
        if (uniforms) for (const uniform of Object.values(uniforms)) collect(uniform?.value);
        // Opening shocked-face frames live in a per-material uniform block.
        const faceShock = entry.userData?.faceShock as Record<string, { value: unknown }> | undefined;
        if (faceShock) for (const uniform of Object.values(faceShock)) collect(uniform?.value);
      }
    });
  }
  for (const texture of textures) renderer.initTexture(texture);
  return textures.size;
}

import { Box3, Material, Mesh, Vector3, type Object3D } from 'three';

function visibleMesh(mesh: Mesh, root: Object3D): boolean {
  if ((mesh.layers.mask & 1) === 0 || /shadow/i.test(mesh.name)) return false;
  for (let object: Object3D | null = mesh; object && object !== root.parent; object = object.parent) {
    if (!object.visible) return false;
  }
  return true;
}

/** Every visible face, eye, hair and ink material participates. Source materials,
 * including MToon/curve hooks, are restored verbatim when the run is reset. */
export class CaptureDissolve {
  private readonly original = new Map<Mesh, Material | Material[]>();
  private readonly copies = new Map<Material, Material>();
  private readonly amount = { value: 0 };
  private readonly minimum = { value: 0 };
  private readonly range = { value: 1 };
  private readonly centre = { value: new Vector3() };

  constructor(root: Object3D, bounds: Box3) {
    this.minimum.value = bounds.min.y;
    this.range.value = Math.max(.1, bounds.max.y - bounds.min.y);
    bounds.getCenter(this.centre.value);
    root.traverse(object => {
      if (!(object instanceof Mesh) || !visibleMesh(object, root)) return;
      const source = object.material;
      this.original.set(object, source);
      object.material = Array.isArray(source) ? source.map(material => this.clone(material)) : this.clone(source);
    });
  }

  private clone(source: Material): Material {
    const existing = this.copies.get(source);
    if (existing) return existing;
    const material = source.clone();
    const compile = source.onBeforeCompile;
    const cache = source.customProgramCacheKey.bind(source);
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uCaptureDissolve = this.amount;
      shader.uniforms.uCaptureMinimum = this.minimum;
      shader.uniforms.uCaptureRange = this.range;
      shader.uniforms.uCaptureCentre = this.centre;
      shader.vertexShader = 'varying vec3 vCapturePosition;\n' + shader.vertexShader;
      const vertexEnd = shader.vertexShader.lastIndexOf('}');
      shader.vertexShader = shader.vertexShader.slice(0, vertexEnd) +
        '\nvCapturePosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\n' + shader.vertexShader.slice(vertexEnd);
      shader.fragmentShader = `
uniform float uCaptureDissolve;
uniform float uCaptureMinimum;
uniform float uCaptureRange;
uniform vec3 uCaptureCentre;
varying vec3 vCapturePosition;
float captureNoise(vec3 p) {
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(fract(sin(dot(i,vec3(127.1,311.7,74.7)))*43758.5453),
    fract(sin(dot(i+vec3(1,0,0),vec3(127.1,311.7,74.7)))*43758.5453),f.x),
    mix(fract(sin(dot(i+vec3(0,1,0),vec3(127.1,311.7,74.7)))*43758.5453),
    fract(sin(dot(i+vec3(1,1,0),vec3(127.1,311.7,74.7)))*43758.5453),f.x),f.y),
    mix(mix(fract(sin(dot(i+vec3(0,0,1),vec3(127.1,311.7,74.7)))*43758.5453),
    fract(sin(dot(i+vec3(1,0,1),vec3(127.1,311.7,74.7)))*43758.5453),f.x),
    mix(fract(sin(dot(i+vec3(0,1,1),vec3(127.1,311.7,74.7)))*43758.5453),
    fract(sin(dot(i+vec3(1,1,1),vec3(127.1,311.7,74.7)))*43758.5453),f.x),f.y),f.z);
}
` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, `void main() {
  float captureHeight=clamp((vCapturePosition.y-uCaptureMinimum)/uCaptureRange,0.0,1.0);
  float captureField=captureHeight*.63+captureNoise((vCapturePosition-uCaptureCentre)*18.0)*.37;
  float captureFront=uCaptureDissolve*1.14-.07;
  if(uCaptureDissolve>0.0 && captureField<captureFront) discard;
  float captureEdge=uCaptureDissolve>0.0 ? 1.0-smoothstep(0.0,.065,captureField-captureFront) : 0.0;
`);
      const fragmentEnd = shader.fragmentShader.lastIndexOf('}');
      shader.fragmentShader = shader.fragmentShader.slice(0, fragmentEnd) +
        '\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0,.78,.32), captureEdge*.9);\n' +
        shader.fragmentShader.slice(fragmentEnd);
    };
    material.customProgramCacheKey = () => `${cache()}|capture-dissolve-v1`;
    material.needsUpdate = true;
    this.copies.set(source, material);
    return material;
  }

  sample(amount: number): void { this.amount.value = amount; }

  dispose(): void {
    for (const [mesh, original] of this.original) mesh.material = original;
    for (const copy of this.copies.values()) copy.dispose();
    this.original.clear();
    this.copies.clear();
  }
}

import { Matrix4, Vector3, type Object3D } from 'three';

/** Shared by every layer: unbent world -> case, then case -> original lid. */
export class TreasureLightAperture {
  readonly uniforms = {
    uWorldToCase:{value:new Matrix4()},
    uCaseToLid:{value:new Matrix4()},
    // Conservative bounds of the source lid, in its original hinge frame.
    uLidMin:{value:new Vector3(-0.30001,-0.00821,-0.00821)},
    uLidMax:{value:new Vector3(0.30001,0.08951,0.44201)},
  };

  update(pose: Object3D, lid: Object3D): void {
    pose.updateWorldMatrix(true,false);lid.updateWorldMatrix(true,false);
    this.uniforms.uWorldToCase.value.copy(pose.matrixWorld).invert();
    this.uniforms.uCaseToLid.value.copy(lid.matrixWorld).invert().multiply(pose.matrixWorld);
  }
}

export const APERTURE_VERTEX = /* glsl */ `
uniform mat4 uWorldToCase;
varying vec3 vCasePosition;
`;

export const APERTURE_FRAGMENT = /* glsl */ `
uniform mat4 uWorldToCase;
uniform mat4 uCaseToLid;
uniform vec3 uLidMin;
uniform vec3 uLidMax;
varying vec3 vCasePosition;

bool lidBlocksLight(vec3 p) {
  // Each ray begins inside the inner mouth, below the original upper lip.
  vec3 source=vec3(clamp(p.x,-0.51,0.51),0.285,clamp(p.z,-0.31,0.31));
  vec3 a=(uCaseToLid*vec4(source,1.0)).xyz;
  vec3 b=(uCaseToLid*vec4(p,1.0)).xyz;
  vec3 d=b-a;
  vec3 signD=step(vec3(0.0),d)*2.0-1.0;
  vec3 invD=signD/max(abs(d),vec3(0.00001));
  vec3 t0=(uLidMin-a)*invD, t1=(uLidMax-a)*invD;
  vec3 lo=min(t0,t1), hi=max(t0,t1);
  float entry=max(max(lo.x,lo.y),lo.z);
  float leave=min(min(hi.x,hi.y),hi.z);
  return leave>=max(entry,0.001) && entry<0.999 && leave>0.001;
}

bool lidMasksView(vec3 p) {
  // Preserve the solid lid silhouette even if a glow plane lies in front.
  // The conservative source-lid volume masks its projected rectangle.
  vec3 eye=(uWorldToCase*vec4(cameraPosition,1.0)).xyz;
  vec3 a=(uCaseToLid*vec4(eye,1.0)).xyz;
  vec3 b=(uCaseToLid*vec4(p,1.0)).xyz;
  vec3 d=b-a;
  vec3 invD=(step(vec3(0.0),d)*2.0-1.0)/max(abs(d),vec3(0.00001));
  vec3 t0=(uLidMin-a)*invD,t1=(uLidMax-a)*invD;
  vec3 lo=min(t0,t1),hi=max(t0,t1);
  float entry=max(max(lo.x,lo.y),lo.z),leave=min(min(hi.x,hi.y),hi.z);
  return leave>=max(entry,0.001) && leave>0.001;
}

float apertureLight(vec3 p) {
  // No light below the mouth or coming from the outer box walls/floor.
  float height=p.y-0.30;
  if(height<0.0)return 0.0;
  float width=0.60+height*0.85;
  float depth=0.40+height*0.72;
  float edge=max(abs(p.x)/width,abs(p.z)/depth);
  if(edge>=1.0 || lidBlocksLight(p) || lidMasksView(p))return 0.0;
  return 1.0-smoothstep(0.86,1.0,edge);
}
`;

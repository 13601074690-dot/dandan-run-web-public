import { AdditiveBlending, DoubleSide, Group, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial } from 'three';
import { curveUniforms } from './curved-world';
import { APERTURE_FRAGMENT, APERTURE_VERTEX, type TreasureLightAperture } from './treasure-light-aperture';

const VERTEX = /* glsl */ `
${APERTURE_VERTEX}
uniform vec3 uCurveOrigin;
uniform vec3 uCurveForward;
uniform float uCurveCurvature;
uniform float uCurveStart;
varying vec2 vUv;
void main() {
  vUv=uv;
  vec4 world=modelMatrix*vec4(0.0,0.0,0.0,1.0);
  vec2 size=vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
  world.xyz+=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x*size.x;
  world.xyz+=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y*size.y;
  vCasePosition=(uWorldToCase*world).xyz;
  float d=max(0.0,dot(world.xyz-uCurveOrigin,uCurveForward)-uCurveStart);
  world.y-=d*d*uCurveCurvature;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;
const FRAGMENT = /* glsl */ `
${APERTURE_FRAGMENT}
uniform float uTime;
uniform float uOpen;
uniform float uLayer;
uniform float uPalette;
varying vec2 vUv;
float hash(float p){return fract(sin(p*127.1+17.7)*43758.5453);}
void main(){
  vec2 p=vUv*2.0-1.0;
  float r=length(p);
  float angle=atan(p.y,p.x)+uTime*mix(0.12,-0.08,step(0.5,uLayer))+uLayer*0.13;
  float sector=(angle+3.14159265)*20.0/6.2831853;
  float id=mod(floor(sector),20.0),side=abs(fract(sector)-0.5)*2.0;
  float seed=hash(id),longRay=step(0.5,mod(id+40.0,2.0));
  float pulse=0.5+0.5*sin(uTime*2.3+seed*6.2831853);
  float outer=mix(0.72,0.99,longRay)*(0.93+0.07*pulse);
  float width=mix(0.45,0.72,hash(id+41.0));
  float stripe=1.0-smoothstep(width-0.10,width,side);
  float body=smoothstep(0.055,0.22,r)*(1.0-smoothstep(outer-0.20,outer,r));
  float alpha=stripe*body*(0.46+0.12*pulse)*uOpen*apertureLight(vCasePosition);
  vec3 colour=mix(vec3(1.0,0.68,0.12),vec3(1.0,0.97,0.88),1.0-smoothstep(0.16,0.66,r));
  if(uLayer>0.5){
    colour=mix(vec3(1.18,0.94,0.46),vec3(1.65,1.62,1.54),1.0-r);
    alpha*=mix(0.32,0.22,step(1.5,uLayer));
  }
  if(alpha<0.006)discard;
  if(uPalette>0.5 && uLayer>0.5){
    float l=clamp(dot(colour,vec3(0.22,0.24,0.10)),0.0,1.0);
    vec3 tint=mix(vec3(1.05,0.68,0.14),vec3(1.48,1.42,1.24),l);
    colour=tint;
  }
  gl_FragColor=vec4(colour,alpha);
}
`;

/** Three larger gold/white fans, emitted only through the open case mouth. */
export class TreasureStripeHalo {
  readonly group = new Group();
  private readonly layers: Mesh<PlaneGeometry,ShaderMaterial>[]=[];
  constructor(aperture: TreasureLightAperture, palette: { value: number } = { value: 1 }){
    this.group.name='Mouth-constrained gold fan with two white stripe layers';
    for(let i=0;i<3;i++){
      const material=new ShaderMaterial({
        uniforms:{...aperture.uniforms,uCurveOrigin:curveUniforms.origin,uCurveForward:curveUniforms.forward,
          uCurveCurvature:curveUniforms.curvature,uCurveStart:curveUniforms.start,
          uTime:{value:0},uOpen:{value:0},uLayer:{value:i},uPalette:palette},
        vertexShader:VERTEX,fragmentShader:FRAGMENT,transparent:true,depthWrite:false,depthTest:true,
        side:DoubleSide,blending:i===0?NormalBlending:AdditiveBlending,toneMapped:false,
      });
      const mesh=new Mesh(new PlaneGeometry(1,1),material);
      mesh.name=['Broad gold stripes','White stripe inner fan','White stripe outer fan'][i];
      mesh.position.y=0.315;mesh.frustumCulled=false;mesh.renderOrder=i===0?7:4+i;
      this.layers.push(mesh);this.group.add(mesh);
    }
    this.sample(0,0);
  }
  sample(time:number,reveal:number,burstAge=-1):void{
    this.group.visible=reveal>0.02;
    const erupt = burstAge > 0 ? Math.min(1, burstAge / 0.16) : 1;
    const punch = burstAge > 0 ? Math.exp(-Math.max(0, burstAge - 0.05) * 5.5) * Math.min(1, burstAge / 0.04) : 0;
    const burstScale = (0.52 + 0.48 * erupt) * (1 + punch * 0.22);
    this.layers.forEach((mesh,i)=>{
      mesh.material.uniforms.uTime.value=time;
      mesh.material.uniforms.uOpen.value=reveal*(0.94 + punch * 0.36);
      mesh.scale.setScalar(([3.95,3.3,4.55][i]+reveal*0.28)*burstScale);
    });
  }
  dispose():void{for(const mesh of this.layers){mesh.geometry.dispose();mesh.material.dispose();}}
}

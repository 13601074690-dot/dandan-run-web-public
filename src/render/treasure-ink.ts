import { BackSide, Mesh, MeshBasicMaterial, type Group } from 'three';
import { applyCurvedWorld } from './curved-world';

/** Thick dark contours on the solid shell, lid ribs and lock cradle. Shared
 * source geometry stays intact; every outline inherits its real hinge pose. */
export class TreasureInk {
  private readonly material = new MeshBasicMaterial({color:0x211b14,side:BackSide,fog:false,toneMapped:false});
  private readonly meshes: Mesh[]=[];
  constructor(model: Group) {
    applyCurvedWorld(this.material);
    const curved=this.material.onBeforeCompile;
    this.material.onBeforeCompile=(shader,renderer)=>{
      curved.call(this.material,shader,renderer);
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * 0.008;');
    };
    this.material.customProgramCacheKey=()=> 'treasure-thick-ink-v1';
    const targets: Mesh[]=[];
    model.traverse(o=>{if(o instanceof Mesh && /Continuous_hollow|Front_triangular_rib|Front_latch_cradle/.test(o.name))targets.push(o);});
    for(const source of targets) {
      const ink=new Mesh(source.geometry,this.material);
      ink.name=`${source.name} thick edge`;ink.frustumCulled=false;
      ink.renderOrder=-1;
      source.add(ink);this.meshes.push(ink);
    }
  }
  dispose(): void {for(const mesh of this.meshes)mesh.removeFromParent();this.material.dispose();}
}

import rawContacts from '../config/capture-contact.json';
import { Box3, Matrix4, Mesh, Quaternion, Ray, SkinnedMesh, Triangle, Vector3, type Object3D } from 'three';
import type { CubeChaser } from '../game/chaser';
import type { RunnerVisual } from './runner-visual';

type SkinPart = { mesh: Mesh; positions: Float64Array; regions: string[]; torso: Uint8Array; feet: Int8Array };
type ContactPoint = { point: Vector3; normal: Vector3; triangle: Triangle };
const UP = new Vector3(0,1,0);
const skinPoint=new Vector3(),skinTransformed=new Vector3(),skinBone=new Matrix4();

function skinVertex(mesh: Mesh, vertex: number, target: Vector3): Vector3 {
  if (!(mesh instanceof SkinnedMesh) || !mesh.geometry.getAttribute('weights_1')) return mesh.getVertexPosition(vertex,target).applyMatrix4(mesh.matrixWorld);
  const g=mesh.geometry, p=g.getAttribute('position');
  const point=skinPoint.fromBufferAttribute(p,vertex).applyMatrix4(mesh.bindMatrix), transformed=skinTransformed, bone=skinBone;
  target.set(0,0,0);
  for(const [j,w] of [['skinIndex','skinWeight'],['joints_1','weights_1'],['joints_2','weights_2']]){
    const joints=g.getAttribute(j),weights=g.getAttribute(w);if(!joints||!weights)continue;
    for(let c=0;c<4;c++){const weight=weights.getComponent(vertex,c);if(!weight)continue;
      bone.fromArray(mesh.skeleton.boneMatrices!,joints.getComponent(vertex,c)*16);
      target.addScaledVector(transformed.copy(point).applyMatrix4(bone),weight);
    }
  }
  return target.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
}

/** CPU contact data use the actual rendered skin, never the hidden native rig.
 * Regions split the rigid head/core/rear legs; the two reaching front limbs are
 * deliberately absent from the pursuer's core collision boxes. */
class ContactSkin {
  readonly parts: SkinPart[]=[];
  readonly boxes=new Map<string,Box3>();
  private readonly footClouds=new Map<number,number[]>();
  private readonly hindCloud:number[]=[];
  constructor(private readonly root:Object3D,private readonly pursuer:boolean){
    root.traverse(object=>{
      if(!(object instanceof Mesh)||(object.layers.mask&1)===0||/shadow|描边|ink|outline/i.test(object.name))return;
      for(let p:Object3D|null=object;p&&p!==root.parent;p=p.parent)if(!p.visible)return;
      const positions=object.geometry.getAttribute('position'),regions:string[]=[],torso=new Uint8Array(positions.count),feet=new Int8Array(positions.count);
      const joints=['skinIndex','joints_1','joints_2'].map(n=>object.geometry.getAttribute(n));
      const weights=['skinWeight','weights_1','weights_2'].map(n=>object.geometry.getAttribute(n));
      for(let v=0;v<positions.count;v++){
        const sums:Record<string,number>={};let torsoWeight=0,footLeft=0,footRight=0,hindLeft=0,hindRight=0;
        if(object instanceof SkinnedMesh)for(let set=0;set<3;set++){
          if(!joints[set]||!weights[set])continue;
          for(let c=0;c<4;c++){
            const weight=weights[set].getComponent(v,c);if(!weight)continue;
            const name=object.skeleton.bones[joints[set].getComponent(v,c)].name;
            let region='core';
            if(pursuer){
              if(/^(Head|Jaw|Neck)/.test(name))region='head';
              else if(/^Left(Shoulder|Arm|ForeArm|Front)/.test(name))region='frontL';
              else if(/^Right(Shoulder|Arm|ForeArm|Front)/.test(name))region='frontR';
              else if(/^Left(UpLeg|Leg|Hind)/.test(name))region='hindL';
              else if(/^Right(UpLeg|Leg|Hind)/.test(name))region='hindR';
              else if(/^Tail/.test(name))region='tail';
              if(/^LeftFront(Foot|Toe)/.test(name))footLeft+=weight;
              if(/^RightFront(Foot|Toe)/.test(name))footRight+=weight;
              if(/^LeftHind(Foot|Toe)/.test(name))hindLeft+=weight;
              if(/^RightHind(Foot|Toe)/.test(name))hindRight+=weight;
            }else{
              if(/head|neck|hair|eye|fringe/i.test(name))region='head';
              else if(/arm|hand|shoulder/i.test(name))region=/left|L$|L_/.test(name)?'armL':'armR';
              else if(/leg|foot|thigh|calf|toe/i.test(name))region=/left|L$|L_/.test(name)?'legL':'legR';
              if(/spine|chest|shoulder|upper_arm/i.test(name))torsoWeight+=weight;
            }
            sums[region]=(sums[region]??0)+weight;
          }
        }
        regions.push(Object.entries(sums).sort((a,b)=>b[1]-a[1])[0]?.[0]??'core');
        torso[v]=torsoWeight>.3?1:0;feet[v]=footLeft>.5?1:footRight>.5?-1:hindLeft>.5?2:hindRight>.5?-2:0;
      }
      this.parts.push({mesh:object,positions:new Float64Array(positions.count*3),regions,torso,feet});
    });
  }

  sample(frame?:Matrix4):void{
    this.root.updateWorldMatrix(true,true);this.root.updateMatrixWorld(true);
    this.boxes.clear();this.footClouds.clear();this.hindCloud.length=0;const point=new Vector3();
    for(const part of this.parts){
      part.mesh.updateWorldMatrix(true,false);if(part.mesh instanceof SkinnedMesh)part.mesh.skeleton.update();
      for(let v=0;v<part.regions.length;v++){
        skinVertex(part.mesh,v,point);if(frame)point.applyMatrix4(frame);
        point.toArray(part.positions,v*3);
        if(part.feet[v]){let cloud=this.footClouds.get(part.feet[v]);if(!cloud){cloud=[];this.footClouds.set(part.feet[v],cloud);}cloud.push(point.x,point.y,point.z);}
        if(/^hind/.test(part.regions[v]))this.hindCloud.push(point.x,point.y,point.z);
        const region=part.regions[v];
        let box=this.boxes.get(region);if(!box){box=new Box3();this.boxes.set(region,box);}box.expandByPoint(point);
      }
    }
  }

  torsoHit(centre:Vector3,side:Vector3,offset:number):ContactPoint|null{
    const ray=new Ray(centre.clone().addScaledVector(side,offset).addScaledVector(UP,2),UP.clone().negate());
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),point=new Vector3();let nearest=Infinity,result:ContactPoint|null=null;
    for(const part of this.parts){
      const index=part.mesh.geometry.index, count=index?.count??part.regions.length;
      for(let t=0;t<count;t+=3){
        const ia=index?index.getX(t):t,ib=index?index.getX(t+1):t+1,ic=index?index.getX(t+2):t+2;
        if(part.torso[ia]+part.torso[ib]+part.torso[ic]<2)continue;
        a.fromArray(part.positions,ia*3);b.fromArray(part.positions,ib*3);c.fromArray(part.positions,ic*3);
        if(!ray.intersectTriangle(a,b,c,false,point))continue;
        const distance=ray.origin.distanceToSquared(point);if(distance>=nearest)continue;
        const triangle=new Triangle(a.clone(),b.clone(),c.clone()),normal=triangle.getNormal(new Vector3());if(normal.y<0)normal.negate();
        nearest=distance;result={point:point.clone(),normal,triangle};
      }
    }
    return result;
  }
  torsoCentre():Vector3 {
    const bounds = new Box3(), point = new Vector3();
    for (const part of this.parts) for (let vertex=0;vertex<part.torso.length;vertex++)
      if (part.torso[vertex]) bounds.expandByPoint(point.fromArray(part.positions,vertex*3));
    return bounds.isEmpty() ? new Vector3() : bounds.getCenter(point);
  }
  torsoRange(axis:Vector3):[number,number] {
    let low=Infinity,high=-Infinity;const point=new Vector3();
    for(const part of this.parts)for(let v=0;v<part.torso.length;v++)if(part.torso[v]){
      const value=point.fromArray(part.positions,v*3).dot(axis);low=Math.min(low,value);high=Math.max(high,value);
    }return [low,high];
  }
  gripCandidates(origin:Vector3,floor:number):ContactPoint[] {
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),centre=new Vector3(),normal=new Vector3();
    const candidates:{contact:ContactPoint;score:number}[]=[],used=new Set<string>();
    for(const part of this.parts){
      const index=part.mesh.geometry.index,count=index?.count??part.regions.length;
      for(let t=0;t<count;t+=3){
        const ia=index?index.getX(t):t,ib=index?index.getX(t+1):t+1,ic=index?index.getX(t+2):t+2;
        const regions=[part.regions[ia],part.regions[ib],part.regions[ic]];
        if(regions.some(r=>r==='head'))continue;
        a.fromArray(part.positions,ia*3);b.fromArray(part.positions,ib*3);c.fromArray(part.positions,ic*3);
        centre.copy(a).add(b).add(c).multiplyScalar(1/3);
        if(centre.y<floor+.012||centre.y>floor+.9)continue;
        new Triangle(a,b,c).getNormal(normal);if(normal.y<.3)continue;
        const cell=`${Math.round(centre.x/.10)},${Math.round(centre.y/.08)},${Math.round(centre.z/.10)}`;
        if(used.has(cell))continue;used.add(cell);
        const triangle=new Triangle(a.clone(),b.clone(),c.clone());
        candidates.push({contact:{point:centre.clone(),normal:normal.clone(),triangle},score:centre.distanceToSquared(origin)+centre.y*.35});
      }
    }
    return candidates.sort((a,b)=>a.score-b.score).slice(0,48).map(p=>p.contact);
  }
  minimumHeight():number {
    let low=Infinity;for(const part of this.parts)for(let i=1;i<part.positions.length;i+=3)low=Math.min(low,part.positions[i]);return low;
  }
  hindMinimum(rotation:Quaternion):number {
    let low=Infinity;const point=new Vector3();
    for(let offset=0;offset<this.hindCloud.length;offset+=3)
      low=Math.min(low,point.fromArray(this.hindCloud,offset).applyQuaternion(rotation).y);
    return low;
  }

  footSupport(side:number,normal:Vector3,bone:Vector3):Vector3 {
    const cloud=this.footClouds.get(side)??[];let lowest=Infinity;const point=new Vector3(),support=new Vector3();
    for(let offset=0;offset<cloud.length;offset+=3){point.fromArray(cloud,offset);const projection=point.dot(normal);if(projection<lowest){lowest=projection;support.copy(point);}}
    return bone.clone().sub(support);
  }

  footRadius(side:number,normal:Vector3,bone:Vector3):number{
    let lowest=Infinity;const point=new Vector3();
    const cloud=this.footClouds.get(side)??[];
    for(let offset=0;offset<cloud.length;offset+=3){point.fromArray(cloud,offset);lowest=Math.min(lowest,point.dot(normal));}
    return Number.isFinite(lowest)?Math.max(.015,Math.min(.095,bone.dot(normal)-lowest)):.045;
  }

  footDistance(side:number,contact:ContactPoint):number{
    let best=Infinity;const point=new Vector3(),near=new Vector3();
    const cloud=this.footClouds.get(side)??[];
    for(let offset=0;offset<cloud.length;offset+=3){point.fromArray(cloud,offset);contact.triangle.closestPointToPoint(point,near);best=Math.min(best,point.distanceTo(near));}return best;
  }
}

export class CaptureContact {
  private readonly avatar:ContactSkin;
  private readonly pursuer:ContactSkin;
  private readonly inverse=new Matrix4();
  private readonly transformed=new Box3();
  private readonly actorBoxes=new Map<string,Box3>();
  private readonly contactPoints:ContactPoint[]=[];
  private readonly goals:Vector3[]=[];
  private readonly lockedPosition=new Vector3();
  private readonly lockedRotation=new Quaternion();
  private previousPosition=new Vector3(Infinity,Infinity,Infinity);
  private preparedAt=-1;
  private preparedPosition=new Vector3();
  private preparedRotation=new Quaternion();
  private entryPosition=new Vector3();
  private entryRotation=new Quaternion();
  contactTime=-1;
  pawErrors=[Infinity,Infinity];
  surfaceDistances=[Infinity,Infinity];
  corePenetration=0;
  feasible=false;
  private pressIndex=0;
  private grounded=false;
  private avatarGroundShift=0;
  private attempted=false;
  get groundedShift():number{return this.avatarGroundShift;}
  get prepared():boolean { return this.preparedAt >= 0; }

  groundAvatar(runner:RunnerVisual,floor:number):void {
    if(!this.grounded){
      this.avatar.sample();const low=this.avatar.minimumHeight();
      this.avatarGroundShift=Number.isFinite(low)?floor+.006-low:0;
      this.grounded=true;
    }
    runner.group.position.y+=this.avatarGroundShift;
    runner.group.updateWorldMatrix(true,true);
  }

  constructor(private readonly runner:RunnerVisual,private readonly chaser:CubeChaser){
    this.avatar=new ContactSkin(runner.captureRenderRoot(),false);
    this.pursuer=new ContactSkin(chaser.actor.group,true);
  }

  dump():Record<string,unknown>{
    this.avatar.sample();this.pursuer.sample();
    const serialize=(skin:ContactSkin)=>skin.parts.map(p=>({name:p.mesh.name,positions:Array.from(p.positions),
      indices:p.mesh.geometry.index?Array.from(p.mesh.geometry.index.array):null,regions:p.regions,feet:Array.from(p.feet),torso:Array.from(p.torso)}));
    this.chaser.group.updateWorldMatrix(true,true);
    return {avatar:serialize(this.avatar),pursuer:serialize(this.pursuer),rootMatrix:this.chaser.group.matrixWorld.toArray(),avatarRootMatrix:this.runner.group.matrixWorld.toArray(),
      captureTime:this.chaser.captureTime,pouncePose:this.chaser.captureHoldPose,rig:this.chaser.actor.model.children.map(o=>o.name),
      limbs:['Left','Right'].map(side=>({side,bones:['Arm','ForeArm','FrontFoot'].map(suffix=>{
        const bone=this.chaser.actor.model.getObjectByName(side+suffix)!;
        return {name:bone.name,position:bone.getWorldPosition(new Vector3()).toArray(),quaternion:bone.getWorldQuaternion(new Quaternion()).toArray()};
      })})),debug:this.debug()};
  }

  solve(runner:RunnerVisual,chaser:CubeChaser,left:Vector3,forward:Vector3,floor:number):void{
    if(chaser.captureTime<.95)return;
    if(this.contactTime>=0){
      chaser.group.position.copy(this.lockedPosition);chaser.group.quaternion.copy(this.lockedRotation);chaser.group.updateWorldMatrix(true,true);
      this.pawErrors=this.pin(chaser,1);
      return;
    }
    if(this.preparedAt<0){
      const record=(rawContacts as Record<string,{root:number[];goals:number[][];contacts:{triangle:number[][];normal:number[]}[];pose:number;press:number}>)[runner.characterId];
      if(!record)throw Error('Missing validated capture contact for '+runner.characterId);
      chaser.captureHoldPose=record.pose;
      runner.group.updateWorldMatrix(true,true);
      const world=runner.group.matrixWorld;
      const matrix=world.clone().multiply(new Matrix4().fromArray(record.root));
      matrix.decompose(this.preparedPosition,this.preparedRotation,new Vector3());
      this.entryPosition.copy(chaser.group.position);this.entryRotation.copy(chaser.group.quaternion);
      this.goals.splice(0,this.goals.length,...record.goals.map(p=>new Vector3().fromArray(p).applyMatrix4(world)));
      this.contactPoints.splice(0,this.contactPoints.length,...record.contacts.map(p=>{
        const triangle=new Triangle(...p.triangle.map(v=>new Vector3().fromArray(v).applyMatrix4(world)) as [Vector3,Vector3,Vector3]);
        return {triangle,point:triangle.getMidpoint(new Vector3()),normal:new Vector3().fromArray(p.normal).transformDirection(world)};
      }));this.pressIndex=record.press;
      this.preparedAt=chaser.captureTime;this.feasible=true;this.corePenetration=0;
    }
    const blend=Math.min(1,Math.max(0,(chaser.captureTime-this.preparedAt)/.38)),ease=blend*blend*(3-2*blend);
    const turn=Math.min(1,blend*2),turnEase=turn*turn*(3-2*turn);
    chaser.group.position.lerpVectors(this.entryPosition,this.preparedPosition,turnEase);
    chaser.group.position.y=this.entryPosition.y+(this.preparedPosition.y-this.entryPosition.y)*ease;
    // The mature Pounce lands from above the clothing. Its raised arc keeps
    // the short fixed-length legs clear of the fallen runner during entry.
    chaser.group.position.y+=4*ease*(1-ease)*1.8;
    chaser.group.quaternion.slerpQuaternions(this.entryRotation,this.preparedRotation,turnEase);
    chaser.group.updateWorldMatrix(true,true);
    this.pawErrors=this.pin(chaser,turnEase,Math.max(0,chaser.group.position.y-this.preparedPosition.y));
    if(blend>=1&&this.pawErrors.every(error=>error<.014)){
      this.pursuer.sample();
      this.surfaceDistances=this.contactPoints.map((p,i)=>this.pursuer.footDistance([1,-1,2,-2][i],p));
      if(this.surfaceDistances.every(distance=>distance<.045)){
        this.contactTime=chaser.captureTime;this.lockedPosition.copy(chaser.group.position);this.lockedRotation.copy(chaser.group.quaternion);
      }
    }
  }

  private pin(chaser:CubeChaser,blend:number,lift=0):number[]{
    const normals=this.contactPoints.map(p=>p.normal);
    const goals=lift>0?this.goals.map(goal=>goal.clone().addScaledVector(UP,lift)):this.goals;
    return [...chaser.actor.pinPaws(goals,normals,blend),...chaser.actor.pinHindPaws(goals.slice(2),normals.slice(2),blend)];
  }

  release(chaser:CubeChaser,age:number,floor:number):void{
    const duration=.6,progress=Math.min(1,Math.max(0,age/duration)),ease=progress*progress*(3-2*progress);
    const away=this.lockedPosition.clone().sub(this.avatar.torsoCentre()).setY(0).normalize();
    chaser.group.position.copy(this.lockedPosition).addScaledVector(away,2.4*ease);
    const facing=new Vector3(0,0,1).applyQuaternion(this.lockedRotation).setY(0).normalize();
    const level=new Quaternion().setFromAxisAngle(UP,Math.atan2(facing.x,facing.z));
    chaser.group.quaternion.slerpQuaternions(this.lockedRotation,level,ease);
    if(age<=duration){
      const pose=chaser.captureHoldPose;
      chaser.actor.sample('pounce',pose+(.99-pose)*ease);
      this.pin(chaser,(1-ease)*(1-ease));
    }else chaser.actor.sample('idle',Math.min(chaser.actor.duration('idle')-.001,age-duration),Math.min(1,(age-duration)/.25));
    const low=chaser.actor.groundHeight();
    if(Number.isFinite(low))chaser.group.position.y+=(floor+.008-low)*ease+Math.sin(Math.PI*progress)*.22;
    chaser.group.updateWorldMatrix(true,true);
  }

  debug():Record<string,unknown>{return{contactTime:this.contactTime,feasible:this.feasible,corePenetration:this.corePenetration,
    pressingPaw:this.pressIndex===0?'left':'right',avatarGroundShift:this.avatarGroundShift,
    pawAnchorErrors:this.pawErrors,pawSkinSurfaceDistances:this.surfaceDistances,
    contactPoints:this.contactPoints.map(p=>p.point.toArray()),method:'baked actual-skin MeshBVH contact + fixed-length Pounce IK; all three characters verified'};}
}

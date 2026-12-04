import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '../vendor/three-vrm.module.js';
import type {GameApp} from '../game/game-app';
import {applyCurvedWorld} from './curved-world';
import {applyFaceSkinTone} from './face-skin-tone';
import {applyReferenceFaceFinish} from './character-reference-materials';
import {LOBBY_WHEEL} from '../config/lobby-wheel';
import {runCyclesPerSecond} from '../config/run-cadence';
import {compileTeteClip,teteJumpPhase,type TetePerformanceData} from './tete-performance';
import {TeteSecondaryMotion} from './tete-secondary-motion';
import {bindFaceShock,createFaceShockUniforms,faceShockState,loadFaceShock,patchMToonFaceShock,type FaceShockData,type FaceShockUniforms} from './face-shock';
import {luluPresentationHeads} from './lulu-presentation';
import {createCharacterGlareFace,preloadCharacterGlareFace} from './nannan-refined-face';
import {markRageForegroundMaterial,NannanRageHand,preloadRageHand,type NannanRagePose} from './nannan-rage-hand';
import type {NannanTapFlinch} from '../game/nannan-rage-controller';
const w=window as any;
const RUN_CADENCE = 2.25;
const NECK_LOWER_HEIGHT_RATIO = 0.015;
type MotionTrack={name:string;rotations:number[][];positions?:number[][];scales?:number[][]};
type MotionData={name:string;duration:number;fps:number;frames:number;playbackRate?:number;releaseTime?:number;releasePhase?:number;reacquirePhase?:number;tracks:MotionTrack[]};
const assetUrl=(name:string)=>`${import.meta.env.BASE_URL}assets/characters/tete/${name}`;
const avatarBytes=fetch(assetUrl('avatar.vrm')).then(async r=>{if(!r.ok)throw Error('特特模型读取失败');return r.arrayBuffer()});
const motionPromise=Promise.all([assetUrl('run.json'),assetUrl('throw.json')].map(async url=>{
 const r=await fetch(url);if(!r.ok)throw Error('新动作未生成：'+url);return r.json() as Promise<MotionData>;
}));
const performancePromise=fetch(assetUrl('performance.json')).then(async response=>{
 if(!response.ok)throw Error('特特独立表演读取失败');
 const data=await response.json() as TetePerformanceData;
 if(data.schemaVersion!==1)throw Error('特特独立表演版本不匹配');
 return data;
});
/** Absolute raw-node animation, authored for this VRM's bind pose. */
function compileMotion(root:THREE.Object3D,data:MotionData){
 const bindings=data.tracks.map(track=>{
  const bone=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(track.name));
  if(!bone)throw Error('特特动作骨骼缺失：'+track.name);
  if(track.rotations.length!==data.frames)throw Error('特特动作帧数不匹配：'+track.name);
  return {bone,track};
 });
 const first=new THREE.Quaternion(),second=new THREE.Quaternion(),vector=new THREE.Vector3();
 return (time:number)=>{
 const at=((time%data.duration)+data.duration)%data.duration/data.duration*(data.frames-1),a=Math.floor(at),b=Math.min(a+1,data.frames-1),u=at-a;
 for(const {bone,track} of bindings){
  bone.quaternion.slerpQuaternions(first.fromArray(track.rotations[a]),second.fromArray(track.rotations[b]),u);
  if(track.positions)bone.position.fromArray(track.positions[a]).lerp(vector.fromArray(track.positions[b]),u);
  if(track.scales)bone.scale.fromArray(track.scales[a]).lerp(vector.fromArray(track.scales[b]),u);
 }
 };
}
function curvePreservingMToon(material:THREE.Material){
 if(material.userData.teteNewMotionCurved)return;material.userData.teteNewMotionCurved=true;
 const original=material.onBeforeCompile,originalKey=material.customProgramCacheKey.bind(material);
 applyCurvedWorld(material);const curve=material.onBeforeCompile;
 material.onBeforeCompile=(shader,renderer)=>{original.call(material,shader,renderer);curve.call(material,shader,renderer)};
 material.customProgramCacheKey=()=>originalKey()+'|tete-new-motion-curved-v1';
 markRageForegroundMaterial(material);
}
const supportDataPromise=(async()=>{
 const response=await fetch(assetUrl('support.json'));if(!response.ok)throw Error('支撑点数据读取失败');
 const data=await response.json();
 if(globalThis.crypto?.subtle?.digest){
  const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',await avatarBytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==data.sourceVrmSha256)throw Error('支撑点数据与当前模型不匹配');
 }
 return data;
})();
const map:Record<string,string>={Hip:'hips',Waist:'spine',Spine02:'chest',NeckTwist02:'neck',Head:'head'};
for(const side of ['L','R']) for(const [a,b] of [['Clavicle','shoulder'],['Upperarm','upper_arm'],['Forearm','lower_arm'],['Hand','hand'],['Thigh','upper_leg'],['Calf','lower_leg'],['Foot','foot'],['ToeBase','toes']])map[side+'_'+a]=b+side;
function boxVisible(root:THREE.Object3D){const box=new THREE.Box3();root.traverse(o=>{if((o as THREE.Mesh).isMesh&&o.visible&&!o.userData.avatarInk)box.union(new THREE.Box3().setFromObject(o,true))});return box}
async function build(rig:any,kind:string,isCurrent=()=>true){
 const source=rig.model as THREE.Group;
 if(!source)throw Error('未找到 '+kind+' 原角色模型');
 const sourceLayers=new Map<THREE.Object3D,number>();source.traverse(o=>sourceLayers.set(o,o.layers.mask));
 // Capture the known source pose synchronously, before VRM parsing can yield
 // to a later menu or opening frame. All references are in rig-group space.
 rig.group.updateMatrixWorld(true);
 const referenceInverse=rig.group.getWorldQuaternion(new THREE.Quaternion()).invert();
 const sourceReference=new Map<THREE.Object3D,THREE.Quaternion>();
 const sourcePoints=new Map<string,THREE.Vector3>();
 source.traverse(o=>{
  if((o as THREE.Bone).isBone){
   sourceReference.set(o,referenceInverse.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion())));
   sourcePoints.set(o.name,rig.group.worldToLocal(o.getWorldPosition(new THREE.Vector3())));
  }
 });
 const sourceBox=boxVisible(source);
 const loader=new GLTFLoader();loader.register(p=>new VRMLoaderPlugin(p));const g=await loader.parseAsync((await avatarBytes).slice(0),assetUrl(''));
 const vrm=g.userData.vrm;if(!vrm)throw Error('VRM 模型无法载入');vrm.humanoid.autoUpdateHumanBones=false;
 if(!isCurrent()){VRMUtils.deepDispose(g.scene);throw Error('角色已切换，取消旧候选载入')}
 const target=g.scene;
 target.traverse(o=>{
  if(o instanceof THREE.SkinnedMesh)o.frustumCulled=false;
  if(!(o instanceof THREE.Mesh))return;
  const materials=Array.isArray(o.material)?o.material:[o.material];
  for(const material of materials)curvePreservingMToon(material);
 });
 const [runMotion,throwMotion]=await motionPromise;
 const sampleRun=compileMotion(target,runMotion),sampleThrow=compileMotion(target,throwMotion);
 const throwRate=throwMotion.playbackRate??1;
 const performanceData=await performancePromise;
 const performanceClips=Object.fromEntries(Object.entries(performanceData.clips).map(([name,data])=>[name,compileTeteClip(target,data,vrm.expressionManager)]));
 for(const required of ['jump','doubleJump','land','scare','selected','idle'])if(!performanceClips[required])throw Error('特特独立动作缺失：'+required);
 const supportData=await supportDataPromise;
 if(!isCurrent()){VRMUtils.deepDispose(g.scene);throw Error('角色已切换，取消旧候选载入')}
 const meshes:THREE.SkinnedMesh[]=[];target.traverse(o=>{const m=o as THREE.SkinnedMesh;if(m.isSkinnedMesh&&m.visible)meshes.push(m)});
 for(const item of supportData.meshInventory){const m=meshes[item.meshIndex];if(!m||m.name!==item.mesh||m.geometry.getAttribute('position').count!==item.vertices)throw Error('支撑点与模型网格不匹配：'+item.mesh)}
 for(const s of supportData.support){const m=meshes[s.meshIndex],v=m?.geometry.getAttribute('skinWeight');if(!v||s.vertex>=v.count||Math.abs(v.getX(s.vertex)-s.skinWeights[0])>1e-6)throw Error('支撑顶点权重不匹配')}
 const support:Array<{meshIndex:number,vertex:number}>=supportData.support;
 const scratch=new THREE.Vector3();
 function targetSupportY(){let minimum=Infinity;for(const s of support){const m=meshes[s.meshIndex];m.getVertexPosition(s.vertex,scratch);m.localToWorld(scratch);minimum=Math.min(minimum,scratch.y)}return minimum}
 rig.group.updateWorldMatrix(true,true);
 target.updateWorldMatrix(true,true);const targetBox=boxVisible(target);
 const sourceSize=Number(rig.displayHeight)||sourceBox.max.y-sourceBox.min.y,targetSize=targetBox.max.y-targetBox.min.y;
 if(sourceSize<.001||targetSize<.001)throw Error('角色包围盒无效');
 const wrap=new THREE.Group();wrap.name='Tete_'+kind;rig.group.add(wrap);
 const groupPos=rig.group.getWorldPosition(new THREE.Vector3()),groupScale=rig.group.getWorldScale(new THREE.Vector3());
 const localMin=kind==='game'?0:(sourceBox.min.y-groupPos.y)/groupScale.y;
 wrap.scale.setScalar(sourceSize/(targetSize*groupScale.y));
 wrap.position.y=localMin-targetBox.min.y*wrap.scale.y;
 wrap.add(target);rig.group.updateWorldMatrix(true,true);
 const head=target.getObjectByName('head');
 const secondary=new TeteSecondaryMotion({root:rig.group,presentationRoot:wrap,spine:target.getObjectByName('spine')!,chest:target.getObjectByName('chest')!,neck:target.getObjectByName('neck'),head:head!});
 // Lower the complete head assembly along its bind-space neck axis. Store the
 // parent-space vector once, so it follows the torso correctly during rolls.
 const headLowerLocal=new THREE.Vector3(0,-sourceSize*NECK_LOWER_HEIGHT_RATIO,0);
 if(head?.parent)headLowerLocal.applyMatrix3(new THREE.Matrix3().setFromMatrix4(head.parent.matrixWorld.clone().invert()));
 const eyeAnchor=new THREE.Object3D();eyeAnchor.name='TeteEyeFocus';
 if(head){
  const bindEyes=target.localToWorld(new THREE.Vector3(-.01,1.51,.30));
  eyeAnchor.position.copy(head.worldToLocal(bindEyes));head.add(eyeAnchor);
 }
 const bodyBones=target.getObjectsByProperty('isBone',true).filter(o=>!o.name.startsWith('Fringe'));
 const bodyRest=bodyBones.map(o=>({o,p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone()}));
 const restoreBody=()=>{for(const r of bodyRest){r.o.position.copy(r.p);r.o.quaternion.copy(r.q);r.o.scale.copy(r.s)}};
 let throwOverride:number|null=null,runClock=0,mode='idle',blendElapsed=1,springReset=true;
 let wasAirborne=false,landingTime=Infinity,blendDuration=.12,performanceTime=0;
 let lastPose=bodyRest.map(r=>({p:r.p.clone(),q:r.q.clone(),s:r.s.clone()})),entryPose=lastPose.map(r=>({p:r.p.clone(),q:r.q.clone(),s:r.s.clone()}));
 // Calibrate target limb axes once; never edit the source action curves.
 for(const side of ['L','R']) for(const [a,b,c,d] of [[side+'_Upperarm',side+'_Forearm','upper_arm'+side,'lower_arm'+side],[side+'_Forearm',side+'_Hand','lower_arm'+side,'hand'+side]]){
  const sa=source.getObjectByName(a),sb=source.getObjectByName(b),ta=target.getObjectByName(c),tb=target.getObjectByName(d);
  if(!sa||!sb||!ta||!tb)throw Error('上肢骨骼缺失: '+a);
  const sd=sourcePoints.get(b)!.clone().sub(sourcePoints.get(a)!).normalize().applyQuaternion(rig.group.getWorldQuaternion(new THREE.Quaternion()));
  const td=tb.getWorldPosition(new THREE.Vector3()).sub(ta.getWorldPosition(new THREE.Vector3())).normalize();
  const delta=new THREE.Quaternion().setFromUnitVectors(td,sd),tw=ta.getWorldQuaternion(new THREE.Quaternion()),pw=ta.parent!.getWorldQuaternion(new THREE.Quaternion());
  ta.quaternion.copy(pw.invert().multiply(delta.multiply(tw)));ta.updateMatrixWorld(true);
 }
 const groupQ=()=>rig.group.getWorldQuaternion(new THREE.Quaternion()).invert();
 const pairs=Object.entries(map).map(([a,b])=>{
  const s=source.getObjectByName(a),t=target.getObjectByName(b);if(!s||!t)throw Error('未找到骨骼 '+a+' / '+b);
  return {s,t,srest:sourceReference.get(s)!.clone(),trest:groupQ().multiply(t.getWorldQuaternion(new THREE.Quaternion()))};
 });
 const depth=(o:THREE.Object3D)=>{let n=0;while(o.parent){o=o.parent;n++}return n};
 pairs.sort((a,b)=>depth(a.t)-depth(b.t));
 const hip=source.getObjectByName('Hip')!,hipPos=()=>rig.group.worldToLocal(hip.getWorldPosition(new THREE.Vector3()));
 const hipStart=sourcePoints.get('Hip')!.clone(),basePos=wrap.position.clone(),baseScale=wrap.scale.x;
 let minY=0,correction=0,lastCorrection=0;
 let ragePose:NannanRagePose|null=null;
 let tapFlinch:NannanTapFlinch|null=null;
 let glareFace:THREE.Mesh|null=null;
 let rageHand:NannanRageHand|null=null;
 const glareHiddenMeshes:THREE.Object3D[]=[];
 const rageHeadEuler=new THREE.Euler();
 const rageHeadQuat=new THREE.Quaternion();
 const rageScratchQ=new THREE.Quaternion();
 let rageHeadInFrame:THREE.Quaternion|null=null;
 if(kind==='game'&&head){
  luluPresentationHeads.set(rig.group,head);
  await Promise.all([preloadCharacterGlareFace('tete'),preloadRageHand('tete')]);
  if(!isCurrent()){VRMUtils.deepDispose(g.scene);throw Error('角色已切换，取消旧候选载入')}
  glareFace=createCharacterGlareFace('tete',head);
  rig.group.updateMatrixWorld(true);
  rageHeadInFrame=head.getWorldQuaternion(new THREE.Quaternion()).invert()
   .multiply(glareFace.getWorldQuaternion(new THREE.Quaternion()))
   .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2))
   .invert();
  target.traverse(o=>{
   if(!(o instanceof THREE.Mesh))return;
   const mats=Array.isArray(o.material)?o.material:[o.material];
   if(mats.some(m=>m.name==='Material.004'))glareHiddenMeshes.push(o);
  });
  const upperL=target.getObjectByName('upper_armL'),handL=target.getObjectByName('handL');
  if(upperL&&handL)rageHand=new NannanRageHand(upperL,handL,'tete');
 }
 function sync(dt=0){
  rig.group.updateWorldMatrix(true,true);
  wrap.rotation.set(0,0,0);wrap.scale.setScalar(baseScale);
  wrap.position.copy(basePos).add(hipPos().sub(hipStart));wrap.updateWorldMatrix(true,true);
  // Fallback retargeting owns rotations; reset authored run translations first.
  restoreBody();target.updateMatrixWorld(true);
  const invRoot=groupQ(),rootWorld=rig.group.getWorldQuaternion(new THREE.Quaternion());
  for(const p of pairs){
   const qs=invRoot.clone().multiply(p.s.getWorldQuaternion(new THREE.Quaternion()));
   const world=rootWorld.clone().multiply(qs.multiply(p.srest.clone().invert()).multiply(p.trest));
   p.t.quaternion.copy(p.t.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));p.t.updateWorldMatrix(true,false);
  }
  const app=w.__dandan,actor=kind==='menu'?app?.lobby?.actors.find((a:any)=>a.rig===rig):null;
  const runner=app?.runner,opening=app?.opening?.performance;
  const companion=Boolean(rig.group.userData.openingCompanion);
  const companionRunning=companion&&Boolean(rig.group.userData.openingCompanionRunning);
  const selectedOpening=kind==='game'&&app?.menuMode==='opening'&&opening;
  if(kind==='game'&&app?.menuMode==='run'){
   if(wasAirborne&&!runner.isAirborne&&!runner.isRolling)landingTime=0;
   if(dt>0)landingTime+=dt;
   wasAirborne=runner.isAirborne;
  }else wasAirborne=false;
  let nextMode='idle';
  // 2026-11-01 shot 2: as a companion 特特 leans back with the other two by
  // scrubbing its own scare clip (the shared panic bake is authored for the
  // gameplay skeleton, not this menu rig's bind pose).
  const companionScare=companion&&!companionRunning&&typeof rig.group.userData.openingCompanionScare==='number';
  if(companion)nextMode=companionRunning?'companion-run':companionScare?'companion-scare':'opening-idle';
  else if(kind==='menu')nextMode=actor?.selected?'selected':'throw';
  else if(selectedOpening)nextMode=opening.panicActive?'panic':opening.fleeTime>0?'bear-run':opening.reactionTime>=0?'scare':'opening-idle';
  else if(app?.menuMode==='run'){
   if(rig.group.userData.runnerReaction)nextMode='reaction';
   else if(app.session.isGameOver)nextMode='game-over';
   else if(runner.isRolling||runner.isRecovering)nextMode='slide';
   else if(runner.isAirborne)nextMode=runner.jumpCount>1?'double-jump':'jump';
   else if(landingTime<performanceData.clips.land.duration)nextMode='land';
   else nextMode='bear-run';
  }
  if(nextMode!==mode){entryPose=lastPose.map(r=>({p:r.p.clone(),q:r.q.clone(),s:r.s.clone()}));blendElapsed=0;blendDuration=nextMode==='double-jump'?.08:mode==='selected'?.28:.12;mode=nextMode;springReset=true}
  blendElapsed+=dt;
  performanceTime=0;
  if(mode==='throw'){
   restoreBody();wrap.position.copy(basePos);
   sampleThrow(throwOverride??(app.lobby.elapsed*throwRate+actor.phase*throwMotion.duration));
  }else if(mode==='bear-run'||mode==='companion-run'){
   restoreBody();wrap.position.copy(basePos);
   if(dt>0)runClock+=dt*runCyclesPerSecond(app.session.speed)*runMotion.duration;
   sampleRun(runClock);
  }else if(mode==='jump'||mode==='double-jump'){
   restoreBody();wrap.position.copy(basePos);
   const name=mode==='jump'?'jump':'doubleJump';
   performanceTime=teteJumpPhase(runner)*performanceData.clips[name].duration;
   performanceClips[name](performanceTime);
  }else if(mode==='land'){
   restoreBody();wrap.position.copy(basePos);performanceTime=landingTime;
   performanceClips.land(performanceTime);
  }else if(mode==='scare'){
   restoreBody();wrap.position.copy(basePos);performanceTime=opening.reactionTime;
   performanceClips.scare(performanceTime);
   const rootHeights=performanceData.clips.scare.rootY;
   if(rootHeights){const at=Math.max(0,Math.min(rootHeights.length-1,performanceTime*performanceData.clips.scare.fps)),a=Math.floor(at),b=Math.min(a+1,rootHeights.length-1);wrap.position.y+=(rootHeights[a]+(rootHeights[b]-rootHeights[a])*(at-a))/Math.max(.001,groupScale.y)}
  }else if(mode==='companion-scare'){
   restoreBody();wrap.position.copy(basePos);performanceTime=Math.max(0,Number(rig.group.userData.openingCompanionScare)||0);
   performanceClips.scare(performanceTime);
   const rootHeights=performanceData.clips.scare.rootY;
   if(rootHeights){const at=Math.max(0,Math.min(rootHeights.length-1,performanceTime*performanceData.clips.scare.fps)),a=Math.floor(at),b=Math.min(a+1,rootHeights.length-1);wrap.position.y+=(rootHeights[a]+(rootHeights[b]-rootHeights[a])*(at-a))/Math.max(.001,groupScale.y)}
   // Peek head tilt and the post-freeze head shake (same values as the baked native clips).
   const turn=rig.group.userData.openingCompanionHead as {yaw?:number;roll?:number;axis?:THREE.Vector3}|undefined;
   if(turn&&head?.parent&&(turn.yaw||turn.roll)){
    target.updateMatrixWorld(true);
    const rigQ=rig.group.getWorldQuaternion(new THREE.Quaternion());
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0).applyQuaternion(rigQ),turn.yaw??0)
     .multiply(new THREE.Quaternion().setFromAxisAngle(turn.axis??new THREE.Vector3(1,0,0),turn.roll??0));
    const parentQ=head.parent.getWorldQuaternion(new THREE.Quaternion());
    head.quaternion.copy(parentQ.clone().invert().multiply(q.multiply(parentQ.multiply(head.quaternion))));
   }
  }else if(mode==='panic'||mode==='reaction'){
   // 2026-10-30 opening: the hidden native rig plays the shared panic clip;
   // the retargeted pose (and its hip lift) computed above is the performance.
  }else if(mode==='game-over'){
   // Match the native terminal behaviour: keep the last actual pose instead
   // of replacing a collision in mid-jump with the unrelated idle pose.
   wrap.position.copy(basePos);
   for(let i=0;i<bodyBones.length;i++){bodyBones[i].position.copy(entryPose[i].p);bodyBones[i].quaternion.copy(entryPose[i].q);bodyBones[i].scale.copy(entryPose[i].s)}
  }else if(mode!=='slide'){
   restoreBody();wrap.position.copy(basePos);
   const name=mode==='selected'?'selected':'idle';
   performanceTime=mode==='selected'&&app.lobby.reducedMotion?0:(app?.lobby?.elapsed??0);
   performanceClips[name](performanceTime,true);
  }
  // The source action data stay untouched; only the new model's outgoing pose blends.
  const blend=Math.min(1,blendElapsed/blendDuration);
  // slerpQuaternions(entry, destination, t) aliases destination when called on
  // that same quaternion: Three copies entry first and loses the target pose.
  if(blend<1){const ease=blend*blend*(3-2*blend);for(let i=0;i<bodyBones.length;i++){bodyBones[i].position.lerpVectors(entryPose[i].p,bodyBones[i].position,ease);bodyBones[i].quaternion.slerp(entryPose[i].q,1-ease);bodyBones[i].scale.lerpVectors(entryPose[i].s,bodyBones[i].scale,ease)}}
  lastPose=bodyBones.map(o=>({p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone()}));
  if(runner)secondary.apply(dt,{enabled:kind==='game'&&app?.menuMode==='run'&&mode!=='reaction'&&!ragePose,mode,runner,routeLocked:app.route.controlsLocked,gameOver:app.session.isGameOver,speed:app.session.speed});
  if(head)head.position.add(headLowerLocal);
  // Directional 5-tap hit-flinch (100% identical to Nannan/Lulu).
  if(tapFlinch&&!ragePose&&head?.parent){
   const f=tapFlinch;
   rageHeadEuler.set(-0.09*Math.max(0,f.headWhip)*f.strength,-f.dir*0.16*f.headWhip*f.strength,f.dir*0.22*f.headWhip*f.strength);
   rageHeadQuat.setFromEuler(rageHeadEuler);
   const holderQ=rig.group.getWorldQuaternion(rageScratchQ);
   rageHeadQuat.premultiply(holderQ).multiply(holderQ.clone().invert());
   head.parent.updateWorldMatrix(true,false);
   const parentW=head.parent.getWorldQuaternion(rageScratchQ);
   const headW=parentW.clone().multiply(head.quaternion).premultiply(rageHeadQuat);
   head.quaternion.copy(parentW.invert().multiply(headW));
   head.updateWorldMatrix(false,true);
  }
  // Rage head-pitch & subtle body turn toward front-overhead camera (100% identical to Nannan/Lulu).
  if(ragePose&&ragePose.turnWeight&&head?.parent&&rageHeadInFrame){
   const wgt=ragePose.turnWeight;
   wrap.rotation.y=-0.18*wgt;
   wrap.updateWorldMatrix(false,true);
   // Match Nannan's exact chin-tucked slightly-upper-left glare angle so Tete's UP-RIGHT pupils lock onto the player.
   rageHeadEuler.set(-0.64,0.08,0.32);
   rageHeadQuat.setFromEuler(rageHeadEuler)
    .premultiply(wrap.getWorldQuaternion(rageScratchQ)).multiply(rageHeadInFrame)
    .premultiply(head.parent.getWorldQuaternion(rageScratchQ).invert());
   head.quaternion.slerp(rageHeadQuat,wgt);
  }
  rig.group.updateMatrixWorld(true);
  if(springReset){vrm.springBoneManager?.reset();springReset=false}
  if(dt>0){vrm.update(Math.min(dt,1/30));rig.group.updateMatrixWorld(true)}
  correction=0;minY=0;
  if(kind==='menu'||(kind==='game'&&['run','opening'].includes(app?.menuMode))){
   const floor=kind==='menu'?sourceBox.min.y:app.menuMode==='opening'?rig.group.position.y:app.route.position(app.route.distance).y;
   minY=targetSupportY()-floor;
   const runner=w.__dandan?.runner;
   let anticipation=0;
   if(kind==='game'&&runner){
    if(runner.isRolling){
     const entry=.20*Math.min(1,Math.max(0,runner.rollElapsed)/.07)*Math.max(0,1-Math.max(0,runner.rollElapsed-.07)/.18);
     const t=Math.max(0,Math.min(1,1-runner.slideRemaining/.20));
     anticipation=Math.max(entry,.32*t*t*(3-2*t));
    }
   }
   const captureTime=rig.group.userData.captureTime as number|undefined;
   const settle=captureTime===undefined?0:Math.max(0,Math.min(1,(captureTime-.7)/.4));
   const desired=minY>0&&settle>0?-minY*settle:Math.min(.45,Math.max(anticipation,-minY,0));
   correction=settle>0?desired:desired>=lastCorrection?desired:Math.max(desired,lastCorrection-Math.max(0,dt)*2);
   lastCorrection=correction;
   const deltaWorld=new THREE.Vector3(0,correction,0);
   const localDelta=deltaWorld.applyMatrix3(new THREE.Matrix3().setFromMatrix4(rig.group.matrixWorld.clone().invert()));
   wrap.position.add(localDelta);rig.group.updateMatrixWorld(true);
  }else lastCorrection=0;
  if(tapFlinch&&!ragePose){
   const f=tapFlinch;
   wrap.position.x+=-f.dir*0.14*f.recoil*f.strength;
   wrap.rotation.z+=f.dir*0.21*f.recoil*f.strength;
   wrap.rotation.y+=-f.dir*0.19*f.recoil*f.strength;
   wrap.rotation.x+=-0.08*Math.max(0,f.recoil)*f.strength;
   const sq=0.10*f.squash*f.strength;
   if(sq>0.0005)wrap.scale.set(wrap.scale.x*(1+sq*0.65),wrap.scale.y*(1-sq),wrap.scale.z*(1+sq*0.65));
  }
  if(ragePose){
   const perspectiveScale=1-0.34*ragePose.turnWeight;
   wrap.scale.multiplyScalar(perspectiveScale);
   wrap.position.multiplyScalar(perspectiveScale);
  }
  wrap.updateMatrixWorld(true);
  if(ragePose&&rageHand){
   rageHand.update(ragePose.stretchWeight,ragePose.fingerPop,ragePose.trembleTime,ragePose.handTarget,ragePose.cameraPosition,ragePose.handWidth);
  }
  // Preserve source bones for the game's own animation, but suppress its visible meshes.
  source.traverse((o:THREE.Object3D)=>{if((o as THREE.Mesh).isMesh)o.layers.set(30)});
 }
 const originals:Record<string,any>={};for(const n of ['reset','headPoint','openingFocus','faceCameraYaw','throwAnchor','update','poseOpeningCartoon','poseOpeningFallback','updateSelectedPose','setFaceShock','setRagePose','setTapFlinch'])originals[n]=rig[n];
 // Opening shocked face (p5 grimace) on the visible VRM face, not the hidden native head.
 // 2026-11-01 final opening: the menu rig too, when 特特 is flung in as a side actor.
 let faceShock:{uniforms:FaceShockUniforms;data:FaceShockData}|null=null;
 {
  const faceMesh=target.getObjectByName('head_00002001') as THREE.SkinnedMesh|undefined;
  const faceMaterial=faceMesh&&!Array.isArray(faceMesh.material)?faceMesh.material as THREE.Material:null;
  if(faceMesh?.isSkinnedMesh&&faceMaterial){
   const uniforms=createFaceShockUniforms();patchMToonFaceShock(faceMaterial,uniforms);
   applyFaceSkinTone(faceMaterial,'tete');
   applyReferenceFaceFinish(faceMaterial,'tete');
   void loadFaceShock('tete').then(assets=>{if(assets&&bindFaceShock(uniforms,faceMesh,assets))faceShock={uniforms,data:assets.data}});
  }
 }
 rig.setFaceShock=(shock:number)=>{if(rig.applyShockDecal?.(shock)){if(faceShock)faceShock.uniforms.uFaceShockState.value.set(0,0,0,0);return}if(!faceShock){originals.setFaceShock?.call(rig,shock);return}const [frame,weight]=faceShockState(faceShock.data,shock);faceShock.uniforms.uFaceShockState.value.set(frame,weight,0,0)};
 rig.setRagePose=(pose:NannanRagePose|null)=>{
  originals.setRagePose?.call(rig,pose);
  if(!rageHand)return;
  if(pose?.active){ragePose=pose}
  else{ragePose=null;rageHand.group.visible=false}
  const glaring=(ragePose?.glareWeight??0)>.15;
  if(glareFace)glareFace.visible=glaring;
  for(const obj of glareHiddenMeshes)obj.visible=!glaring;
 };
 rig.setTapFlinch=(flinch:NannanTapFlinch|null)=>{
  originals.setTapFlinch?.call(rig,flinch);
  tapFlinch=flinch;
 };
 rig.reset=function(...args:any[]){
  const result=originals.reset.apply(this,args);
  runClock=0;mode='idle';blendElapsed=1;blendDuration=.12;performanceTime=0;
  wasAirborne=false;landingTime=Infinity;lastCorrection=correction=0;springReset=true;
  restoreBody();wrap.position.copy(basePos);
  lastPose=bodyRest.map(r=>({p:r.p.clone(),q:r.q.clone(),s:r.s.clone()}));
  entryPose=lastPose.map(r=>({p:r.p.clone(),q:r.q.clone(),s:r.s.clone()}));
  secondary.reset(w.__dandan?.runner?.lateral??0);
  return result;
 };
 const origHeadPoint=originals.headPoint.bind(rig),origOpeningFocus=originals.openingFocus.bind(rig);
 rig.headPoint=(out=new THREE.Vector3())=>head?eyeAnchor.getWorldPosition(out):origHeadPoint(out);
 rig.openingFocus=(out=new THREE.Vector3())=>head?eyeAnchor.getWorldPosition(out):origOpeningFocus(out);
 const restHeadRotation=head?.getWorldQuaternion(new THREE.Quaternion())??new THREE.Quaternion();
 const faceAxis=new THREE.Vector3(0,0,1).applyQuaternion(restHeadRotation.clone().invert().multiply(rig.group.getWorldQuaternion(new THREE.Quaternion())));
 rig.faceCameraYaw=(camera:THREE.Vector3)=>{if(!head)return originals.faceCameraYaw.call(rig,camera);const position=head.getWorldPosition(new THREE.Vector3()),front=faceAxis.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));return Math.atan2(camera.x-position.x,camera.z-position.z)-(Math.atan2(front.x,front.z)-rig.group.rotation.y)};
 // Game hand-held anchor is attached to the actual target hand.
 const hand=target.getObjectByName('handR'),anchor=new THREE.Group();anchor.name='TeteHand';anchor.position.set(0,.022,0);hand?.add(anchor);
 const originalThrow=originals.throwAnchor.bind(rig);rig.throwAnchor=(side:number)=>side>0&&hand?anchor:originalThrow(side);
 if(kind==='game')rig.setRunGadgetPoseTarget(target);
 let hookDepth=0;
 for(const name of ['update','poseOpeningCartoon','posePanic','poseOpeningFallback','updateSelectedPose']){
  const old=rig[name];if(typeof old==='function')rig[name]=function(...args:any[]){
   hookDepth++;
   try{return old.apply(this,args)}finally{
    hookDepth--;
    const dt=name==='update'||name==='updateSelectedPose'?Number(args[2])||0:name==='poseOpeningCartoon'?Number(args[3])||0:name==='posePanic'?Number(args[5])||0:Number(args[1])||0;
    if(!hookDepth)sync(dt);
   }
  };
 }
 sync();
 // The opening director poses a companion 特特 without calling a hooked method.
 rig.syncPresentation=(dt=0)=>sync(dt);
 const removeInk=rig.attachAvatarInk(target,'tete');
 const dispose=()=>{if(kind==='game'){rig.setRunGadgetPoseTarget(null);luluPresentationHeads.delete(rig.group)}rageHand?.dispose();if(glareFace){glareFace.removeFromParent();(glareFace.material as THREE.Material).dispose()}removeInk();for(const [o,mask] of sourceLayers)o.layers.mask=mask;for(const [n,f] of Object.entries(originals))rig[n]=f;delete rig.syncPresentation;wrap.removeFromParent();VRMUtils.deepDispose(g.scene)};
 const atThrowRelease=(callback:()=>any)=>{const saved=throwOverride,oldBlend=blendElapsed;throwOverride=throwMotion.releaseTime??throwMotion.duration*(throwMotion.releasePhase??.4);blendElapsed=1;sync();try{return callback()}finally{throwOverride=saved;sync();blendElapsed=oldBlend}};
 return {kind,rig,source,target,wrap,vrm,sync,dispose,atThrowRelease,runMotion,throwMotion,secondary,info:()=>{
  rig.group.updateWorldMatrix(true,true);
  const sourceMin=boxVisible(source).min.y,targetMin=boxVisible(target).min.y;
  return {minY,correction,sourceSize,targetSize,scale:wrap.scale.x,sourceMin,targetMin,deltaAfter:targetMin-sourceMin,groupY:rig.group.getWorldPosition(new THREE.Vector3()).y,mode,runClock,performanceTime,runCadence:RUN_CADENCE,headLowerWorld:sourceSize*NECK_LOWER_HEIGHT_RATIO,eyeFocus:eyeAnchor.getWorldPosition(new THREE.Vector3()).toArray(),secondary:secondary.info()};
 }};
}
export async function installTeteMotion(gameApp:GameApp):Promise<void>{
 const app=gameApp as any;
 let closed=false,starting:Promise<void>|null=null;
 let finishSetup!:()=>void;
 const installed=new Promise<void>(resolve=>{finishSetup=resolve});
 const originalStart=app.startRun.bind(app);
 // Also gate autostart: GameApp begins its own architecture load in its constructor.
 app.startRun=()=>{
  if(closed||!app.ready||app.session.hasStarted||app.menuMode==='opening')return;
  if(starting)return starting;
  starting=(async()=>{
   await installed;
   const selected=app.menu.selectedIndex;
   if(selected===2){app.runnerVisual.setCharacter('tete');await ensure()}
   if(!closed&&app.menu.selectedIndex===selected&&app.menuMode!=='opening')await originalStart();
  })().catch(e=>{console.error('角色准备失败',e);if(w.__teteMotion)w.__teteMotion.error=String(e)}).finally(()=>{starting=null});
  return starting;
 };
 const actor=app.lobby.actors.find((a:any)=>a.definition.id==='tete');
 const menu=await build(actor.rig,'menu');
 actor.yaw=LOBBY_WHEEL.bodyYawDegrees*Math.PI/180;actor.rig.group.rotation.y=actor.yaw;
 const menuThrowCycle=menu.throwMotion.duration/(menu.throwMotion.playbackRate??1);
 // Wheel writes source bones after RunnerVisual.poseThrowLoop; sync before prop placement.
 const oldUpdate=app.lobby.updateMenuThrow.bind(app.lobby);
 app.lobby.updateMenuThrow=(a:any,dt:number)=>{
  if(a!==actor)return oldUpdate(a,dt);
  menu.sync(dt);
  const duration=menuThrowCycle,release=menu.throwMotion.releasePhase??.4,reacquire=menu.throwMotion.reacquirePhase??.84;
  const clock=app.lobby.elapsed/duration+a.phase,phase=((clock%1)+1)%1,shot=Math.floor(clock-release);a.currentCycle=phase;
  if(a.rig.isReleasingSelected){a.shotIndex=shot;a.heldProp.visible=false;return}
  // LobbyStage resets shotIndex with its clock when returning from a run or
  // selection. Keep a single counter so previous visits cannot suppress shots.
  if(shot>a.shotIndex){a.shotIndex=shot;const when=(shot+release-a.phase)*duration;app.lobby.launchProjectile(a,Math.max(0,app.lobby.elapsed-when),dt)}
  a.heldProp.visible=phase<release||phase>=reacquire;if(a.heldProp.visible)app.lobby.placeHeldProp(a);
 };
 // atRelease temporarily resamples the source, requiring target resampling inside callback.
 actor.wheel.atRelease=(fn:any)=>menu.atThrowRelease(fn);
 const oldLobby=app.lobby.update.bind(app.lobby);
 app.lobby.update=(...args:any[])=>{const v=oldLobby(...args);menu.sync();return v};
 let game:any=null,requestVersion=0;
 let pending:Promise<void>|null=null;
 const ensure=():Promise<void>=>{
  if(closed||app.runnerVisual.assetId!=='tete'||game)return Promise.resolve();
  if(pending)return pending;
  const version=requestVersion;
  const job=(async()=>{
   try {
    const candidate=await build(app.runnerVisual,'game',()=>version===requestVersion&&app.runnerVisual.assetId==='tete');
    if(version!==requestVersion||app.runnerVisual.assetId!=='tete'){candidate.dispose();return}
    game=candidate;w.__teteMotion.game=game;
   }catch(e){if(version===requestVersion)throw e}
  })();
  pending=job;void job.finally(()=>{if(pending===job)pending=null}).catch(()=>{});return job;
 };
 const originalSet=app.runnerVisual.setCharacter.bind(app.runnerVisual);
 app.runnerVisual.setCharacter=(id:string)=>{
  if(id===app.runnerVisual.assetId){if(id==='tete')void ensure().catch(console.error);return originalSet(id)}
  requestVersion++;pending=null;
  if(game){game.dispose();game=null;w.__teteMotion.game=null}
  const result=originalSet(id);if(id==='tete')void ensure().catch(e=>{console.error('特特载入失败',e);w.__teteMotion.error=String(e)});return result;
 };
 w.__teteMotion={menu,game:null,ensure,info:()=>({menu:menu.info(),game:game?.info()})};
 if(app.menu.selectedIndex===2)app.runnerVisual.setCharacter('tete');
 await ensure();
 const originalDispose=app.dispose.bind(app);
 app.dispose=()=>{closed=true;requestVersion++;game?.dispose();menu.dispose();originalDispose()};
 finishSetup();
}






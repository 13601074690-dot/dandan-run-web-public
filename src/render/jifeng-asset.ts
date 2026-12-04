import { AnimationMixer, BackSide, Bone, CanvasTexture, DataTexture, Group, LoopOnce, Matrix4, Mesh, MeshBasicMaterial, MeshToonMaterial, NearestFilter, PlaneGeometry, RGBAFormat, SkinnedMesh, UnsignedByteType, Vector2, Vector3, Quaternion, type Material, type AnimationAction, type PerspectiveCamera } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { applyCurvedWorld, curveUniforms } from './curved-world';
import { JIFENG_SCALE, JIFENG_INK } from '../config/jifeng';
import { JifengOpeningFace } from './jifeng-opening-face';
export interface JifengMotion {
    fps: number;
    roots: Record<string, number[][]>;
}
let asset: GLTF;
let motion: JifengMotion;
let leapMotion: JifengMotion;
export async function preloadJifeng(): Promise<void> {
    const [baseAsset, motionData, smallRun, gallop, leap, leapData] = await Promise.all([new GLTFLoader().loadAsync('/assets/pursuer/jifeng.glb'), fetch('/assets/pursuer/motion.json').then(r => { if (!r.ok)
            throw Error('疾风动作数据加载失败'); return r.json(); }), new GLTFLoader().loadAsync('/assets/pursuer/jifeng-run-polished.glb'), new GLTFLoader().loadAsync('/assets/pursuer/jifeng-gallop-v2.glb'), new GLTFLoader().loadAsync('/assets/pursuer/jifeng-leap-v2.glb'), fetch('/assets/pursuer/leap-v2-motion.json').then(r => { if (!r.ok) throw Error('疾风跳跃轨迹加载失败'); return r.json(); })]);
    asset = baseAsset;
    motion = motionData;
    leapMotion = leapData;
    if (!leap.animations[0]) throw Error('疾风门前跳跃动作加载失败');
    asset.animations.push(leap.animations[0].clone());
    const runClip = gallop.animations[0];
    if (!runClip || !smallRun.animations[0]) throw Error('疾风奔跑动作加载失败');
    const previousRun = asset.animations.find(clip => clip.name === 'AN_Jifeng_Run');
    asset.animations = asset.animations.filter(clip => clip !== previousRun);
    if (previousRun) {
        const comparison = previousRun.clone();
        comparison.name = 'AN_Jifeng_RunPrevious';
        asset.animations.push(comparison);
    }
    const replacement = runClip.clone();
    replacement.name = 'AN_Jifeng_Run';
    asset.animations.push(replacement);
    const trot = smallRun.animations[0].clone();
    trot.name = 'AN_Jifeng_RunTrot';
    asset.animations.push(trot);
}
/** glTF allows JOINTS_1/2. Three's stock material reads only the first four. */
function twelveWeights(material: Material, ink = false): void {
    applyCurvedWorld(material);
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        base.call(material, shader, renderer);
        shader.vertexShader = 'attribute vec4 joints_1; attribute vec4 weights_1; attribute vec4 joints_2; attribute vec4 weights_2;\n' + shader.vertexShader;
        const extras = [1, 2].flatMap(n => ['x', 'y', 'z', 'w'].map(c => ({ n, c, id: `extraBone${n}${c}` })));
        shader.vertexShader = shader.vertexShader.replace('#include <skinbase_vertex>', '#include <skinbase_vertex>\n' + extras.map(({ n, c, id }) => `mat4 ${id}=getBoneMatrix(joints_${n}.${c});`).join('\n'));
        shader.vertexShader = shader.vertexShader.replace('#include <skinnormal_vertex>', `#ifdef USE_SKINNING
   mat4 skinMatrix=skinWeight.x*boneMatX+skinWeight.y*boneMatY+skinWeight.z*boneMatZ+skinWeight.w*boneMatW;
   ${extras.map(({ n, c, id }) => `skinMatrix+=weights_${n}.${c}*${id};`).join('\n')}
   skinMatrix=bindMatrixInverse*skinMatrix*bindMatrix;
   objectNormal=vec4(skinMatrix*vec4(objectNormal,0.0)).xyz;
   #ifdef USE_TANGENT
    objectTangent=vec4(skinMatrix*vec4(objectTangent,0.0)).xyz;
   #endif
  #endif`);
        shader.vertexShader = shader.vertexShader.replace('#include <skinning_vertex>', `#ifdef USE_SKINNING
   vec4 skinVertex=bindMatrix*vec4(transformed,1.0);
   vec4 skinned=boneMatX*skinVertex*skinWeight.x+boneMatY*skinVertex*skinWeight.y+boneMatZ*skinVertex*skinWeight.z+boneMatW*skinVertex*skinWeight.w;
   ${extras.map(({ n, c, id }) => `skinned+=${id}*skinVertex*weights_${n}.${c};`).join('\n')}
   transformed=(bindMatrixInverse*skinned).xyz;
  #endif
  ${ink ? `transformed+=normalize(objectNormal)*${JIFENG_INK.width.toFixed(8)};` : ''}`);
        if (ink) {
            shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', `
                float inkBias=0.003+${JIFENG_INK.width.toFixed(8)}*3.1*length(modelMatrix[1].xyz);
                vec4 inkDepth=projectionMatrix*vec4(mvPosition.xyz-vec3(0.0,0.0,inkBias),1.0);
                gl_Position.z=inkDepth.z*gl_Position.w/inkDepth.w;
                #include <logdepthbuf_vertex>
            `);
        }
    };
    material.customProgramCacheKey = () => `jifeng-toon-skin12-${ink ? 'ink' : 'surface'}-v2`;
}
export class JifengAsset {
    readonly group = new Group();
    readonly model: Group;
    readonly mixer: AnimationMixer;
    private readonly openingFace: JifengOpeningFace | undefined;
    private readonly actions = new Map<string, AnimationAction>();
    private current = '';
    private clock = 0;
    private readonly bones: Bone[] = [];
    private restPose: { p: Vector3; q: Quaternion; s: Vector3 }[] = [];
    private readonly samples = new Map<string, { bone: Bone; property: string; at: (time: number) => ArrayLike<number> }[]>();
    private entry: {
        p: Vector3;
        q: Quaternion;
    }[] = [];
    private readonly contactShadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
    constructor() {
        if (!asset)
            throw Error('疾风资源尚未预载');
        this.model = clone(asset.scene) as Group;
        this.group.name = '疾风';
        this.group.scale.setScalar(JIFENG_SCALE);
        this.group.add(this.model);
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d')!, gradient = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
        gradient.addColorStop(0, 'rgba(0,0,0,.32)');
        gradient.addColorStop(.55, 'rgba(0,0,0,.15)');
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);
        const shadowMaterial = new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, color: 0x322b26, toneMapped: false });
        applyCurvedWorld(shadowMaterial);
        this.contactShadow = new Mesh(new PlaneGeometry(2.2, 2.1), shadowMaterial);
        this.contactShadow.name = 'jifeng-contact-shadow';
        this.contactShadow.rotation.x = -Math.PI / 2;
        this.contactShadow.position.y = .009;
        this.contactShadow.renderOrder = -2;
        this.group.add(this.contactShadow);
        const bands = new DataTexture(new Uint8Array([52, 52, 52, 255, 142, 142, 142, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 4, 1, RGBAFormat, UnsignedByteType);
        bands.minFilter = NearestFilter;
        bands.magFilter = NearestFilter;
        bands.needsUpdate = true;
        const meshes: SkinnedMesh[] = [];
        this.model.traverse(o => { if (o instanceof SkinnedMesh)
            meshes.push(o); if (o instanceof Bone)
            this.bones.push(o); });
        let openingFace: JifengOpeningFace | undefined;
        for (const mesh of meshes) {
            const g = mesh.geometry.clone();
            mesh.geometry = g;
            const sw = g.getAttribute('skinWeight'), a = g.getAttribute('weights_1'), b = g.getAttribute('weights_2');
            if (!a || !b)
                throw Error('疾风缺少完整的12权重数据');
            // Undo GLTFLoader.normalizeSkinWeights(), which normalises just WEIGHTS_0.
            for (let i = 0; i < sw.count; i++) {
                const remainder = Math.max(0, 1 - a.getX(i) - a.getY(i) - a.getZ(i) - a.getW(i) - b.getX(i) - b.getY(i) - b.getZ(i) - b.getW(i));
                sw.setXYZW(i, sw.getX(i) * remainder, sw.getY(i) * remainder, sw.getZ(i) * remainder, sw.getW(i) * remainder);
            }
            sw.needsUpdate = true;
            const src = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshToonMaterial;
            const mat = new MeshToonMaterial({ name: '疾风 · Rodin卡通预览适配', map: src.map, normalMap: src.normalMap, normalScale: new Vector2(.8, .8), gradientMap: bands, color: 0xffffff });
            twelveWeights(mat);
            mesh.material = mat;
            mesh.frustumCulled = false;
            const ink = new MeshBasicMaterial({ name: '疾风描边', color: JIFENG_INK.color, side: BackSide, fog: false, toneMapped: false });
            twelveWeights(ink, true);
            const hull = new SkinnedMesh(g, ink);
            hull.name = '疾风描边';
            hull.bindMode = mesh.bindMode;
            hull.bind(mesh.skeleton, mesh.bindMatrix);
            hull.bindMatrixInverse.copy(mesh.bindMatrixInverse);
            hull.position.copy(mesh.position);
            hull.quaternion.copy(mesh.quaternion);
            hull.scale.copy(mesh.scale);
            hull.frustumCulled = false;
            hull.renderOrder = -1;
            mesh.parent!.add(hull);
            if (mesh.name === "SM_Jifeng_LOD0") openingFace = JifengOpeningFace.create(mesh, hull, bands);
        }
        this.openingFace = openingFace;
        this.mixer = new AnimationMixer(this.model);
        this.restPose = this.bones.map(b => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
        for (const clip of asset.animations) {
            const key = clip.name.replace('AN_Jifeng_', '').toLowerCase();
            this.actions.set(key, this.mixer.clipAction(clip));
            this.samples.set(key, clip.tracks.map(track => {
                const dot = track.name.lastIndexOf('.');
                const bone = this.model.getObjectByName(track.name.slice(0, dot)) as Bone;
                if (!bone) throw Error(`疾风动作目标缺失 ${track.name}`);
                const interpolant = (track as unknown as { createInterpolant(): { evaluate(time: number): ArrayLike<number> } }).createInterpolant();
                return { bone, property: track.name.slice(dot + 1), at: time => interpolant.evaluate(time) };
            }));
        }
        for (const key of ['run', 'leap', 'pounce', 'bite', 'idle'])
            if (!this.actions.has(key))
                throw Error(`疾风缺少动作 ${key}`);
        this.sample('idle', 0);
    }
    sample(name: string, time: number, blend = 1): void {
        const action = this.actions.get(name)!;
        if (this.current !== name) {
            this.entry = this.bones.map(b => ({ p: b.position.clone(), q: b.quaternion.clone() }));
            this.current = name;
        }
        const sampleTime = Math.max(0, Math.min(action.getClip().duration - .00001, time));
        // Manual contact IK must never become the input pose of the next frame.
        // Evaluate the original Three.js track interpolants from the bind pose;
        // a paused mixer's property cache may otherwise retain last frame's IK.
        this.bones.forEach((bone, i) => { const rest = this.restPose[i]; bone.position.copy(rest.p); bone.quaternion.copy(rest.q); bone.scale.copy(rest.s); });
        for (const track of this.samples.get(name)!) {
            const value = track.at(sampleTime);
            if (track.property === 'quaternion') track.bone.quaternion.fromArray(value);
            else if (track.property === 'position') track.bone.position.fromArray(value);
            else if (track.property === 'scale') track.bone.scale.fromArray(value);
        }
        if (blend < 1) {
            const t = Math.max(0, blend), ease = t * t * (3 - 2 * t);
            this.bones.forEach((b, i) => { b.position.lerp(this.entry[i].p, 1 - ease); b.quaternion.slerp(this.entry[i].q, 1 - ease); });
        }
        this.model.updateMatrixWorld(true);
    }
    setOpeningHappy(active: boolean): void { this.openingFace?.setActive(active); }
    run(dt: number, speed: number): void { this.setOpeningHappy(false); this.clock += dt * Math.max(.8, Math.min(1.8, speed / 10)); this.sample('run', this.clock % this.duration('run')); }
    duration(name: string): number { return this.actions.get(name)!.getClip().duration; }
    rootHeight(name: string, time: number): number { const data = name === 'leapv2' ? leapMotion : motion; const roots = data.roots[name]; if (!roots)
        return 0; const at = Math.min(roots.length - 1, Math.max(0, time * data.fps)), i = Math.floor(at); return (roots[i][2] + ((roots[Math.min(i + 1, roots.length - 1)][2]) - roots[i][2]) * (at - i)) * JIFENG_SCALE; }
    reset(): void { this.setOpeningHappy(false); this.clock = 0; this.current = ''; this.sample('run', 0); }
    mouthWorld(): Vector3 { this.group.updateWorldMatrix(true, true); return this.model.getObjectByName('Head')!.localToWorld(new Vector3(-.02359018, .34492692, -.17401338)); }
    pinPaws(goals:readonly Vector3[],normals:readonly Vector3[],blend:number):number[] {
        return this.pinLimbs(goals,normals,blend,false);
    }
    pinHindPaws(goals:readonly Vector3[],normals:readonly Vector3[],blend:number):number[] {
        return this.pinLimbs(goals,normals,blend,true);
    }
    private pinLimbs(goals:readonly Vector3[],normals:readonly Vector3[],blend:number,hind:boolean):number[] {
        this.group.updateWorldMatrix(true,true);
        const errors:number[]=[];
        for(const [index,side] of ['Left','Right'].entries()){
            const upper=this.model.getObjectByName(side+(hind?'UpLeg':'Arm'))!,lower=this.model.getObjectByName(side+(hind?'Leg':'ForeArm'))!,foot=this.model.getObjectByName(side+(hind?'HindFoot':'FrontFoot'))!;
            const a=upper.getWorldPosition(new Vector3()),b=lower.getWorldPosition(new Vector3()),c=foot.getWorldPosition(new Vector3());
            const footRotation=foot.getWorldQuaternion(new Quaternion());
            const goal=goals[index];if(!goal){errors.push(Infinity);continue;}
            const target=c.clone().lerp(goal,blend),l1=a.distanceTo(b),l2=b.distanceTo(c),delta=target.clone().sub(a);
            const distance=Math.min(l1+l2-.0001,Math.max(Math.abs(l1-l2)+.0001,delta.length())),axis=delta.normalize();
            const pole=b.clone().sub(a);pole.addScaledVector(axis,-pole.dot(axis));if(pole.lengthSq()<1e-8)pole.set(index===0?1:-1,0,0);pole.normalize();
            const along=(l1*l1-l2*l2+distance*distance)/(2*distance);
            const knee=a.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
            const end=a.clone().addScaledVector(axis,distance);
            const rotate=(bone:typeof upper,from:Vector3,to:Vector3)=>{
                const swing=new Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
                const world=bone.getWorldQuaternion(new Quaternion()),parent=bone.parent!.getWorldQuaternion(new Quaternion());
                bone.quaternion.copy(parent.invert().multiply(swing.multiply(world)));bone.updateWorldMatrix(false,true);
            };
            rotate(upper,b.clone().sub(a),knee.clone().sub(a));
            rotate(lower,foot.getWorldPosition(new Vector3()).sub(lower.getWorldPosition(new Vector3())),end.clone().sub(knee));
            // Preserve the Pounce template's authored paw orientation. Rotating
            // world-UP to a normal on top of an already pitched root would
            // rotate it twice and invalidate the measured plush-pad radius.
            foot.quaternion.copy(foot.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(footRotation));foot.updateWorldMatrix(false,true);
            errors.push(foot.getWorldPosition(new Vector3()).distanceTo(goal));
        }
        return errors;
    }
    groundHeight(): number {
        this.group.updateWorldMatrix(true,true);this.group.updateMatrixWorld(true);let low=Infinity;
        this.model.traverse(o=>{
            if(!(o instanceof SkinnedMesh)||o.name==='疾风描边')return;
            o.skeleton.update();const g=o.geometry,p=g.getAttribute('position'),mat=new Matrix4(),v=new Vector3(),sum=new Vector3();
            const js=[g.getAttribute('skinIndex'),g.getAttribute('joints_1'),g.getAttribute('joints_2')];
            const ws=[g.getAttribute('skinWeight'),g.getAttribute('weights_1'),g.getAttribute('weights_2')];
            for(let i=0;i<p.count;i+=3){
                if(p.getY(i)>.25)continue;
                v.fromBufferAttribute(p,i).applyMatrix4(o.bindMatrix);sum.set(0,0,0);
                for(let set=0;set<3;set++)for(let component=0;component<4;component++){
                    const index=js[set].getComponent(i,component),weight=ws[set].getComponent(i,component);
                    if(!weight)continue;mat.fromArray(o.skeleton.boneMatrices!,index*16);sum.addScaledVector(v.clone().applyMatrix4(mat),weight);
                }
                sum.applyMatrix4(o.bindMatrixInverse).applyMatrix4(o.matrixWorld);low=Math.min(low,sum.y);
            }
        });return low;
    }
    /** Review-only CPU measurement of the same twelve-influence pose rendered by the shader. */
    projectedBounds(camera: PerspectiveCamera): Record<string, number> {
        this.group.updateWorldMatrix(true, true);
        this.group.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const bind = new Vector3(), transformed = new Vector3(), weighted = new Vector3(), matrix = new Matrix4();
        const { origin, forward, start, curvature } = curveUniforms;
        this.model.traverse(mesh => {
            if (!(mesh instanceof SkinnedMesh) || mesh.name === '疾风描边') return;
            mesh.skeleton.update();
            const geometry = mesh.geometry, positions = geometry.getAttribute('position');
            const joints = [geometry.getAttribute('skinIndex'), geometry.getAttribute('joints_1'), geometry.getAttribute('joints_2')];
            const weights = [geometry.getAttribute('skinWeight'), geometry.getAttribute('weights_1'), geometry.getAttribute('weights_2')];
            for (let i = 0; i < positions.count; i++) {
                bind.fromBufferAttribute(positions, i).applyMatrix4(mesh.bindMatrix);
                transformed.set(0, 0, 0);
                for (let set = 0; set < 3; set++) for (let component = 0; component < 4; component++) {
                    const weight = weights[set].getComponent(i, component);
                    if (!weight) continue;
                    matrix.fromArray(mesh.skeleton.boneMatrices!, joints[set].getComponent(i, component) * 16);
                    transformed.addScaledVector(weighted.copy(bind).applyMatrix4(matrix), weight);
                }
                transformed.applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld);
                const ahead = transformed.clone().sub(origin.value).dot(forward.value);
                const bend = Math.max(0, ahead - start.value);
                transformed.y -= bend * bend * curvature.value;
                transformed.project(camera);
                minX = Math.min(minX, transformed.x); maxX = Math.max(maxX, transformed.x);
                minY = Math.min(minY, transformed.y); maxY = Math.max(maxY, transformed.y);
            }
        });
        const portion = Math.max(0, Math.min(1, (Math.min(1, maxY) - Math.max(-1, minY)) / Math.max(.0001, maxY - minY)));
        return Object.fromEntries(Object.entries({ minX, maxX, minY, maxY, visibleHeight: portion }).map(([key, value]) => [key, +value.toFixed(4)]));
    }
    setAirHeight(height: number): void { this.contactShadow.rotation.set(-Math.PI / 2, 0, 0); this.contactShadow.position.set(0, .009 - height / JIFENG_SCALE, 0); this.contactShadow.material.opacity = Math.max(.12, 1 - height * .55); this.contactShadow.scale.setScalar(1 + height * .12); }
    syncGroundShadow(floor: number): void {
        this.group.updateWorldMatrix(true, true);
        const anchor=this.group.getWorldPosition(new Vector3());anchor.y=floor+.009;
        this.contactShadow.position.copy(this.group.worldToLocal(anchor));
        this.contactShadow.quaternion.copy(this.group.getWorldQuaternion(new Quaternion()).invert()
            .multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.PI/2)));
        this.contactShadow.material.opacity=1;this.contactShadow.scale.setScalar(1);
    }
    dispose(): void { this.openingFace?.dispose(); this.contactShadow.geometry.dispose(); this.contactShadow.material.map?.dispose(); this.contactShadow.material.dispose(); this.mixer.stopAllAction(); this.model.traverse(o => { if (o instanceof SkinnedMesh) {
        if (o.name !== '疾风描边')
            o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    } }); this.group.removeFromParent(); }
}

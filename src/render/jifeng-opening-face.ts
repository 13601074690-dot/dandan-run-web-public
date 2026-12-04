import {
    BufferAttribute, BufferGeometry, Mesh, MeshToonMaterial, SkinnedMesh,
    type Bone, type Group, type MeshStandardMaterial, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyCurvedWorld } from './curved-world';

let faceAsset: Group | undefined;
const FACE_NODE = 'SM_Jifeng_OpeningHappyFace';

export async function preloadJifengOpeningFace(): Promise<void> {
    const { scene } = await new GLTFLoader().loadAsync(
        new URL('./assets/pursuer/jifeng-opening-happy.glb', location.href).href,
    );
    faceAsset = scene;
}

function withoutOriginalFace(geometry: BufferGeometry, metadata: Record<string, unknown>): BufferGeometry {
    const index = geometry.getIndex();
    const cut = metadata.faceCut;
    if (!index || index.count !== metadata.sourceIndexCount
        || geometry.getAttribute('position').count !== metadata.sourceVertexCount
        || !Array.isArray(cut) || cut.length === 0 || cut.length % 2 !== 0) {
        throw new Error('疾风开场表情与当前原脸网格不匹配');
    }
    const kept = new Uint32Array(index.count);
    let src = 0;
    let dst = 0;
    for (let i = 0; i < cut.length; i += 2) {
        const from = cut[i] * 3;
        const to = from + cut[i + 1] * 3;
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < src || to <= from || to > index.count) {
            throw new Error('疾风开场表情的脸部索引范围无效');
        }
        while (src < from) kept[dst++] = index.getX(src++);
        src = to;
    }
    while (src < index.count) kept[dst++] = index.getX(src++);

    const variant = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) variant.setAttribute(name, attribute);
    variant.setIndex(new BufferAttribute(kept.slice(0, dst), 1));
    return variant;
}

/** A face-only alternative in the original mesh's bind coordinates. */
export class JifengOpeningFace {
    private readonly head: Bone;
    private readonly face: Group;
    private readonly original: BufferGeometry;
    private readonly opening: BufferGeometry;
    private active = false;

    static create(body: SkinnedMesh, outline: SkinnedMesh, gradientMap: Texture): JifengOpeningFace | undefined {
        return faceAsset ? new JifengOpeningFace(faceAsset, body, outline, gradientMap) : undefined;
    }

    private constructor(
        source: Group, private readonly body: SkinnedMesh, private readonly outline: SkinnedMesh, gradientMap: Texture,
    ) {
        const faceNode = source.getObjectByName(FACE_NODE);
        const joint = body.skeleton.bones.findIndex(bone => bone.name === 'Head');
        if (!(faceNode instanceof Mesh) || joint < 0) throw new Error('疾风开场表情缺少面部或头部骨骼');

        this.head = body.skeleton.bones[joint];
        this.original = body.geometry;
        this.opening = withoutOriginalFace(this.original, faceNode.userData);
        this.face = source.clone(true);
        this.face.name = 'JifengOpeningHappyFace';
        this.face.matrix.multiplyMatrices(body.skeleton.boneInverses[joint], body.bindMatrix);
        this.face.matrixAutoUpdate = false;
        this.face.traverse(object => {
            if (!(object instanceof Mesh)) return;
            const authored = object.material as MeshStandardMaterial;
            const material = new MeshToonMaterial({
                name: authored.name,
                map: authored.map,
                normalMap: authored.normalMap,
                gradientMap,
                vertexColors: object.geometry.hasAttribute('color'),
            });
            applyCurvedWorld(material);
            object.material = material;
            object.frustumCulled = false;
        });
    }

    setActive(active: boolean): void {
        if (active === this.active) return;
        this.active = active;
        this.body.geometry = this.outline.geometry = active ? this.opening : this.original;
        if (active) this.head.add(this.face);
        else this.face.removeFromParent();
    }

    dispose(): void {
        this.setActive(false);
        this.opening.dispose();
        this.face.traverse(object => {
            if (object instanceof Mesh) (object.material as MeshToonMaterial).dispose();
        });
    }
}


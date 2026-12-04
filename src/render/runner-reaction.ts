import { Quaternion, Vector3, type Object3D } from 'three';
type Clip = {
    fps: number;
    duration: number;
    tracks: Record<string, {
        p: number[];
        q: number[];
    }>;
};
let data: Record<string, Record<string, Clip>>;
export async function preloadRunnerReactions(): Promise<void> { const response = await fetch('/assets/pursuer/reactions.json'); if (!response.ok)
    throw Error('受击动作数据加载失败'); data = await response.json(); }
const p = new Vector3(), q = new Quaternion(), endQ = new Quaternion();
/** Sampled source poses overlay the existing native driver, including VRM retargeting. */
export function applyRunnerReaction(root: Object3D, id: string, kind: 'stumble' | 'fall', time: number): void {
    const clip = data[id]?.[kind];
    if (!clip)
        return;
    const duration = kind === 'stumble' ? .88 : 1.15;
    const progress = Math.min(1, Math.max(0, time / duration));
    const blend = Math.min(1, time / .09) * (kind === 'stumble' ? Math.min(1, (duration - time) / .20) : 1);
    if (blend <= 0)
        return;
    const at = progress * clip.duration * clip.fps, a = Math.floor(at), b = Math.min(a + 1, Math.round(clip.duration * clip.fps)), f = at - a;
    for (const [name, track] of Object.entries(clip.tracks)) {
        const bone = root.getObjectByName(name);
        if (!bone)
            continue;
        p.fromArray(track.p, a * 3).lerp(new Vector3().fromArray(track.p, b * 3), f);
        q.fromArray(track.q, a * 4);
        endQ.fromArray(track.q, b * 4);
        q.slerp(endQ, f);
        bone.position.lerp(p, blend);
        bone.quaternion.slerp(q, blend);
    }
    root.updateMatrixWorld(true);
}

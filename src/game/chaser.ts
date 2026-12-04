import { Box3, CubicBezierCurve3, Group, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { JifengAsset } from '../render/jifeng-asset';
import { placeOnRoute, toThree } from '../render/coords';
import type { RouteWorld } from './route';
import { JIFENG_SCALE, JIFENG_FRAMING, JIFENG_PURSUIT_VIEW } from '../config/jifeng';
import { CAPTURE_TIMING, captureProgress } from './capture-timeline';
import { JIFENG_OPENING } from '../config/jifeng-opening';
import captureContacts from '../config/capture-contact.json';
import { CHASE } from '../config/chase-rules';

const openingPath = new CubicBezierCurve3(...JIFENG_OPENING.path.map(([x, z]) => new Vector3(x, JIFENG_OPENING.floor, z)) as [Vector3, Vector3, Vector3, Vector3]);
const openingFlight = new CubicBezierCurve3(
    openingPath.v3.clone(),
    ...JIFENG_OPENING.leapControls.map(([x, z]) => new Vector3(x, JIFENG_OPENING.floor, z)) as [Vector3, Vector3],
    new Vector3(JIFENG_OPENING.landing[0], JIFENG_OPENING.floor, JIFENG_OPENING.landing[1]),
);
const openingExit = new CubicBezierCurve3(...JIFENG_OPENING.exit.map(([x, z]) => new Vector3(x, JIFENG_OPENING.floor, z)) as [Vector3, Vector3, Vector3, Vector3]);
const openingExitLength = openingExit.getLength();
/**
 * Flight progress (curve parameter) at leapv2 clip time p: a little travel
 * through the crouch (the run-up's momentum), then linear from lift-off to
 * the touch-down.
 */
function openingFlightFraction(p: number): number {
    const { liftOff, touchdown, crouchTravel } = JIFENG_OPENING;
    if (p <= liftOff) return crouchTravel * Math.max(0, p) / liftOff;
    return Math.min(1, crouchTravel + (1 - crouchTravel) * (p - liftOff) / (touchdown - liftOff));
}
/** Rigged 疾风. The historical class name keeps the existing opening host API. */
export class CubeChaser {
    readonly group = new Group();
    distance = 0;
    private _actor: JifengAsset | null = null;
    gap = 4.5;
    captureTime = -1;
    captureHoldPose = .52;
    captureReleased = false;
    captureEndAt = Infinity;
    private lateral = 0;
    private revealSeconds = 0;
    private spikeRecoilAge = Infinity;
    private readonly spikeRecoilRotation = new Quaternion();
    private readonly spikeRecoilAxis = new Vector3(1, 0, 0);
    private captureGap = 0;
    private captureLane = 0;
    private captureStartLane = 0;
    private captureOffset = new Vector3();
    private alignmentLocked = false;
    constructor() {
        this.group.name = '疾风 · 追击者';
        this.group.visible = false;
    }
    get loaded(): boolean {
        return this._actor !== null;
    }
    get actor(): JifengAsset {
        if (!this._actor) {
            this._actor = new JifengAsset();
            this.group.add(this._actor.group);
        }
        return this._actor;
    }
    ensureLoaded(): void {
        void this.actor;
    }
    reset(route: RouteWorld): void {
        this.distance = -route.openingLength - 26;
        this.gap = 4.5;
        this.captureTime = -1;
        this.captureReleased = false;
        this.captureEndAt = Infinity;
        this.lateral = 0;
        this.revealSeconds = 0;
        this.spikeRecoilAge = Infinity;
        this.captureOffset.set(0, 0, 0);
        this.alignmentLocked = false;
        if (this._actor) {
            this._actor.group.position.set(0, 0, 0);
            this._actor.reset();
            this._actor.setAirHeight(0);
        }
        this.group.visible = false;
    }
    hide(): void {
        this._actor?.setOpeningHappy(false);
        this.group.visible = false;
    }
    /**
     * @param playerDistance current route distance of the runner
     * @param gap metres of trail to hold
     * @param snap native gameplay behaviour (`chaserDistance = d - gap`)
     */
    update(route: RouteWorld, playerDistance: number, gap: number, speed: number, dt: number, snap: boolean): void {
        const target = playerDistance - gap;
        if (snap) {
            this.distance = target;
        }
        else {
            const step = Math.max(0, speed) * 1.15 * Math.max(0, dt);
            const moved = this.distance + Math.sign(target - this.distance) * Math.min(Math.abs(target - this.distance), step);
            this.distance = Math.min(playerDistance - 4, Math.max(this.distance, moved));
        }
        this.place(route);
        this.actor.group.position.y = 0;
        this.actor.run(dt, speed);
        this.actor.setAirHeight(0);
    }
    private place(route: RouteWorld): void {
        placeOnRoute(this.group, route, 0, this.distance);
    }
    get captureDone(): boolean { return this.captureTime >= this.captureEndAt; }
    /**
     * Shot 1 on its scene clock τ (the director slows it down for the intro
     * hold and freezes it in the air): waits out of every lens → run-up along
     * the south wall → leapv2 out towards H4 (the shot freezes before the
     * touch-down; the run-out is only reached when seeking past the shot).
     */
    openingLeap(time: number): void {
        const t = Math.max(0, time);
        const { runFrom, runUp, liftOff, touchdown } = JIFENG_OPENING;
        this.actor.setOpeningHappy(t >= runUp + liftOff && t < runUp + touchdown);
        this.group.visible = true;
        if (t < runUp) {
            const fraction = Math.max(0, t - runFrom) / (runUp - runFrom);
            this.group.position.copy(openingPath.getPointAt(fraction));
            const tangent = openingPath.getTangentAt(fraction);
            this.group.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
            this.actor.sample('run', Math.max(0, t - runFrom) % this.actor.duration('run'));
            this.actor.group.position.y = 0;
        } else if (t < runUp + touchdown) {
            const poseTime = t - runUp;
            const fraction = openingFlightFraction(poseTime);
            this.group.position.copy(openingFlight.getPoint(fraction));
            const tangent = openingFlight.getTangent(fraction);
            this.group.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
            this.actor.sample('leapv2', poseTime, Math.min(1, poseTime / .05));
            this.actor.group.position.y = Math.max(0, this.actor.rootHeight('leapv2', poseTime)) * JIFENG_OPENING.jumpHeightGain;
        } else {
            const run = t - runUp - touchdown;
            const u = Math.min(1, run * JIFENG_OPENING.exitSpeed / openingExitLength);
            this.group.position.copy(openingExit.getPointAt(u));
            const tangent = openingExit.getTangentAt(Math.min(.999, u));
            this.group.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
            // The clip's own landing frames, then straight into the run cycle.
            const settle = touchdown + Math.min(run, .08);
            if (run < .08) this.actor.sample('leapv2', settle);
            else this.actor.sample('run', (run - .08) % this.actor.duration('run'), Math.min(1, (run - .08) / .08));
            this.actor.group.position.y = 0;
        }
        this.actor.setAirHeight(this.actor.group.position.y);
    }
    /** Shot-1 root (feet + leap height) at scene time τ, without posing: the lens aims at it ahead of time. */
    openingRoot(time: number, out: Vector3): Vector3 {
        const t = Math.max(0, time);
        const { runFrom, runUp, touchdown } = JIFENG_OPENING;
        if (t < runUp) return out.copy(openingPath.getPointAt(Math.max(0, t - runFrom) / (runUp - runFrom)));
        const poseTime = Math.min(touchdown, t - runUp);
        out.copy(openingFlight.getPoint(openingFlightFraction(poseTime)));
        out.y += Math.max(0, this.actor.rootHeight('leapv2', poseTime)) * JIFENG_OPENING.jumpHeightGain;
        return out;
    }
    /**
     * 2026-11-13 距离追赶：`actualGap` 是真实追击距离。远处只放在真实位置（不渲染，电刺从那里飞出）；
     * 进入 `CHASE.revealGap` 后从画面下缘升进来，越近越贴近“逼近”取景，真实距离到 0 时正好贴到身后。
     * @param chaserSpeed 疾风本帧的真实速度（被冻住 / 困住时为 0，奔跑循环停下）。
     */
    chase(route: RouteWorld, lateral: number, actualGap: number, chaserSpeed: number, dt: number, camera: PerspectiveCamera): void {
        const threatened = actualGap < CHASE.revealGap;
        if (!threatened) {
            this.revealSeconds = Math.max(0, this.revealSeconds - dt);
            if (this.revealSeconds <= 0) {
                this.group.visible = false;
                this.gap = actualGap;
                this.distance = route.distance - actualGap;
                placeOnRoute(this.group, route, this.lateral, this.distance);
                return;
            }
        }
        else this.revealSeconds = .65;
        this.group.visible = true;
        // Take the inside pursuit line so the large hood stays inside a portrait lens.
        this.lateral += (lateral * .72 - this.lateral) * (1 - Math.exp(-dt * 9));
        camera.updateMatrixWorld(true);
        const top = new Vector3(), bottom = new Vector3();
        const solve = (wanted: number): number => {
            let lo = 1.4, hi = 7.5;
            for (let i = 0; i < 14; i++) {
                const mid = (lo + hi) * .5;
                top.copy(toThree(route.position(route.distance - mid))).add(new Vector3(0, JIFENG_FRAMING.height * JIFENG_SCALE, 0)).project(camera);
                bottom.copy(toThree(route.position(route.distance - mid - JIFENG_FRAMING.rearReach * JIFENG_SCALE))).project(camera);
                const visible = (top.y + 1) / Math.max(.001, top.y - bottom.y);
                if (visible > wanted) lo = mid; else hi = mid;
            }
            return (lo + hi) * .5;
        };
        // 真实距离 22 m：刚好在画面下缘外；越近越往上升，0.9 m 时是原“逼近”取景（整只露出、贴在身后）。
        const near = solve(JIFENG_PURSUIT_VIEW.threatened), far = solve(JIFENG_PURSUIT_VIEW.hidden);
        const closeness = threatened ? 1 - Math.min(1, Math.max(0, (actualGap - CHASE.captureGap) / (CHASE.revealGap - CHASE.captureGap))) : 0;
        const eased = 1 - (1 - closeness) ** 1.6;
        const target = far + (near - far) * eased;
        if (this.gap > target + 12) this.gap = target + 12;
        this.gap += (target - this.gap) * (1 - Math.exp(-dt * (threatened ? 3.3 : 1.3)));
        this.distance = route.distance - this.gap;
        placeOnRoute(this.group, route, this.lateral, this.distance);
        this.actor.group.position.y = 0;
        this.actor.setAirHeight(0);
        if (chaserSpeed > .2) this.actor.run(dt, chaserSpeed);
        if (this.spikeRecoilAge < .28) {
            const t = this.spikeRecoilAge / .28;
            const head = this.actor.model.getObjectByName('Head');
            const recoil = .27 * Math.sin(t * Math.PI * 2.4) * (1 - t) ** 1.5;
            head?.quaternion.multiply(this.spikeRecoilRotation.setFromAxisAngle(this.spikeRecoilAxis, recoil));
            this.spikeRecoilAge += dt;
        }
    }
    recoilFromSpike(): void { this.spikeRecoilAge = 0; }
    beginCapture(lateral: number, characterId = 'nannan'): void {
        if (this.captureTime >= 0)
            return;
        this.captureTime = 0;
        this.captureHoldPose = (captureContacts as Record<string, { pose: number }>)[characterId]?.pose ?? .52;
        this.captureGap = this.gap;
        this.captureLane = lateral;
        this.captureStartLane = this.lateral;
    }
    capture(route: RouteWorld, dt: number): void {
        this.captureTime += Math.max(0, dt);
        const t = this.captureTime;
        this.group.visible = true;
        if (this.captureReleased) return;
        const travel = captureProgress(t, 0, CAPTURE_TIMING.contact), ease = travel * travel * (3 - 2 * travel);
        this.distance = route.distance - (this.captureGap + (.72 - this.captureGap) * ease);
        const inside = this.captureLane > 0 ? -1 : 1;
        // Approach the exposed side of the fallen runner. The final visible-skin
        // separation is resolved after both animation poses have been evaluated.
        placeOnRoute(this.group, route, this.captureStartLane + (this.captureLane + inside * 1.22 - this.captureStartLane) * ease, this.distance);
        if (t < .52) {
            const phase = t / .52 * .45;
            this.actor.sample('leapv2', phase, Math.min(1, t / .10));
            this.actor.group.position.y = Math.max(0, this.actor.rootHeight('leapv2', phase)) * .18;
        }
        else {
            // Retain the mature canine Pounce template; stop in its planted hold
            // instead of running Bite through the other character's head/torso.
            const pose = captureProgress(t, .52, CAPTURE_TIMING.contact - .52) * this.captureHoldPose;
            this.actor.sample('pounce', pose, Math.min(1, (t - .52) / .15));
            this.actor.group.position.y = 0;
            // 2026-11-13（用户：抓住后很生硬）：按住时不再一动不动，开心地歪头、点头。只动头骨，爪子的接触不受影响。
            const hold = t - CAPTURE_TIMING.contact;
            if (hold > 0) {
                const head = this.actor.model.getObjectByName('Head');
                const w = Math.min(1, hold / .25);
                head?.rotateZ(Math.sin(hold * 6.5) * .16 * w);
                head?.rotateX((Math.sin(hold * 13) * .05 - .06) * w);
            }
        }
        this.actor.setAirHeight(this.actor.group.position.y);
    }
    alignCapture(target: Box3, own: Box3, frameLeft: Vector3): number {
        const inside = this.captureLane > 0 ? -1 : 1;
        // Boxes are in the shared route frame, with x pointing along frameLeft.
        // Separating complete posed envelopes also protects the rigid human face
        // and oversized hood, rather than solving only a head-bone contact point.
        const clearance = inside > 0 ? own.min.x - target.max.x : target.min.x - own.max.x;
        const longitudinal = Math.max(target.min.z - own.max.z, own.min.z - target.max.z);
        // While the approach is still safely behind, let the authored lateral
        // path do its work; forcing side separation here would snap sideways.
        if (this.captureTime < CAPTURE_TIMING.contact && longitudinal >= .025) return Math.max(clearance, longitudinal);
        const contact = captureProgress(this.captureTime, .58, CAPTURE_TIMING.contact - .58);
        const pull = contact * contact * (3 - 2 * contact);
        const shift = clearance < .025 ? .025 - clearance : (.025 - clearance) * pull;
        this.group.position.addScaledVector(frameLeft, inside * shift);
        this.group.updateWorldMatrix(true, true);
        return clearance + shift;
    }
    debug(): Record<string, unknown> { return { name: '疾风', scale: JIFENG_SCALE, visible: this.group.visible, distance: +this.distance.toFixed(3), gap: +this.gap.toFixed(3), captureTime: +this.captureTime.toFixed(3), captureDone: this.captureDone }; }
    dispose(): void { this.actor.dispose(); }
}

import { AdditiveBlending, Box3, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Points, ShaderMaterial, Vector3 } from 'three';
import { CaptureBoxDrop, CAPTURE_BOX_HOVER_HEIGHT, CAPTURE_DISSOLVE_START, CAPTURE_DROP_START, CAPTURE_SHAKE_START, CAPTURE_TIMING, captureProgress } from '../game/capture-timeline';
import type { CubeChaser } from '../game/chaser';
import type { RouteWorld } from '../game/route';
import { CaptureDissolve } from './capture-dissolve';
import { curveUniforms } from './curved-world';
import { toThree } from './coords';
import type { RunnerVisual } from './runner-visual';
import { SkinEnvelope } from './skin-envelope';
import { createClosedTreasureBox } from './treasure-box';
import { CaptureContact } from './capture-contact';

/** Owns the complete end-of-run transformation. The pursuer and avatar retain
 * separate skins/rigs; only the avatar's private material copies dissolve. */
export class CaptureSequence {
  readonly group = new Group();
  readonly drop = new CaptureBoxDrop();
  private _box: ReturnType<typeof createClosedTreasureBox> | null = null;
  private readonly avatarBounds = new Box3();
  private readonly avatarFrame = new Box3();
  private readonly pursuerFrame = new Box3();
  private readonly worldToFrame = new Matrix4();
  private readonly frame = new Matrix4();
  private readonly boxRotation = new Matrix4();
  private readonly left = new Vector3();
  private readonly forward = new Vector3();
  private readonly anchor = new Vector3();
  private readonly axis = new Vector3();
  private avatarEnvelope: SkinEnvelope | null = null;
  private pursuerEnvelope: SkinEnvelope | null = null;
  private dissolve: CaptureDissolve | null = null;
  private contact: CaptureContact | null = null;
  private active = false;
  private hiddenAvatar = false;
  private floor = 0;
  private clearance = 0;
  private time = -1;
  private safeSide = 1;
  private sequenceTime = -1;
  private dissolveAmount = 0;
  private readonly dustPositions = new Float32Array(80 * 3);
  private readonly dustGeometry = new BufferGeometry();
  private readonly dustMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    uniforms: { uCaptureDust: { value: 0 }, uCurveOrigin: curveUniforms.origin, uCurveForward: curveUniforms.forward,
      uCurveCurvature: curveUniforms.curvature, uCurveStart: curveUniforms.start },
    vertexShader: `uniform vec3 uCurveOrigin; uniform vec3 uCurveForward; uniform float uCurveCurvature; uniform float uCurveStart;
      void main(){ vec4 world=modelMatrix*vec4(position,1.0); float d=max(0.0,dot(world.xyz-uCurveOrigin,uCurveForward)-uCurveStart);
      world.y-=d*d*uCurveCurvature; vec4 eye=viewMatrix*world; gl_Position=projectionMatrix*eye; gl_PointSize=clamp(25.0/max(1.0,-eye.z),2.0,12.0); }`,
    fragmentShader: `uniform float uCaptureDust;
      void main(){float r=length(gl_PointCoord-vec2(.5))*2.0; if(r>1.0)discard;
      gl_FragColor=vec4(1.0,.78,.31,(1.0-smoothstep(.1,1.0,r))*uCaptureDust);}`,
  });
  private readonly dust = new Points(this.dustGeometry, this.dustMaterial);

  constructor() {
    this.group.name = '疾风抓捕 · 人物溶解与GTI闭盒重力落地';
    this.dustGeometry.setAttribute('position', new Float32BufferAttribute(this.dustPositions, 3));
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    this.group.add(this.dust);
  }

  private ensureBox(): ReturnType<typeof createClosedTreasureBox> {
    if (!this._box) {
      this._box = createClosedTreasureBox();
      this._box.group.visible = false;
      this.group.add(this._box.group);
    }
    return this._box;
  }

  update(runner: RunnerVisual, chaser: CubeChaser, route: RouteWorld): void {
    const time = chaser.captureTime;
    if (time < 0) return;
    this.time = time;
    const root = runner.captureRenderRoot();
    this.left.copy(toThree(route.left)).normalize();
    if (!this.active) {
      const lane = runner.group.position.clone().sub(toThree(route.position(route.distance))).dot(this.left);
      this.safeSide = lane > 0 ? -1 : 1;
      this.active = true;
      this.avatarEnvelope = new SkinEnvelope(root);
      this.pursuerEnvelope = new SkinEnvelope(chaser.actor.group);
      this.contact = new CaptureContact(runner, chaser);
      this.drop.reset();
    }
    // The pounce carries the fallen visual into the open inside of the track,
    // clear of the obstacle which caused the impact. Physics is already stopped.
    const slide = captureProgress(time, 0, .4);
    runner.group.position.addScaledVector(this.left, this.safeSide * 1.1 * slide * slide * (3 - 2 * slide));
    root.updateWorldMatrix(true, true);
    chaser.group.updateWorldMatrix(true, true);
    this.floor = route.position(route.distance).y;
    if(time>=.9)this.contact!.groundAvatar(runner,this.floor);
    this.left.copy(toThree(route.left)).normalize();
    this.forward.copy(toThree(route.heading(route.distance))).normalize();
    this.frame.makeBasis(this.left, new Vector3(0, 1, 0), this.forward);
    this.worldToFrame.copy(this.frame).invert();
    this.avatarEnvelope!.bounds(this.avatarBounds);
    this.avatarEnvelope!.bounds(this.avatarFrame, this.worldToFrame);
    this.pursuerEnvelope!.bounds(this.pursuerFrame, this.worldToFrame);
    if (!this.contact!.prepared) this.clearance = chaser.alignCapture(this.avatarFrame, this.pursuerFrame, this.left);
    if(!chaser.captureReleased)this.contact!.solve(runner, chaser, this.left, this.forward, this.floor);
    const contactTime = this.contact!.contactTime;
    this.sequenceTime = contactTime < 0 ? Math.min(time, CAPTURE_TIMING.contact - .0001)
      : CAPTURE_TIMING.contact + Math.max(0, time - contactTime);
    chaser.captureEndAt = contactTime < 0 ? Infinity : contactTime + CAPTURE_TIMING.end - CAPTURE_TIMING.contact;
    // The approach and fallen pose are settled before the one-second hold.
    if (!this.dissolve && contactTime >= 0) {
      this.avatarBounds.getCenter(this.anchor);
      this.anchor.y = this.floor;
      this.dissolve = new CaptureDissolve(root, this.avatarBounds);
    }
    this.dissolveAmount = captureProgress(this.sequenceTime, CAPTURE_DISSOLVE_START, CAPTURE_TIMING.dissolve);
    this.dissolve?.sample(this.dissolveAmount);
    if (this.dissolveAmount >= 1 && !this.hiddenAvatar) {
      runner.group.visible = false;
      this.hiddenAvatar = true;
      chaser.captureReleased = true;
    }
    if(chaser.captureReleased)this.contact!.release(chaser,Math.max(0,this.sequenceTime-CAPTURE_SHAKE_START),this.floor);
    chaser.actor.syncGroundShadow(this.floor);
    const showBox = this.dissolveAmount > .18;
    if (showBox) {
      const box = this.ensureBox();
      box.group.visible = true;
      this.sampleBox(this.sequenceTime);
    } else if (this._box) {
      this._box.group.visible = false;
    }
    this.sampleDust(this.sequenceTime);
  }

  private sampleBox(time: number): void {
    const box = this.ensureBox();
    const group = box.group;
    const yaw = Math.atan2(this.forward.x, this.forward.z) + Math.PI + Math.PI / 6;
    const shakeAge = Math.max(0, time - CAPTURE_SHAKE_START);
    let roll = 0, pitch = 0, yawShake = 0, height = CAPTURE_BOX_HOVER_HEIGHT;
    if (time < CAPTURE_DROP_START) {
      const p = Math.min(1, shakeAge / CAPTURE_TIMING.shake);
      const envelope = Math.sin(Math.PI * p) * (1 - p * .22);
      const cycle = p * Math.PI * 7;
      roll = Math.sin(cycle) * .23 * envelope;
      pitch = Math.sin(cycle + .7) * .12 * envelope;
      yawShake = Math.sin(cycle * .73) * .15 * envelope;
      height += Math.sin(cycle * 1.4) * .035 * envelope;
    } else {
      const age = time - CAPTURE_DROP_START;
      this.drop.advanceTo(age);
      height = this.drop.height;
      const damping = Math.exp(-age * (this.drop.impacts ? 8 : 2));
      roll = Math.sin(age * 12) * .105 * damping;
      pitch = Math.sin(age * 9) * .06 * damping;
      yawShake = Math.sin(age * 6) * .04 * damping;
    }
    group.rotation.set(pitch, yaw + yawShake, roll, 'YXZ');
    this.boxRotation.makeRotationFromQuaternion(group.quaternion);
    // Exact projected half-extents of the rotating case keep every lower
    // corner above the physical ground, including during the small bounce.
    const e = this.boxRotation.elements, h = box.halfSize;
    const support = Math.abs(e[1]) * h.x + Math.abs(e[5]) * h.y + Math.abs(e[9]) * h.z;
    const reveal = captureProgress(this.dissolveAmount, .18, .44);
    const scale = .74 + .26 * reveal * reveal * (3 - 2 * reveal);
    group.scale.setScalar(scale);
    group.position.copy(this.anchor);
    group.position.y = this.floor + height + support * scale + .006;
  }

  private sampleDust(time: number): void {
    const age = time - CAPTURE_DISSOLVE_START;
    const strength = age < 0 ? 0 : Math.sin(Math.PI * Math.min(1, age / 1.08));
    this.dust.visible = strength > .001;
    if (!this.dust.visible) return;
    const min = this.avatarBounds.min, size = this.avatarBounds.getSize(this.axis);
    for (let i = 0; i < 80; i++) {
      const a = ((i * .6180339) % 1), b = ((i * .4142135 + .3) % 1), c = ((i * .7320508 + .6) % 1);
      const fly = Math.max(0, age - b * .45);
      this.dustPositions[i * 3] = min.x + a * size.x + Math.sin(i * 3.1) * fly * .16;
      this.dustPositions[i * 3 + 1] = min.y + b * size.y + fly * .55;
      this.dustPositions[i * 3 + 2] = min.z + c * size.z + Math.cos(i * 2.7) * fly * .16;
    }
    this.dustGeometry.attributes.position.needsUpdate = true;
    this.dustMaterial.uniforms.uCaptureDust.value = strength * .8;
  }

  reset(runner: RunnerVisual): void {
    this.dissolve?.dispose();
    this.dissolve = null;
    this.contact = null;
    if (this.hiddenAvatar) runner.group.visible = true;
    this.hiddenAvatar = false;
    this.active = false;
    this.avatarEnvelope = this.pursuerEnvelope = null;
    if (this._box) {
      this._box.group.visible = false;
      this._box.group.scale.setScalar(1);
    }
    this.dust.visible = false;
    this.drop.reset();
    this.time = -1;
    this.sequenceTime = -1;
    this.safeSide = 1;
    this.dissolveAmount = 0;
    this.clearance = 0;
  }

  debug(): Record<string, unknown> {
    const stage = this.sequenceTime < 0 ? 'inactive' : this.sequenceTime < CAPTURE_TIMING.contact ? 'approach' :
      this.sequenceTime < CAPTURE_DISSOLVE_START ? 'hold' : this.sequenceTime < CAPTURE_SHAKE_START ? 'dissolve' :
      this.sequenceTime < CAPTURE_DROP_START ? 'box-shake' : this.drop.settled ? 'box-settled' : 'box-drop';
    return { stage, time: this.time, holdStart: CAPTURE_TIMING.contact, holdSeconds: CAPTURE_TIMING.hold,
      sequenceTime: this.sequenceTime, contact: this.contact?.debug(), dissolve: this.dissolveAmount, bodyClearance: this.clearance, boxHeight: this.drop.height,
      boxVelocity: this.drop.velocity, impacts: this.drop.impacts, settled: this.drop.settled,
      boundsMethod: 'all nonzero skin influences, conservative posed envelope',
      avatarBounds: { min: this.avatarBounds.min.toArray(), max: this.avatarBounds.max.toArray() } };
  }

  exportContactData():unknown { return this.contact?.dump()??null; }

  dispose(runner: RunnerVisual): void {
    this.reset(runner); this._box?.dispose(); this._box = null; this.dustGeometry.dispose(); this.dustMaterial.dispose(); this.group.removeFromParent();
  }
}

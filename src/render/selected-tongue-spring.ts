import { MathUtils, Quaternion, Vector3, Vector4, type Object3D } from 'three';

export interface TongueSoftUniforms {
  offset: { value: Vector3 };
  /** xyz = running backward-wind drag vector in tongue local space; w = live flutter wave phase (rad). */
  soft: { value: Vector4 };
  /** x = inertial flutter amplitude, y = backward-bend strength, z = edge ripple amp, w = running soft-body weight [0..1]. */
  wave: { value: Vector4 };
}

/**
 * Camera velocity (select screen) or running head inertial acceleration + airflow drag (gameplay)
 * drives a damped soft-body bend, trailing backward curve, and traveling fleshy flutter wave on
 * Nannan's 8K tongue mesh.
 */
export class SelectedTongueSpring {
  readonly offset = { value: new Vector3() };
  readonly soft = { value: new Vector4(0, 0, 0, 0) };
  readonly wave = { value: new Vector4(0, 0, 0, 0) };
  readonly uniforms: TongueSoftUniforms = {
    offset: this.offset,
    soft: this.soft,
    wave: this.wave,
  };

  private readonly previousCamera = new Vector3();
  private readonly previousHead = new Vector3();
  private readonly previousHeadVel = new Vector3();
  private readonly previousForward = new Vector3();
  private readonly currentHead = new Vector3();
  private readonly currentVel = new Vector3();
  private readonly currentForward = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly invFaceQ = new Quaternion();
  private readonly dragLocal = new Vector3();
  private readonly smoothDrag = new Vector3();
  private readonly target = new Vector3();
  private readonly bend = new Vector3();
  private readonly velocity = new Vector3();
  private hasSample = false;
  private hasRunSample = false;
  private flutterPhase = 0;
  private runSoftWeight = 0;
  private impulseEnergy = 0;

  reset(): void {
    this.hasSample = false;
    this.hasRunSample = false;
    this.bend.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.smoothDrag.set(0, 0, 0);
    this.offset.value.set(0, 0, 0);
    this.soft.value.set(0, 0, 0, 0);
    this.wave.value.set(0, 0, 0, 0);
    this.flutterPhase = 0;
    this.runSoftWeight = 0;
    this.impulseEnergy = 0;
  }

  /** Select screen mode: camera velocity drives classic damped bend (soft-body wind/flutter stays off). */
  update(face: Object3D, camera: Vector3, dt: number): void {
    this.runSoftWeight = 0;
    this.wave.value.set(0, 0, 0, 0);
    if (!this.hasSample) {
      this.previousCamera.copy(camera);
      this.hasSample = true;
      return;
    }
    if (dt <= 0) return;
    face.getWorldQuaternion(this.rotation).invert();
    this.target.copy(camera).sub(this.previousCamera).multiplyScalar(1 / dt).applyQuaternion(this.rotation);
    this.previousCamera.copy(camera);
    const { x, y, z } = this.target;
    this.target.set(
      Math.min(.012, Math.abs(x) * .0025),
      MathUtils.clamp(y * .004 - x * .002, -.012, .012),
      MathUtils.clamp(z * .007, -.035, .035),
    );
    this.stepSpring(dt, 18, 13);
  }

  /**
   * Gameplay running soft-body mode:
   * 1) High-resonance spring-damper driven by head stride acceleration & head-turn whip;
   * 2) True aerodynamic/inertial backward bend transformed from `-worldRunForward` into tongue local space
   *    so the soft tongue tip curls gently backward along the running wind direction;
   * 3) Traveling fleshy flutter wave synced to running cadence & stride impact energy!
   */
  updateRunning(face: Object3D, worldRunBackward: Vector3, runSpeed: number, dt: number): void {
    if (dt <= 1e-4) return;
    face.updateWorldMatrix(true, false);
    face.getWorldPosition(this.currentHead);
    face.getWorldQuaternion(this.rotation);
    this.invFaceQ.copy(this.rotation).invert();
    this.currentForward.set(1, 0, 0).applyQuaternion(this.rotation);

    // Smoothly ramp soft-body running weight in so there is zero snap on tongue appearance
    const clampedDt = Math.min(dt, 0.05);
    this.runSoftWeight = Math.min(1, this.runSoftWeight + clampedDt / 0.14);

    // Transform true running-backward airflow vector into tongue's local coordinate axes
    this.dragLocal.copy(worldRunBackward).normalize().applyQuaternion(this.invFaceQ);
    // Keep slight outward front clearance (+X >= 0.35) so backward curl NEVER clips back into chin or hood rim!
    this.dragLocal.x = Math.max(0.38, this.dragLocal.x + 0.32);
    this.dragLocal.y = MathUtils.clamp(this.dragLocal.y * 0.45 + 0.12, -0.25, 0.45);
    this.dragLocal.normalize();
    const dragSmooth = 1 - Math.exp(-clampedDt * 14);
    this.smoothDrag.lerp(this.dragLocal, dragSmooth);

    if (!this.hasRunSample) {
      this.previousHead.copy(this.currentHead);
      this.previousHeadVel.set(0, 0, 0);
      this.previousForward.copy(this.currentForward);
      this.hasRunSample = true;
    } else {
      this.currentVel.copy(this.currentHead).sub(this.previousHead).multiplyScalar(1 / clampedDt);
      // Pure inertial acceleration (steady forward cruise speed cancels out cleanly!)
      this.target.copy(this.currentVel).sub(this.previousHeadVel).multiplyScalar(-1 / clampedDt);
      const yawRate = this.currentForward.clone().sub(this.previousForward).multiplyScalar(1 / clampedDt);
      this.previousHead.copy(this.currentHead);
      this.previousHeadVel.copy(this.currentVel);
      this.previousForward.copy(this.currentForward);

      this.target.applyQuaternion(this.invFaceQ);
      yawRate.applyQuaternion(this.invFaceQ);

      // Accumulate live stride/whip impact energy to boost soft-body tongue tremble
      const accelMag = Math.min(28, this.target.length() + yawRate.length() * 2.2);
      this.impulseEnergy = Math.max(this.impulseEnergy * Math.exp(-clampedDt * 6.5), accelMag / 22);

      const { x, y, z } = this.target;
      this.target.set(
        Math.min(.022, Math.abs(x) * .0010 + yawRate.length() * .0024),
        MathUtils.clamp(y * .0015, -.020, .020),
        MathUtils.clamp(z * .0016 - yawRate.z * .0085, -.048, .048),
      );
      // Slightly softer & bouncier natural frequency (15 Hz, damping 8.5) for juicy fleshy inertia!
      this.stepSpring(dt, 15.5, 8.2, 0.024, 0.022, 0.052);
    }

    // Advance fleshy flutter wave synced to running speed (faster run = livelier trembling!)
    const speedFactor = MathUtils.clamp(runSpeed / 15.0, 0.65, 1.85);
    this.flutterPhase += clampedDt * (16.5 + 8.5 * speedFactor);

    const flutterAmp = (0.015 + 0.014 * this.impulseEnergy) * MathUtils.clamp(speedFactor, 0.75, 1.45);
    const backwardBendStrength = 0.044 * MathUtils.clamp(0.75 + 0.35 * speedFactor, 0.75, 1.35);
    const edgeRipple = 0.0085 * speedFactor;

    this.soft.value.set(this.smoothDrag.x, this.smoothDrag.y, this.smoothDrag.z, this.flutterPhase);
    this.wave.value.set(flutterAmp, backwardBendStrength, edgeRipple, this.runSoftWeight);
  }

  private stepSpring(
    dt: number,
    omega = 18,
    damping = 13,
    maxX = 0.015,
    maxY = 0.013,
    maxZ = 0.037,
  ): void {
    const elapsed = Math.min(dt, .12);
    const steps = Math.ceil(elapsed * 120);
    const h = elapsed / steps;
    const k = omega * omega;
    for (let i = 0; i < steps; i++) {
      this.velocity.multiplyScalar(1 - damping * h)
        .addScaledVector(this.target, k * h)
        .addScaledVector(this.bend, -k * h);
      this.bend.addScaledVector(this.velocity, h);
    }
    this.offset.value.set(
      MathUtils.clamp(this.bend.x, 0, maxX), // Maintain clearance ahead of the hood rim.
      MathUtils.clamp(this.bend.y, -maxY, maxY),
      MathUtils.clamp(this.bend.z, -maxZ, maxZ),
    );
  }
}

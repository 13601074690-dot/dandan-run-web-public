/** A contact hold is measured after the approach has completely settled. */
export const CAPTURE_TIMING = Object.freeze({
  contact: .9,
  hold: 1,
  dissolve: .7,
  shake: .85,
  end: 5.65,
});

export const CAPTURE_DISSOLVE_START = CAPTURE_TIMING.contact + CAPTURE_TIMING.hold;
export const CAPTURE_SHAKE_START = CAPTURE_DISSOLVE_START + CAPTURE_TIMING.dissolve;
export const CAPTURE_DROP_START = CAPTURE_SHAKE_START + CAPTURE_TIMING.shake;
export const CAPTURE_BOX_HOVER_HEIGHT = 3.1;

export function captureProgress(time: number, start: number, duration: number): number {
  return Math.min(1, Math.max(0, (time - start) / duration));
}

/** The floor is the bottom of the oriented case, rather than its centre.
 * 120 Hz steps make the impact/restitution independent of the display rate. */
export class CaptureBoxDrop {
  height = CAPTURE_BOX_HOVER_HEIGHT;
  velocity = 0;
  impacts = 0;
  settled = false;
  private simulated = 0;
  private accumulator = 0;
  readonly step = 1 / 120;

  reset(height = CAPTURE_BOX_HOVER_HEIGHT): void {
    this.height = height;
    this.velocity = 0;
    this.impacts = 0;
    this.settled = false;
    this.simulated = 0;
    this.accumulator = 0;
  }

  advanceTo(elapsed: number): void {
    this.accumulator += Math.max(0, elapsed - this.simulated);
    this.simulated = Math.max(this.simulated, elapsed);
    while (this.accumulator + 1e-9 >= this.step) {
      this.accumulator -= this.step;
      if (this.settled) continue;
      this.velocity -= 19.6 * this.step;
      this.height += this.velocity * this.step;
      if (this.height <= 0) {
        this.height = 0;
        this.impacts++;
        this.velocity = -this.velocity * (this.impacts === 1 ? .18 : .16);
        if (this.velocity < .34 || this.impacts >= 3) {
          this.velocity = 0;
          this.settled = true;
        }
      }
    }
  }
}

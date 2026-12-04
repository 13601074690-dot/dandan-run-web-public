import { PLAYER } from '../config/rules';

export interface RunnerTap { x: number; y: number; time: number }
const HUD_CONTROL = '.hud, button, .rg-slot';

export class RunnerInput {
  private readonly queue: number[] = [];
  private pointerId = -1;
  private startX = 0;
  private startY = 0;
  private gestureDirection = 0;
  private pointerDownAt = 0;
  private tapTravel = 0;
  private readonly taps: RunnerTap[] = [];
  private enabled = true;
  private readonly target: HTMLElement;

  constructor(target: HTMLElement) {
    this.target = target;
    target.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp, { passive: false });
    window.addEventListener('pointercancel', this.onPointerCancel, { passive: false });
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('keydown', this.onKeyDown);
  }

  poll(): number[] {
    return this.queue.splice(0, this.queue.length);
  }

  pollTaps(): RunnerTap[] {
    return this.taps.splice(0);
  }

  /**
   * Pause gate. A paused run must not bank gestures that fire on resume, so
   * disabling also clears the queue and any in-flight pointer.
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  reset(): void {
    this.queue.length = 0;
    this.taps.length = 0;
    this.pointerId = -1;
    this.gestureDirection = 0;
  }

  dispose(): void {
    this.target.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private get swipeThreshold(): number {
    return PLAYER.swipeThreshold * Math.max(0.5, Math.min(innerWidth, innerHeight) / 720);
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.enabled || this.pointerId !== -1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(HUD_CONTROL)) return;
    this.pointerDownAt = performance.now();
    this.tapTravel = 0;
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.gestureDirection = 0;
    event.preventDefault();
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerId !== this.pointerId) return;
    this.tapTravel = Math.max(this.tapTravel, Math.hypot(event.clientX - this.startX, event.clientY - this.startY));
    const gesture = this.readGesture(event.clientX, event.clientY);
    if (gesture !== 0) {
      this.queue.push(gesture);
      event.preventDefault();
    }
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerId !== this.pointerId) return;
    const time = performance.now();
    const travel = Math.max(this.tapTravel, Math.hypot(event.clientX - this.startX, event.clientY - this.startY));
    if (this.gestureDirection === 0 && travel < this.swipeThreshold * 0.6 && time - this.pointerDownAt < 280 &&
      !(event.target instanceof Element && event.target.closest(HUD_CONTROL)) &&
      !document.elementFromPoint(event.clientX, event.clientY)?.closest(HUD_CONTROL)) {
      this.taps.push({ x: event.clientX, y: event.clientY, time });
    }
    const gesture = this.readGesture(event.clientX, event.clientY);
    if (gesture !== 0) this.queue.push(gesture);
    this.pointerId = -1;
    this.gestureDirection = 0;
    event.preventDefault();
  };

  private onPointerCancel = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = -1;
    this.gestureDirection = 0;
  };

  private onWindowBlur = (): void => {
    this.pointerId = -1;
    this.gestureDirection = 0;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.onWindowBlur();
  };

  private readGesture(x: number, y: number): number {
    const dx = x - this.startX;
    const dy = this.startY - y;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const direction = horizontal ? (dx < 0 ? 1 : 2) : dy > 0 ? 3 : 4;
    const travel = horizontal ? Math.abs(dx) : Math.abs(dy);
    if (travel <= 0) return 0;
    if (direction === this.gestureDirection) {
      this.startX = x;
      this.startY = y;
      return 0;
    }
    if (travel < this.swipeThreshold) return 0;
    this.gestureDirection = direction;
    this.startX = x;
    this.startY = y;
    return direction;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || event.repeat) return;
    if (event.code === 'Space' && event.target instanceof HTMLElement && event.target.closest('.rg-slot')) return;
    let lateral = 0;
    let vertical = 0;
    switch (event.code) {
      case 'KeyA':
      case 'ArrowLeft':
        lateral = 1;
        break;
      case 'KeyD':
      case 'ArrowRight':
        lateral = 2;
        break;
      case 'Space':
      case 'ArrowUp':
        vertical = 3;
        break;
      case 'KeyS':
      case 'ArrowDown':
        vertical = 4;
        break;
      default:
        return;
    }
    event.preventDefault();
    if (lateral !== 0) this.queue.push(lateral);
    if (vertical !== 0) this.queue.push(vertical);
  };
}

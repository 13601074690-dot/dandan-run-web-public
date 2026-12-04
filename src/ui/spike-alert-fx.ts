import gsap from 'gsap';

export type SpikeAlertPhase = 'quiet' | 'warning' | 'flight';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Point {
  x: number;
  y: number;
}

interface AlertElements {
  alert: HTMLElement;
  icon: HTMLElement;
  prop: HTMLElement;
  urgent: HTMLElement;
  plate: HTMLElement;
  kicker: HTMLElement;
  flare: HTMLElement;
  title: HTMLElement;
  sub: HTMLElement;
  time: HTMLElement;
  track: HTMLElement;
  electric: SVGSVGElement;
  arcInk: SVGGElement;
  arcRed: SVGGElement;
  arcCyan: SVGGElement;
  arcCore: SVGGElement;
  arcSparks: SVGGElement;
}

/**
 * GSAP + comic electric-arc controller for the Jifeng electric-spike alert (UI-02).
 *
 * Design invariants:
 * - Zero Three.js dependency (runs identically in `/` and `/ui.html`).
 * - NEVER animates transforms on the outer `.rg-alert` container so its layout box
 *   stays centered and stationary during `flight` (required by `check-hud-fit`).
 * - `warning` phase has NO outer electric arcs; `flight` erupts with crisp thick-ink
 *   dual-tone cyan (`#3be8ff`) + danger crimson (`#ff3b5c`) + white-hot (`#fff9eb`)
 *   lightning wrapping the fused diamond + pulled-out card silhouette.
 */
export class SpikeAlertFx {
  private readonly el: AlertElements;
  private readonly isReduced: () => boolean;
  private phase: SpikeAlertPhase = 'quiet';
  private paused = false;
  private activeTimeline: gsap.core.Timeline | null = null;
  private loopTimeline: gsap.core.Timeline | null = null;
  private exitTimeline: gsap.core.Timeline | null = null;
  private crackleTimer: gsap.core.Tween | null = null;
  private seed = 0x51a7c3;
  private leaving = false;

  constructor(alert: HTMLElement, isReduced: () => boolean) {
    this.isReduced = isReduced;
    const q = <T extends Element>(sel: string) => alert.querySelector<T>(sel)!;
    this.el = {
      alert,
      icon: q<HTMLElement>('.rg-alert-icon'),
      prop: q<HTMLElement>('.rg-alert-prop'),
      urgent: q<HTMLElement>('.rg-alert-urgent'),
      plate: q<HTMLElement>('.rg-alert-plate'),
      kicker: q<HTMLElement>('.rg-alert-kicker'),
      flare: q<HTMLElement>('.rg-alert-flare i'),
      title: q<HTMLElement>('.rg-alert-copy b'),
      sub: q<HTMLElement>('.rg-alert-copy span'),
      time: q<HTMLElement>('.rg-alert-time'),
      track: q<HTMLElement>('.rg-alert-track'),
      electric: q<SVGSVGElement>('.rg-alert-electric'),
      arcInk: q<SVGGElement>('.rg-arc-ink'),
      arcRed: q<SVGGElement>('.rg-arc-red'),
      arcCyan: q<SVGGElement>('.rg-arc-cyan'),
      arcCore: q<SVGGElement>('.rg-arc-core'),
      arcSparks: q<SVGGElement>('.rg-arc-sparks'),
    };
  }

  /** Enter `warning` phase: 3-beat center 3D flip -> slide-left + seamless card pull-out -> staggered copy. */
  playWarningIn(): void {
    this.killAll();
    this.leaving = false;
    this.phase = 'warning';
    this.clearElectric();
    this.el.electric.style.opacity = '0';

    if (this.isReduced()) {
      this.snapToSettled('warning');
      return;
    }

    const shiftX = this.computeCenterShift();
    const { icon, prop, plate, kicker, flare, title, sub, time, track, urgent } = this.el;

    gsap.set([icon, prop, plate, kicker, flare, title, sub, time, track, urgent], {
      clearProps: 'transform,opacity,clipPath',
    });
    gsap.set(urgent, { opacity: 0, scale: 0.4 });
    gsap.set(icon, {
      x: shiftX,
      y: 4,
      scale: 0.62,
      rotateY: -82,
      rotateZ: -10,
      opacity: 0,
      transformPerspective: 560,
      transformOrigin: '50% 50%',
    });
    gsap.set(prop, { scale: 0.48, rotate: -16, opacity: 0 });
    gsap.set(plate, {
      clipPath: 'inset(-12px 98% -10px 0px)',
      scaleY: 0.84,
      x: 16,
      opacity: 0,
      transformOrigin: '0% 50%',
    });
    gsap.set(flare, { xPercent: -130, opacity: 0 });
    gsap.set(kicker, { x: -14, scaleX: 0.45, opacity: 0, transformOrigin: '0% 50%' });
    gsap.set(title, { x: -12, opacity: 0 });
    gsap.set(sub, { x: -10, opacity: 0 });
    gsap.set(time, { scale: 0.62, rotate: 9, opacity: 0, transformOrigin: '50% 50%' });
    gsap.set(track, { scaleX: 0, transformOrigin: '0% 50%' });

    const tl = gsap.timeline({
      paused: this.paused,
      onComplete: () => {
        if (this.phase === 'warning' && !this.leaving) {
          this.startWarningIdle();
        }
      },
    });

    // Beat 1 (0.00 - 0.14s): Diamond flips open in 3D near visual center (backing diamond locked rigidly to icon).
    tl.to(icon, {
      rotateY: 6,
      rotateZ: 2,
      scale: 1.09,
      y: -1,
      opacity: 1,
      duration: 0.14,
      ease: 'power3.out',
    }, 0)
      .to(prop, {
        scale: 1.08,
        rotate: 4,
        opacity: 1,
        duration: 0.14,
        ease: 'back.out(1.9)',
      }, 0.03)
      .to(prop, {
        scale: 1,
        rotate: 0,
        duration: 0.10,
        ease: 'power2.out',
      }, 0.17)

      // Beat 2 (0.11 - 0.30s): Slide left into seated lock while pulling out the card seamlessly behind the diamond.
      .to(icon, {
        x: 0,
        y: 0,
        rotateY: 0,
        rotateZ: 0,
        scale: 1,
        duration: 0.19,
        ease: 'back.out(1.2)',
      }, 0.11)
      .to(plate, {
        clipPath: 'inset(-12px -10px -10px 0px)',
        scaleY: 1,
        x: 0,
        opacity: 1,
        duration: 0.21,
        ease: 'power3.out',
      }, 0.11)
      .fromTo(flare,
        { xPercent: -120, opacity: 0.85 },
        { xPercent: 145, opacity: 0, duration: 0.24, ease: 'power2.out' },
        0.16,
      )

      // Beat 3 (0.21 - 0.40s): Staggered top-shoulder kicker, title, subtitle, countdown & bottom track.
      .to(kicker, {
        x: 0,
        scaleX: 1,
        opacity: 1,
        duration: 0.14,
        ease: 'back.out(1.4)',
      }, 0.20)
      .to(title, {
        x: 0,
        opacity: 1,
        duration: 0.14,
        ease: 'power3.out',
      }, 0.22)
      .to(sub, {
        x: 0,
        opacity: 1,
        duration: 0.14,
        ease: 'power2.out',
      }, 0.26)
      .to(time, {
        scale: 1,
        rotate: 0,
        opacity: 1,
        duration: 0.16,
        ease: 'back.out(1.8)',
      }, 0.23)
      .to(track, {
        scaleX: 1,
        duration: 0.15,
        ease: 'power2.out',
      }, 0.25);

    this.activeTimeline = tl;
  }

  /** Shift from `warning` (or cold start) into `flight`: punchy internal slam + full surrounding comic electric arcs. */
  playFlightShift(fromWarning: boolean): void {
    this.killAll();
    this.leaving = false;
    this.phase = 'flight';

    if (this.isReduced()) {
      this.snapToSettled('flight');
      this.el.electric.style.opacity = '1';
      this.renderElectricFrame();
      return;
    }

    const { icon, prop, plate, kicker, flare, title, sub, time, track, urgent, electric } = this.el;

    // Ensure settled base geometry (covers both warning->flight and direct quiet->flight).
    gsap.set([icon, prop, plate, kicker, title, sub, time, track], {
      clearProps: 'transform,opacity,clipPath',
    });
    gsap.set(plate, { clipPath: 'inset(-12px -10px -10px 0px)' });
    gsap.set(electric, { opacity: 1 });

    // Start electric crackle immediately upon throw!
    this.startElectricCrackle();

    const tl = gsap.timeline({
      paused: this.paused,
      onComplete: () => {
        if (this.phase === 'flight' && !this.leaving) {
          this.startFlightIdle();
        }
      },
    });

    if (!fromWarning) {
      // Cold entry directly into flight: crisp snap-in with immediate voltage surge.
      gsap.set(icon, { scale: 0.72, rotateZ: -8, opacity: 0 });
      gsap.set(plate, { clipPath: 'inset(-12px 92% -10px 0px)', scaleY: 0.88, opacity: 0 });
      tl.to(icon, { scale: 1, rotateZ: 0, opacity: 1, duration: 0.18, ease: 'back.out(1.6)' }, 0)
        .to(plate, {
          clipPath: 'inset(-12px -10px -10px 0px)',
          scaleY: 1,
          opacity: 1,
          duration: 0.20,
          ease: 'power3.out',
        }, 0.04);
    } else {
      // Slam recoil strictly on inner elements (outer `.rg-alert` stays 100% stationary!).
      tl.to(icon, {
        scaleX: 1.15,
        scaleY: 0.86,
        rotateZ: -6,
        duration: 0.075,
        ease: 'power3.in',
      }, 0)
        .to(icon, {
          scaleX: 0.96,
          scaleY: 1.06,
          rotateZ: 3,
          duration: 0.085,
          ease: 'power2.out',
        }, 0.075)
        .to(icon, {
          scaleX: 1,
          scaleY: 1,
          rotateZ: 0,
          duration: 0.095,
          ease: 'power2.out',
        }, 0.16)
        .to(plate, {
          scaleY: 0.91,
          duration: 0.07,
          ease: 'power2.in',
        }, 0)
        .to(plate, {
          scaleY: 1.04,
          duration: 0.09,
          ease: 'power2.out',
        }, 0.07)
        .to(plate, {
          scaleY: 1,
          duration: 0.09,
          ease: 'power2.out',
        }, 0.16);
    }

    tl.fromTo(flare,
      { xPercent: -120, opacity: 1 },
      { xPercent: 155, opacity: 0, duration: 0.24, ease: 'power2.out' },
      0.02,
    )
      .fromTo(urgent,
        { scale: 0.25, rotate: -10, opacity: 0 },
        { scale: 1.24, rotate: 14, opacity: 1, duration: 0.12, ease: 'back.out(2.2)' },
        0.04,
      )
      .to(urgent, {
        scale: 1,
        rotate: 11,
        duration: 0.10,
        ease: 'power2.out',
      }, 0.16)
      .fromTo(kicker,
        { scale: 1.18, x: -4 },
        { scale: 1, x: 0, duration: 0.16, ease: 'back.out(1.7)' },
        0.03,
      )
      .fromTo(time,
        { scale: 1.18 },
        { scale: 1, duration: 0.18, ease: 'back.out(1.6)' },
        0.03,
      );

    this.activeTimeline = tl;
  }

  /** Crisp countdown second beat (strictly inner element). */
  pulseSecond(): void {
    if (this.isReduced() || this.paused || this.leaving) return;
    gsap.fromTo(
      this.el.time,
      { scale: 1.16, y: -1 },
      { scale: 1, y: 0, duration: 0.22, ease: 'back.out(1.8)', overwrite: 'auto' },
    );
  }

  /** Exit: extinguish arcs -> zip card back behind diamond -> 3D flip/shrink diamond away. */
  playExit(onComplete: () => void): void {
    if (this.leaving) return;
    this.killAll();
    this.leaving = true;
    this.phase = 'quiet';
    this.stopElectricCrackle();

    if (this.isReduced()) {
      this.clearElectric();
      this.leaving = false;
      onComplete();
      return;
    }

    const { icon, plate, kicker, electric } = this.el;
    const tl = gsap.timeline({
      paused: this.paused,
      onComplete: () => {
        this.leaving = false;
        this.clearElectric();
        this.clearInlineStyles();
        onComplete();
      },
    });

    tl.to(electric, { opacity: 0, duration: 0.05, ease: 'none' }, 0)
      .to(kicker, { opacity: 0, x: -10, duration: 0.08, ease: 'power2.in' }, 0)
      .to(plate, {
        clipPath: 'inset(-12px 98% -10px 0px)',
        scaleY: 0.82,
        opacity: 0,
        duration: 0.12,
        ease: 'power2.in',
      }, 0.02)
      .to(icon, {
        rotateY: 66,
        rotateZ: -8,
        scale: 0.56,
        opacity: 0,
        transformPerspective: 560,
        duration: 0.12,
        ease: 'power2.in',
      }, 0.08);

    this.exitTimeline = tl;
  }

  /** Pause/resume all timelines and electric arc regeneration when the game pauses. */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.activeTimeline?.paused(paused);
    this.loopTimeline?.paused(paused);
    this.exitTimeline?.paused(paused);
    this.crackleTimer?.paused(paused);
  }

  /** Immediate reset / hide cleanup. */
  reset(): void {
    this.killAll();
    this.leaving = false;
    this.phase = 'quiet';
    this.clearElectric();
    this.clearInlineStyles();
  }

  dispose(): void {
    this.reset();
  }

  private snapToSettled(phase: 'warning' | 'flight'): void {
    this.clearInlineStyles();
    this.el.plate.style.clipPath = 'inset(-12px -10px -10px 0px)';
    this.el.urgent.style.opacity = phase === 'flight' ? '1' : '0';
  }

  private clearInlineStyles(): void {
    const { icon, prop, plate, kicker, flare, title, sub, time, track, urgent, electric } = this.el;
    gsap.set([icon, prop, plate, kicker, flare, title, sub, time, track, urgent], {
      clearProps: 'all',
    });
    electric.style.opacity = '';
  }

  private killAll(): void {
    this.activeTimeline?.kill();
    this.activeTimeline = null;
    this.loopTimeline?.kill();
    this.loopTimeline = null;
    this.exitTimeline?.kill();
    this.exitTimeline = null;
    this.stopElectricCrackle();
  }

  private computeCenterShift(): number {
    const alertWidth = this.el.alert.offsetWidth || 320;
    const chipWidth = this.el.icon.offsetWidth || 62;
    // Start diamond near visual horizontal center, clamped safely inside alert span.
    const raw = (alertWidth - chipWidth) * 0.42;
    return Math.round(Math.max(46, Math.min(84, raw)));
  }

  /** Subtle crisp idle pulse during `warning` (NO electric arcs; backing diamond stays locked). */
  private startWarningIdle(): void {
    this.loopTimeline?.kill();
    const { icon } = this.el;
    this.loopTimeline = gsap.timeline({ repeat: -1, yoyo: true, paused: this.paused })
      .to(icon, { scale: 1.028, duration: 0.42, ease: 'sine.inOut' }, 0);
  }

  /** High-voltage crisp micro-pulse on urgent stamp during `flight` (backing diamond stays locked). */
  private startFlightIdle(): void {
    this.loopTimeline?.kill();
    const { urgent } = this.el;
    this.loopTimeline = gsap.timeline({ repeat: -1, yoyo: true, paused: this.paused })
      .to(urgent, { scale: 1.08, rotate: 14, duration: 0.18, ease: 'steps(2)' }, 0);
  }

  /** Start stepped comic-book (~15fps) lightning regeneration around the fused alert silhouette. */
  private startElectricCrackle(): void {
    this.stopElectricCrackle();
    this.renderElectricFrame();
    const step = () => {
      if (this.phase !== 'flight' || this.leaving) return;
      this.renderElectricFrame();
      // Slight irregular cadence (55–78ms) feels authentically high-voltage & comic-snappy.
      const nextDelay = 0.056 + this.rand() * 0.022;
      this.crackleTimer = gsap.delayedCall(nextDelay, step);
      if (this.paused) this.crackleTimer.paused(true);
    };
    this.crackleTimer = gsap.delayedCall(0.065, step);
    if (this.paused) this.crackleTimer.paused(true);
  }

  private stopElectricCrackle(): void {
    this.crackleTimer?.kill();
    this.crackleTimer = null;
  }

  private clearElectric(): void {
    this.el.arcInk.replaceChildren();
    this.el.arcRed.replaceChildren();
    this.el.arcCyan.replaceChildren();
    this.el.arcCore.replaceChildren();
    this.el.arcSparks.replaceChildren();
  }

  private rand(): number {
    // Fast deterministic LCG (0..1)
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private jitter(amp: number): number {
    return (this.rand() * 2 - 1) * amp;
  }

  /**
   * Build one crisp frame of American-comic dual-tone electric arcs wrapped around
   * the actual fused layout silhouette of `.rg-alert-icon` + `.rg-alert-plate`.
   */
  private renderElectricFrame(): void {
    const { alert, icon, plate, kicker, electric, arcInk, arcRed, arcCyan, arcCore, arcSparks } = this.el;
    const w = alert.offsetWidth || 320;
    const h = alert.offsetHeight || 64;
    const padX = 12;
    const padY = 16;
    electric.setAttribute('viewBox', `${-padX} ${-padY} ${w + padX * 2} ${h + padY * 2}`);

    // Measure untransformed layout positions so arcs trace the true fused silhouette.
    const ix = icon.offsetLeft;
    const iy = icon.offsetTop;
    const iw = icon.offsetWidth || h;
    const ih = icon.offsetHeight || h;
    const cx = ix + iw * 0.5;
    const cy = iy + ih * 0.5;

    const px = plate.offsetLeft;
    const py = plate.offsetTop;
    const pw = plate.offsetWidth || (w - cx - 8);
    const ph = plate.offsetHeight || (h - 8);
    const pr = px + pw;
    const pb = py + ph;

    // Route top-left perimeter cleanly above `.rg-alert-kicker` so `LIVE // 拦截!` stays 100% legible.
    const kx = px + (kicker.offsetLeft || iw * 0.5 + 8);
    const kr = Math.min(pr - 36, kx + (kicker.offsetWidth || 78));
    const ky = py + (kicker.offsetTop || -6);

    // Closed clockwise silhouette anchors around the fused diamond + kicker shoulder + horizontal card.
    const ring: Point[] = [
      { x: cx, y: iy - 2 },                          // 0: diamond top tip
      { x: kx + 4, y: ky - 2 },                      // 1: kicker top-left shoulder
      { x: kr + 4, y: ky - 2 },                      // 2: kicker top-right shoulder
      { x: Math.max(kr + 26, px + pw * 0.72), y: py - 2 }, // 3: card top mid-right
      { x: pr + 1, y: py + 6 },                      // 4: card top-right corner
      { x: pr + 3, y: cy },                          // 5: card right middle
      { x: pr - 4, y: pb + 2 },                      // 6: card bottom-right corner
      { x: px + pw * 0.68, y: pb + 2 },              // 7: card bottom mid-right
      { x: px + pw * 0.36, y: pb + 2 },              // 8: card bottom mid-left
      { x: cx + iw * 0.24, y: pb + 1 },              // 9: lower diamond-card junction
      { x: cx, y: iy + ih + 2 },                     // 10: diamond bottom tip
      { x: ix + 2, y: cy + ih * 0.18 },              // 11: diamond lower-left
      { x: ix - 3, y: cy },                          // 12: diamond left tip
      { x: ix + 2, y: cy - ih * 0.18 },              // 13: diamond upper-left
    ];

    const n = ring.length;
    const inkPaths: string[] = [];
    const cyanPaths: string[] = [];
    const redPaths: string[] = [];
    const corePaths: string[] = [];
    const sparkPaths: string[] = [];

    // Helper: create jagged electric polyline walking `steps` ring vertices from `startIdx`.
    const makeBolt = (startIdx: number, span: number, amp: number, subdiv: number): { d: string; pts: Point[] } => {
      const pts: Point[] = [];
      for (let s = 0; s < span; s += 1) {
        const idxA = (startIdx + s) % n;
        const idxB = (startIdx + s + 1) % n;
        const a = ring[idxA];
        const b = ring[idxB];
        // Keep tighter outward jitter along the kicker shoulder (segments 0-1-2) so text stays crisp.
        const segAmp = (idxA <= 1 && idxB <= 2) ? amp * 0.45 : amp;
        if (s === 0) {
          pts.push({ x: a.x + this.jitter(1.5), y: a.y + this.jitter(1.2) });
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        for (let k = 1; k < subdiv; k += 1) {
          const t = k / subdiv;
          const off = (idxA === 1 && idxB === 2)
            ? -Math.abs(this.jitter(segAmp)) - 0.5
            : this.jitter(segAmp);
          pts.push({
            x: a.x + dx * t + nx * off,
            y: a.y + dy * t + ny * off,
          });
        }
        pts.push({ x: b.x + this.jitter(1.6), y: b.y + this.jitter(1.2) });
      }
      const d = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      return { d, pts };
    };

    // Build 2 cyan high-voltage arcs + 2 crimson danger arcs wrapping opposing halves,
    // advancing their phase slightly each frame so energy actively races around the silhouette.
    const offset = Math.floor(this.rand() * n);
    const cyanSpans: [number, number][] = [
      [offset, 4],
      [(offset + 7) % n, 4],
    ];
    const redSpans: [number, number][] = [
      [(offset + 3) % n, 4],
      [(offset + 10) % n, 4],
    ];

    for (const [start, span] of cyanSpans) {
      const { d, pts } = makeBolt(start, span, 4.4, 3);
      inkPaths.push(d);
      cyanPaths.push(d);
      corePaths.push(d);
      const branchBase = pts[Math.floor(pts.length * (0.35 + this.rand() * 0.35))];
      if (branchBase) {
        sparkPaths.push(this.makeBranch(branchBase, cx + pw * 0.35, cy, 8 + this.rand() * 7));
      }
    }

    for (const [start, span] of redSpans) {
      const { d, pts } = makeBolt(start, span, 4.1, 3);
      inkPaths.push(d);
      redPaths.push(d);
      corePaths.push(d);
      const branchBase = pts[Math.floor(pts.length * (0.3 + this.rand() * 0.4))];
      if (branchBase) {
        sparkPaths.push(this.makeBranch(branchBase, cx + pw * 0.35, cy, 7 + this.rand() * 6));
      }
    }

    // Add 4 sharp outward branch sparks at key landmarks (diamond tips, seam corners, card right tip).
    const landmarkIndices = [0, 4, 5, 9, 10, 12];
    const startMark = Math.floor(this.rand() * landmarkIndices.length);
    for (let i = 0; i < 4; i += 1) {
      const idx = landmarkIndices[(startMark + i * 2) % landmarkIndices.length];
      const base = ring[idx];
      sparkPaths.push(this.makeBranch(base, cx + pw * 0.35, cy, 7 + this.rand() * 6));
    }

    const setPath = (group: SVGGElement, d: string, extraClass?: string) => {
      group.replaceChildren();
      if (!d) return;
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      if (extraClass) path.setAttribute('class', extraClass);
      group.appendChild(path);
    };

    const allBranches = sparkPaths.join(' ');
    setPath(arcInk, `${inkPaths.join(' ')} ${allBranches}`);
    setPath(arcRed, redPaths.join(' '));
    setPath(arcCyan, `${cyanPaths.join(' ')} ${allBranches}`);
    setPath(arcCore, corePaths.join(' '));

    // Add 3–4 crisp comic spark diamonds / tiny zaps floating near the bolt tips.
    arcSparks.replaceChildren();
    for (let i = 0; i < 4; i += 1) {
      const anchor = ring[Math.floor(this.rand() * n)];
      const sx = anchor.x + this.jitter(10);
      const sy = anchor.y + this.jitter(9);
      const r = 2.0 + this.rand() * 2.1;
      const poly = document.createElementNS(SVG_NS, 'polygon');
      const pts = `${sx.toFixed(1)},${(sy - r * 1.4).toFixed(1)} ${(sx + r).toFixed(1)},${sy.toFixed(1)} ${sx.toFixed(1)},${(sy + r * 1.4).toFixed(1)} ${(sx - r).toFixed(1)},${sy.toFixed(1)}`;
      poly.setAttribute('points', pts);
      poly.setAttribute('class', i % 2 === 0 ? 'rg-spark-cyan' : 'rg-spark-red');
      arcSparks.appendChild(poly);
    }
  }

  private makeBranch(origin: Point, centerX: number, centerY: number, length: number): string {
    // Point branch outward from the alert's visual center so sparks kick off the silhouette cleanly.
    const dx = origin.x - centerX;
    const dy = origin.y - centerY;
    const angle = Math.atan2(dy, dx) + this.jitter(0.55);
    const midX = origin.x + Math.cos(angle) * length * 0.52 + this.jitter(2.8);
    const midY = origin.y + Math.sin(angle) * length * 0.52 + this.jitter(2.8);
    const endX = origin.x + Math.cos(angle + this.jitter(0.4)) * length;
    const endY = origin.y + Math.sin(angle + this.jitter(0.4)) * length;
    return `M${origin.x.toFixed(1)} ${origin.y.toFixed(1)} L${midX.toFixed(1)} ${midY.toFixed(1)} L${endX.toFixed(1)} ${endY.toFixed(1)}`;
  }
}

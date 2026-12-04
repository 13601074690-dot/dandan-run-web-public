import gsap from 'gsap';

export type MilestoneVariant = 'burst' | 'compact';

/**
 * GSAP motion controller for the 1,000m milestone sticker (UI-03).
 *
 * Physics calibrated to the reference exclamation motion (00:00-00:06):
 * - Explosive radial whip overshoot (~1.42x axial stretch in 60ms)
 * - Elastic squash recoil + ~50ms staggered triangular base-dot pop
 * - Living tension hold (~1.08s) with subtle comic swell
 * - Crisp outward anticipation kick (~70ms) -> rapid whip-cut exit (~90ms)
 *
 * Zero Three.js dependency; works identically in `/` and `/ui.html`.
 */
export class MilestoneFx {
  private paused = false;
  private activeTimeline: gsap.core.Timeline | null = null;
  private activeElement: HTMLElement | null = null;

  constructor(private readonly isReduced: () => boolean) {}

  /** Attach & play the 1.65s high-tension choreography for a freshly mounted `.hj-sticker`. */
  play(el: HTMLElement, onComplete: () => void): void {
    this.stop();
    this.activeElement = el;

    const card = el.querySelector<HTMLElement>('.hj-card');
    const ghost = el.querySelector<HTMLElement>('.hj-plate-ghost');
    const tag = el.querySelector<HTMLElement>('.hj-sticker-tag');
    const flare = el.querySelector<HTMLElement>('.hj-card-flare i');
    const burstBg = el.querySelector<HTMLElement>('.hj-burst-bg');
    const gFill = el.querySelector<SVGGElement>('.hj-g-fill');
    const gBrush = el.querySelector<SVGGElement>('.hj-g-brush');
    const ring = el.querySelector<HTMLElement>('.hj-burst-ring');
    const sparks = Array.from(el.querySelectorAll<HTMLElement>('.hj-spark'));
    const marks = Array.from(el.querySelectorAll<SVGSVGElement>('.hj-mark'));

    if (this.isReduced()) {
      // Snap cleanly to readable settled pose under reduced-motion / layout fixtures.
      gsap.set([card, ghost, tag, burstBg, gFill, gBrush, ...marks].filter(Boolean), {
        clearProps: 'all',
        opacity: 1,
      });
      if (ring) gsap.set(ring, { opacity: 0 });
      if (sparks.length) gsap.set(sparks, { opacity: 0 });
      return;
    }

    const tl = gsap.timeline({
      paused: this.paused,
      onComplete: () => {
        if (this.activeTimeline === tl) {
          this.activeTimeline = null;
          this.activeElement = null;
        }
        onComplete();
      },
    });
    this.activeTimeline = tl;

    // --- 1. Main Card 3D Comic Slam (0.00 -> 0.28s) ---
    if (card) {
      gsap.set(card, {
        skewX: -5,
        scaleX: 1.52,
        scaleY: 0.42,
        y: -14,
        rotate: -10,
        rotateX: 26,
        opacity: 0,
        transformPerspective: 580,
        transformOrigin: '52% 62%',
      });
      tl.to(card, {
        scaleX: 0.90,
        scaleY: 1.24,
        y: 3,
        rotate: -0.5,
        rotateX: -6,
        opacity: 1,
        duration: 0.095,
        ease: 'power4.out',
      }, 0)
        .to(card, {
          scaleX: 1.07,
          scaleY: 0.91,
          y: -1,
          rotate: -3.5,
          rotateX: 2,
          duration: 0.08,
          ease: 'power2.inOut',
        }, 0.095)
        .to(card, {
          scaleX: 1,
          scaleY: 1,
          y: 0,
          rotate: -2,
          rotateX: 0,
          duration: 0.105,
          ease: 'back.out(1.6)',
        }, 0.175)
        // Living hold subtle float tension (0.28 -> 1.36s)
        .to(card, {
          scaleX: 1.02,
          scaleY: 1.025,
          y: -1.5,
          rotate: -2.6,
          duration: 1.08,
          ease: 'sine.inOut',
        }, 0.28)
        // Anticipation swell before exit (1.36 -> 1.44s)
        .to(card, {
          scaleX: 1.08,
          scaleY: 1.13,
          y: -3,
          rotate: -5.5,
          duration: 0.08,
          ease: 'power2.out',
        }, 1.36)
        // Crisp whip-tear snap out (1.44 -> 1.64s)
        .to(card, {
          scaleX: 0.44,
          scaleY: 0.13,
          x: 18,
          y: -12,
          rotate: 9,
          opacity: 0,
          duration: 0.20,
          ease: 'power4.in',
        }, 1.44);
    }

    // --- 2. Offset Print Ghost Plate (lags 25ms behind card for 3D comic pop) ---
    if (ghost) {
      gsap.set(ghost, { skewX: -5, scaleX: 1.4, scaleY: 0.4, x: -6, y: -8, rotate: -9, opacity: 0 });
      tl.to(ghost, {
        scaleX: 0.94,
        scaleY: 1.18,
        x: 6,
        y: 6,
        rotate: -1,
        opacity: 1,
        duration: 0.11,
        ease: 'power3.out',
      }, 0.025)
        .to(ghost, {
          scaleX: 1,
          scaleY: 1,
          x: 5,
          y: 5,
          rotate: -2,
          duration: 0.14,
          ease: 'back.out(1.4)',
        }, 0.135)
        .to(ghost, {
          scaleX: 1.06,
          scaleY: 1.10,
          x: 7,
          y: 3,
          rotate: -5,
          duration: 0.08,
          ease: 'power2.out',
        }, 1.36)
        .to(ghost, {
          scaleX: 0.4,
          scaleY: 0.12,
          x: 24,
          y: -10,
          opacity: 0,
          duration: 0.19,
          ease: 'power4.in',
        }, 1.44);
    }

    // --- 3. Card Diagonal Gloss Slash ---
    if (flare) {
      tl.fromTo(flare,
        { xPercent: -135, opacity: 0.92 },
        { xPercent: 165, opacity: 0, duration: 0.28, ease: 'power2.out' },
        0.09,
      );
    }

    // --- 4. Top Shoulder Street Tag (Variant A: burst) ---
    if (tag) {
      gsap.set(tag, { scaleX: 0.3, scaleY: 0.6, y: 6, rotate: -8, opacity: 0, transformOrigin: '20% 100%' });
      tl.to(tag, {
        scaleX: 1.12,
        scaleY: 1.1,
        y: -2,
        rotate: -2,
        opacity: 1,
        duration: 0.12,
        ease: 'back.out(2.2)',
      }, 0.11)
        .to(tag, { scaleX: 1, scaleY: 1, y: 0, rotate: -3, duration: 0.10, ease: 'power2.out' }, 0.23)
        .to(tag, { scale: 1.12, y: -4, duration: 0.07, ease: 'power2.out' }, 1.36)
        .to(tag, { scaleX: 0.2, scaleY: 0.1, y: -12, opacity: 0, duration: 0.14, ease: 'power3.in' }, 1.43);
    }

    // --- 5. Clean 2-Layer Starburst (solid core + slightly offset hollow broken-ink brush) ---
    if (burstBg) {
      const origin = { svgOrigin: '140 57' };
      const layers = [
        { node: gFill, delay: 0.015, startScale: 0.22, startRot: -12, overScale: 1.15, overRot: 2.5, endRot: 0 },
        { node: gBrush, delay: 0.048, startScale: 0.34, startRot: 12, overScale: 1.19, overRot: -3.5, endRot: 0.8 },
      ];

      for (const l of layers) {
        if (!l.node) continue;
        gsap.set(l.node, { ...origin, scale: l.startScale, rotation: l.startRot, opacity: 0 });
        tl.to(l.node, {
          ...origin,
          scale: l.overScale,
          rotation: l.overRot,
          opacity: 1,
          duration: 0.125,
          ease: 'power4.out',
        }, l.delay)
          .to(l.node, {
            ...origin,
            scale: 0.96,
            rotation: l.endRot - 1.2,
            duration: 0.10,
            ease: 'power2.inOut',
          }, l.delay + 0.125)
          .to(l.node, {
            ...origin,
            scale: 1,
            rotation: l.endRot,
            duration: 0.09,
            ease: 'power2.out',
          }, l.delay + 0.225)
          .to(l.node, {
            ...origin,
            scale: 1.03,
            rotation: l.endRot + (l.overRot > 0 ? 1.8 : -1.8),
            duration: 1.02,
            ease: 'sine.inOut',
          }, l.delay + 0.315)
          .to(l.node, {
            ...origin,
            scale: 1.13,
            rotation: l.endRot + (l.overRot > 0 ? 5.5 : -5.5),
            duration: 0.075,
            ease: 'power2.out',
          }, 1.35)
          .to(l.node, {
            ...origin,
            scale: 0.16,
            rotation: l.startRot,
            opacity: 0,
            duration: 0.16,
            ease: 'power4.in',
          }, 1.425);
      }
    }

    // --- 6. Impact Shockwave Speed Ring (both variants) ---
    if (ring) {
      gsap.set(ring, { scale: 0.42, opacity: 0.95, transformOrigin: '50% 50%' });
      tl.to(ring, {
        scale: 1.32,
        opacity: 0,
        duration: 0.34,
        ease: 'power3.out',
      }, 0.03);
    }

    // --- 7. Radial Sparks & Speed Needles ---
    sparks.forEach((spark, idx) => {
      const angDeg = Number(spark.dataset.angle ?? idx * 45);
      const dist = Number(spark.dataset.dist ?? 56);
      const rad = (angDeg * Math.PI) / 180;
      const dx = Math.cos(rad) * dist;
      const dy = Math.sin(rad) * dist;
      const delay = 0.035 + (idx % 4) * 0.018;
      gsap.set(spark, {
        x: dx * 0.22,
        y: dy * 0.22,
        rotate: angDeg,
        scaleX: 0.3,
        scaleY: 0.4,
        opacity: 0,
      });
      tl.to(spark, {
        x: dx,
        y: dy,
        scaleX: 1.25,
        scaleY: 1,
        opacity: 1,
        duration: 0.14,
        ease: 'power4.out',
      }, delay)
        .to(spark, {
          x: dx * 1.18,
          y: dy * 1.18,
          scaleX: 0.25,
          scaleY: 0.15,
          opacity: 0,
          duration: 0.24,
          ease: 'power2.in',
        }, delay + 0.14);
    });

    // --- 8. Four White Black-Outlined Exclamation Marks (Reference Physics!) ---
    // Order in DOM: left inner (0), left outer (1), right inner (2), right outer (3)
    const configs = [
      { base: -23, dir: -1, delay: 0.055, exitAt: 1.34 },
      { base: -50, dir: -1, delay: 0.105, exitAt: 1.30 },
      { base: 23, dir: 1, delay: 0.075, exitAt: 1.36 },
      { base: 48, dir: 1, delay: 0.125, exitAt: 1.32 },
    ];

    marks.forEach((mark, idx) => {
      const cfg = configs[idx] ?? configs[0];
      const shaft = mark.querySelector<SVGElement>('.hj-mark-shaft');
      const dot = mark.querySelector<SVGElement>('.hj-mark-dot');

      // Whole mark carries radial whip-overshoot -> squash recoil -> tension hold -> anticipation -> snap-cut
      gsap.set(mark, {
        rotate: cfg.base * 0.55,
        scaleX: 0.42,
        scaleY: 0.08,
        y: 12,
        opacity: 0,
        transformOrigin: '50% 96%',
      });

      // Beat 1 (60ms): Explosive directional whip stretch (~1.42x!)
      tl.to(mark, {
        rotate: cfg.base + cfg.dir * 13,
        scaleX: 0.78,
        scaleY: 1.44,
        y: -5,
        opacity: 1,
        duration: 0.062,
        ease: 'power4.out',
      }, cfg.delay)
        // Beat 2 (75ms): Elastic squash recoil & angular counter-swing
        .to(mark, {
          rotate: cfg.base - cfg.dir * 6,
          scaleX: 1.15,
          scaleY: 0.82,
          y: 2,
          duration: 0.078,
          ease: 'power2.inOut',
        }, cfg.delay + 0.062)
        // Beat 3 (85ms): Rebound fan settle
        .to(mark, {
          rotate: cfg.base + cfg.dir * 2.5,
          scaleX: 0.97,
          scaleY: 1.07,
          y: -1,
          duration: 0.075,
          ease: 'power2.out',
        }, cfg.delay + 0.14)
        .to(mark, {
          rotate: cfg.base,
          scaleX: 1,
          scaleY: 1,
          y: 0,
          duration: 0.07,
          ease: 'power2.out',
        }, cfg.delay + 0.215)
        // Beat 4 (Living tension hold)
        .to(mark, {
          rotate: cfg.base + cfg.dir * 2.5,
          scaleY: 1.045,
          y: -1.5,
          duration: Math.max(0.4, cfg.exitAt - (cfg.delay + 0.285)),
          ease: 'sine.inOut',
        }, cfg.delay + 0.285)
        // Beat 5 (70ms): Reference-style outward anticipation swell right before exit!
        .to(mark, {
          rotate: cfg.base + cfg.dir * 10,
          scaleX: 0.86,
          scaleY: 1.20,
          y: -5,
          duration: 0.07,
          ease: 'power2.out',
        }, cfg.exitAt)
        // Beat 6 (90ms): Rapid snap-cut collapse back into root (no mushy fade!)
        .to(mark, {
          rotate: cfg.base + cfg.dir * 14,
          scaleX: 0.34,
          scaleY: 0.04,
          y: 8,
          opacity: 0,
          duration: 0.09,
          ease: 'power4.in',
        }, cfg.exitAt + 0.07);

      // Independent shaft crispness & 50ms-staggered base-dot pop (directly from reference 2.15s->2.20s!)
      if (shaft) {
        gsap.set(shaft, { transformOrigin: '50% 95%' });
      }
      if (dot) {
        gsap.set(dot, {
          scale: 0.12,
          y: 5,
          opacity: 0,
          transformOrigin: '50% 50%',
        });
        tl.to(dot, {
          scale: 1.34,
          y: -2,
          opacity: 1,
          duration: 0.068,
          ease: 'back.out(2.6)',
        }, cfg.delay + 0.05)
          .to(dot, {
            scale: 1,
            y: 0,
            duration: 0.08,
            ease: 'power2.out',
          }, cfg.delay + 0.118)
          .to(dot, {
            scale: 1.22,
            y: -1,
            duration: 0.065,
            ease: 'power2.out',
          }, cfg.exitAt)
          .to(dot, {
            scale: 0.1,
            y: 4,
            opacity: 0,
            duration: 0.08,
            ease: 'power4.in',
          }, cfg.exitAt + 0.065);
      }
    });
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.activeTimeline?.paused(paused);
  }

  stop(): void {
    this.activeTimeline?.kill();
    this.activeTimeline = null;
    this.activeElement = null;
  }

  /** Expose active timeline progress for deterministic frame inspection in preview capture. */
  get active(): HTMLElement | null {
    return this.activeElement;
  }
}

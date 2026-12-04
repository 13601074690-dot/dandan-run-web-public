import gsap from 'gsap';

export type RunnerPersona = 'nannan' | 'lulu' | 'tete';
export type MetricChannel = 'score' | 'distance';
export type ImpactTier = 'minor' | 'major';

interface PersonaMotionSpec {
  pulseEase: string;
  majorEase: string;
  tickY: number;
  tickZ: number;
  tickYaw: number;
  tickTilt: number;
  majorY: number;
  majorZ: number;
  majorYaw: number;
  majorTilt: number;
  majorScale: number;
  squashX: number;
  squashY: number;
  boardKickX: number;
  boardKickY: number;
  boardKickRot: number;
}

const PERSONA_MOTION: Record<RunnerPersona, PersonaMotionSpec> = {
  // 氮氮：极寒裂晶 · 脆裂急弹，顺右前上方透视切出
  nannan: {
    pulseEase: 'back.out(2.6)',
    majorEase: 'back.out(2.2)',
    tickY: -2.2,
    tickZ: 7,
    tickYaw: -4.5,
    tickTilt: -1.1,
    majorY: -7,
    majorZ: 28,
    majorYaw: -18,
    majorTilt: -3.6,
    majorScale: 1.09,
    squashX: 0.97,
    squashY: 1.04,
    boardKickX: -2.4,
    boardKickY: -1.8,
    boardKickRot: -1.6,
  },
  // 鲁鲁：重炮爆破 · 炮口后座压进再沿纵深猛击弹射
  lulu: {
    pulseEase: 'back.out(2.8)',
    majorEase: 'elastic.out(1.1, 0.42)',
    tickY: -2.4,
    tickZ: 8,
    tickYaw: -5.5,
    tickTilt: 1.3,
    majorY: -8.5,
    majorZ: 34,
    majorYaw: -21,
    majorTilt: 4.5,
    majorScale: 1.11,
    squashX: 1.08,
    squashY: 0.92,
    boardKickX: -3.5,
    boardKickY: 1.4,
    boardKickRot: 2.0,
  },
  // 特特：剧毒乙烯基 · 橡胶回弹 + 沿 1:2.8 纵深叠层波浪错拍跟进
  tete: {
    pulseEase: 'back.out(2.5)',
    majorEase: 'elastic.out(1.12, 0.38)',
    tickY: -2.1,
    tickZ: 7.5,
    tickYaw: -5,
    tickTilt: -1.2,
    majorY: -7.5,
    majorZ: 30,
    majorYaw: -19,
    majorTilt: 3.8,
    majorScale: 1.09,
    squashX: 1.11,
    squashY: 0.89,
    boardKickX: 2.2,
    boardKickY: 2.0,
    boardKickRot: -1.6,
  },
};

function isReducedMotion(): boolean {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * UI-01 分数 & 米数双独立背板纵深动效控制器。
 * - 所有位移与挤出拉伸均使用绝对上限值与零负过冲回弹，杜绝连续跳分滚雪球偏移。
 * - 支持大加分时右侧绿色 "+得分" 弹出 → 停留辨识 → 飞入数字消失并触发 3D 纵深冲屏融合。
 */
export class HudMetricFx {
  private readonly scorePlate: HTMLElement;
  private readonly distancePlate: HTMLElement;
  private readonly scoreBoard: HTMLElement | null;
  private readonly distanceBoard: HTMLElement | null;
  private readonly gainLayer: HTMLElement | null;
  private readonly activeAnims = new Set<gsap.core.Animation>();
  private readonly activeGains = new Set<HTMLElement>();
  private runner: RunnerPersona = 'nannan';
  private paused = false;
  private tickCooldownUntil = 0;
  private majorScoreBusyUntil = 0;
  private lastImpactAt: Record<MetricChannel, number> = { score: 0, distance: 0 };
  private gainSlot = 0;

  constructor(
    private readonly hud: HTMLElement,
    private readonly scoreEl: HTMLElement,
    private readonly distanceEl: HTMLElement,
  ) {
    this.scorePlate = this.scoreEl.parentElement as HTMLElement;
    this.distancePlate = this.distanceEl.parentElement as HTMLElement;
    this.scoreBoard = this.scorePlate.querySelector('.hud-plate-board--score');
    this.distanceBoard = this.distancePlate.querySelector('.hud-plate-board--distance');
    this.gainLayer = this.scorePlate.querySelector('.hud-score-gain-layer');
  }

  setRunner(id?: string): void {
    const next: RunnerPersona = id === 'lulu' || id === 'tete' ? id : 'nannan';
    const changed = next !== this.runner;
    this.runner = next;
    if (changed && !this.hud.classList.contains('hidden') && !isReducedMotion()) {
      this.playEntrance();
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    for (const anim of this.activeAnims) {
      if (paused) anim.pause();
      else anim.resume();
    }
  }

  playEntrance(): void {
    if (isReducedMotion()) {
      this.clearAllTransforms();
      return;
    }
    const spec = PERSONA_MOTION[this.runner];
    this.killAnimations();

    const animateBoardIn = (board: HTMLElement | null, delay: number) => {
      if (!board) return;
      this.track(
        gsap.fromTo(
          board,
          { x: -8, y: -3, scale: 0.88, rotation: -2.5 },
          {
            x: 0,
            y: 0,
            scale: 1,
            rotation: 0,
            duration: 0.44,
            delay,
            ease: spec.pulseEase,
            clearProps: 'transform',
          },
        ),
      );
    };

    animateBoardIn(this.scoreBoard, 0);
    animateBoardIn(this.distanceBoard, 0.08);

    const tl = gsap.timeline();
    tl.fromTo(
      this.scoreEl,
      { transformPerspective: 400, y: -8, z: 30, rotateY: spec.majorYaw - 6, rotateZ: spec.majorTilt, scaleX: 1.08, scaleY: 0.93, force3D: true },
      { transformPerspective: 400, y: 0, z: 0, rotateY: 0, rotateZ: 0, scaleX: 1, scaleY: 1, duration: 0.5, ease: spec.majorEase, force3D: true, clearProps: 'transform' },
      0.03,
    ).fromTo(
      this.distanceEl,
      { transformPerspective: 400, y: -6, z: 22, rotateY: spec.majorYaw * 0.72, scaleX: 1.06, scaleY: 0.94, force3D: true },
      { transformPerspective: 400, y: 0, z: 0, rotateY: 0, scaleX: 1, scaleY: 1, duration: 0.44, ease: spec.pulseEase, force3D: true, clearProps: 'transform' },
      0.11,
    );
    this.track(tl);

    this.animateBoardSlices(this.scoreBoard, 'minor');
    this.animateBoardSlices(this.distanceBoard, 'minor');
    this.fireShards(this.scorePlate, 'minor');
  }

  /**
   * 平时跑步 +1 与单枚小金币的轻幅度节拍微弹：
   * - 固定冷却（150ms），大突破播放期间自动礼让不打断；
   * - 严格锁死目标幅度与零负过冲回弹，绝不产生累加漂移。
   */
  pulseScoreTick(delta: number): void {
    if (this.paused || this.hud.classList.contains('hidden') || isReducedMotion()) return;
    const now = performance.now();
    if (now < this.majorScoreBusyUntil || now < this.tickCooldownUntil) return;
    this.tickCooldownUntil = now + 150;

    const spec = PERSONA_MOTION[this.runner];
    const isCoin = delta >= 8;
    const amp = isCoin ? 1.25 : 1.0;

    gsap.killTweensOf(this.scoreEl);
    const tl = gsap.timeline();
    tl.to(this.scoreEl, {
      transformPerspective: 400,
      y: spec.tickY * amp,
      z: spec.tickZ * amp,
      rotateY: spec.tickYaw * amp,
      rotateZ: spec.tickTilt * amp,
      scaleX: 1 + 0.02 * amp,
      scaleY: 1 + 0.032 * amp,
      duration: 0.075,
      ease: 'power2.out',
      force3D: true,
    }).to(this.scoreEl, {
      transformPerspective: 400,
      y: 0,
      z: 0,
      rotateY: 0,
      rotateZ: 0,
      scaleX: 1,
      scaleY: 1,
      duration: 0.2,
      ease: 'power2.out',
      force3D: true,
      clearProps: 'transform',
    });
    this.track(tl);

    this.kickBoard(this.scoreBoard, 0.35 * amp);
    this.stretchDepth(this.scorePlate, isCoin ? 2.5 : 1.8);
  }

  /**
   * 加分时在分数右侧弹出绿色 "+得分"，停留一拍后飞入分数中消失并触发累加回调。
   * `compact = true` 用于极限闪避等几十点小值加分，字号更精巧、融合更快。
   */
  spawnScoreGain(amount: number, onAbsorb: (absorbed: number) => void, compact = false): void {
    const cleanAmount = Math.max(1, Math.round(amount));
    if (this.hud.classList.contains('hidden') || isReducedMotion() || !this.gainLayer) {
      onAbsorb(cleanAmount);
      return;
    }

    const badge = document.createElement('span');
    badge.className = compact ? 'hud-score-gain is-compact' : 'hud-score-gain';
    badge.textContent = `+${cleanAmount.toLocaleString('en-US')}`;

    // 紧贴当前分数最右一位数字出现，同时限制在视口安全区内
    const scoreWidth = this.scoreEl.offsetWidth || 64;
    const plateWidth = this.scorePlate.clientWidth || 220;
    const leftPx = Math.min(scoreWidth + 8, Math.max(46, plateWidth - 4));
    const slotOffset = (this.gainSlot % 3) * (compact ? -10 : -13);
    this.gainSlot++;
    badge.style.left = `${leftPx}px`;
    badge.style.marginTop = `${(compact ? -13 : -16) + slotOffset}px`;

    this.gainLayer.appendChild(badge);
    this.activeGains.add(badge);

    let absorbed = false;
    const commitAbsorb = () => {
      if (absorbed) return;
      absorbed = true;
      onAbsorb(cleanAmount);
    };

    const tl = gsap.timeline({
      onComplete: () => {
        commitAbsorb();
        badge.remove();
        this.activeGains.delete(badge);
      },
    });

    const holdSec = compact ? 0.18 : 0.28;
    const absorbAt = compact ? 0.36 : 0.52;
    tl.fromTo(
      badge,
      { x: compact ? 12 : 18, y: 4, scale: 0.45, opacity: 0 },
      { x: 0, y: -4, scale: compact ? 1.12 : 1.15, opacity: 1, duration: 0.12, ease: 'back.out(2.4)', force3D: true },
    )
      .to(badge, {
        x: 2,
        y: -6,
        scale: 1.0,
        duration: holdSec,
        ease: 'power1.out',
        force3D: true,
      })
      .to(badge, {
        x: -24,
        y: 1,
        scale: 0.36,
        opacity: 0,
        duration: compact ? 0.14 : 0.18,
        ease: 'power3.in',
        force3D: true,
      })
      .call(commitAbsorb, undefined, absorbAt);

    this.track(tl);
  }

  /**
   * 每 1000 分 / 大加分融合 / 米数里程碑触发的强力 3D 纵深冲屏突破（分数板与米数板各自独立响应）。
   */
  impact(channel: MetricChannel, tier: ImpactTier): void {
    if (this.paused || this.hud.classList.contains('hidden') || isReducedMotion()) return;
    const now = performance.now();
    if (now - this.lastImpactAt[channel] < 110 && tier !== 'major') return;
    this.lastImpactAt[channel] = now;

    const spec = PERSONA_MOTION[this.runner];
    const isScore = channel === 'score';
    const target = isScore ? this.scoreEl : this.distanceEl;
    const plate = isScore ? this.scorePlate : this.distancePlate;
    const board = isScore ? this.scoreBoard : this.distanceBoard;
    const isMajor = tier === 'major';
    const power = isMajor ? 1.0 : 0.7;

    if (isScore && isMajor) {
      this.majorScoreBusyUntil = now + 480;
    }

    gsap.killTweensOf(target);
    const tl = gsap.timeline();
    tl.to(target, {
      transformPerspective: 400,
      y: spec.majorY * power,
      z: spec.majorZ * power,
      rotateY: spec.majorYaw * power,
      rotateX: 5.5 * power,
      rotateZ: spec.majorTilt * power,
      scaleX: 1 + (spec.majorScale - 1) * power,
      scaleY: 1 + (spec.majorScale - 1) * power,
      duration: 0.105,
      ease: 'power3.out',
      force3D: true,
    })
      .to(target, {
        transformPerspective: 400,
        y: 2.0 * power,
        z: -5 * power,
        rotateY: -spec.majorYaw * 0.25 * power,
        rotateX: -2,
        rotateZ: -spec.majorTilt * 0.32 * power,
        scaleX: spec.squashX,
        scaleY: spec.squashY,
        duration: 0.105,
        ease: 'power2.inOut',
        force3D: true,
      })
      .to(target, {
        transformPerspective: 400,
        y: 0,
        z: 0,
        rotateY: 0,
        rotateX: 0,
        rotateZ: 0,
        scaleX: 1,
        scaleY: 1,
        duration: isMajor ? 0.38 : 0.3,
        ease: spec.majorEase,
        force3D: true,
        clearProps: 'transform',
      });
    this.track(tl);

    this.kickBoard(board, isMajor ? 1.05 : 0.65);
    this.stretchDepth(plate, isMajor ? 5.5 : 3.4);
    this.animateBoardSlices(board, tier);

    if (isMajor && board) {
      const echo = this.activeSvg(board)?.querySelector<SVGElement>('.hsb-echo');
      if (echo) {
        gsap.killTweensOf(echo);
        this.track(
          gsap.fromTo(
            echo,
            { scale: 0.96, opacity: 0.9, transformOrigin: '42% 50%' },
            { scale: 1.11, opacity: 0, duration: 0.4, ease: 'power2.out', clearProps: 'transform,opacity' },
          ),
        );
      }
    }

    this.fireShards(plate, tier);
  }

  reset(): void {
    this.paused = false;
    this.tickCooldownUntil = 0;
    this.majorScoreBusyUntil = 0;
    this.lastImpactAt = { score: 0, distance: 0 };
    this.gainSlot = 0;
    this.killAnimations();
    this.clearAllTransforms();
  }

  dispose(): void {
    this.reset();
  }

  private activeSvg(board: HTMLElement | null): SVGSVGElement | null {
    return board?.querySelector<SVGSVGElement>(`.hsb-svg--${this.runner}`) ?? null;
  }

  private kickBoard(board: HTMLElement | null, mult: number): void {
    if (!board) return;
    const spec = PERSONA_MOTION[this.runner];
    gsap.killTweensOf(board);
    const btl = gsap.timeline();
    btl
      .to(board, {
        x: spec.boardKickX * mult,
        y: spec.boardKickY * mult,
        rotation: spec.boardKickRot * mult,
        scale: 1 + 0.032 * mult,
        duration: 0.085,
        ease: 'power2.out',
      })
      .to(board, {
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
        duration: mult > 0.8 ? 0.34 : 0.22,
        ease: mult > 0.8 ? spec.pulseEase : 'power2.out',
        clearProps: 'transform',
      });
    this.track(btl);
  }

  /** 背板叠片与 1:2.8 纵深导流翼呼吸咬合（仅作用于当前触发通道的独立背板） */
  private animateBoardSlices(board: HTMLElement | null, tier: ImpactTier): void {
    const svg = this.activeSvg(board);
    if (!svg) return;
    const spec = PERSONA_MOTION[this.runner];
    const slices = svg.querySelectorAll<SVGGElement>('.hsb-slice-anim');
    const fins = svg.querySelector<SVGGElement>('.hsb-depth-fins');
    const power = tier === 'major' ? 1.25 : 0.8;
    const dir = this.runner === 'lulu' ? -1 : 1;

    slices.forEach((slice, i) => {
      gsap.killTweensOf(slice);
      const step = i === 0 ? 1.0 : i === 1 ? 0.65 : 0.35;
      const stl = gsap.timeline({ delay: this.runner === 'tete' ? i * 0.022 : 0 });
      stl
        .to(slice, {
          x: dir * 1.35 * step * power,
          y: dir * 3.78 * step * power,
          duration: 0.085,
          ease: 'power2.out',
        })
        .to(slice, {
          x: 0,
          y: 0,
          duration: 0.32,
          ease: spec.pulseEase,
          clearProps: 'transform',
        });
      this.track(stl);
    });

    if (fins) {
      gsap.killTweensOf(fins);
      const ftl = gsap.timeline();
      ftl
        .to(fins, {
          x: dir * 1.8 * power,
          y: dir * 5.0 * power,
          duration: 0.09,
          ease: 'power2.out',
        })
        .to(fins, {
          x: 0,
          y: 0,
          duration: 0.34,
          ease: spec.pulseEase,
          clearProps: 'transform',
        });
      this.track(ftl);
    }
  }

  /**
   * 绝对安全的挤出墙厚度弹性拉伸：
   * - 仅驱动独立叠加变量 --metric-depth-add（严格限制在 [0, 6]px，绝不读取计算样式叠加，绝不用 elastic 负过冲）；
   * - margin-bottom 绑定静态基准，绝不引起任何布局跳动或偏移漂移。
   */
  private stretchDepth(plate: HTMLElement, addPx: number): void {
    const clamped = Math.max(0, Math.min(6, addPx));
    const clampedX = Number((clamped / 2.8).toFixed(2));
    gsap.killTweensOf(plate);
    const dtl = gsap.timeline();
    dtl
      .to(plate, {
        '--metric-depth-add': `${clamped.toFixed(1)}px`,
        '--metric-depth-add-x': `${clampedX.toFixed(2)}px`,
        duration: 0.085,
        ease: 'power2.out',
      })
      .to(plate, {
        '--metric-depth-add': '0px',
        '--metric-depth-add-x': '0px',
        duration: clamped >= 4 ? 0.34 : 0.22,
        ease: 'power3.out',
        clearProps: '--metric-depth-add,--metric-depth-add-x',
      });
    this.track(dtl);
  }

  /** 碎片严格沿右前上方（-42° ~ +18°）数字消失纵深射出 */
  private fireShards(plate: HTMLElement, tier: ImpactTier): void {
    const shards = plate.querySelectorAll<HTMLElement>('.hud-metric-burst i');
    if (shards.length === 0) return;
    const spread = tier === 'major' ? 1.3 : 0.95;

    shards.forEach((shard, index) => {
      gsap.killTweensOf(shard);
      const frac = shards.length > 1 ? index / (shards.length - 1) : 0.5;
      const angle = (-42 + frac * 60) * (Math.PI / 180);
      const dist = (20 + (index % 3) * 11) * spread;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const spin = (index % 2 === 0 ? 1 : -1) * (18 + index * 9);

      const stl = gsap.timeline({ delay: index * 0.02 });
      stl
        .fromTo(
          shard,
          { x: 0, y: 0, scale: 0.25, rotation: -spin * 0.3, opacity: 0 },
          {
            x: dx * 0.45,
            y: dy * 0.45,
            scale: tier === 'major' ? 1.18 : 0.95,
            rotation: spin * 0.4,
            opacity: 1,
            duration: 0.12,
            ease: 'power2.out',
          },
        )
        .to(shard, {
          x: dx,
          y: dy,
          scale: 0.3,
          rotation: spin,
          opacity: 0,
          duration: 0.24,
          ease: 'power2.in',
        });
      this.track(stl);
    });
  }

  private track(anim: gsap.core.Animation): void {
    this.activeAnims.add(anim);
    if (this.paused) anim.pause();
    void anim.then(() => {
      this.activeAnims.delete(anim);
    });
  }

  private killAnimations(): void {
    for (const anim of this.activeAnims) anim.kill();
    this.activeAnims.clear();
    for (const badge of this.activeGains) badge.remove();
    this.activeGains.clear();
    gsap.killTweensOf([this.scoreEl, this.distanceEl, this.scoreBoard, this.distanceBoard]);
    for (const board of [this.scoreBoard, this.distanceBoard]) {
      if (!board) continue;
      gsap.killTweensOf(board.querySelectorAll('.hsb-slice-anim, .hsb-depth-fins, .hsb-echo'));
    }
    for (const plate of [this.scorePlate, this.distancePlate]) {
      gsap.killTweensOf(plate);
      gsap.killTweensOf(plate.querySelectorAll('.hud-metric-burst i'));
    }
  }

  private clearAllTransforms(): void {
    gsap.set([this.scoreEl, this.distanceEl], { clearProps: 'transform' });
    for (const board of [this.scoreBoard, this.distanceBoard]) {
      if (!board) continue;
      gsap.set(board, { clearProps: 'transform,opacity' });
      const svgNodes = board.querySelectorAll('.hsb-slice-anim, .hsb-depth-fins, .hsb-echo');
      if (svgNodes.length) gsap.set(svgNodes, { clearProps: 'transform,opacity' });
    }
    for (const plate of [this.scorePlate, this.distancePlate]) {
      plate.style.removeProperty('--metric-depth-add');
      plate.style.removeProperty('--metric-depth-add-x');
      const shards = plate.querySelectorAll<HTMLElement>('.hud-metric-burst i');
      if (shards.length) gsap.set(shards, { clearProps: 'transform,opacity' });
    }
  }
}

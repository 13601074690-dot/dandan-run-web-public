/**
 * v0.15 "ink glass" art kit, after INKWAVE's UI language (DOM + inline SVG,
 * no raster): chunky two-weight icons, a seeded two-tone ink splat for logos
 * and screen headings, click ink bursts, and a spring-driven focus ring that
 * only appears for keyboard / gamepad style navigation.
 *
 * Everything here is presentation. Game state, timing and input semantics stay
 * in MenuUi / Hud / GameApp.
 */

const stroke = (width: number) =>
  `fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;

/** 24×24 icons; `currentColor` is the ink, `.ink-fa` paths take the accent. */
export const ICON = {
  run: `<svg viewBox="0 0 24 24" ${stroke(2.8)} aria-hidden="true">
    <circle cx="15.7" cy="4.3" r="2.6" fill="currentColor" stroke="none"/>
    <path d="M12.3 8.5 9 13.3l4.2 2.3-2.3 5.6"/><path d="m12.3 8.5 4.5 3.6 3.6-1.5"/>
    <path d="M9.7 12.2 5 11"/><path d="m8.6 16.6-3.9 3.9"/>
  </svg>`,
  roster: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="16.4" cy="8.7" r="2.9" opacity=".5"/>
    <path d="M14.6 13.6c.6-.2 1.2-.3 1.9-.3 2.8 0 4.5 2 4.9 6.1h-5.5c-.2-2.4-.6-4.2-1.3-5.8Z" opacity=".5"/>
    <circle cx="8.6" cy="7.9" r="3.6"/>
    <path d="M2.4 19.6c.5-4.3 2.7-6.6 6.2-6.6s5.7 2.3 6.2 6.6Z"/>
  </svg>`,
  home: `<svg viewBox="0 0 24 24" ${stroke(2.8)} aria-hidden="true">
    <path d="M3.6 11.2 12 4l8.4 7.2"/><path d="M6.1 9.6v10.2h11.8V9.6"/>
    <path d="M10 19.8v-4.9h4v4.9" fill="currentColor"/>
  </svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path fill-rule="evenodd" d="M10.3 2.6h3.4l.6 2.6c.7.2 1.4.5 2 .9l2.3-1.4 2.4 2.4-1.4 2.3c.4.6.7 1.3.9 2l2.6.6v3.4l-2.6.6c-.2.7-.5 1.4-.9 2l1.4 2.3-2.4 2.4-2.3-1.4c-.6.4-1.3.7-2 .9l-.6 2.6h-3.4l-.6-2.6c-.7-.2-1.4-.5-2-.9l-2.3 1.4-2.4-2.4 1.4-2.3c-.4-.6-.7-1.3-.9-2l-2.6-.6v-3.4l2.6-.6c.2-.7.5-1.4.9-2L4.6 7.1 7 4.7l2.3 1.4c.6-.4 1.3-.7 2-.9ZM12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z"/>
  </svg>`,
  soundOn: `<svg class="sound-on" viewBox="0 0 24 24" ${stroke(2.6)} aria-hidden="true">
    <path d="M3.8 9.3h3.5l4.9-4.2v13.8l-4.9-4.2H3.8Z" fill="currentColor"/>
    <path d="M15.8 9.1a4.1 4.1 0 0 1 0 5.8M18.5 6.4a8 8 0 0 1 0 11.2"/>
  </svg>`,
  soundOff: `<svg class="sound-off" viewBox="0 0 24 24" ${stroke(2.6)} aria-hidden="true">
    <path d="M3.8 9.3h3.5l4.9-4.2v13.8l-4.9-4.2H3.8Z" fill="currentColor"/>
    <path d="m15.6 9.5 5 5M20.6 9.5l-5 5"/>
  </svg>`,
  back: `<svg viewBox="0 0 24 24" ${stroke(3.4)} aria-hidden="true"><path d="M14.6 5.2 7.8 12l6.8 6.8"/></svg>`,
  close: `<svg viewBox="0 0 24 24" ${stroke(3.6)} aria-hidden="true"><path d="M6.6 6.6 17.4 17.4M17.4 6.6 6.6 17.4"/></svg>`,
  next: `<svg viewBox="0 0 24 24" ${stroke(3.4)} aria-hidden="true"><path d="M9.4 5.2 16.2 12l-6.8 6.8"/></svg>`,
  go: `<svg viewBox="0 0 24 24" ${stroke(3.2)} aria-hidden="true"><path d="M4.6 12h13.2M12.6 6.4 18.2 12l-5.6 5.6"/></svg>`,
  jump: `<svg viewBox="0 0 24 24" ${stroke(2.8)} aria-hidden="true">
    <path d="M12 16.6V5.6"/><path d="m6.9 10.4 5.1-5.2 5.1 5.2"/><path d="M5 20.2h14"/>
  </svg>`,
  roll: `<svg viewBox="0 0 24 24" ${stroke(2.8)} aria-hidden="true">
    <path d="M18.8 12.8a6.9 6.9 0 1 1-2.1-5.6"/><path d="M19.4 3.9v4.2h-4.2"/>
    <circle cx="12" cy="12.6" r="2.3" fill="currentColor" stroke="none"/>
  </svg>`,
} as const;

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n = (value: number) => value.toFixed(1);

/** Closed Catmull-Rom loop through wobbly radial samples: a round ink blob. */
function blobPath(cx: number, cy: number, rx: number, ry: number, rand: Rng, lobes = 5, wobble = 0.12, count = 16): string {
  const phase = rand() * Math.PI * 2;
  const points: Array<[number, number]> = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const radius = 1 + Math.sin(angle * lobes + phase) * wobble + (rand() - 0.5) * wobble;
    points.push([cx + Math.cos(angle) * rx * radius, cy + Math.sin(angle) * ry * radius]);
  }
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let index = 0; index < count; index += 1) {
    const p0 = points[(index - 1 + count) % count];
    const p1 = points[index];
    const p2 = points[(index + 1) % count];
    const p3 = points[(index + 2) % count];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return `${d}Z`;
}

/** A hanging drip: neck from the blob edge, round bulb at the end. */
function dripPath(x: number, y: number, width: number, length: number): string {
  const half = width * 0.5;
  const neck = width * 0.3;
  const bulb = width * 0.38;
  const end = y + length;
  return `M${n(x - half)} ${n(y - 8)}C${n(x - half)} ${n(y + length * 0.5)} ${n(x - neck)} ${n(y + length * 0.78)} ${n(x - bulb)} ${n(end)}`
    + `A${n(bulb)} ${n(bulb)} 0 1 0 ${n(x + bulb)} ${n(end)}`
    + `C${n(x + neck)} ${n(y + length * 0.78)} ${n(x + half)} ${n(y + length * 0.5)} ${n(x + half)} ${n(y - 8)}Z`;
}

export type SplatVariant = 'start' | 'lobby' | 'head';

/**
 * Seeded two-tone ink splat (INKWAVE logo grammar): an accent blob over a
 * second-colour blob, one hard ink offset under both, three drips and a few
 * droplets. Colours come from CSS (`--splat-a`, `--splat-b`), so the same
 * mark re-inks itself per character.
 */
export function inkSplat(variant: SplatVariant, seed = 0x5eed): string {
  const rand = mulberry32(seed + variant.length * 977);
  const back = blobPath(214, 112, 150, 84, mulberry32(seed + 11), 4, 0.15);
  const front = blobPath(190, 122, 134, 76, mulberry32(seed + 23), 5, 0.12);
  const drips = variant === 'head'
    ? []
    : [
        [118 + rand() * 16, 168, 20, 22 + rand() * 10],
        // Kept short: it lands right under the sub-chip, where a long one read as a stick.
        [196 + rand() * 18, 182, 26, 22 + rand() * 8],
        [262 + rand() * 14, 170, 17, 18 + rand() * 9],
      ].map(([x, y, w, l]) => dripPath(x, y, w, l));
  const drops = [
    [44, 70, 10], [352, 52, 8], [370, 150, 12], [32, 166, 7], [300, 28, 6],
  ].slice(0, variant === 'head' ? 3 : 5).map(([x, y, r], index) => {
    const jitter = (rand() - 0.5) * 10;
    return `<circle class="ink-splat__drop" style="--d:${index}" cx="${n(x + jitter)}" cy="${n(y - jitter)}" r="${n(r * (0.85 + rand() * 0.3))}"/>`;
  });
  const dripMarkup = drips.map((d, index) => `<path class="ink-splat__drip" style="--d:${index}" d="${d}"/>`).join('');
  return `<svg class="ink-splat ink-splat--${variant}" viewBox="0 0 400 260" aria-hidden="true" focusable="false">
    <g class="ink-splat__shadow" transform="translate(7 10)"><path d="${back}"/><path d="${front}"/>${drips.map((d) => `<path d="${d}"/>`).join('')}</g>
    <path class="ink-splat__b" d="${back}"/>
    <g class="ink-splat__a"><path d="${front}"/>${dripMarkup}</g>
    <path class="ink-splat__gloss" d="M104 92c18-26 52-40 92-40" fill="none"/>
    <g class="ink-splat__drops">${drops.join('')}</g>
  </svg>`;
}

function prefersReduced(): boolean {
  return document.documentElement.classList.contains('reduce-motion')
    || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let burstLayer: HTMLElement | null = null;

/** INKWAVE `inkBurst()`: a handful of droplets thrown from the press point. */
export function inkBurst(x: number, y: number, color: string, count = 10): void {
  if (prefersReduced()) return;
  if (!burstLayer || !burstLayer.isConnected) {
    burstLayer = document.createElement('div');
    burstLayer.className = 'ink-burst-layer';
    document.body.appendChild(burstLayer);
  }
  const ring = document.createElement('b');
  ring.className = 'ink-burst-ring';
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  ring.style.setProperty('--c', color);
  burstLayer.appendChild(ring);
  const nodes: HTMLElement[] = [ring];
  for (let index = 0; index < count; index += 1) {
    const drop = document.createElement('i');
    const angle = (index / count) * Math.PI * 2 + Math.random() * 0.6;
    const distance = 26 + Math.random() * 46;
    const size = 5 + Math.random() * 8;
    drop.className = 'ink-burst-drop';
    drop.style.left = `${x}px`;
    drop.style.top = `${y}px`;
    drop.style.setProperty('--c', color);
    drop.style.setProperty('--s', `${size.toFixed(1)}px`);
    drop.style.setProperty('--dx', `${(Math.cos(angle) * distance).toFixed(1)}px`);
    drop.style.setProperty('--dy', `${(Math.sin(angle) * distance * 0.8 + 16).toFixed(1)}px`);
    burstLayer.appendChild(drop);
    nodes.push(drop);
  }
  window.setTimeout(() => nodes.forEach((node) => node.remove()), 900);
}

/** Bursts on every ink button press inside `root`, coloured by `--burst`. */
export function attachInkBursts(root: HTMLElement): void {
  root.addEventListener('pointerdown', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('.ink-btn, .ink-icon-btn, .ink-arrow, .ink-back, .ink-chip-btn, .ink-close');
    if (!button || !root.contains(button) || (button as HTMLButtonElement).disabled) return;
    const color = getComputedStyle(button).getPropertyValue('--burst').trim() || '#ffd21a';
    inkBurst(event.clientX, event.clientY, color, button.classList.contains('ink-btn--xl') ? 14 : 8);
    // Fill origin for the hover/press ink blob.
    const rect = button.getBoundingClientRect();
    button.style.setProperty('--mx', `${(((event.clientX - rect.left) / Math.max(1, rect.width)) * 100).toFixed(1)}%`);
    button.style.setProperty('--my', `${(((event.clientY - rect.top) / Math.max(1, rect.height)) * 100).toFixed(1)}%`);
  }, { passive: true });
  root.addEventListener('pointerenter', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('ink-btn')) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--mx', `${(((event.clientX - rect.left) / Math.max(1, rect.width)) * 100).toFixed(1)}%`);
    target.style.setProperty('--my', `${(((event.clientY - rect.top) / Math.max(1, rect.height)) * 100).toFixed(1)}%`);
  }, { capture: true, passive: true });
}

const NAV_KEYS = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/**
 * INKWAVE focus cursor: a white ink ring whose x / y / width / height are four
 * under-damped springs (k = 560, c = 34) chasing the focused control. It is
 * shown only after keyboard navigation and hides on any pointer input, so
 * touch players never see it.
 */
export class InkCursor {
  private readonly el = document.createElement('div');
  private target: HTMLElement | null = null;
  private keyboard = false;
  private raf = 0;
  private last = 0;
  private snapped = false;
  private readonly state = new Float64Array(8);
  private readonly goal = new Float64Array(4);

  constructor(private readonly scope: HTMLElement) {
    this.el.className = 'ink-cursor';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = '<i></i>';
    document.body.appendChild(this.el);
    addEventListener('keydown', this.onKey, true);
    addEventListener('pointerdown', this.onPointer, true);
    scope.addEventListener('focusin', this.onFocus);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('pointerdown', this.onPointer, true);
    this.scope.removeEventListener('focusin', this.onFocus);
    this.el.remove();
  }

  private onKey = (event: KeyboardEvent): void => {
    if (!NAV_KEYS.has(event.key)) return;
    this.keyboard = true;
    document.documentElement.classList.add('ink-keyboard');
    // Focus moves after this handler; pick it up on the next frame.
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.scope.contains(active) && active.matches('button')) this.track(active);
    });
  };

  private onPointer = (): void => {
    this.keyboard = false;
    document.documentElement.classList.remove('ink-keyboard');
    this.target = null;
    this.el.classList.remove('on');
  };

  private onFocus = (event: FocusEvent): void => {
    const element = event.target;
    if (!this.keyboard || !(element instanceof HTMLElement) || !element.matches('button')) return;
    this.track(element);
  };

  private track(element: HTMLElement): void {
    if (!this.el.classList.contains('on')) this.snapped = false;
    this.target = element;
    this.el.classList.add('on');
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    this.raf = 0;
    const target = this.target;
    if (!target || !target.isConnected || target.getClientRects().length === 0 || document.activeElement !== target) {
      this.target = null;
      this.el.classList.remove('on');
      return;
    }
    const rect = target.getBoundingClientRect();
    const pad = 6;
    const goal = this.goal;
    goal[0] = rect.left - pad;
    goal[1] = rect.top - pad;
    goal[2] = rect.width + pad * 2;
    goal[3] = rect.height + pad * 2;
    const s = this.state;
    // Elements still running their entrance snap instead of being chased.
    if (!this.snapped || Number(getComputedStyle(target).opacity) <= 0.6) {
      for (let axis = 0; axis < 4; axis += 1) {
        s[axis] = goal[axis];
        s[axis + 4] = 0;
      }
      this.snapped = true;
    }
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let step = 0; step < steps; step += 1) {
      for (let axis = 0; axis < 4; axis += 1) {
        const accel = -560 * (s[axis] - goal[axis]) - 34 * s[axis + 4];
        s[axis + 4] += accel * h;
        s[axis] += s[axis + 4] * h;
      }
    }
    const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 14;
    this.el.style.transform = `translate3d(${s[0].toFixed(2)}px, ${s[1].toFixed(2)}px, 0)`;
    this.el.style.width = `${Math.max(8, s[2]).toFixed(2)}px`;
    this.el.style.height = `${Math.max(8, s[3]).toFixed(2)}px`;
    this.el.style.borderRadius = `${Math.min(999, radius + pad)}px`;
    this.raf = requestAnimationFrame(this.tick);
  };
}

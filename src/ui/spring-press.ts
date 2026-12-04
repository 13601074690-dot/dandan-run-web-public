/**
 * REA/INKWAVE-style springy press feedback.
 *
 * Uses the Web Animations API so it composes with the CSS resting transforms
 * (printed cards are already rotated a degree or two) and never shifts layout.
 */
const PRESS_SELECTOR =
  '.menu-btn, .mini-btn, .select-arrow, .skill-slot, .gear-btn, .segmented button, .retry, .to-lobby, .pause-button, .pause-primary, .pause-secondary, .pause-lobby';

function motionReduced(): boolean {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function springPop(element: HTMLElement, strength = 1): Animation | null {
  if (motionReduced() || typeof element.animate !== 'function') return null;
  const squash = 0.06 * strength;
  const overshoot = 0.045 * strength;
  const tilt = 0.9 * strength;
  return element.animate(
    [
      { transform: 'scale(1, 1) rotate(0deg)', offset: 0 },
      { transform: `scale(${1 - squash}, ${1 - squash * 1.35}) rotate(${-tilt * 0.4}deg)`, offset: 0.22 },
      { transform: `scale(${1 + overshoot}, ${1 + overshoot * 1.1}) rotate(${tilt * 0.35}deg)`, offset: 0.56 },
      { transform: `scale(${1 - overshoot * 0.22}, ${1 - overshoot * 0.12}) rotate(${-tilt * 0.1}deg)`, offset: 0.78 },
      { transform: 'scale(1, 1) rotate(0deg)', offset: 1 },
    ],
    { duration: 430, easing: 'cubic-bezier(.22,.9,.32,1)' },
  );
}

function findTarget(root: ParentNode, event: Event): HTMLElement | null {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(PRESS_SELECTOR);
  if (!target) return null;
  return root instanceof Node && root.contains(target) ? target : null;
}

/** Attach one delegated pointerdown/keydown listener for a whole UI root. */
export function attachSpringPress(root: ParentNode): void {
  root.addEventListener(
    'pointerdown',
    (event) => {
      const target = findTarget(root, event);
      if (target) springPop(target, 0.9);
    },
    { passive: true },
  );
  root.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key;
    if (key !== 'Enter' && key !== ' ') return;
    const target = findTarget(root, event);
    if (target) springPop(target, 1);
  });
}

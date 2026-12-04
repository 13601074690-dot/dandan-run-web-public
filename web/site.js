const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* Staggered reveal on scroll */
const revealItems = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !reduceMotion.matches) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -7% 0px', threshold: 0.08 },
  );
  revealItems.forEach((item) => observer.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add('is-in'));
}

reduceMotion.addEventListener?.('change', (event) => {
  if (event.matches) revealItems.forEach((item) => item.classList.add('is-in'));
});

/* Header elevation after scrolling */
const head = document.querySelector('.site-head');
function syncHead() {
  if (!head) return;
  head.classList.toggle('is-scrolled', window.scrollY > 8);
}
syncHead();
window.addEventListener('scroll', syncHead, { passive: true });

/* Springy press feedback */
document.addEventListener('pointerdown', (event) => {
  const target = event.target.closest('.spring');
  if (!target || reduceMotion.matches) return;
  target.animate(
    [
      { scale: '1' },
      { scale: '0.93', offset: 0.32 },
      { scale: '1.025', offset: 0.7 },
      { scale: '1' },
    ],
    { duration: 340, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' },
  );
});

/* Keyboard activation gets the same spring */
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const target = event.target.closest('.spring');
  if (!target || reduceMotion.matches) return;
  target.animate(
    [
      { scale: '1' },
      { scale: '0.94', offset: 0.3 },
      { scale: '1.02', offset: 0.7 },
      { scale: '1' },
    ],
    { duration: 300, easing: 'ease-out' },
  );
});

/* Subtle hero parallax tilt */
const art = document.querySelector('.hero-art');
const finePointer = window.matchMedia('(pointer: fine)');
if (art && finePointer.matches && !reduceMotion.matches) {
  let frame = 0;
  art.addEventListener('pointermove', (event) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const rect = art.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      art.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`);
      art.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
    });
  });
  art.addEventListener('pointerleave', () => {
    art.style.setProperty('--ry', '0deg');
    art.style.setProperty('--rx', '0deg');
  });
}

/* Screenshot proof dialog */
const dialog = document.querySelector('#shot-dialog');
const dialogImg = document.querySelector('#shot-dialog-img');
const dialogCaption = document.querySelector('#shot-dialog-caption');

if (dialog && dialogImg) {
  document.querySelectorAll('.poster[data-shot]').forEach((poster) => {
    poster.addEventListener('click', () => {
      dialogImg.src = poster.dataset.shot;
      dialogImg.alt = poster.dataset.alt || '';
      if (dialogCaption) dialogCaption.textContent = poster.dataset.caption || '';
      document.documentElement.classList.add('dialog-open');
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    });
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('dialog-open');
  });
}

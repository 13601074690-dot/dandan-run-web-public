import { getWebViewDiagnostics } from '../mobile/native-shell';

/**
 * Compact real-time FPS & frame-time meter for mobile performance A/B testing.
 * Enabled ONLY when built with `VITE_SHOW_FPS=1` or launched with `?fps=1`.
 */
export function installFpsMeter(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const params = new URLSearchParams(location.search);
  const enabled = import.meta.env.VITE_SHOW_FPS === '1' || params.get('fps') === '1';
  if (!enabled) return;
  if (document.getElementById('dandan-fps-meter')) return;

  const diag = getWebViewDiagnostics();
  const verTag =
    diag.isNative || diag.legacyTextStroke
      ? ` · C${diag.chromeMajor || '?'}${diag.legacyTextStroke ? '*' : ''}`
      : '';

  const badge = document.createElement('div');
  badge.id = 'dandan-fps-meter';
  badge.setAttribute('aria-hidden', 'true');
  badge.style.cssText = [
    'position:fixed',
    'top:calc(env(safe-area-inset-top, 0px) + 4px)',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:9998',
    'padding:2px 8px',
    'border-radius:999px',
    'background:rgba(8,10,18,0.72)',
    'border:1px solid rgba(255,255,255,0.22)',
    'color:#d8ff66',
    'font:700 11px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace',
    'letter-spacing:0.02em',
    'white-space:nowrap',
    'pointer-events:none',
    'user-select:none',
    '-webkit-user-select:none',
    'box-shadow:0 2px 6px rgba(0,0,0,0.35)',
  ].join(';');
  badge.textContent = `-- FPS${verTag}`;
  document.body.appendChild(badge);

  let frames = 0;
  let lastSample = performance.now();
  let prevFrame = lastSample;

  const tick = (now: number) => {
    prevFrame = now;
    frames += 1;
    const elapsed = now - lastSample;
    if (elapsed >= 450) {
      const fps = Math.round((frames * 1000) / elapsed);
      const avgMs = Math.round(elapsed / Math.max(1, frames));
      badge.textContent = `${fps} FPS · ${avgMs}ms${verTag}`;
      badge.style.color = fps >= 50 ? '#b8ff4d' : fps >= 30 ? '#ffd92e' : '#ff6b6b';
      frames = 0;
      lastSample = now;
    }
    requestAnimationFrame(tick);
  };
  void prevFrame;
  requestAnimationFrame(tick);
}

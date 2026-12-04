import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

let initialized = false;

export interface WebViewDiagnostics {
  chromeMajor: number;
  legacyTextStroke: boolean;
  isNative: boolean;
  isAndroidNative: boolean;
}

let cachedDiagnostics: WebViewDiagnostics | null = null;

function computeWebViewDiagnostics(): WebViewDiagnostics {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { chromeMajor: 0, legacyTextStroke: false, isNative: false, isAndroidNative: false };
  }
  const ua = navigator.userAgent || '';
  const match = ua.match(/(?:Chrome|Chromium|CriOS)\/(\d+)/i);
  const chromeMajor = match ? Number.parseInt(match[1] ?? '0', 10) || 0 : 0;
  const isNative = Capacitor.isNativePlatform();
  const isAndroidNative = isNative && Capacitor.getPlatform() === 'android';

  const params = new URLSearchParams(window.location.search);
  const forced = params.get('legacyStroke');

  // Chromium only implemented `paint-order: stroke fill` for HTML text in Chrome 123 (March 2024).
  // Older Android System WebViews (e.g. China-ROM MIUI/HyperOS WebView 95-122) ignore `paint-order`,
  // causing thick `-webkit-text-stroke` borders to paint OVER the white glyph fill ("black blobs").
  let legacyTextStroke = false;
  if (forced === '1' || forced === 'true') {
    legacyTextStroke = true;
  } else if (forced === '0' || forced === 'false') {
    legacyTextStroke = false;
  } else if (chromeMajor > 0 && chromeMajor < 123) {
    legacyTextStroke = true;
  } else if (isAndroidNative && chromeMajor === 0) {
    legacyTextStroke = true;
  }

  return { chromeMajor, legacyTextStroke, isNative, isAndroidNative };
}

export function getWebViewDiagnostics(): WebViewDiagnostics {
  if (!cachedDiagnostics) {
    cachedDiagnostics = computeWebViewDiagnostics();
  }
  return cachedDiagnostics;
}

function showExitHint(): void {
  const existing = document.getElementById('native-exit-hint');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'native-exit-hint';
  el.textContent = '再按一次返回键退出游戏';
  el.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:calc(env(safe-area-inset-bottom, 0px) + 28px)',
    'transform:translateX(-50%)',
    'z-index:9999',
    'padding:8px 16px',
    'border-radius:999px',
    'background:rgba(14,17,28,0.92)',
    'border:2px solid #fff7e6',
    'color:#fff7e6',
    'font:700 13px/1.2 system-ui,sans-serif',
    'pointer-events:none',
    'box-shadow:0 4px 12px rgba(0,0,0,0.45)',
  ].join(';');
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 1800);
}

function hasActiveOverlayOrRun(): boolean {
  const openOverlay = document.querySelector(
    '#settings-screen:not(.hidden), #prop-sheet:not(.hidden), #pause-overlay:not(.hidden), #gameover:not(.hidden), #select-screen:not(.hidden), #hud:not(.hidden)',
  );
  if (openOverlay) return true;
  const ui = document.getElementById('ui');
  if (ui && (ui.classList.contains('playing') || ui.classList.contains('in-run'))) return true;
  return false;
}

/**
 * Configures native Capacitor mobile shell (immersive status bar, splash screen,
 * Android hardware back button, Android WebView CSS compat flags) OR registers
 * the offline PWA Service Worker on standard HTTPS web deployments.
 * Safe no-op for native APIs during local dev & Playwright tests.
 */
export function initMobileAndPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const diag = getWebViewDiagnostics();
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    if (diag.legacyTextStroke) {
      root.classList.add('legacy-text-stroke');
    }
    if (diag.isNative) {
      root.classList.add('mobile-native');
    }
    if (diag.isAndroidNative) {
      root.classList.add('android-native');
    }
  }

  if (diag.isNative) {
    void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
    void StatusBar.hide().catch(() => undefined);
    void SplashScreen.hide().catch(() => undefined);

    if (diag.isAndroidNative) {
      let lastBackAt = 0;
      void App.addListener('backButton', () => {
        if (hasActiveOverlayOrRun()) {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Escape',
              code: 'Escape',
              bubbles: true,
              cancelable: true,
            }),
          );
          return;
        }
        const now = Date.now();
        if (now - lastBackAt < 1800) {
          void App.exitApp();
        } else {
          lastBackAt = now;
          showExitHint();
        }
      }).catch(() => undefined);
    }
    return;
  }

  // Register PWA Service Worker only on real public HTTPS web hosts
  // (never inside Capacitor https://localhost, capacitor://, file://, or local dev).
  if (
    'serviceWorker' in navigator &&
    location.protocol === 'https:' &&
    location.hostname !== 'localhost' &&
    location.hostname !== '127.0.0.1' &&
    !location.hostname.endsWith('.local')
  ) {
    window.addEventListener(
      'load',
      () => {
        void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined);
      },
      { once: true },
    );
  }
}

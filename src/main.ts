import './style.css';
import './ui/menu.css';
import './ui/ink.css';
import './ui/menu-pop.css';
import { RouteViewer } from './debug/route-viewer';
import { GameApp } from './game/game-app';
import './ui/comic-panel-theme.css';
import './ui/layout-polish.css';
import { preloadCharacterAssets } from './render/character-assets';
import { preloadMenuWheelThrows } from './render/menu-wheel-throw';
import { preloadLobbyProps } from './render/prop-models';
import { installTeteMotion } from './render/tete-motion';
import { preloadLuluPresentation, preloadNannanPresentation } from './render/lulu-presentation';
import { ensureRunAssetsLoaded } from './game/run-assets';
import { detectMobileGpuDevice } from './config/space-city-lighting';
import { installMobileTextureBudget } from './render/mobile-memory';
import { titleChaseArt } from './ui/title-pop';
import { TIPS } from './ui/menu';
import { sfxGlyphs } from './config/lobby-fx';
import { initMobileAndPwa } from './mobile/native-shell';
import { installFpsMeter } from './ui/fps-meter';
import './ui/android-webview-compat.css';

// 移动端贴图分辨率与原生 ImageBitmap 立即回收护栏（PC 端 0 改动），必须在任意 Loader 运行前安装
installMobileTextureBudget();
initMobileAndPwa();
installFpsMeter();

const host = document.getElementById('app');
if (!host) throw new Error('Missing #app');

const params = new URLSearchParams(location.search);
if(params.has('jifengReview')){
  const diagnostics=document.createElement('output');diagnostics.id='jifeng-errors';diagnostics.textContent='运行错误：0';
  diagnostics.style.cssText='position:fixed;z-index:110;left:12px;bottom:12px;color:#b5e6bf;background:#172330;padding:4px 8px;font:12px system-ui';
  document.body.appendChild(diagnostics);let errors=0;
  const report=(message:string)=>{errors++;diagnostics.textContent=`运行错误：${errors} · ${message}`;diagnostics.style.color='#ffb1a5';};
  window.addEventListener('error',e=>report(e.message));window.addEventListener('unhandledrejection',e=>report(String(e.reason)));
}

interface BootScreen {
  root: HTMLElement;
  text: HTMLElement;
  /** 0..1; the meter never runs backwards between loading phases. */
  progress: (value: number) => void;
}

function createBootScreen(): BootScreen {
  const root = document.createElement('div');
  root.className = 'boot-screen ink-boot';
  const tip = TIPS[Math.floor(Math.random() * TIPS.length)] ?? TIPS[0];
  root.innerHTML = `
    <div class="ink-boot__logo" aria-hidden="true">
      <div class="title-mark">
        ${titleChaseArt('start')}
        <div class="boot-mark">氮氮快跑</div>
      </div>
      <div class="ink-subchip ink-boot__chip"><span>DANDAN</span><i>RUN</i></div>
    </div>
    <div class="ink-boot__meter" aria-hidden="true">
      <div class="boot-track"><span class="boot-bar"></span></div>
      <b class="boot-pct">0%</b>
    </div>
    <div class="boot-text" role="status" aria-live="polite">正在装载角色…</div>
    <div class="ink-tip ink-boot__tip"><b class="ink-tip__badge">TIP</b><span class="ink-tip__text">${tip}</span></div>
    <div class="ink-corner" aria-hidden="true">v0.15.4</div>
  `;
  document.body.appendChild(root);
  const pct = root.querySelector<HTMLElement>('.boot-pct') as HTMLElement;
  let shown = 0;
  return {
    root,
    text: root.querySelector<HTMLElement>('.boot-text') as HTMLElement,
    progress: (value: number) => {
      shown = Math.max(shown, Math.min(1, Math.max(0, value)));
      root.style.setProperty('--p', shown.toFixed(4));
      pct.textContent = `${Math.round(shown * 100)}%`;
    },
  };
}

async function bootGame(): Promise<void> {
  const boot = createBootScreen();
  try {
    // The lobby's in-world graffiti board draws with these faces; make sure the
    // canvas never rasterises a fallback font before the first menu frame.
    await Promise.race([
      Promise.all([
        document.fonts.load('400 96px "Cherry Bomb One"'),
        document.fonts.load('400 96px "Bagel Fat One"'),
        document.fonts.load('400 96px "Titan One"'),
        document.fonts.load('800 96px "Sour Gummy"'),
        document.fonts.load('400 96px "KN Bobohei"', '氮氮快跑'),
      ]),
      new Promise((resolve) => window.setTimeout(resolve, 2200)),
    ]);
    const mobile = detectMobileGpuDevice();
    boot.text.textContent = '正在装载角色…';
    boot.progress(0.05);
    await preloadCharacterAssets((loaded, total) => {
      boot.progress(0.05 + (loaded / total) * 0.45);
      boot.text.textContent = `正在装载角色 ${loaded} / ${total}`;
    });
    boot.text.textContent = '正在装载氮氮与鲁鲁的模型…';
    boot.progress(0.54);
    // 移动端串行解码 VRM 角色，避免 iOS Safari 峰值临时解码缓冲区翻倍引发 Jetsam 闪退
    if (mobile) {
      await preloadNannanPresentation();
      boot.progress(0.66);
      await preloadLuluPresentation();
    } else {
      await Promise.all([preloadLuluPresentation(), preloadNannanPresentation()]);
    }
    boot.progress(0.74);
    boot.text.textContent = '正在装载大厅道具与动作…';
    await Promise.all([
      preloadMenuWheelThrows(),
      preloadLobbyProps(),
      document.fonts.load('400 200px "KN Bobohei"', sfxGlyphs()).catch(() => undefined),
    ]);
    boot.progress(0.84);
  } catch (error) {
    console.error(error);
    boot.text.textContent = `游戏资源加载失败：${String(error)}`;
    boot.root.classList.add('failed');
    return;
  }

  const app = new GameApp(host as HTMLElement);
  if (params.has('jifengReview')) {
    const showReview=():void=>{
      if(!app.debugState().ready){window.setTimeout(showReview,200);return;}
      void ensureRunAssetsLoaded().then(() => import('./debug/jifeng-review')).then(m=>m.installJifengReview(app));
    };
    showReview();
  }
  if (params.has('treasureReview')) {
    const showReview = (): void => {
      if (!app.debugState().ready) { window.setTimeout(showReview, 200); return; }
      void ensureRunAssetsLoaded().then(() => import('./debug/treasure-review')).then(m => m.installTreasureReview(app));
    };
    showReview();
  }
  try {
    boot.text.textContent = '正在装载特特…';
    boot.progress(0.9);
    const tete = installTeteMotion(app);
    // The boot warm-up waits for 特特's VRM rigs, so one pass compiles them too.
    app.deferWarmUp(tete);
    await tete;
  } catch (error) {
    console.error(error);
    boot.text.textContent = `特特资源加载失败：${String(error)}`;
    boot.root.classList.add('failed');
    return;
  }
  boot.progress(1);
  boot.text.textContent = '准备就绪！';
  boot.root.classList.add('done');
  window.setTimeout(() => boot.root.remove(), 460);
  void app;
}

if (params.get('viewer') === 'route') {
  new RouteViewer(host);
} else {
  void bootGame();
}
